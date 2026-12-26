// Banc de mutations du correcteur MCCB (05/12/2026) — outils d'ÉCRITURE dans une COPIE d'un monde de sortie.
// Ce dossier n'est importé par aucun point d'entrée du correcteur (oracles/evaluate.mjs) : il ne change ni
// l'empreinte `scorer`, ni aucun verdict. Il ne modifie jamais une sortie d'origine (copie extraite à part).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const nbt = require('prismarine-nbt');
const { LevelDB } = require('leveldb-zlib');

// ── NBT ────────────────────────────────────────────────────────────────────
export const lireUnLE = (buf, off = 0) => { const r = nbt.protos.little.parsePacketBuffer('nbt', buf, off); return { tag: r.data, taille: r.metadata.size }; };
export function lireTousLE(buf) { const out = []; let o = 0; while (o < buf.length) { const r = lireUnLE(buf, o); out.push(r.tag); o += r.taille; } return out; }
export const ecrireLE = (tag) => nbt.writeUncompressed(tag, 'little');
export const ecrireTousLE = (tags) => Buffer.concat(tags.map(ecrireLE));
export const lireBE = (buf) => nbt.protos.big.parsePacketBuffer('nbt', buf, 0).data;
export const ecrireBE = (tag) => nbt.writeUncompressed(tag, 'big');
export const simple = (t) => nbt.simplify(t);
// Accès typé : t.value[clé] = { type, value }.
export const champ = (t, k) => t?.value?.[k];
export const S = (v) => ({ type: 'string', value: v });
export const I = (v) => ({ type: 'int', value: v });
export const B = (v) => ({ type: 'byte', value: v });
export const F = (v) => ({ type: 'float', value: v });

// ── Bedrock : clés LevelDB ──────────────────────────────────────────────────
export function cleChunk(dim, cx, cz, tag, sub = null) {
  const b = Buffer.alloc(8 + (dim ? 4 : 0) + 1 + (sub === null ? 0 : 1));
  b.writeInt32LE(cx, 0); b.writeInt32LE(cz, 4); let o = 8;
  if (dim) { b.writeInt32LE(dim, o); o += 4; }
  b[o++] = tag; if (sub !== null) b.writeInt8(sub, o);
  return b;
}
export const TAG = { Data3D: 0x2b, Version: 0x2c, SubChunk: 0x2f, BlockEntity: 0x31, Finalized: 0x36, Structure: 0x77 };

/** Base LevelDB ouverte en écriture sur la COPIE extraite. */
export async function ouvrirBedrock(root) {
  const db = new LevelDB(path.join(root, 'db'), { createIfMissing: false });
  await db.open();
  const toutes = async () => { const out = []; const it = db.getIterator({ keys: true, values: true }); for await (const [k, v] of it) out.push([Buffer.from(k), Buffer.from(v)]); return out; };
  return { db, toutes, get: async (k) => { const v = await db.get(k); return v ? Buffer.from(v) : null; }, put: (k, v) => db.put(k, v), del: (k) => db.delete(k), fermer: () => db.close() };
}

/** Sous-chunk : décodage avec positions, pour réécrire la palette de la couche 0. */
export function decoderSousChunk(buf) {
  let o = 0; const version = buf[o++];
  if (version !== 8 && version !== 9) throw new Error(`sous-chunk version ${version} non gérée`);
  const n = buf[o++]; if (version === 9) o++;
  const couches = [];
  for (let s = 0; s < n; s++) {
    const debut = o; const h = buf[o++]; const bits = h >> 1;
    let idx = null;
    if (bits > 0) { const par = Math.floor(32 / bits), mots = Math.ceil(4096 / par); idx = new Uint16Array(4096); const m = (1 << bits) - 1; for (let i = 0; i < 4096; i++) idx[i] = (buf.readUInt32LE(o + Math.floor(i / par) * 4) >>> ((i % par) * bits)) & m; o += mots * 4; }
    const finIndex = o; let nb;
    if (bits === 0 && buf[o] === 0x0a) nb = 1; else { nb = buf.readInt32LE(o); o += 4; }
    const palette = []; for (let p = 0; p < nb; p++) { const r = lireUnLE(buf, o); palette.push(r.tag); o += r.taille; }
    couches.push({ debut, finIndex, fin: o, bits, idx, palette });
  }
  return { version, couches, buf };
}
/** Réécrit la palette (liste de tags) d'une couche, reste du sous-chunk inchangé. */
export function reecrirePalette(sc, couche, palette) {
  const c = sc.couches[couche];
  const cnt = Buffer.alloc(4); cnt.writeInt32LE(palette.length, 0);
  return Buffer.concat([sc.buf.subarray(0, c.finIndex), cnt, ...palette.map(ecrireLE), sc.buf.subarray(c.fin)]);
}
export const nomPalette = (t) => champ(t, 'name')?.value;
export const etatsPalette = (t) => champ(t, 'states');

/** Data3D : change l'identifiant de biome de la première pile (sous-chunk le plus bas). Renvoie [avant, après]. */
export function changerBiome(buf) {
  const o = 512; const h = buf[o]; const bits = h >> 1;
  if (bits === 0) { const avant = buf.readInt32LE(o + 1); const apres = avant === 1 ? 2 : 1; const b = Buffer.from(buf); b.writeInt32LE(apres, o + 1); return { buf: b, avant, apres }; }
  const par = Math.floor(32 / bits), mots = Math.ceil(4096 / par); const p = o + 1 + mots * 4; const nb = buf.readInt32LE(p);
  const b = Buffer.from(buf); const avant = []; const apres = [];
  for (let i = 0; i < nb; i++) { const v = b.readInt32LE(p + 4 + 4 * i); avant.push(v); const w = v === 1 ? 2 : 1; apres.push(w); b.writeInt32LE(w, p + 4 + 4 * i); }
  return { buf: b, avant, apres };
}

