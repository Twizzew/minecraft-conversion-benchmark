// Audit r114 (08/12/2026) — rapport consolidé des 57 constats C1–C23, I1–I34 (05-rapports/SUIVI-CORRECTIONS.md).
// Pour chaque défaut confirmé : le cas minimal qui distinguait le comportement faux, et un témoin correct préservé.
// Tout passe par le code réel du correcteur (lecteurs, familles, tri) ; rien ne dépend d'un convertisseur.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, jItem, bItem, bEmpty, javaWorld, bedrockWorld, view, run, evalSubjects, status, writeJavaPlayer, useSyntheticJavaReports } from './helpers.mjs';

useSyntheticJavaReports(['minecraft:diamond', 'minecraft:emerald', 'minecraft:iron_sword', 'minecraft:oak_planks', 'minecraft:book', 'minecraft:shield', 'minecraft:iron_helmet']);
const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = path.resolve(TOOLS, '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const li = (arr) => ({ type: 'list', value: { type: 'int', value: arr } });

// ── C1 : le banc mesure la justesse ───────────────────────────────────────────────────────────
test('C1 : banc — FAIL→PASS n’est pas une détection, PARTIAL→FAIL en est une, preuve reformulée non, hors cible dit à part', async () => {
  const { comparer } = await import('../../banc-mutations/justesse.mjs');
  const V = (s, ev) => ({ evaluated: true, status: s, evidence: ev });
  // R117 (R115-06) : l'aggravation d'une perte préexistante n'est créditée que si l'obligation de la mutation l'admet (`ob`) ; sans elle : autre mécanisme
  const un = (a, b, cle = 's1|x|direct', ob = { aggravation: true }) => comparer(new Map([[cle, a]]), new Map([[cle, b]]), ['direct'], new Set(['s1']), new Set(['s1', 's2']), null, null, null, ob);
  assert.equal(un(V('PASS'), V('FAIL')).detect.length, 1, 'PASS → FAIL sur la cible');
  assert.equal(un(V('PARTIAL', { differing_count: 1 }), V('FAIL', { differing_count: 1 })).detect.length, 1, 'PARTIAL → FAIL');
  { const x = un(V('PARTIAL', { differing_count: 1 }), V('FAIL', { differing_count: 1 }), 's1|x|direct', {}); assert.deepEqual([x.detect.length, x.autreMecanisme.length], [0, 1], 'R117 : aggravation non admise par l’obligation'); }
  const repare = un(V('FAIL'), V('PASS'));
  assert.equal(repare.detect.length, 0); assert.equal(repare.ameliorations.length, 1, 'FAIL → PASS : amélioration suspecte, pas une détection');
  const reformule = un(V('FAIL', { differing_keys: ['a'], note: 'x' }), V('FAIL', { differing_keys: ['a'], note: 'y' }));
  assert.equal(reformule.detect.length, 0); assert.equal(reformule.preuves.length, 1, 'même écart, preuve reformulée');
  // contre-audit r114 (A20) : un écart de plus se lit sur le COMPTEUR, jamais sur la longueur de la liste de preuve
  assert.equal(un(V('FAIL', { differing_keys: ['a'], differing_count: 1 }), V('FAIL', { differing_keys: ['a', 'b'], differing_count: 2 })).detect.length, 1, 'FAIL → FAIL avec un écart de plus');
  const ailleurs = un(V('PASS'), V('FAIL'), 's2|x|direct');
  assert.equal(ailleurs.detect.length, 0); assert.equal(ailleurs.horsCible.length, 1);
  assert.equal(comparer(new Map([['s1|x|direct', V('PASS')]]), new Map(), ['direct'], new Set(['s1']), new Set(['s1'])).ameliorations.length, 1, 'assertion disparue');
  assert.equal(un(V('PASS'), V('PASS')).lignes.length, 0, 'mutation neutre');
});

// ── C5, C6, I17 : entités ─────────────────────────────────────────────────────────────────────
const S = (id, x, t, y = 0) => ({ id, locator: { dim: 'd', pos: [x, y, 0] }, expected: { id: t, targets: [t] } });
const Tg = (x, t, y = 0) => ({ dim: 'd', facts: { id: t, pos: [x, y, 0], data: {} } });
test('C5 : appariement maximal — A (cibles 1 ou 2) ne prend plus l’unique cible de B', async () => {
  const { match } = await import('../../families/entity.mjs');
  const m = match([S('A', 0, 'cow'), S('B', -1.9, 'cow')], [Tg(0.1, 'cow'), Tg(1.5, 'cow')], 'direct', 'java');
  assert.equal(m.size, 2); assert.equal(m.get('B').facts.pos[0], 0.1); assert.equal(m.get('A').facts.pos[0], 1.5);
  const t = match([S('A', 0, 'cow'), S('B', 5, 'cow')], [Tg(0.1, 'cow'), Tg(5.2, 'cow')], 'direct', 'java');
  assert.equal(t.get('A').facts.pos[0], 0.1); assert.equal(t.reaffectes, 0, 'témoin : rien ne bouge quand le plus proche suffit');
  const perte = match([S('A', 0, 'cow'), S('B', 0.2, 'cow')], [Tg(0.1, 'cow')], 'direct', 'java');
  assert.equal(perte.size, 1, 'une vraie perte reste une perte');
  const permute = match([S('B', 0.2, 'cow'), S('A', 0, 'cow')], [Tg(0.1, 'cow')], 'direct', 'java');
  assert.equal([...permute.keys()][0], [...perte.keys()][0], 'ordre de lecture sans effet');
});
test('C6 : une entité perdue excuse AU PLUS une entité voisine', async () => {
  const { entitesEnTrop } = await import('../../families/entity_extra.mjs');
  const types = (s) => s.expected.targets;
  const dix = Array.from({ length: 10 }, (_, i) => Tg(0.1 * i, 'pig'));
  assert.equal(entitesEnTrop(dix, [S('vache', 0, 'cow')], 2, types).length, 9, '1 vache perdue + 10 cochons : 9 en trop (avant : 0)');
  assert.equal(entitesEnTrop([Tg(0.3, 'pig')], [S('vache', 0, 'cow')], 2, types).length, 0, 'substitution unique : déjà jugée par identity');
  assert.equal(entitesEnTrop([Tg(50, 'cow')], [S('vache', 0, 'cow')], 2, types).length, 0, 'déplacement unique hors du rayon : déjà compté perdu');
  assert.equal(entitesEnTrop([Tg(0.3, 'pig'), Tg(9, 'pig')], [S('a', 0, 'cow'), S('b', 9.2, 'cow')], 2, types).length, 0, 'deux sources, deux substitutions');
  assert.equal(entitesEnTrop([Tg(0, 'cow')], [], 2, types).length, 1, 'vrai doublon sans source perdue');
});
test('I17 : un cadre Java n’est excusé que là où la source Bedrock a un bloc cadre', async () => {
  const ex = await import('../../families/entity_extra.mjs');
  const cadre = (x) => T.c({ id: T.str('minecraft:item_frame'), Pos: T.ld([x + 0.5, 64.5, 0.5]), UUID: T.ia([1, 2, 3, x]) });
  const ctx = { sourceEdition: 'bedrock', _entitySubjects: [], _entityMatch: { direct: new Map() }, _cadresSource: new Map([['minecraft:overworld|1,64,0', 1]]),
    direct: view('java', javaWorld({ entities: [cadre(1), cadre(5), cadre(6)] })), roundtrip: null };
  const r1 = await ex.evaluate({ locator: { dim: 'minecraft:overworld' } }, ctx);
  assert.equal(r1.extra.direct.status, 'FAIL'); assert.equal(r1.extra.direct.evidence.extra_count, 2, 'le cadre de la source est excusé, les deux autres comptés');
  ctx._cadresSource = new Map([['minecraft:overworld|1,64,0', 1], ['minecraft:overworld|5,64,0', 1], ['minecraft:overworld|6,64,0', 1]]);
  assert.equal((await ex.evaluate({ locator: { dim: 'minecraft:overworld' } }, ctx)).extra.direct.status, 'PASS', 'témoin : trois cadres source, trois cadres cible');
});

// ── C7 : ce que la sortie ajoute ──────────────────────────────────────────────────────────────
test('C7 : équipement, inventaire ou nom AJOUTÉS à une entité qui n’en avait pas (aller)', async () => {
  const { ajoutsAller } = await import('../../families/entity.mjs');
  const nu = { equipment: [], inventory: [] };
  assert.deepEqual(ajoutsAller(nu, { equipment: [], inventory: [] }), []);
  const arme = ajoutsAller(nu, { equipment: [{ slot: 'mainhand', item: { id: 'minecraft:iron_sword' } }], inventory: [], custom_name: 'Bob' });
  assert.deepEqual(arme.map((c) => c.k).sort(), ['CustomName', 'equipment']); assert.ok(arme.every((c) => c.ok === false));
  assert.deepEqual(ajoutsAller(nu, { equipment: [{ slot: 'saddle', item: { id: 'minecraft:saddle', virtual: true } }], inventory: [] }), [], 'selle portée par un drapeau Bedrock : jugée par sa règle');
  assert.deepEqual(ajoutsAller({ equipment: [{ slot: 'head' }], inventory: [] }, { equipment: [{ slot: 'mainhand', item: { id: 'x' } }], inventory: [] }), [], 'la source a un équipement : jugé par l’aspect equipment');
});
test('C7 : détail AJOUTÉ à une pile de coffre (aller) et composant AJOUTÉ (retour) portés par identity', async () => {
  const POS = [10, 64, 10];
  const jBE = (items) => T.c({ id: T.str('minecraft:chest'), x: T.i(POS[0]), y: T.i(POS[1]), z: T.i(POS[2]), Items: T.lc(items) });
  const cw = (be) => javaWorld({ blockEntities: [be], blocks: { [POS.join()]: { name: 'minecraft:chest', props: {} } } });
  const epee = (comp) => T.c({ Slot: T.b(0), id: T.str('minecraft:iron_sword'), count: T.i(1), ...(comp ? { components: T.c(comp) } : {}) });
  const ench = { 'minecraft:enchantments': T.c({ 'minecraft:sharpness': T.i(5) }) };
  const rt = await run('item_stack', { source: cw(jBE([epee()])), sourceEdition: 'java', roundtrip: view('java', cw(jBE([epee(ench)]))) });
  assert.equal(status(rt[0].res.identity.roundtrip), 'FAIL'); assert.deepEqual(rt[0].res.identity.roundtrip.evidence.ajoutes, ['minecraft:enchantments']);
  const ok = await run('item_stack', { source: cw(jBE([epee()])), sourceEdition: 'java', roundtrip: view('java', cw(jBE([epee()]))) });
  assert.equal(status(ok[0].res.identity.roundtrip), 'PASS');
  const bBE = (items) => T.c({ id: T.str('Chest'), x: T.i(POS[0]), y: T.i(POS[1]), z: T.i(POS[2]), Items: T.lc(items) });
  const bEpee = (tag) => T.c({ Count: T.b(1), Damage: T.s(0), Name: T.str('minecraft:iron_sword'), Slot: T.b(0), ...(tag ? { tag: T.c(tag) } : {}) });
  const aller = await run('item_stack', { source: cw(jBE([epee()])), sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ blockEntities: [bBE([bEpee({ ench: T.lc([T.c({ id: T.s(9), lvl: T.s(5) })]) })])] })) });
  assert.equal(status(aller[0].res.identity.direct), 'FAIL'); assert.deepEqual(aller[0].res.identity.direct.evidence.ajoutes, ['minecraft:enchantments']);
  const allerOk = await run('item_stack', { source: cw(jBE([epee()])), sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ blockEntities: [bBE([bEpee()])] })) });
  assert.equal(status(allerOk[0].res.identity.direct), 'PASS');
});

