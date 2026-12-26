// Java Edition world reader (Anvil, 1.18+ chunk format, 26.x layouts).
// Written for MCCB from the public format; imports no converter code.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseNbt, get, plain } from '../nbt.mjs';
import { materializeLongArrays } from '../nbt-fast.mjs';

const REGION_RE = /^r\.(-?\d+)\.(-?\d+)\.mca$/;
const VANILLA_LEGACY = { 'minecraft:overworld': '', 'minecraft:the_nether': 'DIM-1', 'minecraft:the_end': 'DIM1' };

export class JavaWorld {
  constructor(root) {
    this.root = root;
    this.regionCache = new Map(); // file -> Map<index, typedRoot>
    this.cacheOrder = [];
    // R116 : bornes des caches réglables pour les grosses sorties (mémoire) — sans effet sur un verdict : un chunk sorti du cache est relu à l’identique
    this.maxCachedRegions = Number(process.env.MCCB_CACHE_REGIONS || 24);
    this.sectionCache = new WeakMap();
  }

  static async open(root) {
    const w = new JavaWorld(root);
    const lvl = await parseNbt(fs.readFileSync(path.join(root, 'level.dat')));
    w.levelRoot = lvl;
    w.level = get(lvl, 'Data');
    w.dataVersion = plain(get(w.level, 'DataVersion'));
    return w;
  }

  /** Every dimension that has at least one of region/entities/poi, in either layout. */
  // 09/11/2026 : l'arbre ouvert est en lecture seule (extraction/normalisation figées) ; relu à
  // chaque bloc, ce parcours du disque prenait 78 % d'une notation (J01 : 142 s sur 182).
  dimensions() {
    if (!this._dims) this._dims = this._dimensions();
    return this._dims;
  }

