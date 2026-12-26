#!/usr/bin/env node
// Audit r114 (I20) — NOMS que chaque jeu connaît, lus dans le jeu lui-même :
//  • Java 26.3 : toutes les chaînes des tables de constantes des classes du jar officiel ;
//  • Bedrock : toutes les chaînes ASCII du binaire du serveur officiel (bedrock_server).
// Une clé NBT qu'une SORTIE porte, que la source n'a pas et qui n'est dans AUCUNE de ces chaînes est inconnue du jeu : il ne la
// lit pas (et l'efface en réenregistrant). C'est le critère — le même pour tous les convertisseurs — qui remplace l'ancien
// filtre par préfixe « WS… » (lib/cles-du-jeu.mjs).
//   node tools/reference/build-cles-du-jeu.mjs <26.3.jar> <bedrock_server(.exe)> <version Bedrock>     (depuis 02-mccb/)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const AdmZip = createRequire(import.meta.url)('adm-zip');
const [jar, exe, versionB] = process.argv.slice(2);
const NOM = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/;
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sortie = (nom, set, entete) => { const f = path.join('docs', 'reference', nom); fs.writeFileSync(f, zlib.gzipSync(Buffer.from(`${entete}\n${[...set].sort().join('\n')}\n`), { level: 9 })); console.log(`${f} : ${set.size} noms`); };
// ── Java : chaînes UTF-8 (étiquette 1) de la table des constantes de chaque .class
const java = new Set();
for (const e of new AdmZip(jar).getEntries()) {
  if (!e.entryName.endsWith('.class')) continue;
  const b = e.getData(); if (b.readUInt32BE(0) !== 0xcafebabe) continue;
  let o = 8; const n = b.readUInt16BE(o); o += 2;
  for (let i = 1; i < n; i++) {
    const t = b[o++];
    if (t === 1) { const l = b.readUInt16BE(o); o += 2; const s = b.toString('latin1', o, o + l); o += l; if (NOM.test(s)) java.add(s); }
    else if (t === 3 || t === 4 || t === 9 || t === 10 || t === 11 || t === 12 || t === 17 || t === 18) o += 4;
    else if (t === 5 || t === 6) { o += 8; i++; }
    else if (t === 7 || t === 8 || t === 16 || t === 19 || t === 20) o += 2;
    else if (t === 15) o += 3;
    else throw new Error(`${e.entryName} : étiquette de constante ${t} inconnue`);
  }
}
sortie('cles-du-jeu-java-26.3.txt.gz', java, `# noms des tables de constantes du jar Java 26.3 (sha256 ${sha(jar)})`);
// ── Bedrock : suites ASCII du binaire, bornées par un octet qui n'est pas un caractère de nom
const bin = fs.readFileSync(exe); const bedrock = new Set();
const estNom = new Uint8Array(256); for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_') estNom[c.charCodeAt(0)] = 1;
for (let i = 0, d = -1; i <= bin.length; i++) {
  if (i < bin.length && estNom[bin[i]]) { if (d < 0) d = i; continue; }
  if (d >= 0) { const l = i - d; if (l >= 1 && l <= 48) { const s = bin.toString('latin1', d, i); if (NOM.test(s)) bedrock.add(s); } d = -1; }
}
sortie(`cles-du-jeu-bedrock-${versionB}.txt.gz`, bedrock, `# suites ASCII (noms) du serveur Bedrock officiel ${versionB} (sha256 ${sha(exe)})`);
