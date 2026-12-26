import { cleInconnueDuJeu } from './cles-du-jeu.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
// MCCB 2026-11 (R01, table de gravité 1.4) — DÉTAIL D'UNE CLÉ `data` QUI DIFFÈRE AU RETOUR.
// La table classe une clé par son NOM (`Item` → MAJEUR) ; ce détail regarde ce qui change DEDANS
// et ne descend la gravité que lorsque la preuve le montre :
//  • clés d'objets (`Item`, `Mainhand`, `Armor`, `ChestItems`…) : même objet pile par pile, seuls des
//    champs techniques diffèrent (lib/slots.mjs itemDiff : WasPickedUp, wasJustBrewed, compound
//    `Block` dérivé du nom, ancien nom renommé par le jeu) ou une case vide écrite autrement
//    (`Count:0` / `Name:""`) → TECHNICAL ;
//  • `definitions` : seule l'entrée vide `"+"` (groupe sans nom) manque → TECHNICAL ;
//  • `Attributes` : entrées absentes d'un côté qui valent leur base sans modificateur (le jeu les
//    repose depuis les composants de l'espèce) ou bornes Max/DefaultMax seules → TECHNICAL ; un
//    modificateur perdu sur une base inchangée (bonus aléatoire d'apparition) → MINOR.
// Rien d'autre n'est descendu : toute autre différence garde la classe de la table.
import { itemDiff, technicalOnly } from './slots.mjs';
import { isLegacyBedrockItem, normePile } from '../families/item_stack.mjs';
import { zeroProuve } from './zero-prouve.mjs';
import { estDefautSimple } from './defauts-relus.mjs';
import { VOLATILE_JAVA_ENTITY_KEYS, VOLATILE_BEDROCK_ENTITY_KEYS, vieMaxJava } from './facts.mjs';
import { affectationCanonique } from './appariement.mjs';

