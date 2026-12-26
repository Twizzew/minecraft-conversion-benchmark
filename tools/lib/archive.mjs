// World archives: hashing, extraction into a content-addressed cache, world-root discovery.
// Nothing here ever writes into an archive or into a previously extracted tree.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const AdmZip = require('adm-zip');

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const WORK_ROOT = process.env.MCCB_WORK_DIR || path.join(REPO_ROOT, '_staging', 'work');

export function sha256File(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1 << 20);
  let n;
  try { while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n)); }
  finally { fs.closeSync(fd); }
  return h.digest('hex');
}

export const sha256Buf = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Extract an archive once into WORK_ROOT/extract/<sha256>; returns { dir, sha256 }. */
export function extractArchive(file, { expectSha256 } = {}) {
  const sha256 = sha256File(file);
  if (expectSha256 && expectSha256 !== sha256) {
    throw new Error(`hash mismatch for ${file}: expected ${expectSha256}, got ${sha256}`);
  }
  const dir = path.join(WORK_ROOT, 'extract', sha256);
  const done = path.join(dir, '.mccb-extracted');
  // Audit r114 (I33) : un dossier déjà extrait n'est réutilisé que s'il est INTACT — même nombre de fichiers, mêmes tailles et,
  // en contrôle complet (MCCB_VERIFIER_CACHE=1, imposé par une notation officielle), même empreinte de chaque fichier que celle
  // relevée à l'extraction. Un cache altéré, partiel ou d'avant ce contrôle est refait à partir de l'archive authentifiée.
  if (fs.existsSync(done) && !cacheIntact(dir, done)) fs.rmSync(dir, { recursive: true, force: true });
  if (!fs.existsSync(done)) {
    const tmp = `${dir}.tmp-${process.pid}`;
    fs.mkdirSync(tmp, { recursive: true });
    const zip = new AdmZip(file);
    const releve = [];
    for (const e of zip.getEntries()) {
      const rel = e.entryName.replace(/\\/g, '/');
      if (rel.split('/').includes('..') || path.isAbsolute(rel)) throw new Error(`unsafe entry ${rel}`);
      const dest = path.join(tmp, rel);
      if (e.isDirectory) { fs.mkdirSync(dest, { recursive: true }); continue; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const data = e.getData();
      fs.writeFileSync(dest, data);
      releve.push([rel, data.length, crypto.createHash('sha1').update(data).digest('hex')]);
    }
    fs.writeFileSync(path.join(tmp, '.mccb-extracted'), JSON.stringify({ archive: path.basename(file), sha256, fichiers: releve }) + '\n');
    poserCache(tmp, dir, () => cacheIntact(dir, done));
  }
  return { dir, sha256 };
}

/** Relevé d'un arbre : [[chemin, taille, sha1?]] (sans le marqueur). */
export function releverArbre(dir, avecEmpreinte = true, exclus = new Set(['.mccb-extracted', '.mccb-cache.json'])) {
  const out = [];
  const marche = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r2 = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) marche(path.join(d, e.name), r2); else if (!exclus.has(r2)) { const p = path.join(d, e.name); out.push([r2, fs.statSync(p).size, ...(avecEmpreinte ? [crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex')] : [])]); } } };
  marche(dir, '');
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
/** Le dossier correspond-il au relevé enregistré ? Tailles toujours ; empreintes si MCCB_VERIFIER_CACHE=1. */
export function arbreConforme(dir, releve) {
  if (!Array.isArray(releve)) return false;
  const complet = process.env.MCCB_VERIFIER_CACHE === '1';
  const vu = releverArbre(dir, complet), attendu = releve.slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  if (vu.length !== attendu.length) return false;
  return vu.every((x, i) => x[0] === attendu[i][0] && x[1] === attendu[i][1] && (!complet || x[2] === attendu[i][2]));
}
/**
 * Met en place un dossier de cache préparé à part. Deux notations parallèles peuvent préparer le même (banc parallèle, 14/12/2026 : le second renommage
 * échouait et sa mutation finissait en « erreur ») : si l'autre l'a déjà posé et qu'il est conforme, la copie en trop est jetée, rien n'est remplacé.
 */
export function poserCache(tmp, out, conforme) {
  for (let i = 0; ; i++) {
    if (fs.existsSync(out)) { if (conforme()) { fs.rmSync(tmp, { recursive: true, force: true }); return; } fs.rmSync(out, { recursive: true, force: true }); }
    try { fs.renameSync(tmp, out); return; } catch (e) { if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); }
  }
}
function cacheIntact(dir, marqueur) {
  try { return arbreConforme(dir, JSON.parse(fs.readFileSync(marqueur, 'utf8')).fichiers); } catch { return false; }
}

/** Directory that holds level.dat (the shallowest one). */
export function findWorldRoot(dir) {
  const queue = [dir];
  while (queue.length) {
    const d = queue.shift();
    const entries = fs.readdirSync(d, { withFileTypes: true });
    if (entries.some((e) => e.isFile() && e.name === 'level.dat')) return d;
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.')) queue.push(path.join(d, e.name));
  }
  throw new Error(`no level.dat under ${dir}`);
}

/** 'java' | 'bedrock' from a world root. */
export function detectEdition(root) {
  if (fs.existsSync(path.join(root, 'db')) && fs.statSync(path.join(root, 'db')).isDirectory()) return 'bedrock';
  return 'java';
}

/** List archive entries without extracting (name, size, crc). */
export function listArchive(file) {
  const zip = new AdmZip(file);
  return zip.getEntries().filter((e) => !e.isDirectory).map((e) => ({ name: e.entryName, size: e.header.size, crc: e.header.crc }));
}
