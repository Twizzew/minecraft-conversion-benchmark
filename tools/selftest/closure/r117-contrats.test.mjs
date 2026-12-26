// Mission R117 — CONTRATS COMMUNS (rapport MCCB-R117 : A différences et couverture, B obligations et attestations, C fidélité NBT, D commandes).
// Les matrices du contre-audit R116 (384 transitions, 36 campagnes, 17 encodages, 120 + 14 comparaisons NBT) sont RECONSTRUITES ici d'après les deux comptes
// rendus : le dossier exécutable de l'auditeur (82 fichiers) n'a pas été transmis — ce ne sont pas ses sondes, et aucun résultat n'est présenté comme leur
// rejeu. Attendus écrits par une règle indépendante du code (tables ci-dessous), passés par les vraies fonctions et, quand c'est dit, les vraies familles.
// 15/12 au soir : dossier reçu (MCCB_R116_contre_audit_definitif.zip) ; ses sondes ont été rejouées telles quelles (05-rapports/R117/rejeu-auditeur) et les
// cas restés faux sont fixés avec ses entrées exactes dans r117b-sondes-auditeur.test.mjs.
// Chaque test commence par la cause qu'il ferme (tools/selftest/fautes-r117.mjs y réintroduit une faute par invariant).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, run, view, javaWorld, bedrockWorld, ARBRE_COMMANDES } from './helpers.mjs';
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
import * as W from './mondes-r115.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const imp = (p) => import(`../../${p}`);
const ne = (v) => (!v ? 'absent' : v.evaluated ? v.status : 'NE');
const banc = async (f) => { const avant = process.env.MCCB_PREUVE_EXHAUSTIVE; process.env.MCCB_PREUVE_EXHAUSTIVE = '1'; try { return await f(); } finally { if (avant === undefined) delete process.env.MCCB_PREUVE_EXHAUSTIVE; else process.env.MCCB_PREUVE_EXHAUSTIVE = avant; } };
const L = (n) => { const b = BigInt(n); return { type: 'long', value: [Number(BigInt.asIntN(32, b >> 32n)), Number(BigInt.asIntN(32, b))] }; };
const liste = (type, value) => ({ type: 'list', value: { type, value } });

