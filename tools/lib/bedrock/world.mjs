// Bedrock Edition world reader (LevelDB, sub-chunk formats 8/9, modern actor storage).
// Written for MCCB from the public format; imports no converter code.
//
// LevelDB rewrites its own files when a database is opened, so the `db` folder is
// always COPIED to a private scratch directory first: the extracted source tree is
// never modified.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseAllLittleTolerant, parseOneLittle, parseNbt, get, plain, put, restoreProtoKeys, prismarine as _nbt } from '../nbt.mjs';
const require = createRequire(import.meta.url);
const { LevelDB } = require('leveldb-zlib');

export const DIM_NAMES = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };
export const TAG = {
  Data3D: 0x2b, Version: 0x2c, Data2D: 0x2d, Data2DLegacy: 0x2e, SubChunkPrefix: 0x2f, LegacyTerrain: 0x30,
  BlockEntity: 0x31, Entity: 0x32, PendingTicks: 0x33, BlockExtraData: 0x34, BiomeState: 0x35,
  FinalizedState: 0x36, BorderBlocks: 0x38, HardcodedSpawners: 0x39, RandomTicks: 0x3a, Checksums: 0x3b,
  MetaDataHash: 0x3d, GeneratedPreCavesAndCliffsBlending: 0x3e, BlendingBiomeHeight: 0x3f, BlendingData: 0x40,
  ActorDigestVersion: 0x41, LegacyVersion: 0x76,
  StructureData: 0x77, // MCCB v1.3 (family "structure"): per-chunk structure pieces
};
const TAG_NAME = Object.fromEntries(Object.entries(TAG).map(([k, v]) => [v, k]));

/** Rangements d'acteurs que le jeu ne charge pas : acteur cité par aucun chunk ; ancien rangement dans un chunk récent (R128). */
export const NON_CHARGES = new Set(['actorprefix_unlisted', 'legacy_0x32_ignore']);

export class BedrockWorld {
  constructor(root) {
    this.root = root;
    this.chunkKeys = new Map();   // "dim,cx,cz" -> Map<tagKey, Buffer>  (tagKey = tag or `47:<y>`)
    this.actors = new Map();      // uidHex -> Buffer
    this.digp = new Map();        // "dim,cx,cz" -> Buffer (list of 8-byte ids)
    this.named = new Map();       // string key -> Buffer
    this.otherKeys = [];          // unparsed binary keys (hex)
    this.subchunkCache = new Map();
  }

  static async open(root, { scratch } = {}) {
    const w = new BedrockWorld(root);
    const lvl = fs.readFileSync(path.join(root, 'level.dat'));
    w.levelHeader = { storageVersion: lvl.readInt32LE(0), length: lvl.readInt32LE(4) };
    w.levelRoot = await parseNbt(lvl.subarray(8, 8 + w.levelHeader.length), 'little');
    w.level = w.levelRoot;
    const tmpBase = scratch || fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-db-'));
    const dbCopy = path.join(tmpBase, 'db');
    fs.cpSync(path.join(root, 'db'), dbCopy, { recursive: true });
    w.scratch = tmpBase;
    const db = new LevelDB(dbCopy, { createIfMissing: false });
    await db.open();
    try {
      const it = db.getIterator({ keys: true, values: true });
      for await (const [k, v] of it) w.#index(Buffer.from(k), Buffer.from(v));
    } finally {
      await db.close();
      // 05/11/2026 : tout est indexé en mémoire, la copie ne sert plus. Sans ce nettoyage, chaque
      // lecture laissait ~700 Mo dans %TEMP% (213 copies, 70,8 Go en 5 jours de notation).
      if (!scratch) w.cleanup();
    }
    return w;
  }

  cleanup() { try { fs.rmSync(this.scratch, { recursive: true, force: true }); } catch { /* best effort */ } }

