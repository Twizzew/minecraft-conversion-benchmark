#!/usr/bin/env node
// Banc de mutations du correcteur MCCB (05/12/2026).
// Pour chaque mutation (mutations.mjs) : copie de la sortie réelle → une erreur injectée → notation par le
// correcteur INCHANGÉ (oracles/evaluate.mjs, même registre r113) → comparaison, assertion par assertion, avec la
// notation témoin de la même sortie non modifiée. Résultat : DÉTECTÉE / NON ÉVALUÉE / INVISIBLE.
//   node tools/banc-mutations/banc.mjs [--seulement T1,A5] [--sortie <dossier>]      (depuis 02-mccb/)
// Variables : celles d'une notation (MCCB_JAVA_REPORTS, APPDATA pour le classpath) ; MCCB_WORK_DIR est fixé ici.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MUTATIONS } from './mutations.mjs';
import * as O from './outils.mjs';
import { scorerIdentity } from '../lib/fingerprint.mjs';
import { empreinteMutation, obligationDe, conformiteDe, horsObligation, motifAdmis } from './campagne.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MCCB = path.resolve(ICI, '..', '..');          // 02-mccb
const RACINE = path.resolve(MCCB, '..');               // MCCB-2026-11
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const SORTIE = path.resolve(arg('sortie', path.join(RACINE, '_work-banc-mutations')));
const SEUL = arg('seulement')?.split(','), CAMPAGNE = arg('campagne'); // (R115-18) identité écrite dans chaque résultat
const MONDES = {
  J01: ['J01@2.0', 'fixtures/J01_2.0-r126.jsonl.gz'], J02: ['J02@2.0', 'fixtures/J02_2.0-r126.jsonl.gz'], J03: ['J03@2.0', 'fixtures/J03_2.0-r126.jsonl.gz'],
  J04: ['J04@2.0', 'fixtures/J04_2.0-r126.jsonl.gz'], J05: ['J05@1.0', 'fixtures/J05_1.0-r126.jsonl.gz'],
  B01: ['B01@1.0', 'fixtures/B01_1.0-r126.jsonl.gz'], B02: ['B02@1.0', 'fixtures/B02_1.0-r128.jsonl.gz'], B03: ['B03@1.0', 'fixtures/B03_1.0-r126.jsonl.gz'],
};
// R117 (contrat A) : toute notation du banc (témoin, mutant, preuves ciblées) produit des preuves EXHAUSTIVES (lib/preuve.mjs) — jamais une notation publique
const ENV = { ...process.env, MCCB_WORK_DIR: path.resolve(arg('cache', path.join(SORTIE, 'cache'))), MCCB_PREUVE_EXHAUSTIVE: '1' };
const FICHIER_RES = path.resolve(arg('resultats', path.join(SORTIE, 'resultats.json')));
fs.mkdirSync(ENV.MCCB_WORK_DIR, { recursive: true });

// 13/12/2026 : classpath = installation officielle de Minecraft 26.3 (la bibliothèque lwjgl-freetype 3.4.3-mojang-2.15.0 du manifeste y est
// de nouveau) ; la copie de travail et son contournement sont retirés. L'oracle Java doit être authentifié sans exception.
function verifierClasspath() {
  const r = spawnSync(process.execPath, [path.join(MCCB, 'tools', 'java', 'classpath.mjs'), '26.3'], { env: ENV, encoding: 'utf8', maxBuffer: 1 << 24 });
  if (r.status !== 0) throw new Error(`ENVIRONNEMENT : classpath Minecraft incomplet (${(r.stderr || '').trim().slice(0, 200)})`);
}
verifierClasspath();

