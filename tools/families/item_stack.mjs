// Family "item_stack": one item stack stored in a container block entity.
// docs/fixture-rules.md §3.3 — one assertion per stored component.
import { cap, capPaire, valeursDe } from '../lib/preuve.mjs';
import { equivalents } from '../lib/identity.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { allBlockEntities } from './block_entity.mjs';
import { r, notEvaluated, PASS, ADAPTED, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { bedrockRegistry } from '../lib/registry.mjs';
import { chestPair, containerAsShown } from '../lib/chest-pairs.mjs';
import { directSlot } from '../lib/slots.mjs';
import { gameRead, numberOf, livreProjete } from '../lib/nbt.mjs';
import { detailsDe, comparerDetail, detailsAjoutes, ajoutsIncertains, preuveDetail, VIDES_NEUTRES, nomObjetJava } from '../lib/details-objet.mjs';
import { tablesCartes } from '../lib/cartes.mjs';
import { PORTEURS_OBJET } from '../lib/porteurs-objet.mjs'; // (R128-53)

const RANGES = { 'minecraft:container': 'list:java-container-entry', 'minecraft:bundle_contents': 'list:java-item', 'minecraft:charged_projectiles': 'list:java-item' }; // (R128-52)
// Rule 40 (audit 2026-09-25): a Bedrock item stored under a LEGACY name that the current
// Bedrock registry no longer has (`planks`, `sapling`, `red_flower`…, the variant sitting in
// the item's `Block`). The game renames it when it reads it; MCCB has no neutral table of
// those renames — the same situation as legacy palette entries (rule 26). Its identity (and
// aux, tag) is NOT_EVALUATED at both levels; its COUNT is still judged on the stack found in
// the same slot, whatever name that stack carries.
// R122d-A0 (audit n° 7) : livre écrit — vrai si les deux lectures du composant (forme canonique de gameRead) ne diffèrent QUE par `resolved` et
// qu'aucune page ne porte de composant résoluble (`selector`, `score`, `nbt`), seul cas où le drapeau change ce que le joueur lit.
const PAGE_RESOLUBLE = /"(selector|score|nbt)":/;
export function livreSeulResolved(lu, attendu) {
  if (typeof lu !== 'string' || typeof attendu !== 'string' || lu === attendu || PAGE_RESOLUBLE.test(lu) || PAGE_RESOLUBLE.test(attendu)) return false;
  const sans = (t) => { const x = JSON.parse(t); if (!Array.isArray(x) || x[0] !== 'c' || !x[1] || typeof x[1] !== 'object') return t; const o = { ...x[1] }; delete o.resolved; return JSON.stringify(['c', o]); };
  try { return sans(lu) === sans(attendu); } catch { return false; }
}

export const LEGACY_ITEM = 'legacy-bedrock-item-no-upgrade-reference';
export const isLegacyBedrockItem = (id) => !!id && !bedrockRegistry().items.has(id) && !bedrockRegistry().blocks.has(id);
// Table 1.10 (07/11/2026, tri des majeures d'UMT) : même cas quand le NOM est encore connu mais que
// le `Block` de la pile porte un état que le bloc actuel n'a plus (ex. R01 : `minecraft:stone`
// + `Block {stone_type: granite}`, ancienne écriture du granite, Damage 0). Le jeu met ce bloc à
// jour au chargement (règle 26, côté blocs) ; MCCB n'a pas de table neutre de ces mises à jour :
// identité, aux et tag ne sont pas jugés, le nombre l'est toujours dans la même case.
export const isLegacyBedrockBlockEntry = (b) => {
  if (!b?.name) return false;
  const reg = bedrockRegistry();
  // prudence : seul un bloc CONNU portant un état disparu compte ; un nom inconnu reste à la règle 40
  if (!reg.blocks.has(b.name)) return false;
  const keys = reg.blockStateKeys.get(b.name) || [];
  return b.stateKeys.some((k) => !keys.includes(k));
};

// Table de gravité 1.4 : un tag qui ne diffère QUE par des champs sans effet en jeu
// (lib/slots.mjs TECHNICAL_ITEM_PATH : WasPickedUp, wasJustBrewed) — compté, classé TECHNICAL.
function tagSeulementTechnique(expSem, gotTag, { aux, id, gotSem } = {}) {
  let e; try { e = JSON.parse(expSem); } catch { return {}; }
  if (!e || typeof e !== 'object' || Array.isArray(e)) return {};
  const reste = normePile({ Name: id, Damage: aux, tag: { ...e, Potion: undefined } }).tag; // (F19) seuls les champs techniques du tag d'une pile
  const gotVide = !gotTag || gameRead(gotTag, { root: 'bedrock-item-tag' }) === gameRead('{}', { root: 'bedrock-item-tag' });
  if (reste === undefined && gotVide && JSON.stringify(e) !== '{}') return { technical_only: true, differs: Object.keys(e) };
  // Table 1.6 : mêmes données une fois retirés, à toute profondeur (boîte, sac), les champs sans
  // information : voir `normePile`. La comparaison porte sur le tag lu des deux côtés.
  let g = {}; try { g = gotSem ? JSON.parse(gotSem) : {}; } catch { return {}; }
  const canon = (x) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
  const nA = normePile({ Name: id, Damage: aux, tag: e }), nB = normePile({ Name: id, Damage: aux, tag: g });
  return canon(nA) === canon(nB) ? { technical_only: true, differs: ['tag:equal-once-normalized'] } : {};
}
// Numéro de potion Bedrock → nom Java du champ `tag.Potion` que portent des potions de ce vieux monde
// (table de la potion : BDS `potion.*` et `POTION_J2B` du moteur ne sont pas lus ; liste propre au script).
// Le champ redit l'aux, qui reste identique : la même potion, avec ou sans lui.
const POTION_PAR_AUX = ['water', 'mundane', 'mundane', 'thick', 'awkward', 'night_vision', 'long_night_vision', 'invisibility', 'long_invisibility', 'leaping', 'long_leaping', 'strong_leaping', 'fire_resistance', 'long_fire_resistance', 'swiftness', 'long_swiftness', 'strong_swiftness', 'slowness', 'long_slowness', 'water_breathing', 'long_water_breathing', 'healing', 'strong_healing', 'harming', 'strong_harming', 'poison', 'long_poison', 'strong_poison', 'regeneration', 'long_regeneration', 'strong_regeneration', 'strength', 'long_strength', 'strong_strength', 'weakness', 'long_weakness', null, 'turtle_master', 'long_turtle_master', 'strong_turtle_master', 'slow_falling', 'long_slow_falling', 'strong_slowness', 'wind_charged', 'weaving', 'oozing', 'infested'];
// Pile (ou tag) : sans `Block` dérivé du nom, `WasPickedUp`, `wasJustBrewed`, `Potion` qui redit l'aux,
// `Type` 0 de bannière, `Damage`/`RepairCost` à 0, cases vides ; un tag vide vaut absent.
// 10/11/2026 (R01, boîte sans couleur) : ancienne pierre collective (`stone` + `Block.states.stone_type`) — le
// jeu la relit sous son nom actuel (`stone_type:andesite` → `andesite`) : le même objet.
const PIERRE_PAR_TYPE = { granite: 'granite', granite_smooth: 'polished_granite', diorite: 'diorite', diorite_smooth: 'polished_diorite',
  andesite: 'andesite', andesite_smooth: 'polished_andesite' };
// Rapport F/G (F19) : la normalisation suit la STRUCTURE d'une pile — champs de la pile, champs de son `tag`, piles rangées aux
// seuls chemins connus (`tag.Items`, `tag.storage_item_component_content`, `tag.chargedItem`). Toute autre donnée est gardée telle
// quelle : avant, `Block`, `WasPickedUp`, les entrées `Count: 0` / `Name: \"\"` étaient retirés à n'importe quelle profondeur
// (`{custom:{Block:"important"}}` ≡ `{custom:{}}` → perte réelle déclassée « technique »).
const PILES_RANGEES = ['Items', 'storage_item_component_content'];
export function normePile(x) {
  if (Array.isArray(x)) return x.map(normePile).filter((o) => !(o && typeof o === 'object' && (o.Count === 0 || o.Name === '')));
  if (!x || typeof x !== 'object') return x;
  if (x.Name === 'minecraft:stone' && PIERRE_PAR_TYPE[x.Block?.states?.stone_type]) x = { ...x, Name: `minecraft:${PIERRE_PAR_TYPE[x.Block.states.stone_type]}` };
  const o = { ...x }; delete o.WasPickedUp; delete o.Block;
  if (o.tag && typeof o.tag === 'object' && !Array.isArray(o.tag)) {
    const t = o.tag = { ...o.tag };
    delete t.wasJustBrewed;
    for (const k of PILES_RANGEES) if (Array.isArray(t[k])) t[k] = normePile(t[k]);
    if (t.chargedItem && typeof t.chargedItem === 'object') t.chargedItem = normePile(t.chargedItem);
    if (typeof t.Potion === 'string' && POTION_PAR_AUX[Number(o.Damage ?? 0)] === t.Potion.replace('minecraft:', '')) delete t.Potion;
    if (t.Potion === undefined) delete t.Potion;
    if (/banner$|^minecraft:shield$/.test(o.Name || '') && Number(t.Type ?? 0) === 0) delete t.Type;
    for (const c of ['Damage', 'RepairCost']) if (Number(t[c] ?? 1) === 0) delete t[c];
    if (Array.isArray(t.Items) && !t.Items.length) delete t.Items;
    if (!Object.keys(t).length) delete o.tag;
  }
  return o;
}

// Components (Java name) with an MCCB v1.1 cross-edition rule, and how each edition
// stores them (see lib/facts.mjs). Every other component: direct NOT_EVALUATED.
const JAVA_DEFAULT_ZERO = new Set(['minecraft:repair_cost', 'minecraft:damage']);
export const COMPONENT_RULES = {
  'minecraft:custom_name': (f) => f.text?.custom_name,
  'minecraft:lore': (f) => f.text?.lore,
  'minecraft:damage': (f) => f.damage,
  'minecraft:unbreakable': (f) => f.unbreakable,
  'minecraft:repair_cost': (f) => f.repair_cost,
  'minecraft:trim': (f) => f.trim,
  'minecraft:dyed_color': (f) => (f.dyed_color === undefined ? undefined : Number(f.dyed_color) & 0xffffff),
  'minecraft:written_book_content': (f) => f.written_book && { title: f.written_book.title, author: f.written_book.author, pages: f.written_book.pages },
  'minecraft:writable_book_content': (f) => f.writable_book && { pages: f.writable_book.pages },
};
// Bedrock item-tag keys and the Java component they correspond to (same rules).
const BEDROCK_KEY_TO_COMPONENT = [
  ['custom_name', 'minecraft:custom_name', (f) => !!f.text?.custom_name],
  ['lore', 'minecraft:lore', (f) => f.text?.lore !== undefined],
  ['damage', 'minecraft:damage', (f) => f.damage !== undefined && f.damage !== 0],
  ['unbreakable', 'minecraft:unbreakable', (f) => f.unbreakable],
  ['repair_cost', 'minecraft:repair_cost', (f) => f.repair_cost !== undefined],
  ['trim', 'minecraft:trim', (f) => f.trim !== undefined],
  ['dyed_color', 'minecraft:dyed_color', (f) => f.dyed_color !== undefined],
  ['written_book', 'minecraft:written_book_content', (f) => f.written_book !== undefined],
  ['writable_book', 'minecraft:writable_book_content', (f) => f.writable_book !== undefined],
];

// Lot 1 (08/11/2026) : DÉTAILS jugés à l'aller (lib/details-objet.mjs) — enchantements, potions et
// flèches à effet, contenu d'une boîte ou d'un sac, projectiles chargés, motifs, couleur de base,
// feux d'artifice, cor, bouteille sinistre, couleur d'un lit ou d'une bannière. Code `DETAIL`.
// Java : le composant existait déjà comme aspect (aller non jugé) ; Bedrock : l'aspect est ajouté,
// son retour est déjà jugé par l'aspect `tag` / `aux` / `identity` (pas compté deux fois).
const DEJA_JUGE = new Set(Object.keys(COMPONENT_RULES));
// pertes sans porteur contenues dans un composant par ailleurs jugé : ajoutées à la preuve de ce composant (R128-15, R128-22)
const DANS_UN_AUTRE = { 'mccb:enchantement_java_seul': /:(stored_)?enchantments$/, 'mccb:couleur_libre': /:firework(s|_explosion)$/ };
const perteInterne = (k, d) => { const l = Object.keys(DANS_UN_AUTRE).filter((x) => DANS_UN_AUTRE[x].test(k) && d[x]).map((x) => d[x].incompatible); return l.length ? { sans_porteur_count: l.length, sans_porteur: l } : {}; };
export const RETOUR_DEJA_JUGE = 'roundtrip-judged-by-tag-aux-or-identity';
export { VIDES_NEUTRES };
export function pileAttendue(ed, e) {
  if (ed === 'java') return { id: e.id, count: e.count, components: Object.fromEntries(Object.entries(e.components_sem || {}).map(([k, v]) => { try { return [k, JSON.parse(v)]; } catch { return [k, v]; } })) };
  let tag = {}; try { tag = e.tag_sem ? JSON.parse(e.tag_sem) : {}; } catch { /* tag illisible : aucun détail */ }
  return { Name: e.id, Count: e.count, Damage: e.aux ?? 0, tag };
}
/** Ajoute / active les aspects de détail d'un sujet item_stack (registre dérivé et énumération). */
export function aspectsDetails(ed, s) {
  const d = detailsDe(ed, pileAttendue(ed, s.expected));
  const id = s.aspects.identity?.direct || '';
  const code = /^(NE|NA):/.test(id) ? id : 'DETAIL';
  let n = 0;
  for (const k of Object.keys(d)) {
    const a = `component:${k}`;
    if (DEJA_JUGE.has(k) || k === 'mccb:sans_regle' || DANS_UN_AUTRE[k]) continue; // (chaque composant sans règle a déjà son aspect NE au premier niveau)
    if (s.aspects[a]) { if (String(s.aspects[a].direct).startsWith(`NE:${REASON.NO_RULE}`)) { s.aspects[a].direct = code; n++; } continue; }
    s.aspects[a] = { direct: code, roundtrip: `NE:${RETOUR_DEJA_JUGE}` }; n++;
  }
  return n;
}

export async function enumerate(ctx) {
  const ed = ctx.source.edition;
  const bes = await allBlockEntities(ed, ctx.source.world);
  const out = [];
  for (const be of bes) {
    // Rule 49 (v1.3, F12): the half of a double chest the player sees first (source edition).
    const pair = (be.facts.items || []).length ? await chestPair(ed, ctx.source.world, be.dim, be.pos) : null;
    // R116 (lot A, N04/U07) : un emplacement PHYSIQUE porte au plus une pile. Deux entrées au même emplacement : la priorité native n'est pas établie —
    // leurs sujets restent (univers complet) mais NON JUGÉS ; avant, une seule pile de la sortie satisfaisait les deux.
    const parCase = new Map(); for (const { slot } of be.facts.items || []) if (slot !== null && slot !== undefined) parCase.set(slot, (parCase.get(slot) || 0) + 1);
    for (const { slot, item } of be.facts.items || []) {
      const eq = equivalents('item', ed, item.id);
      const aspects = {
        identity: { direct: eq.status === 'equivalent' ? 'EQUIV' : eq.status === 'edition_only' ? 'NA:edition-only' : `NE:${REASON.NO_IDENTITY_REFERENCE}`, roundtrip: 'EQUAL' },
        count: { direct: eq.status === 'edition_only' ? 'NA:edition-only' : 'EQUAL', roundtrip: 'EQUAL' },
      };
      const expected = { id: item.id, count: item.count, targets: eq.targets, container: be.facts.id };
      if (pair && slot !== null && slot !== undefined) { expected.pair_half = pair.half; if (pair.partner) expected.pair_with = pair.partner; }
      if (ed === 'java') {
        expected.components = item.components; expected.components_sem = item.components_sem;
        expected.ruled = {};
        for (const name of Object.keys(item.components)) {
          const rule = COMPONENT_RULES[name];
          // audit r114 (I29) ; mission 13/12 (K07) : seul le champ dynamique est sans porteur (avant : un champ dynamique neutralisait les trois)
          const dyn = item.text?.dynamique && (item.text.champs_dynamiques || ['custom_name', 'lore', 'pages']).includes({ 'minecraft:custom_name': 'custom_name', 'minecraft:lore': 'lore', 'minecraft:written_book_content': 'pages' }[name]);
          aspects[`component:${name}`] = { direct: eq.status === 'edition_only' ? 'NA:edition-only' : dyn ? 'NA:dynamic-text-without-bedrock-carrier' : rule ? 'RULE' : `NE:${REASON.NO_RULE}`, roundtrip: 'EQUAL' };
          if (rule) expected.ruled[name] = rule(item);
        }
      } else {
        expected.aux = item.aux; expected.tag = item.tag; expected.tag_sem = item.tag_sem; expected.block = item.block; expected.ruled = {};
        for (const [key, comp, present] of BEDROCK_KEY_TO_COMPONENT) {
          if (!present(item)) continue;
          aspects[`component:${comp}`] = { direct: eq.status === 'edition_only' ? 'NA:edition-only' : 'RULE', roundtrip: 'EQUAL' };
          expected.ruled[comp] = COMPONENT_RULES[comp](item);
        }
        if (item.tag) aspects.tag = { direct: `NE:${REASON.NO_RULE}`, roundtrip: 'EQUAL' };
        if (item.aux) aspects.aux = { direct: `NE:${REASON.NO_RULE}`, roundtrip: 'EQUAL' };
        if (isLegacyBedrockItem(item.id) || isLegacyBedrockBlockEntry(item.blockEntry)) {
          expected.legacy = true;
          for (const k of ['identity', 'aux', 'tag']) if (aspects[k]) { aspects[k].direct = `NE:${LEGACY_ITEM}`; aspects[k].roundtrip = `NE:${LEGACY_ITEM}`; }
        }
      }
      aspectsDetails(ed, { expected, aspects });
      const carte = detailsDe(ed, pileAttendue(ed, expected))['minecraft:map_id'];
      if (carte) expected.carte_existe = carteExiste(ed, ctx.source.world, carte);
      if (be.contradictoire) for (const k of Object.keys(aspects)) aspects[k] = { direct: 'NE:source-duplicate-block-entities', roundtrip: 'NE:source-duplicate-block-entities' }; // (G08)
      else if (parCase.get(slot) > 1) for (const k of Object.keys(aspects)) aspects[k] = { direct: 'NE:source-slot-holds-several-stacks', roundtrip: 'NE:source-slot-holds-several-stacks' };
      out.push({ family: 'item_stack', locator: { dim: be.dim, pos: be.pos, slot }, expected, aspects });
    }
  }
  return out;
}

// Rule 53 (v1.3 closure): the stack is looked for in ITS position only — the source slot (round
// trip) or the slot holding the same role in the target edition (direct, lib/slots.mjs). The
// v1.3 freeze also accepted the same item found in any other slot ("found in slot N"); a
// stack in another slot is not the same container state. Where it was found is kept as
// evidence. A source slot with no counterpart (null) or unknown is never a PASS.
// Contre-audit r114 (A08) : les deux moitiés d'un coffre double sont montrées dans un ordre OU dans l'autre — une décision par
// COFFRE (`permute`, prise une fois sur toutes ses piles), plus une décision par pile. Avant, la quantité était lue sur la pile de
// la case et les détails sur sa jumelle de l'autre moitié : un coffre « 1 A, 2 B » rendu « 1 B, 2 A » passait pour conservé, et
// une même pile miroir pouvait servir deux sujets. Ici la pile jugée est UNE seule (case, ou case miroir si le coffre est
// permuté) pour l'identité, la quantité et tous les détails.
const miroirDe = (slot) => (slot >= 27 ? slot - 27 : slot + 27);
function findStack(obs, slot, targets, sameEdition, expId, legacy = false, permute = false) {
  const items = obs?.facts?.items || [];
  if (slot === null || slot === undefined) return { unknownSlot: true };
  // R116 (N04) : plusieurs piles DIFFÉRENTES au même emplacement de la sortie — laquelle le jeu garde n'est pas établi : jamais la première
  { const ici = items.filter((x) => x.slot === slot); if (ici.length > 1 && ici.some((x) => JSON.stringify(x.item) !== JSON.stringify(ici[0].item))) return { slotAmbigu: ici.length }; }
  const at = items.find((x) => x.slot === slot);
  // Legacy source name (rule 40): any stack in the same slot is the one to count.
  if (legacy && at && !permute) return { item: at.item, slot };
  const ok = (it) => (sameEdition ? it.id === expId : (targets || []).includes(it.id));
  if (!permute && at && ok(at.item)) return { item: at.item, slot };
  // coffre permuté : la pile de la case MIROIR est la seule jugée (identité, quantité, détails) ; trouvée et du même objet, c'est
  // l'inversion des moitiés (règle 49, classée à part par la table de gravité), sinon une perte ordinaire.
  const miroir = permute && slot >= 0 ? items.find((x) => x.slot === miroirDe(slot)) : null;
  if (miroir && (legacy || ok(miroir.item))) return { item: at?.item, slot, ...(at ? { wrong: true } : { missing: true }), where: { found_in_slot: miroir.slot, expected_slot: slot, cause: 'double-chest-halves-shown-in-other-order' }, alt: miroir.item };
  // ailleurs (preuve seulement) : pile du même objet dans une autre case — déplacée, pas l'inversion du coffre
  const elsewhere = items.find((x) => x.slot !== slot && ok(x.item));
  const where = elsewhere ? { found_in_slot: elsewhere.slot, expected_slot: slot } : {};
  return at ? { item: at.item, slot, wrong: true, where } : { missing: true, where };
}

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// R123-FP10 : abeilles d'une ruche-objet — BeehiveBlockEntity$BeeData.tick (jar 26.3) : l'abeille sort au premier tick où `ticks_in_hive` (avant
// incrément) dépasse `min_ticks_in_hive` ; seul le temps RESTANT max(0, min − ticks) décide. Mêmes abeilles (entity_data identiques, même ordre) et même
// temps restant = mêmes abeilles (avant : minuteurs comparés bruts, MAJEUR — 10/3 et 7/0 sont la même sortie dans 8 ticks).
export function abeillesEquivalentes(a, b) {
  let x, y; try { x = JSON.parse(a); y = JSON.parse(b); } catch { return false; }
  const liste = (v) => (Array.isArray(v) && v[0] === 'l' && Array.isArray(v[1]) ? v[1] : null), lx = liste(x), ly = liste(y);
  if (!lx || !ly || lx.length !== ly.length) return false;
  const reste = (o) => { const n = (k) => Number(o?.[k]?.[1] ?? 0); return Math.max(0, n('min_ticks_in_hive') - n('ticks_in_hive')); };
  return lx.every((p, i) => { const q = ly[i]; if (p?.[0] !== 'c' || q?.[0] !== 'c') return false; const { min_ticks_in_hive: m1, ticks_in_hive: t1, ...r1 } = p[1]; const { min_ticks_in_hive: m2, ticks_in_hive: t2, ...r2 } = q[1]; return JSON.stringify(r1) === JSON.stringify(r2) && reste(p[1]) === reste(q[1]); });
}
const memeComposant = (comp, got, e) => eq(got, e.ruled?.[comp]) || (JAVA_DEFAULT_ZERO.has(comp) && Number(e.ruled?.[comp] ?? 0) === 0 && Number(got ?? 0) === 0);
// (A08) au retour, un détail de la pile miroir d'un coffre permuté est comparé sur CETTE pile (composant Java, tag / aux Bedrock).
function memeSurMiroir(aspect, alt, e, srcEd) {
  if (aspect.startsWith('component:') && srcEd === 'java') { const c = aspect.slice(10); return gameRead(alt.components?.[c], { cle: c }) === gameRead(e.components?.[c], { cle: c }); }
  if (aspect.startsWith('component:')) { const c = aspect.slice(10); return eq(COMPONENT_RULES[c]?.(alt), e.ruled?.[c]); }
  if (aspect === 'tag') return gameRead(alt.tag, { root: 'bedrock-item-tag' }) === gameRead(e.tag, { root: 'bedrock-item-tag' });
  if (aspect === 'aux') return alt.aux === e.aux;
  return true;
}
export function carteExiste(edition, world, ref) {
  const id = String(ref).replace(/^carte:/, '');
  if (edition === 'bedrock') return !!world.named?.has(`map_${id}`);
  return fs.existsSync(path.join(world.root, 'data', 'minecraft', 'maps', `${id}.dat`)) || fs.existsSync(path.join(world.root, 'data', `map_${id}.dat`)) || fs.existsSync(path.join(world.root, 'data', `${id}.dat`)); // (mêmes dispositions que JavaWorld.cartes)
}

/**
 * Rapport F/G (G01) : identité canonique d'un CONTENEUR — un coffre double est UN conteneur de 54 cases : ses deux moitiés ont la même
 * clé (la plus petite des deux positions). Avant, la clé était celle d'UNE moitié : la première moitié pouvait être jugée
 * « inversée » et la seconde « normale », et une même pile de la sortie servir aux deux.
 */
export function cleConteneur(s) {
  const a = (s.locator.pos || []).join(','), b = s.expected?.pair_with?.join(',');
  return `${s.locator.dim}|${b && b < a ? b : a}`;
}
/** Contre-audit r114 (A08) : registre des piles par conteneur (décision de permutation prise par coffre). */
export async function prepare(ctx, subjects = []) {
  ctx._itemParConteneur = new Map();
  for (const s of subjects) { const k = cleConteneur(s); (ctx._itemParConteneur.get(k) || ctx._itemParConteneur.set(k, []).get(k)).push(s); }
  ctx._itemPermutation = new Map();
}

export async function evaluate(subject, ctx) {
  const { locator, expected: e } = subject;
  const d = ctx.direct, rt = ctx.roundtrip;
  // Rule 49 (v1.3, F12): a stack of a source double chest is looked for in the target's
  // container AS SHOWN (both halves, combined slots) when the target also holds a double chest
  // there; otherwise in the block alone, as before.
  // A pair whose display order is undetermined (source half null, or target pair without a
  // unique lead) is never a PASS: the stack is only looked for in its local slot of either half
  // (`alt`), and finding it there is NOT_EVALUATED (rule 49, D).
  // v1.3 closure, pass 4: an UNDETERMINED pair on either side (source `pair_half` null, or a
  // target chest whose pair markers make no consistent pair) is never read as a single chest.
  const chestLike = /(^|:)(trapped_)?chest$|copper_chest$|^Chest$/.test(e.container || '');
  const vue = async (v, slot) => {
    if (!v?.world) return { obs: null, slot };
    if (e.pair_half === undefined && !chestLike) return { obs: await v.blockEntityAt(locator.dim, locator.pos), slot };
    const c = await containerAsShown(v, locator.dim, locator.pos);
    if (slot === null || slot === undefined) return { obs: c.obs, slot };
    if (c.ambiguous || e.pair_half === null) return { obs: c.obs, slot, alt: slot + 27, undetermined: true };
    // source single chest: read the target block on its own (rule 49 as before), unless undetermined (above)
    if (e.pair_half === undefined) return { obs: await v.blockEntityAt(locator.dim, locator.pos), slot };
    return c.half === null ? { obs: c.obs, slot } : { obs: c.obs, slot: slot + 27 * e.pair_half, combine: true };
  };
  // direct: the target slot with the same role (brewing stand); round trip: the same slot
  const cartesC = chestLike && (ctx._itemParConteneur?.get(cleConteneur(subject)) || []).some((s) => /map_id|map_uuid/.test(JSON.stringify(s.expected.components_sem ?? s.expected.tag_sem ?? ''))) ? await tablesCartes(ctx, 'direct') : null;
  const dV = await vue(d, directSlot(e.container, ctx.sourceEdition, locator.slot)), rV = await vue(rt, locator.slot);
  const dObs = dV.obs, rObs = rV.obs;
  // (A08) décision de permutation du coffre double, une fois par conteneur et par niveau : la disposition (normale ou moitiés
  // inversées) qui retrouve le plus de piles ENTIÈRES (même objet, même nombre) de ce coffre ; à égalité, la disposition normale.
  const permutation = (V, same) => {
    if (!chestLike || !V.obs || V.undetermined) return false;
    const cle = cleConteneur(subject), k = `${same ? 'r' : 'd'}|${cle}`;
    if (ctx._itemPermutation?.has(k)) return ctx._itemPermutation.get(k);
    const items = V.obs?.facts?.items || [];
    if (!V.combine) return false; // la cible n'est pas un coffre double : aucune moitié à inverser
    let normal = 0, inverse = 0;
    for (const s of ctx._itemParConteneur?.get(cle) || [subject]) {
      if (s.locator.slot === null || s.locator.slot === undefined) continue;
      const base = 27 * (s.expected.pair_half || 0); // moitié de CETTE pile (rule 49) : les 54 cases décident ensemble
      const sl = (same ? s.locator.slot : directSlot(s.expected.container, ctx.sourceEdition, s.locator.slot)) + base;
      // pile ENTIÈRE : même objet, même nombre, mêmes détails (sinon une vraie inversion de deux épées enchantées différemment
      // serait départagée à tort par la seule disposition normale)
      const att = detailsDe(ctx.sourceEdition, pileAttendue(ctx.sourceEdition, s.expected));
      const memesDetails = (it) => { let o; try { o = detailsDe(same ? ctx.sourceEdition : (ctx.sourceEdition === 'java' ? 'bedrock' : 'java'), JSON.parse(it.semantic)); } catch { o = {}; } return Object.keys(att).every((k) => (same && k === 'minecraft:map_id' ? att[k] === o[k] : comparerDetail(ctx.sourceEdition, k, att[k], o[k], same ? null : cartesC).ok)) && !detailsAjoutes(att, o, !same && ctx.sourceEdition === 'java' ? nomObjetJava(pileAttendue('java', s.expected)) : undefined).length; };
      const ok = (it) => it && (same ? it.id === s.expected.id : (s.expected.targets || []).includes(it.id)) && it.count === s.expected.count && memesDetails(it);
      if (ok(items.find((x) => x.slot === sl)?.item)) normal++;
      if (ok(items.find((x) => x.slot === miroirDe(sl))?.item)) inverse++;
    }
    const p = inverse > normal; ctx._itemPermutation?.set(k, p); return p;
  };
  const look = (V, targets, same) => {
    const h = findStack(V.obs, V.slot, targets, same, e.id, !!e.legacy, permutation(V, same));
    if (!V.undetermined) return h;
    // Audit A3 : les DEUX dispositions possibles sont gardées (pile de la case dans chaque moitié), jugées chacune ci-dessous
    const cands = [h, findStack(V.obs, V.alt, targets, same, e.id, !!e.legacy)].filter((x) => x?.item && !x.wrong && !x.missing);
    return cands.length ? { halfUndetermined: true, item: cands[0].item, cands } : h;
  };
  const dHit = look(dV, e.targets, false);
  const rHit = look(rV, null, true);
  // Audit A3 (16/12/2026) : ordre des moitiés indéterminé (paire incohérente dans la SORTIE, ou moitié source inconnue). Avant : toute pile
  // retrouvée par son identifiant passait NON ÉVALUÉE pour tous ses aspects — un 64 → 1 dans une paire à deux meneurs n'était pas vu.
  // Désormais chaque disposition possible est notée comme une paire déterminée : un aspect en échec dans CHAQUE disposition est un
  // échec ; sinon non évalué (jamais réussi : règle 49 D). Une disposition dont la case ne porte pas l'objet est un échec par construction.
  if (dHit?.halfUndetermined || rHit?.halfUndetermined) return indetermine(dHit, rHit);
  return noter(dHit, rHit);
  async function indetermine(dHit, rHit) {
    const vD = dHit?.halfUndetermined ? dHit.cands.map((c) => ({ item: c.item, slot: c.slot })) : [dHit];
    const vR = rHit?.halfUndetermined ? rHit.cands.map((c) => ({ item: c.item, slot: c.slot })) : [rHit];
    const runs = [];
    for (let i = 0; i < Math.max(vD.length, vR.length); i++) runs.push(await noter(vD[Math.min(i, vD.length - 1)], vR[Math.min(i, vR.length - 1)]));
    const out = {};
    for (const a of Object.keys(runs[0])) {
      const fus = (L, hit) => {
        const vs = runs.map((x) => x[a][L]);
        if (!hit?.halfUndetermined) return vs[0];
        if (vs.every((v) => v.evaluated && v.status === FAIL)) return { ...vs[0], evidence: { ...(vs[0].evidence || {}), disposition: 'ordre-indetermine-echec-dans-chaque-disposition' } };
        if (vs.every((v) => !v.evaluated)) return vs[0];
        return notEvaluated('double-chest-half-order-undetermined', { observed: hit.item.id });
      };
      out[a] = { direct: fus('direct', dHit), roundtrip: fus('roundtrip', rHit) };
    }
    return out;
  }
  async function noter(dHit, rHit) {
  const res = {};
  const auxInIdentity = ctx.sourceEdition === 'bedrock' && typeof e.aux === 'number' && !subject.aspects.aux;
  // Audit r114 (I3) : la pile JUGÉE est choisie UNE fois pour tous les aspects de détail. Avant, chaque aspect pouvait prendre
  // séparément la pile de la case ou sa jumelle de l'autre moitié du coffre double : le nom trouvé sur l'une et l'enchantement
  // sur l'autre passaient pour une épée conservée. La jumelle n'est retenue que si elle satisfait PLUS de détails que la case.
  const autreEd = ctx.sourceEdition === 'java' ? 'bedrock' : 'java';
  const detsDe = (it) => { try { return detailsDe(autreEd, JSON.parse(it.semantic)); } catch { return {}; } };
  const attDetails = detailsDe(ctx.sourceEdition, pileAttendue(ctx.sourceEdition, e));
  const nomJ = ctx.sourceEdition === 'java' ? nomObjetJava(pileAttendue('java', e)) : undefined; // (R123-FP5) aller seulement (l'autre édition)
  const clesDetail = Object.keys(attDetails).filter((k) => subject.aspects[`component:${k}`]?.direct === 'DETAIL');
  // Mission 13/12 (K08) : carte référencée à TOUTE profondeur (boîte, sac) — les tables de correspondance sont transmises au comparateur récursif
  const cartesD = JSON.stringify(attDetails).includes('"carte:') ? await tablesCartes(ctx, 'direct') : null;
  let pileDetails = null;
  if (dHit?.item && !dHit.wrong && !dHit.missing && dHit.mir && clesDetail.length) {
    const note = (it) => { const o = detsDe(it); return clesDetail.filter((k) => comparerDetail(ctx.sourceEdition, k, attDetails[k], o[k], cartesD).ok).length; };
    pileDetails = note(dHit.mir) > note(dHit.item) ? dHit.mir : dHit.item;
  }
  // Audit r114 (C7) : détails AJOUTÉS à la pile retrouvée (aller), composant ou tag AJOUTÉ (retour) — portés par `identity`
  // (comme la valeur de donnée Bedrock, règle 59) : une pile qui gagne un enchantement n'est pas la même pile.
  const ajoutsAller = dHit?.item && !dHit.wrong && !dHit.missing && !e.legacy ? detailsAjoutes(attDetails, detsDe(pileDetails || dHit.item), nomJ) : [];
  // R116 (lot B, R115-08/T12) : ajouts dont l'effet n'est pas établi (composant sans règle…) — NOMMÉS et comptés non jugés, jamais filtrés en silence
  const incertainsAller = dHit?.item && !dHit.wrong && !dHit.missing && !e.legacy ? ajoutsIncertains(attDetails, detsDe(pileDetails || dHit.item)) : [];
  let ajoutsRetour = [];
  if (rHit?.item && !rHit.wrong && !rHit.missing && !e.legacy) {
    // Contre-audit r114 (A09) : un composant AJOUTÉ vide n'est neutre que si sa valeur vide est celle du jeu sans lui (liste
    // fermée) — `minecraft:unbreakable: {}` rend l'objet incassable, `attribute_modifiers: []` retire les modificateurs par défaut,
    // `glider: {}` fait planer : leur seule présence change l'objet (avant : tout `{}` / `[]` ajouté était ignoré).
    if (ctx.sourceEdition === 'java') ajoutsRetour = Object.keys(rHit.item.components || {}).filter((k) => !(k in (e.components || {})) && !(JAVA_DEFAULT_ZERO.has(k) && numberOf(rHit.item.components[k]) === 0) && !(VIDES_NEUTRES.has(k) && (gameRead(rHit.item.components[k]) === gameRead('{}') || gameRead(rHit.item.components[k]) === gameRead('[]'))));
    else if (!e.tag && rHit.item.tag && gameRead(rHit.item.tag, { root: 'bedrock-item-tag' }) !== null) ajoutsRetour = ['tag'];
  }
  const porteur = (aspect, spec) => ctx.sourceEdition === 'java' && spec.direct === `NE:${REASON.NO_RULE}` && PORTEURS_OBJET[aspect.slice(10)] !== undefined && aspect.startsWith('component:');
  for (const [aspect, spec] of Object.entries(subject.aspects)) {
    // direct
    let dr;
    if (!d.world) dr = r(FAIL, `item_stack.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN });
    else if (spec.direct.startsWith('NE:') && !porteur(aspect, spec)) dr = notEvaluated(spec.direct.slice(3), dHit?.item ? { observed: dHit.item.id } : {});
    else if (dObs?.illisible) dr = notEvaluated('target-block-entity-data-unreadable'); // (F09)
    else if (dObs?.variantes) dr = notEvaluated('contradictory-duplicate-block-entities', { types: dObs.variantes.map((x) => x.facts.id) }); // (G08)
    else if (spec.direct.startsWith('NA:')) dr = r(NOT_APPLICABLE, `item_stack.${aspect}.${spec.direct.slice(3)}`, { observed: dHit?.item?.id ?? null });
    // A different item in the slot is only judgeable when the identity reference knows the
    // source item; otherwise MCCB cannot tell a wrong item from a correctly renamed one.
    else if (dHit?.unknownSlot) dr = notEvaluated('no-cross-edition-slot-reference', { source_slot: locator.slot ?? null });
    else if (dHit?.slotAmbigu) dr = notEvaluated('target-slot-holds-several-stacks', { piles: dHit.slotAmbigu });
    else if (dHit?.halfUndetermined) dr = notEvaluated('double-chest-half-order-undetermined', { observed: dHit.item.id });
    else if (dHit?.wrong && !(e.targets || []).length) dr = notEvaluated(REASON.NO_IDENTITY_REFERENCE, { observed: dHit.item.id });
    else if (spec.direct === 'DETAIL' && (!(dHit?.wrong || dHit?.missing) || dHit.alt)) {
      // coffre double montré dans l'autre ordre : les détails sont jugés sur la pile du miroir
      const cible = dHit.wrong || dHit.missing ? dHit.alt : (pileDetails || dHit.item);
      const k = aspect.slice(10);
      const att = detailsDe(ctx.sourceEdition, pileAttendue(ctx.sourceEdition, e))[k];
      let obs; try { obs = detailsDe(ctx.sourceEdition === 'java' ? 'bedrock' : 'java', JSON.parse(cible.semantic))[k]; } catch { obs = undefined; }
      // MCCB 2026-12 (A-12) : une carte doit pointer vers la MÊME carte que dans la source (lib/cartes.mjs).
      const cartes = JSON.stringify(att ?? null).includes('carte:') ? await tablesCartes(ctx, 'direct') : null; // (K08)
      const c = comparerDetail(ctx.sourceEdition, k, att, obs, cartes);
      dr = att === undefined ? notEvaluated('detail-absent-from-source') : c.ok && c.incompatible ? r(NOT_APPLICABLE, `item_stack.detail.${c.incompatible}`, { attendu: att }) : c.ok && c.nonJuge ? notEvaluated(c.nonJuge, { note: c.note, observed: c.observe ?? null, ...preuveDetail(c) }) : c.ok ? r(PASS, 'item_stack.detail.direct', { ...(cible === dHit.item ? {} : { judged_on: 'mirror-slot' }), ...(c.incompatibles ? preuveDetail(c) : {}), ...perteInterne(k, attDetails) }) : r(FAIL, 'item_stack.detail.direct', { attendu: att, observed: c.observe ?? null, ...preuveDetail(c), ...(cible === dHit.item ? {} : { judged_on: 'mirror-slot' }) }); // (R115-04) l'écart ne retire ni les inconnues ni les incompatibilités de la preuve
    }
    // (A08) coffre permuté : la quantité est celle de LA pile jugée (case miroir) — une quantité différente est une perte, jamais
    // l'inversion des moitiés ; l'identité aussi (détails ajoutés compris).
    else if (dHit?.alt && aspect === 'count' && dHit.alt.count !== e.count) dr = r(FAIL, 'item_stack.count', { observed: dHit.alt.count, judged_on: 'mirror-slot' });
    else if (dHit?.alt && aspect === 'identity' && !e.legacy && detailsAjoutes(attDetails, detsDe(dHit.alt), nomJ).length) dr = r(FAIL, 'item_stack.identity.added-details', { ajoutes: detailsAjoutes(attDetails, detsDe(dHit.alt), nomJ), ...valeursDe(detailsAjoutes(attDetails, detsDe(dHit.alt), nomJ).map((k) => [k, null, detsDe(dHit.alt)[k] ?? null])), judged_on: 'mirror-slot' });
    else if (dHit?.alt && aspect.startsWith('component:') && COMPONENT_RULES[aspect.slice(10)] && !memeComposant(aspect.slice(10), COMPONENT_RULES[aspect.slice(10)](dHit.alt), e)) dr = r(FAIL, `item_stack.${aspect}`, { observed: COMPONENT_RULES[aspect.slice(10)](dHit.alt) ?? null, judged_on: 'mirror-slot' });
    else if (dHit?.wrong || dHit?.missing) dr = r(FAIL, `item_stack.${aspect}`, { observed: dHit.wrong ? dHit.item.id : (dObs ? 'stack missing' : 'container missing'), ...dHit.where });
    // (R128-70) boussole ordinaire devenue magnétisée : objet changé
    else if (aspect === 'identity' && ctx.sourceEdition === 'java' && e.id === 'minecraft:compass' && !e.components?.['minecraft:lodestone_tracker'] && /"trackingHandle"/.test(dHit.item.semantic || '')) dr = r(FAIL, 'item_stack.identity', { observed: 'minecraft:lodestone_compass' });
    else if (aspect === 'identity') { const nj = incertainsAller.length ? { judged: 1, not_judged: incertainsAller.length, ajouts_non_etablis: incertainsAller } : {}; dr = ajoutsAller.length ? r(FAIL, 'item_stack.identity.added-details', { ajoutes: ajoutsAller, observed: Object.fromEntries(ajoutsAller.map((k) => [k, detsDe(pileDetails || dHit.item)[k]])), ...valeursDe(ajoutsAller.map((k) => [k, null, detsDe(pileDetails || dHit.item)[k] ?? null])), ...nj }) : r(PASS, 'item_stack.identity.equivalent', nj); }
    else if (aspect === 'count') dr = dHit.item.count === e.count ? r(PASS, 'item_stack.count') : r(FAIL, 'item_stack.count', { observed: dHit.item.count });
    else if (porteur(aspect, spec)) { // (R128-53) composant porté par une clé Bedrock propre
      const comp = aspect.slice(10), lit = (x) => { try { return JSON.parse(x); } catch { return x; } }, tous = e.components_sem || e.components || {};
      const c = PORTEURS_OBJET[comp](lit(tous[comp]), lit((dHit.item).semantic)?.tag || {}, d.world, tous);
      dr = c.ok === null ? notEvaluated(spec.direct.slice(3), { observed: c.observe }) : c.ok ? r(PASS, 'item_stack.component.carrier') : r(FAIL, 'item_stack.component.carrier', { attendu: c.attendu, observed: c.observe });
    }
    else if (aspect.startsWith('component:')) {
      const comp = aspect.slice(10);
      const got = COMPONENT_RULES[comp](dHit.item);
      // Java: repair_cost and damage default to 0 and the game does not save them at 0 (seen
      // in its own block-entity save, rules-changelog #24). A source value 0 against an
      // absent Java component is the same state.
      const javaDefault0 = JAVA_DEFAULT_ZERO.has(comp) && Number(e.ruled[comp] ?? 0) === 0 && Number(got ?? 0) === 0; // Rule 48 (v1.3, F11): 0 ≡ absent in both editions
      // R118 (R118-T01) : livre écrit — titre et pages comparés aussi par la projection textuelle commune (Java lu sans codes `§x`, Bedrock tel quel) : même
      // texte projeté = ADAPTED, comme au pupitre (avant : FAIL) ; auteur exact.
      const livre = comp === 'minecraft:written_book_content' && got && e.ruled[comp] && eq(livreProjete(got), livreProjete(e.ruled[comp]));
      dr = eq(got, e.ruled[comp]) ? r(PASS, `item_stack.component.${comp}`) : javaDefault0 ? r(PASS, `item_stack.component.${comp}.java-default-0`) : livre ? r(ADAPTED, `item_stack.component.${comp}.formatting-codes`, { observed: got }) : r(FAIL, `item_stack.component.${comp}`, { observed: got ?? null });
    } else dr = notEvaluated('unknown-aspect');
    // round trip
    let rr;
    if (!rt) rr = notEvaluated(REASON.NO_ROUNDTRIP);
    else if (!rt.world) rr = r(FAIL, `item_stack.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN });
    // Round-trip codes of the fixture (rules 38, 40) — this family ignored them.
    else if (String(spec.roundtrip || '').startsWith('NE:')) rr = notEvaluated(spec.roundtrip.slice(3), rHit?.item ? { observed: rHit.item.id } : {});
    else if (rObs?.illisible) rr = notEvaluated('target-block-entity-data-unreadable');
    else if (rObs?.variantes) rr = notEvaluated('contradictory-duplicate-block-entities', { types: rObs.variantes.map((x) => x.facts.id) });
    else if (rHit?.unknownSlot) rr = notEvaluated('source-slot-unknown', { source_slot: locator.slot ?? null });
    else if (rHit?.slotAmbigu) rr = notEvaluated('target-slot-holds-several-stacks', { piles: rHit.slotAmbigu });
    else if (rHit?.halfUndetermined) rr = notEvaluated('double-chest-half-order-undetermined', { observed: rHit.item.id });
    else if (rHit?.alt && aspect === 'count' && rHit.alt.count !== e.count) rr = r(FAIL, 'item_stack.count.roundtrip', { observed: rHit.alt.count, judged_on: 'mirror-slot' });
    else if (rHit?.alt && aspect !== 'count' && aspect !== 'identity' && !memeSurMiroir(aspect, rHit.alt, e, ctx.sourceEdition)) rr = r(FAIL, `item_stack.${aspect}.roundtrip`, { observed: rHit.alt.id, judged_on: 'mirror-slot' });
    else if (rHit?.wrong || rHit?.missing) rr = r(FAIL, `item_stack.${aspect}.roundtrip`, { observed: rHit.wrong ? rHit.item.id : (rObs ? 'stack missing' : 'container missing'), ...rHit.where });
    // Rule 59 (v1.3 closure): a Bedrock stack's data value (aux, the item's `Damage` short) is part
    // of the stack. Every fixture records it (`expected.aux`) but holds an `aux` assertion only for
    // a non-zero value; otherwise the round-trip identity carries it, so a changed aux is judged
    // by exactly one assertion (no new assertion, none counted twice).
    else if (aspect === 'identity' && ajoutsRetour.length) rr = r(FAIL, 'item_stack.identity.roundtrip.added-data', { ajoutes: cap(ajoutsRetour, 12), ...valeursDe(ajoutsRetour.map((k) => [k, null, k === 'tag' && !(rHit.item.components && k in rHit.item.components) ? rHit.item.tag ?? null : rHit.item.components?.[k] ?? null])) }); // (R119, R115-17) valeurs des différences, mode banc seulement
    else if (aspect === 'identity') rr = auxInIdentity && rHit.item.aux !== e.aux ? r(FAIL, 'item_stack.identity.roundtrip.aux', { observed: rHit.item.id, observed_aux: rHit.item.aux ?? null, expected_aux: e.aux }) : r(PASS, 'item_stack.identity.roundtrip');
    else if (aspect === 'count') rr = rHit.item.count === e.count ? r(PASS, 'item_stack.count.roundtrip') : r(FAIL, 'item_stack.count.roundtrip', { observed: rHit.item.count });
    else if (aspect.startsWith('component:') && ctx.sourceEdition === 'java') {
      const comp = aspect.slice(10);
      // Rule 54: second chance = the component as the game reads it (gameRead: numeric width,
      // {text:"x"} ≡ "x"; an empty list / compound is NOT an absent one).
      const gotC = rHit.item.components?.[comp], expC = e.components[comp];
      const num0 = (x) => (x == null ? 0 : numberOf(x));
      rr = gotC === expC ? r(PASS, 'item_stack.component.roundtrip')
        : gotC !== undefined && gameRead(gotC, { cle: comp }) === gameRead(expC, { cle: comp }) ? r(PASS, 'item_stack.component.roundtrip.semantic-equal')
        // 10/11/2026 : faces de pot (composant d'objet) — même défaut brique que le bloc (KNOWN_DEFAULTS `java-pot-sherds`).
        // R128-52 : objets rangés DANS l'objet (boîte, sac, arbalète) lus dans leur contexte — usure 0, quantité 1, composants vides = absents, comme dans un coffre
        : RANGES[comp] && gotC !== undefined && gameRead(gotC, { root: RANGES[comp] }) === gameRead(expC, { root: RANGES[comp] }) ? r(PASS, 'item_stack.component.roundtrip.semantic-equal')
        : comp === 'minecraft:pot_decorations' && gotC !== undefined && gameRead(gotC, { root: 'java-pot-sherds' }) === gameRead(expC, { root: 'java-pot-sherds' }) ? r(PASS, 'item_stack.component.roundtrip.semantic-equal')
        : JAVA_DEFAULT_ZERO.has(comp) && num0(gotC) === 0 && num0(expC) === 0 ? r(PASS, 'item_stack.component.roundtrip.default-0') // Rule 48 (v1.3, F11)
        : comp === 'minecraft:bees' && gotC !== undefined && abeillesEquivalentes(gameRead(gotC, { cle: comp }), gameRead(expC, { cle: comp })) ? r(PASS, 'item_stack.component.roundtrip.bees-same-remaining-time') // (R123-FP10)
        // R122d-A0 (audit n° 7) : livre écrit dont SEUL le drapeau `resolved` diffère, sans page résoluble — le jeu le régénère à la première ouverture
        // (jar 26.3 : WrittenBookContent, `resolved` optionnel défaut false, resolveForItem) sans rien changer au texte : écart compté, classé TECHNIQUE.
        : comp === 'minecraft:written_book_content' && gotC !== undefined && livreSeulResolved(gameRead(gotC, { cle: comp }), gameRead(expC, { cle: comp })) ? r(FAIL, 'item_stack.component.roundtrip.resolved-only', { technical_only: true, note: 'seul le drapeau resolved diffère ; aucune page résoluble (sélecteur, score, nbt) — régénéré par le jeu à l’ouverture', ...((o, x) => ({ observed: o, expected: x }))(...capPaire(gameRead(gotC, { cle: comp }), gameRead(expC, { cle: comp }) || '', 300)) })
        : r(FAIL, 'item_stack.component.roundtrip', ((o, x) => ({ observed: o, expected: x }))(...capPaire(gameRead(gotC, { cle: comp, root: RANGES[comp] ?? null }) ?? 'absent', gameRead(expC, { cle: comp, root: RANGES[comp] ?? null }) || '', 300))); // (A4) extraits appariés // R117b (K01, objets rejoués) : preuve lue dans le MÊME contexte que le verdict (avant : type seul différent, valeurs affichées identiques)
    } else if (aspect.startsWith('component:')) {
      const comp = aspect.slice(10);
      const got = COMPONENT_RULES[comp](rHit.item);
      // Rule 48 (MCCB v1.3, defect F11): repair_cost / damage 0 and absent are the same state.
      const zero0 = JAVA_DEFAULT_ZERO.has(comp) && Number(got ?? 0) === 0 && Number(e.ruled[comp] ?? 0) === 0;
      rr = eq(got, e.ruled[comp]) ? r(PASS, 'item_stack.component.roundtrip') : zero0 ? r(PASS, 'item_stack.component.roundtrip.default-0') : r(FAIL, 'item_stack.component.roundtrip', { observed: got ?? null });
    } else if (aspect === 'tag') {
      // Rule 39 as narrowed by rule 54: exact bytes first, then the tag as the game reads it
      // (only tag.Damage:0 / tag.RepairCost:0 and an empty tag read like absent).
      rr = rHit.item.tag === e.tag ? r(PASS, 'item_stack.tag.roundtrip')
        : gameRead(rHit.item.tag, { root: 'bedrock-item-tag' }) === gameRead(e.tag, { root: 'bedrock-item-tag' }) ? r(PASS, 'item_stack.tag.roundtrip.default-values-equal')
        : r(FAIL, 'item_stack.tag.roundtrip', { observed: cap((rHit.item.tag || ''), 300), ...tagSeulementTechnique(e.tag_sem ?? e.tag, rHit.item.tag, { aux: e.aux, id: e.id, gotSem: rHit.item.tag_sem }) });
    }
    else if (aspect === 'aux') rr = rHit.item.aux === e.aux ? r(PASS, 'item_stack.aux.roundtrip') : r(FAIL, 'item_stack.aux.roundtrip', { observed: rHit.item.aux });
    else rr = notEvaluated('unknown-aspect');
    res[aspect] = { direct: dr, roundtrip: rr };
  }
  return res;
  }
}
