// Mission R122e — une réintroduction de faute par invariant des corrections des ERREURS DU BANC relevées par l'audit des pertes de WorldSwitch (19/12/2026),
// jouée par fautes-r115.mjs dans une copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r122e-contrats.test.mjs).
const L = 'r122e-contrats.test.mjs';
const TABLE = '../docs/reference/impact-classes.v1.json';
export const FAUTES_R122E = [
  ['R122e-B1', 'terrain : eau lue sur les propriétés BRUTES (corail sans Properties lu sec)', 'families/terrain.mjs', "e: (f.props.waterlogged === 'true' && f.known) ||", "e: (p.props?.waterlogged === 'true' && f.known) ||", L],
  ['R122e-B1', 'coffre double : `facing` brut (absent = paire ambiguë)', 'lib/chest-pairs.mjs', 'props: fullJavaState(b.name, b.props).props } : b);', 'props: b.props } : b);', L],
  ['R122e-B2', 'Sitting 0 perdu : défaut non reconnu', TABLE, '"Sitting": "^minecraft:(cat|fox|nautilus|parrot|wolf|zombie_nautilus)$"', '"Sitting_": "^minecraft:(cat|fox|nautilus|parrot|wolf|zombie_nautilus)$"', L],
  ['R122e-B2', 'CanPickUpLoot du piglin et du pillard tenu pour faux en l’absence (relu vrai au serveur)', TABLE, '"CanPickUpLoot": "^minecraft:(allay|', '"CanPickUpLoot": "^minecraft:(piglin|pillager|allay|', L],
  ['R122e-B3', 'PersistenceRequired : règle Mob inversée', 'lib/key-detail.mjs', "ABSENCE.mobJava && !ABSENCE.mobJava.test(entityId)) return 'TECHNICAL';", "ABSENCE.mobJava && !!ABSENCE.mobJava.test(entityId)) return 'TECHNICAL';", L],
  ['R122e-B3', 'Persistent Bedrock sans effet sur TOUT type', 'lib/key-detail.mjs', "if (k === 'Persistent' && sourceEdition === 'bedrock' && entityId && ABSENCE.sansDespawn?.test(entityId)) return 'TECHNICAL';", "if (k === 'Persistent' && sourceEdition === 'bedrock' && entityId) return 'TECHNICAL';", L],
  ['R122e-B4', 'villageois : persistance jugée', 'lib/cross-data.mjs', ' && !srcIds.some((id) => PERSISTANTS_PAR_ESPECE.has(id)) ? [PERSISTANCE] : []),', ' ? [PERSISTANCE] : []),', L],
  ['R122e-B5', 'panneau : rouge décodé avec la couleur de TEXTE Java', 'families/block_entity.mjs', "['red', 0xb02e26]", "['red', 0xff0000]", L],
  ['R122e-B6', 'count absent ≠ 1 dans une pile imbriquée', 'lib/slots.mjs', '      if (EST_COMPTE.test(p) && (x === undefined || y === undefined) && Number(x ?? 1) === Number(y ?? 1)) return; // (R122e-B6)', '', L],
  ['R122e-B7', 'InWaterTime −1 perdu compté', 'lib/key-detail.mjs', "  InWaterTime: ['-1'], FreezingTime: ['-1'], StrayConversionTime: ['-1'],", "  FreezingTime: ['-1'], StrayConversionTime: ['-1'],", L],
  ['R122e-B8', 'vitesse du lama comparée brute entre éditions', 'lib/cross-data.mjs', '? MONTURE_LAMA : family', "? monture('minecraft:llama') : family", L],
  ['R122e-B8', 'copie brute d’une vitesse d’espèce acceptée (0,175 → 0,175, 0,25 → 0,25)', 'lib/cross-data.mjs', 'return presDe(sv, espS) ? presDe(tv, espT) : same(sv, tv, 1e-4);', 'return same(sv, tv, 1e-4) || (presDe(sv, espS) && presDe(tv, espT));', L],
  ['R122e-B8', 'sens ignoré : une vitesse personnalisée égale à la vitesse d’espèce de l’autre édition jugée comme une vitesse d’espèce', 'lib/cross-data.mjs', 'return presDe(sv, espS) ? presDe(tv, espT) : same(sv, tv, 1e-4);', 'return (presDe(sv, espS) || presDe(sv, espT)) ? (presDe(tv, espT) || presDe(tv, espS)) && !same(sv, tv, 1e-4) : same(sv, tv, 1e-4);', L],
  ['R122e-INV', 'effet d’invisibilité permanent d’un porte-armure Invisible compté « en plus » (J → B)', 'lib/cross-data.mjs', "if (edS === 'java' && drapeauJava(S) && invisibleDrapeau(b, T, edT) && !a.connus.has('invisibility')) b.connus.delete('invisibility');", "if (false) b.connus.delete('invisibility');", L],
  ['R122e-INV', 'invisibilité acceptée même limitée dans le temps', 'lib/cross-data.mjs', "o.connus.get('invisibility')?.v === '0:-1' &&", "o.connus.has('invisibility') &&", L],
  ['R122e-B9', 'constante StrengthMax du lama de marchand fausse', TABLE, '"minecraft:trader_llama": {\n     "StrengthMax": "5"', '"minecraft:trader_llama": {\n     "StrengthMax": "6"', L],
  ['R122e-B9', 'MarkVariant 1 du lama de marchand tenu pour reposé (le BDS réenregistre 0)', TABLE, '"minecraft:trader_llama": {\n     "StrengthMax": "5"', '"minecraft:trader_llama": {\n     "MarkVariant": "1",\n     "StrengthMax": "5"', L],
  ['R122e-B10', 'LastExecution, totaux de l’alambic comptés MINEURS', TABLE, '"^(LastExecution|total_brew_time|total_fuel|LootTableSeed|', '"^(LootTableSeed|', L],
  ['R122e-B10', 'drapeau du premier tick, rebond, repas du cheval, multiplicateur du combustible comptés MINEURS', TABLE, '"^(HasTicked|wasOnGround|EatingHaystack|speed_multiplier|BurnTime|', '"^(BurnTime|', L],
  ['R122e-B10', 'TNT : chaîne ↔ composé du même état compté', 'lib/key-detail.mjs', "entityId === 'minecraft:tnt' && a !== undefined", "entityId === 'minecraft:tnt!' && a !== undefined", L],
  ['R122e-B12', 'armure du lapin tueur non reposée', 'lib/key-detail.mjs', "  if (entityId === 'minecraft:rabbit' && n(eSem?.RabbitType) === 99) return { 'minecraft:armor': 8 };\n", '', L],
  ['R122e-B12', 'armure du cube de magma non reposée', 'lib/key-detail.mjs', "return s === undefined ? null : { 'minecraft:armor': 3 * (s + 1) }; }", 'return null; }', L],
  ['R122e-F', 'feuille : tronc mal reconnu (distance recalculée fausse)', 'lib/feuilles.mjs', 'if (TRONCS.has(n)) return d + 1;', 'if (TRONCS.has(n)) return d + 2;', L],
  ['R122e-F', 'bloc, retour : distance jamais jugée', 'families/block.mjs', 'if (rc === null || pourrit(b) === pourrit({ ...b, distance: rc })) {', 'if (true) {', L],
  ['R122e-F', 'bloc, aller B → J : distance non jugée', 'families/block.mjs', 'if (rcF !== null && pourrit(dObs.props) !== pourrit({ ...dObs.props, distance: rcF })) out =', 'if (false) out =', L],
  ['R122e-F', 'terrain, retour : distance jamais jugée', 'families/terrain.mjs', "if (md !== false) { der.push('distance');", "if (true) { der.push('distance');", L],
  ['R122e-F', 'terrain, retour : feuille de la sortie crue recalculée sans mise à jour', 'lib/feuilles.mjs', 'db = tickB ? await rcB()', 'db = true ? await rcB()', L],
];
