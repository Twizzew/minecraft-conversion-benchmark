// Mission R120 — défauts A2, A3, A4 de l'audit indépendant du 16/12/2026 (après R119). Chaque test commence par la cause qu'il ferme
// (tools/selftest/fautes-r120.mjs y réintroduit une faute par invariant). Les cas marqués « sonde » reprennent les entrées exactes des sondes de
// l'audit (sonde-dalles.mjs, sonde-coffre-ambigu.mjs) ou un cas réel des 32 cellules ; chaque test a un témoin positif et un témoin négatif.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T, bItem, jItem, javaWorld, bedrockWorld, view, run, status, useSyntheticJavaReports, ARBRE_COMMANDES } from './helpers.mjs';
const imp = (p) => import(`../../${p}`);
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const v = (x) => (x ? (x.ok ? 'ok' : 'FAIL') : 'sans-reference');

test('R120-A2 : J→B, cible admise d’un AUTRE nom jugée par la table (dalles simple ↔ double, capteur inversé) ; nom non admis laissé à l’identité', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const j = (name, props) => ({ name: `minecraft:${name}`, props }), b = (name, states) => ({ name: `minecraft:${name}`, states });
  // sonde-dalles.mjs (entrées exactes)
  assert.equal(v(etatDirect('java', j('stone_slab', { type: 'bottom', waterlogged: 'false' }), b('normal_stone_slab', { 'minecraft:vertical_half': 'bottom' }))), 'ok', 'témoin');
  assert.equal(v(etatDirect('java', j('stone_slab', { type: 'bottom', waterlogged: 'false' }), b('normal_stone_slab', { 'minecraft:vertical_half': 'top' }))), 'FAIL', 'témoin faute');
  assert.equal(v(etatDirect('java', j('stone_slab', { type: 'bottom', waterlogged: 'false' }), b('normal_stone_double_slab', { 'minecraft:vertical_half': 'bottom' }))), 'FAIL', 'simple → double (avant : non jugé)');
  assert.equal(v(etatDirect('java', j('stone_slab', { type: 'double', waterlogged: 'false' }), b('normal_stone_slab', { 'minecraft:vertical_half': 'bottom' }))), 'FAIL', 'double → simple (avant : non jugé)');
  assert.equal(v(etatDirect('java', j('stone_slab', { type: 'double', waterlogged: 'false' }), b('normal_stone_double_slab', { 'minecraft:vertical_half': 'bottom' }))), 'ok', 'double → double');
  // cas réel (UMT J01, J01@2.0/block/106852) : dalle de soufre double écrite simple
  const r = etatDirect('java', j('sulfur_slab', { type: 'double', waterlogged: 'false' }), b('sulfur_slab', { 'minecraft:vertical_half': 'bottom' }));
  assert.equal(v(r), 'FAIL'); assert.match(r.attendu, /sulfur_double_slab/); assert.match(r.observe, /^minecraft:sulfur_slab/);
  // analogue : capteur de lumière normal ↔ inversé (deux noms Bedrock, un seul bloc Java)
  assert.equal(v(etatDirect('java', j('daylight_detector', { inverted: 'false', power: '0' }), b('daylight_detector_inverted', { redstone_signal: 0 }))), 'FAIL');
  assert.equal(v(etatDirect('java', j('daylight_detector', { inverted: 'true', power: '0' }), b('daylight_detector_inverted', { redstone_signal: 0 }))), 'ok');
  // nom non admis par l'identité : jugé (en échec) par l'aspect identité seul, jamais compté deux fois
  assert.equal(v(etatDirect('java', j('stone_slab', { type: 'bottom', waterlogged: 'false' }), b('air', {}))), 'sans-reference');
});

