// Mission R128 — écarts trouvés en comparant directement les mondes produits aux originaux et en les chargeant dans le jeu (23/12/2026).
// Chaque test porte la perte (vue) ET le témoin (rien de perdu, ou codage non établi : aucun écart).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T } from './helpers.mjs';
import { mondeJava, mondeBedrock, nbtLE, sujetsDe, noter, vue, etat, OW, END, chunkJ, sectionJ, sousChunk } from './mondes-r115.mjs';
import { crossData, reglagesSansPorteur } from '../../lib/cross-data.mjs';
import { sansSolution } from '../../lib/sans-solution.mjs';
import { identiteBedrock } from '../../lib/facts.mjs';
import { notEvaluated } from '../../lib/status.mjs';
const imp = (p) => import(`../../${p}`);
const f = (o) => { const d = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])); return { data: d, sem: d }; };
const J = (id, s, t, fam = 'entity') => crossData(fam, 'java', f(s), f(t), [id]), Bk = (id, s, t, fam = 'entity') => crossData(fam, 'bedrock', f(s), f(t), [id]);
const ecarts = (v) => (v?.evaluated && v.status !== 'PASS' ? v.evidence.differing_keys : []);
const juste = (v, m) => { assert.deepEqual(ecarts(v), [], m); assert.equal(v?.evidence?.sans_porteur_count ?? 0, 0, m); };

