#!/usr/bin/env node
// Evaluate one converter run (direct leg) and, if given, its return leg against the
// fixture registry of the source world.
//   node tools/oracles/evaluate.mjs --world J04@1.0 --direct <runId> [--roundtrip <runId>]
//        [--converter worldswitch] [--out results/<converter>/<runId>]
//        [--fixtures <registry .jsonl.gz>] [--expect-fixtures-content <sha256>]
//        [--freeze reports/freeze/FREEZE-v1.3.json[,addendum.json]]
// With --freeze the grading is OFFICIAL: the registry's content hash must be the one the freeze
// recorded for this world (no entry, or another hash → refused, exit 2) and the summary records
// the freeze files. Without it the grading is recorded as `dev` (not usable in an official table).
// Provenance is checked first: the direct run must have consumed the canonical source
// (same SHA-256), and the return run must have consumed the direct run's output.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { REPO_ROOT, sha256File } from '../lib/archive.mjs';
import { worldEntry, openRunOutput, runRecord, openSource } from '../lib/open.mjs';
import { FAMILIES } from '../families/index.mjs';
import { readFixtures, isPrivateWorld, PRIVATE_DIR, joinLines } from '../lib/fixtures-io.mjs';
import { TargetView } from './target.mjs';
import { notEvaluated, REASON, STATUSES } from '../lib/status.mjs';
import { scorerIdentity, rulesetIdentity } from '../lib/fingerprint.mjs';
import { freezeFixtureRefs } from '../lib/freeze-ref.mjs';
import { outputRegistry } from '../lib/output-registry.mjs';
import { checkJavaOracle } from '../lib/java-oracle.mjs';
import { chainesNonExactes } from '../lib/nbt.mjs';
import { noterCouverture } from '../lib/couverture.mjs';
import { sansSolution } from '../lib/sans-solution.mjs';
import { formatNonPrisEnCharge, verdictNonPrisEnCharge } from '../lib/non-pris-en-charge.mjs';

const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const worldId = arg('world');
const directId = arg('direct');
const rtId = arg('roundtrip');
const converter = arg('converter', 'worldswitch');
const onlyFam = arg('families')?.split(',');
// R115-06 : notation CIBLÉE du banc de mutations — sujets nommés seulement, preuves non tronquées ; jamais une notation officielle ni publiable (familles et
// sujets limités : le tri et le comparatif la refusent).
const onlySujets = arg('sujets') ? new Set(arg('sujets').split(',')) : null, preuveComplete = process.argv.includes('--preuve-complete');
if (onlySujets && !onlyFam) { console.error('--sujets needs --families'); process.exit(2); }
// Results of a PRIVATE world never go to results/ (repository): _staging/private/results/.
const out = path.resolve(arg('out', path.join(isPrivateWorld(worldId) ? path.join(PRIVATE_DIR, 'results') : path.join(REPO_ROOT, 'results'), converter, directId)));

const entry = worldEntry(worldId);
// The registry is the routed one (manifests/worlds.json status) unless named explicitly; a
// named or expected registry is checked by its CONTENT hash (v1.3 closure, fixture routing).
const fx = readFixtures(worldId, { file: arg('fixtures') });
const { header, subjects } = fx;
const expectFx = arg('expect-fixtures-content');
if (expectFx && fx.content_sha256 !== expectFx) { console.error(`FIXTURE CHECK FAILED: ${fx.file} content ${fx.content_sha256}, expected ${expectFx}`); process.exit(2); }
let grading = { mode: 'dev' };
// Audit r114 (I19) : une notation OFFICIELLE est complète — toutes les familles, l'aller ET le retour. `--families` reste
// possible pour une analyse ciblée, jamais avec `--freeze` ; le résumé dit toujours quelles familles ont été notées.
if (arg('freeze') && onlyFam) { console.error('OFFICIAL GRADING REFUSED: --families limits the families; an official grading (--freeze) judges all of them'); process.exit(2); }
if (arg('freeze') && !rtId) { console.error('OFFICIAL GRADING REFUSED: an official grading (--freeze) needs the return leg (--roundtrip)'); process.exit(2); }
if (arg('freeze')) {
  let refs;
  try { refs = freezeFixtureRefs(arg('freeze')); } catch (e) { console.error(`FREEZE CHECK FAILED: ${e.message}`); process.exit(2); }
  const want = refs.fixtures.get(worldId);
  if (!want) { console.error(`FREEZE CHECK FAILED: the freeze files given record no fixture registry for ${worldId}`); process.exit(2); }
  if (fx.content_sha256 !== want) { console.error(`FIXTURE CHECK FAILED: ${worldId} ${fx.file} content ${fx.content_sha256}, freeze records ${want}`); process.exit(2); }
  grading = { mode: 'official', freeze: refs.files, fixtures_content_expected: want, java_game_expected: refs.javaGame };
  process.env.MCCB_VERIFIER_CACHE = '1'; // audit r114 (I33) : officiel = caches relus fichier par fichier, ou refaits
}