test('R120-A2 : J→B, même fluide sous l’autre nom (eau ↔ eau qui coule) : jugé sur la profondeur, preuve au nom réellement écrit', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const eau = (level) => ({ name: 'minecraft:water', props: { level: String(level) } });
  assert.equal(v(etatDirect('java', eau(3), { name: 'minecraft:water', states: { liquid_depth: 3 } })), 'ok', 'eau niveau 3 écrite immobile (avant : non jugée)');
  const x = etatDirect('java', eau(3), { name: 'minecraft:water', states: { liquid_depth: 5 } });
  assert.equal(v(x), 'FAIL', 'profondeur changée (avant : non jugée)'); assert.match(x.observe, /^minecraft:water\{/, 'nom écrit, pas le nom de la table');
  assert.equal(v(etatDirect('java', { name: 'minecraft:lava', props: { level: '0' } }, { name: 'minecraft:flowing_lava', states: { liquid_depth: 0 } })), 'ok');
  assert.equal(v(etatDirect('java', { name: 'minecraft:lava', props: { level: '0' } }, { name: 'minecraft:flowing_water', states: { liquid_depth: 0 } })), 'sans-reference', 'autre fluide : identité');
});

test('R120-A2 : B→J, nom Java admis mais image d’un AUTRE état de la source : jugé par l’image de la sortie dans la même table', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const src = { name: 'minecraft:big_dripleaf', states: { big_dripleaf_head: 0, big_dripleaf_tilt: 'none', 'minecraft:cardinal_direction': 'north' } };
  assert.equal(v(etatDirect('bedrock', src, { name: 'minecraft:big_dripleaf_stem', props: { facing: 'north', waterlogged: 'false' } })), 'ok', 'tige → tige');
  assert.equal(v(etatDirect('bedrock', src, { name: 'minecraft:big_dripleaf', props: { facing: 'north', tilt: 'none', waterlogged: 'false' } })), 'FAIL', 'tige → tête (avant : non jugé)');
  assert.equal(v(etatDirect('bedrock', src, { name: 'minecraft:stone', props: {} })), 'sans-reference', 'nom non admis : identité');
});

test('R120-A3 : paire de coffres incohérente dans la SORTIE — échec dans chaque disposition = échec ; sinon non évalué, jamais réussi', async () => {
  if (!process.env.MCCB_JAVA_REPORTS) useSyntheticJavaReports(['minecraft:diamond', 'minecraft:emerald']);
  // sonde-coffre-ambigu.mjs (entrées exactes)
  const P = [10, 64, 10], Q = [11, 64, 10];
  const bchest = (pos, items, extra = {}) => T.c({ id: T.str('Chest'), x: T.i(pos[0]), y: T.i(pos[1]), z: T.i(pos[2]), Items: T.lc(items), ...extra });
  const pairTo = (pos, lead) => ({ pairx: T.i(pos[0]), pairz: T.i(pos[2]), ...(lead === undefined ? {} : { pairlead: T.b(lead) }) });
  const SRC = () => bedrockWorld({ blockEntities: [bchest(P, [bItem('minecraft:diamond', 64, 0)], pairTo(Q, 1)), bchest(Q, [bItem('minecraft:emerald', 1, 0)], pairTo(P, 0))] });
  const cible = (n, leadQ, autre = bItem('minecraft:emerald', 1, 0)) => bedrockWorld({ blockEntities: [bchest(P, [bItem('minecraft:diamond', n, 0)], pairTo(Q, 1)), bchest(Q, [autre], pairTo(P, leadQ))] });
  const note = async (w) => { const rows = await run('item_stack', { source: SRC(), sourceEdition: 'bedrock', roundtrip: view('bedrock', w) }); const x = rows.find((y) => y.subject.locator.pos.join() === P.join()); return [status(x.res.identity.roundtrip), status(x.res.count.roundtrip), x.res.count.roundtrip]; };
  assert.deepEqual((await note(cible(1, 0))).slice(0, 2), ['PASS', 'FAIL'], 'paire valide (témoin)');
  const [id1, n1, c1] = await note(cible(1, 1));
  assert.equal(n1, 'FAIL', 'deux meneurs, 64 → 1 : échec dans les deux dispositions (avant : non évalué)');
  assert.equal(c1.evidence.disposition, 'ordre-indetermine-echec-dans-chaque-disposition');
  assert.equal(id1, 'NE:double-chest-half-order-undetermined', 'identité : retrouvée dans une disposition, absente dans l’autre');
  assert.deepEqual((await note(cible(64, 1))).slice(0, 2), ['NE:double-chest-half-order-undetermined', 'NE:double-chest-half-order-undetermined'], 'sans perte : jamais réussi');
  // analogue : les deux moitiés portent le même objet à la même case — une disposition conserve 64, l'autre non : non évalué
  assert.equal((await note(cible(1, 1, bItem('minecraft:diamond', 64, 0))))[1], 'NE:double-chest-half-order-undetermined', 'une disposition conserve la pile');
  assert.equal((await note(cible(1, 1, bItem('minecraft:diamond', 2, 0))))[1], 'FAIL', 'aucune disposition ne conserve 64');
});

