// Mission R117 (suite, 15/12 soir) — SONDES ORIGINALES du contre-audit R116 (dossier exécutable reçu : MCCB_R116_contre_audit_definitif.zip, 82 fichiers).
// Ses scripts ont été rejoués tels quels sur une copie isolée (05-rapports/R117/rejeu-auditeur/) ; les cas qui y restaient faux sont fixés ici avec les
// ENTRÉES EXACTES de l'auditeur (finale/transversal.mjs, finale/items.mjs, nouvelles-sondes.mjs V06/V07, complements.mjs V10/V11) et ses valeurs attendues
// (RAPPORT-DEFINITIF.md, F02, F03, F04, K01, R115-14). Chaque test commence par la cause qu'il ferme (fautes-r117.mjs, entrées « R117b »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T, run, view, javaWorld, ARBRE_COMMANDES } from './helpers.mjs';
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const imp = (p) => import(`../../${p}`);
// (R115-14, limite déclarée) les 8 registres courants ; absents (copie jetable du jeu de fautes) → saut DIT, jamais un succès silencieux
import fs from 'node:fs';
const REG_DIR = new URL('../../../fixtures/', import.meta.url), REG_FICHIERS = fs.existsSync(REG_DIR) ? fs.readdirSync(REG_DIR).filter((f) => /-r114\.jsonl\.gz$/.test(f)) : [];
const REGISTRES = REG_FICHIERS.length === 8 ? false : `registres r114 absents (${REG_FICHIERS.length}/8 présents)`;

test('R115-06 / R117b (matrice F02 de l’auditeur, 384 transitions, rappel `()=>true`) : un « sur la cible » sans preuve interne ne crédite ni PARTIAL→FAIL ni FAIL→PARTIAL', async () => {
  const J = await imp('banc-mutations/justesse.mjs'), U = await imp('lib/unites.mjs'), { r, notEvaluated } = await imp('lib/status.mjs');
  const fams = ['block', 'terrain', 'block_entity', 'item_stack', 'entity', 'entity_extra', 'world', 'scoreboard', 'custom_dimension', 'player', 'structure', 'donnees'];
  const states = ['PASS', 'ADAPTED', 'FAIL', 'PARTIAL', 'NE', 'absent', 'UNSUPPORTED', 'NOT_APPLICABLE'];
  const evidence = { observed: 'different', judged: 1, unites: U.unitesNommees('audit', ['a']) };
  const mk = (x) => (x === 'absent' ? undefined : x === 'NE' ? notEvaluated('unknown') : r(x, 'audit', x === 'PASS' || x === 'ADAPTED' ? { judged: 1, unites: U.unitesNommees('audit', ['a']) } : evidence));
  // règle indépendante (RAPPORT-DEFINITIF F02) : seule une unité initialement DÉMONTRÉE juste (PASS, ADAPTED) puis perdue est créditée ; état initial inconnu,
  // absent ou inapplicable = indéterminé ; perte → perte sans preuve interne = jamais créditée.
  const attendu = (a) => (['PASS', 'ADAPTED'].includes(a) ? 'credit' : ['NE', 'absent', 'UNSUPPORTED', 'NOT_APPLICABLE'].includes(a) ? 'indetermine' : 'rien');
  let n = 0;
  for (const situe of [() => true, () => 'cible']) for (const fam of fams) for (const leg of ['direct', 'roundtrip']) for (const a of states) for (const b of ['FAIL', 'PARTIAL']) {
    const k = `${fam}|data|${leg}`, before = mk(a), va = new Map(before ? [[k, before]] : []), vb = new Map([[k, mk(b)]]);
    const res = J.comparer(va, vb, [leg], new Set([fam]), new Set([fam]), new Set(['data']), situe, [leg]);
    const obtenu = res.detect.length ? 'credit' : res.indeterminees.length ? 'indetermine' : 'rien';
    assert.equal(obtenu, attendu(a), `${fam} ${leg} ${a}→${b}`); n++;
  }
  assert.equal(n, 768);
  // témoin positif : une perte NOUVELLE prouvée au point ('nouvelle', ce que `auPoint(changementAuPoint(…))` rend) reste créditée
  const k = 's|data|roundtrip', p = J.comparer(new Map([[k, mk('PARTIAL')]]), new Map([[k, mk('FAIL')]]), ['roundtrip'], new Set(['s']), new Set(['s']), new Set(['data']), () => 'nouvelle', ['roundtrip']);
  assert.equal(p.detect.length, 1, 'perte nouvelle prouvée au point'); assert.equal(J.auPoint(true), 'nouvelle'); assert.equal(J.auPoint(null), null); assert.equal(J.auPoint(false), false);
});

