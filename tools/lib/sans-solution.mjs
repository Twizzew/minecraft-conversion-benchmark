// R127 (décision de l'utilisateur, 20 et 22/12/2026) — PERTE SANS SOLUTION : ce que la source porte et qu'AUCUNE donnée du monde cible ne peut porter
// (sans ajouter de pack de comportement) est une erreur réelle pour le joueur, comptée à part : gravité « NORMALE » (table 1.32, classe NORMAL).
// Avant : NON APPLICABLE ou NON ÉVALUÉ, donc absente des comptes.
// Trois règles :
//   1. aller seulement — au retour, un convertisseur peut garder la donnée ailleurs : une perte au retour reste une erreur ordinaire ;
//   2. seulement si quelque chose est VRAIMENT perdu : valeur par défaut, vide ou recalculée par le jeu = rien de perdu, le verdict ne change pas ;
//   3. une perte par sujet (son aspect principal) : un bloc absent n'est pas recompté pour son état, son texte et ses drapeaux.
// Le critère ne lit que la source et la règle, jamais le nom du convertisseur ni sa sortie : même verdict pour tous.
import fs from 'node:fs';
const SINISTRE = new Set(['minecraft:rarity', 'minecraft:tooltip_display']);
import { r, PASS, ADAPTED, PARTIAL, FAIL, NOT_APPLICABLE } from './status.mjs';
import { bordureSansLimite, elementsDe, CATEGORIES_ELEMENTS } from './donnees-java.mjs';
import { ENCHANT_JAVA_SEUL, COMPOSANTS_SANS_PORTEUR, sinistreJava } from './details-objet.mjs';
const lire = (f) => JSON.parse(fs.readFileSync(new URL(`../../docs/reference/${f}`, import.meta.url), 'utf8'));
let _defauts = null;
const defauts = () => (_defauts ||= { java: lire('java-gamerule-defaults.v1.json').defaults, bedrock: lire('bedrock-bds-refs.v1.json').gamerule_defaults });

const json = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch { return undefined; } };
/** Au moins une valeur dans la donnée (listes et composés vides = rien). */
const porte = (v) => (Array.isArray(v) ? v.some(porte) : v && typeof v === 'object' ? Object.values(v).some(porte) : v !== undefined && v !== null && v !== '');
const regleChangee = (ed) => (s) => { const k = String(s.locator.key).replace(/^gamerule:/, ''), d = defauts()[ed][k]; return d !== undefined && Number(s.expected.value) !== Number(d); };