const lignes = (f) => zlib.gunzipSync(fs.readFileSync(f)).toString('utf8').split('\n').filter(Boolean);
const sujetsCache = new Map();
function sujets(fx) { if (!sujetsCache.has(fx)) sujetsCache.set(fx, lignes(path.join(MCCB, fx)).slice(1).map((l) => JSON.parse(l))); return sujetsCache.get(fx); }
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function noter(m, runsDir, out, sujetsCibles = null) {
  const [w, fx] = MONDES[m.monde];
  const args = ['--max-old-space-size=16000', path.join(MCCB, 'tools', 'oracles', 'evaluate.mjs'), '--world', w, '--direct', `${m.monde}_aller`,
    ...(m.jambe === 'retour' ? ['--roundtrip', `${m.monde}_retour`] : []), '--converter', 'banc-mutations', '--fixtures', fx, '--out', out,
    ...(sujetsCibles ? ['--families', 'terrain', '--sujets', sujetsCibles.join(','), '--preuve-complete'] : m.familles ? ['--families', [...new Set(m.familles)].join(',')] : [])];
  verifierClasspath();
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { cwd: MCCB, env: { ...ENV, MCCB_RUNS_DIR: runsDir }, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`evaluate a échoué (${r.status}) : ${(r.stderr || '').split('\n').slice(-6).join(' | ')}`);
  // Une notation où le jeu Java n'a pas pu être lu n'est pas comparable (ex. relations des entités non calculées).
  const sum = JSON.parse(fs.readFileSync(path.join(out, 'summary.json'), 'utf8'));
  const pb = (sum.java_oracle?.problems || []).filter((x) => !/no reference for the Java game jar/.test(x)); // (référence du jar : celle du gel, hors notation de développement)
  if (pb.length) throw new Error(`ENVIRONNEMENT : ${pb.join(' ; ').slice(0, 200)}`);
  return Date.now() - t0;
}
const EMPREINTE = scorerIdentity().fingerprint;
const _sha = new Map(); const shaGarde = (f) => { if (!_sha.has(f)) _sha.set(f, sha(f)); return _sha.get(f); };
// références natives du verdict : jar 26.3 et rapports Java (les tables du dépôt sont dans l'empreinte du correcteur)
const RAPPORTS = process.env.MCCB_JAVA_REPORTS || path.join(MCCB, '_staging', 'java-reports', '26.3', 'reports');
const NATIF = [path.join(process.env.APPDATA, '.minecraft', 'versions', '26.3', '26.3.jar'), ...['blocks.json', 'registries.json', 'commands.json'].map((x) => path.join(RAPPORTS, x))].map((f) => (fs.existsSync(f) ? shaGarde(f) : `absent:${path.basename(f)}`)).join(',');
const temoins = new Map();
function temoin(m) {
  // Audit r114 (C2, même défaut dans le banc) : un témoin n'est repris que s'il a été noté par CE correcteur avec CE registre
  // (avant : clé sans empreinte — un témoin d'une ancienne version servait de référence à une mutation notée par la nouvelle).
  // Rapport F/G (G23) : la clé porte aussi l'empreinte RÉELLE des archives notées (source déclarée et sorties des deux jambes), des
  // enregistrements de conversion et des références natives (jar, rapports Java) ; le témoin gardé est authentifié avant réemploi
  // (résultats et résumé inchangés depuis leur écriture). Avant : la seule existence de results.jsonl.gz suffisait.
  const jambes = m.jambe === 'retour' ? ['aller', 'retour'] : ['aller'];
  const archives = jambes.map((j) => { const d = path.join(RACINE, m.conv, `${m.monde}_${j}`); const run = JSON.parse(fs.readFileSync(path.join(d, 'run.json'), 'utf8')); const h = shaGarde(path.join(d, run.output.file)); if (h !== run.output.sha256) throw new Error(`TÉMOIN : archive ${m.conv}/${m.monde}_${j} différente de son enregistrement`); return `${j}:${h}:${sha(path.join(d, 'run.json'))}`; });
  const cle = ['preuves-exhaustives', m.conv, m.monde, m.jambe, m.familles?.join(',') ?? 'tout', MONDES[m.monde][1], EMPREINTE, shaGarde(path.join(MCCB, MONDES[m.monde][1])), ...archives, NATIF].join('|');
  if (!temoins.has(cle)) {
    const out = path.join(SORTIE, 'temoins', crypto.createHash('sha1').update(cle).digest('hex').slice(0, 12)), sceau = path.join(out, 'temoin.json');
    const integre = () => { try { const s = JSON.parse(fs.readFileSync(sceau, 'utf8')); return s.cle === cle && ['results.jsonl.gz', 'summary.json'].every((f) => s.fichiers[f] === sha(path.join(out, f))); } catch { return false; } };
    if (!integre()) { noter(m, path.join(RACINE, m.conv), out); fs.writeFileSync(sceau, JSON.stringify({ cle, fichiers: Object.fromEntries(['results.jsonl.gz', 'summary.json'].map((f) => [f, sha(path.join(out, f))])) }, null, 1)); }
    temoins.set(cle, out);
  }
  return temoins.get(cle);
}
function lireVerdicts(dir) {
  const m = new Map();
  for (const l of lignes(path.join(dir, 'results.jsonl.gz'))) { const r = JSON.parse(l); for (const [a, lv] of Object.entries(r.aspects)) for (const L of ['direct', 'roundtrip']) if (lv[L]) m.set(`${r.id}|${a}|${L}`, lv[L]); }
  return m;
}
import { etat, comparer, changementAuPoint, neutralite, auPoint } from './justesse.mjs';
// Statuts, dans la notation TÉMOIN, des assertions des sujets visés par la mutation (à 1,5 bloc près, ou
// même chunk) : dit si une mutation « invisible » touchait une assertion réussie ou déjà non évaluée.
function etatCible(m, cible, verdicts, niveaux) {
  if (!cible && !m.vise) return null;
  const chunkVise = m.parChunk && cible?.pos ? [Math.floor(cible.pos[0] / 16), Math.floor(cible.pos[2] / 16)].join() : null;
  const subj = sujets(MONDES[m.monde][1]).filter(m.vise || ((s) => {
    if (chunkVise && s.locator?.chunk && ['terrain', 'custom_dimension'].includes(s.family)) return s.locator.dim === cible.dim && s.locator.chunk.join() === chunkVise;
    const p = s.locator?.pos; if (!p) return false;
    if (cible.dim && s.locator.dim && s.locator.dim !== cible.dim) return false;
    if (cible.chunk) return Math.floor(p[0] / 16) === cible.chunk[0] && Math.floor(p[2] / 16) === cible.chunk[1];
    return cible.pos && Math.hypot(p[0] - cible.pos[0], p[1] - cible.pos[1], p[2] - cible.pos[2]) <= 1.5;
  }));
  const ids = new Set(subj.map((s) => s.id)); const fam = new Map(subj.map((s) => [s.id, s.family]));
  etatCible.ids = ids; etatCible.chunks = new Set(chunkVise ? subj.filter((s) => s.locator?.chunk).map((s) => s.id) : []);
  const n = {};
  for (const [k, v] of verdicts) { const [id, a, L] = k.split('|'); if (!ids.has(id) || !niveaux.includes(L)) continue; const e = `${fam.get(id)}.${a}.${L}:${etat(v)}`; n[e] = (n[e] || 0) + 1; }
  return { sujets: subj.length, assertions: n };
}

