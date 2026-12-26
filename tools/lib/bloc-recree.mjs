// R128-96 (règle 482) — enregistrement de bloc à contenu VIDE, absent de la sortie, que le jeu recrée seul et à l'identique : écart de fichier sans effet.
// Seulement les types MESURÉS le 25/12/2026, par édition de la SORTIE :
//  • Bedrock (serveur 1.26.70.3, sorties d'UMT ouvertes puis enregistrées par le jeu) : au chargement, coffre-fort ordinaire, ruche vide, cœur grinçant, bloc
//    jigsaw, fabricateur vide, bloc de structure neuf. PAS le coffre-fort sinistre (recréé ordinaire), ni le générateur d'épreuve réglé, ni la ruche habitée ;
//  • Java (serveur 26.3, faux joueur à deux blocs) : au premier usage, ruche vide, fabricateur vide et jigsaw. PAS le coffre-fort : sans enregistrement il
//    reste éteint devant le joueur (« inactive » après 9 s ; « active » dès que l'enregistrement est recréé) ; ni le cœur grinçant, qui agit seul lui aussi.
const VIDE = '{}', q = (s) => JSON.stringify(s);
const egaux = (d, o) => Object.entries(d).every(([k, v]) => (k === 'components' ? v === VIDE : k === 'id' || k === 'BlockEntityVersion' || (k in o && (o[k] instanceof RegExp ? o[k].test(v) : o[k] === v)))) && Object.keys(o).every((k) => k in d);
const COFFRE = { config: '{"key_item":{"count":1,"id":"minecraft:trial_key"}}', shared_data: VIDE, server_data: /^\{("state_updating_resumes_at":\d+L)?\}$/ };
const JIGSAW = { joint: q('rollable'), name: q('minecraft:empty'), pool: q('minecraft:empty'), target: q('minecraft:empty'), final_state: q('minecraft:air'), placement_priority: '0', selection_priority: '0' };
const STRUCTURE_B = { animationMode: '0b', animationSeconds: '0f', data: '1', dataField: q(''), ignoreEntities: '0b', includePlayers: '0b', integrity: '100f', isPowered: '0b', lastTouchedPlayerId: '-1L', mirror: '0b', redstoneSaveMode: '0', removeBlocks: '0b', rotation: '0b', seed: '0L', showBoundingBox: '1b', structureName: q(''),
  xStructureOffset: '0', xStructureSize: '5', yStructureOffset: '-1', yStructureSize: '5', zStructureOffset: '0', zStructureSize: '5' };
const RUCHE = /^minecraft:(beehive|bee_nest)$/;
// [identifiant de la source, forme exacte de ses données, bloc attendu dans la sortie, éditions de la sortie où la recréation est mesurée]
const NEUFS = [
  ['minecraft:beehive', { bees: '[]' }, RUCHE, ['bedrock', 'java']], ['Beehive', { ShouldSpawnBees: '0b' }, RUCHE, ['bedrock', 'java']],
  ['minecraft:crafter', { crafting_ticks_remaining: '0', triggered: '0', disabled_slots: '[I;]' }, /^minecraft:crafter$/, ['bedrock', 'java']], ['Crafter', { disabled_slots: '0s' }, /^minecraft:crafter$/, ['bedrock', 'java']],
  ['minecraft:jigsaw', JIGSAW, /^minecraft:jigsaw$/, ['bedrock', 'java']],
  ['minecraft:vault', COFFRE, /^minecraft:vault$/, ['bedrock']], ['minecraft:creaking_heart', {}, /^minecraft:creaking_heart$/, ['bedrock']],
  ['StructureBlock', STRUCTURE_B, /^minecraft:structure_block$/, ['bedrock']],
];
export const recreeParLeJeu = (editionSortie, exp, bloc) => !exp?.items?.length && NEUFS.some(([id, forme, nom, eds]) => id === exp?.id && eds.includes(editionSortie) && nom.test(String(bloc || '')) && egaux(exp.data || {}, forme));