const ITEM_KEYS = /^(Item|item|Trident|book|ItemInHand|Mainhand|Offhand|Armor|ChestItems|Items|RecordItem|key_item)$/;
// Groupes posés et retirés par le jeu lui-même (scheduler horaire, attack_cooldown_complete_event,
// become_calm_event, fin de fête) — noms vérifiés dans villager_v2/piglin/hoglin.json de BDS 1.26.36.1.
// + groupes que la définition ACTUELLE pose à l'apparition et que des mobs natifs plus anciens
// n'ont pas (zombie.json `minecraft:as_adult` : zombie_default, not_on_zombie_horse, on_foot ;
// piglin.json `spawn_adult_*` : interactable_piglin, retiré aussi pendant l'admiration).
const PASSAGERS = /^((wander|bed|gather|home|play|work)_schedule_villager|work_schedule_(farmer|fisher|librarian)|job_specific_goals|trade_resupply_component_group|make_and_receive_love|attack_cooldown|angry|minecraft:celebrate|minecraft:zombie_default|minecraft:not_on_zombie_horse|minecraft:on_foot|interactable_piglin|minecraft:wander_mode|minecraft:look_to_start_drowned_transformation|minecraft:look_to_start_zombie_transformation|adult|return_to_home|look_for_food|find_hive|shelter_detection|abort_shelter_detection|escape_fire|default_sound|collect_nectar|hive_full|minecraft:(detect|start)_suffocating|minecraft:wolf_leashable|minecraft:on_tame_collar_color|minecraft:not_on_camel_husk|minecraft:sheep_(white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|silver|cyan|purple|blue|brown|green|red|black)|minecraft:guardian_(aggressive|passive)|minecraft:spider_(neutral|hostile|poison_easy|poison_normal|poison_hard)|go_back_to_spawn|minecraft:squid_adult|minecraft:(base_[a-z]+|markings_[a-z_]+)|minecraft:tropicalfish_[a-z0-9_]+|minecraft:(anenonme|red_snapper|e_red_snapper|red_cichlid|cichlid|moorish_idol|queen_angel_fish|threadfin|tomato_clown|yellow_tang|butterfly_fish|triggerfish|ornate_butterfly|parrotfish|clownfish|black_tang|blue_tang|dottyback|goatfish)|behavior_(non_)?peasant|minecraft:wolf_armorable|(easy|normal|hard)_attack|minecraft:fox_(day|night|thunderstorm|ambient_[a-z_]+)|minecraft:silverfish_(angry|calm)|minecraft:(not_)?riding|minecraft:can_ride_default|minecraft:strider_pathing_behaviors)$/;
// c19, chacun vérifié dans BDS 1.26.36.1 (événement entre parenthèses) :
// guardian.json (`target_far_enough` / `target_too_close`) ; spider, cave_spider.json
// (`become_neutral`, `become_hostile` ; le poison suit la difficulté à chaque `become_hostile`) ;
// piglin_brute.json (`go_back_to_spawn_failed` ; 139 natifs sur 170) ; squid, glow_squid.json
// (`entity_spawned` : 0 calmar natif sur 50 ne le porte) ; horse.json (`make_*`, la robe est jugée
// par `Variant`/`MarkVariant`) ; tropicalfish.json (`become_*`, l'allure est jugée par `Variant`,
// `MarkVariant`, `Color`, `Color2`) ; villager_v2.json (`become_unskilled`, métiers : l'horaire de
// paysan suit le métier, jugé par son groupe) ; wolf.json (`become_armorable`) ; bee.json (`attacked`,
// selon la difficulté) ; fox.json (`fox_configure_*`) ; silverfish.json (`become_angry`, `on_calm`) ;
// enderman.json (`started_riding`, `stopped_riding`) ; boat.json (`add_can_ride`) ; husk.json
// (`stop_transforming`) ; strider.json (`on_not_riding_parent`).
// Table 1.7 (c19, R01, J02, B02) — groupes de plus, chacun vérifié dans BDS 1.26.36.1 :
// zombie.json `as_adult`/`as_baby` (can_have_equipment) ; piglin.json `spawn_adult_*` et
// `become_calm_event` (alert_for_attack_targets) ; ocelot.json `entity_spawned`
// (wild_child_ocelot_spawn) ; spider.json `entity_spawned_with_*_jockey` (groupe de jockey :
// n'ajoute un cavalier qu'à l'apparition, le cavalier réel est une entité jugée à part) ;
// strider.json (strider_parent_jockey, idem) ; warden.json `spawn_emerging`/`emerged`/
// `entity_spawned` (emerging, pushable) ; bee.json `attacked`/`calmed_down` (angry_bee,
// take_nearest_target : colère, durée jugée par le jeu) ; magma_cube.json, slime.json
// `become_aggressive`/`become_calm` ; iron_golem.json `from_village` (village_created : la
// forme actuelle d'un golem sans `PlayerCreated`, les natifs d'avant 1.x n'en portent aucun —
// un golem du JOUEUR devenu « du village » montrerait `player_created` dans l'écart) ;
// villager_v2.json, horaires (`*schedule*` : rejoués par le scheduler) ; wolf.json `spawn_*` (groupe de robe : la
// robe est jugée par `Variant`, que le client affiche ; les loups natifs d'avant 1.20.80 n'ont pas ce groupe).
const PASSAGERS_C19 = /^(minecraft:can_have_equipment|alert_for_attack_targets|minecraft:wild_child_ocelot_spawn|minecraft:spider_([a-z]+_)?jockey|minecraft:strider_parent_jockey|emerging|pushable|angry_bee|take_nearest_target|minecraft:slime_(calm|aggressive)|minecraft:village_created|minecraft:wolf_(pale|ashen|black|chestnut|rusty|snowy|spotted|striped|woods)|[a-z_]*schedule[a-z_]*)$/;
// Groupes réglés par un CAPTEUR d'après l'objet tenu (l'équipement est jugé à part) :
// skeleton.json, stray.json, bogged.json `environment_sensor` (`has_ranged_weapon` false →
// `melee_mode`, sinon `ranged_mode` selon la difficulté) ; drowned.json : mode et table
// d'équipement d'apparition (`as_adult` / `as_ranged_adult`, `mode_switcher`).
const ARC = /^minecraft:(melee_attack|ranged_attack|ranged_attack_hard)$/;
const PASSAGERS_ESPECE = {
  'minecraft:skeleton': ARC, 'minecraft:stray': ARC, 'minecraft:bogged': ARC,
  'minecraft:drowned': /^minecraft:(melee_mode|ranged_mode|mode_switcher|melee_equipment|ranged_equipment)$/,
};
// Valeur que le jeu prend quand la clé MANQUE (Java : `Tame` faux ; délais de conversion et fin de
// colère à −1 = aucun ; Bedrock : lien d'acteur −1 = aucun).
const DEFAUT_SI_ABSENT = {
  Tame: ['0'], ConversionTime: ['-1'], DrownedConversionTime: ['-1'], anger_end_time: ['-1'],
  OwnerNew: ['-1'], OwnerID: ['-1'], TargetID: ['-1'], LeasherID: ['-1'],
  // R122e-B7 : minuteries de conversion Java (ConversionTracker, jar 26.3) — `InWaterTime` / `FreezingTime` lus à 0 en l'absence de la clé et remis à −1
  // (« pas dans l'eau / la neige ») au premier tick hors de l'eau ; `StrayConversionTime` lu à −1. Serveur 26.3 : noyé, zombie, zombie-villageois,
  // squelette invoqués SANS ces clés → réenregistrés à −1 (_work-banc-mutations/audit-bench-corr/serveur-java/resultats-1.tsv).
  InWaterTime: ['-1'], FreezingTime: ['-1'], StrayConversionTime: ['-1'],
};
// R122e-B3 / B9 — preuves rangées dans la table de gravité (`absence_proven`, docs/reference/impact-classes.v1.json, version 1.26) :
//  • Java `PersistenceRequired` n'est lu que par `Mob` (bytecode 26.3 ; serveur : coussin et porte-armure invoqués avec la clé → non gardée) : sur un
//    autre type, la clé est sans effet, quelle que soit sa valeur ;
//  • Bedrock `Persistent` n'agit que par le composant `minecraft:despawn` : sur un type dont la définition (BDS 1.26.66.1) n'en a aucun, sans effet ;
//  • constantes posées par la définition Bedrock (`minecraft:strength` max 5 dans chacun des groupes de force du lama et du lama de marchand) : la même
//    valeur, perdue ou ajoutée, est reposée par le jeu. (`MarkVariant` retiré : le BDS réenregistre 0 un lama de marchand chargé sans la clé.)
const ABSENCE = (() => { const a = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/impact-classes.v1.json', import.meta.url)), 'utf8')).absence_proven || {};
  return { jamaisRetireJava: a.java?.PersistenceRequired?.jamais_retire_types ? new RegExp(a.java.PersistenceRequired.jamais_retire_types) : null, mobJava: a.java?.PersistenceRequired?.lu_par_types ? new RegExp(a.java.PersistenceRequired.lu_par_types) : null, sansDespawn: a.bedrock?.Persistent?.sans_effet_types ? new RegExp(a.bedrock.Persistent.sans_effet_types) : null, constantes: a.bedrock?.constantes_definition || {} }; })();