test('R128-1 : nom du monde tapé par l’opérateur du banc — ni gardé ni perdu ; tout autre nom changé reste une perte', async () => {
  const src = await mondeJava({ level: { LevelName: T.str('Mon monde') } }), s = (await sujetsDe('world', 'java', src)).filter((x) => x.locator.key === 'level_name'); assert.equal(s.length, 1);
  const w = (n) => mondeBedrock({ level: { LevelName: T.str(n), GameType: T.i(0), Difficulty: T.i(2) } });
  const note = async (n) => etat((await noter('world', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', w(n)) }))[0].res.value.direct);
  assert.equal(await note('Mon monde'), 'PASS'); assert.equal(await note('J05_aller'), 'NE:name-typed-by-the-benchmark-operator'); assert.equal(await note('Bedrock level'), 'FAIL');
});

test('R128-2 : `IsHardcore` absent de level.dat Bedrock = faux ; un monde extrême perdu reste vu', async () => {
  const { bedrockWorldFacts } = await imp('families/world.mjs'), h = (l) => bedrockWorldFacts(mondeBedrock({ level: { GameType: T.i(0), Difficulty: T.i(2), ...l } })).hardcore;
  assert.equal(h({}), false); assert.equal(h({ IsHardcore: T.b(0) }), false); assert.equal(h({ IsHardcore: T.b(1) }), true);
});

test('R128-3 : apparition du monde Bedrock à Y 32767 (cherchée par le jeu) — le nombre écrit au retour n’est pas un déplacement ; X, Z ou Y réel changés = perte', async () => {
  const w = (x, y, z) => mondeBedrock({ level: { LevelName: T.str('t'), SpawnX: T.i(x), SpawnY: T.i(y), SpawnZ: T.i(z) } });
  const note = async (a, b) => { const s = (await sujetsDe('world', 'bedrock', w(...a))).find((x) => x.locator.key === 'spawn'); const [x] = await noter('world', [s], { source: { edition: 'bedrock', world: w(...a) }, retour: await vue('bedrock', w(...b)) }); return etat(x.res.value.roundtrip); };
  assert.equal(await note([8, 32767, 9], [8, 32767, 9]), 'PASS'); assert.equal(await note([8, 32767, 9], [8, 64, 9]), 'NE:world-spawn-height-searched-by-bedrock-game');
  assert.equal(await note([8, 32767, 9], [12, 64, 9]), 'FAIL'); assert.equal(await note([8, 70, 9], [8, 64, 9]), 'FAIL');
});

const vache = (id = 'minecraft:cow', plus = {}) => nbtLE({ identifier: T.str(id), Pos: T.lf([1, 64, 1]), Rotation: T.lf([0, 0]), UniqueID: { type: 'long', value: [0, 7] }, definitions: T.ls([`+${id}`]), ...plus });
test('R128-4 : ancien rangement d’entités (0x32) — ignoré par le jeu dans un chunk de version 40 et plus, lu avant', async () => {
  const { NON_CHARGES } = await imp('lib/bedrock/world.mjs');
  const w = (v) => mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([v]), 50: vache() } } });
  for (const [v, r] of [[39, 'legacy_0x32'], [40, 'legacy_0x32_ignore'], [42, 'legacy_0x32_ignore']]) assert.deepEqual((await w(v).allActors()).map((a) => a.storage), [r], `version ${v}`);
  assert.ok(NON_CHARGES.has('legacy_0x32_ignore') && !NON_CHARGES.has('legacy_0x32'));
  const src = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ() } }, entites: { [OW]: { '0,0': { type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: T.ia([0, 0]), Entities: T.lc([T.c({ id: T.str('minecraft:cow'), Pos: T.ld([1, 64, 1]), Rotation: T.lf([0, 0]), Motion: T.ld([0, 0, 0]), UUID: T.ia([1, 2, 3, 4]) })]) } } } } });
  const s = await sujetsDe('entity', 'java', src); assert.equal(s.length, 1);
  const note = async (v) => etat((await noter('entity', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', w(v)) }))[0].res.identity.direct);
  assert.equal(await note(39), 'PASS'); assert.equal(await note(40), 'FAIL', 'vache que le jeu ne charge pas');
});

test('R128-5 : type créé par le jeu — `definitions` d’un autre type connu l’emporte ; accord, groupe sans type ou identifiant inconnu : inchangé', () => {
  const t = (identifier, ...definitions) => identiteBedrock({ identifier, definitions });
  assert.equal(t('minecraft:piglin_brute', '+minecraft:piglin', '+'), 'minecraft:piglin'); assert.equal(t('minecraft:piglin_brute', '+minecraft:piglin_brute'), 'minecraft:piglin_brute');
  assert.equal(t('minecraft:cow', '+minecraft:cow_adult', '-minecraft:pig'), 'minecraft:cow'); assert.equal(t('minecraft:cow'), 'minecraft:cow'); assert.equal(t('minecraft:zombified_piglin', '+minecraft:piglin'), 'minecraft:zombified_piglin');
});

test('R128-6 : propriétés à deux porteurs comparées à l’aller — changées = écart, gardées = aucun écart, codage non établi = non jugé', () => {
  const cas = [ // [entité, clé, source Java, Bedrock fidèle, Bedrock faux]
    ['minecraft:chest_minecart', 'LootTable', { LootTable: 'minecraft:chests/abandoned_mineshaft' }, { LootTable: 'loot_tables/chests/abandoned_mineshaft.json' }, { LootTable: 'loot_tables/chests/desert_pyramid.json' }],
    ['minecraft:falling_block', 'BlockState', { BlockState: { Name: 'minecraft:sand' } }, { FallingBlock: { name: 'minecraft:sand', states: {} } }, { FallingBlock: { name: 'minecraft:gravel', states: {} } }],
    ['minecraft:command_block_minecart', 'Command', { Command: '/say a' }, { Command: 'say a' }, { Command: '' }],
    ['minecraft:end_crystal', 'ShowBottom', { ShowBottom: 0 }, { ShowBottom: 0 }, { ShowBottom: 1 }],
    ['minecraft:horse', 'Temper', { Temper: 40 }, { Temper: 40 }, { Temper: 0 }],
    ['minecraft:goat', 'IsScreamingGoat', { IsScreamingGoat: 1 }, { definitions: ['+goat_screamer'], GoatHornCount: 2 }, { definitions: ['+goat_default'], GoatHornCount: 2 }],
    ['minecraft:goat', 'HasLeftHorn', { HasLeftHorn: 0 }, { definitions: ['+goat_default'], GoatHornCount: 1 }, { definitions: ['+goat_default'], GoatHornCount: 2 }],
    ['minecraft:snow_golem', 'Pumpkin', { Pumpkin: 0 }, { Sheared: 1 }, {}],
    ['minecraft:bee', 'HasNectar', { HasNectar: 1 }, { properties: { 'minecraft:has_nectar': 1 } }, {}],
    ['minecraft:bee', 'HasStung', { HasStung: 1 }, { MarkVariant: 1 }, {}],
    ['minecraft:copper_golem', 'weather_state', { weather_state: 'oxidized' }, { properties: { 'minecraft:oxidation_level': 'oxidized' } }, {}],
    ['minecraft:cushion', 'color', { color: 'red' }, { Variant: 1 }, { variant: 1 }],
    ['minecraft:turtle', 'home_pos', { home_pos: [10, 64, 10] }, { HomePos: [10.5, 64, 10.5] }, { HomePos: [0, 0, 0] }],
    ['minecraft:turtle', 'has_egg', {}, {}, { IsPregnant: 1 }],
    ['minecraft:hoglin', 'CannotBeHunted', { CannotBeHunted: 1 }, { definitions: ['+unhuntable_adult'] }, { definitions: ['+huntable_adult'] }],
    ['minecraft:piglin', 'CannotHunt', { CannotHunt: 1 }, { definitions: ['+not_hunter'] }, { definitions: ['+hunter'] }],
    ['minecraft:area_effect_cloud', 'Radius', { Radius: 3 }, { Radius: 3 }, { Radius: 1 }],
    ['minecraft:arrow', 'pickup', { pickup: 1 }, { player: 1, isCreative: 0, auxValue: 0 }, { player: 0, auxValue: 0 }],
    ['minecraft:arrow', 'item', { item: { id: 'minecraft:tipped_arrow', count: 1, components: { 'minecraft:potion_contents': { potion: 'minecraft:harming' } } } }, { player: 0, auxValue: 24 }, { player: 0, auxValue: 0 }],
  ];
  for (const [id, k, s, bon, faux] of cas) { assert.ok(!ecarts(J(id, s, bon)).includes(k), `${id} ${k} : fidèle ${JSON.stringify(J(id, s, bon)?.evidence)}`); assert.ok(ecarts(J(id, s, faux)).includes(k), `${id} ${k} : perte non vue`); }
  assert.ok(!ecarts(J('minecraft:end_crystal', { ShowBottom: 0 }, {})).includes('ShowBottom'), 'valeur Bedrock absente, défaut non établi');
  assert.ok(ecarts(Bk('minecraft:hoglin', { definitions: ['+unhuntable_adult'] }, {})).includes('CannotBeHunted'), 'même règle depuis Bedrock');
  const st = (s, t) => ecarts(J('minecraft:structure_block', s, t, 'block_entity'));
  assert.ok(!st({ integrity: 1 }, { integrity: 100 }).includes('integrity')); assert.ok(st({ integrity: 0.5 }, { integrity: 100 }).includes('integrity')); assert.ok(st({ rotation: 'CLOCKWISE_90' }, {}).includes('rotation')); assert.ok(!st({ rotation: 'CLOCKWISE_90' }, { rotation: 1 }).includes('rotation'));
  assert.ok(!ecarts(Bk('minecraft:structure_block', { integrity: 100 }, { integrity: 100 }, 'block_entity')).includes('integrity'), 'Java 100 est borné à 1 : même pose');
  const be = (id, k, s, t) => ecarts(J(id, s, t, 'block_entity')).includes(k);
  assert.ok(!be('minecraft:crafter', 'disabled_slots', { disabled_slots: [0, 3] }, { disabled_slots: 9 })); assert.ok(be('minecraft:crafter', 'disabled_slots', { disabled_slots: [0, 3] }, { disabled_slots: 0 }));
  assert.ok(!be('minecraft:comparator', 'OutputSignal', { OutputSignal: 7 }, { OutputSignal: 7 })); assert.ok(be('minecraft:comparator', 'OutputSignal', { OutputSignal: 7 }, { OutputSignal: 0 }));
  for (const t of [2, 3]) assert.ok(!be('minecraft:chiseled_bookshelf', 'last_interacted_slot', { last_interacted_slot: 2 }, { LastInteractedSlot: t }), 'décalage natif non exclu');
});

test('R128-7 : perroquet sur l’épaule d’un joueur Bedrock — lien perdu vu ; numéro d’acteur changé ou épaule vide : aucun écart', async () => {
  const w = (v) => mondeBedrock({ nommes: { '~local_player': { Pos: T.lf([0, 64, 0]), DimensionId: T.i(0), LeftShoulderRiderID: { type: 'long', value: v } } } }), src = w([0, 5]);
  const s = (await sujetsDe('player', 'bedrock', src)).filter((x) => x.aspects.secondary); assert.equal(s.length, 1);
  const note = async (v) => (await noter('player', s, { source: { edition: 'bedrock', world: src }, retour: await vue('bedrock', w(v)) }))[0].res.secondary.roundtrip;
  assert.equal(etat(await note([0, 5])), 'PASS'); assert.equal(etat(await note([1, 9])), 'PASS', 'autre numéro d’acteur');
  const v = await note([-1, -1]); assert.equal(v.status, 'FAIL'); assert.deepEqual(v.evidence.differing_keys, ['LeftShoulderRiderID']);
});

test('R128-8 : lien compte → personnage d’un joueur Bedrock distant — absent ou sans personnage = perte ; personnage perdu : jugé par la famille player', async () => {
  const P = 'player_server_x', lien = { MsaId: T.str('c1'), SelfSignedId: T.str('s'), ServerId: T.str(P) }, perso = { Pos: T.lf([0, 64, 0]) };
  const w = (o) => mondeBedrock({ nommes: o }), src = w({ player_c1: lien, [P]: perso });
  const s = (await sujetsDe('donnees', 'bedrock', src)).filter((x) => x.expected.kind === 'compte'); assert.equal(s.length, 1);
  const note = async (o) => { const [x] = await noter('donnees', s, { source: { edition: 'bedrock', world: src }, retour: await vue('bedrock', w(o)) }); return etat(x.res.record.roundtrip); };
  assert.equal(await note({ player_c1: lien, [P]: perso }), 'PASS'); assert.equal(await note({ [P]: perso }), 'FAIL'); assert.equal(await note({ player_c1: lien, player_server_y: perso }), 'FAIL'); assert.equal(await note({}), 'NE:character-lost-judged-by-player');
});

test('R128-9 : réglage Java sans porteur Bedrock d’une entité ou d’un bloc posé = perte NORMALE ; valeur sans effet non comptée', () => {
  const l = (id, d, fam = 'entity', ed = 'java') => reglagesSansPorteur(fam, ed, d, id);
  assert.deepEqual(l('minecraft:cow', { NoAI: 1, Silent: 1, Glowing: 1, HasVisualFire: 1, NoGravity: 1 }), ['NoAI', 'Silent', 'Glowing', 'HasVisualFire', 'NoGravity']); assert.deepEqual(l('minecraft:cow', { NoAI: 0, Silent: 0, NoGravity: 0 }), []);
  assert.deepEqual(l('minecraft:bee', { NoGravity: 1 }), [], 'vole déjà'); assert.deepEqual(l('minecraft:zombie', { LeftHanded: 1 }), [], 'mains vides'); assert.deepEqual(l('minecraft:zombie', { LeftHanded: 1, equipment: { mainhand: { id: 'minecraft:stick' } } }), ['LeftHanded']);
  assert.deepEqual(l('minecraft:armor_stand', { Small: 1, Marker: 1, NoBasePlate: 0 }), ['Small', 'Marker']); assert.deepEqual(l('minecraft:cow', { Small: 1 }), []);
  assert.deepEqual(l('minecraft:chest', { lock: { items: 'minecraft:stick' } }, 'block_entity'), ['lock']); assert.deepEqual(l('minecraft:skull', { profile: { name: 'a' } }, 'block_entity'), ['profile']); assert.deepEqual(l('minecraft:villager_v2', { SkinID: 3 }, 'entity', 'bedrock'), ['SkinID']);
  const v = J('minecraft:cow', { NoAI: 1 }, { Persistent: 1 }); assert.deepEqual(v.evidence.sans_porteur, ['NoAI']); juste(J('minecraft:cow', { NoAI: 0 }, { Persistent: 1 }));
  const n = sansSolution({ family: 'entity', expected: {}, aspects: {} }, 'data', v); assert.deepEqual([n.status, n.evidence.sans_solution], ['PARTIAL', true]);
});

test('R128-10 : composant d’objet sans porteur Bedrock = perte NORMALE ; porteur possible non mesuré, objet déjà perdu ou autre famille : non jugé', () => {
  const c = (nom, valeur = {}, plus = {}) => { const v = sansSolution({ family: 'item_stack', expected: { components: { [nom]: JSON.stringify(valeur) } }, aspects: { identity: { direct: 'EQUIV' } }, ...plus }, `component:${nom}`, notEvaluated('no-mccb-v1.1-rule-for-this-property')); return v.evaluated && v.evidence?.sans_solution === true; };
  for (const k of ['custom_data', 'item_model', 'food', 'rarity']) assert.ok(c(`minecraft:${k}`), k);
  for (const k of ['pot_decorations', 'lodestone_tracker', 'item_name']) assert.ok(!c(`minecraft:${k}`), k);
  assert.ok(c('minecraft:enchantments', { 'minecraft:sweeping_edge': 3 })); assert.ok(!c('minecraft:enchantments', { 'minecraft:sweeping_edge': 3, 'minecraft:sharpness': 1 }), 'un enchantement qui existe en Bedrock : non jugé ici');
  assert.ok(!c('minecraft:food', {}, { aspects: { identity: { direct: 'NA:edition-only' } } }), 'objet entier déjà compté'); assert.ok(!c('minecraft:food', {}, { family: 'player' }));
});

test('R128-11 : variante de climat jugée pour CHAQUE espèce (vache, cochon, poulet) — changée = écart, gardée = aucun, absente = non jugée', () => {
  for (const id of ['minecraft:cow', 'minecraft:pig', 'minecraft:chicken']) {
    const t = (v) => J(id, { variant: 'minecraft:cold' }, v ? { Persistent: 1, properties: { 'minecraft:climate_variant': v } } : { Persistent: 1 });
    assert.ok(ecarts(t('warm')).includes('variant'), `${id} : climat changé non vu`); assert.ok(!ecarts(t('cold')).includes('variant'), id); assert.ok(!ecarts(t(null)).includes('variant'), id);
  }
});

const sousB = (y, entrees, cellule) => { // sous-chunk v9 à états : `cellule(x, y, z)` → rang dans `entrees` (4 au plus)
  const mots = Buffer.alloc(1024); for (let i = 0; i < 4096; i++) { const v = cellule(i >> 8, (y << 4) + (i & 15), (i >> 4) & 15), o = Math.floor(i / 16) * 4; mots.writeUInt32LE((mots.readUInt32LE(o) | (v << ((i % 16) * 2))) >>> 0, o); }
  const n = Buffer.alloc(4); n.writeInt32LE(entrees.length); return Buffer.concat([Buffer.from([9, 1, y & 255, 2 << 1]), mots, n, ...entrees.map(([nom, st]) => nbtLE({ name: T.str(nom), states: T.c(st), version: T.i(18168865) }))]);
};
test('R128-12 : bourgeon d’améthyste écrit avec l’ancienne clé — lu comme le jeu le traduit ; autre bloc ou vraie clé présente : inchangé', () => {
  const lu = (nom, st) => mondeBedrock({ chunks: { '0,0,0': { '47:0': sousB(0, [['minecraft:air', {}], [nom, st]], (x, y, z) => (x === 1 && y === 1 && z === 1 ? 1 : 0)) } } }).blockAt(0, 1, 1, 1).states;
  for (const [n, f] of ['down', 'up', 'north', 'south', 'west', 'east'].entries()) assert.deepEqual(lu('minecraft:large_amethyst_bud', { facing_direction: T.i(n) }), { 'minecraft:block_face': f });
  assert.equal(lu('minecraft:small_amethyst_bud', { facing_direction: T.i(2), 'minecraft:block_face': T.str('up') })['minecraft:block_face'], 'up'); assert.equal(Number(lu('minecraft:barrel', { facing_direction: T.i(2) }).facing_direction), 2);
});
test('R128-12 : colonne de bulles à l’envers — perte gardée par le jeu ; corrigée seulement si un tick programmé porte sur sa cellule du bas', () => {
  const E = [['minecraft:water', { liquid_depth: T.i(0) }], ['minecraft:magma', {}], ['minecraft:bubble_column', { drag_down: T.b(0) }], ['minecraft:soul_sand', {}]];
  const col = (base) => (x, y, z) => (x === 3 && z === 4 ? (y === 5 ? base : y > 5 ? 2 : 0) : 0);
  const w = (ty, base = 1) => mondeBedrock({ chunks: { '0,0,0': { '47:0': sousB(0, E, col(base)), '47:1': sousB(1, E, col(base)), ...(ty === null ? {} : { 51: nbtLE({ currentTick: T.i(0), tickList: T.lc([T.c({ blockState: T.c({ name: T.str('minecraft:bubble_column') }), x: T.i(3), y: T.i(ty), z: T.i(4) })]) }) }) } } });
  const l = (m) => [6, 12, 16, 25].map((y) => Number(m.blockAt(0, 3, y, 4).states.drag_down));
  assert.deepEqual(l(w(null)), [0, 0, 0, 0], 'aucun tick : état faux gardé'); assert.deepEqual(l(w(12)), [0, 0, 0, 0], 'tick au milieu : sans effet'); assert.deepEqual(l(w(6)), [1, 1, 1, 1], 'tick en bas : colonne corrigée, sous-chunk du dessus compris');
  assert.deepEqual(l(w(6, 3)), [0, 0, 0, 0], 'sable des âmes : monte');
});

test('R128-13 : entonnoir sans délai = 0, passerelle à sortie [0,0,0] = sans sortie ; vrai écart gardé', () => {
  const h = (a, b) => ecarts(J('minecraft:hopper', { TransferCooldown: a }, b === undefined ? {} : { TransferCooldown: b }, 'block_entity')); assert.deepEqual(h(0), []); assert.equal(J('minecraft:hopper', { TransferCooldown: 0 }, {}, 'block_entity')?.status, 'PASS', '0 = absent : comparé, juste'); assert.deepEqual(h(8), ['TransferCooldown']); assert.deepEqual(h(8, 8), []);
  const g = (s, t) => ecarts(J('minecraft:end_gateway', s, t, 'block_entity')).includes('exit_pos'); assert.ok(!g({ ExactTeleport: 1 }, { ExitPortal: [0, 0, 0], ExactTeleport: 1 })); assert.ok(g({}, { ExitPortal: [5, 60, 5] })); assert.ok(g({ exit_portal: [5, 60, 5], exit_pos: [5, 60, 5] }, { ExitPortal: [0, 0, 0] }));
});

test('R128-14 : minuteur de ponte et d’écaille, rayon du cristal, lapin tueur — perdus = comptés ; bébé et valeur gardée : aucun écart', () => {
  for (const [id, k] of [['minecraft:chicken', 'EggLayTime'], ['minecraft:armadillo', 'scute_time']]) {
    const e = (t, s = {}) => ecarts(J(id, { [k]: 4338, ...s }, { Persistent: 1, ...t })).includes(k);
    assert.ok(e({}), `${id} : minuteur perdu`); assert.ok(e({ entries: [{ SpawnTimer: 9000 }] })); assert.ok(!e({ entries: [{ SpawnTimer: 4338 }] })); assert.ok(!e({}, { Age: -100 }), 'bébé');
  }
  const c = (t) => ecarts(J('minecraft:end_crystal', { beam_target: [1, 2, 3], ShowBottom: 1 }, { ShowBottom: 1, ...t })).includes('beam_target'); assert.ok(c({})); assert.ok(!c({ BlockTargetX: 1, BlockTargetY: 2, BlockTargetZ: 3 })); assert.ok(c({ BlockTargetX: 1, BlockTargetY: 2, BlockTargetZ: 9 }));
  assert.deepEqual(reglagesSansPorteur('entity', 'java', { RabbitType: 99 }, 'minecraft:rabbit'), ['RabbitType']); assert.deepEqual(reglagesSansPorteur('entity', 'java', { RabbitType: 1 }, 'minecraft:rabbit'), []);
});

const JO = (id, components = {}) => ({ id, count: 1, components }), BO = (Name, tag = {}, Damage = 0) => ({ Name, Count: 1, Damage, tag });
const SINISTRE = { 'minecraft:item_name': { translate: 'block.minecraft.ominous_banner' }, 'minecraft:rarity': 'uncommon', 'minecraft:tooltip_display': { hidden_components: ['minecraft:banner_patterns'] }, 'minecraft:banner_patterns': [{ color: 'cyan', pattern: 'minecraft:rhombus' }] };
test('R128-15 : tranchant affilé et composants sans porteur comptés aussi dans un objet tenu, encadré ou rangé, à côté d’autres enchantements', async () => {
  const D = await import('../../lib/details-objet.mjs'); const e = (a, b) => D.ecartsDetails('java', a, b);
  const epee = JO('minecraft:iron_sword', { 'minecraft:enchantments': { 'minecraft:mending': 1, 'minecraft:sweeping_edge': 2 } }), ferB = BO('minecraft:iron_sword', { ench: [{ id: 26, lvl: 1 }] });
  assert.deepEqual([e(epee, ferB).ecarts.length, e(epee, ferB).incompatibles.length], [0, 1]);
  assert.equal(e(JO('minecraft:iron_sword', { 'minecraft:enchantments': { 'minecraft:mending': 1 } }), ferB).incompatibles.length, 0, 'enchantement gardé : rien de perdu');
  const boite = e(JO('minecraft:white_shulker_box', { 'minecraft:container': [{ slot: 0, item: epee }] }), BO('minecraft:white_shulker_box', { Items: [{ ...ferB, Slot: 0 }] })); assert.deepEqual([boite.ecarts.length, boite.incompatibles.length], [0, 1], 'rangé dans une boîte');
  const m = e(JO('minecraft:stick', { 'minecraft:custom_data': { a: 1 }, 'minecraft:pot_decorations': ['minecraft:brick'] }), BO('minecraft:stick')); assert.deepEqual([m.incompatibles.length, m.nonJuges.length], [1, 1], 'sans porteur compté, porteur non mesuré non jugé');
  const v = D.verdictDetails([D.verdictDetailsTenus('java', [{ slot: 0, id: 'minecraft:iron_sword', count: 1, semx: JSON.stringify(epee) }], [{ slot: 0, id: 'minecraft:iron_sword', count: 1, semantic: JSON.stringify(ferB) }])], 'player.details.direct');
  assert.equal(sansSolution({ family: 'player', locator: {}, expected: {}, aspects: {} }, 'details', v).status, 'PARTIAL', 'perte de gravité normale, jamais PASS');
});
test('R128-16 : bannière sinistre — gardée = `Type` 1, devenue blanche ou inventée = écart ; sa rareté n’est pas une perte', async () => {
  const D = await import('../../lib/details-objet.mjs'), S = await import('../../lib/sans-solution.mjs'); const j = JO('minecraft:white_banner', SINISTRE), b1 = BO('minecraft:banner', { Type: 1 }), b0 = BO('minecraft:banner', {}, 15);
  const ok = D.ecartsDetails('java', j, b1); assert.deepEqual([ok.compares, ok.ecarts.length, ok.nonJuges.length, ok.incompatibles.length], [1, 0, 0, 0]);
  assert.deepEqual(D.ecartsDetails('java', j, b0).ecarts.map((x) => x.detail), ['mccb:banniere_sinistre']); assert.deepEqual(D.ecartsDetails('java', JO('minecraft:white_banner'), b1).ecarts.map((x) => x.detail).includes('mccb:banniere_sinistre'), true, 'inventée');
  assert.deepEqual(D.ecartsDetails('bedrock', b1, j).ecarts, []); assert.equal(D.ecartsDetails('bedrock', b1, JO('minecraft:white_banner')).ecarts.length, 1);
  assert.equal(S.composantSansPorteur('minecraft:rarity', '"uncommon"', SINISTRE), false); assert.equal(S.composantSansPorteur('minecraft:rarity', '"epic"', {}), true);
});

test('R128-17 : clé absente d’un bloc-entité Bedrock = valeur que le jeu réécrit, pour ce bloc seulement ; autre valeur, autre bloc ou `auto` : comparés', async () => {
  const { gameReadMap } = await import('../../lib/nbt.mjs'); const g = (id, o) => Object.keys(gameReadMap({ id: `"${id}"`, ...o }, { root: 'bedrock-block-entity' })).filter((k) => k !== 'id');
  assert.deepEqual(g('CommandBlock', { powered: '0b', ExecuteOnFirstTick: '0b', LastExecution: '0L', LastOutput: '""', LastOutputParams: '[]', TrackOutput: '1b' }), []);
  assert.deepEqual(g('CommandBlock', { powered: '1b', TrackOutput: '0b', auto: '0b' }), ['powered', 'TrackOutput', 'auto']); assert.deepEqual(g('Mystere', { powered: '0b', Findable: '0b' }), ['powered', 'Findable']);
  assert.deepEqual(g('MobSpawner', { DisplayEntityWidth: '0.800000011920929f', SpawnCount: '4s' }), []); assert.deepEqual(g('MobSpawner', { SpawnCount: '0s' }), ['SpawnCount']);
  const h = (a, b) => ecarts(J('minecraft:hopper', { TransferCooldown: a }, { TransferCooldown: b }, 'block_entity')); assert.deepEqual([h(-1, 0), h(0, 0), h(8, 0)], [[], [], ['TransferCooldown']]);
  assert.deepEqual(ecarts(Bk('Hopper', { TransferCooldown: 0 }, { TransferCooldown: -1 }, 'block_entity')), []);
});
test('R128-18 : enchantements d’un objet Bedrock = un ensemble au retour ; niveau ou enchantement changé = écart', async () => {
  const { gameRead } = await import('../../lib/nbt.mjs'); const g = (...l) => gameRead(`{ench:[${l.map(([i, n]) => `{id:${i}s,lvl:${n}s}`).join(',')}]}`.replace(/(\w+):/g, '"$1":'), { root: 'bedrock-item-tag' });
  assert.equal(g([18, 3], [15, 3]), g([15, 3], [18, 3])); assert.notEqual(g([18, 3], [15, 3]), g([15, 2], [18, 3])); assert.notEqual(g([18, 3], [15, 3]), g([15, 3]));
});
test('R128-19 : `Motion` absent d’une entité Java = immobile ; vitesse réelle perdue = écart', () => {
  const m = (source, target, ed = 'bedrock') => ecarts(crossData('entity', ed, f({ Invulnerable: 0 }), f({}), ['minecraft:minecart'], { source, target })).includes('Motion');
  assert.ok(!m([0, 0, 0], undefined)); assert.ok(m([0, 1, 0], undefined)); assert.ok(m([0, 0, 0], [0, 1, 0])); assert.ok(m([0, 0, 0], undefined, 'java'), 'vers Bedrock : non mesuré, inchangé');
});
test('R128-20 : remise d’un villageois soigné — perdue au prix de base = écart ; prix réduit écrit, ou réputation gardée = aucun', () => {
  const S = { LowTierCuredDiscount: -25, HighTierCuredDiscount: -20, TradeTier: 0, Offers: { Recipes: [{ tier: 0, buyA: { Name: 'minecraft:paper', Count: 24 }, sell: { Name: 'minecraft:emerald', Count: 1 }, priceMultiplierA: 0.05 }] } };
  const T = (n, o = {}) => ({ Offers: { Recipes: [{ buy: { id: 'minecraft:paper', count: n }, sell: { id: 'minecraft:emerald', count: 1 }, priceMultiplier: 0.05 }] }, ...o }), e = (s, t) => ecarts(Bk('minecraft:villager_v2', s, t)).includes('remise_de_soin');
  assert.ok(e(S, T(24))); assert.ok(!e(S, T(18))); assert.ok(!e(S, T(24, { Gossips: [{ Type: 'major_positive', Value: 20, Target: [1, 2, 3, 4] }, { Type: 'minor_positive', Value: 25, Target: [1, 2, 3, 4] }] })));
  assert.ok(!e({ ...S, LowTierCuredDiscount: 0, HighTierCuredDiscount: 0 }, T(24)), 'jamais soigné : rien à perdre');
});
test('R128-21 : ruche d’une abeille et point d’attache du ghast heureux — perdus = écart, dans les deux sens', () => {
  for (const [id, k] of [['minecraft:bee', 'hive_pos'], ['minecraft:happy_ghast', 'home_pos']]) {
    const b = (t) => ecarts(Bk(id, { HomePos: [-48, 64, 6] }, t)).includes(k); assert.ok(b({}), id); assert.ok(b({ HivePos: { X: -48, Y: 64, Z: 6 } })); assert.ok(b({ [k]: [0, 64, 6] })); assert.ok(!b({ [k]: [-48, 64, 6] }));
    const j = (t) => ecarts(J(id, { [k]: [8, 70, 9] }, { Persistent: 1, ...t })).includes(k); assert.ok(j({})); assert.ok(!j({ HomePos: [8, 70, 9] }));
  }
});
test('R128-22 : couleur libre d’un feu d’artifice dite et comptée, teinture exacte non ; copie d’un livre comparée', async () => {
  const D = await import('../../lib/details-objet.mjs'); const e = (a, b) => D.ecartsDetails('java', a, b); const star = (c) => JO('minecraft:firework_star', { 'minecraft:firework_explosion': { shape: 'star', colors: c } });
  assert.equal(e(star([16711680]), BO('minecraft:firework_star')).incompatibles.length, 1); assert.equal(e(star([0xb3312c]), BO('minecraft:firework_star')).incompatibles.length, 0);
  const L = (generation) => JO('minecraft:written_book', { 'minecraft:written_book_content': { title: { raw: 'T' }, author: 'A', pages: [{ raw: 'p' }], ...(generation ? { generation } : {}) } }), B = (generation) => BO('minecraft:written_book', { title: 'T', author: 'A', pages: [{ text: 'p' }], ...(generation === undefined ? {} : { generation }) });
  const k = (a, b) => e(a, b).ecarts.map((x) => x.detail); assert.deepEqual([k(L(2), B(2)), k(L(2), B(0)), k(L(0), B(0)), k(L(0), B(1))], [[], ['mccb:generation_livre'], [], ['mccb:generation_livre']]);
});
test('R128-23 : monde plat Bedrock sans couches écrites = monde plat classique ; autres couches = écart ; texte illisible = non évalué', async () => {
  const { generateur, generateurRetour, generateurAller } = await imp('families/world.mjs');
  const g = async (t) => (await generateur('bedrock', { level: T.c({ Generator: T.i(2), ...(t === undefined ? {} : { FlatWorldLayers: T.str(t) }) }), named: new Map() })).dims[OW];
  const ecrit = (n) => JSON.stringify({ biome_id: 1, block_layers: [['bedrock', 1], ['dirt', n], ['grass_block', 1]].map(([b, count]) => ({ block_name: `minecraft:${b}`, count })), world_version: 'version.post_1_18' });
  const rien = await g(); assert.equal(generateurRetour('bedrock', await g(ecrit(2)), rien).status, 'PASS'); assert.equal(generateurRetour('bedrock', await g(ecrit(3)), rien).status, 'FAIL');
  const J3 = (n) => ({ type: 'flat', couches: [['bedrock', 1], ['dirt', n], ['grass_block', 1]].map(([b, hauteur]) => ({ bloc: `minecraft:${b}`, hauteur })), biome: 'minecraft:plains' });
  assert.equal(generateurAller('java', J3(2), rien).status, 'PASS'); assert.equal(generateurAller('java', J3(3), rien).status, 'FAIL'); assert.equal(generateurAller('java', J3(2), await g('')).evaluated, false);
});
test('R128-24 : joueur à l’aller — saturation, fatigue, absorption, générique vu, dernière mort, épaules, temps sans dormir et recettes ; absent = défaut du jeu ; reste nommé', async () => {
  const { persistantDirect: p } = await imp('families/player.mjs'), j = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)]));
  const JA = j({ foodSaturationLevel: 2, foodExhaustionLevel: 0.5, AbsorptionAmount: 4, seenCredits: 1, LastDeathLocation: { dimension: 'minecraft:the_nether', pos: [8, -176, 8] }, ShoulderEntityLeft: { id: 'minecraft:parrot' }, recipeBook: { recipes: ['a', 'b'] }, XpSeed: 7 });
  const at = (s, f, a) => [['player.saturation', s], ['player.exhaustion', f], ['absorption', a]].map(([n, Current]) => ({ Name: `minecraft:${n}`, Current }));
  const BE = j({ Attributes: at(2, 0.5, 4), HasSeenCredits: 1, DeathDimension: 1, DeathPositionX: 8, DeathPositionY: -176, DeathPositionZ: 8, recipe_unlocking: { unlocked_recipes: ['x'] } });
  const sec = { secondaire: { LeftShoulderRiderID: 'occupée', TimeSinceRest: 90 } }, TOUT = ['saturation', 'fatigue', 'absorption', 'generique_vu', 'derniere_mort', 'epaules', 'sans_dormir', 'recettes'], k = (v) => v.evidence.differing_keys ?? [];
  assert.equal(p('java', JA, BE, { source: { repos: 90 }, sortie: sec }).status, 'PASS'); assert.equal(p('bedrock', BE, JA, { source: sec, sortie: { repos: 90 } }).status, 'PASS');
  assert.deepEqual(k(p('java', JA, {}, { source: { repos: 90 }, sortie: {} })), TOUT); assert.deepEqual(k(p('bedrock', BE, {}, { source: sec, sortie: { repos: 0 } })), TOUT); assert.ok(p('bedrock', BE, {}).evidence.minor_only);
  assert.deepEqual(k(p('bedrock', j({ Attributes: at(5, 0, 0), HasSeenCredits: 0 }), {})), [], 'défauts du jeu : rien de perdu'); assert.deepEqual(k(p('java', {}, {}, { source: { repos: undefined }, sortie: sec })), ['epaules'], 'statistiques illisibles : temps non jugé');
  const v = p('java', JA, BE, { source: { repos: 90 }, sortie: sec }); assert.deepEqual(v.evidence.non_juges, ['XpSeed', 'recipeBook']);
});
test('R128-25 : golem de fer construit ou de village, nautile zombie de corail — perdus = écart ; origine non écrite en Bedrock : non jugée', () => {
  const g = (j, defs) => J('minecraft:iron_golem', { PlayerCreated: j }, { definitions: defs }), P = '+minecraft:player_created', V = '+minecraft:village_created';
  assert.deepEqual([g(1, [P]), g(1, [V]), g(0, [V]), g(0, [P])].map((v) => ecarts(v).includes('PlayerCreated')), [false, true, false, true]); assert.ok(!ecarts(g(1, ['+minecraft:iron_golem'])).includes('PlayerCreated'));
  const n = (variant, v) => ecarts(J('minecraft:zombie_nautilus', { variant }, { Persistent: 1, ...(v ? { properties: { 'minecraft:variant': v } } : {}) })).includes('variant');
  assert.deepEqual([n('minecraft:warm', 'coral'), n('minecraft:warm', 'default'), n('minecraft:warm'), n('minecraft:temperate'), n('minecraft:temperate', 'temperate'), n('minecraft:warm', 'warm')], [false, true, true, false, false, true]);
  assert.ok(ecarts(Bk('minecraft:zombie_nautilus', { properties: { 'minecraft:variant': 'coral' } }, {})).includes('variant'));
});
const xyz = (fn) => (i) => fn(i & 15, i >> 8, (i >> 4) & 15); // sectionJ numérote ses cellules y, z, x
test('R128-26 : entrée de palette relue comme le jeu — clé ancienne traduite, `lava_cauldron`, valeur du mauvais type = défaut ; clé actuelle présente ou inconnue : inchangée', () => {
  const lu = (nom, st) => { const b = mondeBedrock({ chunks: { '0,0,0': { '47:0': sousB(0, [['minecraft:air', {}], [nom, st]], (x, y, z) => (x === 1 && y === 1 && z === 1 ? 1 : 0)) } } }).blockAt(0, 1, 1, 1); return [b.name.slice(10), b.states]; };
  for (const [n, c] of ['south', 'west', 'north', 'east'].entries()) assert.deepEqual(lu('minecraft:carved_pumpkin', { direction: T.i(n) }), ['carved_pumpkin', { 'minecraft:cardinal_direction': c }]);
  assert.deepEqual(lu('minecraft:chest', { facing_direction: T.i(5) }), ['chest', { 'minecraft:cardinal_direction': 'east' }]); assert.deepEqual(lu('minecraft:chest', { facing_direction: T.i(5), 'minecraft:cardinal_direction': T.str('north') })[1]['minecraft:cardinal_direction'], 'north');
  assert.deepEqual(lu('minecraft:lava_cauldron', { fill_level: T.i(6), cauldron_liquid: T.str('lava') }), ['cauldron', { fill_level: 6, cauldron_liquid: 'lava' }]); assert.deepEqual(lu('minecraft:brain_coral_wall_fan', { dead_bit: T.b(1), coral_direction: T.i(1) }), ['dead_brain_coral_wall_fan', { coral_direction: 1 }]);
  assert.deepEqual(lu('minecraft:sculk_shrieker', { can_summon: T.str('true'), active: T.b(0) }), ['sculk_shrieker', { active: 0 }]); assert.deepEqual(lu('minecraft:sculk_shrieker', { can_summon: T.b(1) })[1], { can_summon: 1 }); assert.deepEqual(lu('minecraft:stone', { mccb_inconnue: T.i(3) })[1], { mccb_inconnue: 3 });
});
const REG = process.env.MCCB_JAVA_REPORTS ? false : 'blocks.json (26.3) absent';
test('R128-27 : cloche et petite feuille tombante — orientation jugée ; demi-tour d’une cloche au sol accepté, pas contre un mur', { skip: REG }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs'), ok = (n, props, tn, states) => etatDirect('java', { name: n, props }, { name: tn, states }).ok;
  const cl = (attachment, facing, a, direction) => ok('minecraft:bell', { attachment, facing, powered: 'false' }, 'minecraft:bell', { attachment: a, direction, toggle_bit: 0 });
  assert.deepEqual([0, 1, 2, 3].map((d) => cl('floor', 'north', 'standing', d)), [true, false, true, false]); assert.deepEqual([0, 1, 2, 3].map((d) => cl('single_wall', 'west', 'side', d)), [false, false, false, true]);
  const fe = (facing, c) => ok('minecraft:small_dripleaf', { facing, half: 'lower', waterlogged: 'false' }, 'minecraft:small_dripleaf_block', { 'minecraft:cardinal_direction': c, upper_block_bit: 0 });
  assert.deepEqual(['north', 'south', 'east', 'west'].map((c) => fe('north', c)), [true, false, false, false]); assert.deepEqual(['north', 'south', 'east', 'west'].map((c) => fe('east', c)), [false, false, true, false]);
});
test('R128-27 : pot décoré — tessons comparés par côté du monde : demi-tour avec la liste retournée = même pot, tourné sans la liste = écart ; orientation illisible = non jugé', () => {
  const j = { sherds: { back: 'minecraft:a', left: 'minecraft:b', right: 'minecraft:c', front: 'minecraft:d' } }, L4 = (...l) => ({ sherds: l.map((x) => `minecraft:${x}`) });
  const v = (t, source, sortie, s = j) => crossData('block_entity', 'java', f(s), f(t), ['minecraft:decorated_pot'], undefined, [], source === undefined ? {} : { toursPot: { source, sortie } });
  assert.equal(v(L4('a', 'b', 'c', 'd'), 0, 0).status, 'PASS'); assert.equal(v(L4('d', 'c', 'b', 'a'), 0, 2).status, 'PASS', 'même aspect'); assert.equal(v(L4('c', 'a', 'd', 'b'), 0, 1).status, 'PASS', 'quart de tour compensé');
  for (const [l, s, t] of [[['a', 'b', 'c', 'd'], 0, 2], [['a', 'b', 'c', 'd'], 1, 0], [['d', 'c', 'b', 'a'], 0, 0], [['a', 'c', 'b', 'd'], 0, 0], [['a', 'b', 'c', 'x'], 0, 0]]) assert.deepEqual(ecarts(v(L4(...l), s, t)), ['sherds'], `${l} ${s}→${t}`);
  assert.equal(v(L4('a', 'b', 'c', 'd')).status, 'PASS'); assert.equal(v(L4('d', 'c', 'b', 'a')).evaluated, false); assert.deepEqual(ecarts(v(L4('a', 'b', 'c', 'x'))), ['sherds']); assert.deepEqual(ecarts(v({}, 0, 0)), ['sherds']);
});
test('R128-27 : orientation du pot lue sur le bloc de la source et de la sortie', async () => {
  const pot = (d, l) => mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), '47:0': sousB(0, [['minecraft:air', {}], ['minecraft:decorated_pot', { direction: T.i(d) }]], (x, y, z) => (x === 1 && y === 1 && z === 1 ? 1 : 0)), 49: nbtLE({ id: T.str('DecoratedPot'), x: T.i(1), y: T.i(1), z: T.i(1), sherds: T.ls(l) }) } } });
  const src = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (x === 1 && y === 1 && z === 1 ? 'minecraft:decorated_pot[cracked=false,facing=north,waterlogged=false]' : 'minecraft:air')))], { block_entities: T.lc([T.c({ id: T.str('minecraft:decorated_pot'), x: T.i(1), y: T.i(1), z: T.i(1), sherds: T.c({ back: T.c({ id: T.str('minecraft:brick') }), front: T.c({ id: T.str('minecraft:prize_pottery_sherd') }) }) })]) }) } } });
  const s = (await sujetsDe('block_entity', 'java', src)).filter((x) => x.aspects.data); assert.equal(s.length, 1); const P = 'minecraft:prize_pottery_sherd', b = 'minecraft:brick';
  const note = async (d, l) => etat((await noter('block_entity', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', pot(d, l)), plus: { _terrainSource: { edition: 'java', world: src } } }))[0].res.data.direct);
  assert.equal(await note(0, [b, b, b, P]), 'PASS'); assert.equal(await note(2, [P, b, b, b]), 'PASS'); assert.match(await note(2, [b, b, b, P]), /FAIL|PARTIAL/); assert.match(await note(0, [P, b, b, b]), /FAIL|PARTIAL/);
});
test('R128-28 : propriétés que Java calcule des voisins — règles du jeu ; voisin illisible ou jugé différemment par les deux jeux : non jugé', async () => {
  const { jugerConnexions, voisinsConnexions } = await imp('lib/connexions-java.mjs'), b = (n, props = {}) => ({ name: `minecraft:${n}`, props }), N4 = (v) => ({ north: v, south: v, east: v, west: v });
  const V = { n: '0,0,-1', s: '0,0,1', e: '1,0,0', o: '-1,0,0', h: '0,1,0', b: '0,-1,0' };
  const faux = (x, vus = {}, src) => { const m = Object.fromEntries(Object.entries(vus).map(([k, v]) => [V[k] ?? k, v])); return jugerConnexions(x, (o) => (o.join() in m ? m[o.join()] : b('air')), src).faux.sort(); };
  const bar = (n, o = {}) => b(n, { ...N4('false'), waterlogged: 'false', ...o }), F = bar('oak_fence');
  assert.deepEqual(faux(F), []); assert.deepEqual(faux(F, { e: b('stone') }), ['east']); assert.deepEqual(faux(bar('oak_fence', { east: 'true' }), { e: b('stone') }), []); assert.deepEqual(faux(bar('oak_fence', { east: 'true' }), { e: b('barrier') }), ['east'], 'bloc invisible : jamais relié');
  assert.deepEqual(faux(F, { e: b('spruce_fence', { ...N4('false'), waterlogged: 'false' }) }), ['east']); assert.deepEqual(faux(F, { e: b('nether_brick_fence', { ...N4('false'), waterlogged: 'false' }) }), []); assert.deepEqual(faux(F, { e: undefined }), []); assert.deepEqual(faux(bar('oak_fence', { east: 'true' }), { e: undefined }), [], 'chunk voisin absent : non jugé'); assert.deepEqual(faux(bar('oak_fence', { east: 'true' })), ['east']); assert.deepEqual(faux(F, { e: b('honey_block'), o: b('jigsaw', { orientation: 'north_up' }) }), []);
  const g = (facing) => b('oak_fence_gate', { facing, in_wall: 'false', open: 'false', powered: 'false' }); assert.deepEqual([faux(F, { e: g('north') }), faux(F, { e: g('east') })], [['east'], []]);
  const P = bar('glass_pane'); assert.deepEqual(faux(P, { n: b('cobblestone_wall', { ...N4('none'), up: 'true', waterlogged: 'false' }), s: b('red_shulker_box', { facing: 'up' }) }), ['north']); assert.deepEqual(faux(P, { n: F }), []);
  const E = (facing, shape = 'straight', half = 'bottom') => b('oak_stairs', { facing, half, shape, waterlogged: 'false' }); assert.deepEqual(faux(E('north')), []);
  assert.deepEqual([faux(E('north', 'outer_left'), { n: E('west') }), faux(E('north', 'outer_right'), { n: E('east') }), faux(E('north', 'inner_left'), { s: E('west') }), faux(E('north', 'inner_right'), { s: E('east') })], [[], [], [], []]); assert.deepEqual(faux(E('north'), { n: E('west') }), ['shape']); assert.deepEqual(faux(E('north'), { n: E('west', 'straight', 'top') }), []);
  const R = (v, power = '0') => b('redstone_wire', { ...N4('none'), ...v, power }), RB = (v) => ({ name: 'minecraft:redstone_wire', states: v }), pt = Object.fromEntries(['north', 'south', 'east', 'west'].map((d) => [`redstone_${d}`, 'none'])), sol = { b: b('stone') };
  assert.deepEqual(faux(R(N4('side')), sol, RB({})), []); assert.deepEqual(faux(R({}), sol, RB({})), ['east', 'north', 'south', 'west'], 'point écrit à la place de la croix'); assert.deepEqual(faux(R({}), sol, RB(pt)), []);
  assert.deepEqual(faux(R({ east: 'side', west: 'side' }), { ...sol, o: R({}) }), []); assert.deepEqual(faux(R({ west: 'side' }), { ...sol, o: R({}) }), ['east']); assert.deepEqual(faux(R({ east: 'up', west: 'side' }), { ...sol, e: b('stone'), '1,1,0': R({}) }), []); assert.deepEqual(faux(R({ east: 'side', west: 'side' }), { ...sol, e: b('air'), '1,-1,0': R({}) }), []);
  const f0 = b('fire', { ...N4('false'), up: 'false', age: '0' }); assert.deepEqual(faux(f0, { b: b('stone'), e: b('oak_planks') }), []); assert.deepEqual(faux(f0, { e: b('oak_planks') }), ['east']); assert.deepEqual(faux(f0, { e: b('campfire', { facing: 'north', lit: 'true', signal_fire: 'false', waterlogged: 'false' }) }), []);
  const li = (up, o = {}) => b('vine', { ...N4('false'), up, ...o }), LB = (n) => ({ name: 'minecraft:vine', states: { vine_direction_bits: n } });
  assert.deepEqual(faux(li('false'), {}, LB(0)), ['up'], 'liane au plafond devenue invisible'); assert.deepEqual(faux(li('true'), {}, LB(0)), []); assert.deepEqual(faux(li('true', { north: 'true' }), {}, LB(4)), ['up']); assert.deepEqual([faux(li('true', { north: 'true' }), { h: b('stone') }, LB(4)), faux(li('false', { north: 'true' }), { h: b('stone') }, LB(4))], [[], []]);
  const porte = (half, o = {}) => b('oak_door', { half, facing: 'north', hinge: 'left', open: 'false', powered: 'false', ...o }); assert.deepEqual(faux(porte('upper'), { b: porte('lower', { open: 'true', hinge: 'right' }) }), ['open']); assert.deepEqual(faux(porte('lower'), { h: porte('upper', { hinge: 'right' }) }), ['hinge']); assert.deepEqual(faux(porte('lower')), []);
  assert.deepEqual(faux(b('grass_block', { snowy: 'false' }), { h: b('snow', { layers: '1' }) }), ['snowy']); assert.deepEqual(faux(b('note_block', { instrument: 'harp', note: '0', powered: 'false' }), { b: b('oak_planks') }), ['instrument']); assert.deepEqual(faux(b('campfire', { facing: 'north', lit: 'true', signal_fire: 'false', waterlogged: 'false' }), { b: b('hay_block', { axis: 'y' }) }), ['signal_fire']);
  const rep = (facing, o = {}) => b('repeater', { facing, delay: '1', locked: 'false', powered: 'false', ...o }); assert.deepEqual(faux(rep('north'), { e: rep('east', { powered: 'true' }) }), ['locked']); assert.deepEqual(faux(rep('north'), { e: rep('west', { powered: 'true' }) }), []); assert.equal(voisinsConnexions('minecraft:stone'), null);
});
test('R128-28 : jugées dans les familles block et terrain, à l’aller B → J, bord de chunk compris', async () => {
  const src = mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), '47:0': sousB(0, [['minecraft:air', {}], ['minecraft:oak_fence', {}], ['minecraft:stone', {}]], (x, y, z) => (y === 1 && z === 1 && x === 15 ? 1 : 0)), 54: Buffer.from([2, 0, 0, 0]) }, '0,1,0': { 44: Buffer.from([42]), '47:0': sousB(0, [['minecraft:air', {}], ['minecraft:stone', {}]], (x, y, z) => (y === 1 && z === 1 && x === 0 ? 1 : 0)), 54: Buffer.from([2, 0, 0, 0]) } } });
  const sortie = (est) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (y === 1 && z === 1 && x === 15 ? `minecraft:oak_fence[east=${est},north=false,south=false,waterlogged=false,west=false]` : 'minecraft:air')))]), '1,0': chunkJ([sectionJ(0, xyz((x, y, z) => (y === 1 && z === 1 && x === 0 ? 'minecraft:stone' : 'minecraft:air')))]) } } });
  const t = (await sujetsDe('terrain', 'bedrock', src)).filter((x) => x.locator.chunk?.[0] === 0), source = { edition: 'bedrock', world: src };
  const note = async (est) => { const w = await vue('java', await sortie(est)); const B = [{ id: 'x', family: 'block', locator: { dim: OW, pos: [15, 1, 1] }, expected: { name: 'minecraft:oak_fence', states: {}, targets: ['minecraft:oak_fence'] }, aspects: { state: { direct: 'TABLE', roundtrip: 'EQUAL' } } }];
    return [etat((await noter('terrain', t, { source, direct: w }))[0].res.states.direct), etat((await noter('block', B, { source, direct: w }))[0].res.state.direct)]; };
  assert.deepEqual(await note(true), ['PASS', 'PASS']); assert.deepEqual(await note(false), ['FAIL', 'FAIL']);
});
test('R128-29 : état que l’autre édition ne porte pas — perte sans solution ; bedrock de l’End : rien de perdu', { skip: REG }, async () => {
  const { etatSansPorteur: e } = await imp('lib/etats-geyser.mjs'), B = (name, states) => ({ name: `minecraft:${name}`, states });
  assert.deepEqual(e('bedrock', B('purpur_block', { pillar_axis: 'x' }), OW), { perdu: ['pillar_axis'] }); assert.equal(e('bedrock', B('purpur_block', { pillar_axis: 'y' }), OW), null); assert.deepEqual(e('bedrock', B('bedrock', { infiniburn_bit: 1 }), OW), { perdu: ['infiniburn_bit'] }); assert.deepEqual(e('bedrock', B('bedrock', { infiniburn_bit: 1 }), END), { garde: true });
  assert.equal(e('bedrock', B('pumpkin', { 'minecraft:cardinal_direction': 'north' }), OW), null); assert.deepEqual(e('java', { name: 'minecraft:oak_hanging_sign', props: { attached: 'false', rotation: '3', waterlogged: 'false' } }, OW), { perdu: ['rotation'] }); assert.equal(e('java', { name: 'minecraft:stone', props: {} }, OW), null);
  assert.equal(sansSolution({ family: 'block', locator: {}, expected: {}, aspects: {} }, 'state', notEvaluated('block-state-without-carrier-in-target-edition', {})).status, 'FAIL');
});
test('R128-29 : feu éternel d’un pilier de l’End — éteint si `infiniburn_bit` vaut 0 ; sans feu dessus, clé nommée et non jugée', async () => {
  const src = await mondeJava({ chunks: { [END]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (x === 1 && z === 1 ? (y === 1 ? 'minecraft:bedrock' : y === 2 ? 'minecraft:fire[age=0,east=false,north=false,south=false,up=false,west=false]' : 'minecraft:air') : x === 3 && z === 3 && y === 1 ? 'minecraft:bedrock' : 'minecraft:air')))]) } } });
  const w = (feu, nu) => mondeBedrock({ chunks: { '2,0,0': { 44: Buffer.from([42]), 54: Buffer.from([2, 0, 0, 0]), '47:0': sousB(0, [['minecraft:air', {}], ['minecraft:bedrock', { infiniburn_bit: T.b(0) }], ['minecraft:bedrock', { infiniburn_bit: T.b(1) }], ['minecraft:fire', { age: T.i(0) }]], (x, y, z) => (x === 1 && z === 1 ? (y === 1 ? 1 + feu : y === 2 ? 3 : 0) : x === 3 && z === 3 && y === 1 ? 1 + nu : 0)) } } });
  const s = (await sujetsDe('terrain', 'java', src)).filter((x) => x.locator.chunk); const note = async (...a) => (await noter('terrain', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', w(...a)) }))[0].res.states.direct;
  assert.equal(etat(await note(1, 0)), 'PASS'); assert.equal((await note(1, 0)).evidence.proprietes_non_jugees.infiniburn_bit, 1); const v = await note(0, 1); assert.equal(etat(v), 'PARTIAL'); assert.equal(v.evidence.wrong, 1);
});
const dicoVoisins = (v) => { const b = nbtLE({ NeighborAwareBlockUpgradeVersion: T.i(v) }), n = Buffer.alloc(4); n.writeUInt32LE(1); return { nommes: { LevelChunkMetaDataDictionary: Buffer.concat([n, Buffer.from('b4f60d72b012224d', 'hex'), b]) }, cle: { 63: Buffer.from('b4f60d72b012224d', 'hex') } }; };
const CX = (l) => Object.fromEntries(['north', 'south', 'east', 'west'].map((d) => [`minecraft:connection_${d}`, T.b(l.includes(d) ? 1 : 0)]));
const paireB = (v, est, ouest, plus = {}) => { const d = v === null ? { nommes: {}, cle: {} } : dicoVoisins(v); return mondeBedrock({ nommes: d.nommes, chunks: { '0,0,0': { 44: Buffer.from([42]), 54: Buffer.from([2, 0, 0, 0]), ...d.cle, '47:0': sousB(0, [['minecraft:air', {}], ['minecraft:oak_fence', est], ['minecraft:oak_fence', ouest], ['minecraft:stone', {}]], (x, y, z) => (y === 1 && z === 1 ? (x === 4 ? 1 : x === 5 ? 2 : 0) : 0)), ...plus } } }); };
test('R128-30 : métadonnées du chunk — 8 = liaisons gardées, absentes ou 0–1 = recalculées, 2–7 = non mesuré', () => {
  for (const [v, r] of [[8, true], [9, true], [1, false], [0, false], [4, null], [null, false]]) assert.equal(paireB(v, {}, {}).liaisonsGardees(0, 0, 0), r, String(v));
  const w = mondeBedrock({ chunks: { '0,0,0': { 63: Buffer.from('0000000000000001', 'hex') } } }); assert.equal(w.liaisonsGardees(0, 0, 0), false, 'entrée introuvable'); assert.equal(w.liaisonsGardees(0, 5, 5), false);
});
test('R128-30 : liaisons Bedrock écrites — jugées à l’aller J → B et au retour quand le jeu les garde ; recalculées : jamais comptées', { skip: REG }, async () => {
  const src = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (y === 1 && z === 1 && (x === 4 || x === 5) ? `minecraft:oak_fence[east=${x === 4},north=false,south=false,waterlogged=false,west=${x === 5}]` : 'minecraft:air')))]) } } });
  const s = (await sujetsDe('terrain', 'java', src)).filter((x) => x.locator.chunk), B = [{ id: 'x', family: 'block', locator: { dim: OW, pos: [4, 1, 1] }, expected: { name: 'minecraft:oak_fence', props: { east: 'true', north: 'false', south: 'false', west: 'false', waterlogged: 'false' }, targets: ['minecraft:oak_fence'] }, aspects: { state: { direct: 'STATE_TABLE' } } }];
  const aller = async (w) => { const o = { source: { edition: 'java', world: src }, direct: await vue('bedrock', w) }; return [etat((await noter('terrain', s, o))[0].res.states.direct), etat((await noter('block', B, o))[0].res.state.direct)]; };
  assert.deepEqual(await aller(paireB(8, CX(['east']), CX(['west']))), ['PASS', 'PASS']); assert.deepEqual(await aller(paireB(8, CX([]), CX(['west']))), ['PARTIAL', 'FAIL']); assert.deepEqual(await aller(paireB(8, {}, CX(['west']))), ['PARTIAL', 'FAIL'], 'clé omise = aucune liaison');
  for (const v of [1, null]) assert.deepEqual(await aller(paireB(v, {}, {})), ['PASS', 'PASS'], 'recalculées par le jeu');
  const sB = paireB(1, {}, {}), t = (await sujetsDe('terrain', 'bedrock', sB)).filter((x) => x.locator.chunk), retour = async (w) => etat((await noter('terrain', t, { source: { edition: 'bedrock', world: sB }, retour: await vue('bedrock', w) }))[0].res.states.roundtrip);
  assert.equal(await retour(paireB(8, CX(['east']), CX(['west']))), 'PASS'); assert.equal(await retour(paireB(8, {}, {})), 'FAIL'); assert.equal(await retour(paireB(8, CX(['east', 'north']), CX(['west']))), 'PARTIAL'); assert.equal(await retour(paireB(1, {}, {})), 'PASS'); assert.equal(await retour(paireB(null, CX(['north']), {})), 'PASS');
});
test('R128-30 : règle des liaisons Bedrock — coin d’escalier, poudre, feu ; voisin inconnu non jugé', { skip: REG }, async () => {
  const { jugerLiaisonsBedrock } = await imp('lib/connexions-java.mjs'), { etatsJavaDe } = await imp('lib/etats-geyser.mjs'), b = (n, states = {}) => ({ name: `minecraft:${n}`, states });
  const j = (x, vus = {}) => jugerLiaisonsBedrock(x, (o) => (o.join() in vus ? vus[o.join()] : b('air')), (q) => etatsJavaDe(q.name, q.states))?.faux.sort();
  const E = (w, coin) => b('oak_stairs', { weirdo_direction: w, upside_down_bit: 0, 'minecraft:corner': coin }); // 0 est, 2 sud : coin mesuré `outer_right`
  assert.deepEqual(j(E(0, 'none')), []); assert.deepEqual(j(E(0, 'inner_left')), ['minecraft:corner:none->inner_left']); assert.deepEqual(j(E(0, 'outer_right'), { '1,0,0': E(2, 'none') }), []); assert.deepEqual(j(E(0, 'none'), { '1,0,0': E(2, 'none') }), ['minecraft:corner:outer_right->none']);
  assert.deepEqual(j(b('oak_fence'), { '1,0,0': b('stone') }), ['minecraft:connection_east:1->0']); assert.deepEqual(j(b('oak_fence', { 'minecraft:connection_east': 1 }), { '1,0,0': undefined }), []); assert.deepEqual(j(b('oak_fence', { 'minecraft:connection_east': 1 })), ['minecraft:connection_east:0->1']); assert.deepEqual(j(b('oak_fence'), { '1,0,0': b('honey_block') }), []); assert.equal(j(b('stone')), undefined);
  assert.deepEqual(j(b('fire', { age: 0, 'minecraft:connection_east': 1 }), { '0,-1,0': b('netherrack') }), ['minecraft:connection_east:0->1']); assert.deepEqual(j(b('redstone_wire', { redstone_signal: 0, redstone_east: 'side', redstone_west: 'side' }), { '0,-1,0': b('stone'), '1,0,0': b('redstone_wire', { redstone_signal: 0 }) }), []);
});
const relus = async (edition, famille, id, a, b) => { // clés qui diffèrent encore après R128-31, lues comme le jeu
  const { retirerDefautsRelus } = await imp('lib/defauts-relus.mjs'), { gameReadMap } = await imp('lib/nbt.mjs'), r = { root: `${edition}-${famille === 'entity' ? 'entity' : 'block-entity'}` };
  const x = gameReadMap(a, r), y = gameReadMap(b, r); retirerDefautsRelus(x, y, { edition, famille, id }); return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => x[k] !== y[k]).sort();
};
test('R128-31 : clé absente = valeur que le jeu lit alors (serveur 26.3) — cette valeur seulement, pour ce type seulement', async () => {
  const e = (id, a, b = {}) => relus('java', 'entity', `minecraft:${id}`, a, b);
  assert.deepEqual(await e('wolf', { CollarColor: '14b' }), []); assert.deepEqual(await e('wolf', {}, { CollarColor: '14b' }), []); assert.deepEqual(await e('wolf', { CollarColor: '3b' }), ['CollarColor']); assert.deepEqual(await e('wolf', { CollarColor: '14b' }, { CollarColor: '3b' }), ['CollarColor']);
  assert.deepEqual(await e('cow', { sound_variant: '"minecraft:classic"' }), []); assert.deepEqual(await e('cow', { sound_variant: '"minecraft:moody"' }), ['sound_variant']);
  assert.deepEqual(await e('experience_orb', { Count: '1', Health: '5s' }), []); assert.deepEqual(await e('experience_orb', { Count: '3', Health: '2s' }), ['Count', 'Health']); assert.deepEqual(await e('zombie', { CollarColor: '14b' }), ['CollarColor'], 'autre type : inconnu, compté');
  const v = '{"level":1,"profession":"minecraft:none","type":"minecraft:plains"}'; assert.deepEqual(await e('villager', { VillagerData: v, VillagerDataFinalized: '1b' }, { VillagerData: v }), []); assert.deepEqual(await e('villager', { VillagerData: v, VillagerDataFinalized: '1b' }), ['VillagerData', 'VillagerDataFinalized']);
  const g = (a, b) => relus('java', 'block_entity', 'minecraft:mob_spawner', a, b); assert.deepEqual(await g({ SpawnData: '{"entity":{}}' }, {}), []); assert.deepEqual(await g({ SpawnData: '{"entity":{"id":"minecraft:pig"}}' }, {}), ['SpawnData']);
  assert.deepEqual(await g({ SpawnData: '{"entity":{}}' }, { SpawnPotentials: '[{"data":{"entity":{"id":"minecraft:pig"}},"weight":1}]' }), ['SpawnData', 'SpawnPotentials'], 'le jeu tirerait un cochon');
});
test('R128-31 : clé absente en Bedrock = valeur que le serveur officiel réécrit ; texte, coffre, équipement et pose', async () => {
  const b = (id, x, y) => relus('bedrock', 'block_entity', id, x, y), e = (x, y) => relus('bedrock', 'entity', 'minecraft:armor_stand', x, y);
  const t = (o) => JSON.stringify({ Text: 'a', ...o }).replace(/:(\d)([,}])/g, ':$1b$2'), plein = { FilteredText: '', HideGlowOutline: 0, IgnoreLighting: 0, PersistFormatting: 0, TextOwner: '' };
  assert.deepEqual(await b('Sign', { FrontText: t(plein) }, { FrontText: t({}) }), []); assert.deepEqual(await b('Sign', { FrontText: t({ ...plein, PersistFormatting: 1 }) }, { FrontText: t({}) }), ['FrontText']); assert.deepEqual(await b('Sign', { FrontText: t({ ...plein, TextOwner: 'x' }) }, { FrontText: t({}) }), ['FrontText']);
  assert.deepEqual(await b('Chest', { pairlead: '1b' }, {}), []); assert.deepEqual(await b('Chest', { pairx: '4', pairz: '5', pairlead: '1b' }, { pairx: '4', pairz: '5' }), ['pairlead']);
  const o = (n) => `{"Name":"${n}","Count":${n ? 1 : 0}b,"Damage":0s,"WasPickedUp":0b}`, l = (...x) => `[${x.map(o).join(',')}]`, epee = 'minecraft:iron_sword';
  assert.deepEqual(await e({ Mainhand: l(epee), ItemInHand: o(epee) }, { Mainhand: l(epee) }), []); assert.deepEqual(await e({ Mainhand: l(epee), ItemInHand: o('minecraft:bow') }, { Mainhand: l(epee) }), ['ItemInHand']);
  assert.deepEqual(await e({ Armor: l(epee, '', '', '', '') }, { Armor: l(epee, '', '', '') }), []); assert.deepEqual(await e({ Armor: l(epee, '', '', '', epee) }, { Armor: l(epee, '', '', '') }), ['Armor']);
  assert.deepEqual(await e({ ChestItems: l('', '', '') }, { ChestItems: '[]' }), []); assert.deepEqual(await e({ ChestItems: l('', epee) }, { ChestItems: '[]' }), ['ChestItems']);
  assert.deepEqual(await e({ Pose: '{"LastSignal":0,"PoseIndex":3}' }, { Pose: '{"PoseIndex":3}' }), []); assert.deepEqual(await e({ Pose: '{"LastSignal":4,"PoseIndex":3}' }, { Pose: '{"PoseIndex":3}' }), ['Pose']); assert.deepEqual(await e({ Pose: '{"LastSignal":0,"PoseIndex":3}' }, { Pose: '{"PoseIndex":4}' }), ['Pose']);
});
const betes = (id, plus = {}) => mondeJava({ entites: { [OW]: { '0,0': { type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: T.ia([0, 0]), Entities: T.lc([T.c({ id: T.str(`minecraft:${id}`), UUID: T.ia([1, 2, 3, 4]), Pos: T.ld([1.5, 64, 1.5]), Motion: T.ld([0, 0, 0]), Rotation: T.lf([0, 0]), DeathTime: T.s(0), ...plus })]) } } } } });
const retourJ = async (id, a, b) => { const src = await betes(id, a), s = await sujetsDe('entity', 'java', src); return (await noter('entity', s, { source: { edition: 'java', world: src }, retour: await vue('java', await betes(id, b)) }))[0].res; };
const ecartsRetourJ = async (...x) => { const v = (await retourJ(...x)).data.roundtrip; return etat(v) === 'PASS' ? [] : v.evidence.differing_keys; };
test('R128-31 : au retour Java, une clé perdue à sa valeur par défaut n’est pas un écart, ni sur une entité, ni sur son cavalier, ni sur un bloc', async () => {
  const c = (n) => ({ CollarColor: T.b(n) }); assert.deepEqual(await ecartsRetourJ('wolf', c(14), {}), []); assert.deepEqual(await ecartsRetourJ('wolf', c(3), {}), ['CollarColor']);
  const { keyDetail } = await imp('lib/key-detail.mjs'), cav = (a) => keyDetail('Passengers', JSON.stringify([{ id: 'minecraft:chicken', ...a }]), JSON.stringify([{ id: 'minecraft:chicken' }]), 'java');
  assert.equal(cav({ sound_variant: 'minecraft:classic' }), 'TECHNICAL'); assert.notEqual(cav({ sound_variant: 'minecraft:picky' }), 'TECHNICAL');
  const w = (o) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (x === 1 && y === 1 && z === 1 ? 'minecraft:sculk_sensor[power=0,sculk_sensor_phase=inactive,waterlogged=false]' : 'minecraft:stone')))], { block_entities: T.lc([T.c({ id: T.str('minecraft:sculk_sensor'), x: T.i(1), y: T.i(1), z: T.i(1), ...o })]) }) } } });
  const n = async (f) => { const src = await w({ last_vibration_frequency: T.i(f) }), l = await sujetsDe('block_entity', 'java', src); const v = (await noter('block_entity', l, { source: { edition: 'java', world: src }, retour: await vue('java', await w({})) }))[0].res.data.roundtrip; return etat(v) === 'PASS' ? [] : v.evidence.differing_keys; };
  assert.deepEqual(await n(0), []); assert.deepEqual(await n(5), ['last_vibration_frequency']);
});
test('R128-36 : vie écrite au-dessus du maximum de l’espèce = maximum, sur une entité et son cavalier ; blessure perdue = écart', async () => {
  const h = (n) => ({ Health: T.f(n) }), { keyDetail } = await imp('lib/key-detail.mjs'), cav = (a, b) => keyDetail('Passengers', JSON.stringify([{ id: 'minecraft:chicken', Health: a }]), JSON.stringify([{ id: 'minecraft:chicken', Health: b }]), 'java');
  assert.deepEqual(await ecartsRetourJ('cow', h(10), h(20)), []); assert.deepEqual(await ecartsRetourJ('cow', h(6), h(20)), ['Health']); assert.deepEqual(await ecartsRetourJ('iron_golem', h(100), h(20)), ['Health']);
  assert.equal(cav(4, 20), 'TECHNICAL'); assert.notEqual(cav(2, 20), 'TECHNICAL');
  assert.equal(etat((await retourJ('cow', h(6), h(20))).health.roundtrip), 'FAIL'); assert.equal(etat((await retourJ('cow', h(10), h(20))).health.roundtrip), 'PASS');
});
test('R128-32 : `flowing_water` écrit dans un monde Java = air pour le jeu ; au retour Bedrock, eau et eau qui coule restent équivalentes', async () => {
  const src = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y) => (y === 1 ? 'minecraft:water[level=0]' : 'minecraft:stone')))]) } } }), s = (await sujetsDe('terrain', 'java', src)).filter((x) => x.locator.chunk);
  const n = async (nom) => { const w = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y) => (y === 1 ? nom : 'minecraft:stone')))]) } } }); return etat((await noter('terrain', s, { source: { edition: 'java', world: src }, retour: await vue('java', w) }))[0].res.blocks.roundtrip); };
  assert.equal(await n('minecraft:water[level=0]'), 'PASS'); assert.notEqual(await n('minecraft:flowing_water[level=0]'), 'PASS');
  const b = (nom) => mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), 54: Buffer.from([2, 0, 0, 0]), '47:0': sousB(0, [['minecraft:stone', {}], [nom, { liquid_depth: T.i(0) }]], (x, y) => (y === 1 ? 1 : 0)) } } }), t = (await sujetsDe('terrain', 'bedrock', b('minecraft:water'))).filter((x) => x.locator.chunk);
  assert.equal(etat((await noter('terrain', t, { source: { edition: 'bedrock', world: b('minecraft:water') }, retour: await vue('bedrock', b('minecraft:flowing_water')) }))[0].res.blocks.roundtrip), 'PASS');
});
test('R128-33 : projectile, objet au sol ou expérience = action d’un joueur ou du monde, jamais la génération : jugés dans un chunk inachevé', async () => {
  // build-fixtures.mjs est un programme qui ÉCRIT les registres dès qu'on l'importe : sa règle est lue dans son texte, jamais par `import`
  const JAMAIS_GENERE = new RegExp((await import('node:fs')).readFileSync(new URL('../../fixtures/build-fixtures.mjs', import.meta.url), 'utf8').match(/JAMAIS_GENERE = \/(.+)\/;/)[1]);
  for (const n of ['arrow', 'thrown_trident', 'snowball', 'item', 'xp_orb', 'experience_orb', 'fireworks_rocket']) assert.ok(JAMAIS_GENERE.test(`minecraft:${n}`), n);
  for (const n of ['cow', 'villager_v2', 'item_frame', 'minecart', 'armor_stand', 'shulker', 'evocation_fang']) assert.ok(!JAMAIS_GENERE.test(`minecraft:${n}`), n);
  const fs = await import('node:fs'), zlib = await import('node:zlib'), R = JSON.parse(fs.readFileSync(new URL('../../../manifests/registres-courants.json', import.meta.url))).registres, k = Object.keys(R).find((x) => x.startsWith('B02'));
  const l = zlib.gunzipSync(fs.readFileSync(new URL(`../../../${R[k].file}`, import.meta.url))).toString().split('\n').filter((x) => x.includes('"minecraft:arrow"') && x.includes('/entity/')).map((x) => JSON.parse(x)); assert.ok(l.length); for (const o of l) for (const a of Object.values(o.aspects)) assert.notEqual(a.roundtrip, 'NE:natural-content-in-incomplete-chunk', o.id);
});
test('R128-34 : persistance ajoutée à une espèce que Java ne retire jamais = mineure ; à une espèce qui disparaît = gravité de la table', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs'), d = (id, ed = 'java') => keyDetail('PersistenceRequired', '0', '1', ed, { entityId: `minecraft:${id}` });
  assert.deepEqual([d('sheep'), d('camel'), d('iron_golem'), d('villager')], ['MINOR', 'MINOR', 'MINOR', 'MINOR']); assert.deepEqual([d('zombie'), d('cat'), d('nautilus'), d('chicken')], [null, null, null, null]); assert.equal(d('armor_stand'), 'TECHNICAL'); assert.equal(d('sheep', 'bedrock'), null);
});
test('R128-35 : monde Bedrock de survie sans commandes déjà ouvert en créatif — drapeau perdu = écart ; commandes activées : le jeu le repose, non jugé', async () => {
  const w = (l) => mondeBedrock({ level: { LevelName: T.str('t'), ...l } }), L = (mode, cmd, c) => ({ GameType: T.i(mode), commandsEnabled: T.b(cmd), ...(c === undefined ? {} : { hasBeenLoadedInCreative: T.b(c) }) });
  const n = async (a, b) => { const src = w(L(...a)), s = (await sujetsDe('world', 'bedrock', src)).filter((x) => x.locator.key === 'etat:reglage:hasBeenLoadedInCreative'); return s.length ? etat((await noter('world', s, { source: { edition: 'bedrock', world: src }, retour: await vue('bedrock', w(L(...b))) }))[0].res.value.roundtrip) : 'aucun sujet'; };
  assert.equal(await n([0, 0, 1], [0, 0, 1]), 'PASS'); assert.equal(await n([0, 0, 1], [0, 0, 0]), 'FAIL'); assert.equal(await n([0, 0, 1], [0, 0]), 'FAIL', 'absent = 0'); assert.equal(await n([0, 0, 0], [0, 0]), 'PASS'); assert.equal(await n([0, 0, 0], [0, 0, 1]), 'FAIL', 'succès coupés à tort');
  assert.equal(await n([0, 1, 1], [0, 1, 0]), 'aucun sujet'); assert.equal(await n([1, 0, 1], [1, 0, 0]), 'aucun sujet');
});
test('R128-37 : cloche et livre d’enchantement Bedrock — minuteurs que le jeu change seul = transitoires ; `Direction` d’un autre bloc : table', async () => {
  const fs = await import('node:fs'), t = JSON.parse(fs.readFileSync(new URL('../../../docs/reference/impact-classes.v1.json', import.meta.url))).data_keys;
  const cl = (k, id) => t.find((x) => new RegExp(x.match).test(k) && (!x.ids || new RegExp(x.ids).test(id)))?.class; // première règle qui convient, comme impact-report.mjs (regleCle)
  assert.equal(cl('Ticks', 'Bell'), 'TRANSIENT'); assert.equal(cl('Direction', 'Bell'), 'TRANSIENT'); assert.equal(cl('rott', 'EnchantTable'), 'TRANSIENT'); assert.notEqual(cl('Direction', 'Autre'), 'TRANSIENT'); assert.notEqual(cl('Ticks', 'Autre'), 'TRANSIENT');
});

