// Mission R126 — une réintroduction de faute par correction de l'audit de la notation R125c (22/12/2026). Même format que fautes-r125.mjs : [cause, ce qui
// est réintroduit, fichier (sous tools/), code actuel, code fautif, contrats]. Substitution UNIQUE ; un contrat de SA cause doit échouer par assertion.
const L = 'r126-contrats.test.mjs';
const TABLE = '../docs/reference/impact-classes.v1.json';
export const FAUTES_R126 = [
  ['R126-M1', 'étiquettes du joueur perdues non vues', 'families/player.mjs', 'perdues = a.filter((x) => !b.includes(x))', 'perdues = []', L],
  ['R126-M1', 'regard du joueur comparé sans tour complet', 'families/player.mjs', 'd && d.every((x) => x <= tol)', 'd && t.rotation[0] === e.rotation[0]', L],
  ['R126-M1', 'permission absente comptée', 'families/player.mjs', 'if (muette) { delete a.playerPermissionsLevel; delete b.playerPermissionsLevel; }', '', L],
  ['R126-T6', 'absorption et invulnérabilité du joueur non lues', 'families/player.mjs', "'Fire', 'Air', 'AbsorptionAmount', 'Invulnerable'],", "'Fire', 'Air'],", L],
  ['R126-T2', 'identifiant d’hôte sans fichier accepté', 'families/player.mjs', "{ etat: 'fichier-absent', uuid }", "{ etat: 'lie', uuid }", L],
  ['R126-T2', 'fichier inventé sans identifiant accepté', 'families/player.mjs', 'out = same && t.key === e.key ?', 'out = t.key ?', L],
  ['R126-M2', 'jour du monde ignoré', 'lib/etat-monde.mjs', ': simple(t.jour);', ': r(PASS, regle);', L],
  ['R126-M2', 'horloge arrêtée ignorée', 'lib/etat-monde.mjs', 'return simple(t.pause); }', 'return r(PASS, regle); }', L],
  ['R126-M2', 'pause comptée pleine alors que advance_time arrête déjà le temps', 'lib/etat-monde.mjs', 'if (t.pause !== v && Number(regles.advance_time ?? 1) === 0)', 'if (false)', L],
  ['R126-M2', 'horloge absente comptée comme jour perdu', 'lib/etat-monde.mjs', 'o.jour = Math.floor(Number(s?.total_ticks ?? 0) / JOUR);', 'if (s?.total_ticks !== undefined) o.jour = Math.floor(Number(s.total_ticks) / JOUR);', L],
  ['R126-M3', 'pack actif perdu compté secondaire', 'lib/etat-monde.mjs', 'const actif = [...perdus, ...changes].some(', 'const actif = [].some(', L],
  ['R126-M3', 'expériences éteintes comptées', 'lib/etat-monde.mjs', '.filter(([, v]) => Number(v)).map(([k]) => k).sort();', '.map(([k]) => k).sort();', L],
  ['R126-M5', 'mises à jour de feu Bedrock non lues', 'families/terrain.mjs', "for (const cle of ['51', '58'])", "for (const cle of ['51'])", L],
  ['R126-M5', 'feu éternel de l’End compté', 'families/terrain.mjs', "(g.dim === 'minecraft:the_end' && nomA(y - 1) === 'minecraft:bedrock')", 'false', L],
  ['R126-M5', 'bedrock tenue pour éternelle partout', 'families/terrain.mjs', "(g.dim === 'minecraft:the_end' && nomA(y - 1) === 'minecraft:bedrock')", "nomA(y - 1) === 'minecraft:bedrock'", L],
  ['R126-M6', 'temps d’occupation ignoré', 'lib/etat-monde.mjs', 'if (o !== n) { faux++;', 'if (false) { faux++;', L],
  ['R126-T1', 'chunk Java sans statut lu comme terminé', 'families/terrain.mjs', 'statutDe(g.tag) === undefined ? null : g);', 'false ? null : g);', L],
  ['R126-T3', 'face d’un cadre ignorée', 'lib/face-cadre.mjs', 'return a === b ?', 'return true ?', L],
  ['R126-T3', 'face d’un shulker ignorée', 'lib/cross-data.mjs', '[SHULKER, FACE_SHULKER]]', '[SHULKER]]', L],
  ['R126-T7', 'hôte perdu classé mineur', TABLE, '"match": "^player\\\\.host_link$",\n   "class": "CRITICAL",', '"match": "^player\\\\.host_link$",\n   "class": "MINOR",', L],
];
