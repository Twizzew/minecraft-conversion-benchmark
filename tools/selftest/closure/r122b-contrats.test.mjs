// Mission R122b — contre-audit n° 5 de la notation (18/12/2026), corrections appliquées avec les décisions de l'utilisateur. Chaque test commence par
// la cause qu'il ferme (tools/selftest/fautes-r122b.mjs y réintroduit une faute par invariant) ; chaque test a un témoin. Sondes d'origine :
// _work-banc-mutations/audit-agent-5/ (sonde-etat.mjs, sonde-pendu.mjs, collisions.mjs, constantes.mjs) ; preuves du serveur officiel :
// _work-banc-mutations/audit-agent-5/preuves-bds-r122b.txt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T, jItem, javaWorld, bedrockWorld, view, run, ARBRE_COMMANDES } from './helpers.mjs';
import { OW, sectionJ, chunkJ, mondeJava, sujetsDe, vue, noter, court } from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const ne = (x) => (x?.evaluated ? x.status : `NE:${x?.reason}`);
const ok = (v) => (v === null ? 'NE' : v.ok ? 'PASS' : 'FAIL');

const sujetBloc = (attendu, aspects) => ({ id: 'b', family: 'block', locator: { dim: OW, pos: [0, 64, 0] },
  expected: { ...attendu, targets: attendu.targets || [attendu.name] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, ...(aspects || { state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' } }) } });
async function bloc(src, attendu, direct, retour, aspects) {
  const { evaluate } = await imp('families/block.mjs');
  const autre = src === 'java' ? 'bedrock' : 'java';
  const lire = (ed, b) => (ed === 'java' ? { blockAt: async () => b } : { blockAt: () => b });
  const ctx = { sourceEdition: src, direct: direct === undefined ? { edition: autre, world: null } : { edition: autre, world: lire(autre, direct) },
    roundtrip: retour === undefined ? null : { edition: src, world: lire(src, retour) } };
  return evaluate(sujetBloc(attendu, aspects), ctx);
}

test('R122b-P1A : panneau suspendu MURAL — seul `facing_direction` est jugé (le jeu natif écrit attached_bit 0, la table 1)', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const j = { name: 'minecraft:oak_wall_hanging_sign', props: { facing: 'north', waterlogged: 'false' } };
  const b = (fd, att = 0) => ({ name: 'minecraft:oak_hanging_sign', states: { attached_bit: att, facing_direction: fd, ground_sign_direction: 0, hanging: 0 } });
  assert.equal(ok(etatDirect('java', j, b(2))), 'PASS', 'J→B : attached_bit 0 (natif, 3 convertisseurs ; avant : FAIL, 94 par convertisseur en J01)');
  assert.equal(ok(etatDirect('java', j, b(2, 1))), 'PASS', 'J→B : valeur de la table');
  assert.equal(ok(etatDirect('java', j, b(3))), 'FAIL', 'témoin faute : mauvaise face');
  assert.equal(ok(etatDirect('bedrock', { name: 'minecraft:cherry_hanging_sign', states: b(2).states }, { name: 'minecraft:cherry_wall_hanging_sign', props: { facing: 'north', waterlogged: 'false' } })), 'PASS', 'B→J : panneau natif B01 (avant : sans référence)');
  assert.equal(ok(etatDirect('bedrock', { name: 'minecraft:cherry_hanging_sign', states: b(2).states }, { name: 'minecraft:cherry_wall_hanging_sign', props: { facing: 'south', waterlogged: 'false' } })), 'FAIL', 'témoin faute B→J');
  const plafond = { name: 'minecraft:oak_hanging_sign', props: { attached: 'true', rotation: '5', waterlogged: 'false' } };
  assert.equal(ok(etatDirect('java', plafond, { name: 'minecraft:oak_hanging_sign', states: { attached_bit: 1, facing_direction: 2, ground_sign_direction: 6, hanging: 1 } })), 'FAIL', 'témoin : plafond, rotation toujours jugée');
});

test('R122b-P1B : levier au sol ou au plafond — `open_bit` = alimenté (serveur officiel), axe de la table ; la table d’affichage inversait la puissance', { skip: RAPPORTS }, async () => {
  const { etatDirect, corrigerTable } = await imp('lib/etats-geyser.mjs');
  const L = (face, facing, powered) => ({ name: 'minecraft:lever', props: { face, facing, powered } });
  const B = (dir, o) => ({ name: 'minecraft:lever', states: { lever_direction: dir, open_bit: o } });
  assert.deepEqual(corrigerTable('minecraft:lever', { face: 'floor', facing: 'south', powered: 'true' }, { lever_direction: 'up_north_south', open_bit: 0 }), { lever_direction: 'up_north_south', open_bit: 1 });
  assert.equal(ok(etatDirect('java', L('floor', 'south', 'true'), B('up_north_south', 1))), 'PASS', 'J→B : levier allumé reste allumé (avant : FAIL, WorldSwitch 8 et UMT 8 en J01)');
  assert.equal(ok(etatDirect('java', L('floor', 'south', 'true'), B('up_north_south', 0))), 'FAIL', 'J→B : levier éteint par la conversion (avant : PASS)');
  assert.equal(ok(etatDirect('java', L('ceiling', 'east', 'false'), B('down_east_west', 0))), 'PASS', 'plafond, est, éteint');
  assert.equal(ok(etatDirect('java', L('floor', 'south', 'true'), B('up_east_west', 1))), 'FAIL', 'témoin faute : axe');
  assert.equal(ok(etatDirect('bedrock', B('up_north_south', 1), L('floor', 'south', 'true'))), 'PASS', 'B→J : sortie qui garde la puissance');
  assert.equal(ok(etatDirect('bedrock', B('up_north_south', 1), L('floor', 'south', 'false'))), 'FAIL', 'B→J : sortie qui éteint le levier (avant : PASS)');
  assert.equal(ok(etatDirect('java', L('wall', 'north', 'true'), B('north', 1))), 'PASS', 'témoin : levier mural inchangé');
});

test('R122b-P2A : bambou — `age_bit` porte `stage` (ne pousse plus), l’épaisseur reste `age`', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const J = (age, stage) => ({ name: 'minecraft:bamboo', props: { age, leaves: 'none', stage } });
  const B = (bit, ep) => ({ name: 'minecraft:bamboo', states: { age_bit: bit, bamboo_leaf_size: 'no_leaves', bamboo_stalk_thickness: ep } });
  assert.equal(ok(etatDirect('java', J('0', '1'), B(1, 'thin'))), 'PASS', 'stage 1 → age_bit 1 (avant : FAIL, UMT 6 en J01)');
  assert.equal(ok(etatDirect('java', J('0', '1'), B(0, 'thin'))), 'FAIL', 'stade perdu');
  assert.equal(ok(etatDirect('java', J('1', '0'), B(1, 'thin'))), 'FAIL', 'témoin faute : âge et stade inversés (épaisseur perdue)');
  assert.equal(ok(etatDirect('bedrock', B(1, 'thick'), J('1', '1'))), 'PASS', 'B→J : age_bit 1 a une image (avant : sans référence)');
});

test('R122b-P2C : états transitoires (phase du capteur sculk, inclinaison de la grande feuille, tête de piston courte) non jugés, comme le bouton enfoncé', { skip: RAPPORTS }, async () => {
  const G = await imp('lib/etats-geyser.mjs');
  for (const [n, p] of [['minecraft:sculk_sensor', 'sculk_sensor_phase'], ['minecraft:calibrated_sculk_sensor', 'sculk_sensor_phase'], ['minecraft:big_dripleaf', 'tilt'], ['minecraft:piston_head', 'short']]) assert.ok(G.clesRecalculeesJava(n).includes(p), `${n} ${p}`);
  assert.ok(G.CLE_B_NON_JUGEE.test('sculk_sensor_phase') && G.CLE_B_NON_JUGEE.test('big_dripleaf_tilt'), 'clés Bedrock');
  const s = (ph) => ({ name: 'minecraft:sculk_sensor', props: { power: '5', sculk_sensor_phase: ph, waterlogged: 'false' } });
  assert.equal(ok(G.etatDirect('java', s('active'), { name: 'minecraft:sculk_sensor', states: { sculk_sensor_phase: 0 } })), 'PASS', 'J→B (avant : FAIL, UMT 300 en J01)');
  assert.equal(ok(G.etatDirect('bedrock', { name: 'minecraft:sculk_sensor', states: { sculk_sensor_phase: 1 } }, s('inactive'))), 'PASS', 'B→J');
  assert.equal(ne((await bloc('java', s('active'), undefined, s('inactive'))).state.roundtrip), 'ADAPTED', 'retour Java (avant : FAIL, UMT ≈ 140)');
  const f = (tilt, facing = 'north') => ({ name: 'minecraft:big_dripleaf', props: { facing, tilt, waterlogged: 'false' } });
  assert.equal(ok(G.etatDirect('java', f('unstable'), { name: 'minecraft:big_dripleaf', states: { 'minecraft:cardinal_direction': 'north', big_dripleaf_head: 1, big_dripleaf_tilt: 'none' } })), 'PASS', 'inclinaison (avant : FAIL, WS 24, UMT 8)');
  assert.equal(ne((await bloc('bedrock', { name: 'minecraft:big_dripleaf', states: { 'minecraft:cardinal_direction': 'north', big_dripleaf_head: 1, big_dripleaf_tilt: 'full_tilt' } }, undefined, { name: 'minecraft:big_dripleaf', states: { 'minecraft:cardinal_direction': 'north', big_dripleaf_head: 1, big_dripleaf_tilt: 'none' } })).state.roundtrip), 'ADAPTED', 'retour Bedrock');
  assert.equal(ne((await bloc('java', f('unstable'), undefined, f('none', 'south'))).state.roundtrip), 'FAIL', 'témoin faute : orientation');
  const t = (sh) => ({ name: 'minecraft:piston_head', props: { facing: 'up', short: sh, type: 'normal' } });
  assert.equal(ne((await bloc('java', t('true'), undefined, t('false'))).state.roundtrip), 'ADAPTED', 'tête de piston (avant : FAIL, UMT 12)');
});

test('R122b-P2D : signal de redstone porté par le NOM Bedrock (répéteur, comparateur, lampe, torche) — non jugé dans les deux sens, comme `powered`', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const rep = (p) => ({ name: 'minecraft:repeater', props: { delay: '1', facing: 'north', locked: 'false', powered: p } });
  const bRep = (n) => ({ name: `minecraft:${n}_repeater`, states: { 'minecraft:cardinal_direction': 'north', repeater_delay: 0 } });
  assert.equal(ok(etatDirect('java', rep('true'), bRep('unpowered'))), 'PASS', 'J→B (avant : FAIL, B→J : PASS)');
  assert.equal(ok(etatDirect('bedrock', bRep('powered'), rep('false'))), 'PASS', 'B→J (inchangé)');
  assert.equal(ok(etatDirect('java', { name: 'minecraft:redstone_lamp', props: { lit: 'true' } }, { name: 'minecraft:redstone_lamp', states: {} })), 'PASS', 'lampe J→B');
  assert.equal(ok(etatDirect('bedrock', { name: 'minecraft:lit_redstone_lamp', states: {} }, { name: 'minecraft:redstone_lamp', props: { lit: 'false' } })), 'PASS', 'lampe B→J (avant : FAIL)');
  assert.equal(ok(etatDirect('java', { name: 'minecraft:redstone_torch', props: { lit: 'true' } }, { name: 'minecraft:unlit_redstone_torch', states: { torch_facing_direction: 'top' } })), 'PASS', 'torche J→B');
  assert.equal(ok(etatDirect('java', rep('true'), { name: 'minecraft:unpowered_repeater', states: { 'minecraft:cardinal_direction': 'south', repeater_delay: 0 } })), 'FAIL', 'témoin faute : orientation');
  assert.equal(ok(etatDirect('java', rep('true'), { name: 'minecraft:unpowered_repeater', states: { 'minecraft:cardinal_direction': 'north', repeater_delay: 2 } })), 'FAIL', 'témoin faute : délai');
});

test('R122b-P2E : clés du registre 1.26.70 absentes de la table 1.26.60 et des défauts (`locked`, `bottom`) — non jugées', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const rep = { name: 'minecraft:repeater', props: { delay: '1', facing: 'north', locked: 'true', powered: 'false' } };
  assert.equal(ok(etatDirect('java', rep, { name: 'minecraft:unpowered_repeater', states: { 'minecraft:cardinal_direction': 'north', repeater_delay: 0, locked: 1 } })), 'PASS', 'locked écrit (avant : FAIL)');
  assert.equal(ok(etatDirect('java', { name: 'minecraft:scaffolding', props: { bottom: 'true', distance: '0', waterlogged: 'false' } }, { name: 'minecraft:scaffolding', states: { stability: 0, bottom: 1 } })), 'PASS', 'bottom écrit (avant : FAIL)');
  assert.equal(ok(etatDirect('java', { name: 'minecraft:scaffolding', props: { bottom: 'true', distance: '0', waterlogged: 'false' } }, { name: 'minecraft:scaffolding', states: { stability: 3 } })), 'FAIL', 'témoin faute : distance');
});

test('R122b-P2F : liquide Bedrock immobile à profondeur non nulle — même fluide que `flowing_*` (Table 1.6) dans le sens B → J', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  assert.equal(ok(etatDirect('bedrock', { name: 'minecraft:lava', states: { liquid_depth: 3 } }, { name: 'minecraft:lava', props: { level: '3' } })), 'PASS', 'avant : sans référence (B03 : 13 × 4)');
  assert.equal(ok(etatDirect('bedrock', { name: 'minecraft:lava', states: { liquid_depth: 3 } }, { name: 'minecraft:lava', props: { level: '5' } })), 'FAIL', 'témoin faute : profondeur');
});