// ── Cinquième audit (23/12/2026) : règles 423 à 432
const bestiole = (o) => { const u = '0'.repeat(15) + '1'; const w = mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), 54: Buffer.from([2, 0, 0, 0]) } }, acteurs: { [u]: nbtLE({ UniqueID: { type: 'long', value: [0, 1] }, Pos: T.lf([1.5, 64, 1.5]), ...o }) }, digp: { '0,0,0': [u] } }); return w; };
test('R128-38 : clé que le jeu réécrit toujours pour ce type (ghast heureux apprivoisé, têtard bébé…) — jamais un écart ; pour un autre type, la perte reste vue', async () => {
  const e = (id, x, y = {}) => relus('bedrock', 'entity', `minecraft:${id}`, x, y);
  for (const id of ['happy_ghast', 'skeleton_horse', 'camel', 'camel_husk']) { assert.deepEqual(await e(id, { IsTamed: '1b' }), [], id); assert.deepEqual(await e(id, { IsTamed: '1b' }, { IsTamed: '0b' }), [], id); }
  assert.deepEqual(await e('wolf', { IsTamed: '1b' }), ['IsTamed']); assert.deepEqual(await e('wolf', { IsTamed: '0b' }), []); assert.deepEqual(await e('tadpole', { IsBaby: '1b' }), []); assert.deepEqual(await e('cow', { IsBaby: '1b' }), ['IsBaby']);
  assert.deepEqual(await e('trader_llama', { StrengthMax: '5' }, { StrengthMax: '0' }), []); assert.deepEqual(await e('trader_llama', { Strength: '5' }, { Strength: '1' }), ['Strength']); assert.deepEqual(await e('iron_golem', { canPickupItems: '0b' }, { canPickupItems: '1b' }), []); assert.deepEqual(await e('zombie', { canPickupItems: '0b' }, { canPickupItems: '1b' }), ['canPickupItems']);
  assert.deepEqual(await e('camel', {}, { Temper: '50' }), []); assert.deepEqual(await e('horse', { IsTamed: '1b' }, { IsTamed: '1b', Temper: '50' }), []); assert.deepEqual(await e('horse', { IsTamed: '0b', Temper: '80' }, { IsTamed: '0b' }), ['Temper']); assert.deepEqual(await e('horse', { IsTamed: '1b', Temper: '80' }, { IsTamed: '0b', Temper: '0' }), ['IsTamed', 'Temper']);
  const { bedrockEntity } = await imp('lib/facts.mjs'), ap = (id, v) => bedrockEntity(T.c({ identifier: T.str(`minecraft:${id}`), ...(v === undefined ? {} : { IsTamed: T.b(v) }) }), 'minecraft:' + id).tamed;
  assert.deepEqual([ap('happy_ghast'), ap('happy_ghast', 0), ap('wolf', 0), ap('wolf', 1), ap('wolf')], [true, true, false, true, undefined]);
});
test('R128-38 : aucune valeur par défaut générale pour un type dont le défaut dépend d’une autre donnée', async () => {
  const e = (id, x, y = {}) => relus('bedrock', 'entity', `minecraft:${id}`, x, y), j = (fam, id, x, y = {}) => relus('java', fam, `minecraft:${id}`, x, y);
  assert.deepEqual(await e('cow', { Variant: '0' }), []); for (const id of ['slime', 'magma_cube', 'sulfur_cube', 'husk']) assert.deepEqual(await e(id, { Variant: '0' }), ['Variant'], id); assert.deepEqual(await e('mooshroom', { MarkVariant: '0' }), ['MarkVariant']); assert.deepEqual(await e('armor_stand', { Persistent: '1b' }), []); assert.deepEqual(await e('armor_stand', { Persistent: '0b' }), ['Persistent']); assert.deepEqual(await e('cow', { Persistent: '0b' }), []); assert.deepEqual(await e('breeze', { Persistent: '0b' }), ['Persistent']);
  const p = '"trading/economy_trades/wandering_trader_trades.json"'; assert.deepEqual(await e('wandering_trader', { TradeTablePath: p }), []); assert.deepEqual(await e('villager_v2', { TradeTablePath: p }), ['TradeTablePath']); assert.deepEqual(await e('wandering_trader', { TradeTablePath: '"x"' }), ['TradeTablePath']);
  assert.deepEqual(await j('block_entity', 'jigsaw', { joint: '"aligned"' }), ['joint'], 'vertical : le jeu lirait « rollable »'); assert.deepEqual(await j('entity', 'turtle', { home_pos: '[I;0,0,0]' }), ['home_pos']);
  const b = (n) => ({ BlockState: `"minecraft:${n}"` }), h = (n, v) => j('entity', 'falling_block', { ...b(n), HurtEntities: v }, b(n)); assert.deepEqual(await h('sand', '0b'), []); assert.deepEqual(await h('sand', '1b'), ['HurtEntities']); assert.deepEqual(await h('anvil', '1b'), []); assert.deepEqual(await h('damaged_anvil', '0b'), ['HurtEntities']);
});
test('R128-39 : tableau et cadre — place recalculée par le jeu depuis `block_pos` et l’orientation, même loin de la `Pos` écrite ; autre bloc = déplacé', async () => {
  const { placeAccrochee } = await imp('lib/accroche.mjs'), pl = (o) => placeAccrochee({ Pos: [30, 220, 50], block_pos: [30, 220, 50], ...o });
  assert.deepEqual(pl({ id: 'minecraft:painting', facing: 2, variant: 'minecraft:kebab' }), [30.5, 220.5, 50.96875]); assert.deepEqual(pl({ id: 'minecraft:painting', facing: 0, variant: 'minecraft:pool' }), [31, 220.5, 50.03125]); assert.deepEqual(pl({ id: 'minecraft:painting', facing: 1, variant: 'minecraft:wither' }), [30.96875, 221, 51]);
  assert.deepEqual(pl({ id: 'minecraft:item_frame', Facing: 1 }), [30.5, 220.03125, 50.5]); assert.deepEqual(pl({ id: 'minecraft:glow_item_frame', Facing: 5 }), [30.03125, 220.5, 50.5]);
  assert.equal(pl({ id: 'minecraft:cow' }), undefined); assert.equal(pl({ id: 'minecraft:item_frame', Facing: 1, block_pos: [90, 220, 50] }), undefined, 'à plus de 16 blocs : refusé par le jeu'); assert.equal(pl({ id: 'minecraft:painting', variant: 'monde:perso' }), undefined);
  const t = (pos, bloc) => ({ Pos: T.ld(pos), block_pos: T.ia(bloc), facing: T.b(2), variant: T.str('minecraft:kebab') }), src = t([1.5, 64.5, 1.96875], [1, 64, 1]);
  const n = async (b) => { const v = await retourJ('painting', src, b); return [etat(v.identity.roundtrip), etat(v.position.roundtrip)]; };
  assert.deepEqual(await n(t([1, 64, 1], [1, 64, 1])), ['PASS', 'PASS']); assert.notEqual((await n(t([1, 65, 1], [1, 65, 1])))[1], 'PASS');
});
test('R128-40 : `forceunpair` d’un coffre SIMPLE — effacé par le jeu ; d’un coffre double, compté', async () => {
  const b = (x, y) => relus('bedrock', 'block_entity', 'Chest', x, y), d = { pairx: '4', pairz: '5' };
  assert.deepEqual(await b({ forceunpair: '1b' }, {}), []); assert.deepEqual(await b({ ...d, forceunpair: '1b' }, d), ['forceunpair']);
});
test('R128-41 : wagonnet à entonnoir désactivé — réactivé (groupe hopper_active) = écart ; hopper_inactive ou aucun groupe = désactivé, dans les deux sens', () => {
  const g = (...x) => ({ definitions: ['+minecraft:hopper_minecart', ...x.map((n) => `+minecraft:hopper_${n}`)] }), id = 'minecraft:hopper_minecart';
  assert.deepEqual(ecarts(J(id, { Enabled: 0 }, g('active'))), ['Enabled']); assert.deepEqual(ecarts(J(id, { Enabled: 0 }, g('inactive'))), []); assert.deepEqual(ecarts(J(id, { Enabled: 0 }, g())), []); assert.deepEqual(ecarts(J(id, { Enabled: 1 }, g('active'))), []); assert.deepEqual(ecarts(J(id, { Enabled: 1 }, g('inactive'))), ['Enabled']);
  assert.deepEqual(ecarts(J(id, { Enabled: 0 }, { definitions: ['+minecraft:hopper_active', '-minecraft:hopper_active', '+minecraft:hopper_inactive'] })), []); assert.deepEqual(ecarts(Bk(id, g('inactive'), {})), ['Enabled']); assert.deepEqual(ecarts(Bk(id, g('inactive'), { Enabled: 0 })), []);
});
test('R128-42 : panda — l’aspect suit les deux gènes (récessif seul = normal), le caractère suit le groupe', () => {
  const p = (m, h) => ({ MainGene: m, HiddenGene: h }), A = { normal: 10, lazy: 0, weak: 4, brown: 8, aggressive: 3 }, b = (m, h, v, g) => ({ GeneArray: [{ MainAllele: A[m], HiddenAllele: A[h] }], Persistent: 1, ...(v === undefined ? {} : { Variant: v }), definitions: ['+minecraft:panda', ...(g ? [`+minecraft:panda_${g}`] : [])] }), id = 'minecraft:panda';
  assert.deepEqual(ecarts(J(id, p('weak', 'brown'), b('weak', 'brown', 5))), ['Variant']); assert.deepEqual(ecarts(J(id, p('weak', 'brown'), b('weak', 'brown', 0))), []); assert.deepEqual(ecarts(J(id, p('weak', 'brown'), b('weak', 'brown', 5, 'weak'))), ['Variant', 'temperament']);
  assert.deepEqual(ecarts(J(id, p('aggressive', 'normal'), b('aggressive', 'normal', 6))), ['temperament']); assert.deepEqual(ecarts(J(id, p('aggressive', 'normal'), b('aggressive', 'normal', 6, 'aggressive'))), []); assert.deepEqual(ecarts(J(id, p('brown', 'brown'), b('brown', 'brown', undefined, 'brown'))), []);
});
test('R128-43 : bannière sinistre — `Type` 1 la garde ; blanche à motifs = dessin seul ; bannière ordinaire : rien', () => {
  const S = { patterns: [{ pattern: 'minecraft:rhombus', color: 'cyan' }], components: { 'minecraft:item_name': { translate: 'block.minecraft.ominous_banner' } } }, id = 'minecraft:banner', v = (t, s = S) => ecarts(J(id, s, t, 'block_entity')).includes('banniere_sinistre');
  const sansNom = { patterns: [['rhombus', 'cyan'], ['stripe_bottom', 'light_gray'], ['stripe_center', 'gray'], ['border', 'light_gray'], ['stripe_middle', 'black'], ['half_horizontal', 'light_gray'], ['circle', 'light_gray'], ['border', 'black']].map(([p, color]) => ({ pattern: `minecraft:${p}`, color })) }; assert.equal(v({ Type: 1 }, sansNom), false, 'huit motifs sans nom : ambigu');
  assert.equal(v({ Type: 1 }), false); assert.equal(v({ Type: 0, Patterns: [{ Pattern: 'mr', Color: 6 }] }), true); assert.equal(v({ Type: 0, Patterns: [{ Pattern: 'mr', Color: 6 }] }, { patterns: S.patterns, components: {} }), false); assert.equal(v({ Type: 1 }, { patterns: S.patterns }), true);
});
test('R128-44 : marchand ambulant qui ne part jamais — sans `TimeStamp` lointain, il part ; un délai ordinaire est un compte à rebours', async () => {
  const m = (d, t) => ecarts(J('minecraft:wandering_trader', { DespawnDelay: d }, t)).includes('depart_du_marchand');
  const { bedrockEntity } = await imp('lib/facts.mjs'), lu = bedrockEntity(T.c({ identifier: T.str('minecraft:wandering_trader'), TimeStamp: { type: 'long', value: [0, 2147484885 | 0] } }), 'minecraft:wandering_trader'); assert.ok(lu.sem.TimeStamp !== undefined, 'lue'); assert.equal(lu.data.TimeStamp, undefined, 'compte à rebours : pas comparée au retour');
  assert.equal(m(2147476702, {}), true); assert.equal(m(0, { TimeStamp: '80207' }), true); assert.equal(m(2147476702, { TimeStamp: '2147484885' }), false); assert.equal(m(48000, {}), false);
});
test('R128-45 : réglages Java sans clé Bedrock = perte sans solution, seulement à une valeur qui change quelque chose', () => {
  const s = (id, d) => reglagesSansPorteur('entity', 'java', d, `minecraft:${id}`);
  assert.deepEqual(s('item', { PickupDelay: 32767 }), ['PickupDelay']); assert.deepEqual(s('item', { PickupDelay: 10 }), []); assert.deepEqual(s('cow', { home_pos: [1, 2, 3], home_radius: 7 }), ['home_radius']); assert.deepEqual(s('bee', { home_radius: 7 }), []); assert.deepEqual(s('zombie', { invulnerable_time: 1999993055 }), ['invulnerable_time']); assert.deepEqual(s('zombie', { invulnerable_time: 20 }), []);
  assert.deepEqual(s('area_effect_cloud', { potion_duration_scale: 0.5 }), ['potion_duration_scale']); assert.deepEqual(s('area_effect_cloud', { potion_duration_scale: 1 }), []); assert.deepEqual(s('falling_block', { DropItem: 0, HurtEntities: 1, FallHurtAmount: 3.5 }), ['DropItem', 'FallHurtAmount']); assert.deepEqual(s('falling_block', { DropItem: 1, HurtEntities: 0, FallHurtAmount: 3.5 }), []);
  const d = (id, a, b) => ecarts(J(`minecraft:${id}`, a, b)); assert.deepEqual(d('arrow', { damage: 6 }, { enchantPower: 0 }), ['damage']); assert.deepEqual(d('arrow', { damage: 2 }, { enchantPower: 0 }), []); assert.deepEqual(d('arrow', { damage: 6 }, { enchantPower: 5 }), [], 'équivalence non mesurée');
  assert.deepEqual(d('area_effect_cloud', { custom_particle: { type: 'minecraft:flame' } }, { ParticleId: 0 }), ['custom_particle']); assert.deepEqual(d('vindicator', { Patrolling: 1, patrol_target: [9, 64, 9] }, { definitions: ['+minecraft:vindicator'] }), ['Patrolling']); assert.deepEqual(d('vindicator', { Patrolling: 1, patrol_target: [9, 64, 9] }, { definitions: ['+minecraft:patrol_captain'] }), []); assert.deepEqual(d('item', { Health: 4 }, {}), ['Health']); assert.deepEqual(d('item', { Health: 5 }, {}), []);
  assert.deepEqual(d('sulfur_cube', { Size: 1 }, { definitions: ['+minecraft:sulfur_cube_medium'] }), []); assert.deepEqual(d('sulfur_cube', { Size: 1 }, { Variant: 1 }), ['Size']); const o = (n) => ({ item: { id: 'minecraft:diamond', count: n } }), ob = (n) => ({ item: { Name: 'minecraft:diamond', Count: n } }); assert.deepEqual(d('ominous_item_spawner', o(7), ob(7)), []); assert.deepEqual(d('ominous_item_spawner', o(7), ob(1)), ['item']); assert.deepEqual(d('ominous_item_spawner', o(7), {}), ['item']);
});
test('R128-46 : villageois dont la table d’échanges contredit le métier — le jeu remplace ses offres : échanges perdus ; bonne table : gardés', async () => {
  const offre = T.c({ Recipes: T.lc([T.c({ buy: T.c({ id: T.str('minecraft:emerald'), count: T.i(9) }), sell: T.c({ id: T.str('minecraft:iron_chestplate'), count: T.i(1) }), uses: T.i(0), maxUses: T.i(12), xp: T.i(1), rewardExp: T.b(1), specialPrice: T.i(0), demand: T.i(0), priceMultiplier: T.f(0.2) })]) });
  const src = await betes('villager', { VillagerData: T.c({ profession: T.str('minecraft:armorer'), type: T.str('minecraft:plains'), level: T.i(1) }), Offers: offre }), s = await sujetsDe('entity', 'java', src), pile = (n, c) => T.c({ Name: T.str(`minecraft:${n}`), Count: T.b(c), Damage: T.s(0), WasPickedUp: T.b(0) });
  const n = async (table) => { const w = bestiole({ identifier: T.str('minecraft:villager_v2'), definitions: { type: 'list', value: { type: 'string', value: ['+minecraft:villager_v2', '+armorer'] } }, Variant: T.i(8), MarkVariant: T.i(0), TradeTier: T.i(0), TradeTablePath: T.str(`trading/economy_trades/${table}_trades.json`), Offers: T.c({ Recipes: T.lc([T.c({ buyA: pile('emerald', 9), buyCountA: T.i(9), sell: pile('iron_chestplate', 1), tier: T.i(0), uses: T.i(0), maxUses: T.i(12) })]) }) }); return (await noter('entity', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', w) }))[0].res.trades.direct; };
  const bon = await n('armorer'), faux = await n('weapon_smith'); assert.equal(etat(bon), 'PASS'); assert.equal(etat(faux), 'FAIL'); assert.equal(faux.rule, 'entity.trades.direct.table-replaced-by-the-game');
});
test('R128-47 : santé et faim d’un joueur absentes de la sortie Bedrock — perdues si elles n’étaient pas à 20, sinon non jugées', async () => {
  const w = (a) => mondeBedrock({ nommes: { '~local_player': { Pos: T.lf([0, 64, 0]), DimensionId: T.i(0), Attributes: T.lc(Object.entries(a).map(([k, v]) => T.c({ Name: T.str(`minecraft:${k}`), Current: T.f(v), Base: T.f(20), Max: T.f(20) }))) } } });
  const n = async (vie, faim) => { const src = w({ health: vie, 'player.hunger': faim }), s = await sujetsDe('player', 'bedrock', src), r = (await noter('player', s, { source: { edition: 'bedrock', world: src }, retour: await vue('bedrock', w({ movement: 0.1 })) }))[0].res; return [etat(r.health.roundtrip), etat(r.food.roundtrip)]; };
  assert.deepEqual(await n(14.19, 14), ['FAIL', 'FAIL']); assert.deepEqual(await n(20, 20), ['NE:target-stores-no-value', 'NE:target-stores-no-value']);
});
test('R128-48 : clé qu’un type Java ne lit jamais (porte-armure : clés des créatures ; piglin : âge) — ni perdue ni ajoutée ; un type qui la lit garde l’écart', async () => {
  const e = (id, x, y = {}) => relus('java', 'entity', `minecraft:${id}`, x, y), m = { CanPickUpLoot: '1b', LeftHanded: '1b', PersistenceRequired: '1b' };
  for (const id of ['armor_stand', 'mannequin']) { assert.deepEqual(await e(id, {}, m), [], id); assert.deepEqual(await e(id, m), [], id); } assert.deepEqual(await e('zombie', {}, m), ['CanPickUpLoot', 'LeftHanded', 'PersistenceRequired']); assert.deepEqual(await e('armor_stand', { Marker: '1b' }), ['Marker']);
  assert.deepEqual(await e('piglin', {}, { ForcedAge: '5', AgeLocked: '1b', InLove: '9' }), []); assert.deepEqual(await e('villager', {}, { InLove: '9' }), []); assert.deepEqual(await e('villager', {}, { AgeLocked: '1b' }), ['AgeLocked']); assert.deepEqual(await e('cow', {}, { InLove: '9' }), ['InLove']); assert.deepEqual(await e('frog', {}, { AgeLocked: '1b' }), ['AgeLocked']);
  assert.deepEqual(await e('type_inconnu', {}, m), ['CanPickUpLoot', 'LeftHanded', 'PersistenceRequired'], 'type non relevé : compté');
  const { SCORER_FILES } = await imp('lib/fingerprint.mjs'), fs = await import('node:fs'), f = SCORER_FILES ?? fs.readFileSync(new URL('../../lib/fingerprint.mjs', import.meta.url), 'utf8'); assert.ok(f.includes('docs/reference/tableaux-java-26.3.json'), 'table des tableaux dans l’empreinte du correcteur');
});
// ---- sixième audit indépendant (règles 434 à 438) ----
const posM = (x, y, z) => T.s((x & 15) | ((y & 15) << 4) | ((z & 15) << 8)), marquesJ = (l, sec = 0) => ({ xPos: T.i(0), zPos: T.i(0), yPos: T.i(0), PostProcessing: { type: 'list', value: { type: 'list', value: Array.from({ length: sec + 1 }, (_, i) => ({ type: 'short', value: i === sec ? l.map((p) => posM(...p).value) : [] })) } } });
const plat = (dessus) => (x, y, z) => (y <= 1 ? 'minecraft:stone' : dessus(x, y, z) || 'minecraft:air');
test('R128-49 : marque `PostProcessing` d’un chunk Java — rejouée en tick : ni ajout ni perte ; perdue : écart si elle change le monde (eau qui coule, sable qui tombe), jamais sinon', async () => {
  const { jugerTicksRetour, grille } = await imp('families/terrain.mjs'), tick = (id, x, y, z, t = 0) => T.c({ i: T.str(id), p: T.i(0), t: T.i(t), x: T.i(x), y: T.i(y), z: T.i(z) });
  const g = async (blocs, marques, ticks = {}) => { const w = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, (k) => xyz(plat((x, y, z) => blocs[`${x},${y},${z}`]))(k))], { ...(marques ? marquesJ(marques) : { xPos: T.i(0), zPos: T.i(0), yPos: T.i(0) }), ...ticks }) } } }); return grille('java', w, OW, 0, 0); };
  const eau = { '5,2,5': 'minecraft:water[level=0]' }, P = [[5, 2, 5]], fl = (t) => ({ fluid_ticks: T.lc([tick('minecraft:water', 5, 2, 5, t)]) }), j = (a, b) => jugerTicksRetour('java', a, 'java', b);
  const src = await g(eau, P); assert.equal(etat(j(src, src)), 'PASS'); assert.equal(etat(j(src, await g(eau, null, fl(0)))), 'PASS', 'rejouée par un tick (avant : « en plus »)'); assert.equal(etat(j(src, await g(eau, null))), 'FAIL', 'eau qui ne coulera plus (avant : PASS)');
  assert.notEqual(etat(j(src, await g(eau, null, fl(200)))), 'PASS', 'tick lointain : autre chose'); assert.notEqual(etat(j(await g(eau, null), await g(eau, null, fl(0)))), 'PASS', 'tick sans marque : ajouté');
  const mare = { ...eau, '9,2,9': 'minecraft:water[level=0]' }; assert.notEqual(etat(j(await g(mare, P), await g(mare, P, { fluid_ticks: T.lc([tick('minecraft:water', 9, 2, 9)]) }))), 'PASS', 'tick à côté d’une marque : ajouté');
  const sable = { '5,5,5': 'minecraft:sand' }, pose = { '5,2,5': 'minecraft:sand' }; assert.equal(etat(j(await g(sable, [[5, 5, 5]]), await g(sable, null))), 'FAIL', 'sable en l’air'); assert.notEqual(etat(j(await g(pose, P), await g(pose, null))), 'FAIL', 'sable posé sur la pierre : rien ne change');
  const roche = await j(await g({ '5,2,5': 'minecraft:magma_block' }, P), await g({ '5,2,5': 'minecraft:magma_block' }, null, { block_ticks: T.lc([tick('minecraft:magma_block', 5, 2, 5, 20)]) })); assert.equal(etat(roche), 'PASS');
  const enferme = { '5,1,5': 'minecraft:water[level=0]' }; assert.notEqual(etat(j(await g(enferme, [[5, 1, 5]]), await g(enferme, null))), 'FAIL', 'eau entourée de pierre, air au-dessus seulement');
});
test('R128-49 : barrière marquée — le jeu recalcule ses faces au premier chargement : comparée APRÈS la marque, des deux côtés', async () => {
  const f = (est) => `minecraft:oak_fence[east=${est},north=false,south=false,waterlogged=false,west=false]`, P = [[5, 2, 5]];
  const m = (est, marques) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz(plat((x, y, z) => (y === 2 && z === 5 && x === 5 ? f(est) : null))))], marques ? marquesJ(marques) : { xPos: T.i(0), zPos: T.i(0), yPos: T.i(0) }) } } });
  const n = async (a, b) => { const s = (await sujetsDe('terrain', 'java', a)).filter((x) => x.locator.chunk); return etat((await noter('terrain', s, { source: { edition: 'java', world: a }, retour: await vue('java', b) }))[0].res.states.roundtrip); }, ko = (x) => x === 'FAIL' || x === 'PARTIAL';
  const src = await m(true, P); assert.equal(await n(src, await m(false, null)), 'PASS', 'état corrigé écrit (avant : écart)'); assert.equal(ko(await n(src, await m(true, null))), true, 'état d’avant la marque, marque perdue : la barrière reste reliée au vide'); assert.equal(await n(src, await m(true, P)), 'PASS');
  assert.equal(ko(await n(await m(true, null), await m(false, null))), true, 'sans marque : le jeu garde ce qui est écrit');
  const l = (est, bas, marques) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz(plat((x, y, z) => (y === 2 && z === 5 && x === 5 ? `minecraft:glow_lichen[down=${bas},east=${est},north=false,south=false,up=false,waterlogged=false,west=false]` : null))))], marques ? marquesJ(marques) : { xPos: T.i(0), zPos: T.i(0), yPos: T.i(0) }) } } }), li = await l(true, true, P);
  assert.equal(await n(li, await l(false, true, null)), 'PASS', 'lichen : la face sans appui tombe'); assert.equal(ko(await n(li, await l(true, true, null))), true, 'face sans appui gardée, marque perdue'); assert.equal(ko(await n(li, await l(false, false, null))), true, 'face tenue perdue');
});
test('R128-50 : dimension personnalisée — tous les airs se valent, un bloc posé ou perdu reste vu et nommé', async () => {
  const cd = await imp('families/custom_dimension.mjs'), s = (id) => { const a = Array(4096).fill('minecraft:stone'); a[7] = id; return a; };
  assert.equal(cd.memeSectionAuRetour(s('minecraft:void_air'), s('minecraft:air')), true); assert.equal(cd.memeSectionAuRetour(s('minecraft:cave_air'), s('minecraft:air')), true); assert.equal(cd.memeSectionAuRetour(s('minecraft:cave_air'), s('minecraft:dirt')), false); assert.equal(cd.memeSectionAuRetour(Array(4096).fill('minecraft:cave_air'), undefined), true);
});
test('R128-51 : générateur sans créature — liste vide = le seul potentiel vide ; une créature ajoutée reste un écart', async () => {
  const { potentielsEquivalents: p } = await imp('families/block_entity.mjs'), un = (e) => JSON.stringify(['l', [['c', { data: ['c', { entity: ['c', e] }], weight: ['n', '1'] }]]]);
  assert.equal(p({ SpawnPotentials: '["l",[]]' }, { SpawnPotentials: un({}) }), true); assert.equal(p({}, { SpawnPotentials: un({}) }), true); assert.equal(p({ SpawnPotentials: '["l",[]]' }, { SpawnPotentials: un({ id: ['s', 'minecraft:pig'] }) }), false);
});
const coffreJ = (o) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz(plat((x, y, z) => (x === 1 && y === 2 && z === 1 ? 'minecraft:chest[facing=north,type=single,waterlogged=false]' : null))))], { block_entities: T.lc([T.c({ id: T.str('minecraft:chest'), x: T.i(1), y: T.i(2), z: T.i(1), Items: T.lc([T.c({ Slot: T.b(0), id: T.str(`minecraft:${o.id}`), count: T.i(1), components: T.c(o.c) })]) })]) }) } } });
const coffreB = (id, tag) => mondeBedrock({ nommes: {}, chunks: { '0,0,0': { '47:0': sousChunk(0, (i) => (i === ((1 << 8) | (1 << 4) | 2) ? 'minecraft:chest' : 'minecraft:air')), 49: nbtLE({ id: T.str('Chest'), x: T.i(1), y: T.i(2), z: T.i(1), Items: T.lc([T.c({ Slot: T.b(0), Name: T.str(`minecraft:${id}`), Count: T.b(1), Damage: T.s(0), WasPickedUp: T.b(0), ...(tag ? { tag: T.c(tag) } : {}) })]) }) } } });
test('R128-52 : objet rangé dans un objet — usure 0 et quantité 1 écrites en clair = absentes ; une vraie usure reste un écart', async () => {
  const boite = (plus) => ({ id: 'shulker_box', c: { 'minecraft:container': T.lc([T.c({ slot: T.i(0), item: T.c({ id: T.str('minecraft:diamond_sword'), ...plus }) })]) } }), src = await coffreJ(boite({ count: T.i(1) })), s = await sujetsDe('item_stack', 'java', src);
  const n = async (plus) => etat((await noter('item_stack', s, { source: { edition: 'java', world: src }, retour: await vue('java', await coffreJ(boite(plus))) }))[0].res['component:minecraft:container'].roundtrip);
  assert.equal(await n({ components: T.c({ 'minecraft:damage': T.i(0) }) }), 'PASS'); assert.equal(await n({}), 'PASS'); assert.equal(await n({ components: T.c({ 'minecraft:damage': T.i(9) }) }), 'FAIL');
});
test('R128-53 : composant porté par une clé Bedrock (seau d’axolotl, poisson, pot, ruche, nom) — perdu : écart ; gardé : conforme ; clé Java recopiée : le jeu ne la lit pas', async () => {
  const note = async (id, c, tag, comp) => { const src = await coffreJ({ id, c }), s = await sujetsDe('item_stack', 'java', src); return etat((await noter('item_stack', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', coffreB(id, tag)) }))[0].res[`component:minecraft:${comp}`].direct); };
  const ax = { 'minecraft:axolotl/variant': T.str('wild') }, a = (t) => note('axolotl_bucket', ax, t, 'axolotl/variant'); assert.equal(await a(null), 'FAIL'); assert.equal(await a({ Variant: T.i(3) }), 'PASS'); assert.equal(await a({ Variant: T.i(1) }), 'FAIL');
  const po = { 'minecraft:tropical_fish/pattern': T.str('clayfish'), 'minecraft:tropical_fish/base_color': T.str('orange') }; assert.equal(await note('tropical_fish_bucket', po, { BucketVariantTag: T.i(184616193) }, 'tropical_fish/pattern'), 'FAIL'); assert.equal(await note('tropical_fish_bucket', po, { Variant: T.i(1), MarkVariant: T.i(5), Color: T.b(1) }, 'tropical_fish/pattern'), 'PASS'); assert.equal(await note('tropical_fish_bucket', po, { Variant: T.i(1), MarkVariant: T.i(5), Color: T.b(1) }, 'tropical_fish/base_color'), 'PASS');
  const pot = { 'minecraft:pot_decorations': T.c({ back: T.c({ id: T.str('minecraft:angler_pottery_sherd') }) }) }, sh = (...l) => ({ sherds: { type: 'list', value: { type: 'string', value: l.map((x) => `minecraft:${x}`) } } }); assert.equal(await note('decorated_pot', pot, null, 'pot_decorations'), 'FAIL'); assert.equal(await note('decorated_pot', pot, sh('angler_pottery_sherd', 'brick', 'brick', 'brick'), 'pot_decorations'), 'PASS'); assert.match(await note('decorated_pot', pot, sh('brick', 'brick', 'brick', 'angler_pottery_sherd'), 'pot_decorations'), /^NE/, 'même tesson, autre face : non établi');
  const { PORTEURS_OBJET: P } = await imp('lib/porteurs-objet.mjs'), L = { target: { dimension: 'minecraft:overworld', pos: [9, 70, 3] } }, m = mondeBedrock({ nommes: { 'PosTrackDB-0x00000001': { dim: T.i(0), id: T.str('0x00000001'), pos: { type: 'list', value: { type: 'int', value: [9, 70, 3] } } } } }), lt = P['minecraft:lodestone_tracker'];
  assert.equal(lt(L, {}, m).ok, false); assert.equal(lt(L, { LodestonePos: { X: 9, Y: 70, Z: 3 } }, m).ok, false); assert.equal(lt(L, { trackingHandle: 1 }, m).ok, true); assert.equal(lt(L, { trackingHandle: 2 }, m).ok, false); assert.equal(lt({ target: { ...L.target, pos: [0, 0, 0] } }, { trackingHandle: 1 }, m).ok, false);
  assert.equal(P['minecraft:bees']([{ entity_data: { id: 'minecraft:bee' } }], {}).ok, false); assert.equal(P['minecraft:bees']([{ entity_data: { id: 'minecraft:bee' } }], { Occupants: [{ ActorIdentifier: 'minecraft:bee<>' }] }).ok, true);
  const nom = P['minecraft:item_name']; assert.equal(nom({ text: 'Clé', color: 'aqua' }, {}, null, {}).ok, false); assert.equal(nom({ text: 'Clé', color: 'aqua' }, { display: { Name: '§bClé' } }, null, {}).ok, true); assert.equal(nom('Clé', {}, null, { 'minecraft:custom_name': 'Autre' }).ok, null);
  const c = (k) => sansSolution({ family: 'item_stack', expected: { components: { [`minecraft:${k}`]: '{}' } }, aspects: { identity: { direct: 'EQUIV' } } }, `component:minecraft:${k}`, notEvaluated('no-mccb-v1.1-rule-for-this-property')).evidence?.sans_solution === true; for (const k of ['cooking_fuel', 'dye', 'mob_visibility', 'intangible_projectile', 'potion_duration_scale']) assert.equal(c(k), true, k); assert.equal(c('sign_text_front'), false);
});
test('R128-54 : enregistrement de deux structures dont la queue donne le propriétaire de chaque boîte — lu même sans boîte englobante ; ambigu : refusé', async () => {
  const { decodeStructureRecord: d } = await imp('lib/structures.mjs'), i = (...l) => { const b = Buffer.alloc(4 * l.length); l.forEach((v, k) => b.writeInt32LE(v, 4 * k)); return b; }, nom = (s, c) => { const h = Buffer.alloc(2); h.writeUInt16LE(s.length); return Buffer.concat([h, Buffer.from(s), i(c)]); };
  const rec = (seconde, chambre, avant) => Buffer.concat([i(1, 2, 2), nom('minecraft:pillager_outpost', 0), nom(seconde, 3), i(4, -352, 70, 128, -337, 99, 143), i(3, -352, 70, 128, -337, 73, 143), i(1, -343, -33, 128, -337, -14, 129), i(1, 1, 0, chambre), i(2, 4, 2, -3, 1, 3, 2, -3, avant)]);
  const x = d(rec('minecraft:trial_chambers', 0, 0)); assert.deepEqual(x?.map((s) => [s.name, s.boxes.length]), [['minecraft:pillager_outpost', 2], ['minecraft:trial_chambers', 1]]); assert.deepEqual(x[1].enclosing, [false]);
  assert.equal(d(rec('minecraft:trial_chambers', 1, 0))?.length, 2, 'témoin'); assert.equal(d(rec('minecraft:trial_chambers', 0, 1)), null, 'deux englobantes'); assert.equal(d(rec('minecraft:ancient_city', 0, 0)), null, 'même registre : appartenance par la frontière, englobante exigée');
});
test('R128-55 : laisse — attaché au nœud du même poteau = même attache, même dédoublé ; autre poteau ou autre créature = écart', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs'), A = (l) => new Map(l.map(([u, id, pos]) => [u, { id: `minecraft:${id}`, pos }])), src = A([['5', 'leash_knot', [2.5, -59.8, 3.5]], ['6', 'player', [2, 0, 2]]]), rt = A([['50', 'leash_knot', [2.5, -59.8, 3.5]], ['51', 'leash_knot', [2.5, -59.8, 3.5]], ['52', 'leash_knot', [9.5, -59.8, 3.5]]]);
  const k = (b) => keyDetail('LeasherID', '"5"', `"${b}"`, 'bedrock', { entityId: 'minecraft:horse', joueurs: { source: new Map(), roundtrip: new Map(), identite: new Map([['5', '50']]), acteurs: { source: src, roundtrip: rt } } });
  assert.equal(k('50'), 'TECHNICAL'); assert.equal(k('51'), 'TECHNICAL', 'second nœud du même poteau'); assert.equal(k('52'), null, 'autre poteau');
});
test('R128-56 : BiomeData et WorldClocks absents — recréés à l’identique par le jeu ; autre neige, autre heure ou horloge en pause = perte', async () => {
  const { enregistrementRecree: e } = await imp('families/donnees.mjs'), T = '\u0001', B = (n) => JSON.stringify({ list: [{ id: `${T}s:10`, snowAccumulation: `${T}f:${n}` }] }), H = (t, p = 0) => JSON.stringify({ clocks: [{ IsPaused: `${T}b:${p}`, Name: 'minecraft:overworld', Time: `${T}i:${t}` }] });
  assert.equal(e('BiomeData', B(0.125))?.status, 'NOT_APPLICABLE'); assert.equal(e('BiomeData', B(0.5)), null);
  assert.equal(e('WorldClocks', H(1000), 1000)?.status, 'PASS'); assert.equal(e('WorldClocks', H(1000), 25000), null); assert.equal(e('WorldClocks', H(1000), undefined), null); assert.equal(e('WorldClocks', H(1000, 1), 1000), null); assert.equal(e('schedulerWT', '{}', 1), null);
});
test('R128-57 : voix absente ou de nom inconnu en Java = classic — une autre voix de la source est perdue', async () => {
  const { crossData } = await imp('lib/cross-data.mjs'), D = (o) => ({ id: o.id ?? o.identifier, data: o, sem: o });
  const perdue = (id, voix, t) => (crossData('entity', 'bedrock', D({ identifier: id, properties: { 'minecraft:sound_variant': voix } }), D({ id, ...t }), [id], {})?.evidence?.differing_keys || []).includes('sound_variant');
  assert.equal(perdue('minecraft:pig', 'mini', {}), true, 'UMT et je2be B02'); assert.equal(perdue('minecraft:pig', 'default', {}), false);
  assert.equal(perdue('minecraft:wolf', 'mad', { sound_variant: 'minecraft:angry' }), false); assert.equal(perdue('minecraft:wolf', 'mad', { sound_variant: 'minecraft:mad' }), true, 'je2be B02 : nom que Java n’a pas');
});
test('R128-58 : score d’un joueur Bedrock — perdu si le tableau, l’objectif ou toute ligne de sa valeur manque ; sinon identité non prouvée', async () => {
  const { evaluate } = await imp('families/scoreboard.mjs'), sujet = { id: 's', family: 'scoreboard', locator: { kind: 'score', objective: 'o', holder: '-1' }, expected: { objective: 'o', holder: '-1', kind: 'player', value: 42 }, aspects: { value: { direct: 'NE:player-holder-identity-not-mappable', roundtrip: 'EQUAL' } } };
  const v = async (s) => (await evaluate(sujet, { sourceEdition: 'bedrock', _scoreSujets: [sujet], direct: { edition: 'java', world: {}, _scoreboard: s } })).value.direct, S = (o, l) => ({ objectives: o.map((name) => ({ name })), scores: l, slots: {} });
  assert.equal((await v(null)).status, 'FAIL'); assert.equal((await v(S([], []))).status, 'FAIL'); assert.equal((await v(S(['o'], [{ objective: 'o', holder: 'x', value: 7 }]))).status, 'FAIL');
  assert.equal((await v(S(['o'], [{ objective: 'o', holder: 'x', value: 42 }]))).evaluated, false); assert.equal((await v({ illisible: true })).evaluated, false);
});
test('R128-59 : ticks aléatoires et feu — 0 veut dire arrêté des deux côtés ; arrêté d’un seul côté = écart', async () => {
  const { regleArretee: g } = await imp('families/world.mjs');
  assert.equal(g('randomtickspeed', 0, { random_tick_speed: 2 }, 'java').status, 'FAIL'); assert.equal(g('randomtickspeed', 0, {}, 'java').status, 'FAIL', 'absente en Java = défaut 3'); assert.equal(g('randomtickspeed', 0, { random_tick_speed: 0 }, 'java').status, 'PASS');
  assert.equal(g('randomtickspeed', 1, { random_tick_speed: 3 }, 'java').evaluated, false); assert.equal(g('random_tick_speed', 3, { randomtickspeed: 0 }, 'bedrock').status, 'FAIL');
  assert.equal(g('fire_spread_radius_around_player', 0, { dofiretick: 1 }, 'bedrock').status, 'FAIL'); assert.equal(g('dofiretick', 1, { fire_spread_radius_around_player: -1 }, 'java').evaluated, false); assert.equal(g('max_command_sequence_length', 0, {}, 'bedrock').evaluated, false);
});
test('R128-60 : générateur d’épreuves sans configuration = inerte ; une configuration écrite par la sortie le met en marche', () => {
  const v = (s, t) => crossData('block_entity', 'java', f(s), f(t), ['minecraft:trial_spawner']), Z = { normal_config: 'minecraft:trial_chamber/melee/zombie/normal', ominous_config: 'minecraft:trial_chamber/melee/zombie/ominous' };
  assert.deepEqual(ecarts(v({ spawn_data: { entity: {} } }, Z)), ['normal_config', 'ominous_config'], 'WorldSwitch J03 : zombies ajoutés'); assert.deepEqual(ecarts(v({ spawn_data: { entity: {} } }, {})), []); assert.equal(v(Z, Z).status, 'PASS'); assert.deepEqual(ecarts(v(Z, {})), ['normal_config', 'ominous_config']);
});
const blocBE = (nomB, be) => mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), '47:0': sousB(0, [['minecraft:air', {}], [nomB, {}]], (x, y, z) => (x === 1 && y === 1 && z === 1 ? 1 : 0)), 49: nbtLE({ x: T.i(1), y: T.i(1), z: T.i(1), ...be }) } } });
const blocJ = (etatJ, be) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (x === 1 && y === 1 && z === 1 ? etatJ : 'minecraft:air')))], be ? { block_entities: T.lc([T.c({ x: T.i(1), y: T.i(1), z: T.i(1), ...be })]) } : {}) } } });
test('R128-61 : orientation, pose, rotation, note rangées dans le bloc-entité Bedrock — codages, valeur absente, autres blocs', async () => {
  const { ecartPorte: e, reglePortee: g } = await imp('lib/etat-porte.mjs'), j = (n, p) => ({ name: `minecraft:${n}`, props: p });
  for (const [i, x] of ['down', 'up', 'north', 'south', 'west', 'east'].entries()) assert.equal(e('java', j('red_shulker_box', { facing: x }), { facing: i }).ok, true, x);
  assert.deepEqual(e('java', j('shulker_box', {}), { facing: 0 }), { k: 'facing', sv: 'up', tv: 'down', ok: false }, 'UMT'); assert.equal(e('java', j('shulker_box', {}), {}).inconnu, true); assert.deepEqual(e('bedrock', j('shulker_box', { facing: 'up' }), { facing: 4 }), { k: 'facing', sv: 'west', tv: 'up', ok: false });
  for (const [i, x] of ['standing', 'sitting', 'running', 'star'].entries()) { assert.equal(e('java', j('waxed_oxidized_copper_golem_statue', { copper_golem_pose: x }), { Pose: i }).ok, true, x); assert.equal(e('java', j('copper_golem_statue', { copper_golem_pose: x }), {}).ok, i === 0, `${x}, Pose absente`); }
  assert.equal(e('java', j('skeleton_skull', { rotation: '4' }), { Rotation: 90 }).ok, true); assert.equal(e('java', j('player_head', { rotation: '12' }), { Rotation: -90 }).ok, true); assert.equal(e('java', j('player_head', { rotation: '4' }), {}).ok, false);
  assert.equal(e('java', j('note_block', { note: '7' }), { note: 7 }).ok, true); assert.equal(e('java', j('note_block', { note: '7' }), null).ok, false); assert.equal(e('java', j('note_block', { note: '0' }), null).ok, true);
  for (const n of ['piston_head', 'skeleton_wall_skull', 'player_wall_head', 'chest', 'copper_golem_statue_x']) assert.equal(!!g(`minecraft:${n}`), false, n);
});
const blocs = async (edition, world) => { const B = await imp('families/block.mjs'), locator = { dim: OW, pos: [1, 1, 1] }, expected = await B.readBlock(edition, world, locator); return [{ id: 'block-0', family: 'block', locator, expected: { ...expected, targets: ['minecraft:red_shulker_box'] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EXACT' }, state: { direct: 'STATE', roundtrip: 'EXACT' } } }]; };
test('R128-61 : boîte de Shulker tournée — vue par l’état du bloc et par le terrain (J → B), par l’état et le bloc-entité (B → J)', async () => {
  const src = await blocJ('minecraft:red_shulker_box[facing=up]', { id: T.str('minecraft:shulker_box') }), S = { edition: 'java', world: src }, plus = { _terrainSource: S };
  const bl = await blocs('java', src), te = (await sujetsDe('terrain', 'java', src)).filter((x) => x.locator.chunk); assert.ok(bl.length && te.length);
  const n = async (k) => { const v = await vue('bedrock', blocBE('minecraft:red_shulker_box', { id: T.str('ShulkerBox'), facing: T.b(k) })), t = (await noter('terrain', te, { source: S, direct: v })).map((x) => x.res.states?.direct?.status).filter(Boolean); return [etat((await noter('block', bl, { source: S, direct: v, plus }))[0].res.state.direct), t.every((x) => x === 'PASS')]; };
  assert.deepEqual(await n(1), ['PASS', true]); assert.deepEqual(await n(0), ['FAIL', false]);
  const sb = blocBE('minecraft:red_shulker_box', { id: T.str('ShulkerBox'), facing: T.b(4) }), Sb = { edition: 'bedrock', world: sb }, b2 = await blocs('bedrock', sb), e2 = (await sujetsDe('block_entity', 'bedrock', sb)).filter((x) => x.aspects.data); assert.ok(b2.length && e2.length);
  const m = async (dir) => { const v = await vue('java', await blocJ(`minecraft:red_shulker_box[facing=${dir}]`, { id: T.str('minecraft:shulker_box') })), o = { source: Sb, direct: v, plus: { _terrainSource: Sb } }; return [etat((await noter('block', b2, o))[0].res.state.direct), etat((await noter('block_entity', e2, o))[0].res.data.direct)]; };
  assert.deepEqual(await m('west'), ['PASS', 'PASS']); assert.deepEqual(await m('up'), ['FAIL', 'FAIL']);
});
test('R128-62 : objet rangé dans un pot — perdu, changé, ajouté ou en autre nombre = écart ; gardé ou vide des deux côtés : aucun', () => {
  const v = (s, t, sens = 'java') => crossData('block_entity', sens, f(s), f(t), [sens === 'java' ? 'minecraft:decorated_pot' : 'DecoratedPot']), D = { item: { id: 'minecraft:string', count: 3 } }, B = (Name, Count) => ({ item: { Name, Count, Damage: 0, WasPickedUp: 0 } }), vide = B('', 0);
  for (const [t, x] of [[{}, ['item']], [vide, ['item']], [B('minecraft:string', 2), ['item']], [B('minecraft:brick', 3), ['item']], [B('minecraft:string', 3), []]]) assert.deepEqual(ecarts(v(D, t)), x, JSON.stringify(t));
  assert.deepEqual(ecarts(v({}, vide)), []); assert.deepEqual(ecarts(v({}, B('minecraft:string', 1))), ['item'], 'ajouté'); assert.deepEqual(ecarts(v(B('minecraft:string', 3), {}, 'bedrock')), ['item']); assert.deepEqual(ecarts(v(B('minecraft:string', 3), D, 'bedrock')), []); assert.deepEqual(ecarts(v(vide, {}, 'bedrock')), []);
  assert.deepEqual(ecarts(v({ item: { id: 'minecraft:diamond_sword', count: 1, components: { 'minecraft:custom_name': 'Lame' } } }, B('minecraft:diamond_sword', 1))), ['item'], 'nom perdu');
});
test('R128-63 : passerelle de l’End — clé 26.3 `exit_portal` lue ; destination changée et règle arrêtée = MAJEUR', async () => {
  const g = (sens, s, t) => ecarts(crossData('block_entity', sens, f(s), f(t), [sens === 'java' ? 'minecraft:end_gateway' : 'EndGateway'])).includes('exit_pos');
  assert.equal(g('java', { exit_portal: [5, 60, 5] }, { ExitPortal: [5, 60, 5] }), false, 'gardée'); assert.equal(g('java', { exit_portal: [5, 60, 5] }, { ExitPortal: [0, 0, 0] }), true, 'perdue'); assert.equal(g('bedrock', { ExitPortal: [5, 60, 5] }, { exit_portal: [5, 60, 5] }), false); assert.equal(g('bedrock', { ExitPortal: [5, 60, 5] }, {}), true);
  const fs = await import('node:fs'), t = JSON.parse(fs.readFileSync(new URL('../../../docs/reference/impact-classes.v1.json', import.meta.url))), cl = (k, id) => t.data_keys.find((x) => new RegExp(x.match).test(k) && (!x.ids || new RegExp(x.ids).test(id)))?.class;
  assert.equal(cl('exit_portal', 'minecraft:end_gateway'), 'MAJOR'); assert.equal(cl('ExactTeleport', 'minecraft:end_gateway'), 'MAJOR'); assert.equal(cl('item', 'minecraft:decorated_pot'), 'MAJOR'); assert.equal(t.stopped_rule_class, 'MAJOR');
});
test('R128-64 : attribut réglé d’une créature — perdu ou changé = écart ; gardé, valeur de l’espèce, bébé, taille de slime : aucun', () => {
  const v = (id, base, nom, tv, plus = {}) => ecarts(crossData('entity', 'java', f({ id, attributes: [{ id: `minecraft:${nom}`, base }], ...plus }), f({ identifier: id, ...(tv === undefined ? {} : { Attributes: [{ Name: nom === 'movement_speed' ? 'minecraft:movement' : `minecraft:${nom}`, Base: tv, Current: tv }] }) }), [id])).includes('attributes');
  const P = 'minecraft:pig', H = 'minecraft:hoglin'; assert.equal(v(P, 0.1, 'movement_speed', 0.1), false, 'J04 : gardé'); assert.equal(v(P, 0.1, 'movement_speed', 0.25), true); assert.equal(v(P, 0.1, 'movement_speed', undefined), true); assert.equal(v(P, 0.25, 'movement_speed', undefined), false);
  assert.equal(v(H, 0.5, 'attack_damage', undefined, { Age: -5 }), false, 'bébé'); assert.equal(v(H, 0.5, 'attack_damage', 3), true); assert.equal(v('minecraft:magma_cube', 0.3, 'movement_speed', 0.75), false, 'réglé par la taille');
});

test('R128-65 : monture, sortie Java sans attribut = valeur de l’espèce ; perte réelle toujours comptée', () => {
  const v = (id, vit, saut, j = {}) => ecarts(crossData('entity', 'bedrock', f({ identifier: id, Attributes: [{ Name: 'minecraft:movement', Base: vit, Current: vit }, { Name: 'minecraft:horse.jump_strength', Base: saut, Current: saut }] }), f({ id, ...j }), [id])).filter((k) => k.startsWith('attributes')).length > 0;
  assert.equal(v('minecraft:donkey', 0.17499999701976776, 0.5), false, 'B02/000010'); assert.equal(v('minecraft:camel', 0.09000000357627869, 0.42), false, 'B03/000002');
  assert.equal(v('minecraft:horse', 0.23947656154632568, 0.7144492864608765), true, 'B02/000012 : vraie perte'); assert.equal(v('minecraft:donkey', 0.175, 0.8), true);
  assert.equal(v('minecraft:donkey', 0.175, 0.5, { attributes: [{ id: 'minecraft:movement_speed', base: 0.3 }] }), true, 'valeur changée');
});
test('R128-66 : archétype du cube de soufre — absent, faux ou à moitié écrit = écart ; écrit ou sans bloc : aucun', () => {
  const S = 'minecraft:sulfur_cube', v = (bloc, groupe, prop, defs = ['+minecraft:sulfur_cube_medium']) => ecarts(crossData('entity', 'java', f({ id: S, Size: 1, ...(bloc ? { equipment: { body: { id: bloc, count: 1 } } } : {}) }), f({ identifier: S, definitions: [...defs, ...(groupe ? [`+minecraft:sulfur_cube_${groupe}`] : [])], ...(prop ? { properties: { 'minecraft:sulfur_cube_archetype': prop } } : {}) }), [S])).includes('archetype');
  const M = 'minecraft:magma_block'; assert.equal(v(M, 'hot', 'hot'), false); assert.equal(v(M, 'medium_with_block', undefined), true, 'UMT J02/000500'); assert.equal(v(M, 'hot', 'none'), true); assert.equal(v(M, undefined, 'hot'), true); assert.equal(v(M, 'light', 'light'), true);
  assert.equal(v('minecraft:oak_log', 'bouncy', 'bouncy'), false, 'étiquette imbriquée'); assert.equal(v(null, undefined, undefined), false, 'aucun bloc avalé');
});
test('R128-67 : couleur de carte — nuance au moins aussi fidèle à l’œil acceptée, couleur moins fidèle refusée, retour Java exact', async () => {
  const { apparierCartes } = await import('../../families/donnees.mjs');
  const B = (rvb) => ({ id: '1', scale: 0, x: 0, z: 0, dim: 'minecraft:overworld', colors: Buffer.from(Array.from({ length: 16384 }, () => [...rvb, 255]).flat()) }), J = (i) => ({ id: '1', scale: 0, x: 0, z: 0, dim: 'minecraft:overworld', colors: Buffer.alloc(16384, i) });
  const e = (ed, a, b, m) => apparierCartes(ed, [a], [b], m).get('1').ecart, H = [125, 162, 75];
  assert.equal(e('bedrock', B(H), J(5), false), 0, 'B02/000160 : herbe Java'); assert.equal(e('bedrock', B(H), J(6), false), 0, 'plus proche en RVB'); assert.equal(e('bedrock', B(H), J(29), false), 16384, 'autre couleur'); assert.equal(e('bedrock', B(H), J(0), false), 16384, 'inexploré');
  assert.equal(e('java', J(5), B(H), false), 0, 'sens inverse'); assert.equal(e('java', J(29), B(H), false), 16384); assert.equal(e('java', J(5), J(6), true), 16384, 'retour Java : exact'); assert.equal(e('bedrock', B(H), B([124, 162, 75]), true), 16384, 'retour Bedrock : exact');
});
test('R128-68 : attribut changé sans effet en jeu = mineur ; sinon majeur', async () => {
  const { keyDetails } = await import('../../lib/key-detail.mjs'); const a = (id, n, b) => ({ identifier: JSON.stringify(id), Attributes: JSON.stringify([{ Name: `minecraft:${n}`, Base: b, Current: b }]) }), c = (id, n, x, y) => keyDetails(['Attributes'], a(id, n, x), a(id, n, y), 'bedrock').key_detail?.Attributes;
  assert.equal(c('minecraft:armor_stand', 'underwater_movement', 0.02, 0.2), 'MINOR'); assert.equal(c('minecraft:cow', 'underwater_movement', 0.02, 0.2), undefined); assert.equal(c('minecraft:ender_dragon', 'knockback_resistance', 100, 1), 'MINOR'); assert.equal(c('minecraft:hoglin', 'knockback_resistance', 1, 0.5), undefined);
});
test('R128-69 : chunk terminé écrit `light` ou `spawn` = mineur (aucun bloc rejoué) ; plus tôt ou absent = grave', async () => {
  const { jugerGeneration } = await import('../../families/terrain.mjs'); const v = (st, code = 'FINISHED') => { const x = jugerGeneration(code, 'java', { tag: { value: { Status: { value: `minecraft:${st}` } } }, tags: null }, 'direct'); return x.status + (x.evidence?.minor_only ? ' mineur' : ''); };
  assert.equal(v('full'), 'PASS'); assert.equal(v('light'), 'FAIL mineur'); assert.equal(v('spawn'), 'FAIL mineur'); assert.equal(v('initialize_light'), 'FAIL'); assert.equal(v('features'), 'FAIL'); assert.equal(v('light', 'SAME_STATUS:light'), 'PASS'); assert.equal(v('light', 'SAME_STATUS:spawn'), 'FAIL');
});
test('R128-70 : anciens noms d’objets que Bedrock traduit, boussole magnétisée = même objet ; nom refusé, boussole liée en trop = écart', async () => {
  const { bedrockItem } = await imp('lib/facts.mjs'), pile = (n, d = 0) => bedrockItem(T.c({ Name: T.str(`minecraft:${n}`), Count: T.b(1), Damage: T.s(d) }));
  for (const [ecrit, d, lu] of [['chain', 0, 'iron_chain'], ['map', 0, 'filled_map'], ['melon', 0, 'melon_slice'], ['nametag', 0, 'name_tag'], ['skull', 6, 'piglin_head'], ['skull', 5, 'dragon_head'], ['banner_pattern', 2, 'flower_banner_pattern'], ['banner_pattern', 9, 'creeper_banner_pattern']]) assert.deepEqual(pile(ecrit, d), pile(lu), ecrit);
  for (const n of ['prize_pottery_shard', 'bordured_banner_pattern', 'furnace_minecart', 'miner_pottery_sherd']) assert.equal(pile(n).id, `minecraft:${n}`);
  const note = async (c, id, tag) => { const src = await coffreJ({ id: 'compass', c }), s = await sujetsDe('item_stack', 'java', src); return (await noter('item_stack', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', coffreB(id, tag)) }))[0].res; };
  const lien = { 'minecraft:lodestone_tracker': T.c({ target: T.c({ dimension: T.str('minecraft:overworld'), pos: { type: 'intArray', value: [9, 70, 3] } }), tracked: T.b(0) }) }, h = { trackingHandle: T.i(1) };
  assert.equal(etat((await note(lien, 'lodestone_compass', h)).identity.direct), 'PASS', 'Chunker J01/000992'); assert.equal(etat((await note({}, 'lodestone_compass', h)).identity.direct), 'FAIL', 'liée en trop'); assert.equal(etat((await note({}, 'compass', null)).identity.direct), 'PASS'); assert.equal(etat((await note(lien, 'lodestone_compass', null)).identity.direct), 'FAIL', 'sans lien : autre objet');
  const { PORTEURS_OBJET: P } = await imp('lib/porteurs-objet.mjs'), m = (st) => mondeBedrock({ nommes: { 'PosTrackDB-0x00000001': { dim: T.i(0), id: T.str('0x00000001'), status: T.b(st), pos: { type: 'list', value: { type: 'int', value: [9, 70, 3] } } } } }), l = (st, pos = [9, 70, 3]) => P['minecraft:lodestone_tracker']({ target: { dimension: 'minecraft:overworld', pos } }, { trackingHandle: 1 }, m(st)).ok;
  assert.equal(l(0), true); assert.equal(l(1), null, 'effet non mesuré'); assert.equal(l(1, [0, 0, 0]), false, 'autre cible');
});
test('R128-71 : cuir teint au retour — opacité écrite en plus = même couleur, y compris dans une boîte ; autre couleur = écart', async () => {
  const { gameRead } = await imp('lib/nbt.mjs'), g = (x) => gameRead(x, { cle: 'minecraft:dyed_color' }); assert.equal(g('5678466'), g('-11098750')); assert.equal(g('16711935'), g('-65281')); assert.notEqual(g('16711935'), g('-65280'));
  const s = (c) => gameRead(`{"id":"minecraft:leather_boots","components":{"minecraft:dyed_color":${c}}}`, { root: 'java-item' }); assert.equal(s('255'), s('-16776961')); assert.notEqual(s('255'), s('254')); assert.notEqual(gameRead('-1', { cle: 'minecraft:damage' }), gameRead('16777215', { cle: 'minecraft:damage' }));
  const src = await coffreJ({ id: 'leather_chestplate', c: { 'minecraft:dyed_color': T.i(5678466) } }), S = await sujetsDe('item_stack', 'java', src), n = async (c) => etat((await noter('item_stack', S, { source: { edition: 'java', world: src }, retour: await vue('java', await coffreJ({ id: 'leather_chestplate', c: { 'minecraft:dyed_color': T.i(c) } })) }))[0].res['component:minecraft:dyed_color'].roundtrip);
  assert.equal(await n(-11098750), 'PASS', 'Chunker J01/000363'); assert.equal(await n(-11098751), 'FAIL');
});
test('R128-72 : numéro d’une carte absente de la source, perdu ou gardé = non jugé ; lien perdu d’une carte qui existe = écart', async () => {
  const { comparerDetail: d } = await imp('lib/details-objet.mjs'), c = { src: new Map([['3', { scale: 0, x: 0, z: 0, dim: 'minecraft:overworld' }]]), dst: new Map() }, v = (a, o) => d('java', 'minecraft:map_id', a, o, c);
  assert.equal(v('carte:0').nonJuge, 'source-map-not-found-or-unreadable', 'UMT J01/002661, Chunker J01/002768'); assert.equal(v('carte:0', 'carte:0').nonJuge, 'source-map-not-found-or-unreadable');
  assert.equal(v('carte:3').ok, false); c.src.illisibles = new Set(['5']); assert.equal(v('carte:5').ok, false, 'carte présente mais illisible : lien perdu'); assert.equal(d('java', 'minecraft:map_id', 'carte:0').ok, false, 'sans table');
});
test('R128-73 : direction de brossage écrite sur un bloc suspect jamais brossé — lue dans la sortie brute (le jeu ne la réécrit pas) = écart mineur', async () => {
  const w = (h, type = 'brushable_block', dat = {}) => mondeJava({ dat, chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (x === 1 && y === 1 && z === 1 ? 'minecraft:suspicious_sand[dusted=0]' : 'minecraft:stone')))], { block_entities: T.lc([T.c({ id: T.str(`minecraft:${type}`), x: T.i(1), y: T.i(1), z: T.i(1), LootTable: T.str('minecraft:archaeology/ocean_ruin_warm'), ...(h === undefined ? {} : { hit_direction: h }) })]) }) } } });
  const src = await w(), s = (await sujetsDe('block_entity', 'java', src)).filter((x) => x.expected?.id === 'minecraft:brushable_block'); assert.equal(s.length, 1);
  const note = async (h) => { const n = await w(), b = await w(h, undefined, { 'dimensions/minecraft/overworld/data/x.dat': Buffer.from([0]) }); /* disposition des sorties 1.20 de WorldSwitch */ n.rawRoot = b.root; return (await noter('block_entity', s, { source: { edition: 'java', world: src }, retour: await vue('java', n) }))[0].res.data.roundtrip; };
  assert.equal((await note()).status, 'PASS'); const v = await note(T.i(6)); assert.equal(v.status, 'PARTIAL', 'WorldSwitch J01/008204'); assert.deepEqual(v.evidence.differing_keys, ['hit_direction']); assert.match(JSON.stringify(v.evidence.sample), /\\"0\\"|,0\]/, '6 lu « bas »'); assert.equal((await note(T.str('x'))).status, 'PASS', 'illisible = aucune');
  const { crossData: c } = await imp('lib/cross-data.mjs'), B = (h, d = 6) => c('block_entity', 'bedrock', f({ LootTable: 'loot_tables/entities/warm_ocean_ruins_brushable_block.json', brush_direction: d }), f({ LootTable: 'minecraft:archaeology/ocean_ruin_warm', ...(h === undefined ? {} : { hit_direction: h }) }), ['BrushableBlock']);
  assert.deepEqual(ecarts(B()), []); assert.deepEqual(ecarts(B(0)), ['hit_direction']); assert.deepEqual(ecarts(B(0, 2)), [], 'brossage en cours : passager');
});
const RAPPORTS74 = process.env.MCCB_JAVA_REPORTS ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
test('R128-74 : feuille au retour Java — seul compte « pourrit » (distance 7 et non persistante) ; orpheline rendue immortelle = écart ; mise à jour en attente : distance recalculée', { skip: RAPPORTS74 }, async () => {
  const F = (d, p = false) => `minecraft:oak_leaves[distance=${d},persistent=${p},waterlogged=false]`, tick = (id) => ({ xPos: T.i(0), zPos: T.i(0), block_ticks: T.lc([T.c({ i: T.str(id), p: T.i(0), t: T.i(0), x: T.i(7), y: T.i(1), z: T.i(5) })]) });
  const ch = (feuille, tronc, att) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, (i) => ({ [256 + 85]: tronc ? 'minecraft:oak_log[axis=y]' : null, [256 + 86]: tronc ? F(1) : null, [256 + 87]: feuille })[i] || 'minecraft:air')], att ? tick('minecraft:oak_leaves') : {}) } } });
  const n = async (a, b, tronc = false, tA = false, tB = false) => { const src = await ch(a, tronc, tA), S = await sujetsDe('terrain', 'java', src); return etat((await noter('terrain', S, { source: { edition: 'java', world: src }, retour: await vue('java', await ch(b, tronc, tB)) })).find(({ s }) => s.locator.chunk?.join() === '0,0').res.states.roundtrip); };
  assert.equal(await n(F(5), F(1)), 'PASS', 'UMT J01/009099 : ni l’une ni l’autre ne pourrit (avant : accusée)'); assert.equal(await n(F(7, true), F(1, true)), 'PASS', 'persistante');
  assert.notEqual(await n(F(7), F(1)), 'PASS', 'Chunker J01/000370 : ne tombera plus'); assert.notEqual(await n(F(7), F(1), true), 'PASS', 'Chunker J01/000963 : pourrit malgré le tronc, sans mise à jour (avant : excusée)');
  assert.equal(await n(F(7), F(1), true, true, true), 'PASS', 'mise à jour en attente : la source devient 2'); assert.notEqual(await n(F(7), F(1), false, true, false), 'PASS'); assert.notEqual(await n(F(2), F(7), true), 'PASS', 'feuille saine qui pourrira');
  const { evaluate } = await imp('families/block.mjs'), seule = (d, p) => ({ blockAt: async (_, x, y, z) => (x === 2 && y === 64 && !z ? { name: 'minecraft:oak_leaves', props: { distance: String(d), persistent: String(p), waterlogged: 'false' } } : { name: 'minecraft:air', props: {} }) });
  const bloc = async (a, b, p = false) => etat((await evaluate({ id: 'b', family: 'block', locator: { dim: OW, pos: [2, 64, 0] }, expected: { name: 'minecraft:oak_leaves', props: { distance: String(a), persistent: String(p), waterlogged: 'false' }, targets: ['minecraft:oak_leaves'] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' } } }, { sourceEdition: 'java', direct: { edition: 'bedrock', world: null }, roundtrip: { edition: 'java', world: seule(b, p) } })).state.roundtrip);
  assert.equal(await bloc(5, 1), 'PASS', 'famille bloc : même règle'); assert.equal(await bloc(7, 1, true), 'PASS'); assert.equal(await bloc(7, 1), 'FAIL');
  const cd = await imp('families/custom_dimension.mjs'); assert.equal(cd.memeEtatAuRetour(F(6), F(1)), true, 'Chunker J01/custom_dimension/001054'); assert.equal(cd.memeEtatAuRetour(F(7), F(1)), false); assert.equal(cd.memeEtatAuRetour(F(7, true), F(1, true)), true); assert.equal(cd.memeEtatAuRetour(F(3, true), F(3)), false, '`persistent` reste comparé');
});
test('R128-75 : mise à jour programmée Java — elle ne s’exécute que si la case porte ce bloc ou ce fluide : perdue ailleurs, rien à compter', { skip: RAPPORTS74 }, async () => {
  const { jugerTicksRetour, grille } = await imp('families/terrain.mjs'), W = (bloc, cle, id, dim = OW) => mondeJava({ chunks: { [dim]: { '0,0': chunkJ([sectionJ(0, xyz(plat((x, y, z) => (x === 5 && y === 2 && z === 5 ? bloc : null))))], { xPos: T.i(0), zPos: T.i(0), ...(cle ? { [cle]: T.lc([T.c({ i: T.str(id), p: T.i(0), t: T.i(0), x: T.i(5), y: T.i(2), z: T.i(5) })]) } : {}) }) } } });
  const j = async (bloc, cle, id) => { const g = async (c) => grille('java', await W(bloc, c, id), OW, 0, 0); assert.equal(etat(jugerTicksRetour('java', await g(cle), 'java', await g(cle))), 'PASS'); return etat(jugerTicksRetour('java', await g(cle), 'java', await g(null))); };
  for (const [b, c, i] of [['minecraft:air', 'fluid_ticks', 'minecraft:water'], ['minecraft:smooth_basalt', 'fluid_ticks', 'minecraft:water'], ['minecraft:bubble_column[drag=true]', 'block_ticks', 'minecraft:water'], ['minecraft:water[level=1]', 'fluid_ticks', 'minecraft:water'], ['minecraft:water[level=0]', 'fluid_ticks', 'minecraft:flowing_water']]) assert.equal(await j(b, c, i), 'PASS', `${i} sur ${b} : sans effet (Chunker J01/001173, UMT J01/011962)`);
  for (const [b, c, i] of [['minecraft:water[level=0]', 'fluid_ticks', 'minecraft:water'], ['minecraft:water[level=1]', 'fluid_ticks', 'minecraft:flowing_water'], ['minecraft:seagrass', 'fluid_ticks', 'minecraft:water'], ['minecraft:oak_leaves[distance=7,persistent=false,waterlogged=false]', 'block_ticks', 'minecraft:oak_leaves'], ['minecraft:bubble_column[drag=true]', 'block_ticks', 'minecraft:bubble_column']]) assert.equal(await j(b, c, i), 'FAIL', `${i} sur ${b} : perdue`);
  const { evaluate } = await imp('families/custom_dimension.mjs'), D = 'x:essai', cd = async (bloc, id) => { const src = await W(bloc, 'fluid_ticks', id, D), but = await W(bloc, null, id, D), ctx = { sourceEdition: 'java', source: { edition: 'java', world: src }, _cdSourceWorld: src, direct: { edition: 'bedrock', world: null }, roundtrip: { edition: 'java', world: but } }; return etat((await evaluate({ id: 'c', family: 'custom_dimension', locator: { dim: D, chunk: [0, 0] }, expected: { sections: {} }, aspects: { ticks: { roundtrip: 'EQUAL_ALL' } } }, ctx)).ticks.roundtrip); };
  assert.equal(await cd('minecraft:air', 'minecraft:water'), 'PASS', 'dimension personnalisée : même règle'); assert.equal(await cd('minecraft:water[level=0]', 'minecraft:water'), 'FAIL');
});
test('R128-76 : combat du dragon — sortie imposée, examen de l’End désactivé, sortie illisible par Java : écarts (avant : justes)', async () => {
  const L = (...n) => T.ia(n), DR = { dragon_killed: T.b(0), previously_killed: T.b(0) };
  const J3 = (o) => mondeJava({ dat: { 'dimensions/minecraft/the_end/data/minecraft/ender_dragon_fight.dat': { data: T.c({ ...DR, ...o }) } } }), B3 = (sortie) => mondeBedrock({ nommes: { TheEnd: nbtLE({ data: T.c({ DragonFight: T.c({ DragonKilled: T.b(0), PreviouslyKilled: T.b(0), ...(sortie ? { ExitPortalLocation: { type: 'list', value: { type: 'int', value: sortie } } } : {}) }) }) }) } });
  const n = async (ed, src, dst, but) => { const S = (await sujetsDe('donnees', ed, src)).filter((x) => x.expected.kind === 'dragon'); assert.equal(S.length, 1); assert.equal('scan' in S[0].expected, false, 'registre inchangé');
    const v = await vue(dst, but), res = (await noter('donnees', S, { source: { edition: ed, world: src }, [dst === ed ? 'retour' : 'direct']: v, plus: { _mondeSource: src } }))[0].res.record; return res[dst === ed ? 'roundtrip' : 'direct']; };
  const s0 = await J3({ needs_state_scanning: T.b(1) }), cles = (v) => (v.status === 'PASS' ? [] : v.evidence.differing_keys);
  assert.deepEqual(cles(await n('java', s0, 'java', await J3({ needs_state_scanning: T.b(1) }))), []); assert.deepEqual(cles(await n('java', s0, 'java', await J3({}))), [], 'clé absente = 1'); assert.deepEqual(cles(await n('java', s0, 'java', await mondeJava({}))), [], 'Chunker : combat neuf');
  const umt = await n('java', s0, 'java', await J3({ needs_state_scanning: T.b(0), exit_portal_location: L(0, 63, 0) })); assert.equal(umt.status, 'PARTIAL'); assert.deepEqual(cles(umt), ['ExitPortalLocation:added', 'NeedsStateScanning'], 'UMT J01 à J05'); assert.equal(umt.evidence.technical_only, undefined);
  assert.deepEqual(cles(await n('java', s0, 'java', await J3({ needs_state_scanning: T.b(0) }))), ['NeedsStateScanning'], 'WorldSwitch J02');
  const b = await B3([0, 65, 0]), xyz3 = T.c({ X: T.i(0), Y: T.i(65), Z: T.i(0) });
  assert.deepEqual(cles(await n('bedrock', b, 'java', await J3({ needs_state_scanning: T.b(0), exit_portal_location: L(0, 65, 0) }))), []); assert.deepEqual(cles(await n('bedrock', b, 'java', await J3({ needs_state_scanning: T.b(0), exit_portal_location: xyz3 }))), ['ExitPortalLocation'], 'je2be B03');
  assert.deepEqual(cles(await n('bedrock', b, 'java', await J3({}))), [], 'examen fait : retrouvée');
  const bd = await n('java', s0, 'bedrock', await B3([0, 63, 0])); assert.equal(bd.status, 'PASS'); assert.match(bd.evidence.non_juge, /sortie 0,63,0 écrite/); assert.equal(bd.evidence.not_judged, 2, 'portails et sortie');
  const vide = await mondeBedrock({}), A = (await sujetsDe('donnees', 'bedrock', vide)).filter((x) => x.expected.kind === 'ajouts'), aj = async (o) => (await noter('donnees', A, { source: { edition: 'bedrock', world: vide }, direct: await vue('java', await J3(o)) }))[0].res.record.direct;
  assert.doesNotMatch(JSON.stringify(await aj({ needs_state_scanning: T.b(1) })), /combat du dragon/); assert.match(JSON.stringify(await aj({ needs_state_scanning: T.b(0), exit_portal_location: L(0, 63, 0) })), /combat du dragon/);
});
const PLAT77 = { type: T.str('minecraft:flat'), settings: T.c({ biome: T.str('minecraft:plains'), layers: T.lc([T.c({ block: T.str('minecraft:stone'), height: T.i(1) })]) }) };
const mondeReglages = (g, marchand) => mondeJava({ dat: { 'data/minecraft/world_gen_settings.dat': { data: T.c({ seed: { type: 'long', value: [0, 1] }, ...g, dimensions: T.c({ [OW]: T.c({ type: T.str(OW), generator: T.c(PLAT77) }) }) }) }, ...(marchand ? { 'data/minecraft/wandering_trader.dat': { data: T.c(marchand) } } : {}) } });
const reglageRetour = async (src, but, cle) => { const S = (await sujetsDe('world', 'java', src)).filter((x) => x.locator.key === cle); assert.equal(S.length, 1, cle); return (await noter('world', S, { source: { edition: 'java', world: src }, retour: await vue('java', but), plus: { _mondeSource: src } }))[0].res.value.roundtrip; };
test('R128-77 : structures réactivées au retour Java vues (avant : justes)', async () => {
  const s0 = await mondeReglages({ generate_structures: T.b(0) }, { spawn_delay: T.i(7200) }), s1 = await mondeReglages({ generate_structures: T.b(1) }, { spawn_delay: T.i(7200), spawn_chance: T.i(50) }), umt = await mondeReglages({ generate_features: T.b(1) });
  const v = await reglageRetour(s0, umt, 'generator'); assert.equal(v.status, 'PARTIAL', 'UMT J05 (avant : PASS)'); assert.deepEqual(v.evidence.differing_keys, ['generate_structures']); assert.deepEqual(v.evidence.generate_structures, { attendu: 0, observed: 1 });
  assert.equal((await reglageRetour(s1, umt, 'generator')).status, 'PASS', 'clé absente = 1'); assert.equal((await reglageRetour(s0, await mondeReglages({ generate_structures: T.b(0) }), 'generator')).status, 'PASS');
  const { memeGeneration } = await imp('families/world.mjs'); assert.equal(await memeGeneration('java', s0, 'java', umt, OW), true, 'les structures ne changent pas les biomes');
});
test('R128-78 : fichier du marchand ambulant absent = réglages neufs du jeu', async () => {
  const s0 = await mondeReglages({ generate_structures: T.b(0) }, { spawn_delay: T.i(7200) }), s1 = await mondeReglages({ generate_structures: T.b(1) }, { spawn_delay: T.i(7200), spawn_chance: T.i(50) }), umt = await mondeReglages({ generate_features: T.b(1) });
  const t = await reglageRetour(s0, umt, 'java_only:wandering_trader'); assert.equal(t.status, 'PARTIAL', 'Chunker J04 et J05 (avant : FAIL)'); assert.equal(t.evidence.transient_only, true); assert.equal((await reglageRetour(s1, umt, 'java_only:wandering_trader')).status, 'FAIL', 'chance 50 perdue');
});
test('R128-79 : bordure neuve du jeu (avertissement 300) = fichier absent ; bordure qui arrête quelqu’un, ajoutée à un monde Bedrock = ajout', async () => {
  const { evaluate, borduresAjoutees } = await imp('families/world.mjs'), b = (o) => JSON.stringify({ center_x: 0, center_z: 0, damage_per_block: 0.2, lerp_target: 59999968, lerp_time: '0', safe_zone: 5, size: 59999968, warning_blocks: 5, warning_time: 300, ...o });
  const v = async (a, x) => (await evaluate({ locator: { key: 'world_border', dim: OW }, expected: { value: a }, aspects: { value: { direct: 'NA:x', roundtrip: 'EQUAL' } } }, { sourceEdition: 'java', direct: { world: null }, roundtrip: { edition: 'java', world: {}, _worldFacts: { java_only: {}, borders: { [OW]: x }, gamerules: {} } } })).value.roundtrip.status;
  assert.equal(await v(b({}), undefined), 'PASS', 'UMT J01, mccb26:states (avant : FAIL)'); assert.equal(await v(b({ warning_time: 40 }), undefined), 'FAIL'); assert.equal(await v(b({ size: 500, lerp_target: 500 }), undefined), 'FAIL');
  const n = (o) => borduresAjoutees({ borders: { [OW]: b(o) } }).length; assert.equal(n({}), 0); assert.equal(n({ warning_time: 15, lerp_target: 0 }), 0, 'WorldSwitch B01 : immobile, cible non lue'); assert.equal(n({ size: 60000000, lerp_target: 60000000 }), 0, 'Chunker'); assert.equal(n({ size: 1000, lerp_target: 1000 }), 1); assert.equal(n({ lerp_target: 10, lerp_time: '50' }), 1);
  const vide = await mondeBedrock({}), A = (await sujetsDe('donnees', 'bedrock', vide)).filter((x) => x.expected.kind === 'ajouts'), but = await mondeJava({ dat: { 'dimensions/minecraft/overworld/data/minecraft/world_border.dat': { data: T.c({ center_x: T.d(0), center_z: T.d(0), size: T.d(1000), lerp_target: T.d(1000) }) } } });
  assert.match(JSON.stringify((await noter('donnees', A, { source: { edition: 'bedrock', world: vide }, direct: await vue('java', but) }))[0].res.record.direct), /world_border/);
});
// deux coffres (1,1,1) et (2,1,1) ; `paires` : clés Bedrock de chacun ; `types` : états Java
const coffresB = (paires, faces = ['north', 'north'], trois) => mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), '47:0': sousB(0, [['minecraft:air', {}], ...faces.map((v) => ['minecraft:chest', { 'minecraft:cardinal_direction': T.str(v) }])], (x, y, z) => (y === 1 && z === 1 && x >= 1 && x <= (trois ? 3 : 2) ? Math.min(x, 2) : 0)),
  49: Buffer.concat(paires.map((p, i) => nbtLE({ id: T.str('Chest'), x: T.i(1 + i), y: T.i(1), z: T.i(1), Items: T.lc([]), ...(p ? { pairx: T.i(p[0]), pairz: T.i(1), pairlead: T.b(p[1]) } : {}) }))) } } });
