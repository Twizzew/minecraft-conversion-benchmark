// R128-82 — comportements d'une créature Bedrock perdus à l'aller Java → Bedrock. Le jeu ne garde d'une entité sauvegardée que les groupes de composants
// nommés dans `definitions` et ne repose jamais ceux de la naissance (serveur officiel 1.26.70.3 : tatou sans `adult` ni `unrolled` = 0,2 bloc parcouru en une
// minute, témoin né sur place 26 ; happy ghast 0 contre 171 ; docs/reference/bedrock-comportements-r128-1.26.70.txt). Référence tirée des définitions
// officielles par tools/reference/build-comportements-bds.mjs.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const REF = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/bedrock-comportements-bds.v1.json', import.meta.url)), 'utf8')).types;
/** Groupes actifs, sans espace de noms : `+g` ajoute, `-g` retire, dans l'ordre ; `definitions` absent = aucun groupe (mesuré : pillard). */
export function groupes(definitions) {
  const a = new Set(); for (const x of Array.isArray(definitions) ? definitions.map(String) : []) { const g = x.slice(1).replace(/^minecraft:/, ''); if (x[0] === '+') a.add(g); else if (x[0] === '-') a.delete(g); } a.delete(''); return a;
}
// sans effet sur une créature que Java fige (`NoAI`) : elle ne bouge, ne vise ni ne se reproduit
const IA = /^(behavior\.|navigation\.|movement\.)|^(scheduler|timer|environment_sensor|entity_sensor|on_target_acquired|shooter|area_attack|breedable|ageable|shareables|dweller)$/;
// repris seul par le jeu au chargement (capteur du composant de base : `upgrade_to_1_21_130`), revu sur le serveur
const REPARE = { 'minecraft:zombie_horse': ['horse_tamed', 'horse_can_be_leashed'] };
/** Composants qui manquent à la créature pour valoir au moins UNE naissance du même type et du même âge (la plus proche) ; null : type hors de la référence. */
export function comportementsPerdus(id, d, fige = false) {
  const ref = REF[id]; if (!ref) return null; const G = groupes(d.definitions), petit = [...G].some((g) => /(^|_)baby$/.test(g)); if (petit && d.IsBaby !== undefined && Number(d.IsBaby) === 0) return null; // âge contradictoire : le jeu le corrige (nautile, revu sur le serveur)
  const bebe = d.IsBaby !== undefined ? Number(d.IsBaby) === 1 : petit, age = ref[bebe ? 'bebe' : 'adulte']; if (!age) return null;
  // golem ciré : le jeu lui retire exprès ses deux groupes d'oxydation (`wax_on`)
  if (id === 'minecraft:copper_golem' && Number(d.properties?.['minecraft:is_waxed'] ?? 0)) return null;
  for (const g of REPARE[id] || []) G.add(g);
  const manque = (c) => { const { par, etat = [] } = age.composants[c]; return !(fige && IA.test(c)) && !par.some((g) => G.has(g)) && !etat.some((g) => G.has(g)); };
  return age.naissances.map((n) => n.filter(manque)).reduce((a, b) => (b.length < a.length ? b : a));
}
/** Groupes d'un état ultérieur à la naissance (apprivoisé, en colère, minuteur…) actifs dans la sortie. */
export const groupesDEtat = (id, definitions) => { const e = REF[id]?.etats; return e ? [...groupes(definitions)].filter((g) => e.includes(g)).sort() : []; };