  _dimensions() {
    const dims = new Map();
    const add = (id, base) => {
      const d = { id, base, region: path.join(base, 'region'), entities: path.join(base, 'entities'), poi: path.join(base, 'poi'), data: path.join(base, 'data') };
      // Contre-audit r114 (A15) : une dimension qui n'a que des données persistantes (`data/`, ex. combat du dragon, raids,
      // stockage) existe aussi pour le jeu — elle n'était pas inventoriée.
      if (['region', 'entities', 'poi', 'data'].some((k) => fs.existsSync(d[k]))) {
        const prev = dims.get(id);
        // Audit r114 (I26) : quand la disposition 26.x (`dimensions/<ns>/<nom>/`) existe, c'est celle que le jeu charge ; un
        // ancien dossier resté à côté (`region/`, `DIM-1/`, `DIM1/`) n'est PAS lu par le jeu — il n'est plus mêlé aux
        // régions actives (avant : un chunk absent de la copie active était « retrouvé » dans la copie morte). Gardé à part
        // (`inactive`) pour la preuve. Sans disposition 26.x (monde ancien non migré) : l'ancienne est la seule, donc l'active.
        if (prev) { (prev.inactive ||= []).push(d); } else dims.set(id, d);
      }
    };
    const dimRoot = path.join(this.root, 'dimensions');
    if (fs.existsSync(dimRoot)) {
      for (const ns of fs.readdirSync(dimRoot)) {
        const nsDir = path.join(dimRoot, ns);
        if (!fs.statSync(nsDir).isDirectory()) continue;
        // Contre-audit r114 (A15) : identifiant à chemin IMBRIQUÉ (`ns:dossier/nom` → dimensions/ns/dossier/nom/) — un dossier qui
        // n'est pas lui-même une dimension est parcouru (avant : un seul niveau, la dimension était omise).
        const DOSSIERS_DIM = new Set(['region', 'entities', 'poi', 'data']);
        const marche = (dir, rel, prof) => {
          const enfants = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
          // Mission 13/12 (L11) : un dossier de dimension peut AUSSI contenir une dimension imbriquée (`alpha/region` et `alpha/beta/region`
          // = deux dimensions `ns:alpha` et `ns:alpha/beta`) — l'exploration continue, hors des dossiers de stockage eux-mêmes.
          if (enfants.some((n) => DOSSIERS_DIM.has(n))) add(`${ns}:${rel}`, dir);
          // R116 (lot A, U02) : borne de sécurité portée de 8 à 64 niveaux ; au-delà, le dossier est DIT (lecture limitée), jamais omis en silence
          for (const n of enfants) if (!DOSSIERS_DIM.has(n)) { if (prof < 64) marche(path.join(dir, n), `${rel}/${n}`, prof + 1); else this.noterIllisible(path.join(dir, n), 0, 'dossier de dimension au-delà de 64 niveaux : non exploré'); }
        };
        for (const name of fs.readdirSync(nsDir)) { const p = path.join(nsDir, name); if (fs.statSync(p).isDirectory()) marche(p, name, 0); }
      }
    }
    for (const [id, sub] of Object.entries(VANILLA_LEGACY)) add(id, sub ? path.join(this.root, sub) : this.root);
    return [...dims.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  dimension(id) { return this.dimensions().find((d) => d.id === id) || null; }

  regionFiles(dimId, kind = 'region') {
    const k = `${dimId}|${kind}`;
    this._regionFiles ||= new Map();
    if (!this._regionFiles.has(k)) {
      const list = this._listRegionFiles(dimId, kind);
      const byPos = new Map();
      for (const r of list) { const p = `${r.rx},${r.rz}`; if (!byPos.has(p)) byPos.set(p, []); byPos.get(p).push(r.file); }
      this._regionFiles.set(k, { list, byPos });
    }
    return this._regionFiles.get(k).list.slice();
  }

  _listRegionFiles(dimId, kind) {
    const d = this.dimension(dimId);
    if (!d) return [];
    const out = [];
    for (const dd of [d]) {
      const dir = dd[kind];
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) {
        const m = f.match(REGION_RE);
        if (m) out.push({ rx: +m[1], rz: +m[2], file: path.join(dir, f) });
      }
    }
    return out.sort((a, b) => a.rx - b.rx || a.rz - b.rz);
  }

  /** Map<index 0..1023, typed chunk root> for one region file (cached). */
  async readRegion(file) {
    if (this.regionCache.has(file)) return this.regionCache.get(file);
    const chunks = new Map();
    const errors = [];
    const b = fs.readFileSync(file);
    for (let i = 0; i < 1024; i++) {
      const r = await decodeRegionChunk(b, file, i);
      if (!r) continue;
      if (r.error) errors.push({ index: i, error: r.error }); else chunks.set(i, r.tag);
    }
    chunks.errors = errors;
    for (const e of errors) this.noterIllisible(file, e.index, e.error);
    this.regionCache.set(file, chunks);
    this.cacheOrder.push(file);
    while (this.cacheOrder.length > this.maxCachedRegions) this.regionCache.delete(this.cacheOrder.shift());
    return chunks;
  }

  /**
   * 09/11/2026 : UN chunk d'une région, décodé seul (même décodage que readRegion) : une lecture de
   * bloc décodait les 1 024 chunks de sa région, puis à nouveau à la famille suivante (62 s sur
   * R01). Octets des régions et chunks décodés gardés dans deux caches bornés.
   */
  async regionChunk(file, i) {
    const full = this.regionCache.get(file);
    if (full) return full.get(i) || null;
    this._chunkLru ||= new Map();
    const key = `${file}#${i}`;
    if (this._chunkLru.has(key)) { const t = this._chunkLru.get(key); this._chunkLru.delete(key); this._chunkLru.set(key, t); return t; }
    this._fileLru ||= new Map();
    let b = this._fileLru.get(file);
    if (b) this._fileLru.delete(file); else b = fs.readFileSync(file);
    this._fileLru.set(file, b);
    while (this._fileLru.size > Number(process.env.MCCB_CACHE_FICHIERS || 32)) this._fileLru.delete(this._fileLru.keys().next().value);
    const r = await decodeRegionChunk(b, file, i);
    if (r?.error) this.noterIllisible(file, i, r.error);
    const tag = r && !r.error ? r.tag : null;
    this._chunkLru.set(key, tag);
    while (this._chunkLru.size > Number(process.env.MCCB_CACHE_CHUNKS || 4096)) this._chunkLru.delete(this._chunkLru.keys().next().value);
    return tag;
  }

  /**
   * Rapport F/G (F09) : chunk présent dans une région mais que ce lecteur ne décode pas. Un monde Java est toujours lu APRÈS la
   * normalisation par le code de Mojang (qui écarte et compte ce que le jeu lui-même ne lit pas) : ce qui reste est une limite de
   * lecture — publiée (`lecturesImpossibles`), jamais une absence.
   */
  noterIllisible(file, index, erreur) { (this.illisibles ||= new Map()).set(`${path.relative(this.root, file).replace(/\\/g, '/')}#${index}`, String(erreur).slice(0, 120)); }
  lecturesImpossibles() { return [...(this.illisibles || new Map())].map(([quoi, erreur]) => `${quoi} : ${erreur}`); }
  /** Ce chunk est-il présent mais illisible ? (à n'appeler qu'après l'avoir demandé ou parcouru) */
  chunkIllisible(dimId, cx, cz, kind = 'region') { return !!this.illisibles?.size && this.regionFileFor(dimId, cx, cz, kind).some((f) => this.illisibles.has(`${path.relative(this.root, f).replace(/\\/g, '/')}#${((cz & 31) << 5) | (cx & 31)}`)); }

  /**
   * Mission 13/12 (F05, H06, H09) : chunks d'une dimension présents dans une région mais non décodés par ce lecteur ({ cx, cz }), après
   * parcours (`chunks`, `chunksStream`, `regionDigest`) ou lecture. Jamais confondus avec des chunks absents.
   */
  chunksIllisibles(dimId, kind = 'region') {
    if (!this.illisibles?.size) return [];
    const out = [];
    for (const r of this.regionFiles(dimId, kind)) {
      const rel = path.relative(this.root, r.file).replace(/\\/g, '/');
      for (const k of this.illisibles.keys()) { if (!k.startsWith(`${rel}#`)) continue; const i = Number(k.slice(rel.length + 1)); out.push({ cx: r.rx * 32 + (i & 31), cz: r.rz * 32 + (i >> 5) }); }
    }
    return out;
  }
  /**
   * R115-01 — état d'un chunk, établi par une lecture : 'lu' | 'absent' (prouvé : aucun emplacement écrit) | 'illisible' (présent, ou région dont
   * l'en-tête manque à cet endroit). Seule réponse autorisée à la question « ce chunk manque-t-il ? » : `chunk()` rend null dans les deux
   * derniers cas.
   */
  async etatChunk(dimId, cx, cz, kind = 'region') { return (await this.chunk(dimId, cx, cz, kind)) ? 'lu' : this.chunkIllisible(dimId, cx, cz, kind) ? 'illisible' : 'absent'; }

  /** Toutes les régions d'une dimension lues une fois (les chunks illisibles sont alors connus). */
  async parcourir(dimId, kind = 'region') { for (const r of this.regionFiles(dimId, kind)) await this.readRegion(r.file); }

  regionFileFor(dimId, cx, cz, kind = 'region') {
    this.regionFiles(dimId, kind);
    return this._regionFiles.get(`${dimId}|${kind}`).byPos.get(`${Math.floor(cx / 32)},${Math.floor(cz / 32)}`) || [];
  }

  async chunk(dimId, cx, cz, kind = 'region') {
    for (const f of this.regionFileFor(dimId, cx, cz, kind)) {
      const c = await this.regionChunk(f, ((cz & 31) << 5) | (cx & 31));
      if (c) return c;
    }
    return null;
  }

  /** Iterate every chunk of a dimension: yields { cx, cz, tag }. */
  async *chunks(dimId, kind = 'region') {
    for (const r of this.regionFiles(dimId, kind)) {
      const chunks = await this.readRegion(r.file);
      for (const [i, tag] of chunks) yield { cx: r.rx * 32 + (i & 31), cz: r.rz * 32 + (i >> 5), tag, file: r.file };
    }
  }

  /** Decoded sections of a chunk: Map<sectionY, { palette:[{name,props}], idx:Uint16Array|null }>. */
  sections(chunkTag) {
    if (this.sectionCache.has(chunkTag)) return this.sectionCache.get(chunkTag);
    const out = new Map();
    const root = get(chunkTag, 'Level') || chunkTag;
    const secs = get(root, 'sections') || get(root, 'Sections');
    for (const s of plainList(secs)) {
      const y = numberOf(s.value.Y);
      const bs = s.value.block_states;
      if (!bs) continue;
      const pal = bs.value.palette;
      const palette = pal ? readPalette(pal) : [{ name: 'minecraft:air', props: {} }];
      const data = bs.value.data;
      // Audit r114 (C16) — section lue COMME LE JEU 26.3 (PalettedContainer, docs/reference/java-preuves-r114-26.3.txt) :
      //  • palette d'une entrée : tout le sous-chunk est ce bloc, le tableau d'indices éventuel est ignoré ;
      //  • palette multiple SANS indices, ou tableau de mauvaise longueur (trop court comme trop long) : REFUSÉE par le jeu ;
      //  • indice au-delà de la palette : aucune entrée à lire.
      // Avant : indices manquants lus 0 (16 cellules écrites + 4 080 « palette[0] »), section acceptée.
      let idx = null, invalide = null;
      if (palette.length > 1) {
        if (!data) invalide = 'palette multiple sans indices (refusée par le jeu)';
        else {
          idx = unpack(data.value, palette.length, 4);
          const attendu = Math.ceil(4096 / Math.floor(64 / Math.max(4, Math.ceil(Math.log2(palette.length)))));
          if (data.value.length !== attendu) invalide = `tableau d'indices de ${data.value.length} longs au lieu de ${attendu} (refusé par le jeu)`;
          else if (idx.maxIdx >= palette.length) invalide = `indice ${idx.maxIdx} hors d'une palette de ${palette.length} entrées`;
        }
      }
      out.set(y, { palette, idx, ...(invalide ? { invalide } : {}) });
    }
    this.sectionCache.set(chunkTag, out);
    return out;
  }

  /** { name, props } of the block at world coordinates, null when the chunk is ABSENT, `{ name: '?', nonDecode }` when it is present but unreadable (R115-01 : comme le lecteur Bedrock). */
  async blockAt(dimId, x, y, z) {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16); const c = await this.chunk(dimId, cx, cz);
    if (!c) return this.chunkIllisible(dimId, cx, cz) ? { name: '?', props: {}, nonDecode: true, chunkIllisible: true } : null;
    return this.blockInChunk(c, x, y, z);
  }