const sansSuffixe = (x) => String(x).replace(/^"|"$/g, '').replace(/[bsLfd]$/, '');
// Bedrock : `Variant` posé par le composant `minecraft:variant` du groupe de métier (villager_v2.json,
// zombie_villager_v2.json 1.26.20 : mêmes valeurs) ; le nombre sur disque d'un natif est souvent
// périmé (30 villageois zombies natifs R01 sur 87 à 0) et le jeu le remplace au chargement.
const VARIANT_DU_METIER = { unskilled: 0, farmer: 1, fisherman: 2, shepherd: 3, fletcher: 4, librarian: 5, cartographer: 6, cleric: 7, armorer: 8, weaponsmith: 9, toolsmith: 10, butcher: 11, leatherworker: 12, mason: 13, nitwit: 14 };
// Cochon (pig.json 1.26.30) et bogged (bogged.json 1.26.30) : AUCUN composant `minecraft:variant`
// (la variante climatique du cochon est la propriété `minecraft:climate_variant`) → `Variant` inerte.
const SANS_VARIANT = new Set(['minecraft:pig', 'minecraft:bogged']);
const METIERS = /^(farmer|fisherman|shepherd|fletcher|librarian|cartographer|cleric|armorer|weaponsmith|toolsmith|butcher|leatherworker|mason|nitwit)$/;
// (strider.json : capteur de lave ; wolf.json `spawn_*` : wolf_leashable, `on_tame` : collier ;
// husk.json : not_on_camel_husk ; sheep.json : groupe de teinte, que les natifs eux-mêmes
// désaccordent de `Color` (sheep_gray avec Color 8) — la teinte est jugée par `Color`.)
// (bee.json : find_flower_timeout, find_hive_event/timeout, seek_shelter, abort_sheltering,
// exited_hive… basculent ces groupes de trajet ; `has_nectar`, l'état réel, n'en fait pas partie.)
// (drowned.json `as_adult` : wander_mode ; zombie.json `stop_transforming` : capteur de noyade ;
// villager_v2.json `spawn_from_village` / `ageable_grow_up` : adult — un bébé ↔ adulte reste
// visible par `baby`, qui n'est pas dans cette liste.)
const parse = (s) => { if (s === undefined) return undefined; try { return JSON.parse(s); } catch { return undefined; } };
const isEmpty = (x) => x && typeof x === 'object' && !Array.isArray(x) && (x.Count === 0 || x.Name === '');

const RANG = { TECHNICAL: 0, MINOR: 1 };
// Classe d'un écart de piles : TECHNICAL (champs sans effet), MINOR (ancien nom Bedrock absent
// du registre actuel, renommé par le jeu — règle 40 : pas de table neutre de ces renommages,
// donc non prouvé), sinon null.
function itemsClass(a, b, dropBlock) {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return null;
    let pire = 'TECHNICAL';
    for (let i = 0; i < a.length; i++) { const c = itemsClass(a[i], b[i], dropBlock); if (!c) return null; if (RANG[c] > RANG[pire]) pire = c; }
    return pire;
  }
  if (isEmpty(a) && isEmpty(b)) return 'TECHNICAL';
  const d = itemDiff(a, b, { dropBlock });
  if (d !== null && (d.length === 0 || technicalOnly(d))) return 'TECHNICAL';
  // Table 1.8 : même normalisation que la famille item_stack (`Potion` qui redit l'aux, cases vides…).
  if (dropBlock) { const canon = (x) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)); if (canon(normePile(a)) === canon(normePile(b))) return 'TECHNICAL'; }
  if (d !== null) return null;
  const na = a?.Name ?? a?.id, nb = b?.Name ?? b?.id;
  if (!na || !nb || na === nb || !isLegacyBedrockItem(na)) return null;
  const sans = (x) => { const o = { ...x }; delete o.Name; delete o.id; delete o.Damage; delete o.Block; return o; };
  const d2 = itemDiff(sans(a), sans(b), { dropBlock });
  return d2 !== null && (d2.length === 0 || technicalOnly(d2)) ? 'MINOR' : null;
}

// Forme Java (`id`, `base`, `modifiers`) : nombres comparés à la précision du flottant 32 bits que
// Bedrock stocke (Math.fround) ; une entrée sans modificateur présente d'un seul côté → MINOR
// (sa valeur par défaut d'espèce n'est pas prouvée ici).
// R115-16 : valeur que le jeu prend quand l'entrée MANQUE, par espèce (DefaultAttributes, jar 26.3). Avant, toute entrée sans modificateur présente d'un seul
// côté était « mineure », une vitesse personnalisée perdue comprise.
const ATTR_JAVA = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-attributs-defaut-26.3.v1.json', import.meta.url)), 'utf8')).especes;
const attributJava = (espece, id) => ATTR_JAVA[espece]?.[String(id).includes(':') ? id : `minecraft:${id}`];
// R125-E1 (réaudit R123, décision E-1) : le modificateur `minecraft:random_spawn_bonus` (portée de suivi tirée à l'apparition, Mob.finalizeSpawn, ±quelques %)
// est le seul dont la perte est MINEURE — même règle que `RandomSpawnBonus` côté Bedrock ; tout autre modificateur perdu ou changé garde la classe de la table.
const BONUS_APPARITION_JAVA = 'minecraft:random_spawn_bonus';
const bonusPerduJava = (x, y) => { const sans = (l) => JSON.stringify((l || []).filter((m) => m?.id !== BONUS_APPARITION_JAVA).map((m) => [m.id, m.operation, Math.fround(Number(m.amount))]).sort());
  return (x.modifiers || []).some((m) => m?.id === BONUS_APPARITION_JAVA) && !(y.modifiers || []).some((m) => m?.id === BONUS_APPARITION_JAVA) && sans(x.modifiers) === sans(y.modifiers); };
function attributesJava(a, b, espece = null, derives = null) {
  const f = (x) => Math.fround(Number(x ?? NaN));
  const by = (l) => Object.fromEntries(l.filter((x) => x && x.id).map((x) => [x.id, x]));
  const mods = (x) => JSON.stringify((x.modifiers || []).map((m) => [m.id, m.operation, f(m.amount)]).sort());
  const A = by(a), B = by(b);
  let cls = 'TECHNICAL';
  for (const n of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[n], y = B[n], defaut = derives?.[String(n).includes(':') ? n : `minecraft:${n}`] ?? attributJava(espece, n); // (R122e-B12) valeur que le jeu repose d'après l'état de l'entité
    if (x && y) {
      if (f(x.base) !== f(y.base) && !(x.base === undefined || y.base === undefined)) return null;
      if (mods(x) !== mods(y)) { if (!(bonusPerduJava(x, y) || bonusPerduJava(y, x))) return null; cls = 'MINOR'; }
      if (x.base === undefined || y.base === undefined) { if (defaut !== undefined && f((x.base === undefined ? y : x).base ?? defaut) !== f(defaut)) return null; cls = 'MINOR'; }
      continue;
    }
    const seul = x || y;
    // R125-E1 : entrée présente d'un seul côté qui ne porte que le bonus aléatoire d'apparition, sur la base de l'espèce → MINOR (même règle que Bedrock)
    if (seul.modifiers?.length && seul.modifiers.every((m) => m?.id === BONUS_APPARITION_JAVA) && defaut !== undefined && f(seul.base ?? defaut) === f(defaut)) { cls = 'MINOR'; continue; }
    if (seul.modifiers?.length) return null;
    if (defaut === undefined || seul.base === undefined) { cls = 'MINOR'; continue; } // (espèce ou attribut hors de la table : défaut non établi)
    if (f(seul.base) !== f(defaut)) return null; // valeur PERSONNALISÉE perdue ou ajoutée : gravité de la table
  }
  return cls;
}

