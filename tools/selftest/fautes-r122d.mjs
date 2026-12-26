// Mission R122d — une réintroduction de faute par invariant des corrections de l'audit indépendant n° 7 (19/12/2026), jouée par fautes-r115.mjs dans une
// copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r122d-contrats.test.mjs).
const L = 'r122d-contrats.test.mjs';
const TABLE = '../docs/reference/impact-classes.v1.json';
export const FAUTES_R122D = [
  ['R122d-A0', 'livre : seul `resolved` différent compté CRITIQUE', 'families/item_stack.mjs', "'item_stack.component.roundtrip.resolved-only', { technical_only: true,", "'item_stack.component.roundtrip.resolved-only', { technical_only: false,", L],
  ['R122d-A0', 'livre : page résoluble ignorée', 'families/item_stack.mjs', 'PAGE_RESOLUBLE.test(lu) || PAGE_RESOLUBLE.test(attendu)) return false;', 'false) return false;', L],
  ['R122d-ETAT', 'bloc perdu à l’aller : état non évalué (avant)', 'families/block.mjs', "else if (!(exp.targets || []).includes(dObs.name)) out = r(FAIL, 'block.state.direct.block-lost',", "else if (false) out = r(FAIL, 'block.state.direct.block-lost',", L],
  ['R122d-ETAT', 'terrain : cellule perdue hors des états jugés (avant)', 'families/terrain.mjs', 'const perdu = () => { nonGardes.n++; etatsJugés++; etatsFaux++; exEtats.add(', 'const perdu = () => { nonGardes.n++; if (false) exEtats.add(', L],
  ['R122d-A1', 'B → J : clés gardées (murs, portillon, comparateur) non jugées', 'lib/etats-geyser.mjs', '  if (!proprietesJavaGardees(src.name, tgtName).length) return [];', '  return [];', L],
  ['R122d-A2', 'J → B : comparateur sous un autre nom, bit non jugé', 'lib/etats-geyser.mjs', '{ const { ecarts: ecN } = ecartsClesJugees(tgt.name, exp.states, tgt.states, defauts); if (ecN.length)', '{ const ecN = []; if (ecN.length)', L],
  ['R122d-A3', 'catalyseur, tonneau, capteur de lumière jugés au retour Java', 'lib/etats-geyser.mjs', "  [/^minecraft:sculk_catalyst$/, ['bloom']], [/^minecraft:barrel$/, ['open']], [/^minecraft:daylight_detector$/, ['power']]]);", '  ]);', L],
  ['R122d-A3', '`open_bit` du tonneau jugé côté Bedrock', 'lib/etats-geyser.mjs', 'export const CLES_B_TRANSITOIRES_DU_BLOC = Object.freeze([[/^minecraft:barrel$/, /^open_bit$/]]);', 'export const CLES_B_TRANSITOIRES_DU_BLOC = Object.freeze([]);', L],
  ['R122d-A4', 'dimension de datapack : états transitoires jugés', 'families/custom_dimension.mjs', 'every((k) => der.includes(k) || a.p[k] === b.p[k]);', 'every((k) => a.p[k] === b.p[k]);', L],
  ['R122d-A4', 'dimension de datapack : sections jugées par empreinte seule', 'families/custom_dimension.mjs', 'if (bad.length && ctx._cdSourceWorld) {', 'if (false) {', L],
  ['R122d-A5', 'objet au sol : détails au défaut MINEUR', TABLE, '"match": "^entity\\\\.(details|item_details)$",', '"match": "^entity\\\\.details$",', L],
  ['R122d-A6', 'allow_op_features TECHNIQUE même avec un clic', 'results/impact-report.mjs', "const clicOp = k === 'allow_op_features' && table.allow_op_features_click_class &&", 'const clicOp = false &&', L],
  ['R122d-A6', 'alerte « monde vide » non affichée (cellule non prise en charge)', 'lib/cellule-npc.mjs', "texteNonPrisEnCharge(npc)}${opts.vide ? ' ⚠ monde vide' : ''}`;", 'texteNonPrisEnCharge(npc)}`;', L],
];
