// Mission R124 — une réintroduction de faute par invariant des corrections des FAUX POSITIFS relevés par le réaudit de la notation R123 (20/12/2026),
// jouée par fautes-r115.mjs dans une copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r124-contrats.test.mjs).
const L = 'r124-contrats.test.mjs';
const TABLE = '../docs/reference/impact-classes.v1.json';
export const FAUTES_R124 = [
  ['R124-FP12', 'SpawnPotentials comparé brut (équivalence jamais reconnue)', 'families/block_entity.mjs', 'return a !== null && a === b;', 'return false;', L],
  ['R124-FP12', 'équivalence non appliquée par la notation du retour', 'families/block_entity.mjs', " && !(k === 'SpawnPotentials' && edition === 'java' && potentielsEquivalents(es, gs))", '', L],
  ['R124-FP12', 'entrée unique admise quelle que soit la créature', 'families/block_entity.mjs', "return JSON.stringify(triCles(x[1].data)) === sd ? 'vide' : null;", "return 'vide';", L],
  ['R124-FP13', 'Dimension d’une entité non joueur classée MINEUR', TABLE, '"match": "^(Dimension|TileX|TileY|TileZ)$",', '"match": "^(TileX|TileY|TileZ)$",', L],
  ['R124-FP14', 'TileX/Y/Z ajoutés classés MINEUR', TABLE, '"match": "^(Dimension|TileX|TileY|TileZ)$",', '"match": "^(Dimension)$",', L],
  ['R124-FP14', 'NoGravity d’une entité suspendue comparé', 'families/entity.mjs', "&& k === 'NoGravity' && SUSPENDUES.has(id);", "&& k === 'NoGravity' && false;", L],
  ['R124-FP14', 'NoGravity ignoré pour toute entité', 'families/entity.mjs', "&& k === 'NoGravity' && SUSPENDUES.has(id);", "&& k === 'NoGravity';", L],
  ['R124-FP15', 'seed de la source de biomes de l’End lue', 'families/world.mjs', "b.type === 'minecraft:the_end' ? { type: b.type } : b);", "false ? { type: b.type } : b);", L],
  ['R124-FP15', 'toute source de biomes lue comme celle de l’End', 'families/world.mjs', "b.type === 'minecraft:the_end' ? { type: b.type } : b);", "true ? { type: 'minecraft:the_end' } : b);", L],
  ['R124-FP16', 'carte parente sans porteur jugée', 'families/donnees.mjs', 'return ctx._cartesParentes.has(id) && !ctx._cartesReferencees.has(id);', 'return false;', L],
  ['R124-FP16', 'parente tenue par un objet excusée', 'families/donnees.mjs', 'return ctx._cartesParentes.has(id) && !ctx._cartesReferencees.has(id);', 'return ctx._cartesParentes.has(id);', L],
  ['R124-FP16', 'carte d’échelle 0 excusée', 'families/donnees.mjs', 'if (!(Number(e.scale) >= 1) ||', 'if (', L],
  ['R124-FP17', 'ench comparé dans l’ordre (inventaire)', 'lib/slots.mjs', 'if (/(^|\\.)ench$/.test(p)) { const cle', 'if (false) { const cle', L],
  ['R124-FP17', 'ench comparé dans l’ordre (forme fidèle)', 'lib/nbt.mjs', "if (/(^|\\.)ench$/.test(p) && Array.isArray(x)", 'if (false && Array.isArray(x)', L],
  ['R124-FP17', 'id d’enchantement pris pour un contenu de pile', 'lib/slots.mjs', '(?<!(^|\\.)ench\\.)', '', L],
  ['R124-FP18', 'prédicat seul ≠ liste (inventaire)', 'lib/slots.mjs', "if (/(^|\\.)minecraft:can_(break|place_on)$/.test(p)) { if (isObj(x))", 'if (false) { if (isObj(x))', L],
  ['R124-FP18', 'prédicat seul ≠ liste (forme fidèle)', 'lib/nbt.mjs', "if (/(^|\\.)minecraft:can_(break|place_on)$/.test(p)) { if (Array.isArray(x) && x[0] === 'c')", "if (false) { if (Array.isArray(x) && x[0] === 'c')", L],
  ['R124-FP18', 'abeilles comparées brutes (forme fidèle)', 'lib/nbt.mjs', "if (/(^|\\.)minecraft:bees$/.test(p) && Array.isArray(x)", 'if (false && Array.isArray(x)', L],
  ['R124-FP18', 'abeilles excusées même si le temps restant change (forme fidèle)', 'lib/nbt.mjs', 'if (estC(v) && estC(w) && reste(v) === reste(w)) walk(sans(v)', 'if (estC(v) && estC(w)) walk(sans(v)', L],
  ['R124-FP19', 'amplifier 0 explicite compté', 'families/player.mjs', "(c === 'amplifier' && Number(w) === 0) || ", '', L],
  ['R124-FP19', 'show_particles retiré quelle que soit sa valeur', 'families/player.mjs', "(c === 'show_particles' && Number(w) === 1)", "(c === 'show_particles')", L],
  ['R124-FP19', 'effets actifs comparés bruts', 'families/player.mjs', "if (k === 'active_effects' && Array.isArray(x))", 'if (false && Array.isArray(x))', L],
  ['R124-FP20', 'conditionMet classé MINEUR', TABLE, '"match": "^conditionMet$",\n   "class": "TRANSIENT",', '"match": "^conditionMet$",\n   "class": "MINOR",', L],
];