// Mission 13/12 (L05) : valeurs par défaut des attributs de chaque espèce (serveur officiel : tools/reference/build-attributs-bds.mjs).
const ATTR_BDS = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/bedrock-attributs-defaut-bds.v1.json', import.meta.url)), 'utf8'));
/**
 * Une entrée d'attribut présente d'un seul côté, sans modificateur, est-elle celle que le jeu REPOSE depuis les composants de l'espèce ?
 * Oui seulement si sa valeur est une valeur fixe de l'espèce (composant ou groupe) ou, quand aucun composant de l'espèce ne le définit, le
 * défaut du moteur (mesuré sur les acteurs natifs). Une valeur tirée au hasard dans une plage (vitesse, saut du cheval) n'est pas reposée. Avant : toute entrée seule était « technique » — une vitesse de déplacement personnalisée perdue n'était qu'un bruit.
 */
const valeurReposee = (id, x) => { const d = ATTR_BDS.especes[id]?.[x.Name], v = Math.fround(Number(x.Base)); return d ? d.valeurs.some((y) => Math.fround(y) === v) : ATTR_BDS.moteur[x.Name] !== undefined && Math.fround(ATTR_BDS.moteur[x.Name]) === v; };
function attributes(a, b, entityId = null, derives = null) {
  if (!Array.isArray(a) || !Array.isArray(b)) return null;
  if ([...a, ...b].some((x) => x && x.id !== undefined)) return attributesJava(a, b, entityId, derives);
  const by = (l) => Object.fromEntries(l.filter((x) => x && x.Name).map((x) => [x.Name, x]));
  const A = by(a), B = by(b);
  // R115-16 : chaque différence ÉLÉMENTAIRE (base, modificateurs, valeur courante, bornes) est classée pour elle-même ; une dérogation n'excuse que la
  // différence qu'elle explique. Avant : un modificateur perdu rendait « mineure » l'entrée entière, santé tombée de 20 à 1 comprise.
  const plain = (x) => !x.Modifiers?.length && Number(x.Base) === Number(x.Current);
  const mods = (x) => JSON.stringify(x.Modifiers || []);
  const bonusSeul = (x) => x?.Modifiers?.length > 0 && x.Modifiers.every((m) => m?.Name === 'RandomSpawnBonus'); // tirage d'apparition : seul modificateur dont la perte est mineure
  let cls = 'TECHNICAL';
  for (const n of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[n], y = B[n];
    if (x && y) {
      // Hoglin : deux formes natives de `knockback_resistance` (51 à 0, 23 à 0.6 = hoglin.json) — n'explique que la base et la valeur courante qui la suit.
      // R116 (T17) : la preuve (hoglin.json) ne vaut que pour le hoglin — avant, appliquée à toute espèce (cochon compris)
      // R128-68 : aucun effet en jeu — vitesse d'un porte-armure (il ne se déplace pas) ; résistance au recul déjà totale des deux côtés (dragon : 100 → 1)
      if (JSON.stringify(x.Modifiers || []) === JSON.stringify(y.Modifiers || []) && ((entityId === 'minecraft:armor_stand' && /movement$/.test(n)) || (n === 'minecraft:knockback_resistance' && Number(x.Current) >= 1 && Number(y.Current) >= 1))) { cls = 'MINOR'; continue; }
      const hoglin = entityId === 'minecraft:hoglin' && n === 'minecraft:knockback_resistance' && Number(x.Base) === 0 && Math.fround(Number(y.Base)) === Math.fround(0.6);
      if (Number(x.Base) !== Number(y.Base)) { if (!hoglin) return null; cls = 'MINOR'; }
      const modsPerdus = mods(x) !== mods(y); if (modsPerdus) { if (!(bonusSeul(x) && !y.Modifiers?.length)) return null; cls = 'MINOR'; }
      // bornes : constantes du moteur, écrites de deux façons par les natifs (2048 ou 3e38) — sauf pour une jauge, où `Max` est la santé maximale de l'animal
      if (JAUGE.test(n)) for (const b2 of ['Max', 'Min']) if (x[b2] !== undefined && y[b2] !== undefined && Math.fround(Number(x[b2])) !== Math.fround(Number(y[b2]))) return null;
      // valeur courante : inchangée, ou recalculée parce que la base ou le bonus a changé (jamais une jauge : santé, faim, expérience)
      if (Number(x.Current) !== Number(y.Current) && !((modsPerdus || hoglin) && !JAUGE.test(n) && Math.fround(Number(y.Current)) === Math.fround(Number(y.Base)))) return null;
      continue;
    }
    const seul = x || y;
    if (plain(seul) && valeurReposee(entityId, seul)) continue;
    if (plain(seul)) return null; // (L05) valeur personnalisée ou tirée au hasard, perdue ou ajoutée : gravité de la table
    if (x && bonusSeul(x) && !JAUGE.test(n) && valeurReposee(entityId, x)) { cls = 'MINOR'; continue; } // la base est reposée par le jeu, le bonus d'apparition est perdu
    return null;
  }
  return cls;
}
const JAUGE = /^minecraft:(health|absorption|player\.(hunger|saturation|exhaustion|level|experience))$/;

