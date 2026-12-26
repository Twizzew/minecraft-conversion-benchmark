#!/usr/bin/env node
// Rapport F01–G23 (F01) — prépare la QUALIFICATION OFFICIELLE de la révision r114, sans rien lancer (aucune conversion, aucune notation) :
//   node tools/manifests/preparer-qualification.mjs --router     → manifests/registres-courants.json : registres canoniques des huit mondes publics
//   node tools/manifests/preparer-qualification.mjs --candidat   → reports/freeze/candidat-r114/ : CANDIDAT de gel et registres des sorties figées
//   node tools/manifests/preparer-qualification.mjs --geler      → FREEZE-r114.json et OUTPUTS-r114-*.sha256, inscrits dans freeze-ref / output-registry (décision de l'utilisateur)
//   node tools/manifests/preparer-qualification.mjs --verifier   → compare l'état du disque au candidat et dit ce qui bloque encore
// Le candidat n'est PAS un gel officiel : il n'est authentifié (lib/freeze-ref.mjs OFFICIAL_FREEZES, lib/output-registry.mjs) que par une
// décision de l'utilisateur, au moment de la publication. Procédure : 05-rapports/PROCEDURE-QUALIFICATION-R114.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { REPO_ROOT, sha256File } from '../lib/archive.mjs';
import { worldEntry, NORMALIZER_SHA256 } from '../lib/open.mjs';
import { readFixtures, registreDeBase, registreRoute } from '../lib/fixtures-io.mjs';
import { scorerIdentity, rulesetIdentity } from '../lib/fingerprint.mjs';
import { checkJavaOracle } from '../lib/java-oracle.mjs';

const REV = process.env.MCCB_REVISION || 'r114', MONDES = ['J01@2.0', 'J02@2.0', 'J03@2.0', 'J04@2.0', 'J05@1.0', 'B01@1.0', 'B02@1.0', 'B03@1.0'];
const CONVERTISSEURS = ['worldswitch-c33', 'chunker-1.21.0', 'umt-1.5.10', 'je2be-8dfc4de'];
const RACINE = path.resolve(REPO_ROOT, '..'), CANDIDAT = path.join(REPO_ROOT, 'reports', 'freeze', `candidat-${REV}`), GEL = path.join(REPO_ROOT, 'reports', 'freeze', `FREEZE-${REV}.json`), ROUTAGE = path.join(REPO_ROOT, 'manifests', 'registres-courants.json');
const rel = (f) => path.relative(REPO_ROOT, f).replace(/\\/g, '/');
const ecrire = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o === 'string' ? o : JSON.stringify(o, null, 1) + '\n'); console.log('écrit', rel(f)); };
// (R128) un monde dont la révision demandée n'a pas de registre garde celui du routage actuel : ses sujets n'ont pas changé.
const revisionDe = (w) => { const f = registreDeBase(w).replace(/\.jsonl\.gz$/, `-${REV}.jsonl.gz`); if (fs.existsSync(f)) return [f, REV]; const x = registreRoute(w), m = /-(r\d+)\.jsonl\.gz$/.exec(x?.file || ''); return m ? [path.join(REPO_ROOT, x.file), m[1]] : [f, REV]; };
const registre = (w) => { const [file, rev] = revisionDe(w); const fx = readFixtures(w, { file }); const source = worldEntry(w).asset.sha256;
  if (fx.header.world !== w || fx.header.revision !== rev || fx.header.source_sha256 !== source) throw new Error(`${rel(file)} : ce n'est pas le registre ${rev} de ${w} construit depuis sa source canonique`);
  return { file: rel(file), content_sha256: fx.content_sha256, file_sha256: fx.file_sha256, subjects: fx.subjects.length, source_sha256: source, java_reference: fx.header.java_reference }; };