// ═══════════════ A1 — R115-06 : détection d'une transition démontrée ═══════════════
const ETATS = ['PASS', 'ADAPTED', 'PARTIAL', 'FAIL', 'NE', 'absent', 'UNSUPPORTED', 'NOT_APPLICABLE'];
const SAINS = new Set(['PASS', 'ADAPTED']), PERTES = new Set(['PARTIAL', 'FAIL']), NON_DEMONTRES = new Set(['NE', 'absent', 'UNSUPPORTED', 'NOT_APPLICABLE']);
const verdictDe = (e) => (e === 'absent' ? undefined : e === 'NE' ? { evaluated: false, status: null, reason: 'source-record-unreadable' } : { evaluated: true, status: e, rule: 'r', evidence: e === 'FAIL' ? { judged: 4, wrong: 4 } : e === 'PARTIAL' ? { judged: 4, wrong: 1 } : e === 'PASS' || e === 'ADAPTED' ? { judged: 4, wrong: 0 } : {} });
// six lieux d'une transition au regard de l'obligation : cible (sujet, aspect, jambe visés), autre aspect, autre jambe, sujet hors cible, mutation globale, cible introuvable
const LIEUX = {
  cible: { cle: 's|x|roundtrip', vises: new Set(['s']), aspects: new Set(['x']) }, 'autre-aspect': { cle: 's|y|roundtrip', vises: new Set(['s']), aspects: new Set(['x']) },
  'autre-jambe': { cle: 's|x|direct', vises: new Set(['s']), aspects: new Set(['x']) }, 'hors-cible': { cle: 't|x|roundtrip', vises: new Set(['s']), aspects: new Set(['x']) },
  globale: { cle: 's|x|roundtrip', vises: 'global', aspects: null }, introuvable: { cle: 's|x|roundtrip', vises: null, aspects: new Set(['x']) },
};
test('R115-06 / R117 A1 (matrice reconstruite : 8 états × 8 états × 6 lieux = 384) : seule une perte dont l’état initial est démontré, sur la cible, est créditée', async () => {
  const J = await imp('banc-mutations/justesse.mjs'); let n = 0, creditees = 0, indeterminees = 0; const ecarts = [];
  for (const a of ETATS) for (const b of ETATS) for (const [lieu, x] of Object.entries(LIEUX)) {
    n++; const avant = new Map(), apres = new Map(); if (verdictDe(a)) avant.set(x.cle, verdictDe(a)); if (verdictDe(b)) apres.set(x.cle, verdictDe(b));
    const c = J.comparer(avant, apres, ['direct', 'roundtrip'], x.vises, new Set(['s', 't']), x.aspects, null, ['roundtrip']);
    const surCible = lieu === 'cible' || lieu === 'globale';
    const attendu = { detect: surCible && SAINS.has(a) && PERTES.has(b) ? 1 : 0, indet: surCible && NON_DEMONTRES.has(a) && PERTES.has(b) ? 1 : 0, autre: surCible && a === 'PARTIAL' && b === 'FAIL' ? 1 : 0 };
    const obtenu = { detect: c.detect.length, indet: c.indeterminees.length, autre: c.autreMecanisme.length };
    creditees += obtenu.detect; indeterminees += obtenu.indet;
    if (JSON.stringify(attendu) !== JSON.stringify(obtenu)) ecarts.push(`${a} → ${b} (${lieu}) : attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(obtenu)}`);
  }
  assert.equal(n, 384); assert.deepEqual(ecarts, []); assert.deepEqual([creditees, indeterminees], [8, 16], 'R116 créditait aussi les 16 pertes sans état initial démontré');
  // aggravation : seulement si l'obligation originale l'admet
  const x = LIEUX.cible, agg = (ob) => J.comparer(new Map([[x.cle, verdictDe('PARTIAL')]]), new Map([[x.cle, verdictDe('FAIL')]]), ['roundtrip'], x.vises, new Set(['s']), x.aspects, null, ['roundtrip'], ob);
  assert.deepEqual([agg({}).detect.length, agg({ aggravation: true }).detect.length], [0, 1]);
  // couverture effective : témoin PASS dont une unité NON JUGÉE est celle qui change = indéterminé ; unité indépendante non jugée = la preuve sur la cible tient
  const pass = (nj) => ({ evaluated: true, status: 'PASS', rule: 'r', evidence: { compared: 3, not_judged: nj.length, not_compared_count: nj.length, sans_regle_count: nj.length, not_compared: nj } });
  const perdu = (k) => ({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { compared: 3, differing_keys: [k], differing_count: 1, changed: [k], sample: { [k]: [1, 2] }, sample_complet: true } });
  assert.equal(J.couverteAuTemoin(pass(['Fuel']), perdu('Fuel')), null, 'propriété non jugée au témoin');
  // R118 (R115-06, A2/A5) : sans cible DÉCLARÉE, une unité indépendante peut être jugeable sans que la cible le soit — association incertaine, jamais créditée
  assert.equal(J.couverteAuTemoin(pass(['Fuel']), perdu('CookTime')), null, 'cible non déclarée (R117 : true)');
  assert.equal(J.couverteAuTemoin(pass(['Fuel']), perdu('CookTime'), ['CookTime']), true, 'incertitude indépendante : n’annule pas la preuve sur la cible déclarée');
  assert.equal(J.couverteAuTemoin(pass(['Fuel']), perdu('Fuel'), ['Fuel']), null, 'cible déclarée mais non jugée au témoin');
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 3, not_judged: 2 } }, perdu('CookTime')), null, 'non-jugées non nommées : couverture inconnue');
});
test('R115-06 / R117 A1 (chunk supprimé) : erreur déjà présente à la cellule mutée = jamais une perte nouvelle ; cellule juste au témoin = perte', async () => {
  const J = await imp('banc-mutations/justesse.mjs'); const cible = { pos: [0, 99, 0] }, perdu = { evaluated: true, status: 'FAIL', rule: 'r', evidence: { observed: 'chunk-missing' } };
  const complet = (l) => ({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { judged: 100, wrong: l.length, sample: l, sample_complet: true } });
  assert.equal(J.changementAuPoint(complet(['0 99 0 stone -> air']), perdu, cible), false, 'avant : true (erreur préexistante créditée)');
  assert.equal(J.changementAuPoint(complet(['9 9 9 stone -> air']), perdu, cible), true, 'témoin : point juste, perdu avec le chunk');
  assert.equal(J.changementAuPoint({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { judged: 100, wrong: 40, sample: ['9 9 9 a'] } }, perdu, cible), null, 'témoin tronqué : indéterminé');
  const sc = { pos: [0, 16, 0], sous_chunk: [0, 1, 0] }; assert.equal(J.changementAuPoint(complet(['1 16 1 a -> b']), perdu, sc), true, 'sous-chunk : une cellule juste suffit');
});
test('R115-06 / R117 A1 (vraies chaînes) : blocs-entités, inventaires, données persistantes, terrain — témoin démontré crédité, témoin absent ou non jugé jamais', { skip: RAPPORTS }, async () => {
  const J = await imp('banc-mutations/justesse.mjs'); const juger = (a, b, aspect = 'x', ob = {}) => J.comparer(new Map(a ? [[`s|${aspect}|roundtrip`, a]] : []), new Map([[`s|${aspect}|roundtrip`, b]]), ['roundtrip'], new Set(['s']), new Set(['s']), new Set([aspect]), null, ['roundtrip'], ob);
  // blocs-entités (feu de camp, règle interédition) : jambe directe notée comme une jambe ; témoin PASS → mutant PARTIAL
  const src = javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:campfire'), x: T.i(1), y: T.i(2), z: T.i(3), CookingTimes: T.ia([10, 10, 10, 10]) })], blocks: { '1,2,3': { name: 'minecraft:campfire', props: {} } } });
  const feu = async (t) => (await run('block_entity', { source: src, sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ blockEntities: [T.c({ id: T.str('Campfire'), x: T.i(1), y: T.i(2), z: T.i(3), ItemTime1: T.i(t[0]), ItemTime2: T.i(t[1]), ItemTime3: T.i(t[2]), ItemTime4: T.i(t[3]) })] })) })).find((x) => x.res.data).res.data.direct;
  const tFeu = await feu([10, 10, 10, 10]), mFeu = await feu([9, 10, 10, 10]); assert.deepEqual([ne(tFeu), ne(mFeu)], ['PASS', 'PARTIAL']);
  // (R118, R115-06) le témoin a une unité non jugée (`id`) : perte créditée seulement sur la propriété DÉCLARÉE par la mutation (emplacement 0 : `CookingTimes`)
  assert.equal(juger(tFeu, mFeu, 'data', { proprietes: ['CookingTimes'] }).detect.length, 1); assert.deepEqual([juger(tFeu, mFeu, 'data').detect.length, juger(tFeu, mFeu, 'data').indeterminees.length], [0, 1], 'cible non déclarée : indéterminée (R117 : créditée)'); assert.deepEqual([juger(null, mFeu, 'data').detect.length, juger(null, mFeu, 'data').indeterminees.length], [0, 1], 'assertion absente au témoin (avant : créditée)');
  // inventaire (tonneau) : composant d'objet
  const jb = (items) => T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc(items) }), ji = (n) => T.c({ id: T.str('minecraft:paper'), count: T.i(n), Slot: T.b(0) });
  const inv = async (n) => (await run('item_stack', { source: javaWorld({ blockEntities: [jb([ji(3)])] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jb([ji(n)])] })) }))[0].res.count.roundtrip;
  const tInv = await inv(3), mInv = await inv(2); assert.deepEqual([ne(tInv), ne(mInv)], ['PASS', 'FAIL']); assert.equal(juger(tInv, mInv, 'count').detect.length, 1);
  // données persistantes (stockage de commandes) : témoin illisible → indéterminé
  const f = 'data/audit/command_storage.dat', st = (v) => ({ data: T.c({ contents: T.c({ test: T.c({ v: T.i(v) }) }) }) });
  const stock = async (s, t) => { const sub = await W.sujetsDe('world', 'java', s); return (await W.noter('world', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', t) })).find((x) => String(x.s.locator.key).endsWith(f)).res.value.roundtrip; };
  const s0 = await W.mondeJava({ dat: { [f]: st(1) } }), tSt = await stock(s0, await W.mondeJava({ dat: { [f]: st(1) } })), mSt = await stock(s0, await W.mondeJava({ dat: { [f]: st(2) } })), iSt = await stock(s0, await W.mondeJava({ dat: { [f]: W.ILLISIBLE } }));
  assert.deepEqual([ne(tSt), ne(mSt), ne(iSt)], ['PASS', 'FAIL', 'NE']); assert.equal(juger(tSt, mSt).detect.length, 1); assert.deepEqual([juger(iSt, mSt).detect.length, juger(iSt, mSt).indeterminees.length], [0, 1], 'témoin non évalué (avant : crédité)');
  // terrain : vraie région Anvil, perte au point prouvée par la différence de cellules
  const chunk = (fausses) => W.chunkJ([W.sectionJ(0, (i) => (fausses.includes(i) ? 'minecraft:dirt' : 'minecraft:stone'))]);
  const terr = async (fausses) => { const s = await W.mondeJava({ chunks: { [W.OW]: { '0,0': chunk([]) } } }), sub = await W.sujetsDe('terrain', 'java', s); return (await W.noter('terrain', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', await W.mondeJava({ chunks: { [W.OW]: { '0,0': chunk(fausses) } } })) })).find((x) => x.s.locator.chunk).res.blocks.roundtrip; };
  const tT = await banc(() => terr([])), mT = await banc(() => terr([0])), cible = { pos: [0, 0, 0] };
  const cT = J.comparer(new Map([['s|blocks|roundtrip', tT]]), new Map([['s|blocks|roundtrip', mT]]), ['roundtrip'], new Set(['s']), new Set(['s']), null, (_, v, pa) => J.auPoint(J.changementAuPoint(pa, v, cible)), ['roundtrip']);
  assert.deepEqual([ne(tT), ne(mT), cT.detect.length], ['PASS', 'PARTIAL', 1]);
});

// ═══════════════ A2 — R115-17 : neutralité sur les différences élémentaires ═══════════════
test('R115-17 / R117 A2 (feu de camp, vraie famille) : écart déplacé d’un emplacement à l’autre, valeur aggravée — jamais neutres ; même écart neutre', async () => {
  const J = await imp('banc-mutations/justesse.mjs');
  const src = javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:campfire'), x: T.i(1), y: T.i(2), z: T.i(3), CookingTimes: T.ia([10, 10, 10, 10]) })], blocks: { '1,2,3': { name: 'minecraft:campfire', props: {} } } });
  const v = async (t) => (await run('block_entity', { source: src, sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ blockEntities: [T.c({ id: T.str('Campfire'), x: T.i(1), y: T.i(2), z: T.i(3), ItemTime1: T.i(t[0]), ItemTime2: T.i(t[1]), ItemTime3: T.i(t[2]), ItemTime4: T.i(t[3]) })] })) })).find((x) => x.res.data).res.data.direct;
  const A = await v([9, 10, 10, 10]), B = await v([10, 9, 10, 10]), C = await v([1, 10, 10, 10]), M = (x) => new Map([['s|data|direct', x]]);
  assert.deepEqual(Object.keys(A.evidence.sample), ['CookingTimes'], 'emplacement 0 nommé par son unité'); assert.deepEqual(Object.keys(B.evidence.sample), ['CookingTimes#1'], 'avant : CookingTimes#0 (rang de l’écart)');
  assert.ok(J.neutralite(M(A), M(B), ['direct']).length, 'A → B (déplacement) : avant neutre'); assert.ok(J.neutralite(M(A), M(C), ['direct']).length, 'A → C (aggravation à compte égal) : avant neutre');
  assert.deepEqual(J.neutralite(M(A), M(await v([9, 10, 10, 10])), ['direct']), [], 'témoin : même écart, même emplacement');
});
test('R115-17 / R117 A2 (terrain, six erreurs, vraies régions) : extrait limité à cinq = neutralité non démontrée ; preuve exhaustive du banc = déplacement vu ; identique = neutre', { skip: RAPPORTS }, async () => {
  const J = await imp('banc-mutations/justesse.mjs');
  const chunk = (fausses) => W.chunkJ([W.sectionJ(0, (i) => (fausses.includes(i) ? 'minecraft:dirt' : 'minecraft:stone'))]);
  const s = await W.mondeJava({ chunks: { [W.OW]: { '0,0': chunk([]) } } }), sub = await W.sujetsDe('terrain', 'java', s);
  const noter = async (fausses) => (await W.noter('terrain', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', await W.mondeJava({ chunks: { [W.OW]: { '0,0': chunk(fausses) } } })) })).find((x) => x.s.locator.chunk).res.blocks.roundtrip;
  const A6 = [0, 1, 2, 3, 4, 5], B6 = [0, 1, 2, 3, 4, 300], M = (x) => new Map([['s|blocks|roundtrip', x]]);
  const pa = await noter(A6), pb = await noter(B6); assert.equal(pa.evidence.sample.length, 5);
  assert.deepEqual(J.neutralite(M(pa), M(pb), ['roundtrip']).map((x) => x.quoi), ['preuve non exhaustive : égalité des différences non démontrée'], 'avant : neutre (l.109)');
  const ba = await banc(() => noter(A6)), bb = await banc(() => noter(B6)), bc = await banc(() => noter([...A6].reverse()));
  assert.equal(ba.evidence.exhaustive, true); assert.equal(ba.evidence.sample_exhaustif.n, 6, 'empreinte de toutes les cellules');
  assert.ok(J.neutralite(M(ba), M(bb), ['roundtrip'], undefined, { attestation: true }).length, 'sixième erreur déplacée : vue');
  assert.deepEqual(J.neutralite(M(ba), M(bc), ['roundtrip'], undefined, { attestation: true }), [], 'témoin : mêmes cellules (ensemble canonique)');
  assert.ok(J.neutralite(M(pa), M(pa), ['roundtrip'], undefined, { attestation: true }).length, 'banc : preuve publique non attestée refusée');
});
test('R115-17 / R117 A2 (formes canoniques) : permutation neutre ; valeur, classe ou unité changées à compte égal refusées ; exception déclarée seule admise', async () => {
  const J = await imp('banc-mutations/justesse.mjs'); const P = (e) => ({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: e }), M = (v) => new Map([['s|x|direct', v]]);
  const base = { judged: 3, differing_count: 2, differing_keys: ['a', 'b'], changed: ['a', 'b'], key_detail: { a: 'MINOR' }, sample: { a: [1, 2], b: [3, 4] }, sample_complet: true };
  assert.deepEqual(J.neutralite(M(P(base)), M(P({ ...base, differing_keys: ['b', 'a'], changed: ['b', 'a'], sample: { b: [3, 4], a: [1, 2] } })), ['direct']), [], 'permutation légitime');
  for (const [nom, e] of [['valeur', { sample: { a: [1, 9], b: [3, 4] } }], ['classe', { key_detail: { a: 'TECHNICAL' } }], ['propriété', { differing_keys: ['a', 'c'], changed: ['a', 'c'], sample: { a: [1, 2], c: [3, 4] } }], ['ordre des valeurs', { sample: { a: [2, 1], b: [3, 4] } }]]) assert.ok(J.neutralite(M(P(base)), M(P({ ...base, ...e })), ['direct']).length, nom);
  const ne1 = { evaluated: false, status: null, reason: 'prevu' }; assert.deepEqual(J.neutralite(M(P(base)), M(ne1), ['direct'], (k, a, b) => b?.reason === 'prevu'), [], 'non-évaluation déclarée par la mutation');
  assert.ok(J.neutralite(M(P(base)), M(ne1), ['direct']).length, 'sans déclaration : refusée');
});
test('R115-17 / R117 A2 (douze familles, mode banc) : listes et valeurs entières, attestées ; notation publique inchangée (extraits)', async () => {
  const { cap, collecteur } = await imp('lib/preuve.mjs'), { r } = await imp('lib/status.mjs'); const l = Array.from({ length: 30 }, (_, i) => i);
  assert.equal(cap(l, 12).length, 12); assert.equal(r('FAIL', 'x', { a: 1 }).evidence.exhaustive, undefined, 'public : pas d’attestation');
  await banc(async () => { assert.equal(cap(l, 12).length, 30); assert.equal(cap('x'.repeat(500), 300).length, 500); assert.equal(r('FAIL', 'x', { a: 'v' }).evidence.exhaustive, true); assert.equal(r('FAIL', 'x', { a: 1 }).evidence.exhaustive, false, '(R118, R115-17) nombre non classé : jamais attesté'); assert.equal(r('PASS', 'x', { a: 1 }).evidence.exhaustive, undefined); const c = collecteur(5); for (const x of l) c.add(x); assert.deepEqual([c.length, c.attestation().sample_exhaustif.n], [5, 30]); });
  const c = collecteur(5); for (const x of l) c.add(x); assert.deepEqual(c.attestation(), {}, 'public : extrait tronqué jamais attesté'); const d = collecteur(5); d.add(1); assert.deepEqual(d.attestation(), { sample_complet: true });
  // producteurs : aucune troncature littérale restante dans les familles et les bibliothèques qui fabriquent des preuves de différences
  for (const f of ['families/block_entity.mjs', 'families/entity.mjs', 'families/entity_extra.mjs', 'families/item_stack.mjs', 'families/player.mjs', 'families/scoreboard.mjs', 'families/structure.mjs', 'families/donnees.mjs', 'families/world.mjs', 'families/terrain.mjs', 'families/custom_dimension.mjs', 'families/block.mjs', 'lib/cross-data.mjs', 'lib/details-objet.mjs', 'lib/slots.mjs']) {
    const src = fs.readFileSync(path.join(REPO, 'tools', f), 'utf8').split('\n').filter((x) => !/^\s*\/\//.test(x)).join('\n');
    const reste = (src.match(/\.slice\(0, *\d+\)/g) || []).length - (f === 'families/terrain.mjs' ? 1 : 0); // (terrain : message d'erreur de lecture, pas une preuve de différence)
    assert.equal(reste, 0, `${f} : troncature non contractuelle`); assert.doesNotMatch(src, /\.length < (MAX|\d+)\) \w+\.push\(/, `${f} : échantillon borné à la main`);
  }
});

// ═══════════════ A3 — R115-07 : ensembles d'unités, cardinalités, univers, encodages ═══════════════
test('R115-07 / R117 A3 (17 configurations reconstruites) : univers identifié, unités uniques, cardinalités bornées, encodages compatibles — ou refus déclaré, jamais une exception', async () => {
  const U = await imp('lib/unites.mjs'), { incoherences } = await imp('lib/couverture.mjs');
  const CAS = [
    ['univers nommé, tout jugé', { u: 'c', n: 4 }, true], ['exclusions encodées', { u: 'c', n: 4, x: 'r:1' }, true], ['exclusions nommées', { u: 'k', n: 4, x: ['a'] }, true], ['unités jugées nommées', { u: 'r', j: ['a', 'b'] }, true],
    ['univers de taille inconnue', { u: 'c', n: null, x: ['s 1'] }, true], ['exclusions non identifiées (dit)', { u: 'c', n: 4, x: null }, true], ['encodage compressé', { u: 'c', n: 5000, x: U.encoder(Array.from({ length: 300 }, (_, i) => i * 3)) }, true],
    ['univers sans identifiant', { n: 4 }, false], ['identifiant vide', { u: ' ', n: 4 }, false], ['unité répétée dans l’encodage', { u: 'c', n: 4, x: 'r:1.0' }, false], ['plages chevauchantes', { u: 'c', n: 9, x: 'r:1-2.0' }, false],
    ['3 jugées + 8 exclues pour 4', { u: 'c', n: 4, x: Array.from({ length: 8 }, (_, i) => `u${i}`) }, false], ['exclusions encodées au-delà de l’univers', { u: 'c', n: 4, x: 'r:0-7' }, false], ['formes mêlées', { u: 'c', j: ['a'], n: 1 }, false],
    ['champ inconnu', { u: 'c', n: 4, y: 1 }, false], ['exclusions d’un type inconnu', { u: 'c', n: 4, x: 7 }, false], ['encodage illisible', { u: 'c', n: 4, x: 'r:zz-' }, false],
  ];
  assert.equal(CAS.length, 17);
  for (const [nom, e, ok] of CAS) { let pb; assert.doesNotThrow(() => { pb = U.defautsUnites(e); }, nom); assert.equal(!pb.length, ok, `${nom} : ${pb.join(' ; ')}`); }
  // cardinalité dérivée des preuves validées : jamais 3 + 8 pour 4 dans une notation
  assert.ok(incoherences({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 3, not_judged: 8, unites: { u: 'c', n: 4, x: Array.from({ length: 8 }, (_, i) => `u${i}`) } } }).length);
  // encodages chacun valides mais incompatibles : déclarés non comparables, sans exception (avant : TypeError)
  let c; assert.doesNotThrow(() => { c = U.comparerUnites([{ u: 'c', n: 4, x: ['a'] }, { u: 'c', n: 4, x: 'r:1' }]); }); assert.deepEqual([c.etat, c.communes], ['univers-differents', null]);
  // anciens témoins (X01, R115-03) : intersections exactes inchangées
  assert.deepEqual(U.comparerUnites([{ u: 'c', n: 10, x: U.encoder([1, 2]) }, { u: 'c', n: 10, x: U.encoder([2, 3]) }]), { etat: 'differentes', communes: 7, total: 10 });
  assert.deepEqual(U.comparerUnites([{ u: 'c', n: 10, x: U.encoder([1, 2]) }, { u: 'c', n: 10, x: U.encoder([1, 2]) }]), { etat: 'identiques', communes: 8, total: 10 });
  assert.deepEqual(U.comparerUnites([{ u: 'r', j: ['a', 'b'] }, { u: 'r', j: ['a', 'c'] }]), { etat: 'differentes', communes: 1, total: 3 });
  assert.deepEqual(U.decoder(U.encoder([1, 2, 3, 7, 9, 10])), [[1, 3], [7, 7], [9, 10]], 'encodage canonique relu');
});

// ═══════════════ B1 — R115-18 : obligations, exécution, reprise, agrégation ═══════════════
test('R115-18 / R117 B1 (36 configurations reconstruites : 3 obligations × 6 résultats × exécution/reprise) : conformité dérivée de l’obligation originale et des preuves', async () => {
  const B = await imp('banc-mutations/campagne.mjs'); const refs = { verificateur: 'v' };
  const MUT = { detectee: { id: 'd', attendu: 'detectee', appliquer: () => 1 }, 'sans-ecart': { id: 'n', attendu: 'sans-ecart', appliquer: () => 2 }, 'non-evaluee': { id: 'e', attendu: 'non-evaluee', appliquer: () => 3 } };
  // (R118, R115-18) preuves au format ÉNUMÉRÉ : détections nommées et situées, non-évaluations avec leur motif, neutralité attestée exhaustive
  const preuves = { detectee: { obtenu: 'detectee', detections: 1, detectees: [{ cle: 's|x|direct', nature: 'perte', lieu: 'cible' }], cibles_visees: ['s'] }, 'sans-ecart': { obtenu: 'sans-ecart', detections: 0, detectees: [], neutralite: { violations: 0, exemples: [], attestation: true } }, 'non-evaluee': { obtenu: 'non-evaluee', detections: 0, devenus_ne: 1, cibles_visees: ['s'], ne_visees: [{ cle: 's|x|direct', raison: 'r' }], neutralite: { violations: 0, exemples: [], attestation: true } } };
  const autre = { detectee: 'sans-ecart', 'sans-ecart': 'detectee', 'non-evaluee': 'detectee' };
  const VARIANTES = {
    'preuves conformes': (o) => ({ ...preuves[o], conforme: true }),
    'obligation redéfinie par le résultat': (o) => ({ ...preuves[autre[o]], attendu: autre[o], conforme: true }),
    'preuve nulle déclarée conforme': (o) => ({ ...preuves[o], ...(o === 'detectee' ? { detections: 0 } : o === 'sans-ecart' ? { neutralite: { violations: 2, exemples: [] } } : { devenus_ne: 0 }), conforme: true }),
    'non conforme déclarée non conforme': () => ({ obtenu: 'invisible', detections: 0, conforme: false }),
    'conforme déclarée non conforme': (o) => ({ ...preuves[o], conforme: false }),
    'preuve absente ou mal formée': (o) => ({ ...preuves[o], ...(o === 'detectee' ? { detections: -1 } : { neutralite: undefined }), conforme: true }),
  };
  // règle indépendante : qualifiée si et seulement si les preuves établissent l'obligation ORIGINALE ; exécutée (sans contradiction) si le résultat ne contredit ni l'obligation ni ses preuves
  const ATTENDU = { 'preuves conformes': [true, true], 'obligation redéfinie par le résultat': [false, false], 'preuve nulle déclarée conforme': [false, false], 'non conforme déclarée non conforme': [true, false], 'conforme déclarée non conforme': [false, false], 'preuve absente ou mal formée': [false, false] };
  let n = 0; const ecarts = [];
  for (const o of Object.keys(MUT)) for (const [nom, f] of Object.entries(VARIANTES)) for (const mode of ['execution', 'reprise']) {
    n++; const m = MUT[o], ancien = B.manifeste({ mutations: [m], toutes: [m], references: refs }), man = B.manifeste({ mutations: [m], toutes: [m], references: refs });
    const ligne = (campagne) => ({ id: m.id, attendu: m.attendu, campagne, definition: B.empreinteMutation(m), verificateur: 'v', ...f(o) });
    let bilan;
    if (mode === 'execution') { const l = ligne(man.id); bilan = B.reunir(man, [{ ids: [m.id], code: B.conformiteDe(l, man.attendues[0].obligation) ? 0 : 1, signal: null, resultats: [l] }]).bilan; }
    else { const rp = B.reprendre(man, ancien, [ligne(ancien.id)], [m.id]); bilan = B.reunir(man, [], rp.resultats).bilan; }
    const obtenu = [bilan.execution, bilan.qualifiee]; if (JSON.stringify(obtenu) !== JSON.stringify(ATTENDU[nom])) ecarts.push(`${o} / ${nom} / ${mode} : attendu ${ATTENDU[nom]}, obtenu ${obtenu}`);
  }
  assert.equal(n, 36); assert.deepEqual(ecarts, []);
  // l'obligation est structurée et figée dans le manifeste ; une reprise dont l'obligation a changé est refusée
  const man = B.manifeste({ mutations: [MUT.detectee], toutes: [MUT.detectee], references: refs }); assert.deepEqual([man.attendues[0].obligation.attendu, man.attendues[0].obligation.niveaux], ['detectee', ['direct']]);
  const ancien = { ...man, id: 'x', attendues: [{ ...man.attendues[0], obligation: { ...man.attendues[0].obligation, aggravation: true } }] };
  assert.ok(B.reprendre(man, ancien, [{ id: 'd', attendu: 'detectee', campagne: 'x', definition: man.attendues[0].definition, verificateur: 'v', ...preuves.detectee, conforme: true }], ['d']).problemes.some((p) => /obligation différente/.test(p)));
  // une ligne reprise passée directement à l'agrégation est revalidée (provenance, obligation, preuves) — jamais admise sur sa seule présence
  assert.equal(B.reunir(man, [], [{ id: 'd', attendu: 'detectee', campagne: 'x', repris_de: 'x', definition: man.attendues[0].definition, verificateur: 'v', obtenu: 'detectee', detections: 0, conforme: true }]).bilan.qualifiee, false);
  assert.equal(B.reunir(man, [], [{ id: 'd', attendu: 'detectee', campagne: 'x', repris_de: 'x', definition: man.attendues[0].definition, verificateur: 'v', ...preuves.detectee, conforme: true }]).bilan.qualifiee, true, 'témoin : reprise valide');
  for (const [nom, alt] of [['autre définition', { definition: 'autre' }], ['autre vérificateur', { verificateur: 'w' }], ['sans provenance d’origine', { repris_de: undefined }], ['provenance contraire', { campagne: 'y' }]]) assert.equal(B.reunir(man, [], [{ id: 'd', attendu: 'detectee', campagne: 'x', repris_de: 'x', definition: man.attendues[0].definition, verificateur: 'v', ...preuves.detectee, conforme: true, ...alt }]).bilan.qualifiee, false, `reprise : ${nom}`);
});

// ═══════════════ B2 — R116-01, Q01 : porte de fin et voies de publication ═══════════════
const rendreTap = (l) => (l || []).map((t, i) => (t.etat === 'sauté' ? `ok ${i + 1} - ${t.nom} # SKIP ${t.motif ?? ''}` : t.etat === 'réussi' ? `ok ${i + 1} - ${t.nom}` : `not ok ${i + 1} - ${t.nom}\n  ---\n  code: 'ERR_ASSERTION'\n  ...`)).join('\n') + '\n';
const shaT = (t) => crypto.createHash('sha256').update(t).digest('hex');
const lieuxDe = (l, F = 'f.test.mjs') => (l || []).map((t) => JSON.stringify({ nom: t.nom, fichier: /^R11/.test(t.nom) ? F : 'autre.test.mjs', etat: t.etat })).join('\n') + '\n'; // (R119, R116-01) fichier de chaque test, relevé par la suite
const nominal = () => { const liste = [{ nom: 'R115-01 : a', etat: 'réussi' }, { nom: 'R115-03 : c', etat: 'réussi' }, { nom: 'z', etat: 'sauté', motif: 'source absente' }], tap = rendreTap(liste);
  return { code: 'c', verificateur: 'v', regles: 'r', contrats: { 'f.test.mjs': '1' }, obligationsHash: 'o', planFautes: 'pf', causes: ['R115-01', 'R115-03'], p0: new Set(['R115-03']), java: [], mondes: ['B01@1.0'], attendues: ['x/B01'], tap, lieux: lieuxDe(liste), idsFautes: ['R115-01#1', 'R115-03#1'], definitionsFautes: { 'R115-01#1': 'd1', 'R115-03#1': 'd2' }, attenduesRegistre: { 'B01@1.0': 7 },
    obligations: { tests: { 'R115-01 : a': 'réussi', 'R115-03 : c': 'réussi', z: { saut: 'source absente' } }, fautes: ['R115-01#1', 'R115-03#1'] },
    suite: { code: 'c', verificateur: 'v', regles: 'r', obligations: 'o', code_inchange: true, sortie: 0, tests: 3, reussis: 2, echecs: 0, sautes: 1, liste, tap_sha256: shaT(tap), lieux_sha256: shaT(lieuxDe(liste)) },
    fautes: { verificateur: 'v', contrats: { 'f.test.mjs': '1' }, plan: 'pf', temoin: { complet: true, tests: 2, sautes: [], par_fichier: { 'f.test.mjs': ['R115-01 : a', 'R115-03 : c'] } }, fautes: [{ id: 'R115-01#1', cause: 'R115-01', definition: 'd1', vue: true, discriminant: true, contrat: 'f.test.mjs', executes: 2, contrats_rouges: ['R115-01 : a'], tests: [{ nom: 'R115-01 : a', etat: 'échec', assertion: true }, { nom: 'R115-03 : c', etat: 'réussi', assertion: false }] }, { id: 'R115-03#1', cause: 'R115-03', definition: 'd2', vue: true, discriminant: true, contrat: 'f.test.mjs', executes: 2, contrats_rouges: ['R115-03 : c'], tests: [{ nom: 'R115-03 : c', etat: 'échec', assertion: true }, { nom: 'R115-01 : a', etat: 'réussi', assertion: false }] }] }, // (R118, R116-01) issues entières, rattachées au témoin par fichier
    suivi: { causes: [{ id: 'R115-01', statut: 'RÉSOLU', gravite: 'P1' }, { id: 'R115-03', statut: 'RÉSOLU', gravite: 'P0' }] },
    registres: { 'B01@1.0': { contenu: 'k' } }, identites: { 'B01@1.0': { verificateur: 'v', registre: 'k', ecarts: 0, attendues: 7, statuts: { PASS: 5, NE: 2 }, non_evalues: { m: 2 } } }, cellules: { 'x/B01': { verificateur: 'v', regles: 'r', mode: 'dev', convertisseur: 'x', problemes: [] } } }; };
test('R116-01 / R117 B2 : la porte rejuge les preuves BRUTES — TAP, issues de chaque faute, définition des fautes, partition des identités recalculée, contrats sautés', async () => {
  const { juger } = await imp('selftest/porte-r115.mjs');
  assert.deepEqual([juger(nominal()).code, juger(nominal()).etat], [0, 'PRÊTE AU CONTRE-AUDIT']);
  const cas = {
    'TAP falsifié (liste réécrite, empreinte gardée)': [2, (p) => { p.suite.liste[0].etat = 'réussi'; p.tap = p.tap.replace('ok 1 - R115-01 : a', 'not ok 1 - R115-01 : a'); }],
    'liste contraire au TAP authentifié': [2, (p) => { p.suite.liste[1].nom = 'R115-03 : autre'; }], 'TAP absent': [1, (p) => { p.tap = null; }],
    'faute déclarée discriminante, issue = exception': [2, (p) => { p.fautes.fautes[0].tests[0].assertion = false; }], 'faute déclarée vue, aucun test rouge': [2, (p) => { p.fautes.fautes[1].tests[0].etat = 'réussi'; }],
    'faute vue sans issues brutes': [2, (p) => { delete p.fautes.fautes[0].tests; }], 'définition de faute ≠ plan courant': [2, (p) => { p.fautes.fautes[0].definition = 'autre'; }], 'faute du plan hors des obligations': [1, (p) => { p.idsFautes.push('R115-01#2'); }],
    'identité : attendues ≠ registre': [2, (p) => { p.attenduesRegistre['B01@1.0'] = 9; }], 'identité : NE ≠ motifs': [2, (p) => { p.identites['B01@1.0'].non_evalues = { m: 1 }; }], 'identité : écarts sous-déclarés': [2, (p) => { p.identites['B01@1.0'].statuts = { PASS: 4, FAIL: 1, NE: 2 }; }],
    'identité : couverture non rapportée': [2, (p) => { delete p.identites['B01@1.0'].non_evalues; }], 'cause résolue avec un contrat admis en saut': [1, (p) => { p.obligations.tests['R115-03 : d'] = { saut: 'x' }; p.suite.liste.push({ nom: 'R115-03 : d', etat: 'sauté', motif: 'x' }); p.suite.tests++; p.suite.sautes++; p.tap = rendreTap(p.suite.liste); p.suite.tap_sha256 = shaT(p.tap); }],
    'contrat de cause hors obligations': [1, (p) => { p.suite.liste.push({ nom: 'R115-01 : nouveau', etat: 'réussi' }); p.suite.tests++; p.suite.reussis++; p.tap = rendreTap(p.suite.liste); p.suite.tap_sha256 = shaT(p.tap); }],
  };
  for (const [nom, [code, f]] of Object.entries(cas)) { const p = nominal(); f(p); if (p.suite?.liste && p.lieux !== null) { const T = new Set(Object.values(p.fautes?.temoin?.par_fichier || {}).flat()); p.lieux = p.suite.liste.map((t) => JSON.stringify({ nom: t.nom, fichier: T.has(t.nom) ? 'f.test.mjs' : 'autre.test.mjs', etat: t.etat })).join('\n') + '\n'; p.suite.lieux_sha256 = shaT(p.lieux); } /* (R119) relevé des fichiers concordant avec la liste altérée : chaque cas garde son invariant */ assert.equal(juger(p).code, code, `${nom} : ${JSON.stringify(juger(p)).slice(0, 300)}`); }
  const { jugerFaute } = await imp('selftest/fautes-r115.mjs'); assert.deepEqual(jugerFaute('R115-01', [{ nom: 'R115-01 : a', etat: 'sauté' }, { nom: 'R115-03 : x', etat: 'échec', assertion: true }]), { vue: false, discriminant: false, executes: 2 }, 'saut ou test d’une autre cause : jamais une détection');
});
test('Q01 / R117 B2 : la voie historique n’est jamais choisie par omission de métadonnées — demandée, marquée ; notation courante amputée refusée même dépouillée', async () => {
  const V = await imp('lib/verif-notation.mjs'), { scorerIdentity } = await imp('lib/fingerprint.mjs'); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-r117-q01-')), d = 'probe_B01@1.0_b2j', fx = path.join(base, 'fx.jsonl.gz');
  try {
    const ids = ['B01@1.0/world/000001', 'B01@1.0/world/000002'], sujets = ids.map((id, k) => ({ id, family: 'world', locator: { key: `k${k}` }, expected: { value: String(k) }, aspects: { value: { direct: 'x', roundtrip: 'x' } } }));
    fs.writeFileSync(fx, zlib.gzipSync(Buffer.from([{ world: 'B01@1.0', source_edition: 'bedrock', java_reference: {} }, ...sujets].map((x) => JSON.stringify(x)).join('\n') + '\n')));
    const ligne = (id, courante) => ({ id, family: 'world', aspects: { value: { direct: { evaluated: true, status: 'PASS', rule: 'x', ...(courante ? { evidence: { judged: 1, unites: { u: 'cles-de-la-source', n: 1 } } } : {}) }, behavior: { evaluated: false, status: null, reason: 'n' }, roundtrip: { evaluated: true, status: 'PASS', rule: 'x' } } } });
    const reel = (await imp('lib/fixtures-io.mjs')).readFixtures('B01@1.0').content_sha256; // (la table --dev confronte au registre B01 du disque)
    const cellule = (nom, { garde, courante, scorer = null, metas = false }) => { const dest = path.join(base, nom, 'local', d); fs.mkdirSync(dest, { recursive: true }); const rows = ids.slice(0, garde).map((id) => ligne(id, courante)), data = zlib.gzipSync(rows.map((x) => JSON.stringify(x)).join('\n') + '\n'), rc = V.recompter(rows);
      fs.writeFileSync(path.join(dest, 'results.jsonl.gz'), data); const fxb = fs.readFileSync(fx), cont = sha(zlib.gunzipSync(fxb));
      fs.writeFileSync(path.join(dest, 'summary.json'), JSON.stringify({ world: 'B01@1.0', converter: 'local', direct_run: d, roundtrip_run: `${d}2b`, families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(data), subjects: rows.length }, fixtures: { file: fx, file_sha256: sha(fxb), content_sha256: courante || scorer ? cont : reel }, summary: Object.entries(rc.compteurs).map(([k, c]) => { const [family, aspect, level] = k.split('|'); return { family, aspect, level, counts: Object.fromEntries(Object.entries(c).filter(([s]) => s !== 'not_evaluated')), not_evaluated: c.not_evaluated }; }), ...(scorer ? { scorer: { fingerprint: scorer }, ruleset: { fingerprint: 'r' } } : {}), ...(metas ? { couverture_interne: rc.couverture } : {}) }));
      return path.join(base, nom); };
    const table = (racine, ...plus) => spawnSync(process.execPath, [path.join(REPO, 'tools', 'results', 'table-v13.mjs'), '--dev', '--dir', racine, '--worlds', 'B01@1.0', '--builds', 'Witness=local/probe_', ...plus], { cwd: REPO, encoding: 'utf8' });
    // notation COURANTE amputée d'un sujet, dépouillée de ses métadonnées (couverture, oracle) : avant, lue par l'ancienne voie et acceptée
    const depouillee = cellule('dep', { garde: 1, courante: true }); const t1 = table(depouillee); assert.equal(t1.status, 1); assert.match(t1.stderr, /notation courante refusée par le validateur commun/, 'lignes au format courant : validateur commun');
    const t2 = table(depouillee, '--historique'); assert.equal(t2.status, 1, 'voie historique demandée : une notation courante reste soumise au validateur commun');
    const actuelle = cellule('act', { garde: 1, courante: false, scorer: scorerIdentity().fingerprint }); assert.match(table(actuelle, '--historique', '--legacy-unfingerprinted').stderr, /notation courante refusée/, 'empreinte du vérificateur actuel : notation courante');
    // vraie lecture historique (aucun trait courant) : refusée par omission, acceptée seulement sur demande et marquée sans valeur de qualification
    const hist = cellule('hist', { garde: 2, courante: false }); const t3 = table(hist); assert.equal(t3.status, 1); assert.match(t3.stderr, /jamais choisi par omission/);
    const t4 = table(hist, '--legacy-unfingerprinted'); assert.equal(t4.status, 0, t4.stderr); assert.match(t4.stderr, /LECTURE HISTORIQUE/);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// ═══════════════ C — K01/C21 : fidélité NBT des données libres ═══════════════
const PAIRES = [
  ['byte', T.b(1), T.b(1), true], ['short', T.s(1), T.s(1), true], ['int', T.i(1), T.i(1), true], ['long', L(1), L(1), true], ['float', T.f(1.5), T.f(1.5), true], ['double', T.d(1.5), T.d(1.5), true], ['chaîne', T.str('1'), T.str('1'), true], ['liste d’int', liste('int', [1, 2]), liste('int', [1, 2]), true],
  ['byte → short', T.b(1), T.s(1), false], ['byte → int', T.b(1), T.i(1), false], ['int → float', T.i(1), T.f(1), false], ['float → double', T.f(1.5), T.d(1.5), false], ['long → chaîne', L(1), T.str('1'), false],
  ['liste de longs → chaînes', liste('long', [L(1).value, L(2).value]), liste('string', ['1', '2']), false], ['liste de bytes → ints', liste('byte', [1, 2]), liste('int', [1, 2]), false], ['liste de floats → doubles', T.lf([1.5]), T.ld([1.5]), false],
  ['tableau typé → liste', T.ia([1, 2]), liste('int', [1, 2]), false], ['composé vide → liste vide', T.c({}), liste('int', []), false], ['longs au-delà de 2^53', L(2n ** 53n), L(2n ** 53n + 1n), false], ['zéro négatif → zéro', T.d(-0), T.d(0), false],
];
const niche = (v, prof) => { let x = T.c({ v }); for (let k = prof - 1; k >= 0; k--) x = T.c({ [`n${k}`]: x }); return x; };
test('K01 / R117 C (120 comparaisons reconstruites : 20 paires × 2 éditions × 3 profondeurs) : binaire → lecteur → registre → notation, types scalaires et d’éléments gardés', async () => {
  let n = 0; const ecarts = [], f = 'data/audit/command_storage.dat';
  for (const [nom, a, b, egal] of PAIRES) for (const prof of [0, 1, 2]) {
    // Java : stockage de commandes (données libres d'un fichier de données sauvegardées)
    { n++; const s = await W.mondeJava({ dat: { [f]: { data: T.c({ contents: T.c({ test: niche(a, prof) }) }) } } }), t = await W.mondeJava({ dat: { [f]: { data: T.c({ contents: T.c({ test: niche(b, prof) }) }) } } });
      const sub = await W.sujetsDe('world', 'java', s); const v = (await W.noter('world', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', t) })).find((x) => String(x.s.locator.key).endsWith(f))?.res.value.roundtrip;
      if (!v || (ne(v) === 'PASS') !== egal) ecarts.push(`java ${nom} profondeur ${prof} : ${ne(v)}`); }
    // Bedrock : enregistrement nommé sans règle, restitué tel quel au retour
    { n++; const s = W.mondeBedrock({ nommes: { AuditRecord: niche(a, prof).value } }), t = W.mondeBedrock({ nommes: { AuditRecord: niche(b, prof).value } });
      const sub = await W.sujetsDe('donnees', 'bedrock', s); const v = (await W.noter('donnees', sub, { source: { edition: 'bedrock', world: s }, retour: await W.vue('bedrock', t) })).find((x) => x.s.locator.key === 'AuditRecord')?.res.record.roundtrip;
      if (!v || (ne(v) === 'PASS') !== egal) ecarts.push(`bedrock ${nom} profondeur ${prof} : ${ne(v)}`); }
  }
  assert.equal(n, 120); assert.deepEqual(ecarts, []);
});
test('K01 / R117 C (projection et forme fidèle) : une projection ne décide jamais seule ; contextes du jeu inchangés (largeur ignorée, défauts connus) ; flottants particuliers', async () => {
  const N = await imp('lib/nbt.mjs'); const c = (v) => T.c({ x: v });
  for (const [, a, b, egal] of PAIRES) { assert.equal(N.semanticLibre(c(a)) === N.semanticLibre(c(b)), egal, 'projection libre'); assert.equal(N.gameRead(N.snbt(c(a)), { libre: true }) === N.gameRead(N.snbt(c(b)), { libre: true }), egal, 'forme fidèle libre'); }
  // custom_data par son nom, `data` d'une entité Java (marqueur) : libres ; clé `data` d'une STRUCTURE du jeu (coffre-fort Bedrock, bloc de structure) : vides gardés, largeur sans effet
  const cd = (v) => T.c({ 'minecraft:custom_data': T.c({ v }) }); assert.notEqual(N.semantic(cd(T.b(1))), N.semantic(cd(T.s(1))));
  assert.notEqual(N.gameRead('{"data":{"v":1b}}', { root: 'java-entity' }), N.gameRead('{"data":{"v":1s}}', { root: 'java-entity' }), 'marqueur Java');
  assert.equal(N.semantic(T.c({ data: T.c({ resumes: T.s(0) }) })), N.semantic(T.c({ data: T.c({ resumes: T.i(0) }) })), 'coffre-fort Bedrock : structure du jeu (largeur sans effet)');
  assert.equal(N.semantic(T.c({ data: T.i(1) })), N.semantic(T.c({ data: T.s(1) }))); assert.notEqual(N.semantic(T.c({ data: T.c({ q: T.c({}) }) })), N.semantic(T.c({ data: T.c({}) })), 'vides gardés (R116)');
  assert.equal(N.gameRead(N.snbt(c(T.b(1)))), N.gameRead(N.snbt(c(T.s(1)))), 'contexte du jeu (règle 2) : largeur sans effet'); assert.equal(N.semantic(c(L(1))), N.semantic(c(T.str('1'))), 'projection ordinaire inchangée (recherche de candidats seulement)');
  assert.notEqual(N.semanticLibre(c(T.d(NaN))), N.semanticLibre(c(T.d(Infinity))), 'NaN ≠ infini (avant : null des deux côtés)'); assert.notEqual(N.semanticLibre(c(T.f(-0))), N.semanticLibre(c(T.f(0))));
  assert.equal(N.snbt(T.d(-0)), '-0.0d'); assert.equal(N.gameRead('{"x":-0.0d}'), N.gameRead('{"x":0.0d}'), 'contexte du jeu : -0 et 0 restent une même valeur lue');
  assert.equal(N.semanticLibre(c(T.str('\u0001l:1'))) === N.semanticLibre(c(L(1))), false, 'chaîne qui imiterait un scalaire typé : échappée');
  assert.deepEqual(['\u0001b:1', '\u0001l:9007199254740993', '\u0001S:\u0001x', 'y'].map(N.valeurLibre), [1, 9007199254740992, '\u0001x', 'y']);
  // équivalences démontrées gardées dans leur contexte (R116 : hide_tooltip ; défauts d'objets) — pas dans les données libres
  assert.equal(N.gameRead('{"components":{"minecraft:tooltip_display":{"hide_tooltip":0b}},"id":"minecraft:paper"}', { root: 'java-item' }), N.gameRead('{"components":{"minecraft:tooltip_display":{}},"id":"minecraft:paper"}', { root: 'java-item' }));
  assert.notEqual(N.gameRead('{"hide_tooltip":0b}', { libre: true }), N.gameRead('{}', { libre: true }), 'même clé dans des données libres : une valeur');
  // (R117, retour des vraies données : WorldSwitch B03, VILLAGE_…_DWELLERS) l'identifiant d'acteur d'un enregistrement de village, typé dans la projection
  // libre, est relu en scalaire avant l'appariement des habitants ; avant : « hors-registre » contre « non-apparié », PASS devenu PARTIAL
  const { sansIds } = await imp('families/donnees.mjs'), rec = (id) => JSON.parse(N.semanticLibre(T.c({ Dwellers: T.lc([T.c({ actors: T.lc([T.c({ ID: L(id), last_saved_pos: T.i(1) })]) })]) })));
  const jeton = (id) => (id === '-42' ? 'acteur:A' : 'acteur:hors-registre');
  assert.deepEqual(N.semanticLibre(T.c({ ID: L(-42) })) === N.semanticLibre(T.c({ ID: T.i(-42) })), false, 'libre : le type de l’identifiant compte');
  assert.deepEqual(sansIds(rec(-42), true, jeton), { Dwellers: [{ actors: [{ ID: 'acteur:A' }] }] }, 'habitant apparié par son identifiant relu');
  assert.deepEqual(sansIds(rec(-43), true, jeton).Dwellers[0].actors[0].ID, 'acteur:hors-registre', 'autre habitant : jamais apparié à tort');
});
test('K01 / R117 C (14 comparaisons reconstruites : 7 conversions × coffre / inventaire de joueur) : la différence de type est NOMMÉE, jamais PASS ni technique ; objet imbriqué', async () => {
  const CONV = PAIRES.filter(([, , , egal]) => !egal).slice(0, 7); assert.equal(CONV.length, 7);
  const ji = (v) => T.c({ id: T.str('minecraft:paper'), count: T.i(1), Slot: T.b(0), components: T.c({ 'minecraft:custom_data': T.c({ v }) }) }), jb = (items) => T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc(items) });
  const lvl = (item) => ({ Player: T.c({ Pos: T.ld([0, 64, 0]), Dimension: T.str('minecraft:overworld'), playerGameType: T.i(0), Inventory: T.lc([item]) }) });
  let n = 0; const ecarts = [];
  for (const [nom, a, b] of CONV) {
    n++; const c = await run('item_stack', { source: javaWorld({ blockEntities: [jb([ji(a)])] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jb([ji(b)])] })) });
    const v = c[0].res['component:minecraft:custom_data'].roundtrip; if (ne(v) !== 'FAIL') ecarts.push(`coffre ${nom} : ${ne(v)}`);
    n++; const s = await W.mondeJava({ level: lvl(ji(a)) }), t = await W.mondeJava({ level: lvl(ji(b)) }), sub = await W.sujetsDe('player', 'java', s);
    const inv = (await W.noter('player', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', t) })).find((x) => x.res.inventory).res.inventory.roundtrip;
    const chemins = inv.evidence?.wrong?.[0]?.differs || []; // (liste : chaque élément nommé, `v[0]`, `v[1]`)
    if (ne(inv) !== 'FAIL' || inv.evidence?.technical_only || inv.evidence?.wrong?.[0]?.technical || !chemins.length || !chemins.every((x) => /^components\.minecraft:custom_data\.v(\[\d+\])?$/.test(x))) ecarts.push(`inventaire ${nom} : ${ne(inv)} ${JSON.stringify(inv.evidence?.wrong?.[0]?.differs)}`);
  }
  assert.equal(n, 14); assert.deepEqual(ecarts, []);
  // témoins positifs : même pile, mêmes types
  const ok = await run('item_stack', { source: javaWorld({ blockEntities: [jb([ji(L(1))])] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jb([ji(L(1))])] })) }); assert.equal(ne(ok[0].res['component:minecraft:custom_data'].roundtrip), 'PASS');
  // objet IMBRIQUÉ (papier dans une boîte de Shulker rangée dans un tonneau) : la forme fidèle descend dans le contenu
  const boite = (v) => T.c({ id: T.str('minecraft:shulker_box'), count: T.i(1), Slot: T.b(0), components: T.c({ 'minecraft:container': T.lc([T.c({ slot: T.i(0), item: T.c({ id: T.str('minecraft:paper'), count: T.i(1), components: T.c({ 'minecraft:custom_data': T.c({ v }) }) }) })]) }) });
  const imb = async (b) => (await run('item_stack', { source: javaWorld({ blockEntities: [jb([boite(L(1))])] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jb([boite(b)])] })) }))[0].res['component:minecraft:container'].roundtrip;
  assert.deepEqual([ne(await imb(L(1))), ne(await imb(T.str('1')))], ['PASS', 'FAIL'], 'long → chaîne dans un objet imbriqué');
});

// ═══════════════ D — R115-14 : applicabilité des options de sélecteur Java ═══════════════
test('R115-14 / R117 D : options inapplicables ou répétées — commande invalide, jamais transposable ; formes voisines valides gardées', { skip: RAPPORTS }, async () => {
  const { analyserCommande } = await imp('lib/commandes.mjs'), { cible } = await imp('lib/arguments-commandes.mjs'); const e = (t) => analyserCommande('java', t);
  const INVALIDES = ['kill @s[limit=1]', 'kill @s[sort=nearest]', 'kill @a[type=cow]', 'kill @p[type=cow]', 'kill @r[type=cow]', 'kill @e[limit=1,limit=2]', 'kill @e[x=1,x=2]', 'kill @e[distance=..1,distance=..2]', 'kill @e[type=cow,type=pig]', 'kill @e[type=cow,type=!pig]', 'kill @e[name=a,name=b]', 'kill @e[gamemode=creative,gamemode=survival]', 'kill @e[team=a,team=!b]', 'kill @e[scores={a=1},scores={b=1}]'];
  const VALIDES = ['kill @e[limit=1]', 'kill @e[sort=nearest,limit=1]', 'kill @e[type=cow]', 'kill @e[type=!cow,type=!pig]', 'kill @e[type=!pig,type=cow]', 'kill @e[name=!a,name=!b]', 'kill @e[tag=a,tag=b]', 'kill @s[type=minecraft:cow]', 'kill @a[gamemode=!creative,gamemode=!survival]', 'kill @e[team=!a,team=!b]'];
  for (const t of INVALIDES) { assert.equal(e(t).syntaxe, 'invalide', t); assert.notEqual(e(t).etat, 'transposable', t); }
  for (const t of VALIDES) assert.notEqual(e(t).syntaxe, 'invalide', t);
  for (const t of ['kill @e[limit=1]', 'kill @e[type=cow]', 'kill @e[tag=a,tag=b]']) assert.equal(e(t).etat, 'transposable', t);
  assert.equal(cible('bedrock', '@s[c=1]', [['c', '1']]), true, 'Bedrock : aucune règle d’applicabilité ajoutée (limite écrite)');
});
