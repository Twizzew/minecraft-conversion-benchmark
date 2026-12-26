// Rule 53 (MCCB v1.3 closure): the POSITION of a stored item is part of the state wherever the
// position means something to the player (a container slot, an inventory slot, an armour or
// hand slot). A stack found in another position is not the same state: there is no "same item
// found elsewhere" PASS. Positions are compared in the target's own numbering:
//  • round trip (same edition): the same raw slot;
//  • direct: the slot that holds the same ROLE in the other edition (table below); every
//    container without an entry keeps its slot number.
//
// Brewing stand (the only container whose persisted numbering differs between editions):
//   Java    0,1,2 = bottles · 3 = ingredient · 4 = fuel
//   Bedrock 0 = ingredient · 1,2,3 = bottles · 4 = fuel
// Evidence (docs/rules-changelog.md, rule 53): native Bedrock data (R01, a survival world
// saved by the Bedrock client: slot 0 only ever holds an ingredient, slots 1–3 only potions,
// slot 4 only blaze powder), native Java data (J03, J01: potions in 0–2, nether wart in 3,
// blaze powder in 4), and je2be-core 8dfc4de (Java→Bedrock {1,2,3,0,4}, Bedrock→Java
// {3,0,1,2,4}; bottle i ↔ block state has_bottle_i ↔ brewing_stand_slot_{a,b,c}_bit). Each
// bottle keeps its own position: the three are drawn separately on the block.
import { cap, capPaire } from './preuve.mjs';
import { cheminsFideles } from './nbt.mjs';
import { appariementMaximal } from './appariement.mjs';
const BREWING_J2B = [1, 2, 3, 0, 4];
const BREWING_B2J = [3, 0, 1, 2, 4];

/** Slot of a source stack in a target of the OTHER edition; null = no known counterpart. */
export function directSlot(container, sourceEdition, slot) {
  if (slot === null || slot === undefined) return slot;
  if (sourceEdition === 'java' && container === 'minecraft:brewing_stand') return BREWING_J2B[slot] ?? null;
  if (sourceEdition === 'bedrock' && container === 'BrewingStand') return BREWING_B2J[slot] ?? null;
  return slot;
}

/** Top-level `Slot` of a stored item, read from its semantic JSON (fixtures before rule 53). */
export function slotFromSemantic(semx) {
  if (!semx) return undefined;
  try { const v = JSON.parse(semx); return typeof v?.Slot === 'number' ? v.Slot : undefined; } catch { return undefined; }
}
/** Recorded position of an expected item: `slot` (rule 53 fixtures) or its stored `Slot` tag. */
export const expectedSlot = (x) => (x.slot !== undefined && x.slot !== null ? x.slot : slotFromSemantic(x.semx));