/** Empreinte du vérificateur sans les deux fichiers qui porteront l'empreinte du gel lui-même (sinon : définition circulaire). */
const verificateur = () => { const files = Object.fromEntries(Object.entries(scorerIdentity().files).filter(([f]) => !/lib\/(freeze-ref|output-registry)\.mjs$/.test(f))); return { empreinte_hors_gel: crypto.createHash('sha256').update(Object.entries(files).map(([f, h]) => `${h}  ${f}\n`).join('')).digest('hex'), fichiers: files }; };
const sorties = () => Object.fromEntries(CONVERTISSEURS.map((c) => [c, MONDES.flatMap((w) => ['aller', 'retour'].map((j) => {
  const id = `${w.split('@')[0]}_${j}`, d = path.join(RACINE, `03-conversions-${c}`, id); const f = path.join(d, 'run.json');
  if (!fs.existsSync(f)) return { run: id, absent: true };
  const r = JSON.parse(fs.readFileSync(f, 'utf8')); const o = r.output?.file ? path.join(d, r.output.file) : null; const reelle = o && fs.existsSync(o) ? sha256File(o) : null;
  return { run: id, fichier: r.output?.file ?? null, sha256: reelle, declaree: r.output?.sha256 ?? null, source_sha256: r.source?.sha256 ?? null, build: String(r.converter?.version ?? r.converter?.commit ?? r.converter?.name ?? '?').replace(/\s+/g, '_') };
}))]));

