// Banc de mutations — UNE erreur contrôlée par mutation, injectée dans une COPIE d'une sortie réelle.
// `attendu` = ce que l'audit du 05/12/2026 prédit : `detectee` (témoin : le correcteur doit la voir),
// `invisible` (trou : aucune assertion ne change), `non-evaluee` (rangée en NON ÉVALUÉ), `faux-echec`.
// Le banc mesure ce qui se passe réellement ; la prédiction ne sert qu'à signaler les surprises.
// 13/12/2026 (G21, G22) : `attendu` = comportement JUSTE aujourd'hui, plus la prédiction de l'audit du 05/12 (« invisible » pour des trous
// corrigés depuis). `sans-ecart` : la mutation ne change rien pour le jeu ou n'est pas jugeable (règles 86, 88, carte identique…) — ni perte,
// ni aggravation. `vise` : sujets SANS position que la mutation touche (monde, joueur, dimension) ; sans lui et sans cible positionnée
// retrouvée, le banc répond « cible-introuvable », jamais « détectée ».
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseChunkKey } from '../lib/bedrock/world.mjs';
import * as O from './outils.mjs';

const DIMS = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };
const WS = '03-conversions-worldswitch-c33';
const CH = '03-conversions-chunker-1.21.0';
const F_BLOC = ['block', 'terrain'], F_BE = ['block_entity', 'item_stack'], F_ENT = ['entity', 'entity_extra'], TOUT = null;

// ── aides Bedrock ─────────────────────────────────────────────────────────
const posCle = (p) => `${p.dim}|${p.pos.join(',')}`;
function posSujets(ctx, fam = 'block') { return ctx.memo(`pos-${fam}`, () => new Set(ctx.sujets.filter((s) => s.family === fam && s.locator?.pos).map((s) => posCle({ dim: s.locator.dim, pos: s.locator.pos.map(Math.floor) })))); }
function chunksSujets(ctx) { return ctx.memo('chunks', () => new Set(ctx.sujets.filter((s) => s.locator?.pos && s.locator.dim).map((s) => `${s.locator.dim}|${Math.floor(s.locator.pos[0] / 16)},${Math.floor(s.locator.pos[2] / 16)}`))); }
const sujet = (ctx, pred) => ctx.sujets.find(pred);
// Positions (bloc) de TOUS les sujets du registre : une mutation ne vise que ce que le registre contrôle.
function posTousSujets(ctx) { return ctx.memo('pos-tous', () => new Set(ctx.sujets.filter((s) => s.locator?.pos && s.locator.dim).map((s) => posCle({ dim: s.locator.dim, pos: s.locator.pos.map(Math.floor) })))); }
// Acteurs que le jeu charge : ceux qu'une liste `digp` de chunk référence (les autres sont ignorés par le jeu et par le correcteur).
async function acteursListes(ctx) {
  return ctx.memo('acteurs-listes', async () => { const set = new Set(); for (const [k, v] of await ctx.cles()) if (k.toString('latin1').startsWith('digp')) for (let o = 0; o + 8 <= v.length; o += 8) set.add(v.subarray(o, o + 8).toString('hex')); return set; });
}

async function modifierBE(ctx, choisir, changer, { exigeSujet = true } = {}) {
  for (const [k, v] of await ctx.cles()) {
    const c = parseChunkKey(k); if (!c || c.tag !== O.TAG.BlockEntity) continue;
    const tags = O.lireTousLE(v);
    for (const t of tags) { const p = O.simple(t); if (choisir(p, c) && (!exigeSujet || posTousSujets(ctx).has(posCle({ dim: DIMS[c.dim], pos: [p.x, p.y, p.z] })))) { ctx.cible = { dim: DIMS[c.dim], pos: [p.x, p.y, p.z] }; const d = changer(t, p); await ctx.bd.put(k, O.ecrireTousLE(tags)); return d; } }
  }
  throw new Error('cible introuvable (bloc-entité)');
}
const estActeur = (k) => k.length === 19 && k.toString('latin1').startsWith('actorprefix');
async function modifierActeur(ctx, choisir, changer) {
  const listes = await acteursListes(ctx);
  for (const [k, v] of await ctx.cles()) {
    if (!estActeur(k) || !listes.has(k.subarray(11).toString('hex'))) continue;
    const t = O.lireUnLE(v).tag; const p = O.simple(t);
    if (choisir(p)) { ctx.cible = { pos: p.Pos }; const r = await changer(t, p, k); if (r?.supprimer) { await ctx.bd.del(k); return r.desc; } await ctx.bd.put(k, O.ecrireLE(t)); return r; }
  }
  throw new Error('cible introuvable (acteur)');
}
async function dupliquerActeur(ctx, choisir, decalage, copies = 1) {
  const cles = await ctx.cles();
  for (const [k, v] of cles) {
    if (!estActeur(k)) continue;
    const p = O.simple(O.lireUnLE(v).tag); if (!choisir(p)) continue;
    const uid = k.subarray(11); ctx.cible = { pos: p.Pos };
    const digp = cles.find(([dk, dv]) => dk.toString('latin1').startsWith('digp') && dv.indexOf(uid) >= 0 && dv.indexOf(uid) % 8 === 0);
    if (!digp) continue;
    let liste = digp[1];
    for (let n = 0; n < copies; n++) {
      const t = O.lireUnLE(v).tag; const nu = O.nouvelUid();
      t.value.UniqueID = O.uidLong(nu);
      const pos = t.value.Pos.value.value; t.value.Pos.value.value = pos.map((x, i) => x + decalage[i] * (n + 1));
      await ctx.bd.put(Buffer.concat([Buffer.from('actorprefix', 'latin1'), nu]), O.ecrireLE(t));
      liste = Buffer.concat([liste, nu]);
    }
    await ctx.bd.put(digp[0], liste);
    return `${p.identifier} @ ${p.Pos.map((x) => x.toFixed(1)).join(' ')} ×${copies} (décalage ${decalage.join(',')})`;
  }
  throw new Error('cible introuvable (acteur à dupliquer)');
}
/** Modifie une entrée de palette de la couche 0 d'un sous-chunk. `garde(positions)` décide si le sous-chunk convient. */
async function modifierPalette(ctx, { dim = 0, nom, garde, changer, si = null }) {
  for (const [k, v] of await ctx.cles()) {
    const c = parseChunkKey(k); if (!c || c.tag !== O.TAG.SubChunk || c.dim !== dim) continue;
    let sc; try { sc = O.decoderSousChunk(v); } catch { continue; }
    const c0 = sc.couches[0]; if (!c0) continue;
    const i = c0.palette.findIndex((t) => O.nomPalette(t) === nom && (!si || si(O.simple(t)))); if (i < 0) continue;
    const positions = [];
    for (let j = 0; j < 4096; j++) if ((c0.idx ? c0.idx[j] : 0) === i) positions.push({ dim: DIMS[dim], pos: [c.cx * 16 + (j >> 8), c.sub * 16 + (j & 15), c.cz * 16 + ((j >> 4) & 15)] });
    if (garde && !garde(positions, c)) continue;
    ctx.cible = positions.find((q) => posSujets(ctx).has(posCle(q))) || positions[0]; ctx.cible = { ...ctx.cible, sous_chunk: [c.cx, c.sub, c.cz] };
    const pal = c0.palette.slice(); const t = JSON.parse(JSON.stringify(pal[i])); changer(t); pal[i] = t;
    await ctx.bd.put(k, O.reecrirePalette(sc, 0, pal));
    return `${nom} → ${O.nomPalette(t)} dans le sous-chunk ${c.cx},${c.sub},${c.cz} (${positions.length} blocs)`;
  }
  throw new Error(`cible introuvable (palette ${nom})`);
}
const sansSujet = (ctx) => (pos) => !pos.some((p) => posSujets(ctx).has(posCle(p)));
const avecSujet = (ctx) => (pos) => pos.some((p) => posSujets(ctx).has(posCle(p)));
async function chunkAvecSujetBloc(ctx, nomJava) {
  const s = sujet(ctx, (x) => x.family === 'block' && x.expected?.name === nomJava);
  if (!s) throw new Error(`cible introuvable (sujet ${nomJava})`);
  return { s, cx: Math.floor(s.locator.pos[0] / 16), cz: Math.floor(s.locator.pos[2] / 16), dim: { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 }[s.locator.dim] };
}
const items = (t) => O.champ(t, 'Items')?.value?.value || [];
async function modifierObjet(ctx, choisirObjet, changer) {
  return modifierBE(ctx, (p) => Array.isArray(p.Items) && p.Items.some(choisirObjet), (t, p) => {
    const it = items(t).find((x) => choisirObjet(O.simple({ type: 'compound', value: x })));
    return `${p.id} @${p.x},${p.y},${p.z} : ${changer(it)}`;
  });
}