// Table 1.7 (J02/J04 c19) — CAVALIERS (`Passengers`, Java) : même nombre, même espèce, et chaque
// cavalier ne diffère que par ce que la table range déjà hors MAJEUR pour une entité de premier
// niveau : clés volatiles (VOLATILE_JAVA_ENTITY_KEYS), 0/−1/faux perdus (zero_lost_is_technical,
// délais de conversion −1), listes d'équipement d'ancien format vides, attributs
// (attributesJava, `attributes`/`Attributes` table 1.6), cavaliers imbriqués (récursion).
function passagersJava(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return null;
  let pire = 'TECHNICAL';
  const monte = (c) => { if (RANG[c] > RANG[pire]) pire = c; };
  const lireAttr = (x) => (Array.isArray(x?.attributes) ? x.attributes : []); // (R115-16 : `Attributes` d'ancien format n'est pas lu par le jeu)
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (!x || !y || x.id !== y.id) return null;
    let attrVu = false;
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (VOLATILE_JAVA_ENTITY_KEYS.has(k)) continue;
      const u = x[k], v = y[k];
      if (JSON.stringify(u) === JSON.stringify(v)) continue;
      // (F20) valeur nulle perdue : seulement une clé dont l'absence est PROUVÉE lue comme nulle pour ce type ; −1 : délais connus
      // (DEFAUT_SI_ABSENT). Avant : tout 0, −1 ou faux d'un cavalier était sans effet, quel que soit le champ.
      if (v === undefined && ((u === 0 || u === false) ? zeroProuve('java', k, x.id) : DEFAUT_SI_ABSENT[k]?.includes(String(u)))) continue;
      if ((u === undefined) !== (v === undefined) && estDefautSimple('java', 'entity', x.id, k, u ?? v)) continue; // (R128-31)
      if (k === 'Health' && u !== undefined && v !== undefined) { const m = vieMaxJava(x, x.id), n = vieMaxJava(y, y.id); if (m !== undefined && n !== undefined && Math.min(Number(u), m) === Math.min(Number(v), n)) continue; } // (R128-36) vie bornée au même maximum
      // clés de l'ancien format ajoutées : non lues par 26.3 (voir keyDetails) ; l'équipement, les effets et les attributs modernes sont comparés par leurs clés
      if (u === undefined && /^(ArmorItems|HandItems|ArmorDropChances|HandDropChances|ActiveEffects)$/.test(k)) continue;
      // Balise privée du convertisseur (`WSBedrock…`) : clé inconnue de Java, ignorée au chargement.
      if (u === undefined && cleInconnueDuJeu('java', k)) continue; // audit r114 (I20) : critère neutre (inconnue du jeu), plus de préfixe de marque
      // Nom : composant texte réduit à `{"text": s}` ≡ la chaîne s (même affichage).
      if (k === 'CustomName' && typeof u === 'string' && v && typeof v === 'object' && Object.keys(v).length === 1 && v.text === u) continue;
      if (k === 'attributes' || k === 'Attributes') {
        if (attrVu) continue;
        attrVu = true;
        const c = attributesJava(lireAttr(x), lireAttr(y), x.id);
        if (!c) return null;
        monte(c);
        continue;
      }
      if (k === 'Passengers') { const c = passagersJava(u, v); if (!c) return null; monte(c); continue; }
      return null;
    }
  }
  return pire;
}

// Liens vers un acteur (Bedrock) : un JOUEUR reçoit un nouvel `UniqueID` à chaque conversion
// J→B ; le lien est intact s'il désigne le MÊME joueur (même clé `~local_player` /
// `player_server_<id>`) à la source et au retour.
const LIEN = /^(OwnerNew|OwnerID|TargetID|LeasherID)$/;
const longTexte = (x) => String(Array.isArray(x) ? x.join(':') : x).replace(/L$/, '');

