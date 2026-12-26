#!/usr/bin/env node
// Missions R115/R116 — PORTE DE FIN : réunit les preuves présentes sur le disque et dit si la correction est prête au CONTRE-AUDIT. Ne lance ni conversion,
// ni banc, ni notation ; n'est pas une qualification officielle. Une preuve ne compte que si elle a été produite par l'état ACTUEL du code ET de ses
// entrées (fermeture : code, références, règles, routage des registres, registres, environnement) ; une preuve absente, périmée ou bloquée est nommée.
// R116 (lot F, R116-01) : un MANIFESTE D'OBLIGATIONS versionné (tools/selftest/obligations-r116.json) dit quels tests doivent RÉUSSIR, quels sauts sont
// admis (motif exact), quelles fautes doivent être vues avec un échec d'ASSERTION ; la suite doit être complète et ses compteurs concorder avec sa liste.
//   node tools/selftest/porte-r115.mjs --suite                 exécute la suite complète et l'enregistre avec la fermeture actuelle
//   node tools/selftest/porte-r115.mjs --obligations           (re)génère le manifeste d'obligations depuis la DERNIÈRE suite enregistrée (décision explicite)
//   node tools/selftest/porte-r115.mjs [--json <fichier>]      état : code 0 prête, 1 partielle ou bloquée (liste), 2 preuve contraire
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scorerIdentity, rulesetIdentity } from '../lib/fingerprint.mjs';
import { verifierNotation } from '../lib/verif-notation.mjs';
import { readFixtures } from '../lib/fixtures-io.mjs';
import { incoherences } from '../lib/couverture.mjs';
import { javaGameIdentity } from '../lib/java-oracle.mjs';
import { FAUTES, idFaute, jugerFaute, empreinteDefinition, NOM_CONTRAT } from './fautes-r115.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), RACINE = path.resolve(REPO, '..'); const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
const PREUVES = path.resolve(arg('preuves') || path.join(RACINE, '05-rapports', 'R128')), SUIVI = path.resolve(arg('suivi') || path.join(RACINE, '05-rapports', 'SUIVI-R125-2026-12-21.json')), CELLULES = path.resolve(arg('cellules') || path.join(RACINE, '_work-banc-mutations', 'controle-r125-final')); // (R125) état courant ; (R123) état courant ; (R122) R122, SUIVI-R122, controle-r122-final
export const OBLIGATIONS = path.join(REPO, 'tools', 'selftest', 'obligations-r128.json'), OBLIGATIONS_R116 = path.join(REPO, 'tools', 'selftest', 'obligations-r127.json'); // (R125) précédente = R124 ; (R124) précédente = R123 ; (R123) précédente = R122 ; (R122) précédente = R121 ; (R121) précédente = R120 ; (R120) précédente = R119 (monotone) ; (R119) précédente = R118 ; (R118) précédente = R117 (monotone)
export const MONDES = { J01: 'J01@2.0', J02: 'J02@2.0', J03: 'J03@2.0', J04: 'J04@2.0', J05: 'J05@1.0', B01: 'B01@1.0', B02: 'B02@1.0', B03: 'B03@1.0' };
const CONVERTISSEURS = arg('convertisseurs')?.split(',') ?? ['worldswitch-c39' /* (R122, 20/12) reconversion avec la dernière version (3ef9333 + corrections) */,'chunker-1.21.0', 'umt-1.5.10', 'je2be-8dfc4de']; // (R125, 21/12) --convertisseurs : reconversion WorldSwitch e412590 (c40) + Chunker 1.22.1 jugée sur les mêmes 32 cellules
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
/**
 * R116 (U17) — empreinte de la FERMETURE dont dépend un résultat de test : code et données de test (tools), références natives (docs/reference), règles
 * de construction (docs/fixture-rules.md), routage et registres courants (manifests, fixtures *-r114), variables d'environnement qui changent un verdict
 * (MCCB_NBT_PRISMARINE) et octets des rapports Java réellement consommés. Avant : tools et docs/reference seuls, et un booléen de présence des rapports.
 * `documentaire` : empreinte des textes publiés (méthode, limites, journal), à part — un changement de rédaction n'invalide pas une preuve de test.
 */