  #index(key, value) {
    const chunk = parseChunkKey(key);
    if (chunk) {
      const id = `${chunk.dim},${chunk.cx},${chunk.cz}`;
      if (!this.chunkKeys.has(id)) this.chunkKeys.set(id, new Map());
      const tk = chunk.tag === TAG.SubChunkPrefix ? `47:${chunk.sub}` : String(chunk.tag);
      this.chunkKeys.get(id).set(tk, value);
      return;
    }
    const s = key.toString('latin1');
    if (s.startsWith('actorprefix') && key.length === 19) { this.actors.set(key.subarray(11).toString('hex'), value); return; }
    if (s.startsWith('digp') && (key.length === 12 || key.length === 16)) {
      const cx = key.readInt32LE(4), cz = key.readInt32LE(8), dim = key.length === 16 ? key.readInt32LE(12) : 0;
      this.digp.set(`${dim},${cx},${cz}`, value); return;
    }
    if (/^[\x20-\x7e]+$/.test(s)) { this.named.set(s, value); return; }
    this.otherKeys.push({ key: key.toString('hex'), bytes: value.length });
  }

  chunkIds(dim = null) {
    return [...this.chunkKeys.keys()].map((k) => k.split(',').map(Number))
      .filter(([d]) => dim === null || d === dim).map(([d, cx, cz]) => ({ dim: d, cx, cz }));
  }

  chunkTags(dim, cx, cz) { return this.chunkKeys.get(`${dim},${cx},${cz}`) || null; }

  /**
   * R128-30 : ce chunk garde-t-il au chargement les liaisons écrites (barrières, vitres, coins d'escalier, poudre, feu…) ? Vrai : métadonnées (clé 0x3f →
   * `LevelChunkMetaDataDictionary`) avec `NeighborAwareBlockUpgradeVersion` 8 ; faux : absentes ou 0–1, le jeu recalcule (mesuré) ; null : 2–7, non mesuré, ou dictionnaire illisible.
   */
  liaisonsGardees(dim, cx, cz) {
    const h = this.chunkTags(dim, cx, cz)?.get('63')?.toString('hex'); if (!h) return false;
    if (this._versionsVoisins === undefined) { const m = new Map(), d = this.named.get('LevelChunkMetaDataDictionary'); this._versionsVoisins = m;
      try { let o = 4; for (let i = d ? d.readUInt32LE(0) : 0; i > 0; i--) { const r = _nbt.protos.little.parsePacketBuffer('nbt', d, o + 8); m.set(d.toString('hex', o, o + 8), Number(r.data.value.NeighborAwareBlockUpgradeVersion?.value ?? 0)); o += 8 + r.metadata.size; } } catch { this._versionsVoisins = null; } }
    if (!this._versionsVoisins) return null; const v = this._versionsVoisins.get(h) ?? 0; return v >= 8 ? true : v <= 1 ? false : null;
  }

  /** Decoded sub-chunk: { version, y, layers:[{ palette:[{name,states,version}], idx:Uint16Array|null }] } */
  subchunk(dim, cx, cz, sy) {
    const key = `${dim},${cx},${cz},${sy}`;
    if (this.subchunkCache.has(key)) return this.subchunkCache.get(key);
    const tags = this.chunkTags(dim, cx, cz);
    const buf = tags && tags.get(`47:${sy}`);
    const out = buf ? this.bullesRecalculees(decodeSubChunk(buf), dim, cx, cz, sy) : null;
    if (this.subchunkCache.size > 20000) this.subchunkCache.clear();
    this.subchunkCache.set(key, out);
    return out;
  }

  /**
   * R128-12 (mesuré sur le serveur officiel 1.26.70, docs/reference/bedrock-etats-relus-r128-1.26.70.txt) : le jeu GARDE un `drag_down` faux, sauf si un tick
   * programmé (clé 0x33) porte sur la cellule du BAS de la colonne de bulles : il la recalcule alors depuis le bloc du dessous (magma 1, sable des âmes 0),
   * jusqu'en haut. Seules ces colonnes sont lues comme le jeu les corrige.
   */
  bullesRecalculees(sc, dim, cx, cz, sy) {
    const l0 = sc?.layers?.[0]; if (!l0?.idx || !l0.palette.some((p) => p.name === 'minecraft:bubble_column')) return sc;
    const ticks = this.ticksBulles(dim, cx, cz); if (!ticks.length) return sc;
    const bulle = (x, y, z) => { if (Math.floor(y / 16) !== sy) return this.blockAt(dim, x, y, z)?.name === 'minecraft:bubble_column'; const i = ((x & 15) << 8) | ((z & 15) << 4) | (y & 15); return l0.palette[l0.idx[i]]?.name === 'minecraft:bubble_column'; };
    const nom = (x, y, z) => { if (Math.floor(y / 16) !== sy) return this.blockAt(dim, x, y, z)?.name; return l0.palette[l0.idx[((x & 15) << 8) | ((z & 15) << 4) | (y & 15)]]?.name; };
    for (const [x, y0, z] of ticks) {
      if (Math.floor(y0 / 16) > sy) continue; const base = nom(x, y0 - 1, z), v = /^minecraft:magma(_block)?$/.test(base) ? 1 : base === 'minecraft:soul_sand' ? 0 : null; if (v === null) continue;
      for (let y = y0; Math.floor(y / 16) <= sy && bulle(x, y, z); y++) { if (Math.floor(y / 16) < sy) continue;
        const i = ((x & 15) << 8) | ((z & 15) << 4) | (y & 15), p = l0.palette[l0.idx[i]]; if (Number(p.states?.drag_down ?? 0) === v) continue;
        let k = l0.palette.findIndex((q) => q.name === p.name && Number(q.states?.drag_down ?? 0) === v); if (k < 0) k = l0.palette.push({ ...p, states: { ...p.states, drag_down: v }, recalcule_par_le_jeu: true }) - 1; l0.idx[i] = k; }
    }
    return sc;
  }
  /** Ticks programmés d'un chunk qui portent sur une colonne de bulles : [[x, y, z]…]. */
  ticksBulles(dim, cx, cz) {
    const buf = this.chunkTags(dim, cx, cz)?.get('51'); if (!buf || !buf.includes('minecraft:bubble_column')) return [];
    return parseAllLittleTolerant(buf).docs.flatMap((t) => plain(t).tickList || []).filter((t) => t?.blockState?.name === 'minecraft:bubble_column').map((t) => [Number(t.x), Number(t.y), Number(t.z)]);
  }

  /** Block at world coordinates: { name, states, layer1?:{name,states} } or null if chunk absent. */
  blockAt(dim, x, y, z) {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    if (!this.chunkTags(dim, cx, cz)) return null;
    const sc = this.subchunk(dim, cx, cz, Math.floor(y / 16));
    if (!sc) return { name: 'minecraft:air', states: {}, missingSubchunk: true };
    if (sc.unsupported) return { name: '?', states: {}, nonDecode: true, version: sc.version, ...(sc.corrompu ? { corrompu: sc.corrompu } : {}), ...(sc.nonProuve ? { nonProuve: sc.nonProuve } : {}) };
    const i = ((x & 15) << 8) | ((z & 15) << 4) | (y & 15);
    return lireCellule(sc, i);
  }

  /** Block entities of a chunk keyed "x,y,z" (typed NBT). */
  blockEntities(dim, cx, cz) {
    const key = `${dim},${cx},${cz}`;
    this.beCache ||= new Map();
    if (this.beCache.has(key)) return this.beCache.get(key);
    const buf = this.chunkTags(dim, cx, cz)?.get(String(TAG.BlockEntity));
    const m = new Map();
    if (buf) {
      const { docs, erreur } = parseAllLittleTolerant(buf);
      if (erreur) { m.illisible = erreur; this.noterIllisible(`blocs-entités ${key}`, erreur); } // (F09) avant : exception, notation arrêtée
      for (const t of docs) {
        const p = t.value, k = `${p.x?.value},${p.y?.value},${p.z?.value}`;
        // (G08) deux enregistrements à la même position : tous gardés (`doublons`) — avant, le dernier effaçait les autres en silence.
        if (m.has(k)) { (m.doublons ||= new Map()).set(k, [...(m.doublons.get(k) || [m.get(k)]), t]); }
        m.set(k, t);
      }
    }
    if (this.beCache.size > 4096) this.beCache.clear();
    this.beCache.set(key, m);
    return m;
  }

  blockEntityAt(dim, x, y, z) {
    return this.blockEntities(dim, Math.floor(x / 16), Math.floor(z / 16)).get(`${x},${y},${z}`) || null;
  }

  /**
   * Vérification V2 : sous-chunks dont le format fait PLANTER le serveur officiel (mesuré : 7 bits par cellule, BDS 1.26.66.1) — tout le
   * monde est parcouru (en-têtes seulement pour une couche, décodage pour les couches suivantes).
   */
  formatsPlantage() {
    if (this._plantage) return this._plantage;
    const out = [];
    for (const [id, tags] of this.chunkKeys) for (const [k, buf] of tags) {
      if (!k.startsWith('47:') || !buf?.length) continue;
      const v = buf[0]; if (v !== 1 && v !== 8 && v !== 9) continue;
      const couches = v === 1 ? 1 : buf[1], o = v === 1 ? 1 : v === 8 ? 2 : 3;
      const hit = buf[o] >> 1 === 7 ? 'couche 0' : couches > 1 && decodeSubChunk(buf).plantage_mesure ? 'couche suivante' : null;
      if (hit) out.push(`chunk ${id} sous-chunk ${k.slice(3)} (${hit} : 7 bits par cellule)`);
    }
    return (this._plantage = out);
  }
  /** Lectures impossibles de ce monde (F09) : { quoi → erreur }, publiées dans le résumé ; jamais confondues avec une absence. */
  noterIllisible(quoi, erreur) { (this.illisibles ||= new Map()).set(quoi, erreur); }
  lecturesImpossibles() { return [...(this.illisibles || new Map())].map(([quoi, erreur]) => `${quoi} : ${erreur}`); }
  /** Acteur lu, ou null si ses octets ne sont pas décodables (noté avec son chunk, pour ne pas en faire une perte certaine). */
  #acteur(v, quoi, dim, chunk) {
    try { return parseOneLittle(v); } catch (e) { this.noterIllisible(quoi, String(e.message || e).slice(0, 120)); (this.chunksActeursIllisibles ||= new Set()).add(chunk ? `${dim},${chunk[0]},${chunk[1]}` : '?'); return null; }
  }
  /** Le chunk contient-il un acteur que ce lecteur n'a pas pu décoder ? (vrai aussi pour un acteur illisible sans chunk) */
  acteursIllisibles(dim, cx, cz) { const s = this.chunksActeursIllisibles; return !!s && (s.has(`${dim},${cx},${cz}`) || s.has('?')); }

  /** Every actor: modern (actorprefix + digp) and legacy (tag 0x32) storage. `NON_CHARGES` names the storages the game does not load. */
  allActors() {
    const out = [];
    const listed = new Set();
    for (const [chunkId, buf] of this.digp) {
      const [dim, cx, cz] = chunkId.split(',').map(Number);
      for (let o = 0; o + 8 <= buf.length; o += 8) {
        const uid = buf.subarray(o, o + 8).toString('hex');
        listed.add(uid);
        const v = this.actors.get(uid);
        if (v) out.push({ uid, dim, chunk: [cx, cz], tag: this.#acteur(v, `acteur ${uid}`, dim, [cx, cz]), storage: 'actorprefix' });
        else out.push({ uid, dim, chunk: [cx, cz], tag: null, storage: 'digp_dangling' });
      }
    }
    for (const [uid, v] of this.actors) {
      if (!listed.has(uid)) out.push({ uid, dim: null, chunk: null, tag: this.#acteur(v, `acteur ${uid}`, null, null), storage: 'actorprefix_unlisted' });
    }
    for (const [chunkId, tags] of this.chunkKeys) {
      const buf = tags.get(String(TAG.Entity));
      if (!buf) continue;
      const [dim, cx, cz] = chunkId.split(',').map(Number);
      const { docs, erreur } = parseAllLittleTolerant(buf);
      if (erreur) { this.noterIllisible(`entités 0x32 ${chunkId}`, erreur); (this.chunksActeursIllisibles ||= new Set()).add(chunkId); }
      // R128 (mesuré sur le serveur officiel 1.26.70, docs/reference/bedrock-rangement-entites-r128-1.26.70.txt) : l'ancien rangement par chunk (0x32) n'est
      // plus lu dans un chunk de version ≥ 40 — un coussin natif complet y est absent du jeu aux versions 40, 41 et 42, présent jusqu'à 39.
      const version = tags.get(String(TAG.Version))?.[0];
      for (const t of docs) out.push({ uid: null, dim, chunk: [cx, cz], tag: t, storage: version >= 40 ? 'legacy_0x32_ignore' : 'legacy_0x32' });
    }
    return out;
  }

  /**
   * Rapport F/G (F09) — trois états distincts d'un enregistrement nommé : `absent`, `lu`, `illisible` (octets présents que ce lecteur ne
   * décode pas en entier : ni une absence, ni la preuve d'une corruption). Avant, `namedNbt` rendait null dans les deux cas et les
   * familles concluaient « absent ».
   */
  etatNomme(key) {
    const v = this.named.get(key); if (!v) return { etat: 'absent' };
    this._nommes ||= new Map(); let e = this._nommes.get(key);
    if (!e || e.octets !== v) { const { docs, erreur } = parseAllLittleTolerant(v); e = erreur || !docs.length ? { etat: 'illisible', erreur: erreur || 'aucun composé NBT', octets: v } : { etat: 'lu', octets: v }; this._nommes.set(key, e); if (erreur && NBT_ATTENDU.test(key)) this.noterIllisible(`enregistrement ${key}`, erreur); }
    return e;
  }
  namedNbt(key) { return this.etatNomme(key).etat === 'lu' ? parseAllLittleTolerant(this.named.get(key)).docs : null; }

  keySummary() {
    const tagCounts = {};
    for (const tags of this.chunkKeys.values()) {
      for (const k of tags.keys()) {
        const n = k.startsWith('47:') ? 'SubChunkPrefix' : (TAG_NAME[+k] || `0x${(+k).toString(16)}`);
        tagCounts[n] = (tagCounts[n] || 0) + 1;
      }
    }
    const namedPrefixes = {};
    for (const k of this.named.keys()) {
      const p = k.replace(/[0-9a-f-]{8,}.*$/i, '*').replace(/_\d+$/, '_*');
      namedPrefixes[p] = (namedPrefixes[p] || 0) + 1;
    }
    return { chunks: this.chunkKeys.size, tagCounts, actors: this.actors.size, digp: this.digp.size, named: namedPrefixes, other: this.otherKeys.length };
  }
}

/** Enregistrements nommés que le jeu écrit en NBT (les autres, ex. LevelChunkMetaDataDictionary, ont une forme propre). */
/**
 * R116 (lot A, N04/U14) — CONTRAT DE CARDINALITÉ d'un enregistrement nommé qui ne porte qu'UN document (joueur, tableau de scores, carte, dragon,
 * évènements, réservations de village). Le lecteur découpe fidèlement un flux de plusieurs documents (U12) ; c'est le CONSOMMATEUR qui ne doit plus
 * prendre le premier : documents identiques = un seul (doublon équivalent), documents différents = 'ambigu' (priorité native non établie : jamais
 * départagée par l'ordre). Rend { etat: 'lu', doc } | { etat: 'absent' } | { etat: 'illisible' } | { etat: 'ambigu', documents }.
 */
export function enregistrementUnique(w, key) {
  const e = w?.etatNomme ? w.etatNomme(key) : { etat: w?.named?.has?.(key) ? 'lu' : 'absent' };
  if (e.etat !== 'lu') return { etat: e.etat };
  const docs = w.namedNbt(key) || []; if (!docs.length) return { etat: 'absent' };
  const premier = JSON.stringify(docs[0]); if (docs.some((d) => JSON.stringify(d) !== premier)) { w.noterIllisible?.(`enregistrement ${key}`, `${docs.length} documents contradictoires (priorité native non établie)`); return { etat: 'ambigu', documents: docs.length }; }
  return { etat: 'lu', doc: docs[0], ...(docs.length > 1 ? { doublons_identiques: docs.length - 1 } : {}) };
}
/** État d'observation qui ne permet aucune conclusion sur le contenu (R115-01, N04). */
export const etatInconnu = (e) => e?.etat === 'illisible' || e?.etat === 'ambigu';
export const NBT_ATTENDU = /^(~local_player|player_.*|scoreboard|map_.*|TheEnd|Overworld|Nether|portals|mobevents|VILLAGE_.*|tickingarea_.*|BiomeData|schedulerWT|WorldClocks)$/;

export function parseChunkKey(k) {
  const len = k.length;
  if (len !== 9 && len !== 10 && len !== 13 && len !== 14) return null;
  const withDim = len >= 13;
  const tag = k[withDim ? 12 : 8];
  if (!(tag in TAG_NAME)) return null;
  if ((len === 10 || len === 14) !== (tag === TAG.SubChunkPrefix)) return null;
  const cx = k.readInt32LE(0), cz = k.readInt32LE(4);
  const dim = withDim ? k.readInt32LE(8) : 0;
  if (withDim && (dim < 0 || dim > 16)) return null;
  const sub = tag === TAG.SubChunkPrefix ? k.readInt8(len - 1) : null;
  return { cx, cz, dim, tag, sub };
}

/**
 * Contre-audit r114 (A36) — LECTURE CANONIQUE d'une cellule Bedrock, la même pour toutes les familles (terrain, block, registre) :
 * couche 0 ; si la couche 0 est de l'air et la couche 1 un bloc, la cellule porte le bloc de la couche 1 (`couche1_sous_air`),
 * comme le lecteur terrain (I25). Avant, `blockAt` rendait de l'air là où le terrain lisait de l'eau. La sémantique native de
 * cette configuration (air en couche 0, bloc en couche 1) n'est PAS mesurée : la marque `couche1_sous_air` reste dans le fait lu.
 * `i` = index Bedrock XZY de la cellule (x<<8 | z<<4 | y).
 */
export function lireCellule(sc, i) {
  const at = (layer) => {
    if (!layer) return null;
    const p = layer.idx ? layer.palette[layer.idx[i]] : layer.palette[0];
    // Mesure native (09/12/2026, BDS 1.26.66.1, _work-banc-mutations/mesure-natif-0912.mjs) : un indice hors palette est lu comme
    // de l'AIR par le jeu (cellule seule ; le reste du sous-chunk est gardé) ; une entrée sans nom textuel devient un bloc INCONNU
    // sans nom (« %tile..name »), jamais le bloc attendu.
    if (p && p.sansNom) return { name: '?', states: {}, entreeSansNom: true };
    return p ? { name: p.name, states: p.states, version: p.version } : { name: 'minecraft:air', states: {}, indiceHorsPalette: true };
  };
  const b0 = at(sc.layers[0]) || { name: 'minecraft:air', states: {} };
  const l1 = at(sc.layers[1]);
  if (l1 && l1.name !== 'minecraft:air' && l1.name !== 'minecraft:cave_air' && l1.name !== 'minecraft:void_air' && (b0.name === 'minecraft:air' || b0.name === 'minecraft:cave_air' || b0.name === 'minecraft:void_air')) return { ...l1, couche1_sous_air: true };
  if (l1 && l1.name !== 'minecraft:air') b0.layer1 = l1;
  return b0;
}

// Contre-audit r114 (A03) : nombres de bits par cellule que le format Bedrock définit pour une couche (0 = valeur unique).
const BITS_VALIDES = new Set([0, 1, 2, 3, 4, 5, 6, 8, 16]);
/** Decode a SubChunkPrefix value (versions 8 and 9; version 1 = single layer). */
export function decodeSubChunk(buf) {
  // Audit r114 (C23) : un sous-chunk tronqué (lecture au-delà du tampon) ou dont un indice dépasse la palette n'est PAS
  // décodable — marqué `corrompu`, jamais lu comme de l'air ni arrêté par une exception au milieu d'une notation.
  // Contre-audit r114 (A03) : trois statuts distincts, jamais confondus avec de l'air —
  //  • `corrompu`   : donnée tronquée ou contraire au format (nombre de couches absent ou nul, palette vide, bits invalides)
  //                   → sous-chunk perdu (MESURÉ au serveur officiel : lu comme de l'air, reste du chunk gardé ; 7 bits = plantage) ;
  //  • indice hors palette, entrée sans nom textuel : cellules touchées seulement (MESURÉ : air / bloc inconnu sans nom) ;
  //  • `nonProuve`  : forme valide pour le réseau mais pas pour une sauvegarde (identifiants « runtime ») — effet du jeu non
  //                   mesuré → non jugée ;
  //  • version ancienne connue (0, 2–7) : `unsupported` sans `corrompu` (le jeu la met à jour ; ce lecteur ne la décode pas).
  let sc;
  try { sc = decodeSubChunkBrut(buf); } catch (e) { return { version: buf[0], unsupported: true, corrompu: String(e.message || e).slice(0, 80), layers: [] }; }
  if (sc.unsupported) return sc;
  // Mesure native (09/12/2026) : indice hors palette = cellule lue comme de l'air par le jeu, le reste du sous-chunk gardé — le
  // sous-chunk reste décodé, les cellules touchées sont comptées (`cellules_hors_palette`) et lues comme le jeu les lit.
  let hors = 0;
  for (const l of sc.layers || []) if (l.idx && l.maxIdx >= l.palette.length) for (let i = 0; i < 4096; i++) if (l.idx[i] >= l.palette.length) hors++;
  if (hors) sc.cellules_hors_palette = hors;
  // (A03) entrée au nom VIDE (relevé : sortie je2be B01) : gardée telle quelle — une cellule qui l'utilise porte le nom « » : jamais de
  // l'air, jamais le bloc de la source (perte ou ajout cellule par cellule, comme avant) ; les autres cellules restent jugées.
  return sc;
}
/**
 * R128-12, R128-26 — entrée de palette lue comme le jeu la relit au chargement, même dans une version récente : une ancienne clé est TRADUITE (`direction` d'une
 * citrouille, `facing_direction` d'un coffre ou d'un bourgeon…), `lava_cauldron` devient `cauldron`, une valeur écrite dans le mauvais type NBT est remplacée par le
 * défaut du bloc (`can_summon` "true" → 0). Mesuré pour chaque bloc × chaque clé étrangère : docs/reference/bedrock-etats-traduits-1.26.70.v1.json. Les autres clés
 * étrangères sont effacées (règle 86). Une clé actuelle déjà écrite prime.
 */
let _trad = null;
function traductions() {
  if (_trad) return _trad;
  const ref = JSON.parse(fs.readFileSync(new URL('../../../docs/reference/bedrock-etats-traduits-1.26.70.v1.json', import.meta.url), 'utf8')), parBloc = new Map();
  for (const { cle, blocs, valeurs } of ref.traductions) for (const b of blocs) (parBloc.get(b) || parBloc.set(b, []).get(b)).push([cle, valeurs]);
  return (_trad = { parBloc, renommes: ref.renommes, types: new Map(Object.entries(ref.types)) });
}
export function entreeRelue(nomEcrit, typees) {
  const { parBloc, renommes, types } = traductions(); let nom = renommes[nomEcrit] || nomEcrit, etats = {};
  if (typees && typees.type === 'compound') for (const [k, v] of Object.entries(typees.value)) if (!types.has(k) || types.get(k) === v.type) put(etats, k, v.value);
  for (const [cle, valeurs] of parBloc.get(nom) || []) {
    if (etats[cle] === undefined) continue; const { [cle]: v, ...reste } = etats, x = valeurs[String(v)] || {};
    etats = { ...(x.etats || {}), ...reste }; if (x.nom) nom = x.nom;
  }
  return { name: nom, states: etats };
}

function decodeSubChunkBrut(buf) {
  let o = 0;
  if (!buf || !buf.length) return { version: null, unsupported: true, corrompu: 'sous-chunk vide', layers: [] };
  const version = buf[o++];
  if (version !== 1 && version !== 8 && version !== 9) return { version, unsupported: true, layers: [] };
  if (version !== 1 && o >= buf.length) return { version, unsupported: true, corrompu: 'nombre de couches absent (tronqué)', layers: [] };
  const count = version === 1 ? 1 : buf[o++];
  if (!count) return { version, unsupported: true, corrompu: 'aucune couche', layers: [] };
  let y = null;
  if (version === 9) { if (o >= buf.length) return { version, unsupported: true, corrompu: 'indice vertical absent (tronqué)', layers: [] }; y = buf.readInt8(o++); }
  const layers = []; let sansNom = 0;
  for (let s = 0; s < count; s++) {
    if (o >= buf.length) return { version, unsupported: true, corrompu: `couche ${s} absente (tronqué : ${count} annoncées)`, layers: [] };
    const header = buf[o++];
    const bits = header >> 1;
    const runtime = header & 1;
    // Mesure native (09/12/2026) : 7 bits par cellule = le serveur officiel 1.26.66.1 PLANTE au chargement du chunk (0xC0000005).
    if (!BITS_VALIDES.has(bits)) return { version, unsupported: true, corrompu: `${bits} bits par cellule (format invalide${bits === 7 ? ' ; plante le serveur officiel 1.26.66.1, mesuré' : ''})`, ...(bits === 7 ? { plantage_mesure: 'BDS 1.26.66.1' } : {}), layers: [] };
    if (runtime) return { version, y, unsupported: true, nonProuve: 'identifiants runtime dans une sauvegarde (forme réseau)', layers: [] };
    let idx = null, maxIdx = 0;
    if (bits > 0) {
      const perWord = Math.floor(32 / bits);
      const words = Math.ceil(4096 / perWord);
      idx = new Uint16Array(4096);
      const mask = (1 << bits) - 1;
      for (let i = 0; i < 4096; i++) {
        const w = buf.readUInt32LE(o + Math.floor(i / perWord) * 4);
        idx[i] = (w >>> ((i % perWord) * bits)) & mask; if (idx[i] > maxIdx) maxIdx = idx[i];
      }
      o += words * 4;
    }
    // A single-value storage (0 bits per block) may omit the palette size: the one NBT
    // compound (tag 0x0a) follows the header directly (observed in the survival world
    // R01: `00 0a 00 00 08 04 00 "name"…`). Otherwise the size is an int32.
    let n;
    if (bits === 0 && buf[o] === 0x0a) n = 1;
    else { n = buf.readInt32LE(o); o += 4; }
    if (!(n >= 1)) return { version, unsupported: true, corrompu: `palette de ${n} entrée(s)`, layers: [] };
    if (n > 4096 * 4) return { version, unsupported: true, corrompu: `palette de ${n} entrées (taille impossible)`, layers: [] };
    const palette = [];
    for (let p = 0; p < n; p++) {
      const r = nbtLittleAt(buf, o);
      o += r.size;
      const v = r.data.value;
      // Mesure native (09/12/2026) : entrée sans nom textuel = bloc inconnu pour les SEULES cellules qui l'utilisent (sous-chunk gardé).
      if (typeof v?.name?.value !== 'string') { palette.push({ name: '?', states: {}, sansNom: true }); sansNom++; continue; }
      palette.push({ ...entreeRelue(v.name.value, v.states), version: v.version?.value ?? null });
    }
    layers.push({ palette, idx, maxIdx });
  }
  return { version, y, layers, ...(sansNom ? { entrees_sans_nom: sansNom } : {}) };
}

function nbtLittleAt(buf, off) {
  const r = _nbt.protos.little.parsePacketBuffer('nbt', buf, off);
  return { data: restoreProtoKeys(r.data), size: r.metadata.size };
}
/** Actor helpers */
export function actorIdentifier(tag) { return tag ? plain(get(tag, 'identifier')) : null; }
export function actorPos(tag) {
  const p = plain(get(tag, 'Pos'));
  return Array.isArray(p) ? p.map(Number) : null;
}

/**
 * Audit r114 (C9) — un chunk Bedrock EXISTE pour le jeu s'il porte la clé Version (0x2c ; ancienne : 0x76) ou au moins un
 * sous-chunk. Mesuré sur le serveur officiel 1.26.66.1 (docs/reference/bedrock-chunk-sans-souschunk-bds.txt) : des clés
 * FinalizedState / ActorDigestVersion seules ne font pas un chunk — le jeu le génère ; un chunk enregistré et finalisé
 * sans sous-chunk, lui, reste vide.
 */
export const chunkEnregistre = (tags) => !!tags && (tags.has(String(TAG.Version)) || tags.has(String(TAG.LegacyVersion)) || [...tags.keys()].some((k) => k.startsWith('47:')));
