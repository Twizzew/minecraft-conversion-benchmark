// Mission R115, lots 5 et 6 (R115-06, 09, 17, 10, 18) — CONTRATS de métrologie et d'authentification. Attendus écrits d'après le rapport, indépendamment
// du code : seule une perte NOUVELLE, au point muté, sur la jambe mutée, est une détection ; une mutation neutre ne rend pas le contrôle plus aveugle ;
// une campagne ne vaut que par des résultats complets, uniques et produits par elle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const J = await import('../../banc-mutations/justesse.mjs');
const V = (status, evidence = {}) => (status === 'NE' ? { evaluated: false, status: null, reason: evidence } : { evaluated: true, status, rule: 'r', evidence });
const carte = (o) => new Map(Object.entries(o));

test('R115-06 : erreur au point — préexistante visible ou masquée, réparée, ailleurs, nouvelle ; preuves tronquées jamais positives', () => {
  const cible = { pos: [0, 99, 0] }, complet = (l, o = {}) => V('PARTIAL', { judged: 100, wrong: l.length, sample: l, sample_complet: true, ...o }), tronque = (n, l) => V('PARTIAL', { judged: 100, wrong: n, sample: l });
  const ICI = '0 99 0 stone -> air', LOIN = '9 9 9 stone -> air', autres = ['1 1 1 a -> b', '2 2 2 a -> b', '3 3 3 a -> b', '4 4 4 a -> b', '5 5 5 a -> b'];
  const cas = {
    'nouvelle perte au point (témoin conforme)': [V('PASS', { judged: 100, wrong: 0 }), complet([ICI]), true],
    'nouvelle perte au point (témoin déjà en perte ailleurs)': [complet([LOIN]), complet([LOIN, ICI]), true],
    'erreur préexistante au point, nouvelle ailleurs': [complet([ICI]), complet([ICI, LOIN]), false],
    'réparation au point, aggravation ailleurs': [complet([ICI]), complet([LOIN, '8 8 8 a -> b']), false],
    'erreur du point devenue une autre erreur': [complet([ICI]), complet(['0 99 0 stone -> dirt']), false],
    'rien au point': [V('PASS', { judged: 100, wrong: 0 }), complet([LOIN]), false],
    // reproduction du rapport : la même erreur préexistante devient VISIBLE dans l'échantillon, une autre erreur du point est réparée
    'préexistante démasquée par l’échantillon': [tronque(40, ['0 98 0 a -> b', ...autres.slice(1)]), tronque(41, [ICI, ...autres.slice(1)]), null],
    'témoin tronqué, mutant complet': [tronque(40, autres), complet([ICI]), null],
    'témoin complet, mutant tronqué': [complet([LOIN]), tronque(40, autres), null],
    'chunk entier perdu par la mutation': [V('PASS', { judged: 100, wrong: 0 }), V('FAIL', { observed: 'chunk-missing' }), true],
    'chunk déjà perdu au témoin': [V('FAIL', { observed: 'chunk-missing' }), V('FAIL', { observed: 'chunk-missing' }), false],
  };
  for (const [nom, [a, b, att]] of Object.entries(cas)) assert.equal(J.changementAuPoint(a, b, cible), att, nom);
  // verdict du banc : seul `true` compte comme détection
  const banc = (a, b) => J.comparer(carte({ 's|blocks|direct': a }), carte({ 's|blocks|direct': b }), ['direct'], new Set(['s']), new Set(['s']), null, (_, v, pa) => J.auPoint(J.changementAuPoint(pa, v, cible)), ['direct']);
  const d = banc(tronque(40, ['0 98 0 a -> b', ...autres.slice(1)]), tronque(41, [ICI, ...autres.slice(1)])); assert.equal(d.detect.length, 0, 'avant : détectée'); assert.equal(d.indeterminees.length, 1);
  assert.equal(banc(complet([LOIN]), complet([LOIN, ICI])).detect.length, 1);
  // une autre erreur réparée en même temps : le total ne monte pas, la perte au point est pourtant prouvée
  const compense = J.comparer(carte({ 's|blocks|direct': complet([LOIN]) }), carte({ 's|blocks|direct': complet([ICI]) }), ['direct'], new Set(['s']), new Set(['s']), null, (_, v, pa) => (J.changementAuPoint(pa, v, cible) ? 'nouvelle' : false), ['direct']);
  assert.equal(compense.detect.length, 1);
});