// ── provenance checks (a mismatch is fatal: never evaluate the wrong input) ──
const dRun = runRecord(directId);
const problems = [];
if (dRun.source.sha256 !== entry.asset.sha256) problems.push(`direct run consumed ${dRun.source.sha256}, canonical source is ${entry.asset.sha256}`);
if (header.source_sha256 !== entry.asset.sha256) problems.push('fixture file was built from another source');
let rRun = null;
if (rtId) {
  rRun = runRecord(rtId);
  if (!dRun.output || rRun.source.sha256 !== dRun.output.sha256) problems.push(`return run consumed ${rRun.source.sha256}, direct output is ${dRun.output?.sha256}`);
}
// Audit r114 (I19) : cohérence des deux jambes — même convertisseur, sens opposés, aller parti de l'édition de la source.
// Contre-audit r114 (A25) : directions OBLIGATOIRES et EXACTES — l'aller part de l'édition de la source vers l'autre, le retour
// fait l'inverse (avant : champ facultatif, et deux chaînes simplement différentes passaient pour un aller-retour).
const sensDe = (run) => { const d = String(run?.direction || ''); return /^(j2b|java_to_bedrock)$/i.test(d) ? 'java_to_bedrock' : /^(b2j|bedrock_to_java)$/i.test(d) ? 'bedrock_to_java' : d ? `inconnue:${d}` : null; };
const attenduAller = entry.edition === 'java' ? 'java_to_bedrock' : 'bedrock_to_java', attenduRetour = entry.edition === 'java' ? 'bedrock_to_java' : 'java_to_bedrock';
if (sensDe(dRun) !== attenduAller) problems.push(`direct run direction "${dRun?.direction ?? 'absent'}" is not ${attenduAller} (source ${entry.edition})`);
if (rRun && sensDe(rRun) !== attenduRetour) problems.push(`return run direction "${rRun?.direction ?? 'absent'}" is not ${attenduRetour}`);
const identite = (c) => JSON.stringify(['name', 'version', 'commit', 'engine_package_version'].map((k) => c?.[k] ?? null)); // (les lignes de commande propres à chaque jambe ne comptent pas)
if (rRun && identite(rRun.converter) !== identite(dRun.converter)) problems.push('direct and return runs were not made by the same converter build');
if (problems.length) { console.error('PROVENANCE CHECK FAILED:\n  ' + problems.join('\n  ')); process.exit(2); }
// official grading: the outputs must be the historical ones (authenticated output registry);
// the archive's bytes are then checked against that hash when it is opened (extractArchive)
if (grading.mode === 'official') {
  if (!arg('outputs')) { console.error('OUTPUT CHECK FAILED: an official grading (--freeze) needs --outputs <published OUTPUTS.sha256[,…]>'); process.exit(2); }
  let reg;
  try { reg = outputRegistry(arg('outputs')); } catch (e) { console.error(`OUTPUT CHECK FAILED: ${e.message}`); process.exit(2); }
  const wrong = [[directId, dRun], ...(rtId ? [[rtId, rRun]] : [])].filter(([id, run]) => !reg.outputs.get(id) || run.output?.sha256 !== reg.outputs.get(id));
  if (wrong.length) { console.error(`OUTPUT CHECK FAILED: not the historical outputs: ${wrong.map(([id, run]) => `${id} (${run.output?.sha256 ?? 'no output'} vs ${reg.outputs.get(id) ?? 'not in the registry'})`).join('; ')}`); process.exit(2); }
  grading.outputs = reg.files;
}