test('R122b-P2G : eau perdue au retour Java — comptée par `waterlog`, pas une seconde fois par l’état ; eau ajoutée : écart d’état', { skip: RAPPORTS }, async () => {
  const esc = (w, f = 'east') => ({ name: 'minecraft:stone_stairs', props: { facing: f, half: 'bottom', shape: 'straight', waterlogged: w } });
  const asp = { state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' }, waterlog: { direct: 'WATERLOGGED', roundtrip: 'EQUAL' } };
  const r = await bloc('java', esc('true'), undefined, esc('false'), asp);
  assert.deepEqual([ne(r.state.roundtrip), ne(r.waterlog.roundtrip)], ['PASS', 'FAIL'], 'une perte, un verdict (avant : FAIL + FAIL)');
  assert.equal(ne((await bloc('java', esc('false'), undefined, esc('true'))).state.roundtrip), 'FAIL', 'témoin : eau ajoutée');
  assert.equal(ne((await bloc('java', esc('true'), undefined, esc('false', 'west'), asp)).state.roundtrip), 'FAIL', 'témoin faute : orientation');
});

test('R122b-P2H : états Bedrock sans porteur Java (citrouille, éventail de corail, neige, feu des âmes, pousse de bambou) — aller non comparé, retour nommé', { skip: RAPPORTS }, async () => {
  const G = await imp('lib/etats-geyser.mjs');
  for (const [n, k] of [['minecraft:pumpkin', 'minecraft:cardinal_direction'], ['minecraft:brain_coral_fan', 'coral_fan_direction'], ['minecraft:dead_tube_coral_fan', 'coral_fan_direction'], ['minecraft:snow_layer', 'covered_bit'], ['minecraft:soul_fire', 'age'], ['minecraft:bamboo_sapling', 'age_bit']]) assert.ok((G.ETATS_B_SANS_PORTEUR_JAVA[n] || []).includes(k), `${n} ${k}`);
  const corail = { name: 'minecraft:brain_coral_fan', props: { waterlogged: 'true' } };
  assert.equal(ok(G.etatDirect('java', corail, { name: 'minecraft:brain_coral_fan', states: { coral_fan_direction: 1 } })), 'PASS', 'J→B : sens Bedrock non déterminé par Java (avant : FAIL)');
  const r = await bloc('bedrock', { name: 'minecraft:pumpkin', states: { 'minecraft:cardinal_direction': 'west' } }, undefined, { name: 'minecraft:pumpkin', states: { 'minecraft:cardinal_direction': 'south' } });
  assert.deepEqual(r.state.roundtrip.evidence?.sans_porteur_java, ['minecraft:cardinal_direction'], 'retour : perte intrinsèque nommée');
  assert.equal(ok(G.etatDirect('java', { name: 'minecraft:snow', props: { layers: '3' } }, { name: 'minecraft:snow_layer', states: { height: 0, covered_bit: 0 } })), 'FAIL', 'témoin faute : hauteur de neige');
});

test('R122b-P2I : vie maximale CONDITIONNELLE (chat sauvage 10 / apprivoisé 20 en Bedrock, 10 en Java) — proportion comparée', { skip: RAPPORTS }, async () => {
  const E = await imp('families/entity.mjs');
  assert.ok(E.VIE_MAX_PAR_EDITION.has('minecraft:cat'), 'chat inclus (groupes du serveur officiel)');
  const jEnt = (id, extra) => T.c({ id: T.str(id), Pos: T.ld([5.5, 64, 5.5]), UUID: T.ia([1, 2, 3, 4]), ...extra });
  const bEnt = (id, extra) => T.c({ identifier: T.str(id), Pos: T.lf([5.5, 64, 5.5]), UniqueID: { type: 'long', value: [0, 7] }, ...extra });
  const vie = (cur, max) => ({ Attributes: T.lc([T.c({ Name: T.str('minecraft:health'), Current: T.f(cur), Max: T.f(max), Base: T.f(max) })]) });
  const src = javaWorld({ entities: [jEnt('minecraft:cat', { Health: T.f(10), Owner: T.ia([9, 9, 9, 9]) })] });
  const h = async (extra) => (await run('entity', { source: src, sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ actors: [bEnt('minecraft:cat', { IsTamed: T.b(1), ...extra })] })) }))[0].res.health.direct;
  assert.equal(ne(await h(vie(20, 20))), 'PASS', 'chat apprivoisé à pleine vie des deux côtés (avant : FAIL, 20 ≠ 10)');
  assert.equal(ne(await h(vie(10, 20))), 'FAIL', 'témoin faute : demi-vie');
});