/** Essaie chaque sujet qui convient jusqu'à ce qu'une modification réussisse. */
function essayerSujets(ctx, pred, fn) {
  let derniere = null;
  for (const s of ctx.sujets.filter(pred)) { try { return fn(s); } catch (e) { derniere = e; } }
  throw new Error(`cible introuvable (${derniere?.message || 'aucun sujet'})`);
}

// ── aides Java ────────────────────────────────────────────────────────────
function paletteJava(ctx, s, changer) {
  const [x, y, z] = s.locator.pos; ctx.cible = { dim: s.locator.dim, pos: s.locator.pos };
  return O.modifierChunkJava(ctx.root, s.locator.dim, 'region', x, z, (ch) => {
    const sec = O.sectionJava(ch, y); if (!sec) throw new Error('section absente');
    const pal = sec.block_states.value.palette.value.value; let n = 0;
    for (const e of pal) { const avant = e.Name.value; if (changer(e)) n++; void avant; }
    if (!n) throw new Error('aucune entrée de palette changée');
    return `${n} entrée(s) de palette changée(s) dans la section de ${s.locator.pos.join(' ')} (${s.expected.name})`;
  });
}

// ── aides de l'audit O16 (06/12/2026) ─────────────────────────────────────────
const DIM_N = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
/** Chunks des sujets terrain (dimension donnée) dont l'aspect `aspect` est jugé au niveau `niveau`. */
const chunksTerrain = (ctx, dim, aspect, niveau = 'direct') => ctx.sujets.filter((x) => x.family === 'terrain' && x.locator.chunk && x.locator.dim === dim && x.aspects?.[aspect] && !/^N[EA]:/.test(String(x.aspects[aspect][niveau]))).map((x) => x.locator.chunk);
/** Java : modifie le premier chunk (parmi `chunks`) où `fn(chunk)` réussit. */
function chunkJavaQuiConvient(ctx, dim, chunks, fn) {
  let derniere = null;
  for (const [cx, cz] of chunks) { try { const d = O.modifierChunkJava(ctx.root, dim, 'region', cx * 16, cz * 16, (ch) => fn(ch, cx, cz)); ctx.cible = { dim, chunk: [cx, cz] }; return d; } catch (e) { derniere = e; } }
  throw new Error(`cible introuvable (${derniere?.message || 'aucun chunk'})`);
}
/** Bedrock : vide l'eau de la COUCHE 1 d'un sous-chunk d'un chunk jugé, là où la couche 0 a un bloc (bloc noyé). */
async function retirerEauCouche1(ctx, chunks) {
  const ok = new Set(chunks.map((c) => c.join(',')));
  for (const [k, v] of await ctx.cles()) {
    const c = parseChunkKey(k); if (!c || c.tag !== O.TAG.SubChunk || c.dim !== 0 || !ok.has(`${c.cx},${c.cz}`)) continue;
    let sc; try { sc = O.decoderSousChunk(v); } catch { continue; }
    const [c0, c1] = sc.couches; if (!c1) continue;
    const iEau = c1.palette.findIndex((t) => /^minecraft:(flowing_)?water$/.test(O.nomPalette(t))); if (iEau < 0) continue;
    let n = 0; for (let j = 0; j < 4096; j++) if ((c1.idx ? c1.idx[j] : 0) === iEau) { const nm = O.nomPalette(c0.palette[c0.idx ? c0.idx[j] : 0]); if (!/air|water/.test(nm)) n++; }
    if (!n) continue;
    const pal = c1.palette.slice(); pal[iEau] = { type: 'compound', name: '', value: { name: O.S('minecraft:air'), states: { type: 'compound', value: {} }, version: pal[iEau].value.version } };
    await ctx.bd.put(k, O.reecrirePalette(sc, 1, pal)); ctx.cible = { dim: 'minecraft:overworld', chunk: [c.cx, c.cz] };
    return `eau de la couche 1 retirée dans le sous-chunk ${c.cx},${c.sub},${c.cz} (${n} blocs noyés)`;
  }
  throw new Error('cible introuvable (bloc noyé en couche 1)');
}

// ── aides de la suite du contre-audit r114 (09/12/2026) ─────────────────────────
// nom SANS espace de noms (« minecraft » contient « raft ») ; mots entiers séparés par « _ »
const NON_CREATURE_RE = /(^|_)(arrow|trident|minecart|boat|raft|item|armor_stand|frame|painting|experience_orb|firework_rocket|potion|snowball|egg|ender_pearl|falling_block|tnt|leash_knot|marker|display|interaction|fireball|wind_charge|area_effect_cloud)($|_)/;
const NON_CREATURE = { test: (id) => NON_CREATURE_RE.test(String(id).replace(/^minecraft:/, '')) };
/** Java : modifie l'entité (créature) d'un sujet dont l'aspect `data` est jugé au retour — la plus proche de la position du sujet. */
function creatureJava(ctx, changer) {
  const conforme = (s) => !ctx.temoin || ctx.temoin.get(`${s.id}|data|roundtrip`)?.status === 'PASS';
  return essayerSujets(ctx, (s) => s.family === 'entity' && s.locator?.pos && s.expected?.id && !NON_CREATURE.test(s.expected.id) && s.aspects?.data && !/^N[EA]:/.test(String(s.aspects.data.roundtrip)) && conforme(s), (s) => {
    const [x, , z] = s.locator.pos; ctx.cible = { dim: s.locator.dim, pos: s.locator.pos };
    return O.modifierChunkJava(ctx.root, s.locator.dim, 'entities', x, z, (ch) => {
      const L = ch.value.Entities?.value?.value; if (!L) throw new Error('chunk sans entités');
      let best = null, d = 1e9;
      for (const e of L) { if (e.id?.value !== s.expected.id) continue; const q = e.Pos.value.value; const dd = Math.hypot(q[0] - s.locator.pos[0], q[2] - s.locator.pos[2]); if (dd < d) { d = dd; best = e; } }
      if (!best || d > 2) throw new Error('créature introuvable');
      return changer(best, s);
    });
  });
}
/** Bedrock : met l'indice d'UNE cellule (bloc d'un sujet) hors de la palette de la couche 0. */
async function indiceHorsPalette(ctx) {
  for (const s of ctx.sujets.filter((x) => x.family === 'block' && x.locator?.pos && x.locator.dim === 'minecraft:overworld')) {
    const [x, y, z] = s.locator.pos; const cx = Math.floor(x / 16), cz = Math.floor(z / 16), sy = Math.floor(y / 16);
    const k = O.cleChunk(0, cx, cz, O.TAG.SubChunk, sy); const v = await ctx.bd.get(k); if (!v) continue;
    let sc; try { sc = O.decoderSousChunk(v); } catch { continue; }
    const c = sc.couches[0]; if (!c || !c.bits) continue;
    const masque = (1 << c.bits) - 1; if (masque < c.palette.length) continue;
    const i = ((x & 15) << 8) | ((z & 15) << 4) | (y & 15); const par = Math.floor(32 / c.bits);
    const o = c.debut + 1 + Math.floor(i / par) * 4; const dec = (i % par) * c.bits;
    const b = Buffer.from(v); b.writeUInt32LE(((b.readUInt32LE(o) & ~(masque << dec)) | (masque << dec)) >>> 0, o);
    await ctx.bd.put(k, b); ctx.cible = { dim: s.locator.dim, pos: s.locator.pos };
    return `indice ${masque} (palette de ${c.palette.length}) à ${s.locator.pos.join(' ')} (${s.expected.name})`;
  }
  throw new Error('cible introuvable (sous-chunk à bits libres)');
}
/** Bedrock : ajoute une zone 0x39 de monument (type 3) dans un chunk jugé que la source ne couvre d'aucune structure. */
async function zoneMonumentAjoutee(ctx) {
  const inv = ctx.sujets.find((x) => x.family === 'structure' && x.locator?.kind === 'structures_ajoutees' && x.locator.dim === 'minecraft:overworld');
  const couverts = new Set((inv?.expected?.attendus_bedrock || []).map((k) => k.split('|')[0]));
  for (const [cx, cz] of chunksTerrain(ctx, 'minecraft:overworld', 'blocks')) {
    if (couverts.has(`${cx},${cz}`)) continue;
    const k = O.cleChunk(0, cx, cz, 0x39); const avant = await ctx.bd.get(k);
    const n = avant ? avant.readInt32LE(0) : 0; const e = Buffer.alloc(25); [cx * 16, 40, cz * 16, cx * 16 + 15, 60, cz * 16 + 15].forEach((w, j) => e.writeInt32LE(w, 4 * j)); e[24] = 3;
    const t = Buffer.alloc(4); t.writeInt32LE(n + 1, 0);
    // cible = le sujet GLOBAL d'inventaire des structures ajoutées (aucune cible positionnée) : seule sa détection compte
    await ctx.bd.put(k, Buffer.concat([t, avant ? avant.subarray(4) : Buffer.alloc(0), e])); ctx.cible = undefined;
    return `zone 0x39 de monument ajoutée au chunk ${cx},${cz}`;
  }
  throw new Error('cible introuvable (chunk non couvert)');
}

