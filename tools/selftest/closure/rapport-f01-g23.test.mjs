// Rapport consolidé F01–F22 / G01–G23 (13/12/2026) : un contre-exemple qui passait à tort (ou échouait à tort) et un témoin conforme par
// référence. Les attendus sont ceux du comportement décrit par le rapport ou mesuré dans le jeu, jamais ceux de l'ancien code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { T, view, javaWorld, bedrockWorld, evalSubjects, ARBRE_COMMANDES } from './helpers.mjs';
import { prismarine } from '../../lib/nbt.mjs';
import * as det from '../../lib/details-objet.mjs';
import { compareByPosition, itemDiff, technicalOnly } from '../../lib/slots.mjs';

const RAPPORT_BLOCS = fs.existsSync(path.join(process.env.MCCB_JAVA_REPORTS || '', 'blocks.json'));
const J = (id, components = {}, count = 1) => ({ id, count, components });
const B = (Name, tag, Damage = 0, Count = 1) => ({ Name, Count, Damage, ...(tag ? { tag } : {}) });

// ── objets ─────────────────────────────────────────────────────────────────────────────────────
test('G02 : deux flèches à effets différents chargées dans une arbalète ne sont plus la même donnée', () => {
  const arba = (potion) => det.detailsDe('java', J('minecraft:crossbow', { 'minecraft:charged_projectiles': [J('minecraft:tipped_arrow', { 'minecraft:potion_contents': { potion } })] }))['minecraft:charged_projectiles'];
  assert.notDeepEqual(arba('minecraft:poison'), arba('minecraft:healing'), 'avant : [{id: tipped_arrow, count: 1}] des deux côtés');
  const b = (Damage) => det.detailsDe('bedrock', B('minecraft:crossbow', { chargedItem: { Name: 'minecraft:arrow', Count: 1, Damage } }))['minecraft:charged_projectiles'];
  assert.equal(det.comparerDetail('java', 'minecraft:charged_projectiles', arba('minecraft:poison'), b(26)).ok, true, 'témoin : même effet (poison = 25, +1 sur la flèche)');
  assert.equal(det.comparerDetail('java', 'minecraft:charged_projectiles', arba('minecraft:poison'), b(22)).ok, false);
  // Multitir : trois entrées Java = une pile Bedrock de 3 (natif B02)
  const trois = det.detailsDe('java', J('minecraft:crossbow', { 'minecraft:charged_projectiles': [J('minecraft:arrow'), J('minecraft:arrow'), J('minecraft:arrow')] }))['minecraft:charged_projectiles'];
  assert.equal(det.comparerDetail('java', 'minecraft:charged_projectiles', trois, det.detailsDe('bedrock', B('minecraft:crossbow', { chargedItem: { Name: 'minecraft:arrow', Count: 3, Damage: 0 } }))['minecraft:charged_projectiles']).ok, true);
});
test('G02 : effets personnalisés = incompatibilité déclarée ; composant sans règle = compté non jugé', () => {
  const p = det.detailsDe('java', J('minecraft:potion', { 'minecraft:potion_contents': { potion: 'minecraft:water', custom_effects: [{ id: 'minecraft:speed', duration: 99 }], custom_color: 1 } }));
  assert.equal(p['minecraft:potion_contents'], 'water');
  assert.ok(det.comparerDetail('java', 'mccb:potion_personnalisee', p['mccb:potion_personnalisee'], undefined).incompatible);
  const x = det.ecartsDetails('java', J('minecraft:stick', { 'minecraft:attribute_modifiers': [{ type: 'x' }] }), B('minecraft:stick'));
  assert.equal(x.incompatibles.length, 1, 'avant : composant jeté en silence (R128-15 : sans porteur, compté)'); assert.equal(x.ecarts.length, 0);
});
test('G03 : le non jugé et l’écart certain se propagent à travers une boîte', () => {
  const boite = (it) => det.detailsDe('java', J('minecraft:white_shulker_box', { 'minecraft:container': [{ slot: 0, item: it }] }))['minecraft:container'];
  const bb = (tag, Count = 1, Name = 'minecraft:stick') => det.detailsDe('bedrock', B('minecraft:white_shulker_box', { Items: [{ Name, Count, Damage: 0, Slot: 0, ...(tag ? { tag } : {}) }] }))['minecraft:container'];
  const cmp = (a, b) => det.comparerDetail('java', 'minecraft:container', a, b);
  const att = boite(J('minecraft:stick', { 'minecraft:can_break': { blocks: 'minecraft:oak_door', state: { open: 'true' } } }));
  const c = cmp(att, bb({ CanDestroy: ['minecraft:wooden_door'] }));
  assert.equal(c.ok, true); assert.ok(c.nonJuge, 'avant : ok sans réserve → PASS');
  assert.equal(cmp(att, bb({ CanDestroy: ['minecraft:wooden_door'] }, 2)).ok, false, 'nombre différent : écart certain malgré le non jugé');
  assert.ok(cmp(boite(J('minecraft:filled_map', { 'minecraft:map_id': 3 })), bb({ map_uuid: '9' }, 1, 'minecraft:filled_map')).nonJuge, 'carte rangée sans correspondance établie');
  assert.equal(cmp(boite(J('minecraft:stick')), bb(null)).nonJuge, undefined, 'témoin');
});
test('G04 : détails non jugés d’un objet tenu — comptés, jamais un PASS', () => {
  const juge = (comp) => det.verdictDetails([det.verdictDetailsTenus('java', [{ slot: 'mainhand', id: 'minecraft:stick', semx: JSON.stringify(J('minecraft:stick', comp)) }], [{ slot: 'mainhand', id: 'minecraft:stick', semantic: JSON.stringify(B('minecraft:stick')) }])], 'x');
  const v = juge({ 'minecraft:can_break': { blocks: '#minecraft:doors' } });
  assert.equal(v.evaluated, false); assert.equal(v.evidence.not_judged, 1);
  assert.equal(juge({}).status, 'PASS', 'témoin : objet ordinaire');
  // contrôle J05 : créature absente dont le seul « détail » est un composant sans règle — pas une perte de détail de plus
  assert.equal(det.aDetailJugeable('java', J('minecraft:stick', { 'minecraft:item_name': 'x' })), false); assert.equal(det.aDetailJugeable('java', J('minecraft:stick', { 'minecraft:custom_name': 'x' })), true);
  const mixte = juge({ 'minecraft:can_break': { blocks: '#minecraft:doors' }, 'minecraft:custom_name': 'Nom' });
  assert.equal(mixte.status, 'FAIL', 'l’écart certain survit au non jugé'); assert.equal(mixte.evidence.not_judged, 1);
});
test('G05 : ajouts symétriques — permission, teinture, décoration… ; valeurs par défaut d’une édition neutres', () => {
  const aj = (it) => det.detailsAjoutes({}, det.detailsDe('bedrock', it));
  assert.deepEqual(aj(B('minecraft:stick', { CanDestroy: ['minecraft:stone'] })), ['minecraft:can_break'], 'avant : []');
  assert.deepEqual(aj(B('minecraft:stick', { CanPlaceOn: ['minecraft:stone'] })), ['minecraft:can_place_on']);
  assert.deepEqual(aj(B('minecraft:leather_boots', { customColor: 0xff0000 })), ['minecraft:dyed_color']);
  for (const x of [B('minecraft:potion', null, 0), B('minecraft:goat_horn', null, 0), B('minecraft:ominous_bottle', null, 0), B('minecraft:leather_boots', { customColor: 0xa06540 })]) assert.deepEqual(aj(x), [], `défaut écrit légitime : ${x.Name}`);
});
test('G06 : une pile modifiée n’est pas aussi une pile en trop ; déplacement et substitution nommés', () => {
  const cmp = (exp, got) => compareByPosition(exp, got.map(([slot, id, count]) => ({ slot, item: { id, count } })), (e) => e.slot, (e, g) => e.id === g.id && e.count === g.count, { exact: true });
  const s = (slot, id, count) => ({ slot, id, count });
  let m = cmp([s(0, 'a', 1)], [[0, 'a', 2]]); assert.deepEqual([m.wrong.length, m.extra.length, m.wrong[0].type], [1, 0, 'quantite'], 'avant : 1 écart + 1 ajout');
  m = cmp([s(0, 'a', 1)], [[5, 'a', 1]]); assert.deepEqual([m.wrong.length, m.extra.length, m.wrong[0].type, m.wrong[0].found_in_slot], [1, 0, 'deplacement', 5]);
  m = cmp([s(0, 'a', 1)], [[0, 'b', 1]]); assert.deepEqual([m.wrong.length, m.extra.length, m.wrong[0].type], [1, 0, 'substitution']);
  m = cmp([s(0, 'a', 1)], [[0, 'b', 1], [5, 'a', 1]]); assert.deepEqual([m.wrong[0].type, m.extra.length], ['deplacement', 1], 'b reste un vrai ajout');
  m = cmp([s(0, 'a', 1), s(1, 'b', 1)], [[0, 'b', 1], [1, 'a', 1]]); assert.deepEqual([m.wrong.length, m.extra.length], [2, 0]);
  m = cmp([s(0, 'a', 1)], [[0, 'a', 1], [1, 'a', 1]]); assert.deepEqual([m.status, m.extra.length], ['PARTIAL', 1], 'duplication : toujours vue');
  assert.equal(cmp([s(0, 'a', 1)], [[0, 'a', 1]]).status, 'PASS');
});
test('G07 : deux épées — association globale, ni vol de la case d’une autre ni premier venu', () => {
  const ep = (slot, n) => ({ slot, id: 'minecraft:iron_sword', count: 1, semx: JSON.stringify(J('minecraft:iron_sword', { 'minecraft:enchantments': { 'minecraft:sharpness': n } })) });
  const eb = (slot, n) => ({ slot, id: 'minecraft:iron_sword', count: 1, semantic: JSON.stringify(B('minecraft:iron_sword', { ench: [{ id: 9, lvl: n }] })) });
  // A (case 0) déplacée en 7 ; B (case 1) restée en 1 : avant, A prenait la pile de B puis B celle de A → 2 écarts inventés
  const v = det.verdictDetailsTenus('java', [ep(0, 5), ep(1, 1)], [eb(1, 1), eb(7, 5)]);
  assert.deepEqual([v.ecarts.length, v.compares, v.apparies], [0, 2, 2]);
  assert.equal(det.verdictDetailsTenus('java', [ep(0, 5)], [eb(0, 1), eb(7, 5)]).ecarts.length, 1, 'la case d’abord : une vraie perte n’est pas masquée par une autre pile');
});
test('F19 : seuls les champs techniques d’une PILE sont retirés, jamais les données libres', async () => {
  const { normePile } = await import('../../families/item_stack.mjs');
  const x = (custom) => ({ Name: 'a', Count: 1, tag: { custom } });
  assert.notDeepEqual(normePile(x({ Block: 'important' })), normePile(x({})), 'avant : identiques');
  assert.notDeepEqual(normePile(x({ l: [{ Count: 0, v: 1 }] })), normePile(x({ l: [] })));
  assert.notDeepEqual(normePile(x({ WasPickedUp: 1 })), normePile(x({})));
  assert.deepEqual(normePile({ Name: 'a', Count: 1, WasPickedUp: 1, Block: { name: 'a' }, tag: { Items: [{ Name: 'b', Count: 1, WasPickedUp: 0 }, { Name: '', Count: 0 }], wasJustBrewed: 1 } }), { Name: 'a', Count: 1, tag: { Items: [{ Name: 'b', Count: 1 }] } }, 'témoin');
  const d = (a, b) => itemDiff(JSON.stringify({ Name: 'a', tag: a }), JSON.stringify({ Name: 'a', tag: b }), { dropBlock: true });
  assert.equal(technicalOnly(d({ custom: { WasPickedUp: 1 } }, { custom: {} })), false);
  assert.equal(d({ custom: { Block: 'x' } }, { custom: {} }).length, 1, 'avant : aucun écart');
  assert.equal(technicalOnly(d({ Items: [{ Name: 'b', WasPickedUp: 1 }] }, { Items: [{ Name: 'b', WasPickedUp: 0 }] })), true, 'témoin');
});
test('G01 : les deux moitiés d’un coffre double partagent UNE décision de permutation', async () => {
  const { cleConteneur, prepare, evaluate } = await import('../../families/item_stack.mjs');
  const suj = (half, pos, autre, slot, id, count) => ({ id: `${half}-${slot}`, family: 'item_stack', locator: { dim: 'minecraft:overworld', pos, slot }, expected: { id, count, targets: [id], container: 'minecraft:chest', pair_half: half, pair_with: autre, components: {}, components_sem: {}, ruled: {} }, aspects: { identity: { direct: 'NE:x', roundtrip: 'EQUAL' }, count: { direct: 'NE:x', roundtrip: 'EQUAL' } } });
  const P = [0, 64, 0], Q = [1, 64, 0];
  // moitié 0 : 1 pile ; moitié 1 : 3 piles. Sortie r1 : seule la pile de la moitié 0 a changé de moitié (incohérent avec une inversion).
  const S = [suj(0, P, Q, 0, 'minecraft:dirt', 1), suj(1, Q, P, 1, 'minecraft:stone', 1), suj(1, Q, P, 2, 'minecraft:stone', 2), suj(1, Q, P, 3, 'minecraft:stone', 3)];
  assert.equal(cleConteneur(S[0]), cleConteneur(S[1]));
  const coffre = (pos, items) => T.c({ id: T.str('minecraft:chest'), x: T.i(pos[0]), y: T.i(pos[1]), z: T.i(pos[2]), Items: T.lc(items.map(([slot, id, n]) => T.c({ Slot: T.b(slot), id: T.str(id), count: T.i(n) }))) });
  // (Java : partenaire de `right` = facing.counterClockWise ; nord → ouest, sud → est)
  const monde = (p, q) => view('java', javaWorld({ blockEntities: [coffre(P, p), coffre(Q, q)], blocks: { [P.join()]: { name: 'minecraft:chest', props: { type: 'right', facing: 'south' } }, [Q.join()]: { name: 'minecraft:chest', props: { type: 'left', facing: 'south' } } } }));
  const juge = async (v) => { const ctx = { sourceEdition: 'java', direct: { world: null }, roundtrip: v }; await prepare(ctx, S); const out = []; for (const s of S) out.push((await evaluate(s, ctx)).identity.roundtrip); return { out, perm: [...ctx._itemPermutation.values()] }; };
  const { chestPair } = await import('../../lib/chest-pairs.mjs');
  assert.deepEqual((await chestPair('java', monde([], []).world, 'minecraft:overworld', P)).half, 0, 'paire lue');
  const r1 = await juge(monde([], [[0, 'minecraft:dirt', 1], [1, 'minecraft:stone', 1], [2, 'minecraft:stone', 2], [3, 'minecraft:stone', 3]]));
  assert.deepEqual(r1.perm, [false], 'une seule décision pour 54 cases (avant : true pour une moitié, false pour l’autre)');
  assert.deepEqual(r1.out.map((x) => x.status), ['FAIL', 'PASS', 'PASS', 'PASS']);
  assert.notEqual(r1.out[0].evidence.cause, 'double-chest-halves-shown-in-other-order');
  const r2 = await juge(monde([[1, 'minecraft:stone', 1], [2, 'minecraft:stone', 2], [3, 'minecraft:stone', 3]], [[0, 'minecraft:dirt', 1]]));
  assert.deepEqual(r2.perm, [true], 'vraie inversion : reconnue pour tout le coffre');
});