test('R115-17 / R117b (F03 de l’auditeur, `path_collision`) : chemins fidèles injectifs — clé littérale « a.b » et chemin a → b distincts', async () => {
  const N = await imp('lib/nbt.mjs');
  const a = N.snbt(T.c({ 'a.b': T.i(1), a: T.c({ b: T.i(1) }) })), b = N.snbt(T.c({ 'a.b': T.i(2), a: T.c({ b: T.i(2) }) }));
  const p = N.cheminsFideles(a, b); assert.equal(new Set(p).size, 2, JSON.stringify(p)); assert.deepEqual(p.sort(), ['"a.b"', 'a.b'].sort());
  const seul = (o1, o2) => N.cheminsFideles(N.snbt(T.c(o1)), N.snbt(T.c(o2)));
  assert.notDeepEqual(seul({ 'a.b': T.i(1), a: T.c({ b: T.i(1) }) }, { 'a.b': T.i(2), a: T.c({ b: T.i(1) }) }), seul({ 'a.b': T.i(1), a: T.c({ b: T.i(1) }) }, { 'a.b': T.i(1), a: T.c({ b: T.i(2) }) }), 'déplacement visible');
  assert.deepEqual(seul({ x: T.c({ y: T.i(1) }) }, { x: T.c({ y: T.i(2) }) }), ['x.y'], 'clés ordinaires inchangées');
  assert.deepEqual(seul({ 'minecraft:custom_data': T.c({ q: T.i(1) }) }, { 'minecraft:custom_data': T.c({ q: T.i(2) }) }), ['minecraft:custom_data.q']);
});

test('R115-07 / R117b (F04 `coverage_contract`, V06, V10 de l’auditeur) : représentation invalide = défaut dit et nombre inconnu, jamais une exception', async () => {
  const U = await imp('lib/unites.mjs'), C = await imp('lib/couverture.mjs'), J = await imp('banc-mutations/justesse.mjs'), { r } = await imp('lib/status.mjs');
  for (const u of [{ u: 'c', n: 2, x: 12 }, { u: 'c', n: 4, x: 'r:1.0' }, { u: 'c', n: 4, x: 'r:1-1.0-1' }, { u: 'c', n: 4, x: 'r:1-0.0' }, { u: 'c', n: 4, x: 'r:-1' }, { u: 'c', n: 4, x: 'r:!' }]) {
    const t = JSON.stringify(u);
    let n, inc; assert.doesNotThrow(() => { n = U.nombreJuge(u); }, t); assert.equal(n, null, t); assert.ok(U.defautsUnites(u).length, t); assert.notEqual(U.comparerUnites([u, u]).etat, 'identiques', t);
    assert.ok(C.incoherences(r('PARTIAL', 'audit', { judged: 3, not_judged: 1, unites: u })).length, t);
    assert.doesNotThrow(() => { inc = J.etatAvantInconnu({ evaluated: true, status: 'PASS', evidence: { unites: { ...u, u: 'cellules' } } }, { pos: [0, 0, 0] }); }, t); assert.equal(inc, true, t);
  }
  for (const [u, n] of [[{ u: 'c', n: 4, x: 'r:1' }, 3], [{ u: 'c', j: ['a', 'b'] }, 2], [{ u: 'c', n: 4, x: 'r:1-1' }, 2]]) { assert.equal(U.nombreJuge(u), n); assert.deepEqual(U.defautsUnites(u), []); }
});