test('R122b-C3 : comptage MULTIPLE (décision de l’utilisateur) — bloc perdu : identité ET état ET eau en échec, aller et retour', { skip: RAPPORTS }, async () => {
  const esc = { name: 'minecraft:stone_stairs', props: { facing: 'east', half: 'bottom', shape: 'straight', waterlogged: 'true' } };
  const asp = { state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' }, waterlog: { direct: 'WATERLOGGED', roundtrip: 'EQUAL' } };
  const absent = await bloc('java', esc, null, null, asp);
  for (const lv of ['direct', 'roundtrip']) assert.deepEqual([ne(absent.identity[lv]), ne(absent.state[lv]), ne(absent.waterlog[lv])], ['FAIL', 'FAIL', 'FAIL'], `${lv}, chunk absent (R122 : état et eau NE)`);
  const air = await bloc('java', esc, { name: 'minecraft:air', states: {}, layer1: null }, { name: 'minecraft:air', props: {} }, asp);
  // remplacé par un autre bloc : R122d-ETAT (décision de l'utilisateur, 19/12) — l'état compte aussi à l'aller (avant : NE, exclusion déclarée)
  assert.deepEqual([ne(air.identity.direct), ne(air.state.direct), ne(air.waterlog.direct)], ['FAIL', 'FAIL', 'FAIL'], 'aller, remplacé par de l’air');
  assert.deepEqual([ne(air.identity.roundtrip), ne(air.state.roundtrip), ne(air.waterlog.roundtrip)], ['FAIL', 'FAIL', 'FAIL'], 'retour, remplacé par de l’air (R122 : état et eau NE)');
  const t = await bloc('java', { name: 'minecraft:cave_vines_plant', props: { berries: 'true' } }, undefined, { name: 'minecraft:cave_vines', props: { age: '3', berries: 'true' } });
  assert.deepEqual([ne(t.identity.roundtrip), ne(t.state.roundtrip)], ['ADAPTED', 'ADAPTED'], 'témoin : tête ↔ corps admis');
});

test('R122b-C3 : comptage MULTIPLE — chunk absent : blocs, états, biomes et génération en échec', async () => {
  const plein = () => chunkJ([sectionJ(0, () => 'minecraft:stone')]);
  const src = await mondeJava({ chunks: { [OW]: { '0,0': plein(), '1,0': plein() } } }); const sujets = await sujetsDe('terrain', 'java', src);
  const r = (await noter('terrain', sujets, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '1,0': plein() } } })) })).find(({ s }) => s.locator.chunk?.join() === '0,0').res;
  for (const a of ['blocks', 'states', 'biomes', 'generation']) assert.equal(court(r[a].roundtrip), 'FAIL', `${a} (R122 : NE sauf blocks)`);
});

