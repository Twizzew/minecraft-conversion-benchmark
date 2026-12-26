#!/usr/bin/env node
// Mission R115 — pouvoir discriminant des contrats : réintroduit UNE faute à la fois dans une COPIE JETABLE de tools/ (jamais dans le dépôt) et vérifie
// que le contrat de cette cause échoue. Distinct du banc de mutations des mondes : aucune notation, aucune conversion, quelques secondes par faute.
//   node tools/selftest/fautes-r115.mjs [--seulement R115-06] [--json <fichier>]      code 0 : toutes les fautes sont vues
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lireTap } from './tap.mjs';
/** R119 (R116-01) — tests de contrat d'un fichier (témoin des fautes) : définition PARTAGÉE avec la porte, qui la confronte à la suite. */
export const NOM_CONTRAT = /^(R11[5-9]-|R12[0-8]-|R122b-|R122c-|R122d-|R122e-|K01|Q01|C20)/; // (R124) faux positifs relevés par le réaudit R123, 20/12 ; (R123) faux positifs relevés par l’audit de la notation, 20/12 ; (R122e) erreurs du banc relevées par l'audit des pertes de WorldSwitch, 19/12 ; (R122d) audit indépendant n° 7 du 19/12 ; (R122c) contre-audit n° 6 du 19/12 ; (R122b) contre-audit n° 5 du 18/12 ; (R122) contre-audit du 18/12 ; (R121) causes du troisième audit // (R120) causes A2–A4 de l'audit du 16/12
import { FAUTES_R116 } from './fautes-r116.mjs';
import { FAUTES_R117 } from './fautes-r117.mjs';
import { FAUTES_R118 } from './fautes-r118.mjs';
import { FAUTES_R119 } from './fautes-r119.mjs';
import { FAUTES_R120 } from './fautes-r120.mjs';
import { FAUTES_R122 } from './fautes-r122.mjs';
import { FAUTES_R122B } from './fautes-r122b.mjs';
import { FAUTES_R122C } from './fautes-r122c.mjs';
import { FAUTES_R122D } from './fautes-r122d.mjs';
import { FAUTES_R122E } from './fautes-r122e.mjs';
import { FAUTES_R123 } from './fautes-r123.mjs';
import { FAUTES_R124 } from './fautes-r124.mjs';
import { FAUTES_R125 } from './fautes-r125.mjs';
import { FAUTES_R127 } from './fautes-r127.mjs';
import { FAUTES_R128 } from './fautes-r128.mjs';
import { FAUTES_R126 } from './fautes-r126.mjs'; // (R125) réaudit de la notation R124 et décisions E-1, E-2, E-3, D-2, 21/12
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
const L1 = 'r115-lot1.test.mjs', L24 = 'r115-lots2-4.test.mjs', L56 = 'r115-lot5-6.test.mjs';
/** [cause, ce qui est réintroduit, fichier, code actuel, code fautif, fichier de contrats] — le code actuel doit être trouvé exactement une fois. */
export const FAUTES = [
  ['R115-01', 'chunk illisible rendu comme absent', 'lib/java/world.mjs', ": this.chunkIllisible(dimId, cx, cz, kind) ? 'illisible' : 'absent'; }", ": 'absent'; }", L1],
  ['R115-01', 'donnée enregistrée illisible rendue comme absente', 'lib/java/world.mjs', "return { etat: 'illisible', erreur }; }", "return { etat: 'absent' }; }", L1],
  ['R115-13', 'dossier de données compté une fois par alias', 'lib/java/world.mjs', 'if (vus.has(cle(dir))) continue;', '', L1],
  ['R115-02', 'inconnues d’une comparaison par éléments jetées', 'lib/cross-data.mjs', 'checks.push(...v.checks); inconnus.push(...(v.inconnus || []));', 'checks.push(...v.checks);', L24],
  ['R115-03', 'comparabilité décidée sur les seuls nombres', 'lib/couverture.mjs', 'const c = comparerUnites(l.map((y) => y.u));', "const c = l.every((y) => y.j === l[0].j) ? { etat: 'identiques', communes: l[0].j, total: l[0].j } : comparerUnites(l.map((y) => y.u));", L24],
  ['R115-04', 'piles d’un contenu : inconnues effacées par une différence', 'lib/details-objet.mjs', '...(nonJuges.length ? { nonJuges } : {})', '...(nonJuges.length && !ecarts.length ? { nonJuges } : {})', L24],
  ['R115-04', 'piles d’un contenu : incompatibilités effacées par une différence', 'lib/details-objet.mjs', '...(incompatibles.length ? { incompatibles } : {}) });', '...(incompatibles.length && !ecarts.length ? { incompatibles } : {}) });', L24],
  ['R115-05', 'affectation dans l’ordre de lecture', 'lib/appariement.mjs', '.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]))', '', L24],
  ['R115-05', 'détails des objets échangés sans les cartes du monde', 'families/entity.mjs', 'const d = ecartsDetails(srcEd, o[k1], x[k2], cartes); det +=', 'const d = ecartsDetails(srcEd, o[k1], x[k2], null); det +=', L24],
  ['R115-06', 'échantillon tronqué accepté comme preuve', 'banc-mutations/justesse.mjs', 'if (tronque(va)) return null;', '', L56],
  ['R115-06', 'témoin tronqué accepté comme preuve', 'banc-mutations/justesse.mjs', 'if (absent(pa)) return false; if (tronque(pa)) return null;', 'if (absent(pa)) return false;', L56],
  ['R115-07', 'verdict favorable avec des écarts accepté', 'lib/couverture.mjs', "for (const k of ECARTS) if ((typeof e[k] === 'number' && e[k] > 0) || (Array.isArray(e[k]) && e[k].length)) pb.push(", "for (const k of ECARTS) if (false) pb.push(", L24],
  ['R115-08', 'propriétés ajoutées inconnues ignorées', 'lib/cross-data.mjs', "const ajouts = ajoutsNonEtablis(", "const ajouts = [] && ((..._) => [])(", L24],
  ['R115-08', 'clé inconnue ajoutée à un cavalier : jugée comme une clé ordinaire', 'families/entity.mjs', 'for (const k of cav.cles) privees.add(k);', '', L24],
  ['R115-09', 'jambe de la mutation ignorée', 'banc-mutations/justesse.mjs', "nature, lieu: niveauxVises && !niveauxVises.includes(L) ? 'autre-jambe' : introuvable", 'nature, lieu: introuvable', L56],
  ['R115-10', 'bibliothèques comptées au lieu d’être appariées', 'lib/java-oracle.mjs', 'const absentes = [...want.keys()].filter((x) => !vus.has(x));', 'const absentes = id.bibliotheques.length < want.size ? [...want.keys()] : [];', L56, "if (vus.has(rel)) bad.push(`${path.basename(e)}: twice on the classpath`);", ''],
  ['R115-10', 'cache normalisé repris sans identité de l’environnement', 'lib/open.mjs', 'return r.environnement === environnement && arbreConforme', 'return arbreConforme', L56],
  ['R115-11', 'joueur de la sortie réutilisable', 'families/player.mjs', 'const h = d._players.find((p) => p.host && !pris.has(p));', 'const h = d._players.find((p) => p.host);', L24],
  ['R115-11', 'cartes jumelles : toutes conformes', 'lib/cartes.mjs', "!== idB) return { nonJuge: 'ambiguous-map-association' };", '!== idB) return null;', L24],
  ['R115-12', 'position de la sortie comparée à l’ancrage seul', 'families/player.mjs', 'if (memePoint(e.spawn, t.spawn)) return r(PARTIAL,', 'if (memePoint(e.spawn, t.spawn)) return r(PASS,', L24],
  ['R115-14', 'commande source invalide notée sans l’être', 'lib/commandes.mjs', "if (!forme) { noter(invalide(", 'if (false) { noter(invalide(', L24],
  ['R115-15', 'bloc porté lu dans un seul champ Bedrock', 'lib/cross-data.mjs', 'b = [d.carriedBlock, Number(main?.Count ?? 0) > 0 ? main.Block : null]', 'b = [d.carriedBlock]', L24],
  ['R115-15', 'air ajouté au retour compté comme un bloc', 'lib/key-detail.mjs', "if (/^minecraft:(air|cave_air|void_air)$/.test(n)) return null;", '', L24],
  ['R115-15', 'chaîne Java non reconnue', 'lib/cross-data.mjs', "const nom = typeof v === 'string' ? v : typeof v", "const nom = typeof v", L24],
  ['R115-16', 'dérogation du bonus d’apparition étendue à la valeur courante', 'lib/key-detail.mjs', "if (Number(x.Current) !== Number(y.Current) && !((modsPerdus", "if (cls !== 'MINOR' && JSON.stringify(a) === '' && !((modsPerdus", L24],
  ['R115-16', 'composant changé excusé par le coffre permuté', 'families/item_stack.mjs', "else if (dHit?.alt && aspect.startsWith('component:') &&", "else if (false && aspect.startsWith('component:') &&", L24],
  ['R115-17', 'baisse des unités jugées acceptée', 'banc-mutations/justesse.mjs', "if ((u[q] ?? 0) !== (v[q] ?? 0)) noter(", 'if (false) noter(', L56, "if (out.length === n0) noter('différences élémentaires changées (forme canonique", "if (false) noter('différences élémentaires changées (forme canonique"], // (R117 : réancrée — la forme canonique double ce contrôle)
  ['R115-17', 'statuts comparés par « ni perte ni gain »', 'banc-mutations/justesse.mjs', 'if (a !== b) { noter(', 'if (a !== b && (perte(a) || perte(b))) { noter(', L56, "if (out.length === n0) noter('différences élémentaires changées (forme canonique", "if (false) noter('différences élémentaires changées (forme canonique"], // (R117 : réancrée)
  ['R115-18', 'code de sortie des processus ignoré', 'banc-mutations/campagne.mjs', 'if (l.signal || ![0, 1].includes(l.code))', 'if (false)', L56, "if (!Array.isArray(l.resultats)) { problemes.push(`lot ${i} : résultats absents ou illisibles`); return; }", 'if (!Array.isArray(l.resultats)) return;', "if (manquantes.length) problemes.push(", 'if (false) problemes.push('],
  ['R115-18', 'résultat d’une autre campagne accepté', 'banc-mutations/campagne.mjs', 'if (r.campagne !== campagne) pb.push(', 'if (false) pb.push(', L56],
  ['R115-18', 'doublon accepté', 'banc-mutations/campagne.mjs', 'if (vus.has(r.id)) { problemes.push(', 'if (false) { problemes.push(', L56],
];
FAUTES.push(...FAUTES_R116, ...FAUTES_R117, ...FAUTES_R118, ...FAUTES_R119, ...FAUTES_R120, ...FAUTES_R122, ...FAUTES_R122B, ...FAUTES_R122C, ...FAUTES_R122D, ...FAUTES_R122E, ...FAUTES_R123, ...FAUTES_R124, ...FAUTES_R125, ...FAUTES_R126, ...FAUTES_R127, ...FAUTES_R128);
/**
 * R117 (R116-01) — jugement d'une faute À PARTIR DES ISSUES BRUTES des tests rejoués (nom, état, nature de l'échec), partagé par ce banc et la porte de fin :
 * vue = un test de SA cause est rouge ; discriminante = l'un d'eux échoue par une ASSERTION (jamais une exception de préparation, un saut ou un autre test).
 */