// ── C8, C16, C23 : lecteurs ───────────────────────────────────────────────────────────────────
test('C16 : section Java lue comme le jeu 26.3 — indices absents, trop courts, trop longs ou hors palette = invalide', async () => {
  const { JavaWorld } = await import('../../lib/java/world.mjs');
  const w = new JavaWorld('x');
  const pal = (n) => ({ type: 'list', value: { type: 'string', value: ['minecraft:air', 'minecraft:stone', 'minecraft:dirt'].slice(0, n) } });
  const chunk = (bs) => T.c({ sections: T.lc([T.c({ Y: T.b(0), block_states: T.c(bs) })]) });
  const longs = (n, v = [0, 0]) => ({ type: 'longArray', value: Array.from({ length: n }, () => v) });
  const sec = (bs) => new JavaWorld('x').sections(chunk(bs)).get(0);
  assert.equal(sec({ palette: pal(2), data: longs(256) }).invalide, undefined, 'témoin : 256 longs pour 4 096 cellules');
  assert.equal(sec({ palette: pal(1) }).invalide, undefined, 'témoin : palette d’une entrée sans indices');
  assert.match(sec({ palette: pal(2) }).invalide, /sans indices/);
  assert.match(sec({ palette: pal(2), data: longs(16) }).invalide, /16 longs au lieu de 256/, 'avant : 16 cellules lues + 4 080 « palette[0] »');
  assert.match(sec({ palette: pal(2), data: longs(300) }).invalide, /300 longs/);
  assert.match(sec({ palette: pal(2), data: longs(256, [0, 5]) }).invalide, /hors d'une palette/);
  assert.equal(sec({ palette: pal(1), data: longs(256, [0, 5]) }).idx, null, 'palette d’une entrée : le tableau est ignoré, comme le jeu');
  assert.equal(w.blockInChunk(chunk({ palette: pal(2), data: longs(16) }), 0, 0, 0).name, '?', 'jamais lu comme de l’air');
});
test('C23 : sous-chunk Bedrock tronqué = corrompu (ni air, ni exception) ; indice hors palette = air pour ses seules cellules (mesuré BDS, 09/12)', async () => {
  const { decodeSubChunk } = await import('../../lib/bedrock/world.mjs');
  const { prismarine } = await import('../../lib/nbt.mjs');
  const entree = (n) => prismarine.writeUncompressed({ type: 'compound', name: '', value: { name: T.str(n), states: T.c({}), version: T.i(1) } }, 'little');
  const mots = Buffer.alloc(128 * 4, 0xff); // 1 bit par bloc, tous à l'indice 1
  const n1 = Buffer.alloc(4); n1.writeInt32LE(1); const n2 = Buffer.alloc(4); n2.writeInt32LE(2);
  const bon = decodeSubChunk(Buffer.concat([Buffer.from([8, 1, 2]), mots, n2, entree('minecraft:air'), entree('minecraft:stone')]));
  assert.equal(bon.unsupported, undefined); assert.equal(bon.layers[0].palette[bon.layers[0].idx[0]].name, 'minecraft:stone', 'témoin');
  const hors = decodeSubChunk(Buffer.concat([Buffer.from([8, 1, 2]), mots, n1, entree('minecraft:air')]));
  // Mesure native du 09/12/2026 (BDS 1.26.66.1) : le jeu lit un indice hors palette comme de l'AIR, cellule par cellule, et garde le reste.
  const { lireCellule } = await import('../../lib/bedrock/world.mjs');
  assert.equal(hors.unsupported, undefined); assert.equal(hors.cellules_hors_palette, 4096);
  assert.equal(lireCellule(hors, 0).name, 'minecraft:air'); assert.equal(lireCellule(hors, 0).indiceHorsPalette, true);
  assert.ok(decodeSubChunk(Buffer.from([8, 1, 2, 1, 2, 3])).corrompu, 'tronqué : plus d’exception');
});
test('C9, C23, I25 : grille Bedrock — chunk sans clé Version ni sous-chunk = absent ; couche 1 entière ; sous-chunk corrompu jamais lu', async () => {
  const { grille } = await import('../../families/terrain.mjs');
  const { chunkEnregistre } = await import('../../lib/bedrock/world.mjs');
  assert.equal(chunkEnregistre(new Map([['54', Buffer.alloc(4)], ['65', Buffer.alloc(1)]])), false, 'FinalizedState + ActorDigestVersion seuls : pas un chunk (mesuré BDS)');
  assert.equal(chunkEnregistre(new Map([['44', Buffer.alloc(1)], ['54', Buffer.alloc(4)]])), true);
  const monde = (tags, sc) => ({ chunkTags: () => tags, subchunk: () => sc });
  assert.equal(await grille('bedrock', monde(new Map([['54', Buffer.alloc(4)]]), null), 'minecraft:overworld', 0, 0), null);
  const air = { name: 'minecraft:air', states: {} }, eau = { name: 'minecraft:flowing_water', states: { liquid_depth: 3 } }, pierre = { name: 'minecraft:stone', states: {} };
  const g = await grille('bedrock', monde(new Map([['44', Buffer.alloc(1)], ['47:0', Buffer.alloc(1)]]), { version: 9, layers: [{ palette: [air], idx: null }, { palette: [eau], idx: null }] }), 'minecraft:overworld', 0, 0);
  assert.equal(g.get(0).noms[0], 'minecraft:flowing_water', 'couche 0 air + couche 1 eau : la cellule porte l’eau (avant : air)');
  const g2 = await grille('bedrock', monde(new Map([['44', Buffer.alloc(1)], ['47:0', Buffer.alloc(1)]]), { version: 9, layers: [{ palette: [pierre], idx: null }, { palette: [eau], idx: null }] }), 'minecraft:overworld', 0, 0);
  assert.equal(g2.get(0).noms[0], 'minecraft:stone'); assert.match(g2.get(0).c1[0], /^minecraft:water\{.*liquid_depth.*3/, 'couche 1 gardée avec ses états');
  const g3 = await grille('bedrock', monde(new Map([['44', Buffer.alloc(1)], ['47:0', Buffer.alloc(1)]]), { version: 8, unsupported: true, corrompu: 'x', layers: [] }), 'minecraft:overworld', 0, 0);
  assert.equal(g3.get(0), undefined); assert.ok(g3.invalides.has(0));
});

// ── C11, C21, I29 : chaînes et textes ─────────────────────────────────────────────────────────
test('C11 : chaînes NBT Java en Modified UTF-8 (octets écrits par le jeu : docs/reference/java-preuves-r114-26.3.txt)', async () => {
  const { parseBigFast } = await import('../../lib/nbt-fast.mjs');
  const doc = (bytes) => Buffer.from([10, 0, 0, 8, 0, 1, 0x78, 0, bytes.length, ...bytes, 0]);
  const a = parseBigFast(doc([0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x80])).value.x.value, b = parseBigFast(doc([0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x81])).value.x.value;
  assert.equal(a, String.fromCodePoint(0x1f600)); assert.equal(b, String.fromCodePoint(0x1f601)); assert.notEqual(a, b, 'avant : la même chaîne de caractères de remplacement');
  assert.equal(parseBigFast(doc([0x41, 0xc0, 0x80, 0x42])).value.x.value, 'A\u0000B');
  assert.equal(parseBigFast(doc([...Buffer.from('é€ ok')])).value.x.value, 'é€ ok', 'témoin : accents et ASCII inchangés');
});
test('C21 : { text: "x" } ≡ "x" seulement pour un composant de texte, jamais dans des données libres', async () => {
  const { gameRead, gameReadMap, semantic } = await import('../../lib/nbt.mjs');
  assert.notEqual(gameRead('{"minecraft:custom_data":{"quest":{"text":"done"}}}'), gameRead('{"minecraft:custom_data":{"quest":"done"}}'));
  assert.equal(gameRead('{"minecraft:custom_name":{"text":"x"}}'), gameRead('{"minecraft:custom_name":"x"}'), 'témoin : vrai composant de texte');
  assert.equal(gameRead('{"text":"x"}', { cle: 'minecraft:lore' }), gameRead('"x"', { cle: 'minecraft:lore' }));
  const m1 = gameReadMap({ CustomName: '{"text":"Bob"}', data: '{"q":{"text":"a"}}' }, { root: 'java-entity' }), m2 = gameReadMap({ CustomName: '"Bob"', data: '{"q":"a"}' }, { root: 'java-entity' });
  assert.equal(m1.CustomName, m2.CustomName); assert.notEqual(m1.data, m2.data);
  assert.notEqual(semantic(T.c({ 'minecraft:custom_data': T.c({ q: T.c({ text: T.str('a') }) }) })), semantic(T.c({ 'minecraft:custom_data': T.c({ q: T.str('a') }) })));
});
test('I29 : parties dynamiques d’un composant de texte — comparées, et sans porteur Bedrock à l’aller', async () => {
  const { textOf, texteDynamique } = await import('../../lib/nbt.mjs');
  assert.notEqual(textOf({ translate: 'k', with: ['Alice'] }), textOf({ translate: 'k', with: ['Bob'] }));
  assert.notEqual(textOf({ score: { name: 'a', objective: 'o' } }), '');
  assert.equal(textOf({ text: 'a', extra: [{ text: 'b' }] }), 'ab', 'témoin : texte statique');
  assert.equal(texteDynamique({ text: 'a' }), false); assert.equal(texteDynamique({ extra: [{ selector: '@p' }] }), true);
  const POS = [1, 64, 1];
  const panneau = (msg) => javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:sign'), x: T.i(1), y: T.i(64), z: T.i(1), front_text: T.c({ messages: { type: 'list', value: { type: 'compound', value: [msg] } } }) })], blocks: { [POS.join()]: { name: 'minecraft:oak_sign', props: {} } } });
  const dyn = await run('block_entity', { source: panneau({ score: T.c({ name: T.str('a'), objective: T.str('o') }) }), sourceEdition: 'java' });
  // mission 13/12 (K07) : seule la face avant est dynamique — la face arrière (vide, statique) reste jugée ; NA seulement si les deux le sont
  assert.equal(dyn[0].subject.aspects.sign_text.direct, 'TEXT_EQUAL'); assert.deepEqual(dyn[0].subject.expected.sign.faces_dynamiques, ['front']);
  const stat = await run('block_entity', { source: panneau({ text: T.str('bonjour') }), sourceEdition: 'java' });
  assert.equal(stat[0].subject.aspects.sign_text.direct, 'TEXT_EQUAL');
});

// ── C12, I2, I5, I6 : données de monde ────────────────────────────────────────────────────────
test('C12 : enregistrement Bedrock — un vecteur permuté n’est plus « égal » ; une liste d’enregistrements reste sans ordre', async () => {
  const d = await import('../../families/donnees.mjs');
  const { semanticLibre } = await import('../../lib/nbt.mjs');
  const juge = async (cle, src, dst) => {
    // (R117) attendu construit comme le registre le construit (families/donnees.mjs, semDocs : projection des données libres, types gardés)
    const s = { id: 's', family: 'donnees', locator: { key: cle }, expected: { kind: 'brut', sem: semanticLibre(src) }, aspects: { record: { direct: 'NA:bedrock-only-record', roundtrip: 'EQUAL' } } };
    const w = bedrockWorld({ named: { [cle]: dst } }); const v = view('bedrock', w); v._donnees = { nommes: w.named };
    return (await d.evaluate(s, { sourceEdition: 'bedrock', direct: view('none', null), roundtrip: v })).record.roundtrip;
  };
  assert.equal((await juge('Custom', T.c({ v: li([1, 20, 40]) }), T.c({ v: li([40, 1, 20]) }))).status, 'PARTIAL', 'avant : PASS (tableaux triés)');
  assert.equal((await juge('Custom', T.c({ v: li([1, 20, 40]) }), T.c({ v: li([1, 20, 40]) }))).status, 'PASS');
  const hab = (id, x) => T.c({ ID: { type: 'long', value: [0, id] }, TS: T.i(id), last_saved_pos: li([x, 0, 0]), last_worked: T.i(5 + x) });
  const dw = (l) => T.c({ Dwellers: T.lc([T.c({ actors: T.lc(l) })]) });
  assert.equal((await juge('VILLAGE_Overworld_x_DWELLERS', dw([hab(1, 1), hab(2, 9)]), dw([hab(8, 9), hab(7, 1)]))).status, 'PASS', 'témoin : habitants renumérotés, dans un autre ordre');
  assert.equal((await juge('Custom', T.c({ ID: T.i(1) }), T.c({ ID: T.i(2) }))).status, 'PARTIAL', '`ID` n’est plus retiré hors des enregistrements de village');
});
test('I2 : cartes — appariement exclusif, référence intervertie vue, retour Bedrock en couleurs exactes', async () => {
  const { apparierCartes } = await import('../../families/donnees.mjs');
  const { ecartCarte } = await import('../../lib/cartes.mjs');
  const J = (id, v) => ({ id, scale: 0, x: 0, z: 0, dim: 'd', colors: Buffer.alloc(16384, v) });
  const p = apparierCartes('java', [J('1', 8), J('2', 12)], [J('7', 8), J('8', 8)], true);
  assert.equal(p.get('1').ecart, 0); assert.equal(p.get('2').ecart, 16384, 'deux cartes source ne se retrouvent plus dans la même carte cible');
  const M = (img) => ({ scale: 0, x: 0, z: 0, dim: 'd', img });
  const t = { src: new Map([['1', M('A')], ['2', M('B')]]), dst: new Map([['10', M('A')], ['20', M('B')]]) };
  assert.equal(ecartCarte(t, 'carte:1', 'carte:10'), null); assert.match(ecartCarte(t, 'carte:1', 'carte:20'), /image de la carte 2/);
  assert.equal(ecartCarte({ src: t.src, dst: new Map([['10', M('Z')]]) }, 'carte:1', 'carte:10'), null, 'image seulement dégradée : jugée par donnees, pas deux fois');
  const B = (id, rgb) => { const c = Buffer.alloc(65536, 255); for (let i = 0; i < 16384; i++) { c[i * 4] = rgb[0]; c[i * 4 + 1] = rgb[1]; c[i * 4 + 2] = rgb[2]; } return { id, scale: 0, x: 0, z: 0, dim: 'd', colors: c }; };
  assert.ok(apparierCartes('bedrock', [B('1', [100, 100, 100])], [B('1', [101, 100, 100])], true).get('1').ecart > 0, 'avant : deux couleurs Bedrock proches confondues dans la palette Java');
  assert.equal(apparierCartes('bedrock', [B('1', [100, 100, 100])], [B('1', [100, 100, 100])], true).get('1').ecart, 0);
});
test('I5 : point d’intérêt de village — bon villageois, bon type de mémoire, bonne dimension', async () => {
  const d = await import('../../families/donnees.mjs');
  const s = { id: 'p', family: 'donnees', locator: { key: 'VILLAGE_x_POI:1,2,3' }, expected: { kind: 'village_poi', dim: 'minecraft:overworld', pos: [1, 2, 3], type_poi: 2, villageois: '7' }, aspects: { record: { direct: 'JAVA_VILLAGER_MEMORY', roundtrip: 'NE:x' }, relation: { direct: 'SAME_OWNER', roundtrip: 'SAME_OWNER' } } };
  const juge = async (memoires, aspect = 'record') => { const v = view('java', javaWorld()); v._donnees = { memoires };
    return (await d.evaluate(s, { sourceEdition: 'bedrock', direct: v, roundtrip: null, _relations: { sujetParUuid: new Map([['7', { id: 's1' }]]) }, _entityMatch: { direct: new Map([['s1', { facts: { uuid: 'abc' } }]]) } }))[aspect].direct; };
  const m = (uuid, type = 'job_site', dim = 'minecraft:overworld') => ({ pos: [1, 2, 3], dim, type, uuid });
  assert.equal((await juge([m('abc')])).status, 'PASS');
  // rapport F/G (F12) : le lieu est conservé (record), la réservation ne l'est pas (relation)
  assert.equal((await juge([m('zzz')])).status, 'PASS'); assert.equal((await juge([m('abc')], 'relation')).status, 'PASS');
  assert.equal((await juge([m('zzz')], 'relation')).evidence.observed, 'remembered by another villager', 'avant : PASS');
  assert.equal((await juge([m('abc', 'home')])).status, 'FAIL', 'poste retenu comme lit');
  assert.equal((await juge([m('abc', 'job_site', 'minecraft:the_nether')])).status, 'FAIL');
  assert.equal((await juge([])).evidence.observed, 'no villager remembers this place');
});
test('I6 : combat du dragon — portails restants perdus et sortie déplacée sont vus', async () => {
  const d = await import('../../families/donnees.mjs');
  const s = (e) => ({ id: 'd', family: 'donnees', locator: { key: 'TheEnd' }, expected: { kind: 'dragon', killed: 1, previously: 1, gateways: [3, 7], exit: [0, 64, 0], ...e }, aspects: { record: { direct: 'DRAGON', roundtrip: 'EQUAL' } } });
  const juge = async (dragon, lv = 'direct', e = {}) => { const v = view('java', javaWorld()); v._donnees = { dragon };
    return (await d.evaluate(s(e), { sourceEdition: 'bedrock', direct: lv === 'direct' ? v : view('none', null), roundtrip: lv === 'roundtrip' ? v : null })).record[lv]; };
  assert.equal((await juge({ killed: 1, previously: 1, gateways: [3, 7], exit: [0, 64, 0] })).status, 'PASS');
  assert.deepEqual((await juge({ killed: 1, previously: 1, gateways: null, exit: [0, 64, 0] })).evidence.differing_keys, ['Gateways'], 'avant : liste absente non vue');
  assert.deepEqual((await juge({ killed: 1, previously: 1, gateways: [3, 7], exit: [50, 64, 0] })).evidence.differing_keys, ['ExitPortalLocation'], 'avant : sortie jamais comparée');
  assert.equal((await juge({ killed: 1, previously: 1, gateways: [3, 7], exit: null })).status, 'PASS', 'aller : sortie absente, retrouvée par le jeu');
  assert.equal((await juge({ killed: 1, previously: 1, gateways: [3, 7], exit: null }, 'roundtrip')).evidence.technical_only, true);
  assert.equal((await juge(null)).status, 'FAIL', 'dragon tué à la source, combat neuf dans la sortie');
});

// ── C3, C4 : structures ───────────────────────────────────────────────────────────────────────
test('C3, C4 : zone Java du jeu (boîte entière pour l’avant-poste) et couverture du volume', async () => {
  const { volumeCouvert, volume, javaBoitesDuChunk, javaStructureAtV2, javaStructureAt } = await import('../../lib/structures.mjs');
  const bb = [0, 0, 0, 9, 9, 9];
  assert.equal(volumeCouvert(bb, [bb]), volume(bb));
  assert.equal(volumeCouvert(bb, [[0, 0, 0, 9, 9, 4], [0, 0, 6, 9, 9, 9]]), 900, 'zone amputée entre les 9 points : avant PASS');
  assert.equal(volumeCouvert(bb, [[0, 0, 0, 5, 9, 9], [3, 0, 0, 9, 9, 9]]), 1000, 'recouvrement compté une fois');
  const idx = (id) => new Map([[0, { chunks: new Map([['0,0', { refs: { [id]: [[0, 0]] }, starts: { [id]: [[0, 60, 0, 3, 70, 3], [10, 60, 10, 13, 70, 13]] } }]]) }]]);
  const entre = [7, 65, 7];
  assert.equal(javaStructureAt(idx('minecraft:pillager_outpost'), 0, 'minecraft:pillager_outpost', entre), false, 'règle historique : hors de toute pièce');
  assert.equal(javaStructureAtV2(idx('minecraft:pillager_outpost'), 0, 'minecraft:pillager_outpost', entre), true, 'règle du jeu : bounding_box full');
  assert.equal(javaStructureAtV2(idx('minecraft:fortress'), 0, 'minecraft:fortress', entre), false, 'forteresse : par pièce');
  assert.deepEqual(javaBoitesDuChunk(idx('minecraft:pillager_outpost'), 0, 'minecraft:pillager_outpost', 0, 0), [[-12, 48, -12, 25, 82, 25]]);
  assert.equal(javaBoitesDuChunk(idx('minecraft:fortress'), 0, 'minecraft:fortress', 0, 0).length, 2);
  assert.equal(fs.readFileSync(path.join(TOOLS, 'families', 'structure.mjs'), 'utf8').includes("process.env.MCCB_REGLE_ZONE ==="), false, 'plus de règle choisie à l’exécution');
});

// ── C9, I9, I12, C13 : monde ──────────────────────────────────────────────────────────────────
test('C9, I9 : générateur — monde plat sans couche se régénère vide ; type et couches comparés', async () => {
  const w = await import('../../families/world.mjs');
  const bedrock = (G, couches) => ({ level: T.c({ Generator: T.i(G), FlatWorldLayers: T.str(JSON.stringify({ biome_id: 1, block_layers: couches })) }) });
  assert.equal(await w.generateurVide('bedrock', bedrock(2, []), 'minecraft:overworld'), true);
  assert.equal(await w.generateurVide('bedrock', bedrock(2, [{ block_name: 'minecraft:air', count: 1 }]), 'minecraft:overworld'), true);
  assert.equal(await w.generateurVide('bedrock', bedrock(2, [{ block_name: 'minecraft:bedrock', count: 1 }]), 'minecraft:overworld'), false);
  assert.equal(await w.generateurVide('bedrock', bedrock(1, []), 'minecraft:overworld'), false, 'relief : un chunk régénéré porte du terrain');
  assert.equal(await w.generateurVide('bedrock', bedrock(1, []), 'minecraft:the_end'), null, 'End : non prouvé');
  const vide = { type: 'flat', couches: [], biome: 'minecraft:the_void' };
  assert.equal(w.generateurAller('java', vide, { type: 'flat', couches: [], biome: 1 }).status, 'PASS');
  assert.equal(w.generateurAller('java', vide, { type: 'noise', reglages: 'minecraft:overworld' }).status, 'FAIL', 'monde vide devenu monde à relief');
  const classique = [{ bloc: 'minecraft:bedrock', hauteur: 1 }, { bloc: 'minecraft:dirt', hauteur: 2 }, { bloc: 'minecraft:grass_block', hauteur: 1 }];
  assert.equal(w.generateurAller('bedrock', { type: 'flat', couches: classique, biome: 1 }, { type: 'flat', couches: classique, biome: 'minecraft:plains' }).status, 'PASS');
  assert.equal(w.generateurAller('bedrock', { type: 'flat', couches: classique, biome: 1 }, { type: 'flat', couches: classique.slice(0, 2), biome: 'minecraft:plains' }).status, 'FAIL');
});
test('I12 : simulation ajoutée — 1 chunk forcé devenu 100 n’est plus « adapté »', async () => {
  const { simulationAjoutee } = await import('../../families/world.mjs');
  const src = { forced: { 'minecraft:overworld': [[0, 0]] } };
  const zone = (min, max) => ({ dim: 'minecraft:overworld', min, max });
  assert.equal(simulationAjoutee(src, { ticking: [zone([0, 0], [15, 15])] }, 'direct').status, 'PASS');
  assert.equal(simulationAjoutee(src, { ticking: [zone([0, 0], [159, 159])] }, 'direct').evidence.chunks_en_plus, 99);
  const L = simulationAjoutee({ forced: { 'minecraft:overworld': [[0, 0], [1, 0], [0, 1]] } }, { ticking: [zone([0, 0], [31, 31])] }, 'direct');
  // contre-audit r114 (A12) : 3 chunks forcés tiennent dans 3 zones (≤ 10) — le 4e chunk de la boîte est un ajout évitable
  assert.equal(L.status, 'FAIL'); assert.equal(L.evidence.chunks_en_plus, 1, 'boîte englobante non imposée : ajout compté');
  assert.equal(simulationAjoutee({ ticking: [zone([0, 0], [15, 15])] }, { forced: { 'minecraft:overworld': [[0, 0], [5, 5]] } }, 'direct').status, 'FAIL');
  assert.equal(simulationAjoutee({ forced: {} }, { ticking: [zone([0, 0], [15, 15])] }, 'direct').status, 'FAIL', 'zone créée sans aucun chunk forcé à la source');
});
test('C13 : packs de données — contenu jugé, emballage (zip ou dossier) non', async () => {
  const { empreintesPacks } = await import('../../families/world.mjs');
  const AdmZip = (await import('node:module')).createRequire(import.meta.url)('adm-zip');
  const monde = (fichiers, enZip) => { const r = tmp('mccb-pack-'); const d = path.join(r, 'datapacks'); fs.mkdirSync(d);
    if (enZip) { const z = new AdmZip(); for (const [n, c] of Object.entries(fichiers)) z.addFile(n, Buffer.from(c)); z.writeZip(path.join(d, 'pack.zip')); }
    else for (const [n, c] of Object.entries(fichiers)) { fs.mkdirSync(path.dirname(path.join(d, 'pack', n)), { recursive: true }); fs.writeFileSync(path.join(d, 'pack', n), c); }
    return r; };
  const F = { 'pack.mcmeta': '{}', 'data/x/function/a.mcfunction': 'say a' };
  assert.deepEqual(empreintesPacks(monde(F, true)), empreintesPacks(monde(F, false)), 'même contenu, autre emballage');
  assert.notDeepEqual(empreintesPacks(monde(F, true)), empreintesPacks(monde({ ...F, 'data/x/function/a.mcfunction': 'say b' }, true)), 'un fichier modifié');
  assert.notDeepEqual(empreintesPacks(monde(F, true)), empreintesPacks(monde({ 'pack.mcmeta': '{}' }, true)), 'nom déclaré, fichier absent');
  assert.equal(empreintesPacks(tmp('mccb-vide-')), null);
});

// ── I1, I4, I7, I13, I14, I15, I16 ────────────────────────────────────────────────────────────
test('I1 : biomes d’une cellule — toutes les valeurs de la sortie, pas une seule', async () => {
  const { biomeConforme } = await import('../../families/terrain.mjs');
  assert.equal(biomeConforme(new Set([1]), new Set([1])), true);
  assert.equal(biomeConforme(new Set([1]), new Set([1, 2])), false, 'J→B : 1 position juste sur 64 (avant : PASS)');
  assert.equal(biomeConforme(new Set([1, 2]), new Set([2])), true, 'B→J : la valeur Java est l’une de celles de la cellule Bedrock');
  assert.equal(biomeConforme(new Set([1, 2]), new Set([3])), false);
});
const bPlayer = ({ pos = [0, 65.62, 0], inv = [], extra = {} } = {}) => T.c({ Pos: T.lf(pos), DimensionId: T.i(0), PlayerGameMode: T.i(0), Inventory: T.lc(inv), EnderChestInventory: T.lc([]), Armor: T.lc([bEmpty(), bEmpty(), bEmpty(), bEmpty()]), Offhand: T.lc([bEmpty()]), ...extra });
const jPlayer = ({ pos = [0, 64, 0], inv = [], extra = {} } = {}) => T.c({ Pos: T.ld(pos), Dimension: T.str('minecraft:overworld'), playerGameType: T.i(0), Inventory: T.lc(inv), ...extra });
test('I4 : un joueur de la sortie ne vaut que pour UN joueur de la source', async () => {
  const src = bedrockWorld({ named: { '~local_player': bPlayer({ pos: [50, 65.62, 50] }), player_server_a: bPlayer({ pos: [0, 65.62, 0] }), player_server_b: bPlayer({ pos: [0.4, 65.62, 0] }) }, level: T.c({ GameType: T.i(0) }) });
  const hote = writeJavaPlayer(jPlayer({ pos: [50, 64, 50] }), '00000000-0000-0000-0000-000000000001');
  const autre = writeJavaPlayer(jPlayer({ pos: [0.1, 64, 0] }), '00000000-0000-0000-0000-000000000002');
  const cible = javaWorld({ playerFiles: [hote, autre], level: T.c({ singleplayer_uuid: T.ia([0, 0, 0, 1]) }) });
  const rows = await run('player', { source: src, sourceEdition: 'bedrock', direct: view('java', cible) });
  const nonHotes = rows.filter((x) => !x.subject.locator.host && !x.subject.locator.ajouts).map((x) => status(x.res.position.direct)).sort();
  assert.deepEqual(nonHotes, ['FAIL', 'PASS'], 'avant : les deux joueurs « retrouvés » dans le même joueur cible');
});
test('I15, I16 : réapparition (hauteur, dimension) et progression vers le niveau suivant', async () => {
  const jp = (y, dim, xpp) => jPlayer({ extra: { respawn: T.c({ pos: T.ia([10, y, 10]), ...(dim ? { dimension: T.str(dim) } : {}) }), XpLevel: T.i(30), XpP: T.f(xpp) } });
  // R115-12 : la sortie Bedrock porte l'ancrage (SpawnBlockPosition*), seul homologue du point Java ; sans lui, l'information manque (cas à part ci-dessous)
  const bp = (y, dim, prog, ancre = true) => bPlayer({ extra: { SpawnX: T.i(10), SpawnY: T.i(y), SpawnZ: T.i(10), ...(ancre ? { SpawnBlockPositionX: T.i(10), SpawnBlockPositionY: T.i(y), SpawnBlockPositionZ: T.i(10) } : {}), SpawnDimension: T.i(dim), PlayerLevel: T.i(30), PlayerLevelProgress: T.f(prog) } });
  const src = (tag) => javaWorld({ playerFiles: [writeJavaPlayer(tag)], level: T.c({}) });
  const cible = (tag) => view('bedrock', bedrockWorld({ named: { '~local_player': tag }, level: T.c({ GameType: T.i(0) }) }));
  const un = async (s, t) => (await run('player', { source: src(s), sourceEdition: 'java', direct: cible(t) }))[0].res;
  const ok = await un(jp(12, null, 0.9), bp(12, 0, 0.9));
  assert.equal(status(ok.spawn_point.direct), 'PASS'); assert.equal(status(ok.xp_progress.direct), 'PASS');
  assert.equal(status((await un(jp(12, null, 0.9), bp(12, 0, 0.9, false))).spawn_point.direct), 'NE:target-stores-no-respawn-block', 'position voisine sans ancrage : ni conservé, ni perdu (avant : PASS par confusion des deux concepts)');
  assert.equal(status((await un(jp(12, null, 0.9), bp(80, 0, 0.9))).spawn_point.direct), 'FAIL', 'même X/Z, surface au lieu de la base souterraine (avant : PASS)');
  assert.equal(status((await un(jp(12, 'minecraft:the_nether', 0.9), bp(12, 0, 0.9))).spawn_point.direct), 'FAIL', 'autre dimension');
  assert.equal(status((await un(jp(12, null, 0.9), bp(12, 0, 0))).xp_progress.direct), 'FAIL', 'niveau 30 presque 31 devenu 30 tout juste');
});
test('I7 : scoreboard — critère changé au retour, objectif ou score ajouté', async () => {
  const sb = (objs, scores = []) => javaWorld({}); // remplacé plus bas
  const monde = (objs, scores = []) => ({ ...javaWorld({}), savedData: async (n) => (n === 'scoreboard' ? { tag: T.c({ data: T.c({ Objectives: T.lc(objs.map((o) => T.c({ Name: T.str(o[0]), ...(o[1] === 'dummy' ? {} : { CriteriaName: T.str(o[1]) }), DisplayName: T.str(o[0]) }))), PlayerScores: T.lc(scores.map((x) => T.c({ Objective: T.str(x[0]), Name: T.str(x[1]), Score: T.i(x[2]) }))) }) }) } : null) });
  void sb;
  const un = async (src, dst) => run('scoreboard', { source: monde(...src), sourceEdition: 'java', roundtrip: view('java', monde(...dst)) });
  const pres = (rows) => status(rows.find((x) => x.subject.locator.kind === 'objective').res.presence.roundtrip);
  const plus = (rows) => rows.find((x) => x.subject.locator.kind === 'additions').res.value.roundtrip;
  assert.equal(pres(await un([[['morts', 'deathCount']]], [[['morts', 'deathCount']]])), 'PASS');
  assert.equal(pres(await un([[['morts', 'deathCount']]], [[['morts', 'dummy']]])), 'FAIL', 'compteur automatique devenu dummy (avant : PASS)');
  assert.equal(plus(await un([[['a', 'dummy']]], [[['a', 'dummy']]])).status, 'PASS');
  assert.deepEqual(plus(await un([[['a', 'dummy']]], [[['a', 'dummy'], ['invente', 'dummy']]])).evidence.objectifs_en_plus, ['invente']);
  assert.equal(plus(await un([[['a', 'dummy']], [['a', 'X', 1]]], [[['a', 'dummy']], [['a', 'X', 1], ['a', 'Y', 9]]])).status, 'FAIL', 'score ajouté');
  assert.equal(plus(await un([[]], [[['invente', 'dummy']]])).status, 'FAIL', 'source sans scoreboard : un ajout est jugé');
});
test('I13, I14 : passagers et laisse — les MÊMES entités, le même point d’attache', async () => {
  const { relationsAller } = await import('../../families/entity.mjs');
  const sem = (o) => ({ sem: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])) });
  // Java → Bedrock : le bateau cible porte le passager P10 (ou P11) ; le villageois source « a » est apparié à P10, « b » à P11
  const rel = (passager) => { const m = new Map([['V1', ['minecraft:villager_v2']]]); m.uids = new Map([['V1', [passager]]]);
    return { sujetParUuid: new Map([['0000000100000000000000000000000a', { id: 'sA' }], ['0000000100000000000000000000000b', { id: 'sB' }]]), apparie: new Map([['sA', { facts: { uuid: 'P10' } }], ['sB', { facts: { uuid: 'P11' } }]]), montures: { direct: m }, hote: {} }; };
  const J = { id: 'minecraft:oak_boat', ...sem({ Passengers: [{ id: 'minecraft:villager', UUID: [1, 0, 0, 10] }] }) };
  const B = { id: 'minecraft:boat', uuid: 'V1', sem: {} };
  const bon = relationsAller('java', 'bedrock', J, B, rel('P10')).find((c) => c.k === 'Passengers');
  const croise = relationsAller('java', 'bedrock', J, B, rel('P11')).find((c) => c.k === 'Passengers');
  assert.equal(bon.ok, true); assert.equal(croise.ok, false, 'même type de passager, autre villageois (avant : PASS)');
  const laisse = (s, t, r = {}) => relationsAller('java', 'java', { id: 'minecraft:cow', ...sem(s) }, { id: 'minecraft:cow', ...sem(t) }, { hote: {}, montures: {}, ...r }).find((c) => c.k === 'leash');
  assert.equal(laisse({ leash: [1, 64, 1] }, { leash: [1, 64, 1] }).ok, true);
  assert.equal(laisse({ leash: [1, 64, 1] }, { leash: [2, 64, 1] }).ok, false, 'attachée à la clôture voisine (avant : seule la présence comptait)');
  assert.equal(laisse({ leash: [1, 64, 1] }, {}), undefined, 'absence : jugée par la règle de présence, pas deux fois');
});