// MCCB 2026-11 (R01, table de gravité 1.4) — DÉTAIL D'UNE PILE. Quand la position attendue
// tient le MÊME objet mais que ses données diffèrent, les champs en cause sont notés (chemins)
// au lieu de compter la pile comme perdue PLUS une pile en trop. Différences TECHNIQUES (comptées,
// sans effet en jeu) :
//  • `WasPickedUp` — drapeau Bedrock « objet ramassé », sans champ Java (pour l'équipement d'une
//    créature, le moteur le porte par la chance de lâcher, jugée par entity.equipment) ;
//  • `wasJustBrewed` — potion sortie de l'alambic, sans champ Java (vérifié en jeu le 02/11/2026 :
//    potions identiques dans les 3 mondes) ;
//  • `Name:legacy` — ancien nom Bedrock que le jeu renomme lui-même au chargement (grass →
//    grass_block ; planks + aux → <bois>_planks, ordre wood_type de Bedrock) ;
//  • `Slot:unordered` — position dans un inventaire que le joueur n'ouvre pas et que Java
//    stocke sans position (villageois, piglin…).
//  • `semx:equal` — aucun champ en écart dans la vue lue par le jeu (seuls `Block` dérivé du nom ou
//    une liste `tag.Items` vide présente d'un seul côté diffèrent : boîte de Shulker vide).
// Rapport F/G (F19) : un chemin n'est TECHNIQUE qu'à l'endroit où le jeu range ce champ — à la racine d'une pile ou de son `tag`, y
// compris une pile rangée dans une autre (`tag.Items[]`, `tag.storage_item_component_content[]`, `tag.chargedItem`). Avant, le NOM
// suffisait, à n'importe quelle profondeur : `tag.custom.WasPickedUp` ou un `Block` de données libres étaient « sans effet ».
const PILE = '(?:(?:\\[\\d*\\]\\.?)?(?:tag\\.)?(?:Items|storage_item_component_content|chargedItem)(?:\\[\\d*\\])?\\.|\\[\\d*\\]\\.?|(?:minecraft:container|minecraft:bundle_contents|minecraft:charged_projectiles)(?:\\[\\d*\\])?\\.(?:item\\.)?|components\\.)*';
const dansPile = (suite) => new RegExp(`^${PILE}${suite}$`);
// R116 (lot B) : `semx:equal` retiré — « projections égales » n'est pas une différence sans effet quand la forme fidèle diffère (U05/U13 : papier `custom_data`).
export const TECHNICAL_ITEM_PATH = new RegExp(`^${PILE}(?:WasPickedUp|tag\\.wasJustBrewed)$|^Name:legacy$|^Slot:unordered$`);
const EST_BLOCK = dansPile('Block'), EST_ZERO = dansPile('tag\\.(?:Damage|RepairCost)'), EST_TYPE0 = dansPile('tag\\.Type'), EST_INFOBULLE = dansPile('minecraft:tooltip_display\\.hide_tooltip');
// R122e-B6 : `count` d'une pile Java 26.3 est OPTIONNEL, défaut 1, non écrit à 1 (codec d'objet du jar ; même règle que KNOWN_DEFAULTS `java-item`) — à la
// racine d'une pile et de toute pile rangée dans une autre (boîte de Shulker du joueur, J01 : objets à 1 sans `count` relus `count:1`). Avant : seule la
// forme canonique l'appliquait ; la comparaison par chemins des inventaires du joueur comptait « absent ↔ 1 » comme une différence de CONTENU (CRITIQUE).
const EST_COMPTE = dansPile('count');
const PLANKS = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak'];
const LEGACY_RENAME = {
  'minecraft:grass': (d) => (d ? null : 'minecraft:grass_block'),
  // Bois lu dans l'aux OU dans `Block.states.wood_type` (planches écrites avec Damage 0).
  'minecraft:planks': (d, a) => { const w = a?.Block?.states?.wood_type ?? PLANKS[d]; return w ? `minecraft:${w}_planks` : null; },
};
const parseSem = (s) => { if (s && typeof s === 'object') return s; try { return JSON.parse(s); } catch { return undefined; } };
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
/**
 * Champs qui diffèrent entre deux piles lues en JSON sémantique (`semx`), ou null si ce ne
 * sont pas le même objet (autre identifiant, hors ancien nom Bedrock renommé par le jeu).
 *   dropBlock : ignorer `Block` (compound dérivé du nom, source Bedrock — cf. nbt.withoutDerivedItemBlock).
 *   unordered : ignorer la position `Slot` de premier niveau (notée `Slot:unordered` si elle change).
 */
