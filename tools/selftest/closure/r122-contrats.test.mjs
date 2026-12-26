// Mission R122 — contre-audit indépendant du 18/12/2026 (après R121), constats C1 à C6 corrigés avec les décisions de l'utilisateur. Chaque test
// commence par la cause qu'il ferme (tools/selftest/fautes-r122.mjs y réintroduit une faute par invariant) ; chaque test a un témoin. Les cas
// reprennent les sondes du contre-audit (ce-1-murs-retour-java.mjs, ce-2-vie-armure.mjs, ce-4-etagere.mjs) ou un cas réel des 32 cellules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T, jItem, javaWorld, bedrockWorld, view, run, status, ARBRE_COMMANDES } from './helpers.mjs';
import { OW, sectionJ, chunkJ, mondeJava, sujetsDe, vue, noter, court } from './mondes-r115.mjs';
import { prismarine } from '../../lib/nbt.mjs';
import { decodeSubChunk } from '../../lib/bedrock/world.mjs';
const imp = (p) => import(`../../${p}`);
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const ne = (x) => (x?.evaluated ? x.status : `NE:${x?.reason}`);

// ── bloc : un sujet, une sortie directe et un retour simulés (mêmes lecteurs que la famille) ──
const sujetBloc = (src, attendu, aspects = { state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' } }) => ({ id: 'b', family: 'block', locator: { dim: OW, pos: [0, 64, 0] },
  expected: { ...attendu, targets: attendu.targets || [attendu.name] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, ...aspects } });
async function bloc(src, attendu, direct, retour, aspects) {
  const { evaluate } = await imp('families/block.mjs');
  const autre = src === 'java' ? 'bedrock' : 'java';
  const lire = (ed, b) => (ed === 'java' ? { blockAt: async () => b } : { blockAt: () => b });
  const ctx = { sourceEdition: src, direct: direct === undefined ? { edition: autre, world: null } : { edition: autre, world: lire(autre, direct) },
    roundtrip: retour === undefined ? null : { edition: src, world: lire(src, retour) } };
  return evaluate(sujetBloc(src, attendu, aspects), ctx);
}

test('R122-C2 : vie maximale différente selon l’édition — déduite des deux références ; support d’armure à pleine vie conforme', { skip: RAPPORTS }, async () => {
  const E = await imp('families/entity.mjs');
  assert.ok(E.VIE_MAX_PAR_EDITION instanceof Set, 'ensemble exporté, déduit des tables');
  assert.ok(['minecraft:armor_stand', 'minecraft:wither'].every((x) => E.VIE_MAX_PAR_EDITION.has(x)), 'Java 20 / Bedrock 6 ; Java 300 / Bedrock 600 (R122b : + chat, maximum conditionnel)');
  const jEnt = (id, extra) => T.c({ id: T.str(id), Pos: T.ld([5.5, 64, 5.5]), UUID: T.ia([1, 2, 3, 4]), ...extra });
  const bEnt = (id, extra) => T.c({ identifier: T.str(id), Pos: T.lf([5.5, 64, 5.5]), UniqueID: { type: 'long', value: [0, 7] }, ...extra });
  const vie = (cur, max) => ({ Attributes: T.lc([T.c({ Name: T.str('minecraft:health'), Current: T.f(cur), Max: T.f(max), Base: T.f(max) })]) });
  const src = javaWorld({ entities: [jEnt('minecraft:armor_stand', { Health: T.f(20) })] });
  const h = async (extra) => (await run('entity', { source: src, sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ actors: [bEnt('minecraft:armor_stand', extra)] })) }))[0].res.health.direct;
  assert.equal(ne(await h({})), 'PASS', 'UMT J02/J04 (514 sujets) : aucune vie écrite = 6/6 du serveur officiel (avant : FAIL, observé 6)');
  assert.equal(ne(await h(vie(6, 6))), 'PASS', 'vie native écrite');
  assert.equal(ne(await h(vie(20, 20))), 'PASS', 'WorldSwitch J04 (mesuré : Current 20, Max 20 sur 302 supports)');
  assert.equal(ne(await h(vie(3, 6))), 'FAIL', 'témoin faute : demi-vie');
});

test('R122-C4 : clés de redstone non jugées à l’aller = dérivées au retour, dans les deux sens ; position du levier jugée', { skip: RAPPORTS }, async () => {
  const G = await imp('lib/etats-geyser.mjs');
  assert.ok(typeof G.clesRecalculeesJava === 'function' && G.CLE_B_NON_JUGEE instanceof RegExp, 'listes exportées');
  assert.ok(!G.clesRecalculeesJava('minecraft:lever').includes('powered') && G.clesRecalculeesJava('minecraft:stone_button').includes('powered'), 'audit O3 : levier jugé');
  // (R122c-P2T : la cible est transitoire ; R122d-A3 : le capteur de lumière aussi, recalculé toutes les 20 ticks — témoin pris sur la poudre, ni remise ni recalcul)
  const cible = await bloc('java', { name: 'minecraft:redstone_wire', props: { east: 'none', north: 'none', power: '7', south: 'none', west: 'none' } }, { name: 'minecraft:redstone_wire', states: { redstone_signal: 0 } }, { name: 'minecraft:redstone_wire', props: { east: 'none', north: 'none', power: '0', south: 'none', west: 'none' } });
  assert.deepEqual([ne(cible.state.direct), ne(cible.state.roundtrip)], ['PASS', 'FAIL'], 'aller : non jugée ; retour Java : puissance perdue, JUGÉE (R122b-C1 : le jeu ne la recalcule pas au chargement — preuve serveur 26.3)');
  const levier = (p) => ({ name: 'minecraft:lever', props: { face: 'floor', facing: 'north', powered: p } });
  assert.equal(ne((await bloc('java', levier('true'), undefined, levier('false'))).state.roundtrip), 'FAIL', 'témoin : position du levier');
  const cloche = (t, a = 'standing') => ({ name: 'minecraft:bell', states: { attachment: a, direction: 0, toggle_bit: t } });
  assert.equal(ne((await bloc('bedrock', cloche(1), undefined, cloche(0))).state.roundtrip), 'ADAPTED', 'retour Bedrock : toggle_bit (avant : FAIL ; B02 Chunker 1, UMT 1)');
  assert.equal(ne((await bloc('bedrock', cloche(1), undefined, cloche(1, 'hanging'))).state.roundtrip), 'FAIL', 'témoin faute : accroche');
});