// ── I3, I22, I23, I24, I31, I32 : objets ──────────────────────────────────────────────────────
test('I22, I23 : prédicats d’aventure à condition non jugés ; nom, usure, livre d’un objet tenu ou rangé comparés', async () => {
  const d = await import('../../lib/details-objet.mjs');
  const J = (c) => ({ id: 'minecraft:iron_sword', count: 1, components: c });
  const cond = d.detailsDe('java', J({ 'minecraft:can_break': { predicates: [{ blocks: 'minecraft:oak_door', state: { open: 'true' } }] } }))['minecraft:can_break'];
  assert.ok(cond.sans_porteur); assert.ok(d.comparerDetail('java', 'minecraft:can_break', cond, ['minecraft:oak_door']).nonJuge, 'porte ouverte seulement ≠ toutes les portes : pas un PASS');
  assert.deepEqual(d.detailsDe('java', J({ 'minecraft:can_break': { predicates: [{ blocks: 'minecraft:oak_door' }] } }))['minecraft:can_break'], ['minecraft:oak_door'], 'témoin : liste simple toujours jugée');
  const j = d.detailsDe('java', J({ 'minecraft:custom_name': { text: 'Lame' }, 'minecraft:damage': 12 }));
  const b = d.detailsDe('bedrock', { Name: 'minecraft:iron_sword', Count: 1, Damage: 0, tag: { display: { Name: 'Lame' }, Damage: 12 } });
  assert.deepEqual(j, b);
  assert.equal(d.ecartsDetails('java', J({ 'minecraft:custom_name': { text: 'Lame' }, 'minecraft:damage': 12 }), { Name: 'minecraft:iron_sword', Count: 1, tag: {} }).ecarts.length, 2, 'nom et usure perdus sur un objet tenu (avant : non comparés)');
  const boite = (livre) => ({ id: 'minecraft:shulker_box', count: 1, components: { 'minecraft:container': [{ slot: 0, item: { id: 'minecraft:written_book', count: 1, components: { 'minecraft:written_book_content': livre } } }] } });
  const L = { title: { raw: 'T' }, author: 'A', pages: [{ raw: 'page 1' }] };
  const bBoite = (pages) => ({ Name: 'minecraft:undyed_shulker_box', Count: 1, tag: { Items: [{ Name: 'minecraft:written_book', Count: 1, Slot: 0, tag: { title: 'T', author: 'A', pages } }] } });
  const att = d.detailsDe('java', boite(L))['minecraft:container'];
  assert.equal(d.comparerDetail('java', 'minecraft:container', att, d.detailsDe('bedrock', bBoite([{ text: 'page 1' }]))['minecraft:container']).ok, true);
  assert.equal(d.comparerDetail('java', 'minecraft:container', att, d.detailsDe('bedrock', bBoite([{ text: 'autre' }]))['minecraft:container']).ok, false, 'livre rangé dans une boîte, pages changées');
});
test('I3 : coffre double — nom sur une pile, enchantement sur sa jumelle ≠ épée conservée', async () => {
  const d = await import('../../lib/details-objet.mjs');
  const J = (c) => ({ id: 'minecraft:iron_sword', count: 1, components: c });
  const att = d.detailsDe('java', J({ 'minecraft:enchantments': { 'minecraft:sharpness': 5 }, 'minecraft:trim': { material: 'minecraft:gold', pattern: 'minecraft:coast' } }));
  const A = d.detailsDe('bedrock', { Name: 'minecraft:iron_sword', Count: 1, tag: { ench: [{ id: 9, lvl: 5 }] } }), B = d.detailsDe('bedrock', { Name: 'minecraft:iron_sword', Count: 1, tag: { Trim: { Material: 'gold', Pattern: 'coast' } } });
  const note = (o) => Object.keys(att).filter((k) => d.comparerDetail('java', k, att[k], o[k]).ok).length;
  assert.equal(note(A), 1); assert.equal(note(B), 1, 'aucune des deux piles ne porte les deux détails : une seule pile jugée → un écart reste');
  assert.match(fs.readFileSync(path.join(TOOLS, 'families', 'item_stack.mjs'), 'utf8'), /pileDetails = note\(dHit\.mir\) > note\(dHit\.item\) \? dHit\.mir : dHit\.item/);
});
const jEnt = (id, extra) => T.c({ id: T.str(id), Pos: T.ld([5.5, 64, 5.5]), UUID: T.ia([1, 2, 3, 4]), ...extra });
const bEnt = (id, extra) => T.c({ identifier: T.str(id), Pos: T.lf([5.5, 64, 5.5]), UniqueID: { type: 'long', value: [0, 7] }, ...extra });
test('I24 : offre en plus, accessible tout de suite, à l’aller', async () => {
  const bStack = (id, n) => T.c({ Count: T.b(n), Damage: T.s(0), Name: T.str(id), WasPickedUp: T.b(0) });
  const bOffre = (tier) => T.c({ buyA: bStack('minecraft:emerald', 10), buyCountA: T.i(10), sell: bStack('minecraft:book', 1), tier: T.i(tier), maxUses: T.i(12) });
  const jOffre = (vend = 'minecraft:book') => T.c({ buy: T.c({ id: T.str('minecraft:emerald'), count: T.i(10) }), sell: T.c({ id: T.str(vend), count: T.i(1) }), maxUses: T.i(12) });
  const src = bedrockWorld({ actors: [bEnt('minecraft:villager_v2', { Offers: T.c({ Recipes: T.lc([bOffre(0), bOffre(3)]) }), TradeTier: T.i(0) })] });
  const cible = (offres) => view('java', javaWorld({ entities: [jEnt('minecraft:villager', { Offers: T.c({ Recipes: T.lc(offres) }) })] }));
  const un = async (offres) => (await run('entity', { source: src, sourceEdition: 'bedrock', direct: cible(offres) }))[0].res.trades.direct;
  assert.equal((await un([jOffre()])).status, 'PASS', 'témoin : seule l’offre débloquée est rendue');
  const inventee = await un([jOffre(), jOffre('minecraft:diamond')]);
  assert.equal(inventee.status, 'PARTIAL'); assert.equal(inventee.evidence.extra_accessible_offers, 1, 'avant : offres en plus jamais comptées');
});
test('I31 : objet au nom ancien — sa pile modernisée n’est plus comptée « en trop »', async () => {
  const src = bedrockWorld({ actors: [bEnt('minecraft:villager_v2', { Inventory: T.lc([bItem('minecraft:planks', 20), bItem('minecraft:diamond', 10)]) })] });
  const cible = (inv) => view('java', javaWorld({ entities: [jEnt('minecraft:villager', { Inventory: T.lc(inv) })] }));
  const un = async (inv) => (await run('entity', { source: src, sourceEdition: 'bedrock', direct: cible(inv) }))[0].res.inventory.direct;
  assert.equal((await un([jItem('minecraft:diamond', 10), jItem('minecraft:oak_planks', 20)])).status, 'PASS', 'avant : PARTIAL (planches « en trop »)');
  assert.equal((await un([jItem('minecraft:diamond', 10), jItem('minecraft:oak_planks', 20), jItem('minecraft:emerald', 1)])).status, 'PARTIAL', 'un vrai ajout reste compté');
  assert.equal((await un([jItem('minecraft:diamond', 10), jItem('minecraft:oak_planks', 3)])).status, 'PARTIAL', 'mauvaise quantité : pas excusée');
});
test('I32 : le tri par gravité ne décide plus sur une preuve tronquée', async () => {
  const { compareByPosition, CONTENU_PILE } = await import('../../lib/slots.mjs');
  const { itemDiff } = await import('../../lib/slots.mjs');
  const chemins = Array.from({ length: 9 }, (_, i) => `tag.x${i}`).concat(['tag.Items[3].Count']);
  assert.ok(chemins.slice(0, 8).every((p) => !CONTENU_PILE.test(p)) && CONTENU_PILE.test(chemins[9]), 'la perte de contenu est le 10e champ : hors des 8 gardés dans la preuve');
  const exp = [{ slot: 0, id: 'a', semx: '{}' }], got = [{ slot: 0, item: { id: 'a' } }];
  const m = compareByPosition(exp, got, (e) => e.slot, () => false, { exact: true, diff: () => chemins });
  assert.equal(m.wrong[0].differs.length, 8); assert.equal(m.wrong[0].contenu, true, 'drapeau calculé sur la liste complète');
  void itemDiff;
  const src = fs.readFileSync(path.join(TOOLS, 'results', 'impact-report.mjs'), 'utf8');
  assert.match(src, /internal_only !== undefined \? v\.evidence\.internal_only === true/); assert.match(src, /!tronquee/);
});