export function itemDiff(eSem, gSem, { dropBlock = false, unordered = false } = {}) {
  const a = parseSem(eSem), b = parseSem(gSem);
  if (!isObj(a) || !isObj(b)) return null;
  const A = { ...a }, B = { ...b }, out = [];
  const nameA = A.Name ?? A.id, nameB = B.Name ?? B.id;
  if (nameA !== nameB) {
    const ren = LEGACY_RENAME[nameA]?.(Number(A.Damage ?? 0), A);
    if (!ren || ren !== nameB) return null;
    out.push('Name:legacy');
    delete A.Name; delete B.Name; delete A.Damage; delete B.Damage; delete A.Block; delete B.Block;
  }
  if (unordered) { if (A.Slot !== B.Slot) out.push('Slot:unordered'); delete A.Slot; delete B.Slot; }
  const vide = (v) => (isObj(v) && !Object.keys(v).length) || (Array.isArray(v) && !v.length);
  const walk = (x, y, p) => {
    // R124-FP18 (réaudit R123) : `can_break` / `can_place_on` — un prédicat seul et une liste d'un seul prédicat sont la même List
    // (AdventureModePredicate : ExtraCodecs.compactListCodec, jar 26.3 ; le jeu réécrit la forme compacte)
    if (/(^|\.)minecraft:can_(break|place_on)$/.test(p)) { if (isObj(x)) x = [x]; if (isObj(y)) y = [y]; }
    // mission 13/12 (K01) : valeur vide présente d'un seul côté — la forme sémantique ne garde que les vides FONCTIONNELS (incassable…)
    if ((x === undefined) !== (y === undefined) && vide(x ?? y)) { out.push(p || '.'); return; }
    if (isObj(x) || isObj(y)) {
      if ((x !== undefined && !isObj(x)) || (y !== undefined && !isObj(y))) { out.push(p || '.'); return; }
      const X = x || {}, Y = y || {};
      for (const k of new Set([...Object.keys(X), ...Object.keys(Y)])) {
        const q = p ? `${p}.${k}` : k;
        if (dropBlock && k === 'Block' && EST_BLOCK.test(q)) continue;
        walk(X[k], Y[k], q);
      }
    } else if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) { out.push(`${p}[]`); return; }
      // R124-FP17 (réaudit R123) : enchantements Bedrock `ench` = ensemble de paires id/niveau — l'ordre de la liste ne change ni l'objet ni ses effets
      if (/(^|\.)ench$/.test(p)) { const cle = (o) => JSON.stringify(isObj(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : o); const tri = (l) => [...l].sort((a, b) => (cle(a) < cle(b) ? -1 : cle(a) > cle(b) ? 1 : 0)); x = tri(x); y = tri(y); }
      // R123-FP10 : abeilles d'une ruche — seul le temps restant max(0, min_ticks_in_hive − ticks_in_hive) décide de la sortie (BeeData.tick, jar 26.3)
      if (/(^|\.)minecraft:bees$/.test(p)) { const reste = (o) => Math.max(0, Number(o?.min_ticks_in_hive ?? 0) - Number(o?.ticks_in_hive ?? 0)); x.forEach((v, i) => { const w = y[i]; if (isObj(v) && isObj(w) && reste(v) === reste(w)) { const { min_ticks_in_hive: _a, ticks_in_hive: _b, ...v2 } = v; const { min_ticks_in_hive: _c, ticks_in_hive: _d, ...w2 } = w; walk(v2, w2, `${p}[${i}]`); } else walk(v, w, `${p}[${i}]`); }); return; }
      x.forEach((v, i) => walk(v, y[i], `${p}[${i}]`));
    } else if (JSON.stringify(x) !== JSON.stringify(y)) {
      // Règles 48 / 54 : `tag.Damage:0` et `tag.RepairCost:0` se lisent comme absents.
      if (EST_ZERO.test(p) && Number(x ?? 0) === 0 && Number(y ?? 0) === 0) return;
      // MCCB 2026-11 : bannière ou bouclier, `tag.Type` 0 = normal ; seul `Type` 1 (pillard) dit
      // quelque chose. Natif R01 : `{"Type":0}` et rien à côté.
      if (EST_TYPE0.test(p) && Number(x ?? 0) === 0 && Number(y ?? 0) === 0) return;
      // Table 1.8 : `tooltip_display.hide_tooltip` faux = absent (TooltipDisplay, `optionalFieldOf(
      // "hide_tooltip", false)`, jar 26.3) ; le DataFixer l'écrit en migrant `HideFlags`.
      if (EST_INFOBULLE.test(p) && !Number(x ?? 0) && !Number(y ?? 0)) return;
      if (EST_COMPTE.test(p) && (x === undefined || y === undefined) && Number(x ?? 1) === Number(y ?? 1)) return; // (R122e-B6)
      out.push(p || '.');
    }
  };
  walk(A, B, '');
  return out;
}
// Audit r114 (I32) : un champ de CONTENU qui diffère (nombre, objet, contenu d'un conteneur) — calculé sur la liste COMPLÈTE
// des champs en écart, avant que la preuve ne soit tronquée (`differs` : 8 champs). Lu par le tri par gravité.
// R124-FP17 : l'`id` d'un enchantement Bedrock (`tag.ench[i].id`) n'est pas l'identifiant d'un objet — jamais un champ de contenu
// R125-E2 (réaudit R123, décision E-2) : « contenu » = l'objet ou le nombre d'une pile, à toute profondeur, ou le NOMBRE de piles d'un conteneur (liste de
// longueur différente). Avant, tout chemin qui passait par `container` / `Items` comptait : un nom, une usure ou un prédicat changé sur une pile rangée
// dans une boîte rendait l'objet entier « contenu perdu » (CRITIQUE). Une donnée interne d'une pile rangée, présente avec le même objet et le même
// nombre, est maintenant « même objet, données internes » (MAJEUR), comme la même donnée sur une pile de premier niveau.
export const CONTENU_PILE = /(^|\.)(?<!(^|\.)ench\.)(count|Count|id|Name)$|(container|Items|bundle_contents|storage_item_component_content)(\[\d*\])?$/;
export const technicalOnly = (paths) => paths.length > 0 && paths.every((p) => TECHNICAL_ITEM_PATH.test(p.replace(/\[\d+\]/g, '')));