  blockInChunk(chunkTag, x, y, z) {
    const s = this.sections(chunkTag).get(Math.floor(y / 16));
    if (!s) return { name: 'minecraft:air', props: {}, missingSection: true };
    if (s.invalide) return { name: '?', props: {}, invalidSection: s.invalide }; // jamais lu comme de l'air (C16)
    const i = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
    const p = s.idx ? s.palette[s.idx[i]] : s.palette[0];
    return p || { name: '?', props: {}, badIndex: true };
  }

  /** Block entities of a chunk keyed "x,y,z". */
  blockEntities(chunkTag) {
    if (chunkTag && typeof chunkTag === 'object') {
      this.beCache ||= new WeakMap();
      const hit = this.beCache.get(chunkTag);
      if (hit) return hit;
      const m = this._blockEntities(chunkTag);
      this.beCache.set(chunkTag, m);
      return m;
    }
    return this._blockEntities(chunkTag);
  }

  _blockEntities(chunkTag) {
    const root = get(chunkTag, 'Level') || chunkTag;
    const list = get(root, 'block_entities') || get(root, 'TileEntities');
    const m = new Map();
    for (const be of plainList(list)) {
      const k = `${numberOf(be.value.x)},${numberOf(be.value.y)},${numberOf(be.value.z)}`;
      // (G08) doublons gardés. Le jeu Java 26.3 range les blocs-entités dans une table par position (docs/reference/java-preuves-fg-26.3.txt
      // § 4) et la normalisation a déjà retiré ceux que le bloc n'accepte pas : le DERNIER est celui du jeu.
      if (m.has(k)) (m.doublons ||= new Map()).set(k, [...(m.doublons.get(k) || [m.get(k)]), be]);
      m.set(k, be);
    }
    return m;
  }