/** Donnée de monde propre à Java : perdue si elle porte un contenu que le jeu utilise (ni compteur, ni graine, ni doublon d'un autre sujet). */
function donneeJava(s) {
  const k = String(s.locator.key), v = s.expected.value;
  if (k === 'etat:difficulte_verrouillee') return v === true;
  if (k === 'etat:orientation_apparition') return !!(Number(v?.yaw) || Number(v?.pitch));
  if (k === 'java_only:datapack_files') return Object.values(json(v) || {}).some((p) => p.actif !== false && p.effet !== 'vide');
  const c = k.replace(/^java_only:/, '');
  if (c === 'random_sequences') return false; // tirages au sort : aucune valeur attendue par le joueur
  if (k.startsWith('java_only:') && CATEGORIES_ELEMENTS[c]) return elementsDe(c, v) > 0;
  if (/^java_only:saved:.*\/raids\.dat$/.test(k)) return elementsDe('raids', v) > 0;
  if (k.startsWith('java_only:saved:')) return porte(json(v)?.contents ?? json(v));
  return false; // liste des packs (dite par datapack_files), marchand ambulant (compte à rebours), horloges des dimensions, listes d'ajouts
}
export function composantSansPorteur(nom, valeur, tous = {}) {
  if (SINISTRE.has(nom) && sinistreJava(tous)) return false; // (R128-16) bannière sinistre : gardée entière par `Type` 1
  if (nom === 'minecraft:enchantments' || nom === 'minecraft:stored_enchantments') { const l = Object.keys(json(valeur)?.levels ?? json(valeur) ?? {}); return l.length > 0 && l.every((e) => ENCHANT_JAVA_SEUL.has(e.replace(/^minecraft:/, ''))); }
  return COMPOSANTS_SANS_PORTEUR.has(nom);
}
/** Règles et motifs concernés → la source porte-t-elle vraiment quelque chose ? */
const oui = () => true;
const REGLES = [
  [/^(block|entity|item_stack)\.identity\.(edition-only|above-bedrock-nether-height)$/, oui],
  [/^item_stack\.component:[^ ]+\.edition-only$/, (s) => !String(s.aspects?.identity?.direct || '').startsWith('NA:')],
  [/^block\.waterlog\.b2j\.java-block-not-waterloggable$/, oui],
  [/^block_entity\.presence\.bedrock-has-no-custom-dimension$/, oui],
  [/^block_entity\.sign_text\.dynamic-text-without-bedrock-carrier$/, oui],
  [/^block_entity\.command\.(j04-no-adaptation-possible|declared-no-equivalent)$/, (s) => !!String(s.expected.command?.text || '').trim()],
  [/^custom_dimension\.bedrock-has-no-custom-dimension$/, (s, a) => a === 'blocks' && Number(s.expected.non_air_sections) > 0],
  [/^player\.stats\./, (s) => Number(s.expected.stats?.entrees) > 0],
  [/^player\.advancements\./, (s) => Number(s.expected.advancements?.entrees) > 0],
  [/^scoreboard\.(criteria-without-counterpart)$/, (s, a) => a === 'presence' || s.locator.kind === 'score'],
  [/^scoreboard\.teams-without-bedrock-counterpart$/, oui],
  [/^scoreboard\.score-format-without-bedrock-counterpart$/, (s) => porte(json(s.expected.sem))],
  [/^world\.bedrock-has-no-world-border$/, (s) => !bordureSansLimite(s.expected.value)],
  [/^world\.bedrock-has-no-custom-dimension$/, (s) => s.locator.key === 'world_border' && !bordureSansLimite(s.expected.value)],
  [/^world\.java-only-gamerule$/, regleChangee('java')],
  [/^world\.bedrock-only-gamerule$/, regleChangee('bedrock')],
  [/^world\.(java-generator-without-bedrock-counterpart|generator\.noise\.java-non-standard-generator-without-bedrock-counterpart|generator\.flat-biome\.java-biome-without-bedrock-counterpart|spawn\.bedrock-world-spawn-is-overworld-only)$/, oui],
  [/^world\.bedrock-stores-no-generator-for-this-dimension$/, (s) => s.expected.value?.standard === false],
  [/^world\.java-only-world-data$/, donneeJava],
  [/^item_stack\.detail\.|\.no-carrier-in-the-other-edition$/, oui],
  // Non évalués dont le motif EST l'absence d'équivalent (une transposabilité indéterminée reste non évaluée)
  [/^command-(removed|refused)-no-equivalent-in-target-edition$/, oui],
  [/^command-calls-function-absent-from-target$/, oui], // (R127-13) recopiée ou vidée : la même perte
  [/^bedrock-setting-without-java-counterpart-rule$/, (s) => (s.locator.key === 'etat:experiences' ? s.expected.value?.length > 0 : s.locator.key === 'etat:packs' && Object.values(s.expected.value || {}).some((p) => p.actif))],
  [/^biome-without-bedrock-carrier$/, oui],
  [/^block-state-without-carrier-in-target-edition$/, oui], // (R128-29)
  [/^no-mccb-v1\.1-rule-for-this-property$/, (s, a) => s.family === 'item_stack' && a.startsWith('component:') && !String(s.aspects?.identity?.direct || '').startsWith('NA:') && composantSansPorteur(a.slice(10), s.expected?.components?.[a.slice(10)], s.expected?.components)], // (R128)
];
// Commande J04 dont la perte déclarée tient à la grammaire de Bedrock (tools/reference/j04-commandes-decisions.v1.json) : critère `trigger` absent.
// (R127-19) `give` sans nom ni enchantement n'y est plus (172, 173, 185) : un modèle de structure les garde, mesuré en jeu. CMD-J-348, 349 et 386 n'y sont PAS : la traduction invoque sans fin, dégât évitable en vidant le bloc.
const J04_SANS_SOLUTION = new Set(['CMD-J-095']);

/** Le verdict de l'aller, ou le même devenu une perte « sans solution ». */
export function sansSolution(sujet, aspect, v) {
  if (!v) return v;
  const e = v.evidence || {}, avec = (statut, regle, plus) => { const x = r(statut, regle, { ...e, sans_solution: true, ...plus }); return x; };
  if (v.evaluated && (v.status === FAIL || v.status === PARTIAL)) {
    // (R127-19) une donnée qu'un modèle rangé dans le monde sait garder (lib/modele-commande.mjs) n'est pas « sans solution » : perte ordinaire
    if (((v.rule === 'block_entity.command.j04-reviewed-partial' || v.rule === 'block_entity.command.data-lost') && !e.donnees_recuperables?.length) || (v.rule === 'block_entity.command.j04-reviewed' && J04_SANS_SOLUTION.has(e.case))) return avec(v.status, v.rule);
    return v;
  }
  // R127-9 (décision du 22/12/2026) : seul un pack ajouté porte un `text_display` ; ne pas en ajouter n'est compté à personne (lib/texte-flottant.mjs).
  // (R127-23) même décision pour la commande qui invoque un `text_display` : perdue, elle n'est comptée à personne.
  if (sujet.expected?.id === 'minecraft:text_display' || /(^|\brun )\/?summon (minecraft:)?text_display\b/.test(sujet.expected?.command?.text || '')) return v;
  const cle = v.evaluated ? v.rule : v.reason;
  if (!v.evaluated || v.status === NOT_APPLICABLE) for (const [re, perdu] of REGLES) if (re.test(cle)) return perdu(sujet, aspect) ? avec(FAIL, `sans-solution.${cle}`) : v;
  // Une PARTIE du sujet n'a pas de porteur (données d'un générateur, eau d'une porte, biome…) : le reste gardé ne l'efface pas.
  if (Number(e.sans_porteur_count) > 0 && (!v.evaluated || [PASS, ADAPTED].includes(v.status))) return avec(PARTIAL, `sans-solution.${cle}`);
  return v;
}