// ── cartes, dragon, portails, villages, scores ─────────────────────────────────────────────────
const carte = (id, remplir, plus = {}) => ({ id, scale: 0, x: 0, z: 0, dim: 'minecraft:overworld', colors: Buffer.alloc(16384).map((_, i) => (i < remplir ? 34 : 0)), props: { verrouillee: 0, suivi: 1, suivi_illimite: 0 }, bannieres: [], ...plus });
test('F06 : appariement des cartes optimal, équivalentes signalées', async () => {
  const { apparierCartes } = await import('../../families/donnees.mjs');
  // écarts A–X 1, A–Y 1, B–X 1, B–Y 3 (le nombre de pixels remplis sert de distance)
  const m = apparierCartes('java', [carte('A', 2), carte('B', 0)], [carte('X', 1), carte('Y', 3)], true);
  assert.deepEqual([m.get('A').cible.id, m.get('B').cible.id, m.get('A').ecart + m.get('B').ecart], ['Y', 'X', 2], 'avant : A–X (1) puis B–Y (3) = 4');
  assert.deepEqual(apparierCartes('java', [carte('1', 5)], [carte('7', 5), carte('8', 5)], true).get('1').equivalentes, ['8']);
});
test('F11 : image validée avant comparaison', async () => {
  const { apparierCartes } = await import('../../families/donnees.mjs');
  const b = (n) => carte('b', 0, { colors: Buffer.alloc(n), ...(n !== 65536 ? { invalide: `${n} octets` } : {}) });
  assert.equal(apparierCartes('java', [carte('1', 0)], [b(100)], false).get('1').ecart, null, 'avant : 0 pixel différent');
  assert.equal(apparierCartes('java', [carte('1', 0)], [b(65536)], false).get('1').ecart, 0, 'témoin : carte vierge valable');
});
test('F10 : portails de l’End — vide, absente, entamée, pleine (sens Java mesuré)', async () => {
  const { gatewaysDe: g, comparerGateways: c } = await import('../../families/donnees.mjs');
  const pleine = Array.from({ length: 20 }, (_, i) => i);
  assert.deepEqual(g('java', []), g('java', null), 'Java 26.3 : même état en mémoire'); assert.notDeepEqual(g('bedrock', []), g('bedrock', null));
  assert.equal(c(g('java', [3, 7]), g('java', null), true).ecart, true, 'progression perdue');
  assert.ok(c(g('bedrock', []), g('bedrock', null), true).nonJuge, 'avant : PASS');
  assert.ok(c(g('java', pleine), g('java', null), true).nonJuge);
  assert.deepEqual(c(g('bedrock', []), g('bedrock', []), true), { ecart: false, nonJuge: null });
  assert.equal(c(g('bedrock', [3, 7]), g('bedrock', [7, 3]), true).ecart, true); assert.ok(c(g('bedrock', [3, 7]), g('java', [7, 3]), false).nonJuge);
  assert.equal(g('java', [99]).etat, 'illisible');
});
const don = async (expected, donnees) => {
  const d = await import('../../families/donnees.mjs'); const v = view('bedrock', bedrockWorld()); v._donnees = donnees;
  const s = { id: 'x', family: 'donnees', locator: { key: 'k' }, expected, aspects: { record: { direct: 'EQUAL', roundtrip: 'EQUAL' }, ...(expected.kind === 'village_poi' ? { relation: { direct: 'SAME_OWNER', roundtrip: 'SAME_OWNER' } } : {}) } };
  return d.evaluate(s, { sourceEdition: 'bedrock', direct: view('none', null), roundtrip: v, _donneesSujets: [s] });
};
test('F11 : carte verrouillée devenue modifiable', async () => {
  const d = await import('../../families/donnees.mjs'); const v = view('bedrock', bedrockWorld());
  const juge = async (verrouillee) => { v._donnees = { maps: [], paires: new Map([['1', { cible: carte('1', 0, { props: { verrouillee, suivi: null, suivi_illimite: null } }), ecart: 0 }]]) };
    return (await d.evaluate({ id: 'x', locator: { key: 'map_1' }, expected: { kind: 'carte', ...carte('1', 0, { props: { verrouillee: 1, suivi: null, suivi_illimite: null } }) }, aspects: { record: { direct: 'NE:x', roundtrip: 'EQUAL' } } }, { sourceEdition: 'bedrock', direct: view('none', null), roundtrip: v, _donneesCartes: [{ id: '1' }] })).record.roundtrip; };
  assert.equal((await juge(0)).status, 'PARTIAL', 'avant : PASS'); assert.equal((await juge(1)).status, 'PASS');
});
test('F13 : étendue et axe d’une liaison de portail du Nether', async () => {
  const e = { kind: 'portail', dim: 'minecraft:overworld', pos: [1, 2, 3], span: 2, axe: 'x' };
  assert.equal((await don(e, { portails: [{ dim: e.dim, pos: e.pos, span: 15, axe: 'z' }] })).record.roundtrip.status, 'PARTIAL', 'avant : PASS');
  assert.equal((await don(e, { portails: [{ dim: e.dim, pos: e.pos, span: 2, axe: 'x' }] })).record.roundtrip.status, 'PASS');
});
test('F12 : point d’intérêt conservé ≠ réservation conservée', async () => {
  const e = { kind: 'village_poi', dim: 'minecraft:overworld', pos: [1, 2, 3], type_poi: 0, villageois: '123' };
  const x = await don(e, { villagePoi: [{ dim: e.dim, pos: e.pos, type: 0, villageois: '999' }] });
  assert.equal(x.record.roundtrip.status, 'PASS'); assert.equal(x.relation.roundtrip.evaluated, false, 'propriétaire 123 → 999 sans appariement : non évalué (avant : PASS global)');
});
test('donnees : ajouts contrôlés même source vide', async () => {
  const x = async (donnees) => (await don({ kind: 'ajouts', dragon: false }, donnees)).record.roundtrip;
  assert.equal((await x({ maps: [carte('9', 1)], portails: [], dragon: null })).status, 'FAIL');
  assert.equal((await x({ maps: [], portails: [{ dim: 'minecraft:overworld', pos: [0, 0, 0] }], dragon: null })).status, 'FAIL');
  assert.equal((await x({ maps: [], portails: [], dragon: { killed: 0, previously: 0 } })).status, 'PASS');
  // contrôle Chunker B02 : carte perdue revenue à une autre échelle — comptée perdue, pas AUSSI ajoutée
  assert.equal((await x({ maps: [carte('9', 1)], paires: new Map([['1', { cible: null }]]), portails: [], dragon: null })).status, 'PASS');
});
test('F09 : enregistrement illisible ≠ absent, jusqu’au verdict', async () => {
  const { BedrockWorld } = await import('../../lib/bedrock/world.mjs');
  const w = new BedrockWorld('x'); w.named.set('scoreboard', Buffer.from([10, 0, 0, 8, 255])); w.named.set('portals', Buffer.from([10, 0, 0, 9, 9, 9]));
  assert.deepEqual([w.etatNomme('scoreboard').etat, w.etatNomme('absent').etat], ['illisible', 'absent']); assert.equal(w.namedNbt('scoreboard'), null);
  assert.equal(w.lecturesImpossibles().length, 1);
  const sb = { id: 's', family: 'scoreboard', locator: { kind: 'objective', name: 'o' }, expected: { name: 'o', criteria: 'dummy', display: 'o' }, aspects: { presence: { direct: 'EQUAL', roundtrip: 'EQUAL' } } };
  const [{ res }] = await evalSubjects('scoreboard', [sb], { sourceEdition: 'bedrock', roundtrip: view('bedrock', w) });
  assert.equal(res.presence.roundtrip.reason, 'target-scoreboard-unreadable', 'avant : FAIL « no scoreboard »');
  const d = await import('../../families/donnees.mjs');
  const src = await d.enumerate({ source: { edition: 'bedrock', world: w } });
  assert.equal(src.find((s) => s.locator.key === 'portals').aspects.record.roundtrip, 'NE:source-record-unreadable', 'avant : aucun sujet');
});
const sbSujets = (scores) => [{ id: 'a', family: 'scoreboard', locator: { kind: 'additions' }, expected: { objectives: ['o'], scores: scores.length }, aspects: { value: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } }, ...scores.map(([h, v], i) => ({ id: `s${i}`, family: 'scoreboard', locator: { kind: 'score', objective: 'o', holder: h }, expected: { objective: 'o', holder: h, value: v }, aspects: { value: { direct: 'EQUAL', roundtrip: 'EQUAL' } } }))];
const sbBedrock = (lignes) => bedrockWorld({ named: { scoreboard: T.c({ Entries: T.lc(lignes.map(([h, , kind], i) => T.c({ ScoreboardId: T.i(i), IdentityType: T.b(kind === 'player' ? 1 : 3), ...(kind === 'player' ? { PlayerId: T.i(Number(h)) } : { FakePlayerName: T.str(h) }) }))), Objectives: T.lc([T.c({ Name: T.str('o'), Criteria: T.str('dummy'), DisplayName: T.str('o'), Scores: T.lc(lignes.map(([, v], i) => T.c({ ScoreboardId: T.i(i), Score: T.i(v) }))) })]) }) } });
test('F07 : doublon contradictoire objectif / porteur', async () => {
  const j = async (l) => (await evalSubjects('scoreboard', sbSujets([['Alice', 7]]), { sourceEdition: 'bedrock', roundtrip: view('bedrock', sbBedrock(l)) })).map((x) => x.res.value.roundtrip);
  let [a, s] = await j([['Alice', 7], ['Alice', 999]]); assert.equal(s.evaluated, false, 'avant : PASS'); assert.equal(a.evaluated, false, 'avant : PASS');
  [a, s] = await j([['Alice', 8], ['Alice', 999]]); assert.equal(s.status, 'FAIL', 'aucune des deux valeurs : écart certain');
  [a, s] = await j([['Alice', 7]]); assert.deepEqual([a.status, s.status], ['PASS', 'PASS']);
  const { effectifs } = await import('../../families/scoreboard.mjs');
  assert.equal(effectifs('java', [{ objective: 'o', holder: 'Alice', value: 7 }, { objective: 'o', holder: 'Alice', value: 999 }]).lignes[0].value, 999, 'Java : la dernière ligne (mesuré)');
});
test('F08 : identité indéterminée — ni conservation prouvée, ni ajout certain', async () => {
  const j = async (l) => (await evalSubjects('scoreboard', sbSujets([['Alice', 7]]), { sourceEdition: 'java', direct: view('bedrock', sbBedrock(l)) })).map((x) => x.res.value.direct);
  let [a, s] = await j([['12345', 7, 'player']]); assert.equal(s.evaluated, false); assert.equal(a.status, 'PASS', 'avant : FAIL (ajout)'); assert.equal(a.evidence.not_judged, 1);
  [a] = await j([['12345', 7, 'player'], ['678', 7, 'player']]); assert.equal(a.status, 'FAIL', 'une ligne n’explique qu’un porteur');
  [a, s] = await j([['Bob', 7]]); assert.deepEqual([a.status, s.status], ['FAIL', 'FAIL']);
});
test('F05 : admissibilité et jugement de la position d’un joueur — le même critère', async () => {
  const p = await import('../../families/player.mjs');
  const s = { id: 'p', family: 'player', locator: { key: 'player_x', host: false }, expected: { pos: [0, 64, 0], dim: 'minecraft:overworld' }, aspects: { position: { direct: 'NEAR', roundtrip: 'NE:x' } } };
  const juge = async (pos) => { const v = view('java', javaWorld()); v._players = [{ key: 'u', host: false, dim: 'minecraft:overworld', pos }]; p.apparierJoueurs(v, [s]); return (await p.evaluate(s, { sourceEdition: 'bedrock', direct: v, roundtrip: null })).position.direct; };
  assert.equal((await juge([0.5, 65, 0.5])).status, 'PASS', 'avant : joueur « perdu » (distance 1,225)');
  assert.equal((await juge([0.6, 64, 0])).status, 'FAIL');
});

