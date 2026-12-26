// (R122b, 19/12/2026) fautes R122-C1 RETIRÉES : remplacées par R122b-C1 (preuve serveur Java : rien n'est recalculé au chargement).
// (R122b, 18/12/2026) fautes R122-C3 RETIRÉES : comptage unique annulé par décision de l’utilisateur ; les fautes qui le réintroduiraient sont dans fautes-r122b.mjs.
// Mission R122 — une réintroduction de faute par invariant des corrections C1 à C6 (contre-audit indépendant du 18/12/2026), jouée par fautes-r115.mjs
// dans une copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r122-contrats.test.mjs).
// Site sans faute propre : families/custom_dimension.mjs (chunk absent d'une dimension de datapack : même règle que le terrain, aucun monde
// synthétique de dimension personnalisée dans les aides de test).
const L = 'r122-contrats.test.mjs';
export const FAUTES_R122 = [
  // R122-C2 — vie maximale selon l'édition déduite des références
  ['R122-C2', 'flétrisseur seul mis à l’échelle (avant)', 'families/entity.mjs', 'export const VIE_MAX_PAR_EDITION = new Set([...Object.keys(SANTE_BDS).filter(', "export const VIE_MAX_PAR_EDITION = new Set(['minecraft:wither']) || new Set([...Object.keys(SANTE_BDS).filter(", L],
  ['R122-C2', 'vie maximale non écrite : défaut du serveur ignoré', 'families/entity.mjs', "const vieMaxNative = (ed, id, f) => { if (ed !== 'bedrock') return undefined;", 'const vieMaxNative = () => undefined; const _x = (ed, id, f) => { if (ed !== "bedrock") return undefined;', L],
  // R122-C4 — clés de redstone et NON_JUGE alignées entre aller et retour
  ['R122-C4', 'retour Java : signaux de redstone jugés', 'lib/etats-geyser.mjs', "[[/./, ['enabled']], [/^(?!minecraft:lever$)/, ['powered']], [/./, ['triggered', 'power']], ...DERIVES,", '[...DERIVES,', L],
  ['R122-C4', 'position du levier tenue pour recalculée', 'lib/etats-geyser.mjs', "[/^(?!minecraft:lever$)/, ['powered']]", "[/./, ['powered']]", L],
  ['R122-C4', 'retour Bedrock (bloc) : bits de redstone jugés', 'families/block.mjs', "(src !== 'java' && cleBDeriveeAuRetour(exp.name, k))", "(src !== 'java' && /(^|:)(corner|connection_\\w+|wall_\\w+)$/.test(k))", L], // (R122c-B10 : réancrée)
  ['R122-C4', 'retour Bedrock (terrain) : bits de redstone jugés', 'families/terrain.mjs', 'if (cleBDeriveeAuRetour(name, k) && !(liaisons && CLE_B_LIAISON.test(k))) delete o[k];', 'if (/(^|:)(corner|connection_\\w+|wall_\\w+)$/.test(k)) delete o[k];', L], // (R122c-B10 : réancrée)
  // R122-C5 — powered_shelf_type : table conforme à l'ordre Java (consensus)
  ['R122-C5', 'table d’étagère inversée acceptée', 'lib/etats-geyser.mjs', 'if (Number(e.states.powered_shelf_type) !== ordre.indexOf(st.properties.side_chain)) return false;', 'if (Number(e.states.powered_shelf_type) !== (4 - ordre.indexOf(st.properties.side_chain)) % 4) return false;', L],
  // R122-C6 — perte intrinsèque déclarée dans la preuve
  ['R122-C6', 'axe du purpur non déclaré', 'lib/etats-geyser.mjs', "'minecraft:purpur_block': ['pillar_axis'], ", '', L],
  ['R122-C6', 'perte sans porteur Java non dite dans la preuve', 'families/block.mjs', ', ...(sansPorteur ? { sans_porteur_java: diff } : {})', '', L],
];