test('R120-A4 : extraits appariés — un écart au-delà de la borne reste VISIBLE dans la preuve (attendu ≠ observé)', async () => {
  const { capPaire, cap } = await imp('lib/preuve.mjs');
  const a = `${'x'.repeat(500)}A${'y'.repeat(20)}`, b = `${'x'.repeat(500)}B${'y'.repeat(20)}`;
  const [pa, pb] = capPaire(a, b, 300);
  assert.notEqual(pa, pb); assert.match(pa, /^\[…460\]x{40}A/); assert.equal(cap(a, 300), cap(b, 300), 'bornés séparément : identiques (le défaut)');
  assert.deepEqual(capPaire('abc', 'abd', 300), ['abc', 'abd'], 'écart dans la borne : extraits ordinaires');
  // famille item_stack, livre écrit au retour (Java) : 471 échecs Chunker J01/J04 montraient attendu = observé
  const page = (c) => `${'Il était une fois '.repeat(30)}${c}`;
  const jBook = (p) => T.c({ id: T.str('minecraft:written_book'), count: T.i(1), Slot: T.b(0), components: T.c({ 'minecraft:written_book_content': T.c({ title: T.c({ raw: T.str('Titre') }), author: T.str('MCCB'), pages: T.lc([T.c({ raw: T.str(p) })]) }) }) });
  const monde = (p) => javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc([jBook(p)]) })], blocks: { '0,64,0': { name: 'minecraft:barrel', props: {} } } });
  const rows = await run('item_stack', { source: monde(page('fin.')), sourceEdition: 'java', roundtrip: view('java', monde(page('FIN!'))) });
  const x = rows[0].res['component:minecraft:written_book_content'].roundtrip;
  assert.equal(x.status, 'FAIL'); assert.notEqual(x.evidence.observed, x.evidence.expected, 'avant : mêmes 300 premiers caractères');
  assert.match(x.evidence.observed, /FIN!/); assert.match(x.evidence.expected, /fin\./);
  const ok = await run('item_stack', { source: monde(page('fin.')), sourceEdition: 'java', roundtrip: view('java', monde(page('fin.'))) });
  assert.equal(ok[0].res['component:minecraft:written_book_content'].roundtrip.status, 'PASS', 'témoin');
});