// ── entités, joueurs ───────────────────────────────────────────────────────────────────────────
const Se = (id, x, plus = {}) => ({ id, locator: { dim: 'd', pos: [x, 0, 0] }, expected: { id: 'cow', targets: ['cow'], ...plus } });
const Te = (x, plus = {}) => ({ dim: 'd', facts: { id: 'cow', pos: [x, 0, 0], data: {}, ...plus } });
test('F04 : affectation optimale des entités anonymes ; une identité prouvée n’est jamais échangée', async () => {
  const { match } = await import('../../families/entity.mjs');
  const m = match([Se('A', 0), Se('B', 0.009)], [Te(0.008), Te(0.017)], 'roundtrip', 'java');
  assert.deepEqual([m.get('A').facts.pos[0], m.get('B').facts.pos[0]], [0.008, 0.017], 'deux écarts de 0,008 (avant : B → 0,008 et A → 0,017, hors tolérance)');
  const u = match([Se('A', 0, { uuid: 'ua' }), Se('B', 0.009, { uuid: 'ub' })], [Te(0.017, { uuid: 'ua' }), Te(0.008, { uuid: 'ub' })], 'roundtrip', 'java');
  assert.equal(u.get('A').facts.pos[0], 0.017, 'UUID prouvé : le déplacement reste visible');
  // amas dense (plus de 48) : complet et reproductible
  const n = 120; const d = match(Array.from({ length: n }, (_, i) => Se(`s${String(i).padStart(3, '0')}`, i * 0.01)), Array.from({ length: n }, (_, i) => Te((n - 1 - i) * 0.01 + 0.004)), 'roundtrip', 'java');
  assert.equal(d.size, n); assert.ok([...d].every(([id, t]) => Math.abs(t.facts.pos[0] - Number(id.slice(1)) * 0.01) <= 0.01), 'tous dans la tolérance');
});

