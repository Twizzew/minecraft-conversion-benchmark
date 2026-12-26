// Audit indépendant du 06/12/2026 (O3, O4) : réglages du joueur jugés, corps de plante jugé. Rapports Java réels requis.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const R = process.env.MCCB_JAVA_REPORTS;
const skip = R && fs.existsSync(path.join(R, 'blocks.json')) ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
test('O3 : mode du comparateur et position du levier jugés dans les deux sens', { skip }, async () => {
  const { etatDirect } = await import('../../lib/etats-geyser.mjs');
  const cmp = { name: 'minecraft:comparator', props: { facing: 'north', mode: 'subtract', powered: 'false' } };
  assert.equal(etatDirect('java', cmp, { name: 'minecraft:unpowered_comparator', states: { 'minecraft:cardinal_direction': 'north', output_subtract_bit: 0, output_lit_bit: 0 } }).ok, false);
  assert.equal(etatDirect('java', cmp, { name: 'minecraft:unpowered_comparator', states: { 'minecraft:cardinal_direction': 'north', output_subtract_bit: 1, output_lit_bit: 0 } }).ok, true);
  const lev = { name: 'minecraft:lever', states: { lever_direction: 'north', open_bit: 1 } };
  assert.equal(etatDirect('bedrock', lev, { name: 'minecraft:lever', props: { face: 'wall', facing: 'north', powered: 'false' } }).ok, false);
  assert.equal(etatDirect('bedrock', lev, { name: 'minecraft:lever', props: { face: 'wall', facing: 'north', powered: 'true' } }).ok, true);
});
test('O4 : corps Java d’une plante qui pousse jugé (plus « non évalué »)', { skip }, async () => {
  const { etatDirect } = await import('../../lib/etats-geyser.mjs');
  for (const [b, st, corps, props] of [['minecraft:cave_vines', { growing_plant_age: 5 }, 'minecraft:cave_vines_plant', { berries: 'false' }], ['minecraft:kelp', { kelp_age: 5 }, 'minecraft:kelp_plant', {}], ['minecraft:weeping_vines', { weeping_vines_age: 5 }, 'minecraft:weeping_vines_plant', {}]]) {
    const v = etatDirect('bedrock', { name: b, states: st }, { name: corps, props });
    assert.ok(v, `${corps} jugé`); assert.equal(v.ok, true, corps);
  }
  assert.equal(etatDirect('bedrock', { name: 'minecraft:cave_vines_body_with_berries', states: { growing_plant_age: 5 } }, { name: 'minecraft:cave_vines_plant', props: { berries: 'false' } })?.ok, false, 'baies perdues');
});
