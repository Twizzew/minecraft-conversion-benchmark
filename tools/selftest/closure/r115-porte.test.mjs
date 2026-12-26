// Missions R115/R116, porte de fin — elle ne déclare « prête » que sur des preuves COMPLÈTES, concordantes et produites par la fermeture actuelle.
// R116 (R116-01, T10, U17) : obligations nommées, compteurs confrontés à la liste, sauts au motif exact, fautes vues par assertion, identité jugée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { juger, empreinteCode, lireTap } from '../porte-r115.mjs';
// R117 (R116-01) : la porte relit la sortie BRUTE de la suite (TAP authentifié) et rejuge chaque faute sur les issues brutes de ses tests — le témoin les porte ;
// `signer` régénère la sortie brute de la liste après chaque altération (chaque cas garde son propre invariant ; la falsification du TAP a son contrat R117)
const rendreTap = (l) => (l || []).map((t, i) => (t.etat === 'sauté' ? `ok ${i + 1} - ${t.nom} # SKIP ${t.motif ?? ''}` : t.etat === 'réussi' ? `ok ${i + 1} - ${t.nom}` : `not ok ${i + 1} - ${t.nom}\n  ---\n  code: 'ERR_ASSERTION'\n  ...`)).join('\n') + '\n';
const lieuxDe = (l, F = 'f.test.mjs') => (l || []).map((t) => JSON.stringify({ nom: t.nom, fichier: /^R11/.test(t.nom) ? F : 'autre.test.mjs', etat: t.etat })).join('\n') + '\n'; // (R119, R116-01) fichier de chaque test, relevé par la suite
const signer = (p) => { if (p.suite) { p.tap = rendreTap(p.suite.liste); p.suite.tap_sha256 = crypto.createHash('sha256').update(p.tap).digest('hex'); if (p.lieux !== null) { p.lieux = lieuxDe(p.suite.liste); p.suite.lieux_sha256 = crypto.createHash('sha256').update(p.lieux).digest('hex'); } } return p; };
// (R118, R116-01) issues ENTIÈRES de chaque faute (le test rouge d'abord), rattachées au témoin par fichier de contrats
const NOMS_T = ['R115-01 : a', 'R115-01 : b', 'R115-03 : c'], rouge = (nom) => [nom, ...NOMS_T.filter((x) => x !== nom)].map((x) => ({ nom: x, etat: x === nom ? 'échec' : 'réussi', assertion: x === nom })), att = (nom) => ({ contrat: 'f.test.mjs', executes: NOMS_T.length, contrats_rouges: [nom] });
const nominal = () => signer({ code: 'c', verificateur: 'v', regles: 'r', contrats: { 'f.test.mjs': '1' }, obligationsHash: 'o', planFautes: 'pf', causes: ['R115-01', 'R115-03'], p0: new Set(['R115-03']), java: [], mondes: ['B01@1.0'], attendues: ['x/B01'],
  obligations: { tests: { 'R115-01 : a': 'réussi', 'R115-01 : b': 'réussi', 'R115-03 : c': 'réussi', z: { saut: 'source absente' } }, fautes: ['R115-01#1', 'R115-03#1'] },
  suite: { code: 'c', verificateur: 'v', regles: 'r', obligations: 'o', code_inchange: true, sortie: 0, tests: 4, reussis: 3, echecs: 0, sautes: 1, liste: [{ nom: 'R115-01 : a', etat: 'réussi' }, { nom: 'R115-01 : b', etat: 'réussi' }, { nom: 'R115-03 : c', etat: 'réussi' }, { nom: 'z', etat: 'sauté', motif: 'source absente' }] },
  fautes: { verificateur: 'v', contrats: { 'f.test.mjs': '1' }, plan: 'pf', temoin: { complet: true, tests: 3, sautes: [], par_fichier: { 'f.test.mjs': NOMS_T } }, fautes: [{ id: 'R115-01#1', cause: 'R115-01', definition: 'd1', vue: true, discriminant: true, ...att('R115-01 : a'), tests: rouge('R115-01 : a') }, { id: 'R115-03#1', cause: 'R115-03', definition: 'd2', vue: true, discriminant: true, ...att('R115-03 : c'), tests: rouge('R115-03 : c') }] },
  suivi: { causes: [{ id: 'R115-01', statut: 'RÉSOLU', gravite: 'P1' }, { id: 'R115-03', statut: 'RÉSOLU', gravite: 'P0' }] },
  registres: { 'B01@1.0': { contenu: 'k' } }, identites: { 'B01@1.0': { verificateur: 'v', registre: 'k', ecarts: 0, attendues: 7, statuts: { PASS: 5, NE: 2 }, non_evalues: { motif: 2 } } }, cellules: { 'x/B01': { verificateur: 'v', regles: 'r', mode: 'dev', convertisseur: 'x', problemes: [] } } });