// ── commandes ──────────────────────────────────────────────────────────────────────────────────
test('F14 : grammaire officielle — sélecteurs, littéraux, sous-commandes, source incomplète', { skip: !ARBRE_COMMANDES && 'commands.json (26.3) absent' }, async () => {
  const { analyserCommande, transposabilite: tr } = await import('../../lib/commandes.mjs');
  assert.equal(tr('java', 'kill @e[nbt={OnGround:1b}]'), 'indetermine');
  assert.equal(tr('java', 'execute as @e[nbt={OnGround:1b}] run say ok'), 'indetermine', 'avant : transposable');
  assert.equal(tr('java', 'execute as @e[name="foo store bar"] run say ok'), 'transposable', 'avant : incompatible à cause du mot « store »');
  assert.equal(tr('java', 'give'), 'indetermine', 'avant : transposable'); assert.equal(tr('java', 'give @p'), 'indetermine');
  assert.equal(tr('java', 'give @p minecraft:bread 2'), 'transposable', 'témoin');
  assert.equal(tr('java', 'execute as @a run execute at @s run give @p'), 'indetermine', 'commande imbriquée : mêmes critères');
  assert.equal(tr('java', 'execute store result score a b run time query daytime'), 'incompatible');
  assert.equal(tr('java', 'execute if entity @e[tag=run,limit=1] run setblock 1 2 3 stone'), 'transposable');
  assert.equal(tr('java', 'scoreboard players get a b'), 'incompatible'); assert.equal(tr('java', 'kill @e[scores={a=1..3}]'), 'transposable', 'avant : accolade de sélecteur = indéterminé');
  assert.equal(tr('bedrock', 'give @s'), 'indetermine'); assert.equal(tr('bedrock', 'execute @a ~ ~ ~ say x'), 'indetermine', 'forme ancienne');
  assert.equal(tr('bedrock', 'execute as @a[hasitem={item=apple}] run say x'), 'indetermine'); assert.equal(tr('bedrock', 'execute as @a run say x'), 'transposable');
  assert.ok(analyserCommande('java', 'give').raison);
});
test('F15 : ce qu’un PASS de commande affirme est borné ; aucune adaptation possible = non applicable', async () => {
  const { evaluate } = await import('../../families/block_entity.mjs');
  const juge = async (cas, texte) => (await evaluate({ id: 's', family: 'block_entity', declared: { case: cas }, locator: { dim: 'minecraft:overworld', pos: [0, 64, 0] }, expected: { id: 'minecraft:command_block', command: { text: 'x', auto: false, track_output: false } }, aspects: { command: { direct: 'CMD_ADAPTABLE', roundtrip: 'EQUAL' } } },
    { direct: { edition: 'bedrock', world: {}, blockEntityAt: async () => ({ facts: { id: 'CommandBlock', command: { text: texte }, command_version: 38 } }) }, roundtrip: null })).command.direct;
  const ok = await juge('CMD-J-002', 'execute at @e[tag=mccb_j04_002_target,c=1] run setblock ~ ~2 ~ minecraft:emerald_block');
  assert.equal(ok.status, 'PASS'); assert.equal(ok.evidence.niveaux.effet, 'non mesuré'); assert.equal(ok.evidence.not_judged, 1);
  assert.equal((await juge('CMD-J-001', '')).status, 'NOT_APPLICABLE', 'avant : PASS');
  assert.equal((await juge('CMD-J-001', 'execute as @e[tag=mccb_j04_001_target,limit=1] run data merge entity @s {Glowing:1b}')).status, 'NOT_APPLICABLE', 'recopiée et refusée : même incompatibilité que le bloc vidé');
});