// ── C18, C19, C22, I30, I34 : règles inter-éditions et gravité ────────────────────────────────
test('C18, I30 : générateurs (alternatives pondérées, configuration en composé) ; groupes Bedrock retirés', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs');
  const E = (d) => ({ sem: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, JSON.stringify(v)])), data: d });
  const J = [{ weight: 3, data: { entity: { id: 'minecraft:zombie' } } }, { weight: 1, data: { entity: { id: 'minecraft:skeleton' } } }];
  const sp = (pot) => E({ SpawnData: { entity: { id: 'minecraft:zombie', NoAI: 1 } }, SpawnPotentials: pot });
  const b = (pot) => E({ EntityIdentifier: 'minecraft:zombie', ...(pot ? { SpawnPotentials: pot } : {}) });
  const meme = crossData('block_entity', 'java', sp(J), b([{ TypeId: 'minecraft:zombie', Weight: 3 }, { TypeId: 'minecraft:skeleton', Weight: 1 }]), ['minecraft:mob_spawner']);
  assert.equal(meme.status, 'PASS'); assert.deepEqual(meme.evidence.sans_porteur, ['SpawnData.entity.NoAI'], 'données propres de la créature : signalées sans porteur');
  assert.deepEqual(crossData('block_entity', 'java', sp(J), b([{ TypeId: 'minecraft:zombie', Weight: 4 }]), ['minecraft:mob_spawner']).evidence.differing_keys, ['SpawnPotentials']);
  assert.ok(crossData('block_entity', 'java', sp(J), b(null), ['minecraft:mob_spawner']).evidence.unproven_in_target.includes('SpawnPotentials'), 'forme Bedrock absente : non prouvée, dite');
  const ep = (cfg) => E({ normal_config: { ...cfg, spawn_potentials: [{ data: { entity: { id: 'minecraft:zombie' } }, weight: 1 }] }, required_player_range: 14 }); // (R128-88) sans créature, le générateur est inerte
  assert.equal(crossData('block_entity', 'java', ep({ spawn_range: 4 }), ep({ spawn_range: 9 }), ['minecraft:trial_spawner']).status, 'PARTIAL', 'configuration en composé comparée (avant : ignorée)');
  assert.equal(crossData('block_entity', 'java', ep({ spawn_range: 4 }), ep({ spawn_range: 4 }), ['minecraft:trial_spawner']).status, 'PASS');
  const ax = (defs) => crossData('entity', 'java', E({ id: 'minecraft:axolotl', Variant: 0 }), E({ definitions: defs }), ['minecraft:axolotl'], null);
  assert.equal(ax(['+axolotl_blue', '-axolotl_blue', '+axolotl_lucy']).status, 'PASS', 'bleu retiré puis lucy : lucy (avant : dernier groupe ajouté sans voir le retrait)');
  assert.equal(ax(['+axolotl_lucy', '+axolotl_blue']).status, 'FAIL');
});
test('C19, C22, I34 : table de gravité 1.18 — exceptions prouvées, objet ancien plausible, graine de butin fixée', async () => {
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8'));
  const saufB = new RegExp(t.zero_lost_except.bedrock), saufJ = new RegExp(t.zero_lost_except.java);
  assert.ok(saufB.test('RewardPlayersOnFirstFounding'), 'seule clé Bedrock relue non nulle par le serveur officiel');
  for (const k of ['IsBaby', 'Sitting', 'Tags', 'Color', 'Color2', 'Variant', 'TradeTier']) assert.ok(!saufB.test(k), `${k} : absence = valeur nulle, mesurée sur BDS`);
  for (const k of ['Health', 'Fuse', 'SpawnCount', 'ignoreEntities', 'TrackOutput']) assert.ok(saufJ.test(k), k);
  for (const k of ['AbsorptionAmount', 'FallFlying', 'InLove', 'Sitting', 'Color']) assert.ok(!saufJ.test(k), `${k} : lu 0 / faux par le jeu Java`);
  assert.ok(new RegExp(t.zero_lost_except.java_par_entite['minecraft:shulker']).test('Color'), 'shulker Java : Color absent = 16');
  assert.deepEqual(t.fixed_loot_seed_class, { direct: 'TECHNICAL', roundtrip: 'MINOR' }, 'table 1.20 (A23) : classe par niveau');
  for (const f of ['bedrock-cles-absentes-bds.txt', 'java-defauts-cles-26.3.txt', 'java-preuves-r114-26.3.txt', 'bedrock-chunk-sans-souschunk-bds.txt']) assert.ok(fs.existsSync(path.join(REPO, 'docs', 'reference', f)), `preuve ${f}`);
  const { modernisationPlausible: m } = await import('../../families/entity.mjs');
  const A = (n, st, c = 64) => ({ Name: `minecraft:${n}`, Count: c, Block: { name: `minecraft:${n}`, states: st } });
  assert.equal(m(A('sand', { sand_type: 'red' }), { Name: 'minecraft:red_sand', Count: 64 }), true, 'témoin : modernisation correcte');
  assert.equal(m(A('sand', { sand_type: 'red' }), { Name: 'minecraft:dirt', Count: 1 }), false, '64 sables rouges devenus 1 terre (avant : « technique »)');
  assert.equal(m(A('sand', { sand_type: 'red' }), { Name: 'minecraft:dirt', Count: 64 }), false, 'mauvais objet, bon nombre');
  assert.equal(m(A('stone', { stone_type: 'andesite_smooth' }), { Name: 'minecraft:polished_andesite', Count: 64 }), true);
  assert.equal(m(A('sand', { sand_type: 'red' }), { Name: 'minecraft:red_sand', Count: 3 }), false, 'mauvaise quantité');
});