const coffresJ = (types, face = 'north') => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz((x, y, z) => (y === 1 && z === 1 && (x === 1 || x === 2) ? `minecraft:chest[facing=${face},type=${types[x - 1]},waterlogged=false]` : 'minecraft:air')))], { block_entities: T.lc([1, 2].map((x) => T.c({ id: T.str('minecraft:chest'), x: T.i(x), y: T.i(1), z: T.i(1) }))) }) } } });
const coffresVus = async (edS, src, edT, but) => { const s = (await sujetsDe('block_entity', edS, src)).filter((x) => x.aspects.data), S = { edition: edS, world: src }; return (await noter('block_entity', s, { source: S, direct: await vue(edT, but), plus: { _terrainSource: S } })).map((x) => { const v = x.res.data.direct, e = v.evidence || {}; return (e.differing_keys || []).includes('coffre_double') ? 'écart' : (e.unproven_in_target || []).includes('coffre_double') ? 'non jugé' : (e.unites?.j || []).includes('coffre_double') ? 'gardé' : '-'; }); };
test('R128-80 : coffres simples voisins soudés en coffre double à l’aller Java → Bedrock (mesuré : 54 cases)', async () => {
  const simples = await coffresJ(['single', 'single']), n = async (...b) => coffresVus('java', simples, 'bedrock', await coffresB(...b));
  assert.deepEqual(await n([[2, 1], [3, 1]]), ['écart', 'écart'], 'chacun désigne le suivant (UMT)'); assert.deepEqual(await n([[2, 1], null]), ['écart', 'écart']); assert.deepEqual(await n([null, [1, 1]]), ['écart', 'écart']);
  assert.deepEqual(await n([null, null]), ['-', '-']); assert.deepEqual(await n([[0, 1], [3, 1]]), ['-', '-'], 'voisin absent : clés effacées par le jeu');
  assert.deepEqual(await n([[2, 1], [1, 0]], ['north', 'south']), ['-', '-'], 'regards différents'); assert.deepEqual(await n([[2, 1], [1, 0]], ['east', 'east']), ['-', '-'], 'l’un derrière l’autre');
  assert.deepEqual(await n([[2, 1], [3, 1], null], undefined, true), ['non jugé', 'non jugé'], 'trois coffres enchaînés : non mesuré');
});
test('R128-80 : coffre double gardé ou défait, jugé une fois ; moitié Java sans partenaire = coffre simple ; sens Bedrock → Java', async () => {
  const dbl = await coffresJ(['left', 'right']), n = async (src, ...b) => coffresVus('java', src, 'bedrock', await coffresB(...b));
  assert.deepEqual(await n(dbl, [[2, 1], [1, 0]]), ['gardé', '-']); assert.deepEqual(await n(dbl, [null, null]), ['écart', '-']); assert.deepEqual(await n(await coffresJ(['right', 'right']), [null, null]), ['-', '-']);
  const b = async (paires, types) => coffresVus('bedrock', await coffresB(paires), 'java', await coffresJ(types));
  assert.deepEqual(await b([[2, 1], [1, 0]], ['left', 'right']), ['gardé', '-']); assert.deepEqual(await b([[2, 1], [1, 0]], ['single', 'single']), ['écart', '-']); assert.deepEqual(await b([null, null], ['left', 'right']), ['écart', 'écart']); assert.deepEqual(await b([null, null], ['single', 'single']), ['-', '-']);
});
test('R128-81 : porte-armure Java invisible — ni effet ni `IsInvisible` en Bedrock = visible, compté ; `IsInvisible` seul : non jugé', () => {
  const id = 'minecraft:armor_stand', P = { id, Rotation: [0, 0] }, B = (t) => J(id, { ...P, Invisible: 1 }, { Rotation: [0, 0], ...t }), eff = (d, p = 0) => ({ ActiveEffects: [{ Id: 14, Amplifier: 0, Duration: d, Ambient: 0, ShowParticles: p }] });
  assert.deepEqual(ecarts(B({})), ['Invisible']); assert.deepEqual(ecarts(B(eff(-1))), []); assert.ok(B(eff(-1)).evidence.unites.j.includes('Invisible'));
  assert.deepEqual(ecarts(B({ IsInvisible: 1 })), []); assert.ok(B({ IsInvisible: 1 }).evidence.unproven_in_target.includes('Invisible')); assert.deepEqual(ecarts(B({ IsInvisible: 0 })), ['Invisible']);
  assert.deepEqual(ecarts(J(id, { ...P, Invisible: 0 }, { Rotation: [0, 0] })), []);
});
test('R128-82 : comportements de naissance perdus à l’aller Java → Bedrock ; états ultérieurs, créature figée, réparation par le jeu : non comptés', () => {
  const E = (id, s, t, idB = id) => crossData('entity', 'java', { ...f(s), id }, { ...f(t), id: idB }, [id]), D = (...g) => ({ definitions: g.map((x) => `+minecraft:${x}`) }), perd = (v) => (ecarts(v).includes('comportement') ? v.evidence.sample?.comportement?.[1] ?? [] : []), juge = (v) => (v.evidence.unites?.j || []).includes('comportement');
  const tatou = E('minecraft:armadillo', { Age: 0 }, D('armadillo')); assert.ok(ecarts(tatou).includes('comportement'), 'sans groupe d’âge (UMT) : immobile dans le jeu');
  for (const [m, v] of [['tatou né', E('minecraft:armadillo', { Age: 0 }, D('adult', 'unrolled', 'adult_unrolled'))], ['roulé', E('minecraft:armadillo', { Age: 0 }, D('adult', 'rolled_up', 'rolled_up_with_threats'))], ['pillard', E('minecraft:pillager', {}, D('ranged_attack'))],
    ['cheval apprivoisé', E('minecraft:horse', { Tame: 1 }, { ...D('horse_adult', 'horse_tamed'), IsTamed: 1 })], ['cheval-zombie : le jeu le reprend', E('minecraft:zombie_horse', {}, D('horse_adult'))], ['pillard figé', E('minecraft:pillager', { NoAI: 1 }, {})]]) { assert.ok(!ecarts(v).includes('comportement'), m); assert.ok(juge(v), `${m} jugé`); }
  assert.ok(ecarts(E('minecraft:pillager', {}, {})).includes('comportement'), '`definitions` absent'); assert.ok(ecarts(E('minecraft:pillager', {}, { definitions: ['+minecraft:ranged_attack', '-minecraft:ranged_attack'] })).includes('comportement'), 'groupe retiré');
  assert.ok(ecarts(E('minecraft:villager', { Age: 0 }, { definitions: ['+adult', '+armorer', '+make_and_receive_love'] }, 'minecraft:villager_v2')).includes('comportement'), 'sans horaire'); assert.ok(!ecarts(E('minecraft:villager', { Age: 0 }, { definitions: ['+adult', '+armorer', '+make_and_receive_love', '+behavior_non_peasant', '+work_schedule'] }, 'minecraft:villager_v2')).includes('comportement'));
  assert.ok(ecarts(E('minecraft:mooshroom', { NoAI: 1 }, D('mooshroom_brown'))).includes('comportement'), 'figé, mais ni traite ni butin'); assert.equal(juge(E('minecraft:nautilus', { Age: 0 }, { ...D('nautilus_baby'), IsBaby: 0 })), false, 'âge contradictoire');
  assert.deepEqual(perd(E('minecraft:happy_ghast', { Age: 0 }, D('happy_ghast'))).includes('navigation.float'), true);
});
test('R128-82 : golem de cuivre ciré mais minuteur actif ; groupes d’état non jugés nommés', () => {
  const g = (...x) => ecarts(crossData('entity', 'java', { ...f({ next_weather_age: -2, weather_state: 'oxidized' }), id: 'minecraft:copper_golem' }, { ...f({ properties: { 'minecraft:is_waxed': 1, 'minecraft:oxidation_level': 'oxidized' }, definitions: x }), id: 'minecraft:copper_golem' }, ['minecraft:copper_golem']));
  assert.deepEqual(g('+minecraft:copper_golem'), []); assert.deepEqual(g('-minecraft:copper_oxidizing', '+minecraft:becoming_statue'), ['next_weather_age']); assert.deepEqual(g('+minecraft:copper_oxidizing'), ['next_weather_age']); assert.deepEqual(g('+minecraft:copper_oxidizing', '-minecraft:copper_oxidizing'), []);
  const v = crossData('entity', 'java', { ...f({ Age: 0 }), id: 'minecraft:bee' }, { ...f({ definitions: ['+bee_adult', '+track_attacker', '+has_nectar', '+return_to_home', '+default_sound', '+normal_attack'] }), id: 'minecraft:bee' }, ['minecraft:bee']);
  assert.deepEqual(v.evidence.ajouts_non_etablis ?? [], ['definitions:+return_to_home']);
});
test('R128-82 : comportement tiré au sort à la naissance (noyé, piglin : épée OU arc) — l’un ou l’autre exigé ; golem ciré sans oxydation : conforme', () => {
  const E = (id, s, g, p = {}) => ecarts(crossData('entity', 'java', { ...f(s), id }, { ...f({ definitions: g.map((x) => `+minecraft:${x}`), ...p }), id }, [id])).includes('comportement');
  assert.equal(E('minecraft:drowned', {}, ['drowned', 'adult_drowned']), true, 'UMT J01 000933 : aucune attaque'); assert.equal(E('minecraft:drowned', {}, ['adult_drowned', 'melee_mode']), false); assert.equal(E('minecraft:drowned', { NoAI: 1 }, ['adult_drowned']), false, 'figé');
  assert.equal(E('minecraft:drowned', {}, ['adult_drowned', 'ranged_mode', 'mode_switcher']), false); assert.equal(E('minecraft:copper_golem', { next_weather_age: -2 }, ['copper_golem'], { properties: { 'minecraft:is_waxed': 1 } }), false, 'ciré'); assert.equal(E('minecraft:copper_golem', {}, ['copper_golem']), true, 'non ciré : ne s’oxyde plus');
});
test('R128-83 : coffre d’un âne, d’une mule, d’un lama — Bedrock = Java + 1 (place 0 = selle ou tapis), dans les deux sens', async () => {
  const { crossEditionSlot, compareByPosition } = await import('../../lib/slots.mjs');
  for (const id of ['donkey', 'mule', 'llama', 'trader_llama']) { assert.equal(crossEditionSlot(`minecraft:${id}`, 0, 'java'), 1); assert.equal(crossEditionSlot(`minecraft:${id}`, 14, 'java'), 15); assert.equal(crossEditionSlot(`minecraft:${id}`, 15, 'bedrock'), 14); }
  assert.equal(crossEditionSlot('minecraft:chest_minecart', 4, 'java'), 4); assert.equal(crossEditionSlot('minecraft:donkey', undefined, 'java'), undefined, 'place non relevée');
  const v = (d) => compareByPosition([{ id: 'a', slot: 2 }, { id: 'b', slot: 5 }], [{ slot: 2 + d, item: { id: 'a' } }, { slot: 5 + d, item: { id: 'b' } }], (e) => crossEditionSlot('minecraft:donkey', e.slot, 'java'), (e, g) => e.id === g.id, { exact: true });
  assert.equal(v(1).status, 'PASS', 'WorldSwitch J02'); assert.notEqual(v(-1).status, 'PASS', 'UMT J02 : décalé de deux places'); assert.notEqual(v(0).status, 'PASS', 'copie brute');
});
test('R128-84 : petit hoglin que les piglins ne chassent pas — sans porteur en Bedrock, compté ; adulte jugé sur ses groupes', () => {
  const v = (s, g) => crossData('entity', 'java', { ...f(s), id: 'minecraft:hoglin' }, { ...f({ definitions: g.map((x) => `+${x}`) }), id: 'minecraft:hoglin' }, ['minecraft:hoglin']);
  const petit = v({ CannotBeHunted: 1, Age: -100 }, ['minecraft:hoglin_baby', 'zombification_sensor']); assert.deepEqual(petit.evidence.sans_porteur ?? [], ['CannotBeHunted']); assert.equal(petit.evidence.unproven_in_target, undefined);
  assert.equal(v({ CannotBeHunted: 0, Age: -100 }, ['minecraft:hoglin_baby', 'zombification_sensor']).evidence.sans_porteur, undefined);
  const a = v({ CannotBeHunted: 1, Age: 0 }, ['minecraft:hoglin_adult', 'huntable_adult', 'zombification_sensor']); assert.deepEqual(ecarts(a), ['CannotBeHunted']); assert.equal(a.evidence.sans_porteur, undefined);
});
test('R128-85 : créature ordinaire écrite avec l’attribut de l’autre édition — vitesse vers Bedrock ; vitesse, attaque, portée vers Java', () => {
  const B = (o) => Object.entries(o).map(([n, v]) => ({ Name: `minecraft:${n}`, Base: v, Current: v })), J = (o) => Object.entries(o).map(([n, v]) => ({ id: `minecraft:${n}`, base: v }));
  const jb = (id, src, out, s = {}, tid = id) => ecarts(crossData('entity', 'java', { ...f({ ...(src ? { attributes: J(src) } : {}), ...s }), id: `minecraft:${id}` }, { ...f({ Attributes: B(out) }), id: `minecraft:${tid}` }, [`minecraft:${id}`])).includes('attributes');
  const bj = (id, src, out, tid = id) => ecarts(crossData('entity', 'bedrock', { ...f({ Attributes: B(src) }), id: `minecraft:${id}` }, { ...f(out ? { attributes: J(out) } : {}), id: `minecraft:${tid}` }, [`minecraft:${id}`])).includes('attributes');
  assert.equal(jb('camel', null, { movement: 0.9 }), true, 'UMT J03 000002 : dix fois trop rapide'); assert.equal(jb('camel', null, { movement: 0.09 }), false);
  assert.equal(jb('parrot', { movement_speed: 0.2 }, { movement: 0.2 }), true, 'WorldSwitch J01 001129'); assert.equal(jb('parrot', { movement_speed: 0.2 }, { movement: 0.4 }), false); assert.equal(jb('parrot', null, {}), false, 'attribut non écrit : celui de l’espèce');
  assert.equal(jb('parrot', { movement_speed: 0.2 }, { movement: 0.2 }, { NoAI: 1 }), false, 'figé'); assert.equal(jb('squid', null, { movement: 0.7 }), false, 'sans effet mesuré'); assert.equal(jb('villager', null, { follow_range: 16, movement: 0.5 }, {}, 'villager_v2'), false, 'portée de vue : sans effet');
  assert.equal(jb('drowned', null, { movement: 0.25 }), false, 'valeur native d’un petit');
  assert.equal(bj('iron_golem', { attack_damage: 7, movement: 0.25 }, { attack_damage: 7, movement_speed: 0.25 }), true, 'UMT B02 000013'); assert.equal(bj('iron_golem', { attack_damage: 7 }, { attack_damage: 15 }), false); assert.equal(bj('iron_golem', { attack_damage: 7 }, null), false);
  assert.equal(bj('villager_v2', { follow_range: 128 }, { follow_range: 128 }, 'villager'), true, 'portée copiée'); assert.equal(bj('panda', { movement: 0.07 }, { movement_speed: 0.07 }), false, 'panda paresseux'); assert.equal(bj('wither_skeleton', { attack_damage: 4 }, { attack_damage: 4 }), false, 'posée par le jeu');
  assert.equal(bj('creeper', { attack_damage: 3 }, { attack_damage: 3 }), false, 'un creeper ne frappe pas'); assert.equal(bj('armor_stand', { knockback_resistance: 1 }, { knockback_resistance: 1 }), false);
});