test('R122b-C3 : comptage MULTIPLE — créature, pile et bloc-entité perdus : chaque aspect compte', { skip: RAPPORTS }, async () => {
  const jEnt = (id, extra) => T.c({ id: T.str(id), Pos: T.ld([5.5, 64, 5.5]), UUID: T.ia([1, 2, 3, 4]), ...extra });
  const loup = javaWorld({ entities: [jEnt('minecraft:wolf', { Health: T.f(20), Owner: T.ia([9, 9, 9, 9]), CustomName: T.str('Rex') })] });
  const [{ res }] = await run('entity', { source: loup, sourceEdition: 'java', roundtrip: view('java', javaWorld({ entities: [] })) });
  for (const a of ['identity', 'tamed', 'position', 'health', 'custom_name']) assert.equal(ne(res[a].roundtrip), 'FAIL', `créature absente : ${a}`);
  const POS = [10, 64, 10];
  const jBE = (items) => T.c({ id: T.str('minecraft:chest'), x: T.i(POS[0]), y: T.i(POS[1]), z: T.i(POS[2]), Items: T.lc(items) });
  const cw = (items) => javaWorld({ blockEntities: [jBE(items)], blocks: { [POS.join()]: { name: 'minecraft:chest', props: {} } } });
  const [{ res: p }] = await run('item_stack', { source: cw([jItem('minecraft:diamond', 5, 0)]), sourceEdition: 'java', roundtrip: view('java', cw([])) });
  assert.deepEqual([ne(p.identity.roundtrip), ne(p.count.roundtrip)], ['FAIL', 'FAIL'], 'pile perdue : identité ET quantité');
  const [{ res: q }] = await run('item_stack', { source: cw([jItem('minecraft:diamond', 5, 0)]), sourceEdition: 'java', roundtrip: view('java', cw([jItem('minecraft:diamond', 2, 0)])) });
  assert.deepEqual([ne(q.identity.roundtrip), ne(q.count.roundtrip)], ['PASS', 'FAIL'], 'témoin : même pile, quantité perdue');
  const SP = [1, 64, 1];
  const panneau = javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:sign'), x: T.i(1), y: T.i(64), z: T.i(1), front_text: T.c({ messages: { type: 'list', value: { type: 'compound', value: [{ text: T.str('bonjour') }] } } }) })], blocks: { [SP.join()]: { name: 'minecraft:oak_sign', props: {} } } });
  const rows = await run('block_entity', { source: panneau, sourceEdition: 'java', roundtrip: view('java', javaWorld({ blocks: { [SP.join()]: { name: 'minecraft:oak_sign', props: {} } } })) });
  const { res: be } = rows.find((x) => x.res.presence);
  for (const a of ['presence', 'sign_text', 'sign_color', 'sign_flags']) assert.equal(ne(be[a].roundtrip), 'FAIL', `bloc-entité absent : ${a}`);
});