// (R123-T2) frontière : la cause R123-FP1 ne se lit pas dans « R123-FP10 … » (ni R122e-B1 dans R122e-B10) — une faute n’est vue que par un contrat de SA cause
const finDeCause = (nom, i) => i >= 0 && !/[A-Za-z0-9]/.test(nom[i] || "");
export const deCause = (cause, nom) => (nom.startsWith(cause) && finDeCause(nom, cause.length)) || (nom.includes(`/ ${cause}`) && finDeCause(nom, nom.indexOf(`/ ${cause}`) + 2 + cause.length));
export function jugerFaute(cause, tests) {
  const l = Array.isArray(tests) ? tests : [], rouges = l.filter((x) => x && x.etat === 'échec');
  return { vue: rouges.some((x) => deCause(cause, x.nom)), discriminant: rouges.some((x) => deCause(cause, x.nom) && x.assertion === true), executes: l.length };
}
export const empreinteDefinition = (def) => crypto.createHash('sha256').update(JSON.stringify(def)).digest('hex');
/** Identifiant stable d'une faute : cause, rang parmi celles de la même cause dans le plan (le plan lui-même est empreinté). */
export const idFaute = (f, i) => `${f[0]}#${FAUTES.slice(0, i).filter((x) => x[0] === f[0]).length + 1}`;
/** Empreinte du PLAN de fautes et des aides de test qu'il exerce (R116, U17). */
export const planFautes = () => crypto.createHash('sha256').update(['fautes-r115.mjs', 'fautes-r116.mjs', 'fautes-r117.mjs', 'fautes-r118.mjs', 'fautes-r119.mjs', 'fautes-r120.mjs', 'fautes-r122.mjs', 'fautes-r122b.mjs', 'fautes-r122c.mjs', 'fautes-r122d.mjs', 'fautes-r122e.mjs', 'fautes-r123.mjs', 'fautes-r124.mjs', 'fautes-r125.mjs', 'fautes-r126.mjs', 'fautes-r127.mjs', 'fautes-r128.mjs', 'tap.mjs', 'closure/mondes-r115.mjs', 'closure/helpers.mjs'].map((x) => crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, 'tools', 'selftest', x))).digest('hex')).join('\n')).digest('hex');
let temoinOk = null;
/** (R127) Fautes dont l'ancre n'est plus trouvée exactement une fois dans le code actuel : contrôle fait AVANT toute campagne. */
export function ancresPerimees(liste = FAUTES) {
  return liste.filter(([, , fichier, a, b, , ...plus]) => { let t = fs.readFileSync(path.join(REPO, 'tools', ...fichier.split('/')), 'utf8'); for (let i = 0, l = [a, b, ...plus]; i < l.length; i += 2) { if (t.split(l[i]).length !== 2) return true; t = t.replace(l[i], () => l[i + 1]); } return false; }).map(([cause, quoi]) => `${cause} « ${quoi} »`);
}
export function jouer(liste = FAUTES) {
  { const p = ancresPerimees(liste); if (p.length) throw new Error(`${p.length} faute(s) à ancre périmée : ${p.join(' ; ')}`); }
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-fautes-')), copie = path.join(base, '02-mccb'); fs.mkdirSync(copie);
  for (const d of ['tools', 'manifests', 'docs', 'reports/freeze']) fs.cpSync(path.join(REPO, d), path.join(copie, d), { recursive: true }); // (R116) le gel sert de témoin au rattachement (T11)
  // (R117) le registre B01 courant (20 Ko) : la table --dev d'une lecture historique le confronte (contrat Q01)
  for (const reg of ['B01_1.0-r114', 'B01_1.0-r126', 'B02_1.0-r128']) { const f = path.join('fixtures', `${reg}.jsonl.gz`); fs.mkdirSync(path.join(copie, 'fixtures'), { recursive: true }); if (fs.existsSync(path.join(REPO, f))) fs.copyFileSync(path.join(REPO, f), path.join(copie, f)); }
  // R116 (R116-01) : chaque test avec la NATURE de son échec — seule une ASSERTION d'un contrat de la cause est discriminante (pas une exception de préparation)
  const lancer = (tests) => { const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests.map((t) => path.join('tools', 'selftest', 'closure', t))], { cwd: copie, encoding: 'utf8', maxBuffer: 1 << 28 }); return lireTap(r.stdout).filter((x) => NOM_CONTRAT.test(x.nom)).map((x) => ({ ok: x.etat !== 'échec', nom: x.nom, etat: x.etat, saute: x.etat === 'sauté', assertion: !!x.assertion, ...(x.motif ? { motif: x.motif } : {}) })); };
  const out = [];
  try {
    // R118 (R116-01) : témoin PAR FICHIER de contrats — la porte confronte les issues de chaque faute à la liste des tests de son fichier (aucune issue supprimée ni inventée)
    const parFichier = {}, temoin = []; for (const c of CONTRATS) { const l = lancer([c]); parFichier[c] = l.map((x) => x.nom); temoin.push(...l); }
    temoinOk = { complet: !!temoin.length && temoin.every((x) => x.ok), tests: temoin.length, sautes: temoin.filter((x) => x.saute).map((x) => ({ nom: x.nom, motif: x.motif || null })), par_fichier: parFichier }; // (un saut = entrée absente de la copie jetable, dit avec son motif ; jamais un échec)
    if (!temoinOk.complet) throw new Error(`témoin : contrats déjà rouges dans la copie non modifiée (${temoin.filter((x) => !x.ok).map((x) => x.nom).join(' ; ') || 'aucun test'})`);
    for (const def of liste) {
      const [cause, quoi, fichier, ...reste] = def, [a, b, test, ...plus] = reste, f = path.join(copie, 'tools', ...fichier.split('/')), origine = fs.readFileSync(f, 'utf8'); let t = origine;
      for (const [x, y] of [[a, b], ...Array.from({ length: plus.length / 2 }, (_, i) => [plus[i * 2], plus[i * 2 + 1]])]) { const n = t.split(x).length - 1; if (n !== 1) throw new Error(`${cause} « ${quoi} » : ${n} occurrence(s) de « ${x.slice(0, 60)} » dans ${fichier}`); t = t.replace(x, () => y); }
      fs.writeFileSync(f, t); const r = lancer([test]); fs.writeFileSync(f, origine);
      const rouges = r.filter((x) => !x.ok).map((x) => x.nom), { vue, discriminant } = jugerFaute(cause, r);
      // (R117) issues BRUTES gardées : la porte rejuge vue / discriminante elle-même (les booléens ne sont qu'un résumé)
      out.push({ id: idFaute(def, FAUTES.indexOf(def)), cause, faute: quoi, fichier, contrat: test, definition: empreinteDefinition(def), vue, discriminant, contrats_rouges: rouges, executes: r.length, tests: r.map((x) => ({ nom: x.nom, etat: x.etat, assertion: x.assertion })) });
      console.log(`${vue && discriminant ? 'vue    ' : vue ? 'NON DISCRIMINANTE' : 'MANQUÉE'} ${cause} ${quoi}${vue ? '' : ` — rouges : ${rouges.join(' ; ') || 'aucun'}`}`);
    }
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
  return out;
}
const CONTRATS = [L1, L24, L56, 'r116-contrats.test.mjs', 'r117-contrats.test.mjs', 'r117b-sondes-auditeur.test.mjs', 'r118-contrats.test.mjs', 'r119-contrats.test.mjs', 'r120-contrats.test.mjs', 'r122-contrats.test.mjs', 'r122b-contrats.test.mjs', 'r122c-contrats.test.mjs', 'r122d-contrats.test.mjs', 'r122e-contrats.test.mjs', 'r123-contrats.test.mjs', 'r124-contrats.test.mjs', 'r125-contrats.test.mjs', 'r126-contrats.test.mjs', 'r127-contrats.test.mjs', 'r128-contrats.test.mjs', 'r115-porte.test.mjs'];
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // (R127) `--lots N` : même campagne en N processus, une copie jetable et un témoin complet CHACUN ; `--lot i/N` : une part. La réunion garde l'ordre du plan.
  const seul = arg('seulement'), lots = Number(arg('lots') || 1), [part, parts] = (arg('lot') || '0/1').split('/').map(Number); let r;
  if (lots > 1) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-lots-')), fichiers = Array.from({ length: lots }, (_, i) => path.join(base, `${i}.json`));
    await Promise.all(fichiers.map((f, i) => new Promise((ok) => spawn(process.execPath, [fileURLToPath(import.meta.url), '--lot', `${i}/${lots}`, '--json', f, ...(seul ? ['--seulement', seul] : [])], { stdio: 'inherit' }).on('close', ok))));
    const l = fichiers.map((f) => { if (!fs.existsSync(f)) throw new Error('un lot n’a pas fini : campagne sans résultat'); return JSON.parse(fs.readFileSync(f, 'utf8')); });
    for (const k of ['verificateur', 'contrats', 'plan', 'temoin']) if (new Set(l.map((x) => JSON.stringify(x[k]))).size !== 1) throw new Error(`lots différents : ${k}`);
    temoinOk = l[0].temoin; const rang = new Map(FAUTES.map((f, i) => [idFaute(f, i), i])); r = l.flatMap((x) => x.fautes).sort((a, b) => rang.get(a.id) - rang.get(b.id));
    const voulues = FAUTES.filter((x) => !seul || x[0] === seul).length; if (r.length !== voulues || new Set(r.map((x) => x.id)).size !== voulues) throw new Error(`lots : ${r.length} fautes jouées sur ${voulues}`);
  } else r = jouer(FAUTES.filter((x) => !seul || x[0] === seul).filter((_, i) => i % parts === part));
  const manquees = r.filter((x) => !x.vue || !x.discriminant);
  const { scorerIdentity } = await import('../lib/fingerprint.mjs'); const contrats = Object.fromEntries(CONTRATS.map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, 'tools', 'selftest', 'closure', f))).digest('hex')]));
  if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify({ date: new Date().toISOString(), verificateur: scorerIdentity().fingerprint, contrats, plan: planFautes(), temoin: temoinOk, portee: seul ? `partielle (${seul})` : parts > 1 ? `lot ${part}/${parts}` : 'complète', fautes: r }, null, 1) + '\n');
  console.log(`${r.length - manquees.length}/${r.length} fautes vues par assertion`); process.exitCode = manquees.length || !r.length ? 1 : 0;
}