export const MUTATIONS = [
  // ── Témoins : le correcteur DOIT les voir ───────────────────────────────
  { id: 'T1', constat: 'témoin', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', titre: 'porte-armure supprimé',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:armor_stand', (t, p) => ({ supprimer: true, desc: `armor_stand @ ${p.Pos.map((x) => x.toFixed(1)).join(' ')}` })) },
  { id: 'T2', constat: 'témoin', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'lit (sujet) remplacé par de la pierre',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:bed', garde: avecSujet(ctx), changer: (t) => { t.value.name.value = 'minecraft:stone'; t.value.states.value = {}; } }) },
  { id: 'T3', constat: 'témoin', monde: 'B02', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'objet retiré d’un coffre (sortie Java)',
    appliquer: (ctx) => { const s = sujet(ctx, (x) => x.family === 'item_stack' && /Chest/.test(x.expected.container)); if (!s) throw new Error('cible introuvable');
      const [x, y, z] = s.locator.pos; ctx.cible = { dim: s.locator.dim, pos: s.locator.pos }; return O.modifierChunkJava(ctx.root, s.locator.dim, 'region', x, z, (ch) => { const be = ch.value.block_entities.value.value.find((b) => b.x.value === x && b.y.value === y && b.z.value === z); const l = be.Items.value.value; const r = l.splice(0, 1)[0]; return `${r.id.value} retiré du coffre ${x} ${y} ${z}`; }); } },
  { id: 'T4', constat: 'témoin (A-5)', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', titre: '20 moutons ajoutés LOIN (6 blocs) : vu, mais compté 1 fois',
    appliquer: (ctx) => dupliquerActeur(ctx, (p) => p.identifier === 'minecraft:sheep', [6, 0, 0], 20) },

  // ── A. couverture ───────────────────────────────────────────────────────
  { id: 'A1', constat: 'A-1', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'smooth_stone → stone hors setblock',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:smooth_stone', garde: sansSujet(ctx), changer: (t) => { t.value.name.value = 'minecraft:stone'; } }) },
  { id: 'A2', constat: 'A-2', monde: 'J05', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'sol construit à y=−61 (polished_andesite) → dirt',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:polished_andesite', garde: (pos) => pos.every((p) => p.pos[1] === -61), changer: (t) => { t.value.name.value = 'minecraft:dirt'; } }) },
  { id: 'A3', constat: 'A-3', monde: 'J02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'chunk entier (Nether) supprimé',
    appliquer: async (ctx) => {
      const cs = ctx.memo('chunks-hors-terrain', () => new Set(ctx.sujets.filter((s) => s.family !== 'terrain' && s.locator?.pos && s.locator.dim).map((s) => `${s.locator.dim}|${Math.floor(s.locator.pos[0] / 16)},${Math.floor(s.locator.pos[2] / 16)}`))); const cles = await ctx.cles();
      const cand = new Map();
      for (const [k] of cles) { const c = parseChunkKey(k); if (c && c.dim === 1 && c.tag === O.TAG.SubChunk) cand.set(`${c.cx},${c.cz}`, c); }
      for (const [id, c] of cand) {
        if (cs.has(`minecraft:the_nether|${id}`)) continue;
        ctx.cible = { dim: 'minecraft:the_nether', chunk: [c.cx, c.cz] }; let n = 0; for (const [k] of cles) { const d = parseChunkKey(k); if (d && d.dim === 1 && d.cx === c.cx && d.cz === c.cz) { await ctx.bd.del(k); n++; } }
        return `chunk Nether ${id} : ${n} clés supprimées`;
      }
      throw new Error('cible introuvable');
    } },
  { id: 'A4a', constat: 'A-4', monde: 'J02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'air rempli de pierre autour d’un sujet',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:air', garde: (pos, c) => { const ps = posSujets(ctx); return [...ps].some((k) => { const [d, xyz] = k.split('|'); const [x, y, z] = xyz.split(',').map(Number); return d === 'minecraft:overworld' && Math.floor(x / 16) === c.cx && Math.floor(z / 16) === c.cz && Math.floor(y / 16) === c.sub; }); }, changer: (t) => { t.value.name.value = 'minecraft:stone'; } }) },
  { id: 'A4b', constat: 'A-4', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: '64 diamants ajoutés dans un coffre',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Chest' && Array.isArray(p.Items), (t, p) => { const used = new Set(p.Items.map((i) => i.Slot)); let s = 0; while (used.has(s)) s++; items(t).push({ Name: O.S('minecraft:diamond'), Count: O.B(64), Damage: { type: 'short', value: 0 }, Slot: O.B(s), WasPickedUp: O.B(0) }); return `Chest @${p.x},${p.y},${p.z} case ${s}`; }) },
  { id: 'A4c', constat: 'A-4', monde: 'J05', conv: WS, jambe: 'retour', familles: F_BE, attendu: 'detectee', titre: '64 diamants ajoutés dans un coffre (retour Java)',
    appliquer: (ctx) => { const s = sujet(ctx, (x) => x.family === 'block_entity' && /chest$/.test(x.expected.id)); if (!s) throw new Error('cible introuvable');
      const [x, y, z] = s.locator.pos; ctx.cible = { dim: s.locator.dim, pos: s.locator.pos }; return O.modifierChunkJava(ctx.root, s.locator.dim, 'region', x, z, (ch) => { const be = ch.value.block_entities.value.value.find((b) => b.x.value === x && b.y.value === y && b.z.value === z); be.Items ||= { type: 'list', value: { type: 'compound', value: [] } }; const l = be.Items.value.value; const used = new Set(l.map((i) => i.Slot.value)); let k = 0; while (used.has(k)) k++; l.push({ Slot: O.B(k), id: O.S('minecraft:diamond'), Count: O.B(64) }); return `coffre ${x} ${y} ${z} case ${k}`; }); } },
  { id: 'A5', constat: 'A-5', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', titre: 'mouton dupliqué SUR PLACE',
    appliquer: (ctx) => dupliquerActeur(ctx, (p) => p.identifier === 'minecraft:sheep', [0.3, 0, 0]) },
  { id: 'A6', constat: 'A-6', monde: 'B01', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'escalier retourné (sortie Java)',
    appliquer: (ctx) => essayerSujets(ctx, (x) => x.family === 'block' && x.expected?.name === 'minecraft:oak_stairs', (s) => paletteJava(ctx, s, (e) => { if (e.Name.value !== 'minecraft:oak_stairs' || !e.Properties) return false; const f = e.Properties.value.facing; f.value = { north: 'south', south: 'north', east: 'west', west: 'east' }[f.value]; return true; })) },
  { id: 'A7a', constat: 'A-7', monde: 'J02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'couleur d’un lit changée (J→B, bloc-entité Bed)',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Bed', (t, p) => { t.value.color.value = (p.color + 5) % 16; return `Bed @${p.x},${p.y},${p.z} couleur ${p.color} → ${(p.color + 5) % 16}`; }) },
  { id: 'A7b', constat: 'A-7', monde: 'B02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'lit recoloré (B→J, sortie Java)',
    appliquer: (ctx) => essayerSujets(ctx, (x) => x.family === 'block' && x.expected?.name === 'minecraft:bed', (s) => paletteJava(ctx, s, (e) => { if (!/_bed$/.test(e.Name.value)) return false; e.Name.value = e.Name.value === 'minecraft:lime_bed' ? 'minecraft:black_bed' : 'minecraft:lime_bed'; return true; })) },
  { id: 'A7c', constat: 'A-7', monde: 'B03', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'pot de fleur vidé (B→J)',
    appliquer: (ctx) => essayerSujets(ctx, (x) => x.family === 'block_entity' && x.expected?.id === 'FlowerPot' && x.expected?.sem?.PlantBlock, (s) => paletteJava(ctx, s, (e) => { if (!/^minecraft:potted_/.test(e.Name.value)) return false; e.Name.value = 'minecraft:flower_pot'; delete e.Properties; return true; })) },
  { id: 'A7d', constat: 'A-7', monde: 'B01', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'chaudron → chaudron de lave (B→J)',
    appliquer: (ctx) => essayerSujets(ctx, (x) => x.family === 'block' && x.expected?.name === 'minecraft:cauldron', (s) => paletteJava(ctx, s, (e) => { if (!/cauldron$/.test(e.Name.value) || e.Name.value === 'minecraft:lava_cauldron') return false; e.Name.value = 'minecraft:lava_cauldron'; delete e.Properties; return true; })) },
  { id: 'A7e', constat: 'A-7', monde: 'J03', conv: WS, jambe: 'aller', familles: ['block', 'terrain', 'block_entity'], attendu: 'detectee', titre: 'couleur de fond d’une bannière (J→B)',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Banner' && p.Type !== 1, (t, p) => { const b = Number(p.Base ?? 0); t.value.Base = O.I((b + 7) % 16); return `Banner @${p.x},${p.y},${p.z} Base ${b} → ${(b + 7) % 16}`; }) },
  { id: 'A8a', constat: 'A-8', monde: 'J03', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', proprietes: ['exit_pos'], titre: 'sortie d’un portail de l’End déplacée',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'EndGateway', (t, p) => { const e = t.value.ExitPortal; if (!e) { t.value.ExitPortal = { type: 'list', value: { type: 'int', value: [1000, 70, 1000] } }; return `EndGateway @${p.x},${p.y},${p.z} sortie ajoutée`; } e.value.value = e.value.value.map((x) => x + 500); return `EndGateway @${p.x},${p.y},${p.z} sortie +500`; }) },
  { id: 'A8b', constat: 'A-8', monde: 'J03', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', proprietes: ['primary_effect'], titre: 'effet principal d’une balise changé',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Beacon', (t, p) => { t.value.primary = O.I(Number(p.primary ?? 0) === 1 ? 5 : 1); return `Beacon @${p.x},${p.y},${p.z} primary ${p.primary} → ${t.value.primary.value}`; }) },
  { id: 'A8c', constat: 'A-8', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', proprietes: ['config'], titre: 'clé d’un coffre-fort (vault) changée',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Vault' && p.config?.key_item, (t, p) => { t.value.config.value.key_item.value.Name.value = 'minecraft:dirt'; return `Vault @${p.x},${p.y},${p.z} clé trial_key → dirt`; }) },
  { id: 'A9a', constat: 'A-9', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', proprietes: ['Pose'], titre: 'pose d’un porte-armure changée',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:armor_stand', (t, p) => { const i = Number(p.Pose?.PoseIndex ?? 0); t.value.Pose = { type: 'compound', value: { PoseIndex: O.I((i + 3) % 13), LastSignal: O.I(0) } }; return `armor_stand PoseIndex ${i} → ${(i + 3) % 13}`; }) },
  { id: 'A9b', constat: 'A-9', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', proprietes: ['attributes'], titre: 'cheval deux fois plus lent',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:horse', (t) => { const a = t.value.Attributes.value.value.find((x) => x.Name.value === 'minecraft:movement'); a.Base.value /= 2; a.Current.value /= 2; return `horse vitesse → ${a.Base.value.toFixed(4)}`; }) },
  { id: 'A9c', constat: 'A-9', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'sans-ecart', titre: 'villageois rendu non persistant (sans effet : villager_v2 porte minecraft:persistent)',
    raison: 'R125 (21/12) : villager_v2.json (BDS 1.26.66.1 et 1.26.70) porte le composant permanent minecraft:persistent et aucun minecraft:despawn — le drapeau Persistent y est sans effet (docs/reference/bedrock-despawn-1.26.70-r125.txt) ; avant : attendu « detectee » (disparaîtrait), réfuté par la mesure.',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:villager_v2' && p.Persistent === 1, (t) => { t.value.Persistent.value = 0; return 'villager_v2 Persistent 1 → 0'; }) },
  { id: 'A9d', constat: 'A-9', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', proprietes: ['Tags'], titre: 'étiquettes (Tags) d’une entité retirées',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:villager_v2' && p.Tags?.length, (t, p) => { delete t.value.Tags; return `villager_v2 Tags ${JSON.stringify(p.Tags)} retirés`; }) },
  // 13/12/2026 (banc complet) : en J02, le seul creeper est chargé à la source et worldswitch-c33 avait perdu cette charge — la mutation RÉPARAIT la
  // sortie. Cible : un creeper ordinaire de B03 (source Bedrock), chargé dans la sortie Java.
  { id: 'A10a', constat: 'A-10', monde: 'B03', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', proprietes: ['powered'], titre: 'creeper devenu chargé (sortie Java)',
    appliquer: (ctx) => {
      for (const s of ctx.sujets.filter((x) => x.family === 'entity' && x.expected.id === 'minecraft:creeper' && !Number(x.expected.data?.powered ?? 0))) {
        const p = s.locator.pos;
        try { const r = O.modifierChunkJava(ctx.root, s.locator.dim, 'entities', p[0], p[2], (ch) => { for (const e of ch.value.Entities.value.value) { if (e.id.value !== 'minecraft:creeper') continue; const q = e.Pos.value.value; if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > 0.5 || Number(e.powered?.value ?? 0)) continue; e.powered = O.B(1); return `creeper @ ${q.join(' ')} powered 1`; } return null; }); if (r) { ctx.cible = { dim: s.locator.dim, pos: p }; return r; } } catch { /* chunk suivant */ }
      }
      throw new Error('cible introuvable (creeper ordinaire)');
    } },
  { id: 'A10b', constat: 'A-10', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', proprietes: ['MainGene','HiddenGene'], titre: 'gènes d’un panda changés',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:panda' && p.GeneArray?.length, (t, p) => { for (const g of t.value.GeneArray.value.value) { g.MainAllele.value = (g.MainAllele.value + 7) % 15; g.HiddenAllele.value = (g.HiddenAllele.value + 7) % 15; } return `panda gènes ${JSON.stringify(p.GeneArray)} → +7`; }) },
  { id: 'A11', constat: 'A-11', monde: 'J02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'objet d’un cadre retiré',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'ItemFrame' && p.Item, (t, p) => { delete t.value.Item; return `ItemFrame @${p.x},${p.y},${p.z} : ${p.Item.Name} retiré`; }) },
  { id: 'A12a', constat: 'A-12', monde: 'J01', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'sans-ecart', titre: 'carte remplie pointant vers une autre carte',
    appliquer: (ctx) => modifierObjet(ctx, (it) => it.Name === 'minecraft:filled_map' && it.tag?.map_uuid !== undefined, (it) => { const m = it.tag.value.map_uuid; m.value = [m.value[0], (m.value[1] + 12345) | 0]; return 'filled_map map_uuid modifié'; }) },
  { id: 'A12c', constat: 'A-12', monde: 'B02', conv: WS, jambe: 'aller', familles: ['player'], attendu: 'detectee', proprietes: ['minecraft:map_id'], titre: 'carte tenue par un joueur pointant vers une AUTRE carte existante (sortie Java)',
    appliquer: (ctx) => {
      // numéros de carte présents dans la sortie (ancien et nouvel emplacement)
      const ids = [path.join(ctx.root, 'data'), path.join(ctx.root, 'data', 'minecraft', 'maps')].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d) : []).map((f) => /^(?:map_)?(-?\d+)\.dat$/.exec(f)?.[1]).filter(Boolean).map(Number));
      const fichiers = [path.join(ctx.root, 'level.dat'), ...(fs.existsSync(path.join(ctx.root, 'playerdata')) ? fs.readdirSync(path.join(ctx.root, 'playerdata')).filter((n) => n.endsWith('.dat')).map((n) => path.join(ctx.root, 'playerdata', n)) : [])];
      // l'hôte est à la fois dans level.dat et dans playerdata : la même carte est changée partout
      const faits = [];
      for (const f of fichiers) {
        const t = O.lireBE(zlib.gunzipSync(fs.readFileSync(f)));
        const inv = (f.endsWith('level.dat') ? t.value.Data?.value?.Player?.value : t.value)?.Inventory?.value?.value || [];
        for (const it of inv) {
          if (it.id?.value !== 'minecraft:filled_map') continue;
          const ref = it.components?.value?.['minecraft:map_id'] || it.tag?.value?.map; if (!ref) continue;
          const autre = ids.find((n) => n !== ref.value); if (autre === undefined) continue;
          const avant = ref.value; ref.value = autre;
          fs.writeFileSync(f, zlib.gzipSync(O.ecrireBE(t))); faits.push(`${path.basename(f)} : filled_map carte ${avant} → ${autre} (existante)`); break;
        }
      }
      if (faits.length) return faits.join(' ; ');
      throw new Error('cible introuvable (carte tenue + autre carte existante)');
    } },
  { id: 'A12b', constat: 'A-12', monde: 'J01', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: '« peut être posé sur » retiré (aventure)',
    appliquer: (ctx) => modifierObjet(ctx, (it) => it.tag?.CanPlaceOn !== undefined, (it) => { delete it.tag.value.CanPlaceOn; return `${it.Name.value} CanPlaceOn retiré`; }) },
  { id: 'A13a', constat: 'A-13', monde: 'J01', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'données d’un objet RANGÉ dans une boîte de Shulker effacées',
    appliquer: (ctx) => modifierObjet(ctx, (it) => /shulker_box$/.test(it.Name) && (it.tag?.Items || []).some((x) => x.tag && Object.keys(x.tag).length), (it) => { const n = it.tag.value.Items.value.value.find((x) => x.tag && Object.keys(x.tag.value).length); const avant = JSON.stringify(O.simple(n.tag)).slice(0, 120); delete n.tag; return `${it.Name.value} : ${n.Name.value} perd ${avant}`; }) },
  // (13/12/2026 : sortie Chunker — celle de WorldSwitch c33 écrit déjà les teintes dans l'ordre Java, la « mutation » y réparait le défaut)
  { id: 'A13b', constat: 'A-13', monde: 'J01', conv: CH, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'couleur d’une fusée changée (même nombre de couleurs)',
    appliquer: (ctx) => modifierObjet(ctx, (it) => it.Name === 'minecraft:firework_rocket' && (it.tag?.Fireworks?.Explosions || []).some((e) => e.FireworkColor?.length), (it) => { const e = it.tag.value.Fireworks.value.Explosions.value.value.find((x) => x.FireworkColor?.value?.length); const a = e.FireworkColor.value[0]; e.FireworkColor.value[0] = (a + 5) % 16; return `firework_rocket couleur ${a} → ${(a + 5) % 16}`; }) },
  { id: 'A14', constat: 'A-14', monde: 'B02', conv: WS, jambe: 'aller', familles: ['player'], attendu: 'detectee', titre: 'inventaire du 2e joueur vidé (sortie Java)',
    appliquer: (ctx) => {
      const L = O.lireBE(zlib.gunzipSync(fs.readFileSync(path.join(ctx.root, 'level.dat'))));
      const hote = O.simple(L).Data?.Player?.UUID; const hx = Array.isArray(hote) ? hote.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('') : null;
      const dir = path.join(ctx.root, 'playerdata');
      for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.dat'))) {
        if (hx && f.replace(/-/g, '').startsWith(hx)) continue;
        const t = O.lireBE(zlib.gunzipSync(fs.readFileSync(path.join(dir, f)))); const inv = t.value.Inventory?.value?.value || [];
        if (!inv.length) continue; const n = inv.length; t.value.Inventory.value.value = [];
        fs.writeFileSync(path.join(dir, f), zlib.gzipSync(O.ecrireBE(t))); return `${f} : ${n} piles retirées`;
      }
      throw new Error('cible introuvable (2e joueur avec inventaire)');
    } },
  { id: 'A15', constat: 'A-15', monde: 'J02', conv: WS, jambe: 'retour', familles: F_ENT, attendu: 'detectee', proprietes: ['Brain'], titre: 'mémoire d’un villageois effacée (lit, poste) au retour',
    appliquer: (ctx) => {
      for (const s of ctx.sujets.filter((x) => x.family === 'entity' && x.expected.id === 'minecraft:villager')) {
        const [x, , z] = s.locator.pos;
        try { const r = O.modifierChunkJava(ctx.root, s.locator.dim, 'entities', x, z, (ch) => { for (const e of ch.value.Entities.value.value) { if (e.id.value !== 'minecraft:villager' || !e.Brain?.value?.memories) continue; const n = Object.keys(e.Brain.value.memories.value).length; if (!n) continue; e.Brain.value.memories.value = {}; ctx.cible = { dim: s.locator.dim, pos: e.Pos.value.value.map(Number) }; return `villager : ${n} mémoires effacées`; } return null; }); if (r) return r; } catch { /* chunk suivant */ }
      }
      throw new Error('cible introuvable (villageois avec mémoires)');
    } },
  { id: 'A16', constat: 'A-16', monde: 'J03', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'biome changé sous un sujet',
    appliquer: async (ctx) => { const { cx, cz, dim } = await chunkAvecSujetBloc(ctx, 'minecraft:red_bed'); ctx.cible = { dim: DIMS[dim], chunk: [cx, cz] }; const k = O.cleChunk(dim, cx, cz, O.TAG.Data3D); const v = await ctx.bd.get(k); if (!v) throw new Error('Data3D absent'); const r = O.changerBiome(v); await ctx.bd.put(k, r.buf); return `chunk ${cx},${cz} biome ${JSON.stringify(r.avant)} → ${JSON.stringify(r.apres)}`; } },
  { id: 'A17', constat: 'A-17', monde: 'J03', conv: WS, jambe: 'aller', familles: ['structure'], attendu: 'cible-introuvable', titre: 'données de structure (0x77) d’un chunk supprimées',
    appliquer: async (ctx) => {
      const dimN = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
      const ne = new Set(), natif = new Set();
      for (const s of ctx.sujets.filter((x) => x.family === 'structure' && x.locator.kind === 'java_piece')) (String(s.aspects.spawn_zone.direct).startsWith('NE:') ? ne : natif).add(`${dimN[s.locator.dim]}:${s.locator.chunk.join(',')}`);
      for (const [k] of await ctx.cles()) { const c = parseChunkKey(k); const id = c && `${c.dim}:${c.cx},${c.cz}`; if (c && c.tag === O.TAG.Structure && ne.has(id) && !natif.has(id)) { ctx.cible = { dim: DIMS[c.dim], chunk: [c.cx, c.cz] }; await ctx.bd.del(k); return `0x77 supprimé dans ${id} (structure sans donnée Bedrock native)`; } }
      throw new Error('cible introuvable (0x77)'); } },
  { id: 'A17b', constat: 'témoin (A-17)', monde: 'J03', conv: WS, jambe: 'aller', familles: ['structure'], attendu: 'detectee', titre: 'données 0x77 d’une structure NATIVE (jugée) supprimées',
    appliquer: async (ctx) => {
      const dimN = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
      const natif = new Set(ctx.sujets.filter((x) => x.family === 'structure' && x.locator.kind === 'java_piece' && !String(x.aspects.spawn_zone.direct).startsWith('NE:')).map((x) => `${dimN[x.locator.dim]}:${x.locator.chunk.join(',')}`));
      for (const [k] of await ctx.cles()) { const c = parseChunkKey(k); const id = c && `${c.dim}:${c.cx},${c.cz}`; if (c && c.tag === O.TAG.Structure && natif.has(id)) { ctx.cible = { dim: DIMS[c.dim], chunk: [c.cx, c.cz] }; await ctx.bd.del(k); return `0x77 supprimé dans ${id} (structure native)`; } }
      throw new Error('cible introuvable (0x77 natif)'); } },
  { id: 'A18', constat: 'A-18', monde: 'J04', conv: CH, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'commande non déclarée (traduisible) effacée — sortie Chunker',
    appliquer: (ctx) => { const pos = new Set(ctx.sujets.filter((s) => s.family === 'block_entity' && s.aspects.command?.direct === 'CMD_UNCLASSIFIED' && /^(effect|tellraw|scoreboard|execute|clear|give|tp|say)\b/.test(s.expected.command?.text || '')).map((s) => s.locator.pos.join(',')));
      return modifierBE(ctx, (p) => p.id === 'CommandBlock' && p.Command && pos.has(`${p.x},${p.y},${p.z}`), (t, p) => { t.value.Command.value = ''; return `CommandBlock @${p.x},${p.y},${p.z} « ${p.Command.slice(0, 60)} » effacée`; }); } },
  { id: 'A19', constat: 'A-19', monde: 'J05', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'couleur du texte d’un panneau changée',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Sign' && p.FrontText, (t, p) => { const a = p.FrontText.SignTextColor; t.value.FrontText.value.SignTextColor = O.I(a === -65536 ? -16776961 : -65536); return `Sign @${p.x},${p.y},${p.z} couleur ${a} → rouge/bleu`; }) },
  { id: 'A20', constat: 'A-20', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', proprietes: ['Rotation'], titre: 'porte-armure tourné de 90°',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:armor_stand', (t) => { const r = t.value.Rotation.value.value; r[0] = r[0] + 90; return `armor_stand rotation → ${r[0]}`; }) },
  { id: 'A21', constat: 'A-21', monde: 'J02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'detectee', titre: 'bloc-entité coffre devenu tonneau',
    appliquer: (ctx) => modifierBE(ctx, (p) => p.id === 'Chest', (t, p) => { t.value.id.value = 'Barrel'; return `Chest @${p.x},${p.y},${p.z} → id Barrel`; }) },
  // Règle 88 (06/12) : invisible À BON DROIT — sur un chunk à sous-chunks, BDS 1.26.66.1 réécrit 0x36 à 2 sans rien changer.
  { id: 'A22a', constat: 'A-22', monde: 'J02', conv: WS, jambe: 'aller', familles: TOUT, attendu: 'sans-ecart', titre: 'chunk marqué « à générer » (FinalizedState 0)',
    appliquer: async (ctx) => { const { cx, cz, dim } = await chunkAvecSujetBloc(ctx, 'minecraft:red_bed'); ctx.cible = { dim: DIMS[dim], chunk: [cx, cz] }; const b = Buffer.alloc(4); b.writeInt32LE(0, 0); await ctx.bd.put(O.cleChunk(dim, cx, cz, O.TAG.Finalized), b); return `chunk ${cx},${cz} FinalizedState → 0`; } },
  { id: 'A22b', constat: 'A-22', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'sans-ecart', titre: 'état de bloc Bedrock invalide sur un lit (sujet)',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:bed', garde: avecSujet(ctx), changer: (t) => { t.value.states.value.mccb_etat_invalide = O.B(1); } }) },
  // Règle 86 (06/12) : A22b est invisible À BON DROIT (BDS 1.26.66.1 efface la clé inconnue, le lit reste intact). Le cas
  // que le jeu change vraiment : une VALEUR hors domaine (BDS remet la valeur par défaut, direction 0).
  { id: 'A22c', constat: 'A-22', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'valeur d’état Bedrock hors domaine sur un lit (direction 9)',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:bed', garde: avecSujet(ctx), changer: (t) => { t.value.states.value.direction = O.I(9); } }) },

  // ── MCCB 2026-12 (06/12) : règles 81 et 84 ─────────────────────────────────────────────────────────────────
  { id: 'R81', constat: 'règle 81', monde: 'J03', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'pierre → terre dans un chunk « light » DÉFINITIF (avant : non jugé)',
    appliquer: async (ctx) => {
      const defs = new Set(ctx.sujets.filter((x) => x.family === 'terrain' && String(x.aspects?.generation?.roundtrip || '').startsWith('SAME_STATUS:') && x.locator.dim === 'minecraft:overworld').map((x) => x.locator.chunk.join(',')));
      if (!defs.size) throw new Error('cible introuvable (chunk définitif non terminé)');
      return modifierPalette(ctx, { nom: 'minecraft:stone', garde: (pos, c) => defs.has(`${c.cx},${c.cz}`), changer: (t) => { t.value.name.value = 'minecraft:dirt'; t.value.states = { type: 'compound', value: {} }; } });
    } },
  { id: 'R81b', constat: 'règle 81', monde: 'J05', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'biome changé dans un chunk initialize_light « biomes seuls » (avant : non jugé)',
    appliquer: async (ctx) => {
      const s = ctx.sujets.find((x) => x.family === 'terrain' && x.aspects?.blocks?.direct === 'NE:neighbour-decoration-pending' && x.locator.dim === 'minecraft:overworld');
      if (!s) throw new Error('cible introuvable (chunk biomes seuls)');
      const [cx, cz] = s.locator.chunk; ctx.cible = { dim: 'minecraft:overworld', chunk: [cx, cz] };
      const k = O.cleChunk(0, cx, cz, O.TAG.Data3D); const v = await ctx.bd.get(k); if (!v) throw new Error('cible introuvable (Data3D)');
      const m = O.changerBiome(v); await ctx.bd.put(k, m.buf); return `chunk ${cx},${cz} : biome ${JSON.stringify(m.avant)} → ${JSON.stringify(m.apres)}`;
    } },
  { id: 'R84', constat: 'règle 84', monde: 'B02', conv: WS, jambe: 'aller', familles: ['terrain', 'world'], attendu: 'detectee', transfert: /^B02@1\.0\/world\/\d+\|artefacts\|/, titre: 'objet étranger glissé dans la copie de secours : l’ajout doit réapparaître',
    appliquer: (ctx) => O.modifierChunkJava(ctx.root, 'minecraft:overworld', 'region', -2, -2, (ch) => {
      const be = ch.value.block_entities.value.value.find((b) => b.x.value === -2 && b.y.value === -60 && b.z.value === -2 && /chest/.test(b.id.value));
      if (!be) throw new Error('cible introuvable (copie de secours en -2 -60 -2)');
      const l = be.Items.value.value; const pris = new Set(l.map((x) => x.Slot.value));
      let slot = 0; while (pris.has(slot)) slot++;
      l.push(l[0]?.Count ? { Slot: O.B(slot), id: O.S('minecraft:dragon_egg'), Count: O.B(1) } : { Slot: O.B(slot), id: O.S('minecraft:dragon_egg'), count: O.I(1) });
      ctx.cible = { dim: 'minecraft:overworld', pos: [-2, -60, -2] }; return `œuf de dragon ajouté au coffre de secours (case ${slot})`;
    }) },

  // ── Audit O16 (06/12/2026) : une mutation par règle récente et par trou corrigé (O1–O4, règles 81–88) ─────────────
  // Non testables par mutation avec ce corpus (retirées) : règle 83 au retour (citrouille : aucune source Bedrock n'en a ;
  // sous-biomes de l'End : la sortie WorldSwitch J03 les a déjà perdus — 81 FAIL au retour dans le contrôle) et règle 87 au
  // retour (aucune source Bedrock n'a de sable / gravier suspect).
  { id: 'R82', constat: 'règle 82', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'clé d’état omise dont la source n’a pas la valeur par défaut (tête de lit → pied)',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:bed', si: (p) => Number(p.states?.head_piece_bit) === 1, garde: (pos, c) => chunksTerrain(ctx, 'minecraft:overworld', 'states').some(([x, z]) => x === c.cx && z === c.cz), changer: (t) => { delete t.value.states.value.head_piece_bit; } }) },
  { id: 'R85', constat: 'règle 85', monde: 'J03', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'commande `execute` TRADUISIBLE effacée (sous-commandes que Bedrock a)',
    appliquer: (ctx) => { const pos = new Set(ctx.sujets.filter((x) => x.family === 'block_entity' && x.aspects.command && !/^N[EA]:/.test(String(x.aspects.command.direct)) && /^\/?execute (as|at|positioned|if|unless|run)\b/.test(x.expected.command?.text || '') && !/\b(store|on|summon)\b/.test(x.expected.command?.text || '')).map((x) => x.locator.pos.join(',')));
      return modifierBE(ctx, (p) => p.id === 'CommandBlock' && p.Command && pos.has(`${p.x},${p.y},${p.z}`), (t, p) => { t.value.Command.value = ''; return `CommandBlock @${p.x},${p.y},${p.z} « ${p.Command.slice(0, 60)} » effacée`; }); } },
  { id: 'R86r', constat: 'règle 86', monde: 'B01', conv: WS, jambe: 'retour', familles: F_BLOC, attendu: 'sans-ecart', titre: 'clé d’état inconnue ajoutée dans la sortie du RETOUR (effacée par le jeu)',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:dirt', garde: (pos, c) => chunksTerrain(ctx, 'minecraft:overworld', 'states', 'roundtrip').some(([x, z]) => x === c.cx && z === c.cz), changer: (t) => { t.value.states.value.mccb_cle_inconnue = O.B(1); } }) },
  { id: 'R81m', constat: 'règle 81', monde: 'J03', conv: WS, jambe: 'retour', familles: ['terrain'], attendu: 'detectee', titre: 'chunk « light » rendu MOINS avancé (features) au retour : grave',
    appliquer: (ctx) => { const defs = ctx.sujets.filter((x) => x.family === 'terrain' && /^SAME_STATUS:(light|spawn|initialize_light)$/.test(String(x.aspects?.generation?.roundtrip || '')) && x.locator.dim === 'minecraft:overworld').map((x) => x.locator.chunk);
      return chunkJavaQuiConvient(ctx, 'minecraft:overworld', defs, (ch) => { const avant = ch.value.Status.value; ch.value.Status.value = 'minecraft:features'; return `Status ${avant} → minecraft:features`; }); } },
  { id: 'R88', constat: 'règle 88', monde: 'J02', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'sans-ecart', titre: 'clé FinalizedState retirée d’un chunk à sous-chunks (le jeu la réécrit 2, rien ne change)',
    appliquer: async (ctx) => { const { cx, cz, dim } = await chunkAvecSujetBloc(ctx, 'minecraft:red_bed'); ctx.cible = { dim: DIMS[dim], chunk: [cx, cz] }; await ctx.bd.del(O.cleChunk(dim, cx, cz, O.TAG.Finalized)); return `chunk ${cx},${cz} : clé 0x36 supprimée`; } },
  { id: 'O1', constat: 'audit O1', monde: 'J02', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'biome du Nether changé (crimson_forest, soul_sand_valley… : avant non jugés)',
    appliquer: async (ctx) => { for (const [cx, cz] of chunksTerrain(ctx, 'minecraft:the_nether', 'biomes')) { const k = O.cleChunk(1, cx, cz, O.TAG.Data3D); const v = await ctx.bd.get(k); if (!v) continue; const m = O.changerBiome(v); await ctx.bd.put(k, m.buf); ctx.cible = { dim: 'minecraft:the_nether', chunk: [cx, cz] }; return `chunk Nether ${cx},${cz} : biome ${JSON.stringify(m.avant)} → ${JSON.stringify(m.apres)}`; }
      throw new Error('cible introuvable (chunk du Nether jugé)'); } },
  { id: 'O2', constat: 'audit O2', monde: 'J02', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'eau des blocs noyés retirée (couche 1 Bedrock)',
    appliquer: (ctx) => retirerEauCouche1(ctx, chunksTerrain(ctx, 'minecraft:overworld', 'states')) },
  { id: 'O3', constat: 'audit O3', monde: 'J03', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'mode du comparateur inversé (réglage du joueur)',
    appliquer: async (ctx) => { const garde = (pos, c) => chunksTerrain(ctx, 'minecraft:overworld', 'states').some(([x, z]) => x === c.cx && z === c.cz); const changer = (t) => { const v = t.value.states.value.output_subtract_bit; t.value.states.value.output_subtract_bit = O.B(v && Number(v.value) ? 0 : 1); };
      try { return await modifierPalette(ctx, { nom: 'minecraft:unpowered_comparator', garde, changer }); } catch { return modifierPalette(ctx, { nom: 'minecraft:powered_comparator', garde, changer }); } } },
  { id: 'O4', constat: 'audit O4', monde: 'B03', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'corps de plante (sortie Java) écrits en TÊTES au milieu de la tige',
    appliquer: (ctx) => chunkJavaQuiConvient(ctx, 'minecraft:overworld', chunksTerrain(ctx, 'minecraft:overworld', 'states'), (ch) => {
      let n = 0; for (const sec of ch.value.sections?.value?.value || []) for (const e of sec.block_states?.value?.palette?.value?.value || []) { const m = /^minecraft:(cave_vines|weeping_vines|twisting_vines|kelp)_plant$/.exec(e.Name.value); if (!m) continue; e.Name.value = `minecraft:${m[1]}`; e.Properties = { type: 'compound', value: { ...(e.Properties?.value || {}), age: { type: 'string', value: '5' } } }; n++; }
      if (!n) throw new Error('pas de corps de plante'); return `${n} entrée(s) *_plant → tête (age 5)`; }) },

  { id: 'O15a', constat: 'audit O15', monde: 'J02', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'chunk entier ajouté là où la source n’a aucun chunk',
    appliquer: async (ctx) => { const { cx, cz, dim } = await chunkAvecSujetBloc(ctx, 'minecraft:red_bed'); const nx = cx + 3000, nz = cz + 3000; let n = 0;
      for (const [k, v] of await ctx.cles()) { const c = parseChunkKey(k); if (!c || c.dim !== dim || c.cx !== cx || c.cz !== cz || c.tag === O.TAG.BlockEntity) continue; const k2 = Buffer.from(k); k2.writeInt32LE(nx, 0); k2.writeInt32LE(nz, 4); await ctx.bd.put(k2, v); n++; }
      if (!n) throw new Error('cible introuvable (chunk à copier)'); ctx.cible = { dim: DIMS[dim], chunk: [nx, nz] }; return `chunk ${cx},${cz} copié en ${nx},${nz} (${n} clés)`; } },
  { id: 'O15b', constat: 'audit O15', monde: 'J02', conv: WS, jambe: 'aller', familles: ['terrain'], attendu: 'detectee', titre: 'air d’un sous-chunk remplacé par des cadres (sans entité cadre dans la source)',
    appliquer: (ctx) => modifierPalette(ctx, { nom: 'minecraft:air', garde: (pos, c) => chunksTerrain(ctx, 'minecraft:overworld', 'added').some(([x, z]) => x === c.cx && z === c.cz), changer: (t) => { t.value.name.value = 'minecraft:frame'; t.value.states = { type: 'compound', value: { facing_direction: O.I(1), item_frame_map_bit: O.B(0), item_frame_photo_bit: O.B(0) } }; } }) },

  // ── MCCB 2026-12 : enregistrements de monde (famille donnees) ──────────────────────────────────────────────
  { id: 'D1', constat: 'A-12', monde: 'B02', conv: WS, jambe: 'aller', familles: ['donnees'], attendu: 'detectee', titre: 'image d’une carte modifiée (sortie Java)',
    appliquer: (ctx) => {
      // emplacement 26.x (data/minecraft/maps/<n>.dat) ou ancien (data/map_<n>.dat, sortie 1.20.4)
      const fichiers = [path.join(ctx.root, 'data', 'minecraft', 'maps'), path.join(ctx.root, 'data')].flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^(map_)?-?\d+\.dat$/.test(f)).map((f) => path.join(d, f)) : []));
      for (const p of fichiers.sort()) {
        const dir = path.dirname(p), f = path.basename(p);
        const t = O.lireBE(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))));
        const c = t.value.data?.value?.colors?.value; if (!c || !c.some((x) => (x & 255) >> 2)) continue;
        for (let i = 0; i < 2000; i++) c[i] = 30; // 2 000 pixels repeints (couleur de base 7, teinte 2)
        fs.writeFileSync(path.join(dir, f), zlib.gzipSync(O.ecrireBE(t))); return `carte ${f} : 2 000 pixels repeints`;
      }
      throw new Error('cible introuvable (carte explorée)');
    } },
  { id: 'D2', constat: 'A-15', monde: 'B03', conv: WS, jambe: 'aller', familles: ['donnees'], attendu: 'detectee', proprietes: ['DragonKilled','PreviouslyKilled'], titre: 'dragon déclaré tué (sortie Java)',
    // Audit r114 : avant, la mutation écrivait `data/minecraft/ender_dragon_fight.dat` sous les anciens noms `DragonKilled`… —
    // un fichier que le jeu 26.3 ne lit pas ; elle n'était « détectée » que parce que le correcteur lisait le même mauvais
    // endroit. Elle modifie maintenant la donnée que le jeu charge : sortie d'avant 26.x → `level.dat` (Data.DragonFight, que
    // Mojang migre) ; sortie 26.x → `dimensions/minecraft/the_end/data/minecraft/ender_dragon_fight.dat` (clés minuscules).
    appliquer: (ctx) => {
      const f26 = path.join(ctx.root, 'dimensions', 'minecraft', 'the_end', 'data', 'minecraft', 'ender_dragon_fight.dat');
      if (fs.existsSync(f26)) {
        const t = O.lireBE(zlib.gunzipSync(fs.readFileSync(f26)));
        t.value.data.value.dragon_killed = O.B(1); t.value.data.value.previously_killed = O.B(1);
        fs.writeFileSync(f26, zlib.gzipSync(O.ecrireBE(t))); return 'ender_dragon_fight (26.x) : dragon_killed 1';
      }
      const fl = path.join(ctx.root, 'level.dat');
      const t = O.lireBE(zlib.gunzipSync(fs.readFileSync(fl)));
      const D = t.value.Data.value; D.DragonFight ||= { type: 'compound', value: {} };
      D.DragonFight.value.DragonKilled = O.B(1); D.DragonFight.value.PreviouslyKilled = O.B(1);
      fs.writeFileSync(fl, zlib.gzipSync(O.ecrireBE(t))); return 'level.dat Data.DragonFight : DragonKilled 1';
    } },
  { id: 'D3', constat: 'A-15', monde: 'B02', conv: WS, jambe: 'aller', familles: ['entity', 'donnees'], attendu: 'detectee', titre: 'villageois qui oublient leur lit / poste (sortie Java)',
    appliquer: (ctx) => {
      let n = 0;
      const base = fs.existsSync(path.join(ctx.root, 'entities')) ? path.join(ctx.root, 'entities') : null; if (!base) throw new Error('cible introuvable (entities)');
      for (const f of fs.readdirSync(base).filter((x) => x.endsWith('.mca'))) {
        const ch = O.lireRegion(path.join(base, f)); let mod = false;
        for (const t of ch.values()) for (const e of t.value.Entities?.value?.value || []) if (e.id.value === 'minecraft:villager' && e.Brain?.value?.memories && Object.keys(e.Brain.value.memories.value).length) { e.Brain.value.memories.value = {}; n++; mod = true; }
        if (mod) O.ecrireRegion(path.join(base, f), ch);
      }
      if (!n) throw new Error('cible introuvable (villageois avec mémoires)');
      return `${n} villageois sans mémoire`;
    } },
  { id: 'D4', constat: 'A-15', monde: 'J02', conv: WS, jambe: 'aller', familles: ['donnees'], attendu: 'detectee', titre: 'patrouilles de pillards coupées (sortie Bedrock)',
    appliquer: async (ctx) => {
      const k = Buffer.from('mobevents', 'latin1'); const v = await ctx.bd.get(k);
      const t = v ? O.lireUnLE(v).tag : { type: 'compound', name: '', value: { events_enabled: O.B(1), 'minecraft:ender_dragon_event': O.B(1), 'minecraft:wandering_trader_event': O.B(1) } };
      t.value['minecraft:pillager_patrols_event'] = O.B(0); await ctx.bd.put(k, O.ecrireLE(t)); return 'mobevents : patrouilles 0';
    } },
  // ── B. non-évalués selon la sortie ; C. faux échec ─────────────────────
  { id: 'B1', constat: 'B-1', monde: 'J02', conv: WS, jambe: 'aller', familles: F_ENT, attendu: 'detectee', titre: 'santé d’un cheval retirée de la sortie',
    appliquer: (ctx) => modifierActeur(ctx, (p) => p.identifier === 'minecraft:horse', (t) => { const l = t.value.Attributes.value.value; t.value.Attributes.value.value = l.filter((x) => x.Name.value !== 'minecraft:health'); return 'horse : attribut minecraft:health retiré'; }) },
  { id: 'C1', constat: 'C-1', monde: 'J02', conv: WS, jambe: 'aller', familles: ['world'], attendu: 'sans-ecart', titre: 'règle de jeu `pvp` omise (valeur = défaut Bedrock)',
    appliquer: (ctx) => { const L = O.lireLevelBedrock(ctx.root); const v = O.simple(L.tag).pvp; delete L.tag.value.pvp; O.ecrireLevelBedrock(ctx.root, L); return `level.dat : pvp (${v}) retiré`; } },
  // ── Suite du contre-audit r114 (09/12/2026) : mécanismes modifiés ────────
  { id: 'N03', constat: 'A03 (mesure native)', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BLOC, attendu: 'detectee', titre: 'indice hors palette dans la cellule d’un bloc (le jeu lit de l’air) : cette cellule seule perdue',
    appliquer: (ctx) => indiceHorsPalette(ctx) },
  { id: 'N07', constat: 'A07 (aller)', monde: 'J03', conv: WS, jambe: 'aller', familles: ['structure'], attendu: 'detectee', titre: 'zone de monument ajoutée par la sortie Bedrock (source Java sans structure dans ce chunk)',
    appliquer: (ctx) => zoneMonumentAjoutee(ctx) },
  { id: 'N29', constat: 'A29', monde: 'J02', conv: WS, jambe: 'retour', familles: F_ENT, attendu: 'detectee', titre: 'créature mise en feu au retour (Fire 200)',
    appliquer: (ctx) => creatureJava(ctx, (e, s) => { e.Fire = { type: 'short', value: 200 }; return `Fire 200 sur ${s.expected.id} @ ${s.locator.pos.join(' ')}`; }) },
  { id: 'N23', constat: 'A23 (décision)', monde: 'J02', conv: WS, jambe: 'retour', familles: F_ENT, attendu: 'non-evaluee', titre: 'clé absente des chaînes du jeu ajoutée à une créature au retour : recensée, ni écart ni équivalence',
    appliquer: (ctx) => creatureJava(ctx, (e, s) => { e.MccbCleInconnue0912 = { type: 'byte', value: 1 }; return `clé MccbCleInconnue0912 sur ${s.expected.id} @ ${s.locator.pos.join(' ')}`; }) },
  // ── Rapport F01–G23 (13/12/2026) ────────────────────────────────────────
  { id: 'P01', constat: 'G09', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'coffre (bloc-entité) orphelin ajouté là où la source n’a rien',
    appliquer: async (ctx) => { const { cx, cz, dim } = await chunkAvecSujetBloc(ctx, 'minecraft:red_bed'); const k = O.cleChunk(dim, cx, cz, O.TAG.BlockEntity); const v = await ctx.bd.get(k); const tags = v ? O.lireTousLE(v) : [];
      const p = [cx * 16 + 3, 250, cz * 16 + 3]; tags.push({ type: 'compound', name: '', value: { id: O.S('Chest'), x: O.I(p[0]), y: O.I(p[1]), z: O.I(p[2]), isMovable: O.B(1), Findable: O.B(0), Items: { type: 'list', value: { type: 'end', value: [] } } } }); await ctx.bd.put(k, O.ecrireTousLE(tags)); return `Chest vide @${p.join(',')}`; } },
  { id: 'P02', constat: 'V2', monde: 'J02', conv: WS, jambe: 'aller', familles: ['world', 'terrain'], attendu: 'detectee', titre: 'sous-chunk à 7 bits par cellule (plantage mesuré du serveur officiel)',
    appliquer: async (ctx) => { const { cx, cz, dim } = await chunkAvecSujetBloc(ctx, 'minecraft:red_bed'); for (const [k, v] of await ctx.cles()) { const c = parseChunkKey(k); if (!c || c.dim !== dim || c.cx !== cx || c.cz !== cz || c.tag !== O.TAG.SubChunk) continue; const b = Buffer.from(v); const o = b[0] === 9 ? 3 : 2; b[o] = 7 << 1; await ctx.bd.put(k, b); return `sous-chunk ${cx},${c.sub},${cz} : 7 bits par cellule`; } throw new Error('cible introuvable (sous-chunk)'); } },
  { id: 'P03', constat: 'G05', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'detectee', titre: 'permission « peut casser » ajoutée à un objet rangé',
    appliquer: (ctx) => modifierObjet(ctx, (x) => x.Name && Number(x.Count) > 0 && !x.tag, (it) => { it.tag = { type: 'compound', value: { CanDestroy: { type: 'list', value: { type: 'string', value: ['minecraft:stone'] } } } }; return `${it.Name.value} + CanDestroy`; }) },
  { id: 'P04', constat: 'F13', monde: 'B03', conv: WS, jambe: 'retour', familles: ['donnees'], attendu: 'detectee', titre: 'étendue d’une liaison de portail changée au retour',
    appliquer: async (ctx) => { const k = Buffer.from('portals', 'latin1'); const v = await ctx.bd.get(k); if (!v) throw new Error('cible introuvable (portals)'); const t = O.lireUnLE(v).tag; const l = t.value.data?.value?.PortalRecords?.value?.value || []; if (!l.length) throw new Error('cible introuvable (PortalRecords)'); l[0].Span.value += 13; await ctx.bd.put(k, O.ecrireLE(t)); return `Span ${l[0].Span.value - 13} → ${l[0].Span.value}`; } },
  { id: 'P05', constat: 'G08', monde: 'J02', conv: WS, jambe: 'aller', familles: F_BE, attendu: 'non-evaluee', titre: 'second bloc-entité contradictoire à la même position (effet Bedrock non mesuré)',
    appliquer: async (ctx) => { for (const [k, v] of await ctx.cles()) { const c = parseChunkKey(k); if (!c || c.tag !== O.TAG.BlockEntity) continue; const tags = O.lireTousLE(v); const t = tags.find((x) => { const p = O.simple(x); return p.id === 'Chest' && posTousSujets(ctx).has(posCle({ dim: DIMS[c.dim], pos: [p.x, p.y, p.z] })); }); if (!t) continue; const p = O.simple(t);
      tags.push({ type: 'compound', name: '', value: { id: O.S('Furnace'), x: O.I(p.x), y: O.I(p.y), z: O.I(p.z) } }); ctx.cible = { dim: DIMS[c.dim], pos: [p.x, p.y, p.z] }; await ctx.bd.put(k, O.ecrireTousLE(tags)); return `Chest + Furnace @${p.x},${p.y},${p.z}`; } throw new Error('cible introuvable (coffre)'); } },
];
// (G22) sujets sans position visés par une mutation : la propriété touchée est celle du monde, d'un joueur ou d'une dimension.
const VISE = {
  T4: (s) => s.family === 'entity_extra', A5: (s) => s.family === 'entity_extra', A12c: (s) => s.family === 'player', A14: (s) => s.family === 'player' && !s.locator.host && !s.locator.ajouts,
  O15a: (s) => s.family === 'terrain' && s.locator.hors_source, N07: (s) => s.family === 'structure' && s.locator.kind === 'structures_ajoutees',
  R84: (s) => (s.family === 'world' && s.locator.key === 'artefacts_ajoutes') || (s.family === 'terrain' && s.locator.dim === 'minecraft:overworld' && s.locator.chunk?.join() === '-1,-1'),
  D1: (s) => s.family === 'donnees' && s.expected.kind === 'carte', D2: (s) => s.family === 'donnees' && /^(dragon|ajouts)$/.test(s.expected.kind), D3: (s) => s.family === 'donnees' && s.expected.kind === 'village_poi',
  D4: (s) => s.family === 'donnees' && s.expected.kind === 'evenements', C1: (s) => s.family === 'world' && s.locator.key === 'gamerule:pvp',
  P01: (s) => s.family === 'block_entity' && s.locator.ajouts, P02: (s) => s.family === 'world' && s.locator.key === 'formats_plantage', P04: (s) => s.family === 'donnees' && s.expected.kind === 'portail',
};
for (const m of MUTATIONS) if (VISE[m.id]) m.vise = VISE[m.id];
// 13/12/2026 (banc complet) : blocs SANS sujet ponctuel (terrain ordinaire), ou dont la propriété mutée est jugée par le terrain (contenu d'un pot,
// couleur d'une bannière) : le sujet visé est celui du CHUNK. La détection n'est retenue que si sa preuve cite la position mutée (banc.mjs).
for (const m of MUTATIONS) if (['A1', 'A4a', 'A7c', 'A7e', 'R81', 'R86r', 'O15b'].includes(m.id)) m.parChunk = true;