test('R120-A1 : référence Bedrock = dernière version (vanilla-data 1.26.70) ; bétons en escalier et en dalle jugés (identité et état)', { skip: RAPPORTS }, async () => {
  const { bedrockRegistry, BEDROCK_REFERENCE_VERSION } = await imp('lib/registry.mjs');
  const { equivalents } = await imp('lib/identity.mjs');
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const fs = await import('node:fs');
  // cohérence : constante, paquet installé et table d'identité générée sur le même registre
  assert.equal(bedrockRegistry().version, BEDROCK_REFERENCE_VERSION); assert.equal(BEDROCK_REFERENCE_VERSION, '1.26.70');
  const ref = JSON.parse(fs.readFileSync(new URL('../../../docs/reference/identity-equivalence.v1.json', import.meta.url), 'utf8'));
  assert.equal(ref.bedrock_registry.source, `@minecraft/vanilla-data ${BEDROCK_REFERENCE_VERSION} (Mojang, MIT)`);
  // identité (sonde de l'audit A1) : plus « Java seul »
  for (const [k, id] of [['block', 'minecraft:black_concrete_stairs'], ['block', 'minecraft:black_concrete_slab'], ['item', 'minecraft:red_concrete_slab']]) {
    const e = equivalents(k, 'java', id); assert.equal(e.status, 'equivalent', `${k} ${id}`); assert.ok(e.targets.includes(id));
  }
  assert.ok(equivalents('block', 'java', 'minecraft:black_concrete_slab').targets.includes('minecraft:black_concrete_double_slab'));
  assert.equal(equivalents('block', 'bedrock', 'minecraft:black_concrete_double_slab').status, 'equivalent');
  assert.equal(equivalents('block', 'java', 'minecraft:test_block').status, 'edition_only', 'témoin : toujours Java seul');
  // état : exactement une orientation Bedrock juste pour un escalier Java donné (témoins positif et négatifs)
  const src = { name: 'minecraft:black_concrete_stairs', props: { facing: 'east', half: 'top', shape: 'straight', waterlogged: 'false' } };
  const ok = [];
  for (const u of [0, 1]) for (const w of [0, 1, 2, 3]) { const r = etatDirect('java', src, { name: 'minecraft:black_concrete_stairs', states: { upside_down_bit: u, weirdo_direction: w } }); assert.ok(r, 'jugé'); if (r.ok) ok.push(`${u}/${w}`); }
  assert.equal(ok.length, 1, `une seule orientation juste : ${ok}`);
  // dalle de béton : simple → double FAIL, clé omise = défaut (bas)
  const dalle = { name: 'minecraft:black_concrete_slab', props: { type: 'bottom', waterlogged: 'false' } };
  assert.equal(v(etatDirect('java', dalle, { name: 'minecraft:black_concrete_slab', states: {} })), 'ok', 'clé omise = défaut « bottom »');
  assert.equal(v(etatDirect('java', dalle, { name: 'minecraft:black_concrete_slab', states: { 'minecraft:vertical_half': 'top' } })), 'FAIL');
  assert.equal(v(etatDirect('java', dalle, { name: 'minecraft:black_concrete_double_slab', states: { 'minecraft:vertical_half': 'bottom' } })), 'FAIL');
});

test('R120-A1 : clés Bedrock recalculées des voisins (coin d’escalier, connexions) jamais jugées — comme leurs propriétés Java', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const src = { name: 'minecraft:oak_stairs', props: { facing: 'east', half: 'bottom', shape: 'inner_left', waterlogged: 'false' } };
  const juste = [];
  for (const w of [0, 1, 2, 3]) { const r = etatDirect('java', src, { name: 'minecraft:oak_stairs', states: { upside_down_bit: 0, weirdo_direction: w } }); if (r?.ok) juste.push(w); }
  assert.equal(juste.length, 1, 'orientation jugée');
  const w = juste[0];
  for (const c of ['none', 'inner_left', 'outer_right']) assert.equal(v(etatDirect('java', src, { name: 'minecraft:oak_stairs', states: { upside_down_bit: 0, weirdo_direction: w, 'minecraft:corner': c } })), 'ok', `coin ${c} non jugé`);
  assert.equal(v(etatDirect('java', src, { name: 'minecraft:oak_stairs', states: { upside_down_bit: 1, weirdo_direction: w } })), 'FAIL', 'témoin : le haut/bas reste jugé');
  const vitre = { name: 'minecraft:glass_pane', props: { east: 'true', north: 'false', south: 'false', west: 'true', waterlogged: 'false' } };
  for (const c of [{}, { 'minecraft:connection_east': true, 'minecraft:connection_west': true }, { 'minecraft:connection_north': true }]) assert.equal(v(etatDirect('java', vitre, { name: 'minecraft:glass_pane', states: c })), 'ok', `connexions ${JSON.stringify(c)} non jugées`);
});