  async blockEntityAt(dimId, x, y, z) {
    const c = await this.chunk(dimId, Math.floor(x / 16), Math.floor(z / 16));
    if (!c) return null;
    return this.blockEntities(c).get(`${x},${y},${z}`) || null;
  }

  /**
   * R128-73 (audit n° 11) — `hit_direction` d'un bloc suspect : seule clé d'un bloc-entité que le jeu LIT sans jamais la réécrire (javap 26.3 des 125 classes :
   * docs/reference/java-cles-lues-non-reecrites-26.3-r128.txt) ; elle manque donc au monde normalisé et se lit dans le monde écrit par le convertisseur.
   * Valeur telle que le jeu la lit (octet, Direction.from3DDataValue : |v % 6|) ; undefined = aucune direction.
   */
  async directionBrossage(dimId, x, y, z) {
    if (!this.rawRoot || !fs.existsSync(path.join(this.rawRoot, 'level.dat'))) return undefined;
    this._brut ||= JavaWorld.open(this.rawRoot).then((w) => {
      w.maxCachedRegions = 2; // monde d'avant 26.x : `dimensions/minecraft/…` peut n'avoir que `data/`, les régions restent dans l'ancien dossier (WorldSwitch J01, J03)
      for (const d of w.dimensions()) if (!fs.existsSync(d.region)) { const a = d.inactive?.find((x) => fs.existsSync(x.region)); if (a) d.region = a.region; }
      return w;
    });
    const h = get(await (await this._brut).blockEntityAt(dimId, x, y, z), 'hit_direction');
    return h && ['byte', 'short', 'int', 'long', 'float', 'double'].includes(h.type) ? Math.abs(((Math.trunc(numberOf(h)) << 24) >> 24) % 6) : undefined;
  }

