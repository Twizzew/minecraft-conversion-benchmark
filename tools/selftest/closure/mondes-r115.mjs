// Mission R115 — mondes RÉELS sur disque pour les contrats : régions Anvil, fichiers .dat et bases Bedrock écrits octet par octet, puis relus par
// les vrais lecteurs. Les variantes d'observation (absent, lisible, indécodable, en-tête tronqué) sont injectées dans les OCTETS.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { T } from './helpers.mjs';
import { prismarine } from '../../lib/nbt.mjs';
import { JavaWorld } from '../../lib/java/world.mjs';
import { BedrockWorld } from '../../lib/bedrock/world.mjs';
import { ecrireRegion } from '../../banc-mutations/outils.mjs';
import { after } from 'node:test';
// mondes écrits dans le dossier temporaire : retirés à la fin du fichier de tests (14/12/2026 : 1 918 dossiers laissés, disque plein)
const CREES = []; after(() => { for (const d of CREES) fs.rmSync(d, { recursive: true, force: true }); });
export const dossierTemporaire = (prefixe = 'mccb-r115-') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefixe)); CREES.push(d); return d; };

export const OW = 'minecraft:overworld', NETHER = 'minecraft:the_nether', END = 'minecraft:the_end';
const racine = (value) => ({ type: 'compound', name: '', value });
export const nbtBE = (value) => prismarine.writeUncompressed(racine(value), 'big');
export const nbtLE = (value) => prismarine.writeUncompressed(racine(value), 'little');
export const ILLISIBLE = Buffer.from([0x0a, 0x00, 0x00, 0x08, 0x05]); // composé NBT tronqué
const dossierDim = (root, dim) => path.join(root, ...(dim === OW ? ['.'] : dim === NETHER ? ['DIM-1'] : dim === END ? ['DIM1'] : ['dimensions', ...dim.split(':')]));
const region = (cx, cz) => `r.${Math.floor(cx / 32)}.${Math.floor(cz / 32)}.mca`, index = (cx, cz) => ((cz & 31) << 5) | (cx & 31);