test('R120-P0-1 : structure perdue — UN verdict par structure (toutes ses pièces cumulées), classé CRITIQUE ; plus jamais secondaire', async () => {
  const m = await imp('families/structure.mjs');
  const fs = await import('node:fs');
  const p = (st, covered, of, extra = {}) => ({ evaluated: true, status: st, rule: 'structure.spawn_zone.roundtrip.java-rule', evidence: { covered, of, judged: of, unite: 'blocs', ...extra } });
  const ne = { evaluated: false, status: null, reason: 'target-chunk-unreadable', evidence: { covered: 0, of: 7, not_judged: 7 } };
  const info = { structure: 'minecraft:mineshaft', start_chunk: [1, 2] };
  const tout = m.verdictStructure([p('FAIL', 0, 10), p('FAIL', 0, 20)], info);
  assert.equal(tout.status, 'FAIL'); assert.equal(tout.evidence.of, 30); assert.equal(tout.evidence.perdus, 30); assert.equal(tout.evidence.pieces, 2); assert.equal(tout.evidence.unite_de_compte, 'structure');
  assert.equal(m.verdictStructure([p('PASS', 10, 10), p('FAIL', 0, 20)], info).status, 'PARTIAL', 'structure amputée');
  assert.equal(m.verdictStructure([p('PASS', 10, 10), p('PASS', 20, 20)], info).status, 'PASS');
  const mixte = m.verdictStructure([p('PASS', 10, 10), ne], info);
  assert.equal(mixte.status, 'PASS'); assert.equal(mixte.evidence.not_judged, 7); assert.equal(mixte.evidence.pieces_non_jugees, 1);
  assert.equal(m.verdictStructure([ne, ne], info).evaluated, false, 'aucune pièce jugée : non évalué');
  assert.equal(m.secondaire, undefined, 'N3 retirée : aucune structure secondaire');
  for (const id of ['minecraft:trail_ruins', 'minecraft:igloo']) assert.equal(m.verdictStructure([p('FAIL', 0, 5)], { ...info, structure: id }).evidence.minor_only, undefined);
  // classe de gravité : première règle de la table qui s'applique
  const t = JSON.parse(fs.readFileSync(new URL('../../../docs/reference/impact-classes.v1.json', import.meta.url), 'utf8'));
  const classe = (k) => t.aspects.find((a) => new RegExp(a.match).test(k))?.class;
  assert.equal(classe('structure.spawn_zone'), 'CRITICAL'); assert.equal(classe('structure.generation_frontier'), 'MAJOR', 'témoin');
});

test('R120-P1-1 : J04 — une traduction qui perd une partie de l’effet n’est plus réussie (PARTIAL, ou FAIL si l’effet n’est pas atteint)', async () => {
  const { evaluate } = await imp('families/block_entity.mjs');
  const sujet = (cas) => ({ id: 's', family: 'block_entity', declared: { case: cas }, locator: { dim: 'minecraft:overworld', pos: [0, 64, 0] },
    expected: { id: 'minecraft:command_block', command: { text: 'x', auto: false, track_output: false } }, aspects: { command: { direct: 'CMD_ADAPTABLE', roundtrip: 'EQUAL' } } });
  const ctx = (texte) => ({ direct: { edition: 'bedrock', world: {}, blockEntityAt: async () => ({ facts: { id: 'CommandBlock', command: { text: texte }, command_version: 38 } }) }, roundtrip: null });
  const st = async (cas, texte) => { const x = (await evaluate(sujet(cas), ctx(texte))).command.direct; return x.evaluated === false ? x.reason : x.status; };
  assert.equal(await st('CMD-J-173', 'give @p minecraft:diamond_sword 1'), 'FAIL', 'épée sans enchantement (avant : PASS)');
  assert.equal(await st('CMD-J-348', 'execute positioned 664 65 774 if block ~ ~-1 ~ minecraft:gold_block unless entity @e[tag=mccb_j04_348_target_spawned,r=4] run summon minecraft:pig ~ ~ ~'), 'FAIL', 'garde par tag jamais satisfaite (avant : PASS)');
  assert.equal(await st('CMD-J-143', 'summon minecraft:pig "CMD-J-143" 23 65 394'), 'PARTIAL', 'nom gardé, tag perdu (avant : PASS)');
  assert.equal(await st('CMD-J-070', 'execute if entity @e[type=minecraft:armor_stand,tag=mccb_j04_070_target,scores={j04070=5..9},r=12,c=1] run setblock 520 64 54 minecraft:lime_wool'), 'PASS', 'témoin : équivalent exact (c=1, r) reste réussi');
});