// ── I20, I21, I26 ─────────────────────────────────────────────────────────────────────────────
test('I20 : balise privée = clé de la sortie seule ET inconnue du jeu, quel que soit le convertisseur', async () => {
  const { cleInconnueDuJeu, clesPrivees } = await import('../../lib/cles-du-jeu.mjs');
  assert.equal(cleInconnueDuJeu('bedrock', 'WSJavaEntity'), true); assert.equal(cleInconnueDuJeu('bedrock', 'JavaSaveData'), true); assert.equal(cleInconnueDuJeu('java', 'AutreConvertisseurTag'), true);
  assert.equal(cleInconnueDuJeu('bedrock', 'Persistent'), false); assert.equal(cleInconnueDuJeu('java', 'NoAI'), false, 'une clé du jeu ajoutée reste comptée');
  assert.deepEqual(clesPrivees('bedrock', { a: 1 }, { a: 1, Persistent: 1, XyzConvTag: 3 }), ['XyzConvTag']);
  assert.deepEqual(clesPrivees('bedrock', { XyzConvTag: 1 }, { XyzConvTag: 3 }), [], 'clé présente à la source : comparée normalement');
  assert.equal(fs.readFileSync(path.join(TOOLS, 'lib', 'facts.mjs'), 'utf8').includes('/^WS[A-Z]/'), false, 'plus de filtre par marque');
});
test('I21 : commandes — les espaces d’un littéral entre guillemets sont gardés', async () => {
  const { normCmd } = await import('../../families/block_entity.mjs');
  // contre-audit r114 (A18.3) : texte libre de `say` gardé tel quel ; espaces de syntaxe réduits ailleurs
  assert.equal(normCmd('/say  a   b'), 'say  a   b', 'texte libre : espaces gardés');
  assert.equal(normCmd('tp   @a  0 0   0'), 'tp @a 0 0 0', 'témoin : espaces de syntaxe');
  assert.notEqual(normCmd('tellraw @a {"text":"A  B"}'), normCmd('tellraw @a {"text":"A B"}'));
  assert.notEqual(normCmd('tp @e[name="Jean  Dupont"] 0 0 0'), normCmd('tp @e[name="Jean Dupont"] 0 0 0'));
  assert.equal(normCmd('tellraw   @a   {"text":"A B"}'), normCmd('tellraw @a {"text":"A B"}'));
  assert.equal(normCmd('say "a\\"  b"'), 'say "a\\"  b"', 'guillemet échappé');
});
test('I26 : la disposition 26.x active seule — l’ancien dossier resté à côté n’est plus mêlé', async () => {
  const { JavaWorld } = await import('../../lib/java/world.mjs');
  const r = tmp('mccb-dispo-');
  for (const d of ['region', path.join('dimensions', 'minecraft', 'overworld', 'region'), 'playerdata', path.join('players', 'data')]) fs.mkdirSync(path.join(r, d), { recursive: true });
  fs.writeFileSync(path.join(r, 'region', 'r.5.5.mca'), ''); fs.writeFileSync(path.join(r, 'dimensions', 'minecraft', 'overworld', 'region', 'r.0.0.mca'), '');
  fs.writeFileSync(path.join(r, 'playerdata', 'a.dat'), ''); fs.writeFileSync(path.join(r, 'players', 'data', 'a.dat'), '');
  const w = new JavaWorld(r);
  assert.deepEqual(w.regionFiles('minecraft:overworld').map((x) => [x.rx, x.rz]), [[0, 0]], 'avant : r.0.0 et r.5.5 mêlés');
  assert.equal(w.dimension('minecraft:overworld').inactive.length, 1);
  assert.equal(w.playerFiles().length, 1, 'avant : le même joueur lu deux fois');
  const ancien = tmp('mccb-ancien-'); fs.mkdirSync(path.join(ancien, 'region')); fs.writeFileSync(path.join(ancien, 'region', 'r.1.1.mca'), '');
  assert.deepEqual(new JavaWorld(ancien).regionFiles('minecraft:overworld').map((x) => [x.rx, x.rz]), [[1, 1]], 'témoin : monde ancien non migré toujours lu');
});