test('R122-C4 : terrain, retour Bedrock — un bit de redstone seul ne rend pas le chunk faux', async () => {
  const nbtLE = (value) => prismarine.writeUncompressed({ type: 'compound', name: '', value }, 'little');
  const palLE = (name, states) => nbtLE({ name: T.str(name), states: T.c(states), version: T.i(18168865) });
  const uni = (name, states) => Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), palLE(name, states)]);
  const monde = (sc) => { const m = new Map([['0,0,0', new Map([['44', Buffer.from([40])], ['47:0', sc]])]]);
    return { chunkIds: () => [{ dim: 0, cx: 0, cz: 0 }], chunkTags: (d, x, z) => m.get(`${d},${x},${z}`) || null, subchunk: (d, x, z, y) => { const b = m.get(`${d},${x},${z}`)?.get(`47:${y}`); return b ? decodeSubChunk(b) : null; }, blockAt: () => null }; };
  const cloche = (t, a = 'standing') => uni('minecraft:bell', { attachment: T.str(a), direction: T.i(0), toggle_bit: T.b(t) });
  const t = await imp('families/terrain.mjs'); const src = monde(cloche(1));
  const s = (await t.enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk);
  const j = async (sc) => (await t.evaluate(s, { _terrainSource: { edition: 'bedrock', world: src }, direct: null, roundtrip: view('bedrock', monde(sc)) })).states.roundtrip;
  assert.equal(ne(await j(cloche(0))), 'PASS', 'toggle_bit non jugé (avant : FAIL)');
  assert.equal(ne(await j(cloche(1, 'hanging'))), 'FAIL', 'témoin faute');
});

test('R122-C5 : powered_shelf_type — table GeyserMC conforme à l’ordre Java (unconnected, right, center, left = 0..3), consensus déclaré', { skip: RAPPORTS }, async () => {
  const G = await imp('lib/etats-geyser.mjs');
  assert.equal(typeof G.etagereSelonOrdreJava, 'function', 'contrôle exporté');
  assert.equal(G.etagereSelonOrdreJava(), true, 'chaque side_chain d’indice i → powered_shelf_type i, pour toutes les étagères');
  assert.ok(G.CONSENSUS_POWERED_SHELF_TYPE?.sources?.length >= 3, 'preuve par consensus nommée (ordre Java, Chunker, UMT)');
  const j = { name: 'minecraft:oak_shelf', props: { facing: 'north', powered: 'true', side_chain: 'left', waterlogged: 'false' } };
  const b = (t) => ({ name: 'minecraft:oak_shelf', states: { 'minecraft:cardinal_direction': 'north', powered_bit: 1, powered_shelf_type: t } });
  assert.equal(G.etatDirect('java', j, b(3))?.ok, true); assert.equal(G.etatDirect('java', j, b(1))?.ok, false, 'témoin : inversion 1 ↔ 3 (WorldSwitch J01 : 396) en échec');
});

test('R122-C6 : état Bedrock sans porteur Java (axe du purpur) — aller sans référence, retour compté et DÉCLARÉ dans la preuve', { skip: RAPPORTS }, async () => {
  const p = (axe) => ({ name: 'minecraft:purpur_block', states: { pillar_axis: axe } });
  const r = await bloc('bedrock', p('x'), { name: 'minecraft:purpur_block', props: {} }, p('y'));
  assert.equal(ne(r.state.direct), 'NE:block-state-without-carrier-in-target-edition', 'aller : aucun porteur (R128-29 : perte sans solution, comptée NORMALE ; avant : sans référence)');
  assert.equal(ne(r.state.roundtrip), 'FAIL', 'retour : perte réelle, comptée (comme infiniburn_bit, hanging)');
  assert.deepEqual(r.state.roundtrip.evidence?.sans_porteur_java, ['pillar_axis'], 'perte intrinsèque nommée (KNOWN_LIMITATIONS § 2)');
  const o = (f) => ({ name: 'minecraft:observer', states: { 'minecraft:facing_direction': f, powered_bit: 0 } });
  const w = await bloc('bedrock', o(2), undefined, o(3));
  assert.equal(ne(w.state.roundtrip), 'FAIL'); assert.equal(w.state.roundtrip.evidence?.sans_porteur_java, undefined, 'témoin : perte ordinaire non marquée');
});

test('R122 : documents — la limite périmée des portes et capteurs est mise à jour, powered_shelf_type n’est plus « non vérifié »', () => {
  const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const kl = path.join(racine, 'KNOWN_LIMITATIONS.md');
  if (!fs.existsSync(kl)) return; // copie jetable du banc de fautes : documents hors copie
  const t = fs.readFileSync(kl, 'utf8');
  assert.match(t, /### 1\.12 /, 'KNOWN_LIMITATIONS § 1.12');
  assert.doesNotMatch(t, /672 of WorldSwitch's 1 602/, 'chiffres R113 retirés');
});
