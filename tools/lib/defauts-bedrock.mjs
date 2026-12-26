// MCCB 2026-12 (règle 82, 06/12/2026) : valeur d'une clé d'état Bedrock OMISE = celle que le serveur officiel lui donne
// (docs/reference/bedrock-omitted-defaults-bds.v1.json : 805 blocs relus, aucune clé du registre 1.26.40 sans valeur ; registre 1.26.70 : voir DEFAUTS_INFERES).
// Avant : table « valeur 0 » de Mojang (bedrock-default-states.v1.json), incomplète (906 clés sans défaut → non jugées) et
// fausse pour 5 clés (champignons, lichen lumineux, cadre, bloc de structure). Elle ne sert plus que de repli (2 blocs non
// relus : powered_repeater, unlit_redstone_torch).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const lire = (f) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../../docs/reference/${f}`, import.meta.url)), 'utf8')).defaults;
const ANCIENNE = lire('bedrock-default-states.v1.json');
const BDS = lire('bedrock-omitted-defaults-bds.v1.json');
// R120-A1 (registre Bedrock 1.26.70) : escaliers et dalles de béton, absents du serveur relu (1.26.66.1) — défauts INFÉRÉS de leur
// famille, dont tous les membres relus ont les mêmes (81 escaliers : coin « none », upside_down_bit 0, weirdo_direction 0 ;
// 85 dalles et 77 dalles doubles : vertical_half « bottom »). Non relus au serveur : limite déclarée (KNOWN_LIMITATIONS § 1.11).
const COULEURS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
export const DEFAUTS_INFERES = Object.freeze(Object.fromEntries(COULEURS.flatMap((c) => [
  [`minecraft:${c}_concrete_stairs`, { 'minecraft:corner': 'none', upside_down_bit: 0, weirdo_direction: 0 }],
  [`minecraft:${c}_concrete_slab`, { 'minecraft:vertical_half': 'bottom' }], [`minecraft:${c}_concrete_double_slab`, { 'minecraft:vertical_half': 'bottom' }]])));
export const DEFAUTS_BEDROCK = Object.freeze(Object.fromEntries([...new Set([...Object.keys(ANCIENNE), ...Object.keys(BDS), ...Object.keys(DEFAUTS_INFERES)])].map((b) => [b, { ...(DEFAUTS_INFERES[b] || {}), ...(ANCIENNE[b] || {}), ...(BDS[b] || {}) }])));