// Table de gravité : classe d'une clé de premier niveau, pour les composés dont le contenu est une entité complète (abeille en ruche).
let _cles = null;
const classeTable = (k) => { _cles ||= (() => { const t = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/impact-classes.v1.json', import.meta.url)), 'utf8')); return { r: t.data_keys.filter((x) => !x.ids || new RegExp(x.ids).test('minecraft:bee')).map((x) => [new RegExp(x.match), x.class]), d: t.data_default }; })(); return (_cles.r.find(([re]) => re.test(k)) || [null, _cles.d])[1]; }; // (table 1.30) règles à `ids` : seulement si elles visent l'abeille
function classeAbeille(x, y) {
  if (x?.ActorIdentifier !== y?.ActorIdentifier || Number(x?.TicksLeftToStay) !== Number(y?.TicksLeftToStay)) return null;
  const A = x.SaveData || {}, B = y.SaveData || {}; let pire = 'TECHNICAL';
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (VOLATILE_BEDROCK_ENTITY_KEYS.has(k) || JSON.stringify(A[k]) === JSON.stringify(B[k])) continue;
    if (k === 'CustomName' && !A[k] && !B[k]) continue;
    if (B[k] === undefined && [0, '', false].includes(A[k]) && zeroProuve('bedrock', k, 'minecraft:bee')) continue; // (même règle que pour une entité)
    if ((A[k] === undefined) !== (B[k] === undefined) && estDefautSimple('bedrock', 'entity', 'minecraft:bee', k, A[k] ?? B[k])) continue; // (R128-31)
    const s = (v) => (v === undefined ? undefined : JSON.stringify(v)); let c = keyDetail(k, s(A[k]), s(B[k]), 'bedrock', { entityId: 'minecraft:bee' }) ?? classeTable(k);
    if (c === 'TRANSIENT') c = 'MINOR'; // (au plus mineur dans un composé : la ruche n'a que trois rangs)
    if (RANG[c] === undefined) return null; if (RANG[c] > RANG[pire]) pire = c;
  }
  return pire;
}

/** Bloc porté Java sous une forme canonique : null = aucun (absent ou air), undefined = encodage non reconnu. */
function blocPorteJava(v) {
  if (v === undefined || v === null) return null;
  const nom = typeof v === 'string' ? v : v && typeof v === 'object' && !Array.isArray(v) ? [v.Name, v.id].find((x) => typeof x === 'string') : undefined;
  if (typeof nom !== 'string' || !/^([a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(nom)) return undefined;
  const n = nom.includes(':') ? nom : `minecraft:${nom}`; if (/^minecraft:(air|cave_air|void_air)$/.test(n)) return null;
  const p = typeof v === 'object' ? v.Properties ?? v.properties ?? {} : {}; return JSON.stringify([n, Object.keys(p).sort().map((x) => [x, String(p[x])])]);
}
/** R122e-B12 — attributs reposés par le jeu Java 26.3 d'après l'état sauvegardé de l'entité, ou null. */
export function attributsDerives(entityId, eSem) {
  const n = (x) => { const v = Number(String(parse(x) ?? '').replace(/[bsLfd]$/, '')); return Number.isFinite(v) && String(parse(x) ?? '') !== '' ? v : undefined; };
  if (entityId === 'minecraft:magma_cube') { const s = n(eSem?.Size); return s === undefined ? null : { 'minecraft:armor': 3 * (s + 1) }; }
  if (entityId === 'minecraft:rabbit' && n(eSem?.RabbitType) === 99) return { 'minecraft:armor': 8 };
  return null;
}
/** Classe descendue d'une clé qui diffère au retour, ou null (la table décide). */
export function keyDetail(k, eSem, gSem, sourceEdition, { joueurs, entityId, derives } = {}) {
  const a = parse(eSem), b = parse(gSem);
  // Liste de contenu VIDE ajoutée (ruche sans abeille `Occupants: []`) = même état qu'absente.
  const videL = (x) => (Array.isArray(x) && !x.length) || (x && typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length);
  if (/^(Occupants|Items|ChestItems|Bees|bees|mobEffects|ActiveEffects)$/.test(k) && ((a === undefined && videL(b)) || (b === undefined && videL(a)))) return 'TECHNICAL';
  // R115-15 (retour) : bloc porté par l'enderman — le jeu 26.3 lit `minecraft:air` comme « aucun bloc » (Enderman.readAdditionalSaveData, filtre isAir :
  // docs/reference/java-preuves-r115-26.3.txt § 3) ; même bloc sous une autre forme (chaîne ou composé) = même état. Avant : air ajouté = écart.
  if (k === 'carriedBlockState') { const n = blocPorteJava(a), m = blocPorteJava(b); if (n !== undefined && m !== undefined && n === m) return 'TECHNICAL'; }
  // Table 1.7 : clé écrite d'un seul côté avec la valeur que le jeu prend quand elle MANQUE.
  if ((a === undefined) !== (b === undefined) && DEFAUT_SI_ABSENT[k] && DEFAUT_SI_ABSENT[k].includes(String(a ?? b).replace(/[Lbs]$/, ''))) return 'TECHNICAL';
  // R122e-B3 : drapeau de persistance que CE type ne lit pas (Java, hors Mob) ou qui n'y agit pas (Bedrock, définition sans `minecraft:despawn`)
  if (k === 'PersistenceRequired' && sourceEdition === 'java' && entityId && ABSENCE.mobJava && !ABSENCE.mobJava.test(entityId)) return 'TECHNICAL';
  if (k === 'PersistenceRequired' && sourceEdition === 'java' && ABSENCE.jamaisRetireJava?.test(entityId)) return 'MINOR'; // (R128-34) espèce que le jeu ne retire jamais
  if (k === 'Persistent' && sourceEdition === 'bedrock' && entityId && ABSENCE.sansDespawn?.test(entityId)) return 'TECHNICAL';
  // R122e-B9 : constante d'un composant permanent de la définition Bedrock, perdue ou ajoutée À CETTE valeur (une autre valeur reste un écart)
  { const c = sourceEdition === 'bedrock' ? ABSENCE.constantes[entityId]?.[k] : undefined; if (c !== undefined && (a !== undefined || b !== undefined) && [a, b].every((x) => x === undefined || sansSuffixe(x) === String(c))) return 'TECHNICAL'; }
  // R122e-B10 : état de bloc d'une TNT amorcée — chaîne ou composé, même bloc et mêmes propriétés pour le jeu (serveur 26.3 : `"minecraft:tnt"` et
  // `{Name:"minecraft:tnt"}` relus tous deux `"minecraft:tnt"`) ; une autre forme du même état n'est pas une perte
  if (k === 'block_state' && sourceEdition === 'java' && entityId === 'minecraft:tnt' && a !== undefined && b !== undefined) { const n = blocPorteJava(a), m = blocPorteJava(b); if (n !== undefined && m !== undefined && n === m) return 'TECHNICAL'; }
  if (a === undefined || b === undefined) return null;
  if (LIEN.test(k) && joueurs) {
    const ja = joueurs.source.get(longTexte(a)), jb = joueurs.roundtrip.get(longTexte(b));
    if (ja || jb) return ja && ja === jb ? 'TECHNICAL' : null;
    // R128-55 : un nœud de laisse n'a pas d'autre identité que son poteau — attaché au nœud du même bloc = même attache, même si la sortie a deux nœuds au même endroit (je2be, B02)
    if (k === 'LeasherID') { const u = joueurs.acteurs?.source.get(longTexte(a)), v = joueurs.acteurs?.roundtrip.get(longTexte(b)); if (u?.id === 'minecraft:leash_knot' && v?.id === u.id && u.pos.length === 3 && v.pos.length === 3 && u.pos.every((x, i) => Math.floor(x) === Math.floor(v.pos[i]))) return 'TECHNICAL'; }
    // Mission 13/12 (L10) : l'IDENTITÉ prouvée (appariement des entités au retour) prime sur la ressemblance — renumérotation légitime si
    // l'acteur lié est la cible appariée de l'acteur source ; autre acteur = relation différente (gravité de la table), même s'il ressemble.
    const id = joueurs.identite?.get(longTexte(a));
    if (id !== undefined) return id === longTexte(b) ? 'TECHNICAL' : null;
    // Table 1.8 : même acteur (type, place à 1 bloc près), ou cible absente des deux mondes.
    const ac = joueurs.acteurs;
    if (!ac) return null;
    const sa = ac.source.get(longTexte(a)), sb = ac.roundtrip.get(longTexte(b));
    if (!sa && !sb) return 'TECHNICAL';
    const n = (x) => x.replace('minecraft:', '').replace('_v2', '');
    return sa && sb && n(sa.id) === n(sb.id) && sa.pos.length === 3 && sb.pos.length === 3
      && Math.hypot(sa.pos[0] - sb.pos[0], sa.pos[1] - sb.pos[1], sa.pos[2] - sb.pos[2]) <= 1 ? 'TECHNICAL' : null;
  }
  if (ITEM_KEYS.test(k)) return itemsClass(a, b, sourceEdition === 'bedrock');
  if (k === 'definitions' && Array.isArray(a) && Array.isArray(b)) {
    const n = (l) => l.filter((x) => x !== '+' && x !== '-');
    if (JSON.stringify(n(a)) === JSON.stringify(n(b))) return 'TECHNICAL';
    // Groupes ACTIFS une fois la liste rejouée (`+g` ajoute, `-g` retire) : mêmes groupes dans
    // un autre ordre → TECHNICAL ; écart limité aux groupes que le jeu repose lui-même par
    // minuterie ou horloge (BDS 1.26.36.1 : horaires du villageois, recharge d'attaque…) → MINOR.
    const actifs = (l) => { const s = new Set(); for (const x of l) { if (x.length < 2) continue; if (x[0] === '+') s.add(x.slice(1)); else if (x[0] === '-') s.delete(x.slice(1)); } return s; };
    const A = actifs(a), B = actifs(b);
    const ecart = [...A].filter((x) => !B.has(x)).concat([...B].filter((x) => !A.has(x)));
    if (!ecart.length) return 'TECHNICAL';
    // `unskilled` resté actif à côté d'un métier des deux côtés (natif : `+unskilled … +farmer`) :
    // c'est le groupe de métier qui pose `minecraft:variant` en dernier.
    const memeMetier = [...A].some((x) => METIERS.test(x) && B.has(x));
    const parEspece = PASSAGERS_ESPECE[entityId];
    return ecart.every((x) => PASSAGERS.test(x) || PASSAGERS_C19.test(x) || (parEspece && parEspece.test(x)) || (x === 'unskilled' && memeMetier)) ? 'MINOR' : null;
  }
  if (k === 'Attributes' || k === 'attributes') return attributes(a, b, entityId, derives);
  if (k === 'Passengers' && sourceEdition === 'java') return passagersJava(a, b);
  // Effets : mêmes effets, durées et niveaux ; seul le suivi d'affichage `FactorCalculationData`
  // (fondu de l'obscurité) n'existe pas côté Java. (R127-26) De même `DurationEasy/Normal/Hard` (durées d'origine par difficulté, 0 porteur Java) quand
  // `Duration`, la durée restante, est la même : écart gardé, MINEUR — son effet en jeu après un changement de difficulté n'est pas mesuré.
  if (k === 'ActiveEffects' && Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    const sans = (l) => JSON.stringify(l.map((e) => { const o = { ...e }; delete o.FactorCalculationData; for (const d of ['DurationEasy', 'DurationNormal', 'DurationHard']) delete o[d]; /* (R127-26) */ return Object.keys(o).sort().map((q) => [q, o[q]]); }));
    return sans(a) === sans(b) ? 'MINOR' : null;
  }
  // Ruche : mêmes abeilles (type, durée, nectar) ; le reste de `SaveData` est refait par le jeu à la
  // sortie de la ruche, et les groupes ne diffèrent que par des passagers.
  if (k === 'Occupants' && Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    // R115-16 : chaque différence de chaque abeille est classée comme celle d'une entité de premier niveau (avant : `SaveData` entier « mineur » hors nom et
    // groupes — une santé tombée de 20 à 1, une étiquette perdue passaient) ; abeilles associées par leur contenu (l'ordre n'a pas de sens).
    const c = a.map((x) => b.map((y) => classeAbeille(x, y))); const t = (x) => JSON.stringify(x);
    const m = affectationCanonique(a, b, t, t, (i, j) => (c[i][j] === null ? 100 : RANG[c[i][j]])); let pire = 'TECHNICAL';
    for (const [i, j] of m) { if (c[i][j] === null) return null; if (RANG[c[i][j]] > RANG[pire]) pire = c[i][j]; }
    return m.size === a.length ? pire : null;
  }
  // Échanges Bedrock : `Damage` 32767 = « toute valeur » sur un objet DEMANDÉ ; les natifs R01
  // écrivent indifféremment 0 ou 32767 pour le même objet (1 004 émeraudes à 0, 492 à 32767).
  // Mêmes offres une fois 32767 ramené à 0 sur buyA/buyB (piles comparées par itemsClass) → classe des piles.
  if (k === 'Offers' && Array.isArray(a?.Recipes) && Array.isArray(b?.Recipes) && a.Recipes.length === b.Recipes.length) {
    // Prix affiché = `buyCountA`/`buyCountB` (décidé et vérifié en jeu le 02/11/2026 : mêmes prix dans
    // les 3 mondes alors que `buyA.Count` vaut 17 pour un `buyCountA` de 24 dans ce vieux monde).
    const prix = (r) => {
      const o = { ...r };
      if (o.buyA && o.buyCountA !== undefined) o.buyA = { ...o.buyA, Count: o.buyCountA };
      if (o.buyB && o.buyCountB !== undefined && o.buyB.Count) o.buyB = { ...o.buyB, Count: o.buyCountB };
      return o;
    };
    a.Recipes = a.Recipes.map(prix); b.Recipes = b.Recipes.map(prix);
    const joker = (x) => (x && Number(x.Damage) === 32767 ? { ...x, Damage: 0 } : x);
    const sansPiles = (r) => { const o = { ...r }; delete o.buyA; delete o.buyB; delete o.sell; return o; };
    let pire = 'TECHNICAL';
    for (let i = 0; i < a.Recipes.length; i++) {
      let x = a.Recipes[i], y = b.Recipes[i];
      // Table 1.7 : multiplicateur de prix du 2e objet. Java n'en a qu'un (`priceMultiplier`) ; 191 offres
      // natives R01 à deux objets sur 197 portent pmB = pmA, 6 (anciennes) portent 0 → MINOR.
      if (x.buyB && Number(x.priceMultiplierB) === 0 && Number(y.priceMultiplierB) === Number(y.priceMultiplierA) && Number(x.priceMultiplierA) === Number(y.priceMultiplierA)) {
        x = { ...x, priceMultiplierB: y.priceMultiplierB };
        if (RANG.MINOR > RANG[pire]) pire = 'MINOR';
      }
      const d = itemDiff(sansPiles(x), sansPiles(y));
      if (d === null || d.length) return null;
      for (const p of ['buyA', 'buyB', 'sell']) {
        if (x[p] === undefined && y[p] === undefined) continue;
        const c = itemsClass(p === 'sell' ? x[p] : joker(x[p]), p === 'sell' ? y[p] : joker(y[p]), sourceEdition === 'bedrock');
        if (!c) return null;
        if (RANG[c] > RANG[pire]) pire = c;
      }
    }
    return pire;
  }
  return null;
}

/** `key_detail` d'une preuve : { clé: classe } pour les clés dont la gravité descend. */
export function keyDetails(keys, eSem, gSem, sourceEdition, opts = {}) {
  const out = {};
  const entityId = parse(eSem?.identifier ?? eSem?.id);
  // R116 (lot B, K01/C21) : `opts.fideles` = { e, g } formes lues par le jeu (gameReadMap) — une clé dont la forme fidèle diffère alors que les projections
  // sont ÉGALES ne reçoit aucune dérogation (la table décide) : l'égalité d'une projection réductrice n'explique pas la différence.
  const projEgale = (k) => opts.fideles && opts.fideles.e?.[k] !== opts.fideles.g?.[k] && eSem?.[k] !== undefined && eSem?.[k] === gSem?.[k];
  // R122e-B12 : attributs que le jeu Java REPOSE au chargement d'après l'état de l'entité (serveur 26.3 : cube de magma `Size` n → armure 3 × (n + 1) quand
  // l'attribut manque ; lapin tueur `RabbitType` 99 → armure 8, même écrite autrement) — la valeur source égale à celle-là, perdue, n'est pas une perte
  const derives = sourceEdition === 'java' ? attributsDerives(entityId, eSem) : null;
  for (const k of keys) { if (projEgale(k)) continue; const c = keyDetail(k, eSem?.[k], gSem?.[k], sourceEdition, { ...opts, entityId, derives }); if (c) out[k] = c; }
  // Table 1.7 — `Variant` Bedrock : inerte (espèce sans composant `minecraft:variant`) ou imposé par le
  // MÊME groupe de métier actif des deux côtés (voir VARIANT_DU_METIER).
  if (sourceEdition === 'bedrock' && keys.includes('Variant') && !out.Variant) {
    if (SANS_VARIANT.has(entityId)) out.Variant = 'TECHNICAL';
    else if (entityId === 'minecraft:villager_v2' || entityId === 'minecraft:zombie_villager_v2') {
      const actifs = (l) => { const s = []; for (const x of Array.isArray(l) ? l : []) { if (typeof x !== 'string' || x.length < 2) continue; const n = x.slice(1); if (VARIANT_DU_METIER[n] === undefined) continue; if (x[0] === '+') { const i = s.indexOf(n); if (i >= 0) s.splice(i, 1); s.push(n); } else if (x[0] === '-') { const i = s.indexOf(n); if (i >= 0) s.splice(i, 1); } } return s.at(-1); };
      const mA = actifs(parse(eSem?.definitions)), mB = actifs(parse(gSem?.definitions));
      if (mA && mA === mB && Number(parse(gSem?.Variant)) === VARIANT_DU_METIER[mB]) out.Variant = 'TECHNICAL';
    }
  }
  // R115-16 — clés d'ANCIEN format encore présentes dans une sortie Java. Les tables 1.6 à 1.8 les tenaient pour équivalentes aux modernes (« le DataFixer du
  // jeu les migre »). Or les mondes Java sont lus APRÈS ce DataFixer : ce qui reste est dans un chunk déjà déclaré à la version courante (mesuré : WorldSwitch
  // c33, J02_retour, chunks d'entités DataVersion 5023), que le jeu ne migre pas ; 26.3 ne lit que `attributes`, `active_effects`, `equipment` (jar :
  // LivingEntity.readAdditionalSaveData). La clé ancienne AJOUTÉE est donc sans effet ; la clé moderne est jugée telle que le jeu la lit.
  if (sourceEdition === 'java') {
    for (const k of ['Attributes', 'ActiveEffects', 'HandItems', 'ArmorItems', 'HandDropChances', 'ArmorDropChances']) if (keys.includes(k) && eSem?.[k] === undefined) out[k] = 'TECHNICAL';
    // attributs modernes absents de la sortie : le jeu reprend ceux de l'espèce — sans effet seulement s'ils valaient déjà ces défauts
    if (keys.includes('attributes') && !out.attributes && eSem?.attributes !== undefined && gSem?.attributes === undefined) { const a = parse(eSem.attributes), c = Array.isArray(a) ? attributesJava(a, [], entityId) : null; if (c) out.attributes = c; }
  }
  // Bateau moderne (`minecraft:acacia_boat`) : un `Type` à côté de l'identifiant qui dit déjà le bois.
  // Java 1.21.2+ n'a plus ce champ ; le jeu l'ignore.
  if (keys.includes('Type') && eSem?.Type === undefined && /_(chest_)?(boat|raft)"$/.test(String(gSem?.id ?? eSem?.id ?? ''))) out.Type = 'TECHNICAL';
  return Object.keys(out).length ? { key_detail: out } : {};
}