  /** All entities of a dimension: entity files + entities still pending in proto-chunks. */
  // 06/11/2026 : parcours COMPLET d'une dimension, chunk par chunk, sans rien garder en cache.
  // `chunks()` décode puis garde des régions entières (cache) : sur une sortie aux chunks lourds
  // (Chunker J04 : ~2 Mo de tas par chunk décodé, 35 régions), la recherche des entités dépassait
  // 22 Go. Même lecture (mêmes chunks, mêmes erreurs ignorées ici), sans rétention.
  async *chunksStream(dimId, kind = 'region') {
    for (const r of this.regionFiles(dimId, kind)) {
      const b = fs.readFileSync(r.file);
      for (let i = 0; i < 1024; i++) {
        const d = await decodeRegionChunk(b, r.file, i); if (!d) continue; // (R115-01) un seul décodage pour les trois parcours
        if (d.error) { this.noterIllisible(r.file, i, d.error); continue; } // (F09) avant : ignoré en silence
        yield { cx: r.rx * 32 + (i & 31), cz: r.rz * 32 + (i >> 5), tag: d.tag, file: r.file };
      }
    }
  }

  /**
   * 09/11/2026 : UN passage sur les régions d'une dimension, gardé, pour les lectures qui n'ont besoin
   * que de quelques clés (entités en attente, statut, structures) : avant, entités et structures
   * décompressaient et décodaient chaque région chacune de leur côté. Ordre et chunks illisibles
   * ignorés : ceux de chunksStream. `hasBlocks` = javaChunkHasBlocks sur le chunk complet.
   */
  async regionDigest(dimId) {
    this._digest ||= new Map();
    if (!this._digest.has(dimId)) {
      const list = [];
      for await (const { cx, cz, tag, file } of this.chunksStream(dimId, 'region')) {
        const v = {};
        for (const k of DIGEST_KEYS) if (Object.prototype.hasOwnProperty.call(tag.value, k)) v[k] = materializeLongArrays(tag.value[k]);
        list.push({ cx, cz, file, tag: { type: tag.type, name: tag.name, value: v }, hasBlocks: javaChunkHasBlocks(get(tag, 'Level') || tag) });
      }
      this._digest.set(dimId, list);
    }
    return this._digest.get(dimId);
  }

  async entities(dimId) {
    const out = [];
    for await (const { cx, cz, tag } of this.chunksStream(dimId, 'entities')) {
      for (const e of plainList(get(tag, 'Entities'))) out.push({ tag: materializeLongArrays(e), chunk: [cx, cz], origin: 'entity_storage' });
    }
    for (const { cx, cz, tag } of await this.regionDigest(dimId)) {
      const root = get(tag, 'Level') || tag;
      const status = plain(get(root, 'Status'));
      for (const e of plainList(get(root, 'entities') || get(root, 'Entities'))) {
        out.push({ tag: e, chunk: [cx, cz], origin: 'proto_chunk', chunkStatus: status });
      }
    }
    return out;
  }