// ── blocs-entités ──────────────────────────────────────────────────────────────────────────────
const beB = (id, pos, plus = {}) => T.c({ id: T.str(id), x: T.i(pos[0]), y: T.i(pos[1]), z: T.i(pos[2]), ...plus });
test('G08 : doublons gardés ; Bedrock contradictoire = non évalué, Java = le dernier (mesuré)', async () => {
  const { BedrockWorld } = await import('../../lib/bedrock/world.mjs'); const { JavaWorld } = await import('../../lib/java/world.mjs');
  const w = new BedrockWorld('x'); const P = [0, 64, 0];
  const nbtB = (l) => Buffer.concat(l.map((t) => prismarine.writeUncompressed({ type: 'compound', name: '', value: t.value }, 'little')));
  w.chunkKeys.set('0,0,0', new Map([['49', nbtB([beB('Chest', P), beB('Furnace', P)])]]));
  assert.equal(w.blockEntities(0, 0, 0).doublons.get('0,64,0').length, 2, 'avant : un seul, sans trace');
  const v = view('bedrock', w); const o = await v.blockEntityAt('minecraft:overworld', P); assert.equal(o.variantes.length, 2);
  const { evaluate } = await import('../../families/block_entity.mjs');
  const s = { id: 's', family: 'block_entity', locator: { dim: 'minecraft:overworld', pos: P }, expected: { id: 'Chest', data: {}, sem: {} }, aspects: { presence: { direct: 'NE:x', roundtrip: 'EQUAL' } } };
  assert.equal((await evaluate(s, { sourceEdition: 'bedrock', direct: view('none', null), roundtrip: v })).presence.roundtrip.reason, 'contradictory-duplicate-block-entities');
  const j = new JavaWorld('x'); const m = j.blockEntities(T.c({ block_entities: T.lc([beB('minecraft:chest', P), beB('minecraft:furnace', P)]) }));
  assert.equal(m.get('0,64,0').value.id.value, 'minecraft:furnace'); assert.equal(m.doublons.size, 1);
});
test('G09, G10 : bloc-entité ajouté vu même source vide ; type inconnu compté', async () => {
  const { evaluate, prepare, directAspect } = await import('../../families/block_entity.mjs');
  const s = { id: 'a', family: 'block_entity', locator: { dim: 'minecraft:overworld', ajouts: true }, expected: { chunks: ['0,0'] }, aspects: { added: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
  const juge = async (l) => { const ctx = { sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ blockEntities: l })), roundtrip: null }; await prepare(ctx, [s]); return (await evaluate(s, ctx)).added.direct; };
  assert.equal((await juge([beB('Chest', [1, 2, 3])])).status, 'FAIL', 'avant : aucun sujet');
  const propre = await juge([beB('Bed', [1, 2, 3])]); assert.equal(propre.status, 'PASS', 'écriture propre à Bedrock : pas un ajout fautif'); assert.equal(propre.evidence.not_judged, 1);
  assert.equal((await juge([])).status, 'PASS');
  const p = directAspect('presence', 'PRESENT', { id: 'mod:inconnu' }, { facts: { id: 'Chest' } }, { edition: 'bedrock' });
  assert.deepEqual([p.status, p.evidence.not_judged], ['PASS', 1]);
});