test('R120-P1-2/P1-3/P1-4 : approximations de la table GeyserMC (panneau suspendu de biais, champignon sans motif exact, clés constantes) — jamais une référence', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const pan = (rotation, fd) => [{ name: 'minecraft:oak_hanging_sign', props: { attached: 'false', rotation: String(rotation), waterlogged: 'false' } }, { name: 'minecraft:oak_hanging_sign', states: { attached_bit: 0, hanging: 1, facing_direction: fd } }];
  for (const fd of [2, 3, 4, 5]) assert.equal(v(etatDirect('java', ...pan(1, fd))), 'sans-reference', `rotation 1 (de biais), fd ${fd} : non jugé (avant : fd 2 seul juste)`);
  assert.equal([2, 3, 4, 5].filter((fd) => v(etatDirect('java', ...pan(8, fd))) === 'ok').length, 1, 'témoin : rotation cardinale jugée');
  // B→J : un panneau Bedrock non attaché n'accepte plus que la rotation cardinale
  const bsrc = { name: 'minecraft:oak_hanging_sign', states: { attached_bit: 0, hanging: 1, facing_direction: 2 } };
  const okRot = [...Array(16).keys()].filter((r) => v(etatDirect('bedrock', bsrc, { name: 'minecraft:oak_hanging_sign', props: { attached: 'false', rotation: String(r), waterlogged: 'false' } })) === 'ok');
  assert.equal(okRot.length, 1, `une seule rotation Java acceptée : ${okRot}`);
  // champignon : combinaison sans motif Bedrock → sans référence ; motif exact → jugé
  const ch = (faces) => ({ name: 'minecraft:red_mushroom_block', props: Object.fromEntries(['down', 'east', 'north', 'south', 'up', 'west'].map((k) => [k, String(faces.includes(k))])) });
  for (const b of [0, 1, 5, 14]) assert.equal(v(etatDirect('java', ch(['up', 'down']), { name: 'minecraft:red_mushroom_block', states: { huge_mushroom_bits: b } })), 'sans-reference', 'haut + bas : aucun motif exact');
  assert.equal([0, 1, 5, 14].filter((b) => v(etatDirect('java', ch(['up']), { name: 'minecraft:red_mushroom_block', states: { huge_mushroom_bits: b } })) === 'ok').length, 1, 'témoin : dessus seul = motif exact, jugé');
  // clés constantes de la table (défaut Bedrock 0) : non jugées
  const fil = { name: 'minecraft:tripwire', props: { attached: 'false', disarmed: 'false', east: 'false', north: 'false', powered: 'false', south: 'false', west: 'false' } };
  assert.equal(v(etatDirect('java', fil, { name: 'minecraft:trip_wire', states: { suspended_bit: 0, attached_bit: 0, disarmed_bit: 0, powered_bit: 0 } })), 'ok', 'suspended_bit non jugé (avant : FAIL pour 0)');
  assert.equal(v(etatDirect('java', fil, { name: 'minecraft:trip_wire', states: { suspended_bit: 0, attached_bit: 1, disarmed_bit: 0, powered_bit: 0 } })), 'FAIL', 'témoin : attached_bit reste jugé');
});

test('R120-P2-1 : enregistrement du monde au retour — extraits appariés', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../../families/donnees.mjs', import.meta.url), 'utf8');
  assert.match(src, /capPaire\(JSON\.stringify\(a2\), JSON\.stringify\(b2\), 300\)/, 'site apparié');
  assert.doesNotMatch(src, /attendu: cap\(JSON\.stringify\(a2\), 300\)/, 'plus de coupe séparée');
});

test('R121-A3 : structure — pièces NON APPLICABLES jamais comptées en échec ; pièces de volume inconnu : perte totale non prouvée', async () => {
  const m = await imp('families/structure.mjs');
  const na = { evaluated: true, status: 'NOT_APPLICABLE', rule: 'structure.spawn_zone.bedrock-stores-no-data-for-this-structure-bds-1.26.66.1' };
  const p = (st, covered, of) => ({ evaluated: true, status: st, rule: 'structure.spawn_zone.roundtrip.java-rule', evidence: { covered, of, judged: of, unite: 'blocs' } });
  const ne = { evaluated: false, status: null, reason: 'target-chunk-unreadable' };
  const info = { structure: 'minecraft:bastion_remnant', start_chunk: [0, 0] };
  assert.equal(m.verdictStructure([na, na, na], info).status, 'NOT_APPLICABLE', 'toutes NA : NA (avant : FAIL CRITIQUE)');
  assert.equal(m.verdictStructure([na, p('PASS', 5, 5)], info).status, 'PASS', 'NA écartée');
  assert.equal(m.verdictStructure([na, p('FAIL', 0, 5)], info).status, 'FAIL', 'témoin : la perte reste comptée');
  assert.equal(m.verdictStructure([p('FAIL', 0, 5), ne], info).status, 'PARTIAL', 'une pièce inconnue : perte totale non prouvée');
});