test('R128-86 : valeur du moteur quand l’espèce Bedrock n’en a pas ; vitesse d’une espèce à groupes de comportements', () => {
  const B = (o) => Object.entries(o).map(([n, v]) => ({ Name: `minecraft:${n}`, Base: v, Current: v })), J = (o) => Object.entries(o).map(([n, v]) => ({ id: `minecraft:${n}`, base: v }));
  const jb = (id, src, out, s = {}, tid = id) => ecarts(crossData('entity', 'java', { ...f({ ...(src ? { attributes: J(src) } : {}), ...s }), id: `minecraft:${id}` }, { ...f({ Attributes: B(out) }), id: `minecraft:${tid}` }, [`minecraft:${id}`])).includes('attributes');
  const bj = (id, src, out, tid = id) => ecarts(crossData('entity', 'bedrock', { ...f({ Attributes: B(src) }), id: `minecraft:${id}` }, { ...f(out ? { attributes: J(out) } : {}), id: `minecraft:${tid}` }, [`minecraft:${id}`])).includes('attributes');
  assert.equal(bj('zombie_pigman', { follow_range: 16 }, { follow_range: 16 }, 'zombified_piglin'), true, 'UMT B03 000060 : 16 au lieu de 35'); assert.equal(bj('zombie_pigman', { follow_range: 16 }, null, 'zombified_piglin'), false);
  assert.equal(jb('nautilus', { movement_speed: 1 }, { movement: 1 }), true, 'WorldSwitch J02 000409 : trois fois trop rapide'); assert.equal(jb('nautilus', { movement_speed: 1 }, { movement: 0.15 }), false); assert.equal(jb('enderman', null, { movement: 0.45 }), false, 'valeur d’un groupe');
});
test('R128-87 : lichen marqué sans aucun appui — le jeu le retire : absent de la sortie = même monde ; avec appui, sans marque ou remplacé : perte', async () => {
  const P = [[5, 5, 5]], L = (o, eau = false) => `minecraft:glow_lichen[down=${!!o.bas},east=${!!o.est},north=false,south=false,up=false,waterlogged=${eau},west=false]`;
  const m = (bloc, marques, appui = null) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz(plat((x, y, z) => (y === 5 && z === 5 && x === 5 ? bloc : y === 5 && z === 5 && x === 6 ? appui : null))))], marques ? marquesJ(marques) : { xPos: T.i(0), zPos: T.i(0), yPos: T.i(0) }) } } });
  const n = async (a, b) => { const s = (await sujetsDe('terrain', 'java', a)).filter((x) => x.locator.chunk), r = (await noter('terrain', s, { source: { edition: 'java', world: a }, retour: await vue('java', b) }))[0].res; return ['blocks', 'states', 'ticks'].map((k) => (['FAIL', 'PARTIAL'].includes(etat(r[k].roundtrip)) ? k : null)).filter(Boolean).join(); };
  const seul = await m(L({ est: 1 }), P), vide = await m(null, null); assert.equal(await n(seul, vide), '', 'retiré comme le fait le jeu (avant : bloc, état et marque perdus)');
  assert.equal(await n(seul, await m(L({ est: 1 }), null)), 'ticks', 'lichen gardé sans sa marque : il reste en l’air'); assert.equal(await n(seul, await m('minecraft:stone', null)), 'blocks,states,ticks', 'remplacé par autre chose');
  assert.equal(await n(await m(L({ est: 1 }), null), vide), 'blocks,states', 'sans marque : le jeu le garde'); assert.equal(await n(await m(L({ est: 1 }), P, 'minecraft:stone'), await m(null, null, 'minecraft:stone')), 'blocks,states', 'tenu par la pierre : perdu');
  const cl = 'minecraft:oak_fence[east=false,north=false,south=false,waterlogged=false,west=false]'; assert.equal(await n(await m(L({ est: 1 }), P, cl), await m(null, null, cl)), '', 'une barrière ne tient pas un lichen (J03 000641)');
  assert.match(await n(await m(L({ est: 1 }, true), P), vide), /blocks,states/, 'lichen dans l’eau : l’eau doit rester');
});
test('R128-87 : lichen marqué à l’aller — absent ou réduit aux faces tenues : juste ; face tenue perdue, bloc tenu perdu : écart', async () => {
  const b = (est, bas) => `minecraft:glow_lichen[down=${bas},east=${est},north=false,south=false,up=false,waterlogged=false,west=false]`, src = (e, marques) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, xyz(plat((x, y, z) => (y === 2 && z === 5 && x === 5 ? e : null))))], marques ? marquesJ(marques) : { xPos: T.i(0), zPos: T.i(0), yPos: T.i(0) }) } } });
  const out = (bits) => mondeBedrock({ chunks: { '0,0,0': { 44: Buffer.from([42]), '47:0': sousB(0, [['minecraft:air', {}], ['minecraft:stone', {}], ['minecraft:glow_lichen', { multi_face_direction_bits: T.i(bits ?? 0) }]], (x, y, z) => (y < 2 ? 1 : bits !== null && x === 5 && y === 2 && z === 5 ? 2 : 0)) } } });
  const n = async (e, marques, bits) => { const a = await src(e, marques), s = (await sujetsDe('terrain', 'java', a)).filter((x) => x.locator.chunk), r = (await noter('terrain', s, { source: { edition: 'java', world: a }, direct: await vue('bedrock', out(bits)) }))[0].res; return JSON.stringify([r.blocks.direct.evidence.wrong, r.states.direct.evidence.wrong]); }, P = [[5, 2, 5]];
  const BAS = 1, EST = 32; const base = JSON.parse(await n(b(false, true), null, BAS)); assert.deepEqual(base, [0, 0], 'témoin : lichen au sol, codage des faces');
  assert.equal(await n(b(true, false), P, null), '[0,0]', 'sans appui : retiré'); assert.equal(await n(b(true, false), null, null), '[1,1]', 'sans marque : perte'); assert.equal(await n(b(false, true), P, null), '[1,1]', 'tenu au sol : perte');
  assert.equal(await n(b(true, true), P, BAS), '[0,0]', 'seule la face sans appui tombe'); assert.equal(await n(b(true, true), P, EST), '[0,1]', 'face tenue perdue'); assert.equal(await n(b(true, true), null, BAS), '[0,1]', 'sans marque : la face devait rester');
});
test('R128-88 : générateur d’épreuves réglé sur place — même contenu sous l’écriture de chaque édition ; recharge lue dans la configuration Bedrock', () => {
  const v = (s, t, ed = 'java') => crossData('block_entity', ed, f(s), f(t), ['minecraft:trial_spawner']), pot = (id, e = {}, w = 1) => [{ data: { entity: { id: `minecraft:${id}`, ...e } }, weight: w }];
  const BU = [['consumables', 1], ['key', 1]].map(([n, w]) => ({ data: `loot_tables/spawners/trial_chamber/${n}.json`, weight: w }));
  const j = (o = {}, e = { NoAI: 1, PersistenceRequired: 1 }) => ({ simultaneous_mobs: 1, total_mobs: 2, spawn_potentials: pot('zombie', e), ...o }), b = (o = {}) => ({ items_to_drop_when_ominous: 'loot_tables/spawners/trial_chamber/items_to_drop_when_ominous.json', loot_tables_to_eject: BU, simultaneous_mobs: 1, simultaneous_mobs_added_per_player: 1, spawn_potentials: pot('zombie'), spawn_range: 4, target_cooldown_length: 600, ticks_between_spawn: 40, total_mobs: 2, total_mobs_added_per_player: 2, ...o });
  const S = { normal_config: j(), target_cooldown_length: 600 }, x = v(S, { normal_config: b() }); assert.equal(x.status, 'PASS', 'WorldSwitch J02 000011'); assert.deepEqual(x.evidence.sans_porteur, ['normal_config.spawn_potentials[0].entity.NoAI'], 'créature figée devenue mobile : perte sans solution, nommée');
  assert.equal(v({ normal_config: j({}, {}), target_cooldown_length: 600 }, { normal_config: b() }).evidence.sans_porteur, undefined);
  for (const [k, w] of [['total_mobs', 6], ['spawn_range', 9], ['ticks_between_spawn', 20], ['simultaneous_mobs_added_per_player', 2], ['spawn_potentials', pot('husk')], ['spawn_potentials', pot('zombie', {}, 5)], ['loot_tables_to_eject', BU.slice(1)], ['items_to_drop_when_ominous', 'loot_tables/chests/simple_dungeon.json']]) assert.deepEqual(ecarts(v(S, { normal_config: b({ [k]: w }) })), ['normal_config'], k);
  assert.deepEqual(ecarts(v(S, { normal_config: b({ target_cooldown_length: 36000 }) })), ['target_cooldown_length']); assert.deepEqual(ecarts(v({ ...S, ominous_config: j() }, { normal_config: b(), ominous_config: b({ target_cooldown_length: 9 }) })), ['target_cooldown_length'], 'une seule des deux recharges');
  assert.deepEqual(ecarts(v(S, {})), ['normal_config', 'target_cooldown_length'], 'Chunker'); const N = 'minecraft:trial_chamber/breeze/normal'; assert.deepEqual(ecarts(v({ normal_config: N }, { normal_config: N })), []); assert.deepEqual(ecarts(v({ normal_config: N, target_cooldown_length: 600 }, { normal_config: N })), ['target_cooldown_length'], 'nom : recharge par défaut');
  assert.deepEqual(ecarts(v({ required_player_range: 14 }, { required_player_range: 14, normal_config: b({ target_cooldown_length: 36000 }) })), ['normal_config'], 'créatures ajoutées à un générateur inerte'); assert.deepEqual(ecarts(v({ required_player_range: 14 }, { required_player_range: 14, normal_config: b({ spawn_potentials: [], target_cooldown_length: 36000 }) })), [], 'inerte des deux côtés');
  assert.deepEqual(ecarts(v({ normal_config: b() }, { normal_config: j({}, {}), target_cooldown_length: 600 }, 'bedrock')), []); assert.deepEqual(ecarts(v({ normal_config: b() }, { normal_config: j({}, {}) }, 'bedrock')), ['target_cooldown_length']); assert.deepEqual(ecarts(v({ normal_config: b({ target_cooldown_length: 36000 }) }, { normal_config: j({}, {}) }, 'bedrock')), []);
  assert.ok(v({ normal_config: j({ spawn_potentials: pot('slime', { Size: 1 }) }), target_cooldown_length: 600 }, { normal_config: b({ spawn_potentials: pot('slime', { Size: 2 }) }) }).evidence.unproven_in_target?.includes('normal_config'), 'taille : correspondance non établie, ni juste ni fausse');
});
test('R128-89 : patrouille Java — un chef sans but ne marche pas ; avec un but, l’arrêt est un écart ; suiveur sans but : non établi', () => {
  const v = (s, g) => ecarts(J('minecraft:vindicator', { Health: 5, ...s }, { definitions: g.map((x) => `+minecraft:${x}`) })).includes('Patrolling'), chef = { Patrolling: 1, PatrolLeader: 1 };
  assert.equal(v(chef, ['vindicator']), false, 'J05 000108'); assert.equal(v({ ...chef, patrol_target: [9, 64, 9] }, ['vindicator']), true); assert.equal(v({ ...chef, patrol_target: [9, 64, 9] }, ['patrol_captain']), false);
  assert.equal(v(chef, ['patrol_captain']), true, 'mis en marche alors qu’il ne bougeait pas'); assert.equal(v({ Patrolling: 1 }, ['vindicator']), false); assert.equal(v({ Patrolling: 1 }, ['patrol_follower']), false); assert.equal(v({ Patrolling: 0 }, ['patrol_follower']), true);
});
test('R128-90 : pack qui remet bordures et horloges au premier chargement — valeurs jugées une fois posées ; valeur fausse, pack éteint, déjà joué ou qui fait autre chose : écart', async () => {
  const b = (dim, cote, c = 0.5) => ({ [`dimensions/minecraft/${dim}/data/minecraft/world_border.dat`]: { data: T.c({ center_x: T.d(c), center_z: T.d(c), damage_per_block: T.d(Math.fround(0.2)), lerp_target: T.d(cote), lerp_time: { type: 'long', value: [0, 0] }, safe_zone: T.d(5), size: T.d(cote), warning_blocks: T.i(16), warning_time: T.i(300) }) } });
  const h = (o) => ({ 'data/minecraft/world_clocks.dat': { data: T.c(o) } }), pause = (n) => T.c({ paused: T.b(1), total_ticks: { type: 'long', value: [0, n] } }), ow = { [OW]: T.c({ total_ticks: { type: 'long', value: [0, 6000] } }) }, H = 'mod:midi', M = (o) => JSON.stringify(o), F = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Buffer.from(v)]));
  const decl = { 'datapacks/mod/pack.mcmeta': '{"pack":{}}', 'datapacks/mod/data/mod/world_clock/midi.json': '{}' }, N = 'execute in minecraft:the_nether run worldborder';
  const pack = ({ bord = 125000, sur = 'v', borne = { min_format: 88, max_format: 999 }, plus = '', tag = 'load', mod = decl } = {}) => { const r = 'datapacks/remise/', d = sur ? `${r}${sur}/` : r; return F({ ...mod, [`${r}pack.mcmeta`]: M({ pack: {}, ...(sur ? { overlays: { entries: [{ directory: sur, ...borne }] } } : {}) }),
    [`${d}data/minecraft/tags/function/${tag}.json`]: M({ values: ['re:a'] }), [`${d}data/re/function/a.mcfunction`]: 'execute unless data storage re:etat {lot:"1"} run function re:b\n', [`${d}data/re/function/b.mcfunction`]: `data modify storage re:etat lot set value "1"\nfunction re:n\nfunction re:h\n${plus}`,
    [`${d}data/re/function/n.mcfunction`]: `${N} center 0.5 0.5\n${N} set ${bord}\n${N} damage amount 0.2\n${N} damage buffer 5\n${N} warning distance 16\n${N} warning time 300\n`, [`${d}data/re/function/h.mcfunction`]: `time of ${H} set 12345\ntime of ${H} pause\ntime of ${OW} pause\n` }); };
  const src = await mondeJava({ dat: { ...b('the_nether', 125000), ...h({ [OW]: pause(6000), [H]: pause(12345) }), ...F(decl) } }), S = (await sujetsDe('world', 'java', src)).filter((x) => ['world_border', 'java_only:custom_clocks', 'etat:horloge_arretee'].includes(x.locator.key) && (x.locator.key !== 'world_border' || /nether/.test(x.locator.dim)));
  assert.equal(S.length, 3); const neuf = { ...b('the_nether', 1000000, 0.0625), ...h(ow) };
  const n = async (dat, level = {}) => (await noter('world', S, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ dat: { ...neuf, ...dat }, level })) })).filter((x) => etat(x.res.value.roundtrip) !== 'PASS').map((x) => x.s.locator.key.split(':').pop()).sort().join();
  const TOUT = 'custom_clocks,horloge_arretee,world_border'; assert.equal(await n(F(decl)), TOUT, 'témoin : sans pack, tout est perdu');
  assert.equal(await n(pack()), '', 'WorldSwitch J03 (avant : bordures et horloges perdues) — vérifié au serveur 26.3'); assert.equal(await n(pack({ sur: '' })), '', 'même pack sans surcouche');
  assert.equal(await n(pack({ bord: 125001 })), 'world_border', 'mauvaise taille posée'); assert.equal(await n(pack({ borne: { min_format: 88, max_format: 100 } })), TOUT, 'surcouche d’une autre version : jamais jouée');
  assert.equal(await n(pack({ plus: 'kill @e' })), TOUT, 'pack qui fait autre chose : effet non établi'); assert.equal(await n(pack({ tag: 'tick' })), TOUT, 'à chaque tick : pas une remise');
  assert.equal(await n(pack({ mod: {} })), 'custom_clocks,horloge_arretee', 'horloge inconnue : le jeu refuse cette fonction, pas la bordure'); assert.equal(await n({ ...pack(), 'data/re/command_storage.dat': { data: T.c({}) } }), TOUT, 'drapeau déjà rangé : le pack ne se joue plus');
  assert.equal(await n(pack(), { DataPacks: T.c({ Disabled: T.ls(['file/remise']) }) }), TOUT, 'pack éteint');
});
test('R128-90 : contenu d’un pack rangé dans une surcouche — vu comme le jeu le voit ; ce qu’il exécute n’est plus dit « vide »', async () => {
  const { surcouches, effetPack } = await imp('families/world.mjs'), e = (entrees) => { const c = ['pack.mcmeta', 'v/data/minecraft/tags/function/tick.json']; return effetPack(surcouches(c, [['pack.mcmeta', JSON.stringify({ overlays: { entries: entrees } })]]).chemins); };
  assert.equal(e([{ directory: 'v', min_format: 88, max_format: 999 }]), 'execute', 'avant : « vide », ajout secondaire'); assert.equal(e([{ directory: 'v', formats: [48, 200] }]), 'execute'); assert.equal(e([{ directory: 'v', formats: { min_inclusive: 48, max_inclusive: 100 } }]), 'vide'); assert.equal(e([{ directory: 'v', min_format: [122, 0], max_format: 999 }]), 'vide'); assert.equal(e([]), 'vide', 'dossier non déclaré : ignoré par le jeu'); assert.equal(e([{ directory: 'v' }]), 'execute', 'bornes illisibles : jamais tu');
});