/**
 * R115-06 — preuves COMPLÈTES des chunks visés, témoin et mutant, par une notation ciblée (mêmes verdicts, toutes les erreurs citées) : seule base d'une
 * détection au point. Un verdict ciblé différent de celui de la notation entière rend la réponse indéterminée.
 */
function preuvesCompletes(m, runs, dossier, ids) {
  if (!ids.length) return null; const un = (r, n) => { const o = path.join(dossier, n); noter(m, r, o, ids); return lireVerdicts(o); };
  return { temoin: un(path.join(RACINE, m.conv), 'temoin-cible'), mutant: un(runs, 'mutant-cible') };
}
async function appliquer(m, dossier, temoinDir = null) {
  const [, fx] = MONDES[m.monde];
  const src = path.join(RACINE, m.conv);
  const runs = path.join(dossier, 'runs');
  fs.rmSync(dossier, { recursive: true, force: true });
  const jambes = m.jambe === 'retour' ? ['aller', 'retour'] : ['aller'];
  for (const j of jambes) {
    const d = path.join(runs, `${m.monde}_${j}`); fs.mkdirSync(d, { recursive: true });
    const run = JSON.parse(fs.readFileSync(path.join(src, `${m.monde}_${j}`, 'run.json'), 'utf8'));
    fs.copyFileSync(path.join(src, `${m.monde}_${j}`, run.output.file), path.join(d, run.output.file));
    fs.writeFileSync(path.join(d, 'run.json'), JSON.stringify(run, null, 1));
  }
  const cible = path.join(runs, `${m.monde}_${m.jambe}`);
  const run = JSON.parse(fs.readFileSync(path.join(cible, 'run.json'), 'utf8'));
  const x = path.join(dossier, 'x'); O.dezipper(path.join(cible, run.output.file), x);
  const root = O.racineMonde(x);
  // verdicts du TÉMOIN (même sortie non modifiée) : une mutation peut viser un sujet conforme au témoin (sinon une aggravation est invisible)
  const ctx = { root, sujets: sujets(fx), temoin: temoinDir ? lireVerdicts(temoinDir) : null, _m: new Map(), memo(k, f) { if (!this._m.has(k)) this._m.set(k, f()); return this._m.get(k); } };
  let desc;
  if (fs.existsSync(path.join(root, 'db'))) {
    ctx.bd = await O.ouvrirBedrock(root);
    let cles = null; ctx.cles = async () => (cles ||= await ctx.bd.toutes());
    try { desc = await m.appliquer(ctx); } finally { await ctx.bd.fermer(); }
  } else desc = await m.appliquer(ctx);
  const sortieArchive = path.join(cible, run.output.file);
  fs.rmSync(sortieArchive);
  O.zipper(x, sortieArchive);
  run.output.sha256 = sha(sortieArchive); run.output.bytes = fs.statSync(sortieArchive).size; run.banc_mutation = { id: m.id, description: desc };
  fs.writeFileSync(path.join(cible, 'run.json'), JSON.stringify(run, null, 1));
  fs.rmSync(x, { recursive: true, force: true });
  return { desc, runs, cible: ctx.cible };
}