test('R116-01 : porte de fin — preuve absente, partielle, périmée ou contraire : jamais « prête » ; témoin complet avec NE légitimes : prête', () => {
  assert.deepEqual([juger(nominal()).code, juger(nominal()).etat], [0, 'PRÊTE AU CONTRE-AUDIT'], 'NE prévus de l’identité acceptés');
  const cas = {
    'manifeste d’obligations absent': [1, (p) => { p.obligations = null; }], 'suite absente': [1, (p) => { p.suite = null; }], 'suite d’une autre fermeture': [1, (p) => { p.suite.code = 'x'; }], 'suite d’autres règles': [1, (p) => { p.suite.regles = 'x'; }],
    'suite incomplète (T10)': [1, (p) => { p.suite.liste.splice(1, 1); p.suite.tests = 3; p.suite.reussis = 2; }], 'compteurs contraires à la liste (T10)': [2, (p) => { p.suite.reussis = 2; }], 'code de sortie contraire': [2, (p) => { p.suite.sortie = 1; }],
    'contrat obligatoire sauté (T10)': [2, (p) => { p.suite.liste[1].etat = 'sauté'; p.suite.liste[1].motif = 'source absente'; p.suite.reussis = 2; p.suite.sautes = 2; }], 'saut d’un autre motif': [2, (p) => { p.suite.liste[3].motif = 'autre'; }], 'test en double': [2, (p) => { p.suite.liste.push(p.suite.liste[0]); p.suite.tests = 5; p.suite.reussis = 4; }],
    'faute omise (T10)': [1, (p) => { p.fautes.fautes.pop(); }], 'faute sans définition ni assertion (T10)': [2, (p) => { p.fautes.fautes[0] = { id: 'R115-01#1', cause: 'R115-01', vue: true }; }], 'faute vue par une exception': [2, (p) => { p.fautes.fautes[0].discriminant = false; p.fautes.fautes[0].tests[0].assertion = false; }], // (R117) issue brute et résumé concordants : rejugée, toujours refusée
    'plan de fautes différent': [1, (p) => { p.fautes.plan = 'x'; }], 'témoin des fautes rouge': [2, (p) => { p.fautes.temoin.complet = false; }],
    'identité sans compteur d’écarts (T10)': [2, (p) => { delete p.identites['B01@1.0'].ecarts; }], 'identité tout NE (T10)': [2, (p) => { p.identites['B01@1.0'].statuts = { NE: 7 }; p.identites['B01@1.0'].non_evalues = { motif: 7 }; }], 'identité incomplète': [2, (p) => { p.identites['B01@1.0'].statuts = { PASS: 3 }; }], 'monde différent de lui-même': [2, (p) => { p.identites['B01@1.0'].ecarts = 1; }],
    'registres absents (T10)': [2, (p) => { p.registres = {}; p.identites = {}; }], 'cellule d’un autre convertisseur': [2, (p) => { p.cellules['x/B01'].convertisseur = 'y'; }], 'cellule absente': [1, (p) => { p.cellules = {}; }],
    'cause bloquée (P0)': [1, (p) => { p.suivi.causes[1].statut = 'BLOQUÉ'; }], 'résolue sans contrat obligatoire': [1, (p) => { p.obligations.tests = { z: { saut: 'source absente' } }; }], // (R118) suite inchangée : les contrats existent, aucun n'est obligatoire 'blocage déclaré': [1, (p) => { p.suivi.blocages = ['témoin absent']; }], 'jeu Java altéré': [2, (p) => { p.java = ['x']; }],
  };
  for (const [nom, [code, f]] of Object.entries(cas)) { const p = nominal(); f(p); signer(p); const r = juger(p); assert.equal(r.code, code, `${nom} : ${JSON.stringify(r).slice(0, 400)}`); }
});
test('R116-01 (U17) : la fermeture de la suite couvre l’environnement qui change un verdict ; la lecture TAP distingue assertion et exception', () => {
  const v = process.env.MCCB_NBT_PRISMARINE; delete process.env.MCCB_NBT_PRISMARINE; const a = empreinteCode(); process.env.MCCB_NBT_PRISMARINE = '1'; const b = empreinteCode(); if (v === undefined) delete process.env.MCCB_NBT_PRISMARINE; else process.env.MCCB_NBT_PRISMARINE = v;
  assert.notEqual(a, b, 'avant : même empreinte de code');
  const t = lireTap("not ok 1 - R115-01 : a\n  ---\n  code: 'ERR_ASSERTION'\n  ...\nnot ok 2 - R115-01 : b\n  ---\n  code: 'ERR_MODULE_NOT_FOUND'\n  ...\nok 3 - c # SKIP absent\n");
  assert.deepEqual(t.map((x) => [x.etat, x.assertion ?? null, x.motif ?? null]), [['échec', true, null], ['échec', false, null], ['sauté', null, 'absent']]);
});