/** Section Java : `cellule(i)` → nom de bloc, états compris (`nom[a=b]`), dans l'ordre Y Z X. */
export function sectionJ(y, cellule, biome = 'minecraft:plains') {
  const noms = [], rang = new Map(); const idx = Array.from({ length: 4096 }, (_, i) => { const n = cellule(i); if (!rang.has(n)) { rang.set(n, noms.length); noms.push(n); } return rang.get(n); });
  const bits = Math.max(4, Math.ceil(Math.log2(noms.length))), par = Math.floor(64 / bits), longs = [];
  if (noms.length > 1) for (let o = 0; o < 4096; o += par) { let v = 0n; for (let k = 0; k < par && o + k < 4096; k++) v |= BigInt(idx[o + k]) << BigInt(k * bits); longs.push([Number(BigInt.asIntN(32, v >> 32n)), Number(BigInt.asIntN(32, v))]); }
  const entree = (n) => { const m = /^([^[]+)(?:\[(.*)\])?$/.exec(n); return T.c({ Name: T.str(m[1]), ...(m[2] ? { Properties: T.c(Object.fromEntries(m[2].split(',').map((x) => x.split('=')).map(([a, b]) => [a, T.str(b)]))) } : {}) }); };
  return T.c({ Y: T.b(y), block_states: T.c({ palette: T.lc(noms.map(entree)), ...(longs.length ? { data: { type: 'longArray', value: longs } } : {}) }), biomes: T.c({ palette: T.ls([biome]) }) });
}
export const chunkJ = (sections = [], extra = {}) => racine({ DataVersion: T.i(4790), Status: T.str('minecraft:full'), sections: T.lc(sections), block_entities: T.lc([]), ...extra });
/**
 * Monde Java sur disque. chunks : { [dim]: { 'cx,cz': chunk } } ; entites : idem (fichiers entities/) ; dat : { 'data/…/x.dat': Buffer | valeur NBT } ;
 * abimer : [[dim, sorte, 'cx,cz']] → charge compressée remplacée par des octets indécodables ; tronquer : [[dim, sorte, 'cx,cz', octets]] → région coupée.
 */
export async function mondeJava({ chunks = {}, entites = {}, dat = {}, level = {}, abimer = [], tronquer = [] } = {}) {
  const root = dossierTemporaire();
  fs.writeFileSync(path.join(root, 'level.dat'), nbtBE({ Data: T.c({ DataVersion: T.i(4790), LevelName: T.str('t'), ...level }) }));
  for (const [sorte, par] of [['region', chunks], ['entities', entites]]) for (const [dim, l] of Object.entries(par)) {
    const dir = path.join(dossierDim(root, dim), sorte); fs.mkdirSync(dir, { recursive: true }); const regions = new Map();
    for (const [k, tag] of Object.entries(l)) { const [cx, cz] = k.split(',').map(Number), f = region(cx, cz); if (!regions.has(f)) regions.set(f, new Map()); regions.get(f).set(index(cx, cz), tag); }
    for (const [f, m] of regions) ecrireRegion(path.join(dir, f), m);
  }
  for (const [rel, v] of Object.entries(dat)) { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.isBuffer(v) ? v : nbtBE(v)); }
  const fichier = (dim, sorte, k) => { const [cx, cz] = k.split(',').map(Number); return [path.join(dossierDim(root, dim), sorte, region(cx, cz)), index(cx, cz)]; };
  for (const [dim, sorte, k] of abimer) { const [f, i] = fichier(dim, sorte, k); const b = fs.readFileSync(f); const pos = (b.readUInt32BE(i * 4) >>> 8) * 4096; b.fill(0x55, pos + 5, pos + 40); fs.writeFileSync(f, b); }
  for (const [dim, sorte, k, n] of tronquer) { const [f] = fichier(dim, sorte, k); fs.writeFileSync(f, fs.readFileSync(f).subarray(0, n)); }
  return JavaWorld.open(root);
}
const palLE = (name, states = {}) => nbtLE({ name: T.str(name), states: T.c(states), version: T.i(18168865) });
/** Sous-chunk Bedrock v9 : `cellule(i)` → nom de bloc, i dans l'ordre JAVA (y<<8 | z<<4 | x) pour comparer aux sections ci-dessus. */
export function sousChunk(y, cellule) {
  const noms = []; const at = (x, yy, z) => { const n = cellule((yy << 8) | (z << 4) | x); let k = noms.indexOf(n); if (k < 0) k = noms.push(n) - 1; return k; };
  const mots = Buffer.alloc(1024);
  for (let i = 0; i < 4096; i++) { const v = at(i >> 8, i & 15, (i >> 4) & 15); if (v > 3) throw new Error('4 blocs au plus'); const o = Math.floor(i / 16) * 4; mots.writeUInt32LE((mots.readUInt32LE(o) | (v << ((i % 16) * 2))) >>> 0, o); }
  const n = Buffer.alloc(4); n.writeInt32LE(noms.length); return Buffer.concat([Buffer.from([9, 1, y & 255, 2 << 1]), mots, n, ...noms.map((x) => palLE(x))]);
}
/** BedrockWorld réel en mémoire : chunks { 'dim,cx,cz': { clé: Buffer } }, acteurs { uid: Buffer } par chunk, enregistrements nommés (Buffer ou valeur NBT). */
export function mondeBedrock({ chunks = {}, acteurs = {}, digp = {}, nommes = {}, level = {} } = {}) {
  const w = new BedrockWorld('x'); w.level = racine(level); w.levelRoot = w.level;
  for (const [k, o] of Object.entries(chunks)) w.chunkKeys.set(k, new Map(Object.entries({ 44: Buffer.from([40]), 54: Buffer.from([2, 0, 0, 0]), ...o })));
  for (const [u, b] of Object.entries(acteurs)) w.actors.set(u, b);
  for (const [k, l] of Object.entries(digp)) w.digp.set(k, Buffer.concat(l.map((u) => Buffer.from(u, 'hex'))));
  for (const [k, b] of Object.entries(nommes)) w.named.set(k, Buffer.isBuffer(b) ? b : nbtLE(b));
  return w;
}
export const etat = (v) => (!v ? 'absent' : v.evaluated ? v.status : `NE:${v.reason}`);
export const court = (v) => (!v ? 'absent' : v.evaluated ? v.status : 'NE');
/** Sujets d'une famille énumérés depuis un monde source RÉEL, passés par JSON comme un registre. */
export async function sujetsDe(famille, edition, monde) {
  const { TargetView } = await import('../../oracles/target.mjs'); const fam = await import(`../../families/${famille}.mjs`);
  const l = await fam.enumerate({ worldId: 'T@1.0', source: { edition, world: monde }, sourceView: new TargetView({ edition, world: monde, label: 'source' }) });
  return JSON.parse(JSON.stringify(l)).map((s, i) => ({ id: `${famille}-${i}`, ...s }));
}
export async function vue(edition, monde) { const { TargetView } = await import('../../oracles/target.mjs'); return new TargetView({ edition, world: monde, opens: !!monde, label: 't' }); }
/** Évaluation par la vraie famille ; `source` : { edition, world } déjà ouverte (aucune archive). */
export async function noter(famille, sujets, { source, direct = null, retour = null, plus = {} }) {
  const fam = await import(`../../families/${famille}.mjs`);
  const ctx = { sourceEdition: source.edition, direct: direct || (await vue('none', null)), roundtrip: retour, header: {}, ...plus };
  if (famille === 'terrain') { ctx._terrainSource = source; ctx._terrainCadres = new Set(); } else if (fam.prepare) await fam.prepare(ctx, sujets);
  const out = []; for (const s of sujets) out.push({ s, res: await fam.evaluate(s, ctx) }); return out;
}