const res = [];
const liste = MUTATIONS.filter((m) => !SEUL || SEUL.includes(m.id));
for (const m of liste) {
  const dossier = path.join(SORTIE, 'm', m.id);
  const r = { id: m.id, constat: m.constat, titre: m.titre, monde: m.monde, conv: m.conv.replace('03-conversions-', ''), jambe: m.jambe, attendu: m.attendu };
  try {
    const t = temoin(m);
    const { desc, runs, cible } = await appliquer(m, dossier, t);
    r.mutation = desc; r.cible = cible;
    r.ms = noter(m, runs, path.join(dossier, 'notation'));
    // Fichiers temporaires du banc lui-même : extraction et normalisation de la COPIE modifiée (jamais une source ni une
    // sortie d'origine), retirées après notation — sans cela le cache grossit d'environ 0,5 Go par mutation (05/12/2026 :
    // disque plein). La copie elle-même (runs/) est gardée pour vérification.
    for (const j of fs.readdirSync(runs)) {
      const rj = JSON.parse(fs.readFileSync(path.join(runs, j, 'run.json'), 'utf8')); if (!rj.banc_mutation) continue;
      const h = rj.output.sha256; const c = ENV.MCCB_WORK_DIR;
      fs.rmSync(path.join(c, 'extract', h), { recursive: true, force: true });
      for (const n of fs.existsSync(path.join(c, 'normalized')) ? fs.readdirSync(path.join(c, 'normalized')).filter((x) => x.startsWith(h)) : []) fs.rmSync(path.join(c, 'normalized', n), { recursive: true, force: true });
    }
    const niveaux = m.jambe === 'retour' ? ['direct', 'roundtrip'] : ['direct'];
    etatCible.ids = null; etatCible.chunks = new Set();
    r.temoin_cible = etatCible(m, cible, lireVerdicts(t), niveaux);
    // (G22) trois états : cible retrouvée (Set) ; mutation volontairement globale (`globale: true` dans sa définition) ; cible locale introuvable
    const vises = (cible || m.vise) && etatCible.ids?.size ? etatCible.ids : m.globale ? 'global' : null;
    const positionnes = new Set(sujets(MONDES[m.monde][1]).filter((x) => x.locator?.pos && !x.locator.hors_source).map((x) => x.id));
    // R115-09 : la mutation est jugée sur SA jambe (`niveaux` dans sa définition quand elle en touche plusieurs)
    const vT = lireVerdicts(t), vM = lireVerdicts(path.join(dossier, 'notation')), niveauxVises = m.niveaux || [m.jambe === 'retour' ? 'roundtrip' : 'direct'];
    const chunksT = [...etatCible.chunks].filter((id) => sujets(MONDES[m.monde][1]).find((s) => s.id === id)?.family === 'terrain'); const pc = cible && chunksT.length ? preuvesCompletes(m, runs, dossier, chunksT) : null;
    // (R117) sujet de chunk : 'nouvelle' = perte de l'unité visée PROUVÉE au point (preuves complètes) ; false hors du point ; null indéterminé ; autres sujets : 'cible' (sans localisation)
    const situe = (id, v, pa, k) => { if (!etatCible.chunks.has(id)) return 'cible'; const a = pc?.temoin.get(k), b = pc?.mutant.get(k); const x = !a || !b || etat(a) !== etat(pa) || etat(b) !== etat(v) ? changementAuPoint(pa, v, cible) : changementAuPoint(a, b, cible); return auPoint(x); };
    const ob = obligationDe(m); // (R117, R115-18) obligation ORIGINALE : seule base du verdict de la mutation
    const c = comparer(vT, vM, niveaux, vises, positionnes, m.aspects ? new Set(m.aspects) : null, situe, niveauxVises, { aggravation: ob.aggravation, proprietes: ob.proprietes });
    // Verdict du banc sur la mutation (audit r114, C1) : détection = perte ou aggravation SUR la cible ou sur un sujet global.
    // (A20) détection sur la CIBLE seulement ; un changement global ou d'un autre aspect est dit à part, jamais compté détecté
    const jambesVues = new Set(c.detect.map((x) => x.cle.split('|')[2])), partielle = c.detect.length && m.niveaux && m.niveaux.some((l) => !jambesVues.has(l)); // mutation multi-étapes : chaque étape déclarée
    r.obtenu = c.introuvable ? 'cible-introuvable' : partielle ? 'detectee-sur-une-seule-jambe' : c.detect.length ? 'detectee' : c.autreJambe.some((x) => ['perte', 'aggravation'].includes(x.nature)) ? 'detectee-autre-jambe' : c.indeterminees.length ? 'cible-indeterminee' : c.autreMecanisme.length ? 'aggravation-non-admise' : c.detectGlobal?.length ? 'detectee-globale-seulement' : c.collaterales?.length ? 'detectee-autre-aspect' : c.horsCible.length ? 'detectee-hors-cible' : c.ne.length ? 'non-evaluee' : c.preuves.length ? 'preuve-seule' : c.ameliorations.length ? 'amelioration-suspecte' : 'invisible';
    r.detections_globales = c.detectGlobal?.length || 0; r.collaterales = c.collaterales?.length || 0;
    r.detections = c.detect.length; r.detectees = c.detect.map((x) => ({ cle: x.cle, nature: x.nature, lieu: x.lieu })); if (vises instanceof Set) r.cibles_visees = [...vises].sort(); r.hors_cible = c.horsCible.length; r.preuves_seules = c.preuves.length; r.ameliorations = c.ameliorations.length; r.devenus_ne = c.ne.length; r.autres = c.autres.length; // (R118, R115-18) preuves ÉNUMÉRÉES de l'obligation ; (R119) compteurs rétablis — ils étaient passés dans ce commentaire
    r.cible_connue = vises === 'global' ? 'globale' : !!vises;
    r.indeterminees = c.indeterminees.length; r.sans_etat_initial = c.sansEtatInitial.length; r.autre_mecanisme = c.autreMecanisme.length;
    r.exemples = [...c.detect, ...c.indeterminees, ...c.horsCible, ...c.ameliorations, ...c.ne, ...c.preuves, ...c.autres].slice(0, 8);
    // `transfert` : amélioration EXPLIQUÉE par la mutation (R84 : la copie de secours altérée n'en est plus une, elle devient un ajout ordinaire)
    // R115-09 : une mutation du RETOUR ne peut changer aucun verdict de l'aller (mêmes octets) — tout changement y est une anomalie du correcteur
    r.autre_jambe = c.autreJambe.length;
    const inexpliquees = c.ameliorations.filter((x) => !m.transfert?.test(x.cle));
    // une mutation DESTRUCTRICE qui améliore un verdict est toujours signalée, même si elle est aussi détectée ailleurs
    r.anomalie = inexpliquees.length && m.sens !== 'reparation' ? `${inexpliquees.length} verdict(s) amélioré(s) ou disparu(s) après une mutation destructrice` : undefined;
    if (m.jambe === 'retour' && r.autre_jambe && !m.niveaux) r.anomalie = [r.anomalie, `${r.autre_jambe} verdict(s) de l'aller changé(s) par une mutation du retour`].filter(Boolean).join(' ; ');
    // R115-17 : neutralité DÉMONTRÉE (mêmes verdicts, mêmes gravités, mêmes unités jugées, partout) ; une non-évaluation attendue ne l'est que sur la cible
    // et pour le motif déclaré par la mutation (`raison`), le reste du monde restant neutre
    // R115-17, R117 : neutralité sur les preuves EXHAUSTIVES attestées (formes canoniques) ; non-évaluation attendue limitée à la cible et au motif déclaré
    if (m.attendu === 'sans-ecart') { const v = neutralite(vT, vM, niveaux, m.neAttendu, { attestation: true }); r.neutralite = { violations: v.length, exemples: v.slice(0, 8), attestation: true }; if (!v.length && !c.introuvable && !c.detect.length) r.obtenu = 'sans-ecart'; }
    else if (m.attendu === 'non-evaluee') { const surCible = (k) => vises instanceof Set && !horsObligation(k, ob, vises).length, v = neutralite(vT, vM, niveaux, (k, pa, va) => surCible(k) && !!va && !va.evaluated && motifAdmis(ob, va.reason), { attestation: true }); const ne = c.ne.filter((x) => surCible(x.cle) && motifAdmis(ob, vM.get(x.cle)?.reason)); /* (R119, R115-18) même prédicat que le consommateur ; `devenus_ne` garde TOUTES les non-évaluations nouvelles */ r.ne_visees = ne.map((x) => ({ cle: x.cle, raison: vM.get(x.cle)?.reason ?? null })); r.neutralite = { violations: v.length, exemples: v.slice(0, 8), attestation: true }; if (ne.length > 0 && !v.length && !r.anomalie) r.obtenu = 'non-evaluee'; }
    r.conforme = conformiteDe(r, ob); // (R117) même validateur que la reprise et l'agrégation
  } catch (e) { r.erreur = String(e.message || e).slice(0, 400); r.obtenu = /^cible introuvable/.test(r.erreur) ? 'cible-introuvable' : 'erreur'; r.detections = 0; r.conforme = conformiteDe(r, obligationDe(m)); }
  if (CAMPAGNE) { r.campagne = CAMPAGNE; r.definition = empreinteMutation(m); r.verificateur = EMPREINTE; }
  res.push(r);
  console.log(`${r.id.padEnd(5)} ${String(r.obtenu).padEnd(12)} (attendu ${m.attendu}) ${r.titre} — ${r.mutation || r.erreur || ''}${r.detections ? ` [${r.detections} détection(s)]` : ''}`);
  fs.writeFileSync(FICHIER_RES, JSON.stringify(res, null, 1));
}
const bilan = {}; for (const r of res) { const k = `attendu ${r.attendu} → obtenu ${r.obtenu}`; bilan[k] = (bilan[k] || 0) + 1; }
console.log(`\n${res.filter((r) => r.conforme).length}/${res.length} conformes à la prédiction ; ${res.filter((r) => r.obtenu === 'erreur').length} erreur(s) ; ${res.filter((r) => r.anomalie).length} anomalie(s)`);
for (const [k, n] of Object.entries(bilan).sort()) console.log(`  ${String(n).padStart(3)}  ${k}`);
if (!res.length) fs.writeFileSync(FICHIER_RES, '[]');
// (R115-18) 0 : tout exécuté et conforme ; 1 : exécuté, mutations non conformes ; 3 : erreur d'exécution
process.exitCode = res.some((r) => r.obtenu === 'erreur') ? 3 : res.some((r) => !r.conforme) ? 1 : 0;