test('R128-92 : monture figée (`NoAI`) écrite à vitesse 0 vers Bedrock = fidèle ; pas figée, autre vitesse ou saut changé : écart', () => {
  const v = (id, noai, w, saut = 0.5) => ecarts(crossData('entity', 'java', f({ id, ...(noai === undefined ? {} : { NoAI: noai }), attributes: [{ id: 'minecraft:movement_speed', base: 0.225 }, { id: 'minecraft:jump_strength', base: 0.5 }] }), f({ identifier: id, Attributes: [{ Name: 'minecraft:movement', Base: w, Current: w }, { Name: 'minecraft:horse.jump_strength', Base: saut, Current: saut }] }), [id])).includes('attributes');
  assert.equal(v('minecraft:horse', 1, 0), false, 'avant : écart MAJEUR (WorldSwitch J02 : 26, J04 : 1)'); assert.equal(v('minecraft:horse', 0, 0), true, 'pas figée en Java : immobile à tort'); assert.equal(v('minecraft:horse', undefined, 0), true);
  assert.equal(v('minecraft:horse', 1, 0.1), true, 'autre vitesse'); assert.equal(v('minecraft:horse', 1, 0, 0.9), true, 'le saut reste jugé'); assert.equal(v('minecraft:horse', 1, 0, 0), true, 'saut perdu : pas excusé par la vitesse 0'); assert.equal(v('minecraft:pig', 1, 0), false); assert.equal(v('minecraft:pig', 0, 0), true);
});