// Entity inventories that are containers a player opens (positions are shown and kept by the
// game). Other inventories (villager, piglin, allay, pillager…) are not shown to the player
// and Java stores them without positions: they stay unordered (multiset) comparisons.
const POSITIONAL = /^minecraft:(chest_minecart|hopper_minecart|chest_boat|[a-z_]+_chest_boat|bamboo_chest_raft|[a-z_]+_chest_raft|donkey|mule|llama|trader_llama)$/;
export const positionalInventory = (entityId) => POSITIONAL.test(entityId || '');
// Numbering across editions (je2be-core 8dfc4de copies `Slot` unchanged for minecarts and chest boats).
const SAME_NUMBERING = /^minecraft:(chest_minecart|hopper_minecart|chest_boat|[a-z_]+_chest_boat|bamboo_chest_raft|[a-z_]+_chest_raft)$/;
// (R128-83) Donkey, mule, llama: Java 26.3 writes its 15 chest slots 0–14 (AbstractChestedHorse.addAdditionalSaveData: loop from 0 over an inventory that no
// longer holds the saddle); Bedrock keeps the saddle / carpet in `ChestItems` 0 and the chest in 1–15 (`inventory_size` 16 and equippable slot 0 in the official
// definitions; native donkey of B02 and native llamas: 16 entries, saddle or carpet in 0) → Bedrock = Java + 1.
const CHESTED = /^minecraft:(donkey|mule|llama|trader_llama)$/;
/** Slot expected in the OTHER edition; null: no known counterpart. */
export const crossEditionSlot = (entityId, slot, sourceEdition) => (slot === undefined || slot === null || SAME_NUMBERING.test(entityId || '') ? slot : CHESTED.test(entityId || '') ? Number(slot) + (sourceEdition === 'java' ? 1 : -1) : null);

export const SLOT_NOT_RECORDED = 'source-slot-not-recorded-in-v1.3-fixture';
export const NO_SLOT_MAPPING = 'no-cross-edition-slot-reference';

/**
 * Positional comparison of expected items with observed ones.
 *   exp: [{ slot?, id, count, sem, semx }]   got: [{ slot, item }]
 *   key(e) → the target position, undefined when the source position is unknown, null when the
 *            position has no known counterpart in the target.
 *   same(e, g) → the observed item is the expected one (identity / count / content).
 * Positions known: one-to-one by position. Positions unknown: matched as a multiset among the
 * observed stacks left over — a full match is then NOT a PASS (the position is unverified).
 * `exact` (rule 57, round trip — EQUAL means the same inventory): every observed stack must be
 * one of the expected ones; a stack left over (an item the source did not hold) keeps the
 * comparison from PASS. Without it (direct level) extra stacks are not judged here.
 * Rapport F/G (G06) : chaque pile observée n'explique qu'UN écart. Elle est réservée même si elle diffère, et l'écart est nommé
 * (`type`) : `quantite` / `donnees` (même objet, même case), `deplacement` (la pile entière est dans une autre case libre),
 * `substitution` (un autre objet occupe la case), `perte` (rien). Avant : 1 pierre → 2 pierres comptait un écart ET un ajout pour
 * une seule pile. `memeObjet(e, g)` : même objet quel que soit le nombre (défaut : même identifiant).
 * @returns {{ status: 'PASS'|'PARTIAL'|'FAIL'|null, reason?, matched, unverified, of, wrong, extra }}
 */