test('R121-A2 : connexions recalculées des voisins — murs comme barrières, à l’aller et au retour', { skip: RAPPORTS }, async () => {
  const { etatDirect, CLE_B_DERIVEE } = await imp('lib/etats-geyser.mjs');
  const mur = { name: 'minecraft:cobblestone_wall', props: { east: 'none', north: 'low', south: 'none', up: 'true', waterlogged: 'false', west: 'none' } };
  // R122c-A1 (preuve BDS : le jeu Bedrock GARDE les connexions des murs au chargement ; décision de l'utilisateur) : jugées à l'aller — valeur de la table
  assert.equal(v(etatDirect('java', mur, { name: 'minecraft:cobblestone_wall', states: { wall_connection_type_north: 'short', wall_post_bit: 1 } })), 'ok', 'mur : connexions de la table');
  for (const st of [{}, { wall_connection_type_north: 'none', wall_connection_type_east: 'tall', wall_post_bit: 1 }])
    assert.notEqual(v(etatDirect('java', mur, { name: 'minecraft:cobblestone_wall', states: st })), 'ok', `mur ${JSON.stringify(st)} : connexions jugées (R122c-A1 ; R121-A2 : non jugées)`);
  for (const k of ['wall_connection_type_north', 'wall_post_bit', 'minecraft:corner', 'minecraft:connection_east', 'redstone_west']) assert.ok(CLE_B_DERIVEE.test(k), k);
  assert.ok(!CLE_B_DERIVEE.test('facing_direction') && !CLE_B_DERIVEE.test('upside_down_bit'), 'témoin : orientation jugée');
  const fs = await import('node:fs');
  assert.match(fs.readFileSync(new URL('../../families/block.mjs', import.meta.url), 'utf8'), /src !== 'java' && cleBDeriveeAuRetour\(exp\.name, k\)/, 'retour Bedrock : clé recalculée = dérivée (P1-C ; R122-C4 : liste élargie aux clés non jugées à l’aller ; R122c-B10 : sauf les clés que le serveur Bedrock garde au chargement)');
});

test('R121-A1 : J04 — même critère pour toutes les pertes partielles de WorldSwitch (tags d’invocation, particules, style)', async () => {
  const { evaluate } = await imp('families/block_entity.mjs');
  const sujet = (cas) => ({ id: 's', family: 'block_entity', declared: { case: cas }, locator: { dim: 'minecraft:overworld', pos: [0, 64, 0] },
    expected: { id: 'minecraft:command_block', command: { text: 'x', auto: false, track_output: false } }, aspects: { command: { direct: 'CMD_ADAPTABLE', roundtrip: 'EQUAL' } } });
  const ctx = (texte) => ({ direct: { edition: 'bedrock', world: {}, blockEntityAt: async () => ({ facts: { id: 'CommandBlock', command: { text: texte }, command_version: 38 } }) }, roundtrip: null });
  const st = async (cas, texte) => { const x = (await evaluate(sujet(cas), ctx(texte))).command.direct; return x.evaluated === false ? x.reason : x.status; };
  assert.equal(await st('CMD-J-149', 'summon minecraft:minecart 155 65 394'), 'PARTIAL', 'minecart sans tag (avant : PASS)');
  const j = JSON.parse((await import('node:fs')).readFileSync(new URL('../../reference/j04-commandes-decisions.v1.json', import.meta.url), 'utf8'));
  const ok = []; for (const n of [148, 149, 154, 155, 156, 162, 163, 168, 169, 170, 196, 238, 243, 249, 302, 338, 354, 363, 368, 375, 390, 397, 398]) for (const d of Object.values(j.cas[`CMD-J-${String(n).padStart(3, '0')}`].sorties)) if (d.verdict === 'OK' && d.convertisseurs.some((c) => /^WS/.test(c)) && !/aucune adaptation possible/.test(d.motif)) ok.push(n);
  assert.deepEqual(ok, [], 'plus aucune sortie WorldSwitch à perte partielle laissée OK');
});