test('R128-93 : éléments abîmés — chaque bloc, état et créature compte pour un ; ni doublon terrain / bloc, ni créature comptée par propriété', async () => {
  const { elementsAbimes } = await imp('lib/elements.mjs'), O = ['CRITICAL', 'MAJOR', 'MINOR', 'NORMAL'], x = (status, evidence = {}) => ({ evaluated: true, status, rule: 'r', evidence });
  const L = (id, family, aspects, locator, c = {}) => ({ id, family, locator, c, aspects: Object.fromEntries(Object.entries(aspects).map(([a, v]) => [a, { direct: v }])) }), dim = 'minecraft:overworld';
  const n = (rows) => { const m = new Map(rows.map((r) => [r.id, r])), e = elementsAbimes(rows, 'direct', (id) => m.get(id), (r, a) => m.get(r.id).c[a] || 'MAJOR', O); return Object.fromEntries(O.filter((c) => e[c].total).map((c) => [c, e[c].total])); };
  const perdu = { blocks: x('FAIL', { observed: 'chunk-missing', wrong: 32000, judged: 32000 }), states: x('FAIL', { observed: 'chunk-missing', wrong: 32000 }), biomes: x('FAIL', { observed: 'chunk-missing', wrong: 1536 }), generation: x('FAIL', { observed: 'chunk-missing' }) };
  assert.deepEqual(n([L('t', 'terrain', perdu, { dim, chunk: [0, 0] })]), { MAJOR: 65536 }, 'chunk perdu : avant 4');
  const b = (pos, a = { state: x('FAIL') }) => L(`b${pos}`, 'block', a, { dim, pos });
  assert.deepEqual(n([b([3, 64, 3]), L('t', 'terrain', { states: x('PARTIAL', { wrong: 9 }) }, { dim, chunk: [0, 0] })]), { MAJOR: 9 }, 'case déjà comptée par le terrain, dans tout ordre');
  assert.deepEqual(n([b([17, 64, -3]), L('t', 'terrain', { states: x('PARTIAL', { wrong: 9 }) }, { dim, chunk: [0, 0] })]), { MAJOR: 10 }, 'autre chunk'); assert.deepEqual(n([b([3, 64, 3], { identity: x('FAIL'), variant: x('FAIL'), state: x('FAIL') })]), { MAJOR: 2 }, 'un bloc et son état');
  assert.deepEqual(n([L('e', 'entity', { identity: x('FAIL'), position: x('FAIL'), health: x('FAIL') }, { dim }, { position: 'MINOR', health: 'CRITICAL' })]), { CRITICAL: 1 }, 'une créature = un élément, à la gravité la plus haute');
  assert.deepEqual(n([L('k', 'terrain', { ticks: x('PARTIAL', { perdus_ou_changes: 3, en_plus: 2 }), blocks: x('PASS') }, { dim, chunk: [0, 0] })]), { MAJOR: 5 }); assert.deepEqual(n([L('p', 'entity_extra', { extra: x('FAIL', { extra_count: 4 }) }, {})]), { MAJOR: 4 });
  assert.deepEqual(n([L('d', 'custom_dimension', { blocks: x('FAIL', { observed: 'chunk-missing', wrong: 0 }), biomes: x('FAIL', { observed: 'chunk-missing', wrong: 1536 }) }, { dim: 'a:b', chunk: [0, 0] })]), { MAJOR: 1536 }, 'chunk vide perdu : aucun bloc');
  assert.deepEqual(n([L('g', 'terrain', { biomes: x('FAIL', { sans_solution: true, sans_porteur_count: 1536, wrong: 0 }) }, { dim, chunk: [0, 0] }, { biomes: 'NORMAL' })]), { NORMAL: 1536 }); assert.deepEqual(n([L('u', 'terrain', { blocks: x('FAIL') }, { dim, chunk: [0, 0] })]), { MAJOR: 1 }, 'ampleur inconnue : 1, dit à part');
});