test('R122b : documents (P1-E) — la limite du § 2 dit que le maximum de vie écrit par la sortie est cru (plus de « FAIL » du flétrisseur)', () => {
  const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const kl = path.join(racine, 'KNOWN_LIMITATIONS.md');
  if (!fs.existsSync(kl)) return; // copie jetable du banc de fautes : documents hors copie
  const t = fs.readFileSync(kl, 'utf8');
  assert.doesNotMatch(t, /MCCB does not let a converter's output set\s+its own reference/, 'phrase fausse retirée');
  assert.match(t, /### 1\.13 /, 'KNOWN_LIMITATIONS § 1.13 (R122b)');
});

test('R122b-NPC : format de la source non pris en charge (journal « 0 chunks converted », sortie vide, régions sous dimensions/) — cellule UNSUPPORTED, jamais un FAIL par sujet', async () => {
  const N = await imp('lib/non-pris-en-charge.mjs');
  const os = await import('node:os');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-npc-'));
  try {
    const run = (id, texte) => { fs.mkdirSync(path.join(base, 'runs', id), { recursive: true }); fs.writeFileSync(path.join(base, 'runs', id, 'stdout.log'), texte); };
    const racine = (dims, rac) => { const r = path.join(base, `src-${dims}-${rac}`); if (dims) { fs.mkdirSync(path.join(r, 'dimensions', 'minecraft', 'overworld', 'region'), { recursive: true }); fs.writeFileSync(path.join(r, 'dimensions', 'minecraft', 'overworld', 'region', 'r.0.0.mca'), ''); }
      if (rac) { fs.mkdirSync(path.join(r, 'region'), { recursive: true }); fs.writeFileSync(path.join(r, 'region', 'r.0.0.mca'), ''); } return r; };
    run('zero', '0 chunks converted\n0.081s\n'); run('douze', '12 chunks converted\n');
    const vide = { edition: 'bedrock', world: { chunkIds: () => [] } }, partielle = { edition: 'bedrock', world: { chunkIds: () => [{ dim: 0, cx: 0, cz: 0 }] } };
    const src = (r) => async () => ({ world: { root: r } });
    const j = (o) => N.formatNonPrisEnCharge({ editionSource: 'java', dir: path.join(base, 'runs'), ...o });
    const v = await j({ directId: 'zero', sortie: vide, ouvrirSource: src(racine(true, false)) });
    assert.equal(v?.motif, 'source-format-not-supported', 'je2be 8dfc4de sur J01–J05 : trois preuves réunies');
    assert.equal(await j({ directId: 'zero', sortie: partielle, ouvrirSource: src(racine(true, false)) }), null, 'témoin : conversion partielle, jugée sujet par sujet');
    assert.equal(await j({ directId: 'douze', sortie: vide, ouvrirSource: src(racine(true, false)) }), null, 'témoin : le journal ne dit pas 0 chunk');
    assert.equal(await j({ directId: 'zero', sortie: vide, ouvrirSource: src(racine(true, true)) }), null, 'témoin : source avec régions à la racine');
    assert.equal(await N.formatNonPrisEnCharge({ editionSource: 'bedrock', directId: 'zero', dir: path.join(base, 'runs'), sortie: vide, ouvrirSource: src(racine(true, false)) }), null, 'témoin : source Bedrock (B01–B03) notée normalement');
    const sujet = { aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, state: { direct: 'NE:legacy', roundtrip: 'NE:legacy' }, waterlog: { direct: 'NA:edition-only', roundtrip: 'EQUAL' } } };
    const res = N.verdictNonPrisEnCharge(sujet, v, true);
    assert.deepEqual([ne(res.identity.direct), ne(res.identity.roundtrip), ne(res.state.direct), ne(res.waterlog.direct)], ['UNSUPPORTED', 'UNSUPPORTED', 'NE:legacy', 'NOT_APPLICABLE'], 'aucun FAIL ; NE et NA du registre gardés');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('R122b-C1 : retour Java — le jeu ne recalcule RIEN au chargement (serveur 26.3) : murs, portillon, barrière, vitre, escalier, poudre, signaux de redstone, bloc musical jugés ; seuls les états transitoires restent dérivés', { skip: RAPPORTS }, async () => {
  const G = await imp('lib/etats-geyser.mjs'), B = await imp('families/block.mjs');
  assert.equal(B.DERIVED_JAVA_PROPERTIES, G.CLES_DERIVEES_RETOUR_JAVA, 'liste du retour Java = états transitoires seulement (block et terrain)');
  const preuve = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'docs', 'reference', 'java-recalcul-chargement-26.3-r122b.txt');
  assert.ok(fs.existsSync(preuve), 'preuve du serveur Java dans docs/reference');
  const rt = async (a, b) => ne((await bloc('java', a, undefined, b)).state.roundtrip);
  const mur = (o) => ({ name: 'minecraft:cobblestone_wall', props: { east: 'none', north: 'low', south: 'none', up: 'false', waterlogged: 'false', west: 'none', ...o } });
  assert.equal(await rt(mur(), mur({ north: 'none', up: 'true' })), 'FAIL', 'mur : connexions perdues (R122 : ADAPTED)');
  const gate = (w) => ({ name: 'minecraft:oak_fence_gate', props: { facing: 'north', in_wall: w, open: 'false', powered: 'false' } });
  assert.equal(await rt(gate('true'), gate('false')), 'FAIL', 'portillon in_wall');
  const fence = (n) => ({ name: 'minecraft:oak_fence', props: { east: 'false', north: n, south: 'false', waterlogged: 'false', west: 'false' } });
  assert.equal(await rt(fence('true'), fence('false')), 'FAIL', 'barrière (ADAPTED depuis la v1.1)');
  const esc = (s) => ({ name: 'minecraft:oak_stairs', props: { facing: 'north', half: 'bottom', shape: s, waterlogged: 'false' } });
  assert.equal(await rt(esc('outer_left'), esc('straight')), 'FAIL', 'escalier');
  // (R122c-P2T : la cible est un état transitoire, remis par TargetBlock.tick ; R122d-A3 : le capteur de lumière aussi — témoin pris sur la poudre)
  assert.equal(await rt({ name: 'minecraft:redstone_wire', props: { east: 'none', north: 'none', power: '7', south: 'none', west: 'none' } }, { name: 'minecraft:redstone_wire', props: { east: 'none', north: 'none', power: '0', south: 'none', west: 'none' } }), 'FAIL', 'puissance (R122-C4 : ADAPTED)');
  const rep = (p) => ({ name: 'minecraft:repeater', props: { delay: '1', facing: 'north', locked: 'false', powered: p } });
  assert.equal(await rt(rep('true'), rep('false')), 'FAIL', 'répéteur powered');
  assert.equal(await rt({ name: 'minecraft:note_block', props: { instrument: 'bell', note: '0', powered: 'false' } }, { name: 'minecraft:note_block', props: { instrument: 'harp', note: '0', powered: 'false' } }), 'FAIL', 'bloc musical');
  const s = (ph) => ({ name: 'minecraft:sculk_sensor', props: { power: '0', sculk_sensor_phase: ph, waterlogged: 'false' } });
  assert.equal(await rt(s('active'), s('inactive')), 'ADAPTED', 'témoin : état transitoire (P2-C) toujours dérivé');
  assert.equal(G.etatDirect('java', mur(), { name: 'minecraft:cobblestone_wall', states: { wall_connection_type_north: 'short' } })?.ok, true, 'témoin : aller, connexions de la table (R122c-A1 : jugées)');
});

test('R122b-C1 : terrain, retour Java — un chunk dont seuls les murs ont changé n’est plus conforme', async () => {
  const mur = (n) => `minecraft:cobblestone_wall[east=none,north=${n},south=none,up=true,waterlogged=false,west=none]`;
  const src = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, (i) => (i === 0 ? mur('low') : 'minecraft:stone'))]) } } });
  const sujets = await sujetsDe('terrain', 'java', src);
  const jug = async (n) => (await noter('terrain', sujets, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, (i) => (i === 0 ? n : 'minecraft:stone'))]) } } })) })).find(({ s }) => s.locator.chunk?.join() === '0,0').res.states.roundtrip;
  assert.equal(court(await jug(mur('tall'))), 'PARTIAL', 'connexion changée : perte (R122 : PASS)');
  assert.equal(court(await jug(mur('low'))), 'PASS', 'témoin : chunk identique');
});