test('R115-09 : détection créditée à la jambe mutée seulement ; effets de l’autre jambe dits à part ; mutation multi-étapes', () => {
  const P = V('PASS', { judged: 1, wrong: 0 }), F = V('FAIL', { judged: 1, wrong: 1, sample: ['x'] });
  const banc = (direct, retour, niveaux) => J.comparer(carte({ 's|x|direct': P, 's|x|roundtrip': P }), carte({ 's|x|direct': direct, 's|x|roundtrip': retour }), ['direct', 'roundtrip'], new Set(['s']), new Set(['s']), null, null, niveaux);
  const n = (c) => [c.detect.length, c.autreJambe.length];
  assert.deepEqual(n(banc(F, P, ['roundtrip'])), [0, 1], 'mutation du retour, seule une assertion directe se dégrade — avant : détectée');
  assert.deepEqual(n(banc(P, F, ['roundtrip'])), [1, 0]); assert.deepEqual(n(banc(F, F, ['roundtrip'])), [1, 1]); assert.deepEqual(n(banc(P, P, ['roundtrip'])), [0, 0]);
  assert.deepEqual(n(banc(P, F, ['direct'])), [0, 1], 'cas inverse'); assert.deepEqual(n(banc(F, P, ['direct'])), [1, 0]);
  assert.deepEqual(banc(F, F, ['direct', 'roundtrip']).detect.map((x) => x.cle.split('|')[2]).sort(), ['direct', 'roundtrip'], 'multi-étapes : chaque étape est nommée');
});

test('R115-17 : neutralité — les transitions qui rendent le contrôle plus aveugle sont refusées ; non-évaluation attendue spécifique', () => {
  const P = (j, o = {}) => V('PASS', { judged: j, wrong: 0, ...o }); const juger = (a, b, attendu) => J.neutralite(carte({ 's|x|direct': a }), b === null ? new Map() : carte({ 's|x|direct': b }), ['direct'], attendu);
  const refus = { 'PASS → NOT_APPLICABLE': [P(10), V('NOT_APPLICABLE')], 'PASS sans unité comptée → NOT_APPLICABLE': [V('PASS'), V('NOT_APPLICABLE')], 'PASS sans unité comptée → UNSUPPORTED': [V('PASS'), V('UNSUPPORTED')], 'ADAPTED → PASS': [V('ADAPTED'), V('PASS')], 'PASS → UNSUPPORTED': [P(10), V('UNSUPPORTED')], 'PASS → non évalué': [P(10), V('NE', 'chunk-unreadable')], 'assertion disparue': [P(10), null], 'PASS → PASS, 10 → 1 unités': [P(10), P(1)],
    'PASS → PARTIAL': [P(10), V('PARTIAL', { judged: 10, wrong: 1 })], 'unités non jugées en plus': [P(10), P(10, { not_judged: 3 })], 'mêmes nombres, autres unités': [P(2, { unites: { u: 'x', j: ['a', 'b'] } }), P(2, { unites: { u: 'x', j: ['a', 'c'] } })],
    'gravité : perte ordinaire devenue mineure': [V('PARTIAL', { judged: 4, wrong: 1 }), V('PARTIAL', { judged: 4, wrong: 1, minor_only: true })], 'ampleur changée': [V('PARTIAL', { judged: 9, wrong: 1 }), V('PARTIAL', { judged: 9, wrong: 2 })], 'motif de non-évaluation changé': [V('NE', 'a'), V('NE', 'b')] };
  for (const [nom, [a, b]] of Object.entries(refus)) assert.ok(juger(a, b).length, nom);
  assert.deepEqual(juger(P(10), P(10)), []); assert.deepEqual(juger(P(10, { note: 'a' }), P(10, { note: 'b' })), [], 'seule la prose de la preuve change');
  // légitime seulement là où la mutation le déclare, et pour son motif
  const att = (k, pa, va) => k === 's|x|direct' && va?.reason === 'effet-non-mesure';
  assert.deepEqual(juger(P(1), V('NE', 'effet-non-mesure'), att), []); assert.equal(juger(P(1), V('NE', 'autre'), att).length, 1);
});

