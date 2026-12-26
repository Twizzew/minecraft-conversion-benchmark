// Mission R120 — une réintroduction de faute par invariant des corrections A1, A2, A3, A4 (audit indépendant du 16/12/2026), jouée par fautes-r115.mjs
// dans une copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats].
// Chaque faute est une SUBSTITUTION UNIQUE et doit faire échouer PAR ASSERTION un contrat de SA cause (r120-contrats.test.mjs).
// Sites couverts par l'aide commune seulement (aucune faute de site) : extraits appariés de scoreboard.mjs (équipe, extras) et slots.mjs (piles).
const L = 'r120-contrats.test.mjs';
export const FAUTES_R120 = [
  // R120-A2 — état jugé sur toute cible admise
  ['R120-A2', 'J→B : autre nom admis laissé sans jugement d’état', 'lib/etats-geyser.mjs', "        if (!admis('java', src.name, tgt.name)) return null;", '        return null;', L],
  ['R120-A2', 'J→B : nom non admis jugé aussi par l’état (double comptage)', 'lib/etats-geyser.mjs', "        if (!admis('java', src.name, tgt.name)) return null;", "        if (false) return null;", L],
  ['R120-A2', 'même fluide sous l’autre nom non rapproché', 'lib/etats-geyser.mjs', 'if (fluide(exp.name) && fluide(exp.name) === fluide(tgt.name)) tgt =', 'if (false) tgt =', L],
  ['R120-A2', 'preuve au nom de la table, pas au nom écrit', 'lib/etats-geyser.mjs', 'observe: tgt.ecrit ? tgt.ecrit + b.slice(tgt.name.length) : b };', 'observe: b };', L],
  ['R120-A2', 'B→J : autre nom admis laissé sans jugement d’état', 'lib/etats-geyser.mjs', "    if (!admis('bedrock', src.name, tgt.name)) return null; // autre bloc", '    return null; // autre bloc', L],
  ['R120-A2', 'B→J : image de la sortie non comparée à la source', 'lib/etats-geyser.mjs', 'return cleBedrock(img.name, img.states, reg, defauts) === cleBedrock(src.name, src.states, reg, defauts) ? { ok: true }', 'return true ? { ok: true }', L],
  // R120-A3 — ordre des moitiés indéterminé
  ['R120-A3', 'ordre indéterminé : toute pile retrouvée non évaluée (avant)', 'families/item_stack.mjs', '  if (dHit?.halfUndetermined || rHit?.halfUndetermined) return indetermine(dHit, rHit);\n', '', L],
  ['R120-A3', 'échec dans UNE disposition tenu pour échec', 'families/item_stack.mjs', 'if (vs.every((v) => v.evaluated && v.status === FAIL))', 'if (vs.some((v) => v.evaluated && v.status === FAIL))', L],
  ['R120-A3', 'une seule disposition considérée', 'families/item_stack.mjs', 'const cands = [h, findStack(V.obs, V.alt, targets, same, e.id, !!e.legacy)]', 'const cands = [h]', L],
  ['R120-A3', 'réussite rendue sous ordre indéterminé', 'families/item_stack.mjs', 'if (vs.every((v) => !v.evaluated)) return vs[0];', "if (vs.every((v) => !v.evaluated || v.status === 'PASS')) return vs[0];", L],
  // R120-A4 — extraits appariés
  ['R120-A4', 'extraits bornés séparément (écart au-delà de la borne invisible)', 'lib/preuve.mjs', '  if (i < n) return [cap(a, n), cap(b, n)];', '  return [cap(a, n), cap(b, n)];', L],
  ['R120-A4', 'livre écrit au retour : extraits non appariés', 'families/item_stack.mjs', "(...capPaire(gameRead(gotC, { cle: comp, root: RANGES[comp] ?? null }) ?? 'absent'", "(...((a, b, n) => [cap(a, n), cap(b, n)])(gameRead(gotC, { cle: comp, root: RANGES[comp] ?? null }) ?? 'absent'", L],
  // R120-A1 — référence Bedrock 1.26.70 (bétons jugés ; clés recalculées non jugées). Site sans faute propre : terrain.mjs etatsBedrock (même liste CLE_B_DERIVEE)
  ['R120-A1', 'version Bedrock de référence revenue à 1.26.40 (constante)', 'lib/registry.mjs', "export const BEDROCK_REFERENCE_VERSION = '1.26.70';", "export const BEDROCK_REFERENCE_VERSION = '1.26.40';", L],
  ['R120-A1', 'clés recalculées (coin, connexions) jugées', 'lib/etats-geyser.mjs', '|${CLE_B_DERIVEE.source}`);', '`);', L],
  ['R120-A1', 'défauts inférés des bétons absents (clé omise jugée en échec)', 'lib/defauts-bedrock.mjs', '{ ...(DEFAUTS_INFERES[b] || {}), ...(ANCIENNE[b]', '{ ...(ANCIENNE[b]', L],
  // R120-P0-1 — un verdict par structure, CRITIQUE (décision du 17/12). Regroupement par début dans evaluate : couvert par r115-lot1 (R115-01), sans faute propre ;
  // classe CRITIQUE : table docs/reference/impact-classes.v1.json (hors tools/, contrôlée par le contrat, sans faute injectable)
  ['R120-P0-1', 'structure amputée comptée comme perdue', 'families/structure.mjs', 'const statut = !echec ? PASS : echec === ev.length && !covered && !nonJugees ? FAIL : PARTIAL;', 'const statut = !echec ? PASS : FAIL;', L],
  ['R120-P0-1', 'pièces non jugées oubliées dans la couverture de la structure', 'families/structure.mjs', 'if (!v?.evaluated) { nonJugees++; notJudged += Number(e.of ?? e.not_judged ?? 0); continue; }', 'if (!v?.evaluated) continue;', L],
  // R120-P1-1 — J04 : perte déclarée = PARTIEL
  ['R120-P1-1', 'décision PARTIEL rendue en échec', 'families/block_entity.mjs', "  if (d.verdict === 'PARTIEL') return r(PARTIAL,", "  if (false) return r(PARTIAL,", L],
  // R120-P1-2 (P1-2, P1-3, P1-4) — approximations de la table GeyserMC
  ['R120-P1-2', 'approximations de la table reprises comme référence', 'lib/etats-geyser.mjs', 'if (approximationTable(name, st.properties || {})) continue;', 'if (false) continue;', L],
  // (R122b) chaîne recalée sur la liste NON_JUGE complétée (P2-C, P2-E) — même faute : suspended_bit et stability_check jugés
  ['R120-P1-2', 'clés constantes de la table jugées', 'lib/etats-geyser.mjs', '|redstone_signal|suspended_bit|stability_check|sculk_sensor_phase', '|redstone_signal|sculk_sensor_phase', L],
  // R120-P2-1 — extraits appariés (enregistrements du monde)
  ['R120-P2-1', 'enregistrement : extraits bornés séparément', 'families/donnees.mjs', '(...capPaire(JSON.stringify(a2), JSON.stringify(b2), 300))', '(cap(JSON.stringify(a2), 300), cap(JSON.stringify(b2), 300))', L],
  // R121 — troisième audit (17/12) : A1 = J04 même critère (table, contrôlée par le contrat, sans faute de site) ; A2 = connexions des murs et clé dérivée au retour ;
  // A3 = pièces NA et volume inconnu. Structures « full » jugées par structure au retour (structure.mjs, java_zone sans amputation) : sans faute propre (monde requis).
  // R121-A1 — J04 : 23 sorties WorldSwitch à perte partielle (troisième audit)
  ['R121-A1', 'sortie à perte partielle (minecart sans tag) remise à OK', 'reference/j04-commandes-decisions.v1.json', '"summon minecraft:minecart 155 65 394": {\n     "verdict": "PARTIEL",', '"summon minecraft:minecart 155 65 394": {\n     "verdict": "OK",', L],
  ['R121-A3', 'pièces NON APPLICABLES comptées en échec', 'families/structure.mjs', 'const ev = vs.filter((v) => v?.evaluated && v.status !== NOT_APPLICABLE);', 'const ev = vs.filter((v) => v?.evaluated);', L],
  ['R121-A3', 'perte totale affirmée malgré des pièces de volume inconnu', 'families/structure.mjs', 'echec === ev.length && !covered && !nonJugees ? FAIL', 'echec === ev.length && !covered ? FAIL', L],
  ['R121-A2', 'connexions des murs jugées', 'lib/etats-geyser.mjs', '|wall_connection_type_(north|south|east|west)|wall_post_bit)$/;', ')$/;', L],
  ['R121-A2', 'clé recalculée jugée au retour Bedrock', 'families/block.mjs', " || (src !== 'java' && cleBDeriveeAuRetour(exp.name, k)));", ');', L], // (R122-C4 : liste élargie, réancrée ; R122c-B10 : clés gardées au chargement exclues, réancrée)
];
