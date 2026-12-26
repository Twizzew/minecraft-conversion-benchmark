// Règles 81–84 (06/12/2026) : chunks Java définitifs, défauts Bedrock officiels, sous-commandes de execute, citrouille.
import test from 'node:test';
import assert from 'node:assert/strict';
import { categorieJava } from '../../lib/statut-chunk.mjs';
import { commandeAEquivalent } from '../../families/block_entity.mjs';
import { etatDirect } from '../../lib/etats-geyser.mjs';

const monde = (statuts) => ({ chunk: async (dim, x, z) => (statuts[`${x},${z}`] === undefined ? null : { value: { Status: { value: statuts[`${x},${z}`] } } }) });
const tag = (st) => ({ value: { Status: { value: st } } });
const autour = (st) => { const o = {}; for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) o[`${x},${z}`] = st; return o; };

test('règle 81 : catégorie d’un chunk Java selon la pyramide du jeu', async () => {
  assert.equal((await categorieJava(monde({}), 'minecraft:overworld', 0, 0, tag('minecraft:full'))).categorie, 'fini');
  assert.equal((await categorieJava(monde({}), 'minecraft:overworld', 0, 0, { value: {} })).categorie, 'fini');
  assert.equal((await categorieJava(monde({}), 'minecraft:overworld', 0, 0, tag('minecraft:light'))).categorie, 'definitif');
  assert.equal((await categorieJava(monde(autour('minecraft:features')), 'minecraft:overworld', 0, 0, tag('minecraft:initialize_light'))).categorie, 'definitif');
  const trou = autour('minecraft:features'); trou['1,1'] = 'minecraft:terrain';
  assert.equal((await categorieJava(monde(trou), 'minecraft:overworld', 0, 0, tag('minecraft:initialize_light'))).categorie, 'biomes', 'voisin non décoré');
  const absent = autour('minecraft:full'); delete absent['-1,0'];
  assert.equal((await categorieJava(monde(absent), 'minecraft:overworld', 0, 0, tag('minecraft:initialize_light'))).categorie, 'biomes', 'voisin jamais généré');
  assert.equal((await categorieJava(monde({}), 'minecraft:overworld', 0, 0, tag('minecraft:terrain'))).categorie, 'incomplet');
  assert.equal((await categorieJava(monde({}), 'minecraft:overworld', 0, 0, tag('minecraft:features'))).categorie, 'incomplet');
});

test('commandes : sous-commandes execute absentes de Bedrock = sans équivalent', () => {
  assert.equal(commandeAEquivalent('java', 'execute store result score #q mccb run time of minecraft:overworld query time'), false);
  assert.equal(commandeAEquivalent('java', 'execute on passengers run kill @s'), false);
  assert.equal(commandeAEquivalent('java', 'execute if items entity @s weapon.mainhand diamond run say x'), false);
  assert.equal(commandeAEquivalent('java', 'execute as @a at @s if entity @p run say hi'), true);
  assert.equal(commandeAEquivalent('java', 'say hi'), true);
});

test('règles 82, 83, 87 : clé omise = défaut du serveur ; citrouille et hanging non jugés à l’aller', () => {
  const sable = { name: 'minecraft:suspicious_sand', props: { dusted: '0' } };
  assert.equal(etatDirect('java', sable, { name: 'minecraft:suspicious_sand', states: { brushed_progress: 0 } }).ok, true, 'règle 87 : `hanging` (omis = 1) non comparé à l’aller');
  assert.equal(etatDirect('java', sable, { name: 'minecraft:suspicious_sand', states: { brushed_progress: 0, hanging: 0 } }).ok, true);
  assert.equal(etatDirect('java', { name: 'minecraft:pumpkin', props: {} }, { name: 'minecraft:pumpkin', states: { 'minecraft:cardinal_direction': 'east' } }).ok, true, 'orientation invisible');
  assert.equal(etatDirect('java', { name: 'minecraft:torch', props: {} }, { name: 'minecraft:torch', states: { torch_facing_direction: 'north' } }).ok, false, 'torche : orientation visible');
});