// ── R115-10 ──────────────────────────────────────────────────────────────────────────────────────
const sha = (a, x) => crypto.createHash(a).update(x).digest('hex');
function jeuFactice(racine, { double = false, retirer = null, alterer = null, plus = null, manifeste = {} } = {}) {
  const v = path.join(racine, 'versions', '26.3'); fs.mkdirSync(v, { recursive: true }); fs.writeFileSync(path.join(v, '26.3.jar'), 'JAR'); const libs = { 'com/mojang/datafixerupper/9/dfu-9.jar': 'DFU', 'com/mojang/brigadier/1/brig-1.jar': 'BRIG', 'org/x/1/x-1.jar': 'X' };
  fs.writeFileSync(path.join(v, '26.3.json'), JSON.stringify({ downloads: { client: { sha1: sha('sha1', 'JAR') } }, libraries: Object.entries(libs).map(([p, c]) => ({ downloads: { artifact: { path: p, sha1: sha('sha1', c) } } })), ...manifeste }));
  let l = Object.entries(libs).map(([p, c]) => { const f = path.join(racine, 'libraries', ...p.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, alterer && p.includes(alterer) ? `${c}!` : c); return f; });
  if (retirer) l = l.filter((f) => !f.includes(retirer)); if (double) l.push(l.at(-1)); if (plus) { const f = path.join(racine, plus); fs.writeFileSync(f, 'Z'); l.push(f); }
  return [path.join(v, '26.3.jar'), ...l];
}
test('R115-10 : identité du classpath exécuté — nominal accepté ; bibliothèque altérée, manquante, doublée, étrangère : refusées', async () => {
  const { identiteDe, cacheReutilisable } = await import('../../lib/open.mjs'), { javaGameIdentity, ecartsIdentite } = await import('../../lib/java-oracle.mjs'), { releverArbre } = await import('../../lib/archive.mjs');
  const lire = (o) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-jeu-')); const g = javaGameIdentity(identiteDe(jeuFactice(d, o), { runtime: 'java 25' })); fs.rmSync(d, { recursive: true, force: true }); return g; };
  const bon = lire({}); assert.deepEqual([bon.libraries, bon.library_problems], [3, []]);
  for (const [nom, o] of Object.entries({ altérée: { alterer: 'datafixerupper' }, manquante: { retirer: 'datafixerupper' }, 'doublée, une autre manquante (mêmes nombres)': { retirer: 'datafixerupper', double: true }, étrangère: { plus: 'pirate.jar' }, 'jar ≠ manifeste': { manifeste: { downloads: { client: { sha1: '0'.repeat(40) } } } } })) assert.ok(lire(o).library_problems.length, nom);
  // référence : mêmes octets → accepté malgré un manifeste réécrit ; DataFixerUpper différent → refusé, quoi que dise le manifeste local
  const ref = { jar_sha256: bon.jar_sha256, classpath_sha256: bon.classpath_sha256, manifest_sha256: 'ancien' }, ec = (g, r = ref) => ecartsIdentite({ game: g, reports: {} }, r, 'la référence', ['jar_sha256']);
  assert.deepEqual(ec(bon), []); assert.equal(ec(lire({ alterer: 'datafixerupper' })).length, 2, 'classpath, puis manifeste qui n’est plus couvert'); assert.ok(ec(bon, { jar_sha256: bon.jar_sha256, manifest_sha256: 'ancien' }).length, 'gel sans empreinte du classpath : le manifeste fait foi');
  assert.ok(ec(bon, {}).length, 'aucune référence : non authentifié'); assert.ok(ec({ ...bon, jar_sha256: undefined }).length, 'identité incomplète');
  // cache d'un monde normalisé : même arbre, mais normalisé par un autre classpath, ou sans identité enregistrée → refait
  const c = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-cache-')); fs.writeFileSync(path.join(c, 'a.dat'), 'x'); const releve = path.join(c, '.mccb-cache.json'), poser = (o) => fs.writeFileSync(releve, JSON.stringify({ fichiers: releverArbre(c), ...o }));
  poser({ environnement: bon.environnement }); assert.equal(cacheReutilisable(c, releve, bon.environnement), true); assert.equal(cacheReutilisable(c, releve, lire({ alterer: 'datafixerupper' }).environnement), false, 'avant : clé = 8 caractères du jar, cache repris');
  poser({}); assert.equal(cacheReutilisable(c, releve, bon.environnement), false, 'cache sans identité'); fs.rmSync(c, { recursive: true, force: true });
});

