// Règle 87 (06/12/2026) : `hanging` du sable / gravier suspect non comparé à l'aller Java → Bedrock (Java n'a pas cette
// donnée ; 0 et 1 tombent pareil au serveur officiel). Le reste de l'état reste jugé. Nécessite les rapports Java réels.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const R = process.env.MCCB_JAVA_REPORTS;
const ok = R && fs.existsSync(path.join(R, 'blocks.json'));
test('règle 87 : hanging du sable suspect non comparé à l’aller', { skip: ok ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)' }, async () => {
  const { etatDirect } = await import('../../lib/etats-geyser.mjs');
  const src = (n, d = '0') => ({ name: `minecraft:suspicious_${n}`, props: { dusted: d } });
  const tgt = (n, h, b = 0) => ({ name: `minecraft:suspicious_${n}`, states: { brushed_progress: b, hanging: h } });
  for (const n of ['sand', 'gravel']) {
    assert.equal(etatDirect('java', src(n), tgt(n, 1)).ok, true, `${n} hanging 1`);
    assert.equal(etatDirect('java', src(n), tgt(n, 0)).ok, true, `${n} hanging 0`);
    // R122c-P2T : `dusted` est remis au repos par un tick programmé (BrushableBlock → BrushableBlockEntity.checkReset, jar 26.3) — état transitoire,
    // non jugé à l'aller (Java) comme `brushed_progress` (Bedrock) ; avant : FAIL.
    assert.equal(etatDirect('java', src(n, '2'), tgt(n, 1, 0)).ok, true, `${n} dusted 2 → brushed 0 (transitoire)`);
  }
  // Autres blocs : rien ne change (bambou toujours jugé).
  assert.equal(etatDirect('java', { name: 'minecraft:bamboo', props: { age: '1', leaves: 'none', stage: '0' } }, { name: 'minecraft:bamboo', states: { age_bit: 1, bamboo_leaf_size: 'no_leaves', bamboo_stalk_thickness: 'thin' } }).ok, false);
});
