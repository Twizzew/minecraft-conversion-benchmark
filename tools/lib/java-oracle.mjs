// Rule 60 (v1.3 closure): the Java oracle is AUTHENTICATED before any assertion is written.
// Two Java inputs decide verdicts and live outside the repository:
//  - the Minecraft Java game (jar + libraries), which the normaliser runs on every Java world
//    (Mojang's file fix and DataFixerUpper): the jar must be the one the freeze records
//    (`references.java_game.jar_sha256`), each library the file its version manifest names
//    (SHA-1 from the manifest);
//  - Mojang's data reports `blocks.json` and `registries.json` (lib/registry.mjs: block-state
//    defaults, known items), which must be the reports the fixture registry was built with
//    (its header `java_reference`, itself pinned by the freeze through the registry's content
//    hash).
// A mismatch is fatal before any output is opened. Recording the hashes was not a check.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { identiteJava } from './open.mjs';
import { javaRegistry } from './registry.mjs';

const hash = (algo, file) => crypto.createHash(algo).update(fs.readFileSync(file)).digest('hex');

/** The Java game actually used: jar, manifest, libraries (classpath of tools/java/classpath.mjs). */
export function javaGameIdentity(id = identiteJava()) {
  const manifest = JSON.parse(fs.readFileSync(id.manifeste, 'utf8'));
  // R115-10 : correspondance un à un — chaque bibliothèque du manifeste présente UNE fois, aucune autre (avant : deux nombres comparés, une bibliothèque en
  // double compensait une bibliothèque absente)
  const want = new Map(), vus = new Map(), bad = [];
  // 13/12/2026 : seules les bibliothèques que le manifeste destine à CE système (mêmes règles `os` que tools/java/classpath.mjs) — avant, les
  // natifs Linux et macOS, jamais installés par le lanceur sous Windows, rendaient toute authentification impossible.
  const OS = { win32: 'windows', darwin: 'osx', linux: 'linux' }[process.platform];
  const pourCeSysteme = (rules) => { if (!rules?.length) return true; let ok = false; for (const r of rules) if (!r.os || r.os.name === OS) ok = r.action === 'allow'; return ok; };
  for (const l of (manifest.libraries || []).filter((x) => pourCeSysteme(x.rules))) { const a = l.downloads?.artifact; if (a?.path) want.set(a.path.split('/').join(path.sep), a.sha1); }
  for (const { fichier: e, sha1 } of id.bibliotheques) {
    const rel = [...want.keys()].find((p) => e.endsWith(path.sep + p));
    if (!rel) { bad.push(`${path.basename(e)}: not in the version manifest`); continue; }
    if (vus.has(rel)) bad.push(`${path.basename(e)}: twice on the classpath`); vus.set(rel, sha1);
    if (sha1 !== want.get(rel)) bad.push(`${path.basename(e)}: SHA-1 differs from the version manifest`);
  }
  const absentes = [...want.keys()].filter((x) => !vus.has(x)); if (absentes.length) bad.push(`${absentes.length} manifest libraries not on the classpath (${path.basename(absentes[0])})`);
  if (manifest.downloads?.client?.sha1 && hash('sha1', id.jar) !== manifest.downloads.client.sha1) bad.push(`${path.basename(id.jar)}: SHA-1 differs from the version manifest`);
  return { jar_file: path.basename(id.jar), jar_sha256: id.jar_sha256, manifest_sha256: id.manifest_sha256, classpath_sha256: id.classpath_sha256, libraries: vus.size, library_problems: bad, java_runtime: id.java_runtime, environnement: id.environnement };
}
/**
 * R115-10 — confronte une identité OBSERVÉE ({ reports, game } d'une notation) à ses références : rapports du registre, jeu et rapports du gel. Partagé par
 * l'évaluation (avant toute lecture) et par la vérification d'une notation publiée : celle-ci ne lisait que `authenticated: true` et comparait entre elles
 * des valeurs ATTENDUES — une identité observée différente passait. `attendu` : champs connus ; `exiges` : champs sans lesquels rien n'est authentifié.
 */
export const CHAMPS_RAPPORTS = ['blocks_json_sha256', 'registries_json_sha256', 'commands_json_sha256'], CHAMPS_JEU = ['jar_sha256', 'manifest_sha256', 'classpath_sha256'];
export function ecartsIdentite(identite, attendu, source, exiges = []) {
  const pb = [], vu = { ...(identite?.reports || {}), ...(identite?.game || {}) };
  // le manifeste ne fait que NOMMER jar et bibliothèques : là où la référence porte l'empreinte des octets exécutés (classpath_sha256) et qu'ils sont les mêmes,
  // un manifeste réécrit par le lanceur n'est pas un écart ; sans elle (gels antérieurs), il est la seule référence des bibliothèques et doit être le même.
  const octetsConnus = !!attendu?.classpath_sha256 && attendu.classpath_sha256 === vu.classpath_sha256 && attendu.jar_sha256 === vu.jar_sha256;
  for (const k of [...CHAMPS_RAPPORTS, ...CHAMPS_JEU]) {
    if (k === 'manifest_sha256' && octetsConnus) continue;
    if (!attendu?.[k]) { if (exiges.includes(k)) pb.push(`no reference for ${k === 'jar_sha256' ? 'the Java game jar' : k} (${source})`); continue; }
    if (!vu[k]) pb.push(`${k} not observed`); else if (vu[k] !== attendu[k]) pb.push(`Java ${k.replace('_sha256', '').replace('_json', '.json')} used is ${vu[k]}, ${source} records ${attendu[k]}`);
  }
  return pb;
}

/**
 * Check the Java oracle against its references. `expected` = { jar_sha256, blocks_json_sha256,
 * registries_json_sha256, commands_json_sha256 } (any missing reference is itself a problem), manifest_sha256, classpath_sha256. Returns
 * { identity, problems } — the caller refuses to grade when problems is not empty.
 */
export function checkJavaOracle(expected) {
  const p = javaRegistry().provenance, reports = Object.fromEntries(CHAMPS_RAPPORTS.map((k) => [k, p[k]])); // loads (and caches) the reports the families will use
  let game = null; const problems = [];
  try { game = javaGameIdentity(); } catch (e) { problems.push(`Java game not readable: ${e.message.split('\n')[0]}`); }
  const identity = { reports, game };
  problems.push(...ecartsIdentite(game ? identity : { reports }, game ? expected : { ...expected, jar_sha256: undefined, manifest_sha256: undefined, classpath_sha256: undefined }, 'the reference (freeze or fixture registry)', [...CHAMPS_RAPPORTS, ...(game ? ['jar_sha256'] : [])]));
  if (game) problems.push(...game.library_problems.map((x) => `library ${x}`));
  return { identity, problems };
}