// ── R115-18 : orchestrateur réel, processus SIMULÉS ─────────────────────────────────────────────────
const VERIF = (await import('../../lib/fingerprint.mjs')).scorerIdentity().fingerprint;
const CAMP = await import('../../banc-mutations/campagne.mjs'), { MUTATIONS } = await import('../../banc-mutations/mutations.mjs');
test('R115-18 : campagnes — échec, interruption, manque, doublon, résultat périmé ou d’une autre définition, reprise ; dénominateur attendu et code de sortie', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-banc-')), faux = path.join(d, 'faux.mjs'), url = (f) => pathToFileURL(path.join(TOOLS, 'banc-mutations', f)).href;
  fs.writeFileSync(faux, `import fs from 'node:fs'; const a=(n)=>{const i=process.argv.indexOf('--'+n);return i>0?process.argv[i+1]:null};
const { MUTATIONS } = await import(${JSON.stringify(url('mutations.mjs'))}), { empreinteMutation } = await import(${JSON.stringify(url('campagne.mjs'))});
const ids=a('seulement').split(','), f=a('resultats'), S=process.env.SCENARIO||''; if(ids[0]==='__aucune__'){ if(S==='preparation')process.exit(1); fs.writeFileSync(f,'[]'); process.exit(0); }
const un=(id,o={})=>{const m=MUTATIONS.find((x)=>x.id===id),det=['detectee','faux-echec'].includes(m.attendu),S='W/'+((m.familles||['x'])[0])+'/1',dd=det?(m.niveaux||[m.jambe==='retour'?'roundtrip':'direct']).map((L)=>({cle:S+'|'+((m.aspects||['x'])[0])+'|'+L,nature:'perte',lieu:m.globale?'global':'cible'})):[];return {id,attendu:m.attendu,obtenu:m.attendu,conforme:true,monde:m.monde,conv:m.conv.replace('03-conversions-',''),jambe:m.jambe,neutralite:{violations:0,attestation:true},detections:dd.length,detectees:dd,cibles_visees:[S],devenus_ne:m.attendu==='non-evaluee'?1:0,...(m.attendu==='non-evaluee'?{ne_visees:[{cle:S+'|x|'+(m.jambe==='retour'?'roundtrip':'direct'),raison:'x'}]}:{}),campagne:a('campagne'),definition:empreinteMutation(m),verificateur:process.env.MCCB_VERIF_SIMULE,...o}}; /* (R118, R115-18) ligne au format des preuves énumérées */
let l=ids.map((x)=>un(x)); const cible=ids.includes(process.env.VISE);
if(S==='echec')process.exit(7); if(S==='interruption'&&cible)process.kill(process.pid,'SIGKILL');
if(cible){ if(S==='manque')l=l.filter((x)=>x.id!==process.env.VISE); if(S==='doublon')l.push(un(process.env.VISE)); if(S==='perime')l=l.map((x)=>x.id===process.env.VISE?{...x,campagne:'ancienne'}:x);
 if(S==='definition')l=l.map((x)=>x.id===process.env.VISE?{...x,definition:'autre'}:x); if(S==='etranger')l.push(un('T1')); if(S==='non-conforme')l=l.map((x)=>x.id===process.env.VISE?{...x,obtenu:'invisible',conforme:false}:x);
 if(S==='erreur')l=l.map((x)=>x.id===process.env.VISE?{...x,obtenu:'erreur',conforme:false}:x); if(S==='illisible'){fs.writeFileSync(f,'{');process.exit(0)} }
fs.writeFileSync(f,JSON.stringify(l)); process.exitCode=l.some((x)=>x.obtenu==='erreur')?3:l.some((x)=>!x.conforme)?1:0;`);
  const sortie = path.join(d, 's'); fs.mkdirSync(sortie);
  // reliquats d'anciennes campagnes, au format et aux noms de l'ancien orchestrateur : ils ne doivent jamais compléter celle-ci
  for (const f of ['lot-0.json', 'lot-1.json', 'resultats-lot-0.json', 'resultats-lot-1.json', 'resultats.json']) fs.writeFileSync(path.join(sortie, f), JSON.stringify([{ id: 'N29', obtenu: 'detectee', attendu: 'detectee', conforme: true }, { id: 'P04', obtenu: 'detectee', attendu: 'detectee', conforme: true }]));
  const lancer = (scenario, plus = ['--seulement', 'N29,P04']) => { const r = spawnSync(process.execPath, [path.join(TOOLS, 'banc-mutations', 'banc-parallele.mjs'), '--n', '2', '--sortie', sortie, ...plus], { encoding: 'utf8', env: { ...process.env, MCCB_VERIF_SIMULE: VERIF, MCCB_BANC_SIMULE: faux, SCENARIO: scenario, VISE: 'P04' } });
    const dossier = /dossier : (.+)/.exec(r.stdout)?.[1]?.trim(); return { code: r.status, txt: r.stdout + r.stderr, dossier, bilan: dossier ? JSON.parse(fs.readFileSync(path.join(dossier, 'bilan.json'), 'utf8')) : null }; };
  const bon = lancer('nominal'); assert.equal(bon.code, 0, bon.txt); assert.deepEqual([bon.bilan.attendues, bon.bilan.obtenues, bon.bilan.conformes, bon.bilan.execution, bon.bilan.qualifiee, bon.bilan.portee], [2, 2, 2, true, false, 'ciblée'], 'ciblée : jamais une qualification');
  const refus = { echec: 0, interruption: 1, manque: 1, perime: 1, definition: 1, doublon: 2, etranger: 2, illisible: 1, erreur: 2 };
  for (const [s, obtenues] of Object.entries(refus)) { const r = lancer(s); assert.equal(r.code, 3, `${s} : ${r.txt}`); assert.deepEqual([r.bilan.attendues, r.bilan.obtenues, r.bilan.execution, r.bilan.qualifiee], [2, obtenues, false, false], `${s} — dénominateur attendu, jamais celui des résultats`); if (s !== 'erreur') assert.match(r.txt, /NON QUALIFIABLE/, s); }
  assert.equal(lancer('preparation').code, 3); assert.equal(lancer('nominal', ['--seulement', 'INCONNUE']).code, 3);
  const nc = lancer('non-conforme'); assert.equal(nc.code, 1); assert.deepEqual([nc.bilan.execution, nc.bilan.non_conformes], [true, ['P04']]);
  // reprise : campagne complète, puis relance ciblée d'une mutation
  const entiere = lancer('nominal', []); assert.equal(entiere.code, 0, entiere.txt); assert.deepEqual([entiere.bilan.attendues, entiere.bilan.qualifiee], [MUTATIONS.length, true]);
  const reprise = lancer('nominal', ['--seulement', 'P04', '--reprise', entiere.dossier]); assert.equal(reprise.code, 0, reprise.txt); assert.deepEqual([reprise.bilan.attendues, reprise.bilan.reprises, reprise.bilan.obtenues], [MUTATIONS.length, MUTATIONS.length - 1, MUTATIONS.length]);
  const rate = lancer('echec', ['--seulement', 'P04', '--reprise', entiere.dossier]); assert.equal(rate.code, 3, 'un ancien résultat ne supplée pas un échec actuel'); assert.equal(rate.bilan.obtenues, MUTATIONS.length - 1);
  assert.equal(lancer('nominal', ['--seulement', 'P04', '--reprise', bon.dossier]).code, 3, 'campagne ciblée : elle n’a pas les autres mutations');
  const m = JSON.parse(fs.readFileSync(path.join(entiere.dossier, 'manifeste.json'), 'utf8')); m.references.verificateur = 'autre'; fs.writeFileSync(path.join(entiere.dossier, 'manifeste.json'), JSON.stringify(m));
  const incompatible = lancer('nominal', ['--seulement', 'P04', '--reprise', entiere.dossier]); assert.equal(incompatible.code, 3); assert.match(incompatible.txt, /REPRISE REFUSÉE[\s\S]*références différentes/);
  fs.rmSync(d, { recursive: true, force: true });
});
test('R115-18 : manifeste — la définition (code compris) fait partie de l’identité ; doublon refusé', () => {
  const a = { id: 'X', attendu: 'detectee', appliquer: () => 1 }; assert.notEqual(CAMP.empreinteMutation(a), CAMP.empreinteMutation({ ...a, appliquer: () => 2 })); assert.notEqual(CAMP.empreinteMutation(a), CAMP.empreinteMutation({ ...a, attendu: 'invisible' }));
  assert.throws(() => CAMP.manifeste({ mutations: [a, a], toutes: [a, a], references: {} }), /double/); assert.equal(new Set(MUTATIONS.map((m) => m.id)).size, MUTATIONS.length);
});
