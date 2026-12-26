// Mission R122b — une réintroduction de faute par invariant des corrections du contre-audit n° 5 (18/12/2026), jouée par fautes-r115.mjs dans une
// copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r122b-contrats.test.mjs).
// R122b-C3 : chaque faute réintroduit le comptage UNIQUE (une perte portée par l'identité seule) que l'utilisateur a refusé.
const L = 'r122b-contrats.test.mjs';
export const FAUTES_R122B = [
  ['R122b-C1', 'retour Java : connexions tenues pour recalculées au chargement', 'families/block.mjs', 'export const DERIVED_JAVA_PROPERTIES = CLES_DERIVEES_RETOUR_JAVA;', "export const DERIVED_JAVA_PROPERTIES = [...CLES_DERIVEES_RETOUR_JAVA, [/(_fence|_pane|_wall|_stairs|fence_gate)$/, ['north', 'south', 'east', 'west', 'up', 'shape', 'in_wall']]];", L],
  ['R122b-C1', 'retour Java : signaux de redstone tenus pour recalculés', 'lib/etats-geyser.mjs', 'export const CLES_DERIVEES_RETOUR_JAVA = Object.freeze([', "export const CLES_DERIVEES_RETOUR_JAVA = Object.freeze([[/./, ['powered', 'power']], ", L],
  ['R122b-P1A', 'panneau mural : attached_bit et rotation jugés (avant)', 'lib/etats-geyser.mjs', 'return Number(states?.hanging) ? ', 'return 1 ? ', L],
  ['R122b-P1B', 'levier : valeur d’affichage de la table (puissance inversée)', 'lib/etats-geyser.mjs', "if (name === 'minecraft:lever' && etats.open_bit !== undefined)", "if (false && name === 'minecraft:lever' && etats.open_bit !== undefined)", L],
  ['R122b-P2A', 'bambou : age_bit constant de la table', 'lib/etats-geyser.mjs', "if (name === 'minecraft:bamboo' && props.stage !== undefined)", "if (false && name === 'minecraft:bamboo' && props.stage !== undefined)", L],
  ['R122b-P2C', 'phase sculk et inclinaison jugées côté Bedrock', 'lib/etats-geyser.mjs', '|sculk_sensor_phase|big_dripleaf_tilt|', '|', L],
  ['R122b-P2C', 'états transitoires jugés côté Java', 'lib/etats-geyser.mjs', "  [/sculk_sensor$/, ['sculk_sensor_phase']], [/^minecraft:big_dripleaf$/, ['tilt']], [/^minecraft:piston_head$/, ['short']],", '', L],
  ['R122b-P2D', 'puissance portée par le nom jugée à l’aller', 'lib/etats-geyser.mjs', 'if ([...set].some((x) => x.startsWith(`${src.name}[`) && sansS(x) === kS))', 'if (false)', L],
  ['R122b-P2D', '`lit` de la lampe et de la torche jugé', 'lib/etats-geyser.mjs', "[/^minecraft:(redstone_lamp|redstone_torch|redstone_wall_torch)$/, ['lit']], ", '', L],
  ['R122b-P2E', 'locked / bottom (1.26.70) jugés sans référence', 'lib/etats-geyser.mjs', '|locked|bottom|', '|', L], // (R122c : réancrée)
  ['R122b-P2F', 'liquide immobile à profondeur : sans référence', 'lib/etats-geyser.mjs', 'if (!set && fluide(src.name) && !/^minecraft:flowing_/.test(src.name))', 'if (false)', L],
  ['R122b-P2G', 'eau perdue recomptée dans l’état', 'families/block.mjs', " && !(src === 'java' && k === 'waterlogged' && subject.aspects.waterlog)", '', L],
  ['R122b-P2H', 'clés sans porteur Java comparées à l’aller', 'lib/etats-geyser.mjs', 'const omises = ETATS_B_SANS_PORTEUR_JAVA[exp.name] || [];', 'const omises = [];', L],
  ['R122b-P2H', 'citrouille retirée de la liste', 'lib/etats-geyser.mjs', "'minecraft:pumpkin': ['minecraft:cardinal_direction'], ", '', L],
  ['R122b-P2I', 'maxima conditionnels ignorés', 'families/entity.mjs', '...Object.keys(GROUPES_APPRIVOISEMENT).filter(', '...[].filter(', L],
  ['R122b-C3', 'bloc perdu à l’aller : état porté par l’identité seule', 'families/block.mjs', "if (!dObs) out = r(FAIL, 'block.state.direct', { observed: 'chunk-missing' });", "if (!dObs) out = notEvaluated('chunk-missing-judged-by-identity');", L],
  ['R122b-C3', 'bloc perdu au retour : aspects portés par l’identité seule', 'families/block.mjs', "else if (!rObs) out = r(FAIL, `block.${aspect}.roundtrip`, { observed: 'chunk-missing' });", "else if (!rObs) out = aspect === 'identity' ? r(FAIL, `block.${aspect}.roundtrip`, { observed: 'chunk-missing' }) : notEvaluated('chunk-missing-judged-by-identity');", L],
  ['R122b-C3', 'chunk absent : états portés par `blocks` seul', 'families/terrain.mjs', "set('states', !gt ? r(FAIL, `terrain.states.${level}`, { observed: 'chunk-missing', wrong: etatsFaux, judged: etatsJugés })", "set('states', !gt ? notEvaluated('chunk-missing-judged-by-blocks')", L],
  ['R122b-C3', 'créature absente : aspects portés par l’identité seule', 'families/entity.mjs', "else if (!t) out = r(FAIL, `entity.${aspect}.${level}`, { observed: 'no matching entity' });", "else if (!t) out = aspect === 'identity' ? r(FAIL, `entity.${aspect}.${level}`, { observed: 'no matching entity' }) : notEvaluated('entity-not-found-judged-by-identity');", L],
  ['R122b-C3', 'pile perdue : quantité portée par l’identité seule', 'families/item_stack.mjs', 'else if (rHit?.wrong || rHit?.missing) rr = r(FAIL, `item_stack.${aspect}.roundtrip`,', "else if ((rHit?.wrong || rHit?.missing) && aspect !== 'identity') rr = notEvaluated('stack-lost-or-changed-judged-by-identity'); else if (rHit?.wrong || rHit?.missing) rr = r(FAIL, `item_stack.${aspect}.roundtrip`,", L],
  ['R122b-C3', 'bloc-entité absent : contenus portés par la présence seule', 'families/block_entity.mjs', 'if (!obs) return r(FAIL, `block_entity.${aspect}.roundtrip`, { observed: \'no block entity\' });', "if (!obs) return notEvaluated('block-entity-missing-judged-by-presence');", L],
  ['R122b-NPC', 'conversion partielle tenue pour non prise en charge', 'lib/non-pris-en-charge.mjs', 'if (await aDesChunks(sortie.edition, sortie.world)) return null;', '', L],
  ['R122b-NPC', 'détection sans le journal du convertisseur', 'lib/non-pris-en-charge.mjs', 'const m = JOURNAL_ZERO_CHUNK.exec(journal);', "const m = JOURNAL_ZERO_CHUNK.exec(journal) || ['(journal non lu)'];", L],
  ['R122b-P2C', 'retour Java : bouton, plaques, fil, observateur, rail détecteur jugés', 'lib/etats-geyser.mjs', "  [/_button$/, ['powered']], [/_pressure_plate$/, ['powered', 'power']], [/^minecraft:(tripwire|tripwire_hook|observer|detector_rail)$/, ['powered']],", '  ', L], // (R122c-P2T : réancrée)
];