// ── I19, I33 : chaîne de notation ─────────────────────────────────────────────────────────────
test('I19 : une notation officielle refuse --families et l’absence de retour', () => {
  const lancer = (args) => spawnSync(process.execPath, [path.join(TOOLS, 'oracles', 'evaluate.mjs'), '--world', 'B01@1.0', '--direct', 'x', '--fixtures', 'fixtures/B01_1.0-r114.jsonl.gz', ...args], { cwd: REPO, encoding: 'utf8' });
  const a = lancer(['--roundtrip', 'y', '--freeze', 'inexistant.json', '--families', 'block']);
  assert.equal(a.status, 2); assert.match(a.stderr, /OFFICIAL GRADING REFUSED: --families/);
  const b = lancer(['--freeze', 'inexistant.json']);
  assert.equal(b.status, 2); assert.match(b.stderr, /needs the return leg/);
});
test('I33 : un cache d’extraction altéré est refait, un cache intact est réutilisé', () => {
  const travail = tmp('mccb-cache-');
  const code = `
    import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
    const AdmZip = createRequire(${JSON.stringify(path.join(TOOLS, 'x.mjs'))})('adm-zip');
    const { extractArchive } = await import(${JSON.stringify('file:///' + path.join(TOOLS, 'lib', 'archive.mjs').replace(/\\/g, '/'))});
    const zip = path.join(process.env.MCCB_WORK_DIR, 'a.zip'); const z = new AdmZip(); z.addFile('monde/level.dat', Buffer.from('ORIGINAL')); z.addFile('monde/b.txt', Buffer.from('bbb')); z.writeZip(zip);
    const { dir } = extractArchive(zip); const f = path.join(dir, 'monde', 'level.dat');
    const m1 = fs.statSync(f).mtimeMs; extractArchive(zip); const intact = fs.statSync(f).mtimeMs === m1;
    fs.writeFileSync(f, 'ALTERE!!'); extractArchive(zip); const memeTaille = fs.readFileSync(f, 'utf8');
    process.env.MCCB_VERIFIER_CACHE = '1'; extractArchive(zip); const complet = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(f, 'COURT'); delete process.env.MCCB_VERIFIER_CACHE; extractArchive(zip); const taille = fs.readFileSync(f, 'utf8');
    fs.rmSync(path.join(dir, 'monde', 'b.txt')); extractArchive(zip); const manquant = fs.existsSync(path.join(dir, 'monde', 'b.txt'));
    console.log(JSON.stringify({ intact, memeTaille, complet, taille, manquant }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, MCCB_WORK_DIR: travail } });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout.trim().split('\n').pop());
  assert.equal(o.intact, true, 'cache intact : réutilisé tel quel');
  assert.equal(o.complet, 'ORIGINAL', 'contrôle complet (officiel) : contenu altéré à taille égale détecté');
  assert.equal(o.taille, 'ORIGINAL', 'taille différente : détectée même en développement');
  assert.equal(o.manquant, true, 'fichier supprimé : refait');
  assert.equal(o.memeTaille, 'ALTERE!!', 'limite dite : en développement, une altération à taille égale n’est vue que par le contrôle complet');
});

// ── C14 : mises à jour programmées ────────────────────────────────────────────────────────────
test('C14 : mises à jour programmées — lues dans les deux éditions ; sur de l’air : inertes, non comptées ; délai échu = tout de suite', async () => {
  const { ticksProgrammes } = await import('../../families/terrain.mjs');
  const tk = (i, x, t) => T.c({ i: T.str(i), x: T.i(x), y: T.i(64), z: T.i(0), t: T.i(t), p: T.i(0) });
  const java = { tag: T.c({ block_ticks: T.lc([tk('minecraft:cave_air', 1, 0), tk('minecraft:repeater', 2, -3), tk('minecraft:repeater', 3, 4)]), fluid_ticks: T.lc([tk('minecraft:water', 5, 5)]) }) };
  assert.deepEqual(ticksProgrammes('java', java), ['bloc|minecraft:repeater|2,64,0|0|0', 'bloc|minecraft:repeater|3,64,0|4|0', 'fluide|minecraft:water|5,64,0|5|0']);
  assert.deepEqual(ticksProgrammes('java', { tag: T.c({ block_ticks: T.lc([tk('minecraft:cave_air', 1, 0)]) }) }), [], 'chunk qui ne porte que des restes de génération : rien à juger');
  const { prismarine } = await import('../../lib/nbt.mjs');
  const doc = prismarine.writeUncompressed({ type: 'compound', name: '', value: { currentTick: T.i(100), tickList: T.lc([T.c({ blockState: T.c({ name: T.str('minecraft:lava') }), time: { type: 'long', value: [0, 110] }, x: T.i(1), y: T.i(2), z: T.i(3) }), T.c({ blockState: T.c({ name: T.str('minecraft:air') }), time: { type: 'long', value: [0, 110] }, x: T.i(1), y: T.i(2), z: T.i(4) })]) } }, 'little');
  assert.deepEqual(ticksProgrammes('bedrock', { tags: new Map([['51', doc]]) }), ['bloc|minecraft:lava|1,2,3|10']);
  assert.ok(fs.existsSync(path.join(REPO, 'docs', 'reference', 'java-tick-air-26.3.txt')));
});

// ── I8 ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('I8 : commande de sortie LUE PAR LE JEU Bedrock — refusée = perte si l’équivalent existe ; lue = dite lue, effet non jugé ; la clé Version compte', async () => {
  const { directAspect } = await import('../../families/block_entity.mjs');
  const { lectureBedrock } = await import('../../lib/commandes-lues.mjs');
  const juge = (source, sortie, version) => directAspect('command', 'CMD_UNCLASSIFIED', { command: { text: source } }, { facts: { command: { text: sortie }, command_version: version } }, { edition: 'bedrock' });
  // textes relevés dans les sorties réelles et lus par le serveur officiel 1.26.66.1 (docs/reference/commandes-lues-bedrock-…)
  const tp = 'tp @e[tag=mccb_j04_208_target,limit=1] 114 65 476';
  assert.equal(lectureBedrock(null, tp)?.lu, 'refuse', 'table : `limit=` refusé par le jeu');
  let v = juge(tp, tp, null);
  assert.equal(v.status, 'FAIL'); assert.equal(v.rule, 'block_entity.command.refused-by-target-game'); assert.equal(v.evidence.reponse_du_jeu, 'commands.generic.syntax');
  // refusée, mais Bedrock n'a pas la commande : ni perte ni réussite (même traitement qu'une commande effacée)
  v = juge('data get block 68 64 754', 'data get block 68 64 754', null);
  assert.equal(v.evaluated, false); assert.equal(v.reason, 'command-refused-no-equivalent-in-target-edition', 'A18.1 : incompatible (Bedrock n’a pas `data`)');
  // lue par le jeu : l'effet reste non jugé, mais ce n'est plus le même « non évalué » qu'un texte jamais lu
  const clear = 'clear @p minecraft:diamond -1 2';
  v = juge('clear @p minecraft:diamond 2', clear, 38);
  assert.equal(v.evaluated, false); assert.equal(v.reason, 'command-read-by-target-game-effect-needs-runtime');
  // la lecture vaut pour LA Version du bloc écrit : le même texte sous une autre Version n'hérite de rien
  v = juge('clear @p minecraft:diamond 2', clear, 12);
  assert.equal(v.reason, 'translated-command-correctness-needs-runtime');
  v = juge('say a', 'say jamais lue par le serveur', null);
  assert.equal(v.reason, 'translated-command-correctness-needs-runtime');
  // gravité (table 1.19, décision du 08/12/2026) : refusée = MAJEUR (bloc et texte gardés, commande inerte) ; effacée reste CRITIQUE
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8'));
  assert.equal(t.command_refused_class, 'MAJOR');
  // table 1.20 (A18, décision du rapport consolidé) : toute perte de commande MAJEUR par défaut, supprimée ou refusée
  assert.equal(t.command_loss_class, 'MAJOR');
  assert.match(fs.readFileSync(path.join(TOOLS, 'results', 'impact-report.mjs'), 'utf8'), /command_refused_class && v.rule === 'block_entity.command.refused-by-target-game'/);
});