// ── couverture, terrain, dimensions ────────────────────────────────────────────────────────────
test('F16 : unités internes comptées malgré un statut global non évalué', async () => {
  const { noterCouverture } = await import('../../lib/couverture.mjs'); const c = {};
  noterCouverture(c, 'terrain', 'blocks', 'direct', { evaluated: false, reason: 'x', evidence: { judged: 90, not_judged: 10 } });
  assert.deepEqual([c['terrain.blocks.direct'].juges, c['terrain.blocks.direct'].non_juges, c['terrain.blocks.direct'].sujets_non_evalues], [90, 10, 1], 'avant : 0 / 0');
});
test('G12 : exclusion non démontrée = propriété nommée et non jugée, jamais conformité muette', { skip: !RAPPORT_BLOCS && 'blocks.json (26.3) absent' }, async () => {
  const { etatDirect } = await import('../../lib/etats-geyser.mjs');
  const cloche = { name: 'minecraft:bell', props: { attachment: 'floor', facing: 'north', powered: 'false' } };
  const st = (direction) => etatDirect('java', cloche, { name: 'minecraft:bell', states: { attachment: 'standing', direction, toggle_bit: 0 } });
  assert.deepEqual([0, 1, 2, 3].map((x) => st(x).ok), [true, false, true, false], 'R128-27 : orientation mesurée depuis (23/12/2026), donc jugée ; un demi-tour ne se voit pas');
  const pot = (direction) => etatDirect('java', { name: 'minecraft:decorated_pot', props: { cracked: 'false', facing: 'north', waterlogged: 'false' } }, { name: 'minecraft:decorated_pot', states: { direction } });
  const v = [0, 1, 2, 3].map(pot); assert.ok(v.every((x) => x.ok)); assert.equal(v.filter((x) => x.nonJuge?.includes('direction')).length, 3, 'avant : les quatre orientations conformes sans réserve (jugées avec les tessons)');
  assert.ok(etatDirect('bedrock', { name: 'minecraft:oak_stairs', states: { upside_down_bit: 0, weirdo_direction: 0 } }, { name: 'minecraft:oak_stairs', props: { facing: 'east', half: 'bottom', shape: 'straight', waterlogged: 'false' } })?.nonJuge?.includes('shape'));
});
test('G19 : section de biomes ajoutée dans une dimension personnalisée ; `plains` implicite = initialisation du jeu', async () => {
  const { evaluate } = await import('../../families/custom_dimension.mjs');
  const sec = (y, b) => T.c({ Y: T.b(y), biomes: T.c({ palette: T.ls([b]) }) });
  const juge = async (secs) => { const tag = T.c({ sections: T.lc(secs) }); const w = { chunk: async () => tag, sections: () => new Map() }; return (await evaluate({ locator: { dim: 'x:y', chunk: [0, 0] }, expected: { sections: {}, biomes: {} }, aspects: { blocks: { roundtrip: 'EQUAL' }, biomes: { roundtrip: 'EQUAL' } } }, { direct: { world: {} }, roundtrip: { world: w } })).biomes.roundtrip; };
  assert.equal((await juge([sec(0, 'minecraft:desert')])).evidence.sections_ajoutees, 1, 'avant : PASS'); assert.notEqual((await juge([sec(0, 'minecraft:desert')])).status, 'PASS');
  assert.equal((await juge([sec(0, 'minecraft:plains')])).status, 'PASS'); assert.equal((await juge([])).status, 'PASS');
});
test('G20 : dimension personnalisée vide à la source et dimension ajoutée — leurs entités en trop sont jugées', async () => {
  const x = await import('../../families/entity_extra.mjs');
  const src = { edition: 'java', world: { dimensions: () => [{ id: 'minecraft:overworld' }, { id: 'x:vide' }] } };
  const suj = await x.enumerate({ worldId: 'T', source: src, sourceView: { entitiesIndex: async () => [] } });
  assert.ok(suj.some((s) => s.locator.dim === 'x:vide'), 'avant : aucun sujet');
  const cible = (dim) => ({ world: {}, edition: 'java', entitiesIndex: async () => [{ dim, facts: { id: 'minecraft:cow', pos: [0, 0, 0] } }] });
  const juge = async (dim) => Promise.all(suj.map(async (s) => (await x.evaluate(s, { _entitySubjects: [], direct: null, roundtrip: cible(dim) })).extra.roundtrip.status));
  assert.equal((await juge('x:vide')).filter((v) => v === 'FAIL').length, 1); assert.equal((await juge('z:neuve')).filter((v) => v === 'FAIL').length, 1);
});