// Rule 60 (v1.3 closure): the Java oracle (game jar + libraries, data reports) is authenticated
// before any output is opened or any row written. Official grading: any mismatch is fatal.
// A dev grading records the check (and its problems) and stays out of official tables.
// Contre-audit r114 (A25) : la référence Java du gel et celle du registre ne sont plus FUSIONNÉES en silence (la seconde écrasait
// la première) — une contradiction est un problème (fatal en officiel).
const refGel = grading.java_game_expected?.jar_sha256, refRegistre = header.java_reference?.jar_sha256;
const javaOracle = checkJavaOracle({ ...(header.java_reference || {}), jar_sha256: refGel ?? refRegistre, manifest_sha256: grading.java_game_expected?.manifest_sha256 ?? header.java_reference?.manifest_sha256, classpath_sha256: grading.java_game_expected?.classpath_sha256 ?? header.java_reference?.classpath_sha256 });
if (refGel && refRegistre && refGel !== refRegistre) javaOracle.problems.push(`Java reference of the freeze (${refGel}) contradicts the registry header (${refRegistre})`);
if (javaOracle.problems.length) {
  if (grading.mode === 'official') { console.error('JAVA ORACLE CHECK FAILED:\n  ' + javaOracle.problems.join('\n  ')); process.exit(2); }
  console.error('warning (dev grading): Java oracle not authenticated:\n  ' + javaOracle.problems.join('\n  '));
}

// Empreintes prises AU DÉMARRAGE (09/11/2026) : prises à la fin, une notation lancée avec un ancien script et
// finie après une modification sur le disque portait l'empreinte du nouveau script.
const SCORER = scorerIdentity(), RULESET = rulesetIdentity();
const t0 = Date.now();
const dOut = await openRunOutput(directId);
const direct = new TargetView({ edition: dOut.edition, world: dOut.world, opens: dOut.worldOpens !== false && !dOut.missing, label: 'direct', run: directId, normalize: dOut.normalize });
let roundtrip = null, rOut = null;
if (rtId) {
  rOut = await openRunOutput(rtId);
  roundtrip = new TargetView({ edition: rOut.edition, world: rOut.world, opens: rOut.worldOpens !== false && !rOut.missing, label: 'roundtrip', run: rtId, normalize: rOut.normalize });
}
// Rapport F/G (F03) : l'ÉDITION réellement détectée de chaque sortie est imposée — l'aller produit l'autre édition, le retour celle de la
// source. Directions déclarées et empreintes concordantes ne suffisent pas (une sortie Java rangée comme aller d'un monde Java était notée).
{
  const autre = entry.edition === 'java' ? 'bedrock' : 'java'; const pb = [];
  if (dOut.edition && dOut.edition !== autre) pb.push(`direct output is a ${dOut.edition} world, ${autre} expected (source ${entry.edition})`);
  if (rOut?.edition && rOut.edition !== entry.edition) pb.push(`return output is a ${rOut.edition} world, ${entry.edition} expected`);
  if (pb.length) { console.error('PROVENANCE CHECK FAILED:\n  ' + pb.join('\n  ')); for (const t of [direct, roundtrip]) t?.world?.cleanup?.(); process.exit(2); }
}
const ctx = { worldId, sourceEdition: entry.edition, direct, roundtrip, header, _registre: subjects, ...(preuveComplete ? { preuveComplete } : {}) }; // (R124-FP16) références d'objets aux cartes
// R122b (décision de l'utilisateur, 19/12/2026) : format de la source NON PRIS EN CHARGE par le convertisseur, constaté sur preuves (journal « 0 chunks
// converted », sortie sans aucun chunk, régions de la source sous `dimensions/`) — verdict de CELLULE : chaque assertion UNSUPPORTED, jamais un FAIL par sujet.
const nonPrisEnCharge = await formatNonPrisEnCharge({ editionSource: entry.edition, directId, sortie: { edition: dOut.edition, world: dOut.world }, ouvrirSource: () => openSource(worldId) });
if (nonPrisEnCharge) process.stderr.write(`[evaluate] cellule NON PRISE EN CHARGE (${nonPrisEnCharge.motif}) : ${JSON.stringify(nonPrisEnCharge.preuves)}\n`);