test('R122b-P2C : retour Java — états remis par un tick programmé (bouton, plaques, fil et crochet, observateur, rail détecteur) non jugés ; porte et répéteur jugés', { skip: RAPPORTS }, async () => {
  const rt = async (a, b) => ne((await bloc('java', a, undefined, b)).state.roundtrip);
  const btn = (p) => ({ name: 'minecraft:stone_button', props: { face: 'wall', facing: 'north', powered: p } });
  assert.equal(await rt(btn('true'), btn('false')), 'ADAPTED', 'bouton');
  const pl = (p) => ({ name: 'minecraft:oak_pressure_plate', props: { powered: p } });
  assert.equal(await rt(pl('true'), pl('false')), 'ADAPTED', 'plaque');
  const lp = (p) => ({ name: 'minecraft:light_weighted_pressure_plate', props: { power: p } });
  assert.equal(await rt(lp('5'), lp('0')), 'ADAPTED', 'plaque pondérée');
  const ob = (p) => ({ name: 'minecraft:observer', props: { facing: 'north', powered: p } });
  assert.equal(await rt(ob('true'), ob('false')), 'ADAPTED', 'observateur');
  const hook = (p) => ({ name: 'minecraft:tripwire_hook', props: { attached: 'false', facing: 'north', powered: p } });
  assert.equal(await rt(hook('true'), hook('false')), 'ADAPTED', 'crochet');
  const dr = (p) => ({ name: 'minecraft:detector_rail', props: { powered: p, shape: 'north_south', waterlogged: 'false' } });
  assert.equal(await rt(dr('true'), dr('false')), 'ADAPTED', 'rail détecteur');
  const porte = (p) => ({ name: 'minecraft:oak_door', props: { facing: 'north', half: 'lower', hinge: 'left', open: 'false', powered: p } });
  assert.equal(await rt(porte('true'), porte('false')), 'FAIL', 'témoin : porte (pas de tick programmé, R122b-C1)');
  assert.equal(await rt(ob('true'), { ...ob('true'), props: { facing: 'south', powered: 'true' } }), 'FAIL', 'témoin faute : orientation');
});