test('K01 / R117b (`items.mjs` de l’auditeur, 7 couples) : la preuve d’un composant d’objet est lue dans le contexte du verdict — un écart de type seul ne s’affiche jamais en valeurs égales', async () => {
  const L = (v) => ({ type: 'long', value: [0, v] });
  const ji = (v) => T.c({ id: T.str('minecraft:paper'), count: T.i(1), Slot: T.b(0), components: T.c({ 'minecraft:custom_data': T.c({ quest: v }) }) });
  const jb = (item) => T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc([item]) });
  const paires = [['byte-int', T.b(1), T.i(1)], ['int-long', T.i(1), L(1)], ['long-string', L(1), T.str('1')], ['float-double', T.f(1), T.d(1)], ['list-byte-int', { type: 'list', value: { type: 'byte', value: [1, 2] } }, { type: 'list', value: { type: 'int', value: [1, 2] } }], ['control', T.i(1), T.i(1)], ['control-different', T.i(1), T.i(2)]];
  for (const [nom, a, b] of paires) {
    const c = await run('item_stack', { source: javaWorld({ blockEntities: [jb(ji(a))] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jb(ji(b))] })) });
    const v = c[0].res['component:minecraft:custom_data'].roundtrip;
    if (nom === 'control') { assert.equal(v.status, 'PASS', nom); continue; }
    assert.equal(v.status, 'FAIL', nom); assert.notEqual(v.evidence.observed, v.evidence.expected, `${nom} : ${JSON.stringify(v.evidence)}`);
  }
});

test('R115-14 / R117b (V07, V11 de l’auditeur) : option de sélecteur sans « = » — invalide en Java, jamais transposable ; valeur vide « tag= » gardée', { skip: RAPPORTS }, async () => {
  const { analyserCommande } = await imp('lib/commandes.mjs'), { cible } = await imp('lib/arguments-commandes.mjs'); const e = (t) => analyserCommande('java', t);
  for (const t of ['kill @e[tag]', 'kill @e[name]', 'scoreboard players set @a[tag] o 5', 'kill @e[tag=a,name]', 'kill @e[limit=1,limit=2]', 'scoreboard players set @a[limit=1,limit=2] o 5']) { assert.equal(e(t).syntaxe, 'invalide', t); assert.notEqual(e(t).etat, 'transposable', t); }
  for (const t of ['kill @e[tag=]', 'kill @e[tag=foo,tag=bar]', 'kill @e[limit=1]', 'scoreboard players set @a[limit=1] o 5']) { assert.notEqual(e(t).syntaxe, 'invalide', t); }
  assert.equal(e('kill @e[tag=]').etat, 'transposable');
  assert.equal(cible('java', '@e[tag]', [['tag', null]]), false); assert.equal(cible('bedrock', '@e[tag]', [['tag', null]]), null, 'Bedrock : non vérifiée, jamais conforme');
});

test('R115-14 / R117b (limite déclarée, RAPPORT-DEFINITIF « non-exposition maintenue ») : `scores={o=!1}` et objectif répété dans `scores` ne sont pas jugés ; aucune des deux formes dans les 8 registres', { skip: REGISTRES }, async () => {
  const zlib = await import('node:zlib'), dir = REG_DIR, fichiers = REG_FICHIERS;
  let n = 0; const exposees = [];
  for (const f of fichiers) for (const m of zlib.gunzipSync(fs.readFileSync(new URL(f, dir))).toString('utf8').matchAll(/scores=\{([^}]*)\}/g)) {
    n++; const cles = m[1].split(',').map((p) => p.split('=')[0].trim()).filter(Boolean);
    if (/=\s*!/.test(m[1]) || new Set(cles).size !== cles.length) exposees.push(`${f} ${m[0]}`);
  }
  assert.ok(n > 0, 'le balayage voit les options scores du corpus'); assert.deepEqual(exposees, [], 'forme non jugée exposée : la limite ne tient plus, corriger le parseur');
});