// Written to a temporary folder first and swapped in only once complete: an interrupted or
// failed evaluation never leaves a half-written or stale result under the final name.
const tmpOut = `${out}.tmp-${process.pid}`;
fs.rmSync(tmpOut, { recursive: true, force: true });
fs.mkdirSync(tmpOut, { recursive: true });
const rows = [];
const summary = {};
// Audit r114 (I18) : COUVERTURE INTERNE des verdicts agrégés — un PASS de `data` à l'aller ne porte que sur les propriétés
// qu'une règle sait comparer ; un PASS de `terrain.blocks` que sur les blocs jugés. Totaux par famille.aspect.niveau, lus par
// le comparatif : ce qui n'est pas comparé est compté, jamais confondu avec du conforme.
const couverture = {}; const clesInconnues = {};
// Contre-audit r114 (A02) : toutes les conventions des familles sont reconnues (avant : `compares`, `unproven_in_target`, `non_juges`
// étaient ignorées — `compares:10, not_judged:90` devenait 0 jugé), et chaque niveau compte aussi ses sujets NON ÉVALUÉS et NON
// APPLICABLES (dénominateurs explicites). Les unités restent par famille.aspect : jamais additionnées entre familles.
const noteCouverture = (fam, aspect, level, res) => noterCouverture(couverture, fam, aspect, level, res);
const bump = (fam, aspect, level, res) => {
  const k = `${fam}|${aspect}|${level}`;
  const s = (summary[k] ||= { family: fam, aspect, level, counts: Object.fromEntries(STATUSES.map((x) => [x, 0])), not_evaluated: 0, reasons: {} });
  if (res.evaluated) s.counts[res.status]++;
  else { s.not_evaluated++; s.reasons[res.reason] = (s.reasons[res.reason] || 0) + 1; }
};
for (const f of FAMILIES) {
  if (onlyFam && !onlyFam.includes(f.name)) continue;
  const mine = subjects.filter((s) => s.family === f.name && (!onlySujets || onlySujets.has(s.id)));
  if (f.prepare && !nonPrisEnCharge) await f.prepare(ctx, mine, onlySujets ? subjects.filter((s) => s.family === f.name) : mine); // (audit 3, P2-2) structure : regroupement sur tout le registre
  // Evaluate in geographic order (region, chunk, height) so world readers hit their
  // caches; each subject is judged independently, and rows are written in fixture order.
  const key = (s) => { const p = s.locator?.pos; return p ? [s.locator.dim || '', Math.floor(p[0] / 512), Math.floor(p[2] / 512), Math.floor(p[0] / 16), Math.floor(p[2] / 16), p[1]] : null; };
  const cmp = (a, b) => { const ka = key(mine[a]), kb = key(mine[b]); if (!ka || !kb) return (ka ? 1 : 0) - (kb ? 1 : 0) || a - b; for (let i = 0; i < ka.length; i++) { if (ka[i] < kb[i]) return -1; if (ka[i] > kb[i]) return 1; } return a - b; };
  const order = mine.map((_, i) => i).sort(cmp);
  const famRows = new Array(mine.length);
  for (const i of order) {
    const s = mine[i];
    const res = nonPrisEnCharge ? verdictNonPrisEnCharge(s, nonPrisEnCharge, !!rtId) : await f.evaluate(s, ctx);
    const row = { id: s.id, family: s.family, aspects: {} };
    for (const [aspect, levels] of Object.entries(res)) {
      if (!nonPrisEnCharge) levels.direct = sansSolution(s, aspect, levels.direct); // (R127) perte sans solution : comptée, gravité NORMALE
      const beh = levels.behavior || notEvaluated(REASON.NO_RUNTIME);
      row.aspects[aspect] = { direct: levels.direct, behavior: beh, roundtrip: levels.roundtrip };
      bump(f.name, aspect, 'direct', levels.direct); noteCouverture(f.name, aspect, 'direct', levels.direct); noteCouverture(f.name, aspect, 'roundtrip', levels.roundtrip);
      bump(f.name, aspect, 'behavior', beh);
      bump(f.name, aspect, 'roundtrip', levels.roundtrip);
      for (const [lv, v] of [['direct', levels.direct], ['roundtrip', levels.roundtrip]]) noteClesInconnues(f.name, aspect, lv, v);
    }
    famRows[i] = JSON.stringify(row);
  }
  for (const r of famRows) rows.push(r);
  process.stderr.write(`[evaluate] ${f.name}: ${mine.length} subjects, ${((Date.now() - t0) / 1000).toFixed(0)} s elapsed\n`);
}
// Décision du 09/12/2026 (A23) : clés de la sortie absentes des chaînes du jeu — recensées À PART, jamais écart ni équivalence.
function noteClesInconnues(fam, aspect, lv, v) {
  const l = v?.evidence?.cles_inconnues_du_jeu; if (!Array.isArray(l) || !l.length) return;
  const k = `${fam}.${aspect}.${lv}`; const e = (clesInconnues[k] ||= { sujets: 0, seule_difference_non_evalue: 0, cles: {} });
  e.sujets++; if (!v.evaluated) e.seule_difference_non_evalue++;
  for (const c of l) e.cles[c] = (e.cles[c] || 0) + 1;
}
const resultsFile = path.join(tmpOut, 'results.jsonl.gz');
fs.writeFileSync(resultsFile, zlib.gzipSync(joinLines(rows), { level: 9 })); // bytes, not one giant string
const doc = {
  schema: 'mccb.results/1',
  world: worldId, world_class: entry.class, source_sha256: entry.asset.sha256,
  converter, direct_run: directId, roundtrip_run: rtId,
  direct_output_sha256: dRun.output?.sha256 ?? null, roundtrip_output_sha256: rRun?.output?.sha256 ?? null,
  converter_build: dRun.converter, direction: dRun.direction, options: dRun.options,
  // (F03) éditions détectées dans les archives, pas déclarées
  editions_detectees: { source: entry.edition, direct: dOut.edition ?? null, roundtrip: rOut?.edition ?? null },
  // (F09) données présentes que les lecteurs n'ont pas pu décoder : ni absentes, ni prouvées corrompues
  lectures_impossibles: Object.fromEntries([['direct', direct], ['roundtrip', roundtrip]].map(([k, v]) => { const l = v?.world?.lecturesImpossibles?.() || []; return [k, { nombre: l.length, exemples: l.slice(0, 8), ...(v?.world?.otherKeys?.length ? { cles_binaires_hors_format: v.world.otherKeys.length } : {}) }]; })),
  // The normalisation report minus its local source path (a machine-specific folder).
  target_opens: { direct: direct.opens, direct_normalize: dOut.normalize ? { ...dOut.normalize, source: undefined } : null, roundtrip: roundtrip ? roundtrip.opens : null, roundtrip_normalize: rOut?.normalize ? { ...rOut.normalize, source: undefined } : null },
  fixtures: { file: fx.file, content_sha256: fx.content_sha256, file_sha256: fx.file_sha256, built_from_source_sha256: header.source_sha256 ?? null },
  results_file: { file: 'results.jsonl.gz', sha256: sha256File(resultsFile), subjects: rows.length },
  ...(nonPrisEnCharge ? { cellule: { verdict: 'UNSUPPORTED', motif: nonPrisEnCharge.motif, preuves: nonPrisEnCharge.preuves } } : {}), // (R122b)
  summary: Object.values(summary),
  // audit r114 : familles notées (I19), couverture interne (I18), unités écartées par la normalisation Java (C17)
  families: onlyFam ? onlyFam.slice().sort() : 'toutes', ...(onlySujets ? { sujets_limites: [...onlySujets].sort() } : {}),
  couverture_interne: couverture,
  // contre-audit r114 (A34) : documents NBT relus par le repli dont des chaînes ne sont pas exactes (jamais preuves d'égalité)
  chaines_non_exactes: chainesNonExactes(),
  cles_inconnues_du_jeu: clesInconnues,
  normalisation: { direct_unites_ecartees: dOut.normalize?.errors?.length ?? 0, roundtrip_unites_ecartees: rOut?.normalize?.errors?.length ?? 0, portee: 'Java : migration de fichiers + DataFixer de Mojang (pas un chargement en jeu) ; Bedrock : lecture de la base' },
  evaluated_with: { tools_version: header.tools_version, node: process.version },
  // v1.3 closure: which scorer and which rules produced these rows (lib/fingerprint.mjs).
  grading,
  // (R115-10) `mondes_normalises` : environnement Java qui a réellement produit chaque monde Java lu (écrit dans son relevé)
  java_oracle: { ...javaOracle.identity, mondes_normalises: Object.fromEntries([['direct', dOut], ['roundtrip', rOut]].filter(([, o]) => o?.environnement).map(([k, o]) => [k, o.environnement])), authenticated: !javaOracle.problems.length, problems: javaOracle.problems },
  scorer: SCORER,
  environnement_verdict: SCORER.env || {},
  ruleset: RULESET,
};
fs.writeFileSync(path.join(tmpOut, 'summary.json'), JSON.stringify(doc, null, 1) + '\n');
const oldOut = `${out}.old-${process.pid}`;
if (fs.existsSync(out)) fs.renameSync(out, oldOut);
fs.renameSync(tmpOut, out);
fs.rmSync(oldOut, { recursive: true, force: true });
for (const t of [direct, roundtrip]) if (t?.world?.cleanup) t.world.cleanup();
console.log(`${worldId} ${directId}${rtId ? ' + ' + rtId : ''}: ${rows.length} subjects in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const s of Object.values(summary)) {
  const c = Object.entries(s.counts).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(' ');
  console.log(`  ${s.family}.${s.aspect}.${s.level}: ${c}${s.not_evaluated ? ` NOT_EVALUATED:${s.not_evaluated}` : ''}`);
}