const etat = () => {
  const registres = Object.fromEntries(MONDES.map((w) => [w, registre(w)])), v = verificateur();
  return { schema: 'mccb.freeze-candidate/1', revision: REV, statut: 'CANDIDAT — ni publié ni authentifié ; ne permet aucune notation officielle', registres,
    verificateur: v, regles: rulesetIdentity(), normaliseur_java_sha256: NORMALIZER_SHA256,
    documents: Object.fromEntries(['METHODOLOGY.md', 'KNOWN_LIMITATIONS.md', 'docs/fixture-rules.md', 'docs/rules-changelog.md'].map((f) => [f, sha256File(path.join(REPO_ROOT, f))])),
    table_de_gravite: { version: JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'docs/reference/impact-classes.v1.json'), 'utf8')).version, sha256: sha256File(path.join(REPO_ROOT, 'docs/reference/impact-classes.v1.json')) },
    sorties: sorties() };
};
const problemes = (e) => {
  const pb = [];
  for (const [c, l] of Object.entries(e.sorties)) for (const s of l) if (s.absent || !s.sha256) pb.push(`sortie absente : ${c}/${s.run}`); else if (s.sha256 !== s.declaree) pb.push(`sortie modifiée : ${c}/${s.run}`);
  for (const [c, l] of Object.entries(e.sorties)) { const m = new Map(l.map((s) => [s.run, s])); for (const w of MONDES) { const a = m.get(`${w.split('@')[0]}_aller`), r = m.get(`${w.split('@')[0]}_retour`); if (a?.source_sha256 !== e.registres[w].source_sha256) pb.push(`${c}/${w} : l'aller n'a pas converti la source canonique`); if (r && a && r.source_sha256 !== a.sha256) pb.push(`${c}/${w} : le retour n'a pas converti la sortie de l'aller`); } }
  return pb;
};
if (process.argv.includes('--router')) {
  const registres = Object.fromEntries(MONDES.map((w) => { const { java_reference: _, ...r } = registre(w); return [w, r]; }));
  ecrire(ROUTAGE, { schema: 'mccb.registres-courants/1', revision: REV, note: 'Registres canoniques (rapport F01–G23, F01). R01@1.0 (monde privé) garde son routage historique. Écrit par tools/manifests/preparer-qualification.mjs --router ; lu par tools/lib/fixtures-io.mjs, contenu contrôlé à chaque lecture.', registres });
} else if (process.argv.includes('--candidat')) {
  const e = etat(); ecrire(path.join(CANDIDAT, `CANDIDAT-GEL-${REV}.json`), e);
  for (const [c, l] of Object.entries(e.sorties)) ecrire(path.join(CANDIDAT, `OUTPUTS-${c}.sha256`), l.filter((s) => s.sha256).map((s) => `${s.sha256}  ${s.run}  ${s.fichier}  ${s.build}`).join('\n') + '\n');
  const pb = problemes(e); console.log(pb.length ? `${pb.length} problème(s) de sortie :\n  ${pb.join('\n  ')}` : `${CONVERTISSEURS.length * MONDES.length * 2} sorties figées présentes, intactes et chaînées`);
} else if (process.argv.includes('--geler')) {
  // Gel établi sur décision de l'utilisateur : FREEZE-r114.json + registres de sorties, puis leurs empreintes inscrites dans les deux fichiers
  // qui authentifient une notation officielle. Refusé s'il reste un problème, ou si un gel r114 existe déjà (un gel ne se refait pas en silence).
  if (fs.existsSync(GEL) && !process.argv.includes('--refaire')) throw new Error(`${rel(GEL)} existe déjà (--refaire : seulement si rien n'a été noté avec lui)`);
  const e = etat(); const j = checkJavaOracle(e.registres['J01@2.0'].java_reference);
  const pb = [...problemes(e), ...j.problems.filter((x) => !/no reference for the Java game jar/.test(x))]; if (pb.length) throw new Error(`gel refusé :\n  ${pb.join('\n  ')}`);
  const { registres, sorties: s, ...reste } = e;
  ecrire(GEL, { ...reste, schema: 'mccb.freeze/1', benchmark_version: REV, statut: 'GEL r114 établi localement sur décision de l’utilisateur — non publié', fixtures: Object.entries(registres).map(([world, r]) => ({ world, file: r.file, content_sha256: r.content_sha256, file_sha256: r.file_sha256, subjects: r.subjects, built_from_source_sha256: r.source_sha256 })),
    references: { java_game: { version: '26.3', jar_sha256: j.identity.game.jar_sha256, manifest_sha256: j.identity.game.manifest_sha256, classpath_sha256: j.identity.game.classpath_sha256 }, java_reports: j.identity.reports }, sorties: s });
  const pins = [];
  for (const [c, l] of Object.entries(s)) { const o = path.join(path.dirname(GEL), `OUTPUTS-${REV}-${c}.sha256`); ecrire(o, l.map((x) => `${x.sha256}  ${x.run}  ${x.fichier}  ${x.build}`).join('\n') + '\n'); pins.push([sha256File(o), `${rel(o)} (révision ${REV}, 8 mondes publics)`]); }
  const inscrire = (fichier, ancre, lignes) => { const p = path.join(REPO_ROOT, fichier); let t = fs.readFileSync(p, 'utf8'); if (!t.includes(ancre)) throw new Error(`${fichier} : ancre absente`); t = t.replace(new RegExp(`\\n  [^\\n]*révision ${REV}[^\\n]*`, 'g'), ''); t = t.replace(ancre, `${ancre}\n${lignes.map(([h, n]) => `  '${h}': '${n}',`).join('\n')}`); fs.writeFileSync(p, t); console.log('inscrit', fichier); };
  inscrire('tools/lib/freeze-ref.mjs', 'export const OFFICIAL_FREEZES = {', [[sha256File(GEL), `FREEZE-${REV}.json (révision ${REV}, 8 mondes publics)`]]);
  inscrire('tools/lib/output-registry.mjs', 'export const OFFICIAL_OUTPUT_REGISTRIES = {', pins);
} else if (process.argv.includes('--verifier')) {
  const f = path.join(CANDIDAT, `CANDIDAT-GEL-${REV}.json`); const bloquants = [];
  if (!fs.existsSync(f)) bloquants.push('candidat de gel absent (--candidat)');
  const e = etat(); if (fs.existsSync(GEL)) { const g = JSON.parse(fs.readFileSync(GEL, 'utf8')); if (g.verificateur.empreinte_hors_gel !== e.verificateur.empreinte_hors_gel || g.fixtures.some((x) => e.registres[x.world]?.content_sha256 !== x.content_sha256) || JSON.stringify(g.sorties) !== JSON.stringify(e.sorties)) bloquants.push('état du disque différent du GEL r114'); else console.log('conforme au gel r114'); }
  if (fs.existsSync(f) && !fs.existsSync(GEL) && JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8'))) !== JSON.stringify(e)) bloquants.push('état du disque différent du candidat (refaire --candidat une fois le code stable)');
  const r = fs.existsSync(ROUTAGE) ? JSON.parse(fs.readFileSync(ROUTAGE, 'utf8')) : null; for (const w of MONDES) if (r?.registres?.[w]?.content_sha256 !== e.registres[w].content_sha256) bloquants.push(`registre de ${w} non routé ou routage périmé (--router)`);
  bloquants.push(...problemes(e));
  const j = checkJavaOracle(e.registres['J01@2.0'].java_reference); for (const p of j.problems.filter((x) => !/no reference for the Java game jar/.test(x))) bloquants.push(`oracle Java : ${p}`);
  console.log(`vérificateur ${e.verificateur.empreinte_hors_gel}\njar ${j.identity.game?.jar_sha256 ?? '?'}`);
  console.log(bloquants.length ? `BLOQUANTS (${bloquants.length}) :\n  ${bloquants.join('\n  ')}` : 'Prêt : il ne reste que les étapes soumises à l’accord de l’utilisateur (procédure § 2).');
  process.exit(bloquants.length ? 1 : 0);
} else { console.error('--router | --candidat | --verifier'); process.exit(2); }