export function empreinteCode() {
  const l = [], vu = (p) => l.push(`${sha(fs.readFileSync(p))}  ${path.relative(REPO, p).replace(/\\/g, '/')}`);
  const w = (d, re) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules') w(p, re); } else if (re.test(e.name)) vu(p); } };
  w(path.join(REPO, 'tools'), /\.(mjs|java|json|gz|txt)$/); w(path.join(REPO, 'docs', 'reference'), /./); w(path.join(REPO, 'manifests'), /\.json$/); w(path.join(REPO, 'fixtures'), /-r(114|126|128)\.jsonl\.gz$/);
  vu(path.join(REPO, 'docs', 'fixture-rules.md'));
  const rap = process.env.MCCB_JAVA_REPORTS; for (const f of ['blocks.json', 'registries.json', 'commands.json']) l.push(`${rap && fs.existsSync(path.join(rap, f)) ? sha(fs.readFileSync(path.join(rap, f))) : 'absent'}  rapport-java/${f}`);
  l.push(`env MCCB_NBT_PRISMARINE=${process.env.MCCB_NBT_PRISMARINE ?? ''}`);
  return sha(l.join('\n'));
}
export function empreinteDocumentaire() { const l = []; for (const f of ['METHODOLOGY.md', 'KNOWN_LIMITATIONS.md', 'REPRODUCING.md', 'README.md', 'docs/rules-changelog.md']) { const p = path.join(REPO, f); l.push(`${fs.existsSync(p) ? sha(fs.readFileSync(p)) : 'absent'}  ${f}`); } return sha(l.join('\n')); }
export { lireTap } from './tap.mjs';
import { lireTap } from './tap.mjs';
const obligationsHash = () => (fs.existsSync(OBLIGATIONS) ? sha(fs.readFileSync(OBLIGATIONS)) : null);
function suite() {
  fs.mkdirSync(PREUVES, { recursive: true }); const code = empreinteCode(), lieuxF = path.join(PREUVES, 'suite-lieux.jsonl'); fs.rmSync(lieuxF, { force: true }); // (R119, R116-01) fichier de chaque test, relevé par la suite elle-même
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', '--test-reporter=./tools/selftest/lieux-reporter.mjs', `--test-reporter-destination=${lieuxF}`, 'tools/selftest/**/*.test.mjs'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28 });
  fs.writeFileSync(path.join(PREUVES, 'suite.tap'), r.stdout); const tests = lireTap(r.stdout), n = (e) => tests.filter((t) => t.etat === e).length;
  const o = { date: new Date().toISOString(), node: process.version, plateforme: `${process.platform} ${process.arch}`, code, code_inchange: code === empreinteCode(), verificateur: scorerIdentity().fingerprint, regles: rulesetIdentity().fingerprint, obligations: obligationsHash(), sortie: r.status, tap_sha256: sha(r.stdout), lieux_sha256: fs.existsSync(lieuxF) ? sha(fs.readFileSync(lieuxF)) : null, tests: tests.length, reussis: n('réussi'), echecs: n('échec'), sautes: n('sauté'), liste: tests };
  fs.writeFileSync(path.join(PREUVES, 'suite.json'), JSON.stringify(o, null, 1) + '\n'); console.log(`${o.tests} tests : ${o.reussis} réussis, ${o.echecs} échec(s), ${o.sautes} sauté(s)`); return r.status === 0 && o.tests ? 0 : 2;
}
/** Manifeste d'obligations tiré de la dernière suite (tous ses tests, sauts avec leur motif exact) et du plan de fautes. Décision explicite, jamais implicite. */
async function genererObligations() {
  const s = json(path.join(PREUVES, 'suite.json')); if (!s || s.echecs || s.sortie !== 0) throw new Error('suite absente ou en échec : aucune obligation tirée d’une suite rouge');
  const { FAUTES, idFaute } = await import('./fautes-r115.mjs');
  // R117 (R116-01) : MONOTONE — un test obligatoire de la version précédente ne disparaît pas des obligations sans être nommé (le retirer = décision écrite à part)
  const avant = json(OBLIGATIONS) ?? json(OBLIGATIONS_R116), perdus = Object.keys(avant?.tests || {}).filter((t) => !s.liste.some((x) => x.nom === t));
  if (perdus.length && !process.argv.includes('--retirer-obligations')) throw new Error(`obligations de la version précédente absentes de la suite (${perdus.length}) : ${perdus.slice(0, 3).join(' ; ')} — décision explicite requise (--retirer-obligations)`);
  const o = { schema: 'mccb.obligations/1', version: 'R122', precedente: avant ? sha(JSON.stringify(avant)) : null, ...(perdus.length ? { retirees: perdus } : {}), note: 'Tests qui doivent réussir ; sauts admis (motif exact : entrée absente de cet environnement) ; fautes qui doivent être vues par un échec d’assertion.', tests: Object.fromEntries(s.liste.map((t) => [t.nom, t.etat === 'sauté' ? { saut: t.motif } : 'réussi'])), fautes: FAUTES.map((f, i) => idFaute(f, i)) };
  fs.writeFileSync(OBLIGATIONS, JSON.stringify(o, null, 1) + '\n'); console.log(`${Object.keys(o.tests).length} tests, ${o.fautes.length} fautes obligatoires`);
}
/** Contrôle pur : `p` = preuves lues ; rend { etat, code, manques, contraires, details }. Testé avec des preuves synthétiques (r115-porte.test.mjs). */
export function juger(p) {
  const manques = [], contraires = [], details = {}, ob = p.obligations; let lieux = null;
  if (!ob) manques.push('manifeste d’obligations absent');
  // 1. suite complète, sur la fermeture actuelle, concordante avec sa liste et avec les obligations
  const s = p.suite;
  if (!s) manques.push('suite complète : aucun résultat enregistré');
  else {
    for (const [k, v] of [['code', p.code], ['verificateur', p.verificateur], ['regles', p.regles], ['obligations', p.obligationsHash]]) if (s[k] !== v) manques.push(`suite complète : résultat d’un autre état (${k})`);
    if (s.code_inchange === false) manques.push('suite complète : code modifié pendant son exécution');
    // R117 (R116-01) : la liste est RELUE dans la sortie brute du lanceur de tests (TAP), authentifiée — jamais crue sur parole
    if (p.tap == null) manques.push('suite complète : sortie brute (TAP) absente');
    else if (s.tap_sha256 !== sha(p.tap)) contraires.push('suite complète : sortie brute différente de celle enregistrée');
    else if (JSON.stringify(lireTap(p.tap)) !== JSON.stringify(s.liste)) contraires.push('suite complète : liste des tests contraire à la sortie brute');
    const l = s.liste || [], n = (e) => l.filter((t) => t.etat === e).length, noms = l.map((t) => t.nom);
    if (s.tests !== l.length || s.reussis !== n('réussi') || s.echecs !== n('échec') || s.sautes !== n('sauté')) contraires.push('suite complète : compteurs contraires à la liste des tests');
    if ((s.sortie === 0) !== (n('échec') === 0)) contraires.push(`suite complète : code de sortie ${s.sortie} contraire aux résultats`);
    if (new Set(noms).size !== noms.length) contraires.push('suite complète : test en double');
    if (n('échec')) contraires.push(`suite complète : ${n('échec')} échec(s)`);
    // R119 (R116-01) : FICHIER de chaque test, relevé par la suite (lieux-reporter.mjs), authentifié et concordant avec la sortie brute — référence
    // indépendante de la complétude du témoin des fautes (§ 2)
    if (p.lieux == null) manques.push('suite complète : fichier de chaque test non relevé (suite-lieux.jsonl)');
    else if (s.lieux_sha256 !== sha(p.lieux)) contraires.push('suite complète : fichiers des tests différents de ceux enregistrés');
    else { let L = null; try { L = p.lieux.split(/\r?\n/).filter(Boolean).map((x) => JSON.parse(x)); } catch { L = null; }
      const cle = (x) => `${x.nom}\u0000${x.etat}`;
      if (!L || L.some((x) => typeof x?.nom !== 'string' || typeof x?.fichier !== 'string') || JSON.stringify(L.map(cle).sort()) !== JSON.stringify(l.map(cle).sort())) contraires.push('suite complète : fichiers des tests contraires à la sortie brute');
      else lieux = L; }
    // (R117) tout contrat d'une cause présent dans la suite est une obligation ; aucune faute du plan courant n'en est absente
    if (ob) for (const t of l) if (p.causes.some((c) => t.nom.startsWith(c)) && !(t.nom in (ob.tests || {}))) manques.push(`contrat hors du manifeste d’obligations : ${t.nom}`);
    if (ob && p.idsFautes) for (const id of p.idsFautes) if (!(ob.fautes || []).includes(id)) manques.push(`faute du plan absente des obligations : ${id}`);
    if (ob) for (const [nom, att] of Object.entries(ob.tests || {})) {
      const t = l.find((x) => x.nom === nom);
      if (!t) { manques.push(`obligation non exécutée : ${nom}`); continue; }
      if (att === 'réussi' && t.etat !== 'réussi') contraires.push(`obligation ${t.etat} : ${nom}${t.motif ? ` (${t.motif})` : ''}`);
      else if (att?.saut !== undefined && t.etat === 'sauté' && t.motif !== att.saut) contraires.push(`saut d’un autre motif : ${nom}`);
      else if (att !== 'réussi' && att?.saut === undefined) contraires.push(`obligation mal formée : ${nom}`); // (R117)
    }
  }
  details.suite = s && { tests: s.tests, reussis: s.reussis, echecs: s.echecs, sautes: s.sautes };
  // 2. fautes : chacune du plan, vue par un échec d'ASSERTION d'un test de sa cause, sur ce code
  const f = p.fautes;
  if (!f) manques.push('fautes réintroduites : aucun résultat');
  else {
    if (f.verificateur !== p.verificateur || f.plan !== p.planFautes || JSON.stringify(f.contrats) !== JSON.stringify(p.contrats)) manques.push('fautes réintroduites : résultat d’un autre état (vérificateur, plan ou contrats)');
    if (!f.temoin?.complet) contraires.push('fautes réintroduites : témoin non muté incomplet ou rouge');
    // R118 (R116-01) : COHÉRENCE des attestations — témoin réellement exécuté (au moins un test, liste par fichier de contrats concordante), fautes uniques,
    // issues entières (compteur = issues, rouges = échecs), chaque issue rattachée à un test RÉEL de la suite et du témoin de son fichier, sauts justifiés.
    // Avant : témoin « complet » sans test, faute en double aux résultats contraires, issues retirées sous un compteur inchangé, nom inventé au bon préfixe.
    // (un test présent dans les obligations mais absent de la suite est déjà un MANQUE — suite incomplète ; inconnu des deux = test inexistant)
    const t = f.temoin || {}, parF = t.par_fichier && typeof t.par_fichier === 'object' ? t.par_fichier : null, noms = new Set([...(s?.liste || []).map((x) => x.nom), ...Object.keys(ob?.tests || {})]);
    if (!(Number.isInteger(t.tests) && t.tests > 0)) contraires.push(`fautes réintroduites : témoin sans test exécuté (${t.tests})`);
    if (!parF) manques.push('fautes réintroduites : liste des tests du témoin par fichier absente');
    else {
      const tous = Object.values(parF).flat(); if (tous.length !== t.tests || Object.values(parF).some((l) => !Array.isArray(l) || new Set(l).size !== l.length)) contraires.push('fautes réintroduites : liste du témoin contraire à son compteur, ou test en double');
      for (const n of tous) if (!noms.has(n)) contraires.push(`fautes réintroduites : test du témoin inexistant (${n})`);
      for (const x of t.sautes || []) if (!tous.includes(typeof x === 'string' ? x : x?.nom) || (typeof x === 'object' && !x?.motif)) contraires.push(`fautes réintroduites : saut du témoin non justifié (${typeof x === 'string' ? x : x?.nom})`);
      // R119 (R116-01) : COMPLÉTUDE contre une référence INDÉPENDANTE — pour chaque fichier de contrats du plan, le témoin = exactement ses tests de contrat
      // dans la suite (avant : seulement l'accord entre le témoin et les issues, deux listes du même lanceur ; un test retiré des deux passait)
      if (lieux) {
        const plan = Object.keys(p.contrats || {});
        for (const F of plan) { const att = lieux.filter((x) => x.fichier === F && NOM_CONTRAT.test(x.nom)).map((x) => x.nom).sort(), vu = Array.isArray(parF[F]) ? [...parF[F]].sort() : null;
          if (!vu) contraires.push(`fautes réintroduites : fichier de contrats ${F} absent du témoin`);
          else { const absents = att.filter((x) => !vu.includes(x)); if (absents.length) contraires.push(`fautes réintroduites : témoin de ${F} sans ${absents.length} de ses tests dans la suite (${absents[0]})`); } } // (un test du témoin absent de la suite : suite incomplète ou test inexistant, déjà dits)
        for (const F of Object.keys(parF)) if (!plan.includes(F)) contraires.push(`fautes réintroduites : fichier ${F} du témoin hors du plan`);
      }
    }
    { const ids = (f.fautes || []).map((x) => x?.id); const dbl = ids.filter((x, i) => ids.indexOf(x) !== i); if (dbl.length) contraires.push(`fautes réintroduites : faute en double (${[...new Set(dbl)].join(', ')})`); }
    for (const x of f.fautes || []) {
      if (!Array.isArray(x?.tests)) continue; const l = x.tests;
      if (x.executes !== l.length) contraires.push(`faute ${x.id} : ${x.executes} test(s) déclarés exécutés, ${l.length} issue(s)`);
      if (!String(x.id).startsWith(`${x.cause}#`)) contraires.push(`faute ${x.id} : cause ${x.cause} contraire à son identifiant`);
      if (l.some((y) => !['réussi', 'échec', 'sauté'].includes(y?.etat)) || new Set(l.map((y) => y?.nom)).size !== l.length) contraires.push(`faute ${x.id} : issue mal formée ou en double`);
      if (JSON.stringify([...(x.contrats_rouges || [])].sort()) !== JSON.stringify(l.filter((y) => y.etat === 'échec').map((y) => y.nom).sort())) contraires.push(`faute ${x.id} : contrats rouges contraires aux issues`);
      const ref = parF?.[x.contrat];
      if (parF && !ref) contraires.push(`faute ${x.id} : fichier de contrats ${x.contrat} absent du témoin`);
      else if (ref && JSON.stringify(l.map((y) => y.nom).sort()) !== JSON.stringify([...ref].sort())) contraires.push(`faute ${x.id} : issues ≠ tests du témoin de ${x.contrat} (issue supprimée, ajoutée ou inventée)`);
      for (const y of l) if (!noms.has(y.nom)) contraires.push(`faute ${x.id} : test inexistant dans la suite (${y.nom})`);
    }
    // R117 (R116-01) : vue / discriminante REJUGÉES sur les issues brutes de chaque test rejoué, définition confrontée au plan courant ; résumé contraire = preuve contraire
    for (const id of ob?.fautes || []) {
      const x = (f.fautes || []).find((y) => y.id === id); if (!x) { manques.push(`faute non rejouée : ${id}`); continue; }
      if (!Array.isArray(x.tests)) { if (x.vue || x.discriminant) contraires.push(`faute ${id} : déclarée vue sans issues brutes`); else manques.push(`faute ${id} : issues brutes des tests absentes`); continue; }
      const j = jugerFaute(x.cause, x.tests);
      if (p.definitionsFautes && x.definition !== p.definitionsFautes[id]) contraires.push(`faute ${id} : définition ≠ plan courant`);
      else if (j.vue !== x.vue || j.discriminant !== x.discriminant) contraires.push(`faute ${id} : résumé contraire aux issues brutes`);
      else if (!j.vue || !j.discriminant) contraires.push(`faute ${id} : ${!j.vue ? 'non vue' : 'vue sans échec d’assertion de sa cause'}`);
    }
  }
  // 3. causes : disposition étayée ; RÉSOLU exige TOUS les tests obligatoires de la cause réussis et au moins une faute discriminante
  const par = new Map(); for (const c of p.suivi?.causes || []) { if (par.has(c.id)) contraires.push(`suivi : ${c.id} en double`); par.set(c.id, c); } details.causes = {};
  for (const id of p.causes) {
    const c = par.get(id); if (!c) { manques.push(`${id} : absente du suivi`); continue; } details.causes[id] = c.statut;
    if (!['RÉSOLU', 'PARTIEL', 'BLOQUÉ', 'RÉFUTÉ'].includes(c.statut)) { contraires.push(`${id} : statut inconnu (${c.statut})`); continue; }
    if (c.statut !== 'RÉSOLU') { manques.push(`${id} (${p.p0.has(id) ? 'P0' : 'P1'}) : ${c.statut}${c.motif ? ` — ${c.motif}` : ' — motif absent'}`); continue; }
    const obl = Object.entries(ob?.tests || {}).filter(([nom, a]) => nom.includes(id) && a === 'réussi').map(([nom]) => nom);
    if (!obl.length) manques.push(`${id} : déclarée résolue sans contrat obligatoire`);
    const sautes = Object.entries(ob?.tests || {}).filter(([nom, a]) => nom.startsWith(id) && a !== 'réussi').map(([nom]) => nom); if (sautes.length) manques.push(`${id} : déclarée résolue avec ${sautes.length} contrat(s) admis en saut (${sautes[0]})`); // (R117)
    const vues = (f?.fautes || []).filter((x) => x.cause === id && Array.isArray(x.tests) && jugerFaute(x.cause, x.tests).discriminant); if (!vues.length) manques.push(`${id} : déclarée résolue sans faute vue par assertion`);
    if (c.gravite === 'P0' !== p.p0.has(id)) contraires.push(`${id} : gravité du suivi ≠ rapport`);
  }
  for (const id of par.keys()) if (!p.causes.includes(id)) contraires.push(`suivi : cause inconnue ${id}`);
  // 4. registres : les huit, routés, construits avec le jeu Java actuel ; identité de chaque monde avec lui-même COMPLÈTE
  for (const w of p.mondes) {
    const r = p.registres[w]; if (!r) { contraires.push(`registre ${w} : absent de l’état lu`); continue; } if (r.erreur) { contraires.push(`registre ${w} : ${r.erreur}`); continue; }
    const i = p.identites[w]; if (!i) { manques.push(`identité ${w} : non mesurée`); continue; }
    if (i.verificateur !== p.verificateur || i.registre !== r.contenu) { manques.push(`identité ${w} : mesurée sur un autre état`); continue; }
    if (typeof i.ecarts !== 'number') { contraires.push(`identité ${w} : compteur d’écarts absent`); continue; }
    // R118 (R116-01) : statuts CONNUS et compteurs entiers ≥ 0 — avant, NE -1 compensait un PASS en trop et PARTIAL -1 un FAIL (total et écarts concordants)
    { const ent = (x) => Number.isInteger(x) && x >= 0, CONNUS = new Set(['PASS', 'ADAPTED', 'PARTIAL', 'FAIL', 'UNSUPPORTED', 'NOT_APPLICABLE', 'NE']);
      const mal = [...Object.entries(i.statuts || {}).filter(([k, x]) => !CONNUS.has(k) || !ent(x)).map(([k, x]) => `${k}=${x}`), ...Object.entries(i.non_evalues || {}).filter(([, x]) => !ent(x)).map(([k, x]) => `NE ${k}=${x}`), ...['attendues', 'ecarts'].filter((k) => !ent(i[k])).map((k) => `${k}=${i[k]}`)];
      if (mal.length) { contraires.push(`identité ${w} : compteurs invalides (${mal.slice(0, 3).join(', ')})`); continue; } }
    const total = Object.values(i.statuts || {}).reduce((a, b) => a + b, 0);
    // R117 (R116-01) : nombre attendu RECALCULÉ depuis le registre (jamais lu dans la preuve), partition cohérente, couverture rapportée, écarts recomptés
    if (p.attenduesRegistre?.[w] !== undefined && i.attendues !== p.attenduesRegistre[w]) contraires.push(`identité ${w} : ${i.attendues} assertions déclarées attendues, ${p.attenduesRegistre[w]} selon le registre`);
    if (total !== i.attendues) contraires.push(`identité ${w} : ${total} assertions notées pour ${i.attendues} attendues`);
    if (!i.non_evalues || typeof i.non_evalues !== 'object') contraires.push(`identité ${w} : couverture (non-évaluations par motif) non rapportée`);
    else if (Object.values(i.non_evalues).reduce((a, b) => a + b, 0) !== (i.statuts?.NE || 0)) contraires.push(`identité ${w} : non-évaluations par motif ≠ statut NE`);
    { const e = Object.entries(i.statuts || {}).filter(([k]) => !['PASS', 'NE', 'NOT_APPLICABLE'].includes(k)).reduce((a, [, b]) => a + b, 0); if (e !== i.ecarts) contraires.push(`identité ${w} : ${i.ecarts} écart(s) déclaré(s), ${e} selon les statuts`); }
    if (!(i.statuts?.PASS > 0)) contraires.push(`identité ${w} : aucune assertion jugée (tout NE) — l’identité du périmètre n’est pas attestée`);
    else if (i.ecarts) contraires.push(`identité ${w} : ${i.ecarts} écart(s) du monde avec lui-même`);
  }
  // 5. cellules de développement : toutes sur l'état actuel, du bon convertisseur et du bon monde
  details.cellules = { attendues: p.attendues.length, valides: 0 };
  for (const k of p.attendues) { const c = p.cellules[k]; if (!c) { manques.push(`cellule ${k} : absente`); continue; } if (c.illisible) { contraires.push(`cellule ${k} : ${c.illisible}`); continue; }
    if (c.verificateur !== p.verificateur || c.regles !== p.regles) { manques.push(`cellule ${k} : notée par un autre état du code`); continue; }
    if (c.convertisseur !== undefined && c.convertisseur !== k.split('/')[0]) { contraires.push(`cellule ${k} : notation du convertisseur ${c.convertisseur}`); continue; }
    if (c.problemes.length) { contraires.push(`cellule ${k} : ${c.problemes.slice(0, 2).join(' | ')}`); continue; } if (c.mode !== 'dev') contraires.push(`cellule ${k} : mode ${c.mode}`); details.cellules.valides++; }
  // 6. blocages déclarés (ressource manquante) : toujours visibles, jamais une réussite
  for (const b of p.suivi?.blocages || []) manques.push(`BLOCAGE : ${b}`);
  if (p.java?.length) contraires.push(`jeu Java : ${p.java[0]}`);
  return { etat: contraires.length ? 'PREUVE CONTRAIRE' : manques.length ? 'PARTIEL' : 'PRÊTE AU CONTRE-AUDIT', code: contraires.length ? 2 : manques.length ? 1 : 0, manques, contraires, details };
}
export const CAUSES = ['R115-01', 'R115-03', 'R115-06', 'R115-07', 'R115-08', 'R115-10', 'R115-14', 'R115-16', 'R115-17', 'R115-18', 'R116-01', 'K01', 'Q01', 'C20', 'R118-T01', 'R120-A1', 'R120-A2', 'R120-A3', 'R120-A4', 'R120-P0-1', 'R120-P1-1', 'R120-P1-2', 'R120-P2-1', 'R121-A1', 'R121-A2', 'R121-A3', 'R122-C2', 'R122-C4', 'R122-C5', 'R122-C6', 'R122b-C1', 'R122b-P1A', 'R122b-P1B', 'R122b-P2A', 'R122b-P2C', 'R122b-P2D', 'R122b-P2E', 'R122b-P2F', 'R122b-P2G', 'R122b-P2H', 'R122b-P2I', 'R122b-C3', 'R122b-NPC', 'R122c-P0-1', 'R122c-P1-1', 'R122c-AOF', 'R122c-P2T', 'R122c-P2W', 'R122c-P2X', 'R122c-B3', 'R122c-B4', 'R122c-B9', 'R122c-B10', 'R122c-A1', 'R122d-A0', 'R122d-ETAT', 'R122d-A1', 'R122d-A2', 'R122d-A3', 'R122d-A4', 'R122d-A5', 'R122d-A6', 'R122e-B1', 'R122e-B2', 'R122e-B3', 'R122e-B4', 'R122e-B5', 'R122e-B6', 'R122e-B7', 'R122e-B8', 'R122e-B9', 'R122e-B10', 'R122e-B12', 'R122e-F', 'R122e-INV', 'R123-FP1', 'R123-FP2', 'R123-FP3', 'R123-FP4', 'R123-FP5', 'R123-FP6', 'R123-FP7', 'R123-FP8', 'R123-FP9', 'R123-FP10', 'R123-FP11', 'R123-T1', 'R123-T2', 'R124-FP12', 'R124-FP13', 'R124-FP14', 'R124-FP15', 'R124-FP16', 'R124-FP17', 'R124-FP18', 'R124-FP19', 'R124-FP20', 'R125-FN2', 'R125-FP22', 'R125-FP23', 'R125-FP24', 'R125-T4', 'R125-FP25', 'R125-T3', 'R125-E1', 'R125-E2', 'R125-E3', 'R125-D2', 'R125-P1', 'R125-P3', 'R125-P6', 'R125-G1', 'R126-M1', 'R126-M2', 'R126-M3', 'R126-M5', 'R126-M6', 'R126-T1', 'R126-T2', 'R126-T3', 'R126-T6', 'R126-T7', 'R127-1', 'R127-2', 'R127-3', 'R127-4', 'R127-5', 'R127-6', 'R127-7', 'R127-8', 'R127-9', 'R127-10', 'R127-11', 'R127-12', 'R127-13', 'R127-14', 'R127-15', 'R127-16', 'R127-17', 'R127-18', 'R127-19', 'R127-20', 'R127-21', 'R127-22', 'R127-23', 'R127-25', 'R127-26', 'R127-27', 'R128-1', 'R128-2', 'R128-3', 'R128-4', 'R128-5', 'R128-6', 'R128-7', 'R128-8', 'R128-9', 'R128-10', 'R128-11', 'R128-12', 'R128-13', 'R128-14', 'R128-15', 'R128-16', 'R128-17', 'R128-18', 'R128-19', 'R128-20', 'R128-21', 'R128-22', 'R128-23', 'R128-24', 'R128-25', 'R128-26', 'R128-27', 'R128-28', 'R128-29', 'R128-30', 'R128-31', 'R128-32', 'R128-33', 'R128-34', 'R128-35', 'R128-36', 'R128-38', 'R128-39', 'R128-40', 'R128-41', 'R128-42', 'R128-43', 'R128-44', 'R128-45', 'R128-46', 'R128-47', 'R128-48', 'R128-49', 'R128-50', 'R128-51', 'R128-52', 'R128-53', 'R128-54', 'R128-55', 'R128-56', 'R128-57', 'R128-58', 'R128-59', 'R128-60', 'R128-61', 'R128-62', 'R128-63', 'R128-64', 'R128-65', 'R128-66', 'R128-67', 'R128-68', 'R128-69', 'R128-70', 'R128-71', 'R128-72', 'R128-73', 'R128-74', 'R128-75', 'R128-76', 'R128-77', 'R128-78', 'R128-79', 'R128-80', 'R128-81', 'R128-82', 'R128-83', 'R128-84', 'R128-85', 'R128-86']; // (R123) faux positifs du banc, audit de la notation du 20/12 ; // (R122c) contre-audit n° 6 du 19/12 ; (R122b) contre-audit n° 5 : R122-C3 annulée (comptage multiple, décision de l’utilisateur), remplacée par R122b-C3 ; // (R122) contre-audit du 18/12 ; (R120) défauts A2–A4 de l'audit indépendant du 16/12 ; (R117) extensions K01/C21 et Q01 suivies comme les causes ; (R118) C20/A17 et R118-T01
export const P0 = new Set(['R115-03', 'R115-06', 'R115-10', 'R115-17', 'R115-18', 'R120-A1', 'R120-P0-1', 'R121-A2', 'R121-A3', 'R122b-C1', 'R122c-P0-1']);
export const FICHIERS_CONTRATS = ['r115-lot1.test.mjs', 'r115-lots2-4.test.mjs', 'r115-lot5-6.test.mjs', 'r116-contrats.test.mjs', 'r117-contrats.test.mjs', 'r117b-sondes-auditeur.test.mjs', 'r118-contrats.test.mjs', 'r119-contrats.test.mjs', 'r120-contrats.test.mjs', 'r122-contrats.test.mjs', 'r122b-contrats.test.mjs', 'r122c-contrats.test.mjs', 'r122d-contrats.test.mjs', 'r122e-contrats.test.mjs', 'r123-contrats.test.mjs', 'r124-contrats.test.mjs', 'r125-contrats.test.mjs', 'r126-contrats.test.mjs', 'r127-contrats.test.mjs', 'r128-contrats.test.mjs', 'r115-porte.test.mjs'];
async function lire() {
  const v = scorerIdentity().fingerprint, contrats = Object.fromEntries(FICHIERS_CONTRATS.map((f) => [f, sha(fs.readFileSync(path.join(REPO, 'tools', 'selftest', 'closure', f)))]));
  const routes = json(path.join(REPO, 'manifests', 'registres-courants.json'))?.registres || {}, jeu = javaGameIdentity(), registres = {}, identites = {}, cellules = {}, attendues = [], attenduesRegistre = {};
  for (const [m, w] of Object.entries(MONDES)) {
    try { const fx = readFixtures(w), j = fx.header.java_reference || {}; registres[w] = !routes[w] ? { erreur: 'non routé' } : fx.content_sha256 !== routes[w].content_sha256 ? { erreur: 'contenu ≠ routage' } : j.jar_sha256 !== jeu.jar_sha256 || j.classpath_sha256 !== jeu.classpath_sha256 ? { erreur: 'construit avec un autre jeu Java, ou sans identité enregistrée' } : { contenu: fx.content_sha256, sujets: fx.subjects.length }; attenduesRegistre[w] = fx.subjects.reduce((n, x) => n + Object.keys(x.aspects || {}).length, 0); } catch (e) { registres[w] = { erreur: String(e.message).slice(0, 160) }; }
    identites[w] = json(path.join(PREUVES, 'identites', `${m}.json`));
    for (const c of CONVERTISSEURS) { const k = `${c}/${m}`, d = path.join(CELLULES, c, m); attendues.push(k); if (!fs.existsSync(path.join(d, 'summary.json'))) continue;
      try { const n = verifierNotation(d, { racine: REPO }), pb = [...n.problemes]; if (n.empreintes.fixtures_content_sha256 !== routes[w]?.content_sha256) pb.push('registre de la cellule ≠ registre routé'); let i = 0; for (const r of n.rows) for (const lv of Object.values(r.aspects)) for (const x of Object.values(lv)) if (incoherences(x).length) i++; if (i) pb.push(`${i} preuve(s) incohérente(s)`);
        if (n.summary.world !== w || n.summary.families !== 'toutes' || !n.summary.roundtrip_run) pb.push('cellule d’un autre monde, ou incomplète'); cellules[k] = { verificateur: n.summary.scorer?.fingerprint, regles: n.summary.ruleset?.fingerprint, mode: n.summary.grading?.mode, convertisseur: n.summary.converter, problemes: pb }; } catch (e) { cellules[k] = { illisible: String(e.message).slice(0, 160) }; } }
  }
  const { planFautes } = await import('./fautes-r115.mjs');
  const tapF = path.join(PREUVES, 'suite.tap'), definitionsFautes = Object.fromEntries(FAUTES.map((d, i) => [idFaute(d, i), empreinteDefinition(d)]));
  return { code: empreinteCode(), verificateur: v, regles: rulesetIdentity().fingerprint, contrats, obligations: json(OBLIGATIONS), obligationsHash: obligationsHash(), planFautes: planFautes(), tap: fs.existsSync(tapF) ? fs.readFileSync(tapF, 'utf8') : null, lieux: fs.existsSync(path.join(PREUVES, 'suite-lieux.jsonl')) ? fs.readFileSync(path.join(PREUVES, 'suite-lieux.jsonl'), 'utf8') : null, idsFautes: Object.keys(definitionsFautes), definitionsFautes, attenduesRegistre, suite: json(path.join(PREUVES, 'suite.json')), fautes: json(path.join(PREUVES, 'fautes.json')), suivi: json(SUIVI), causes: CAUSES, p0: P0, mondes: Object.values(MONDES), registres, identites, cellules, attendues, java: jeu.library_problems };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--suite')) process.exitCode = suite();
  else if (process.argv.includes('--obligations')) await genererObligations();
  else { const p = await lire(), r = juger(p), o = { schema: 'mccb.porte-r117/1', date: new Date().toISOString(), portee: 'correction prête au contre-audit — jamais une qualification officielle', etat: r.etat, code: p.code, documentaire: empreinteDocumentaire(), verificateur: p.verificateur, regles: p.regles, obligations: p.obligationsHash, ...r.details, registres: p.registres, manques: r.manques, contraires: r.contraires };
    fs.mkdirSync(PREUVES, { recursive: true }); fs.writeFileSync(path.resolve(arg('json') || path.join(PREUVES, 'porte.json')), JSON.stringify(o, null, 1) + '\n'); console.log(`${r.etat}\nvérificateur ${p.verificateur}\nsuite ${JSON.stringify(r.details.suite)} ; cellules ${r.details.cellules.valides}/${r.details.cellules.attendues}`); if (r.contraires.length) console.log(`CONTRAIRE (${r.contraires.length}) :\n  ${r.contraires.join('\n  ')}`); if (r.manques.length) console.log(`MANQUE (${r.manques.length}) :\n  ${r.manques.join('\n  ')}`); process.exitCode = r.code; }
}
