// Mission R122c — une réintroduction de faute par invariant des corrections du contre-audit n° 6 (19/12/2026), jouée par fautes-r115.mjs dans une
// copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r122c-contrats.test.mjs).
const L = 'r122c-contrats.test.mjs';
const TABLE = '../docs/reference/impact-classes.v1.json';
export const FAUTES_R122C = [
  ['R122c-P0-1', 'tri : verdict de cellule non recopié', 'results/impact-report.mjs', '  ...(NPC ? { cellule: NPC } : {}), levels: {} }; // (R122c-P0-1)', '  levels: {} }; // (R122c-P0-1)', L],
  ['R122c-P0-1', 'tri : compteurs à 0 affichés pour une cellule non prise en charge', 'results/impact-report.mjs', '${NPC ? texteNonPrisEnCharge(NPC) : ORDER.map(', '${false ? texteNonPrisEnCharge(NPC) : ORDER.map(', L],
  ['R122c-P0-1', 'tri : verdict de cellule incohérent accepté', 'results/impact-report.mjs', "{ const pb = incoherencesNonPrisEnCharge(summary); if (pb.length) {", '{ const pb = []; if (pb.length) {', L],
  ['R122c-P0-1', 'rendu : compteurs avant le verdict de cellule', 'lib/cellule-npc.mjs', "  if (npc) return `${texteNonPrisEnCharge(npc)}${opts.vide ? ' ⚠ monde vide' : ''}`;\n", '', L], // (R122d-A6 : réancrée)
  ['R122c-P0-1', 'monde vide : cellule non prise en charge ignorée', 'lib/cellule-npc.mjs', '  if (celluleNonPriseEnCharge(s)) return s.cellule.preuves?.sortie_chunks === 0;\n', '', L],
  ['R122c-P0-1', 'comparatif : case recomposée sans le verdict de cellule', 'results/comparer-2026-11.mjs', 'return texteCellule(j, s, cote, { ouverture: j.ouverture?.[cote], vide: vide(c, m), n });', 'return texteCellule({ levels: j.levels }, { summary: s.summary }, cote, { ouverture: j.ouverture?.[cote], vide: vide(c, m), n });', L],
  ['R122c-P0-1', 'comparatif : cohérence tri / résumé non contrôlée', 'results/comparer-2026-11.mjs', '  pb.push(...incoherencesNonPrisEnCharge(s, j));', '', L],
  ['R122c-P1-1', 'dimension de datapack : biomes et génération au défaut MINEUR', TABLE, '"^custom_dimension\\\\.(blocks|biomes|generation|hors_source)$"', '"^custom_dimension\\\\.blocks$"', L],
  ['R122c-AOF', 'allow_op_features : classe ordinaire (MINEUR)', TABLE, '"match": "^allow_op_features$",', '"match": "^allow_op_features_retiree$",', L],
  ['R122c-P2T', 'paratonnerre et cible jugés au retour Java', 'lib/etats-geyser.mjs', "  [/lightning_rod$/, ['powered']], [/^minecraft:target$/, ['power']], ", '  ', L],
  ['R122c-P2T', 'puissance du capteur sculk jugée au retour Java', 'lib/etats-geyser.mjs', "[[/sculk_sensor$/, ['sculk_sensor_phase', 'power']],", "[[/sculk_sensor$/, ['sculk_sensor_phase']],", L],
  ['R122c-P2T', '`active` du hurleur jugé à l’aller J → B', 'lib/etats-geyser.mjs', '|locked|bottom|active|crafting|brushed_progress)$/', '|locked|bottom|crafting|brushed_progress)$/', L],
  ['R122c-P2W', 'B → J : eau d’un bloc perdu non applicable', 'families/block.mjs', 'out = !exp.targets?.includes(dObs.name) && !AIR_LIKE.has(exp.name) ? ', 'out = false ? ', L],
  ['R122c-P2X', 'objet au sol perdu : détails non évalués', 'families/entity.mjs', "else if (!t && aspect === 'item_details' && !aDesDetails(ctx.sourceEdition, [{ semantic: e.sem?.Item }])) out", "else if (!t && aspect === 'item_details') out", L],
  ['R122c-P2X', 'progression d’XP omise : non jugée', 'families/player.mjs', "if (t.xp_progress === undefined && v.edition === 'bedrock') t.xp_progress = 0;", '', L],
  ['R122c-B3', 'the_void jugé exactement au retour Java', 'families/terrain.mjs', 'if ([...va].some((x) => !JAVA_AVEC_EQUIVALENT.has(String(x)))) { sansPorteurNJ++; exclue(); continue; }', '', L],
  ['R122c-B3', 'sous-biomes de l’End jugés exactement', 'families/terrain.mjs', "if ([...va].some((x) => CONFONDUS.has(versCommun('java', x)))) {", 'if (false) {', L],
  ['R122c-B4', 'biomes Bedrock jugés bloc par bloc au retour', 'families/terrain.mjs', 'else if (!S[c].has(y2[i])) diffCell[c] = 1; }', 'else if (y2[i] !== x[i]) diffCell[c] = 1; }', L],
  ['R122c-B10', 'clés gardées au chargement tenues pour dérivées (bloc)', 'lib/etats-geyser.mjs', 'export const cleBDeriveeAuRetour = (bloc, cle) => (CLE_B_NON_JUGEE.test(cle) || cleBTransitoireDuBloc(bloc, cle)) && !cleBJugee(bloc, cle);', 'export const cleBDeriveeAuRetour = (bloc, cle) => (CLE_B_NON_JUGEE.test(cle) || cleBTransitoireDuBloc(bloc, cle));', L], // (R122d-A3 : réancrée)
  ['R122c-A1', 'aller J → B : clés gardées au chargement non jugées', 'lib/etats-geyser.mjs', "if (exp.name === tgt.name) { const { ecarts } = ecartsClesJugees(", "if (false) { const { ecarts } = ecartsClesJugees(", L],
  ['R122c-A1', 'aller J → B : états transitoires jugés', 'lib/etats-geyser.mjs', "export const cleBJugee = (bloc, cle) => cleBGardeeAuChargement(bloc, cle) && !CLES_B_TRANSITOIRES.some(", "export const cleBJugee = (bloc, cle) => cleBGardeeAuChargement(bloc, cle) || !CLES_B_TRANSITOIRES.some(", L],
  ['R122c-B10', 'murs retirés de la lecture du terrain', 'families/terrain.mjs', 'if (cleBDeriveeAuRetour(name, k) && !(liaisons && CLE_B_LIAISON.test(k))) delete o[k];', 'if (cleBDeriveeAuRetour(name, k) || /^wall_/.test(k)) delete o[k];', L],
  ['R122c-B9', 'corail tenu pour toujours noyé', 'families/terrain.mjs', "'minecraft:kelp', 'minecraft:kelp_plant',", "'minecraft:kelp', 'minecraft:tube_coral_fan', 'minecraft:kelp_plant',", L],
];