export function compareByPosition(exp, got, key, same, { exact = false, diff = null, memeObjet = (e, g) => g.id === e.id, racineFidele = null } = {}) {
  const used = new Set();
  let matched = 0, unverified = 0;
  const wrong = [];
  const later = [], reste = [];
  // (R115-05) associations sans emplacement : le plus de piles à la fois (jamais « la première qui convient »)
  const libre = () => got.map((_, j) => j).filter((j) => !used.has(j));
  for (const e of exp) {
    const k = key(e);
    if (k === undefined || k === null) { later.push([e, k]); continue; }
    const i = got.findIndex((g, j) => !used.has(j) && g.slot === k);
    if (i >= 0 && same(e, got[i].item)) { matched++; used.add(i); continue; }
    // Même objet à la même position, données différentes : on dit lesquelles (cf. itemDiff).
    const d0 = i >= 0 && diff ? diff(e, got[i].item) : null;
    // R116 (lot B) : aucune différence dans la projection mais pile non identique pour le jeu — les chemins de la FORME FIDÈLE sont nommés (avant :
    // `semx:equal`, classé technique) ; sans forme fidèle des deux côtés, la différence reste dite, jamais technique.
    // Formes fidèles ÉGALES (défauts du jeu appliqués, ex. hide_tooltip:0b écrit en clair) = même pile pour le jeu : appariée, aucune différence.
    // La forme fidèle de la cible est `snbt` (inventaires) ou `sem` (équipement d’entité, qui y range le snbt).
    const fid = d0 && !d0.length && got[i].item.id === e.id ? (e.sem != null && (got[i].item.snbt ?? got[i].item.sem) != null ? cheminsFideles(e.sem, got[i].item.snbt ?? got[i].item.sem, { root: racineFidele }) : null) : undefined;
    if (fid && !fid.length) { matched++; used.add(i); continue; }
    const d = fid !== undefined ? (fid ? fid : ['forme-fidele-differente']) : d0;
    if (d && d.length) { used.add(i); wrong.push({ id: e.id, expected_slot: k, observed: got[i].item.id, differs: cap(d, 8), ...(technicalOnly(d) ? { technical: true } : {}), ...(d.some((p) => CONTENU_PILE.test(p.replace(/\[\d+\]/g, ''))) ? { contenu: true } : {}) }); continue; }
    // Même identifiant mais aucun champ en écart lisible : la preuve garde les deux piles (tronquées).
    const vues = i >= 0 && got[i].item.id === e.id && diff ? ((x, o) => ({ sem_expected: x, sem_observed: o }))(...capPaire(String(e.semx ?? e.sem), String(got[i].item.semantic ?? got[i].item.semx ?? got[i].item.snbt), 400)) /* (A4) */ : {};
    const entree = { id: e.id, expected_slot: k, observed: i >= 0 ? got[i].item.id : null, ...vues };
    wrong.push(entree);
    if (i >= 0 && memeObjet(e, got[i].item)) { used.add(i); entree.type = e.count !== undefined && got[i].item.count !== e.count ? 'quantite' : 'donnees'; if (entree.type === 'quantite') { entree.contenu = true; entree.observed_count = got[i].item.count; entree.expected_count = e.count; } continue; }
    reste.push([e, k, i, entree]);
  }
  // piles déplacées : la MÊME pile, dans une case qu'aucune autre pile attendue ne réclame
  { const l = libre(); for (const [a, b] of appariementMaximal(reste.length, l.length, (a, b) => got[l[b]].slot !== reste[a][1] && same(reste[a][0], got[l[b]].item))) { used.add(l[b]); reste[a][3].found_in_slot = got[l[b]].slot; reste[a][3].type = 'deplacement'; } }
  let reason = null;
  { const l = libre(), m = appariementMaximal(later.length, l.length, (a, b) => same(later[a][0], got[l[b]].item));
    later.forEach(([e, k], a) => { if (m.has(a)) { unverified++; used.add(l[m.get(a)]); reason = k === null ? NO_SLOT_MAPPING : SLOT_NOT_RECORDED; } else wrong.push({ id: e.id, expected_slot: k ?? 'unknown', observed: null }); }); }
  // case occupée par un autre objet que rien d'autre n'explique : une substitution (une seule pile en cause), sinon une perte
  for (const [, , i, entree] of reste) { if (entree.type) continue; if (i >= 0 && !used.has(i)) { used.add(i); entree.type = 'substitution'; entree.observed_count = got[i].item.count; } else entree.type = 'perte'; }
  const of = exp.length;
  const extra = exact ? got.filter((_, j) => !used.has(j)).map((g) => ({ slot: g.slot ?? null, observed: g.item.id, count: g.item.count })) : [];
  let status;
  if (!wrong.length && !extra.length) status = unverified ? null : 'PASS';
  else status = matched + unverified ? 'PARTIAL' : 'FAIL';
  const technical_only = wrong.length > 0 && !extra.length && wrong.every((w) => w.technical);
  return { status, reason, matched, unverified, of, wrong, extra, ...(technical_only ? { technical_only } : {}) };
}