/** level.dat Bedrock : lecture / réécriture (en-tête 8 octets + NBT LE). */
export function lireLevelBedrock(root) { const b = fs.readFileSync(path.join(root, 'level.dat')); return { version: b.readInt32LE(0), tag: lireUnLE(b, 8).tag }; }
export function ecrireLevelBedrock(root, { version, tag }) { const n = ecrireLE(tag); const h = Buffer.alloc(8); h.writeInt32LE(version, 0); h.writeInt32LE(n.length, 4); fs.writeFileSync(path.join(root, 'level.dat'), Buffer.concat([h, n])); }

export const nouvelUid = () => { const b = crypto.randomBytes(8); b[7] &= 0x7f; return b; };
export const uidLong = (b) => ({ type: 'long', value: [b.readInt32LE(4), b.readInt32LE(0)] });

// ── Java : fichiers de région ───────────────────────────────────────────────
export function lireRegion(f) {
  const b = fs.readFileSync(f); const out = new Map();
  for (let i = 0; i < 1024; i++) {
    const loc = b.readUInt32BE(i * 4); const off = loc >>> 8, cnt = loc & 0xff; if (!off || !cnt) continue;
    const p = off * 4096; const len = b.readUInt32BE(p); const ct = b[p + 4]; const data = b.subarray(p + 5, p + 4 + len);
    const raw = ct === 1 ? zlib.gunzipSync(data) : ct === 2 ? zlib.inflateSync(data) : ct === 3 ? data : null;
    if (!raw) throw new Error(`compression ${ct} non gérée (${f})`);
    out.set(i, lireBE(raw));
  }
  return out;
}
export function ecrireRegion(f, chunks) {
  const loc = Buffer.alloc(4096), ts = Buffer.alloc(4096); const corps = []; let secteur = 2;
  for (const [i, tag] of [...chunks].sort((a, b) => a[0] - b[0])) {
    const z = zlib.deflateSync(ecrireBE(tag)); const tete = Buffer.alloc(5); tete.writeUInt32BE(z.length + 1, 0); tete[4] = 2;
    let bloc = Buffer.concat([tete, z]); const n = Math.ceil(bloc.length / 4096); if (n > 255) throw new Error('chunk trop grand');
    bloc = Buffer.concat([bloc, Buffer.alloc(n * 4096 - bloc.length)]); loc.writeUInt32BE((secteur << 8) | n, i * 4); corps.push(bloc); secteur += n;
  }
  fs.writeFileSync(f, Buffer.concat([loc, ts, ...corps]));
}
export const fichierRegion = (dossier, cx, cz) => path.join(dossier, `r.${Math.floor(cx / 32)}.${Math.floor(cz / 32)}.mca`);
export const indexRegion = (cx, cz) => ((cz & 31) << 5) | (cx & 31);
export function dossierDim(root, dim) { return dim === 'minecraft:overworld' ? root : dim === 'minecraft:the_nether' ? path.join(root, 'DIM-1') : dim === 'minecraft:the_end' ? path.join(root, 'DIM1') : null; }
/** Modifie le chunk Java (région `sous` = region | entities) qui contient (x, z). */
export function modifierChunkJava(root, dim, sous, x, z, fn) {
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  const f = fichierRegion(path.join(dossierDim(root, dim), sous), cx, cz);
  const ch = lireRegion(f); const i = indexRegion(cx, cz); const t = ch.get(i); if (!t) throw new Error(`chunk ${cx},${cz} absent (${sous})`);
  const res = fn(t); ecrireRegion(f, ch); return res;
}
/** Section d'un chunk Java (format 1.18+ : sections[].block_states.palette). */
export function sectionJava(chunk, y) {
  const secs = champ(chunk, 'sections')?.value?.value || [];
  return secs.find((s) => Number(s.Y?.value) === Math.floor(y / 16)) || null;
}

// ── Archives ────────────────────────────────────────────────────────────────
export function zipper(dir, sortie) {
  const AdmZip = require('adm-zip'); const z = new AdmZip();
  const marche = (d, rel) => { for (const n of fs.readdirSync(d)) { if (n === '.mccb-extracted') continue; const p = path.join(d, n), r = rel ? `${rel}/${n}` : n; if (fs.statSync(p).isDirectory()) marche(p, r); else z.addFile(r, fs.readFileSync(p)); } };
  marche(dir, ''); z.writeZip(sortie);
}
export function dezipper(f, dir) {
  const AdmZip = require('adm-zip'); const z = new AdmZip(f);
  for (const e of z.getEntries()) { const rel = e.entryName.replace(/\\/g, '/'); if (rel.split('/').includes('..')) throw new Error('entrée dangereuse'); const d = path.join(dir, rel); if (e.isDirectory) { fs.mkdirSync(d, { recursive: true }); continue; } fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, e.getData()); }
}
export function racineMonde(dir) {
  const q = [dir];
  while (q.length) { const d = q.shift(); const e = fs.readdirSync(d, { withFileTypes: true }); if (e.some((x) => x.isFile() && x.name === 'level.dat')) return d; for (const x of e) if (x.isDirectory()) q.push(path.join(d, x.name)); }
  throw new Error('pas de level.dat');
}