  playerFiles() {
    // Audit r114 (I26) : `players/data` (disposition 26.x) quand il existe, sinon `playerdata` — jamais les deux (un joueur présent dans les deux
    // dossiers était lu deux fois). R116 (N04/U08) : disposition moderne PRÉSENTE MAIS VIDE et ancienne remplie — la priorité native n'est pas établie
    // (avant : l'ancienne était lue comme active, contrairement à ce commentaire) ; ses joueurs sont rendus `ambigu` (contenu inconnu, jamais lu).
    const lister = (rel) => { const dir = path.join(this.root, rel); return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.dat$/.test(f)).map((f) => ({ uuid: f.replace(/\.dat$/, ''), file: path.join(dir, f) })) : null; };
    const moderne = lister(path.join('players', 'data')), ancien = lister('playerdata');
    if (moderne?.length) return moderne;
    if (moderne && ancien?.length) { for (const a of ancien) this.noterIllisible(a.file, 0, 'disposition de joueurs ambiguë (players/data vide, playerdata rempli)'); return ancien.map((a) => ({ ...a, ambigu: true })); }
    return ancien || [];
  }

  async readDat(rel) {
    const f = path.join(this.root, rel);
    if (!fs.existsSync(f)) return null;
    return parseNbt(fs.readFileSync(f));
  }

  /**
   * R115-01 — donnée sauvegardée en trois états : { etat: 'absent' } | { etat: 'lu', rel, tag } | { etat: 'illisible', erreur }. Un fichier présent
   * que ce lecteur ne décode pas est noté (`lecturesImpossibles`), jamais absent, et n'arrête plus la notation.
   */
  async donnee(name, dimId = null, opts = {}) {
    try { const t = await this.savedData(name, dimId, opts); return t ? { etat: 'lu', ...t } : { etat: 'absent' }; } catch (e) { const erreur = String(e.message || e).slice(0, 120); (this.illisibles ||= new Map()).set(`donnée ${dimId ? `${dimId} ` : ''}${name}`, erreur); return { etat: 'illisible', erreur }; }
  }
  /** Dossiers de données du monde, chacun UNE fois (R115-13) : le dossier global est aussi celui de l'Overworld dans l'ancienne disposition. */
  dossiersDonnees() {
    const vus = new Set(), out = []; const cle = (p) => { const x = path.resolve(p); return process.platform === 'win32' ? x.toLowerCase() : x; };
    for (const [dir, prefixe] of [[path.join(this.root, 'data'), 'data'], ...this.dimensions().map((d) => [d.data, `dimension ${d.id}`])]) { if (vus.has(cle(dir))) continue; vus.add(cle(dir)); out.push({ dir, prefixe }); }
    return out;
  }
  /**
   * R115-13 — cartes du monde, une entrée par IDENTIFIANT, la même pour le registre, l'appariement et les références d'objets. Deux dispositions
   * (`data/minecraft/maps/<id>.dat`, `data/map_<id>.dat`) : contenus identiques = un alias ; contenus différents sous un même identifiant =
   * collision CONTRADICTOIRE, exposée (laquelle le jeu garde n'est pas mesuré), jamais départagée par l'ordre de lecture.
   * Rend [{ id, etat: 'lu' | 'illisible' | 'contradictoire', data?, erreur? }] trié par identifiant.
   */
  async cartes() {
    if (this._cartes) return this._cartes;
    const par = new Map();
    for (const [dir, re] of [[path.join(this.root, 'data', 'minecraft', 'maps'), /^(-?\d+)\.dat$/], [path.join(this.root, 'data'), /^(?:map_)?(-?\d+)\.dat$/]]) {
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).sort()) {
        const m = re.exec(f); if (!m) continue; const id = String(Number(m[1])); const file = path.join(dir, f); let x;
        try { const data = plain(await parseNbt(fs.readFileSync(file)))?.data; x = data && typeof data === 'object' ? { id, etat: 'lu', data } : { id, etat: 'illisible', erreur: 'aucune donnée de carte' }; } catch (e) { x = { id, etat: 'illisible', erreur: String(e.message || e).slice(0, 120) }; }
        if (x.etat === 'illisible') (this.illisibles ||= new Map()).set(path.relative(this.root, file).replace(/\\/g, '/'), x.erreur);
        (par.get(id) || par.set(id, []).get(id)).push(x);
      }
    }
    const canon = (d) => JSON.stringify(d, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
    return (this._cartes = [...par].sort(([a], [b]) => Number(a) - Number(b)).map(([id, l]) => (l.length === 1 ? l[0] : l.some((x) => x.etat !== 'lu') ? { id, etat: 'illisible', erreur: 'deux fichiers pour cet identifiant, dont un illisible' } : new Set(l.map((x) => canon(x.data))).size === 1 ? l[0] : { id, etat: 'contradictoire', erreur: 'deux fichiers de contenus différents pour cet identifiant' })));
  }

  /** Saved data file in either layout: data/minecraft/<n>.dat or data/<n>.dat. */
  async savedData(name, dimId = null, { propreALaDimension = false } = {}) {
    const bases = [];
    if (dimId) {
      const d = this.dimension(dimId);
      if (d) bases.push(path.relative(this.root, d.data));
      // dimension sans région (jamais visitée) : son dossier de données 26.x peut exister quand même (combat du dragon neuf)
      else if (/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(dimId)) bases.push(path.join('dimensions', ...dimId.split(':'), 'data'));
    }
    // `propreALaDimension` : donnée que le jeu 26.x ne lit QUE dans le dossier de la dimension (combat du dragon, raids).
    if (!propreALaDimension) bases.push('data');
    for (const b of bases) {
      for (const rel of [path.join(b, 'minecraft', `${name}.dat`), path.join(b, `${name}.dat`)]) {
        const t = await this.readDat(rel);
        if (t) return { rel, tag: t };
      }
    }
    return null;
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────
/**
 * Chunk `i` of a region file's bytes: null (absent), { tag } or { error } — the ONE decoding of every reader of this file. R115-01 : fichier vide
 * (0 octet) = région sans chunk ; en-tête tronqué = emplacement INCONNU pour les chunks dont l'entrée manque (illisible), les autres lus normalement.
 */
async function decodeRegionChunk(b, file, i) {
  if (!b.length) return null;
  if (i * 4 + 4 > b.length) return { error: `en-tête de région tronqué (${b.length} octets)` };
  const loc = b.readUInt32BE(i * 4);
  const off = loc >>> 8, cnt = loc & 0xff;
  if (!off || !cnt) return null;
  const pos = off * 4096;
  try {
    if (pos + 5 > b.length) throw new Error('sector beyond end of file');
    const len = b.readUInt32BE(pos);
    let ct = b[pos + 4];
    let payload;
    if (ct & 0x80) {
      const m = path.basename(file).match(REGION_RE);
      const cx = +m[1] * 32 + (i & 31), cz = +m[2] * 32 + (i >> 5);
      payload = fs.readFileSync(path.join(path.dirname(file), `c.${cx}.${cz}.mcc`));
      ct &= 0x7f;
    } else payload = b.subarray(pos + 5, pos + 4 + len);
    let raw;
    if (ct === 1) raw = zlib.gunzipSync(payload);
    else if (ct === 2) raw = zlib.inflateSync(payload);
    else if (ct === 3) raw = payload;
    else throw new Error(`unsupported compression type ${ct}`);
    return { tag: await parseNbt(raw) };
  } catch (e) {
    return { error: String(e.message || e) };
  }
}

// Clés racine d'un chunk lues par entities() et javaStructureIndex() (Level : ancien format, gardé entier).
const DIGEST_KEYS = ['Level', 'Status', 'structures', 'entities', 'Entities'];

/** Does a Java chunk hold any block other than air? (read from the palettes only) */
export function javaChunkHasBlocks(root) {
  for (const s of plainList(get(root, 'sections') || get(root, 'Sections'))) {
    const bs = s.value.block_states;
    if (!bs) continue;
    for (const p of readPalette(bs.value.palette)) if (!/^minecraft:(cave_|void_)?air$/.test(p.name)) return true;
  }
  return false;
}
export function plainList(t) {
  if (!t || t.type !== 'list') return [];
  return (t.value.value || []).map((v) => ({ type: t.value.type, value: v }));
}
function numberOf(t) {
  if (t == null) return undefined;
  const v = t.value;
  return typeof v === 'number' ? v : Number(plain(t));
}

/** Palette entries in any of the four 26.x forms (+ legacy Name/Properties). */
export function readPalette(pal) {
  return plainList(pal).map((e) => readPaletteEntry(e));
}
export function readPaletteEntry(e) {
  if (e.type === 'string') return { name: e.value, props: {}, form: 'string' };
  const v = e.value;
  if (v.Name) return { name: v.Name.value, props: propsOf(v.Properties), form: 'Name/Properties' };
  if (v.id && v.id.type === 'string') return { name: v.id.value, props: propsOf(v.properties), form: 'id/properties' };
  if (v[''] && v[''].type === 'string') return { name: v[''].value, props: {}, form: 'empty-key' };
  return { name: '?', props: {}, form: 'unknown', raw: plain(e) };
}
function propsOf(t) {
  const o = {};
  if (t && t.type === 'compound') for (const [k, v] of Object.entries(t.value)) o[k] = String(v.value);
  return o;
}

/** Unpack a packed long array (1.16+ layout: entries never span two longs). */
/**
 * R116 (lot A, U03) — cellules de biomes d'UNE section Java, lues comme PalettedContainer (même règle que les blocs, C16) : palette d'une entrée =
 * section uniforme (indices ignorés) ; palette multiple SANS indices, ou tableau d'une autre longueur que celle du format = REFUSÉ par le jeu
 * (« Missing values for non-zero storage », SimpleBitStorage) : toutes les cellules INCONNUES et la raison dite. Avant, `unpack` complétait les mots
 * manquants par des zéros : trois variantes tronquées étaient lues « plains » et jugées conformes. Rend { vals: Array(64), invalide? }.
 */
export function biomesSection(b) {
  const pal = (b?.palette?.value?.value || []).map(String), inconnu = () => Array(64).fill(undefined);
  if (!pal.length) return { vals: inconnu(), invalide: 'palette de biomes vide' };
  if (pal.length === 1) return { vals: Array(64).fill(pal[0]) };
  const bits = Math.ceil(Math.log2(pal.length)), attendu = Math.ceil(64 / Math.floor(64 / bits));
  if (!b.data) return { vals: inconnu(), invalide: 'palette de biomes multiple sans indices (refusée par le jeu)' };
  if (b.data.value.length !== attendu) return { vals: inconnu(), invalide: `tableau d'indices de biomes de ${b.data.value.length} longs au lieu de ${attendu} (refusé par le jeu)` };
  const idx = unpack(b.data.value, pal.length, 1), vals = Array.from({ length: 64 }, (_, i) => pal[idx[i]]);
  return vals.some((v) => v === undefined) ? { vals, invalide: 'indice de biome hors palette' } : { vals };
}
export function unpack(longs, paletteSize, minBits) {
  const bits = Math.max(minBits, Math.ceil(Math.log2(Math.max(paletteSize, 1))));
  const perLong = Math.floor(64 / bits);
  const mask = bits >= 32 ? 0xffffffff : (1 << bits) - 1;
  const out = new Uint16Array(4096);
  let max = 0;
  for (let i = 0; i < 4096; i++) {
    const li = Math.floor(i / perLong);
    const off = (i % perLong) * bits;
    const pair = longs[li];
    if (!pair) break;
    const hi = pair[0] >>> 0, lo = pair[1] >>> 0;
    let v;
    if (off + bits <= 32) v = (lo >>> off) & mask;
    else if (off >= 32) v = (hi >>> (off - 32)) & mask;
    else {
      const lowBits = 32 - off;
      v = ((lo >>> off) | ((hi & ((1 << (bits - lowBits)) - 1)) << lowBits)) & mask;
    }
    out[i] = v; if (v > max) max = v;
  }
  out.maxIdx = max;
  return out;
}
