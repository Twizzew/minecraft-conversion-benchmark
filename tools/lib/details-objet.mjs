// MCCB 2026-11 — DÉTAILS D'UN OBJET jugés À L'ALLER (lot 1, 08/11/2026).
// Avant : à l'aller, seuls nom, description, usure, incassable, coût de réparation, décoration
// d'armure, teinture et livres écrits étaient comparés (families/item_stack.mjs COMPONENT_RULES) ;
// enchantements, potions, contenu d'une boîte ou d'un sac, motifs, feux d'artifice, cor, couleur
// d'un lit ou d'une bannière n'étaient jugés qu'au retour. Ici, chaque détail est ramené à UNE forme
// neutre depuis chacune des deux éditions, puis comparé.
//
// Tables : constantes du jeu (identifiants numériques Bedrock des enchantements, index des potions,
// ordre des teintures, codes de motifs, ordre des cors de chèvre, formes de feux d'artifice).
// Aucune table de convertisseur n'est lue. Chaque table est vérifiée sur les mondes SOURCES
// (selftest/closure/details-objet.test.mjs), jamais ajustée sur une sortie.
//
// Les objets sont lus sous leur forme `semantic` (lib/nbt.mjs) : Java { id, count, components },
// Bedrock { Name, Count, Damage, tag }.
import { cap } from './preuve.mjs';
import { equivalents } from './identity.mjs';
import { ecartCarte } from './cartes.mjs';
import { bedrockRegistry } from './registry.mjs';
import { textOf } from './nbt.mjs';
import { affectationCanonique } from './appariement.mjs';
import { r, notEvaluated, PASS, PARTIAL, FAIL, NOT_APPLICABLE } from './status.mjs';

const sans = (s) => String(s ?? '').replace(/^minecraft:/, '');
const num = (x) => (x === undefined || x === null || x === '' ? undefined : Number(x));

// Enchantements : identifiant numérique Bedrock (Enchant::Type du jeu) → nom Java.
export const ENCHANT_BEDROCK = ['protection', 'fire_protection', 'feather_falling', 'blast_protection', 'projectile_protection', 'thorns', 'respiration', 'depth_strider', 'aqua_affinity', 'sharpness', 'smite', 'bane_of_arthropods', 'knockback', 'fire_aspect', 'looting', 'efficiency', 'silk_touch', 'unbreaking', 'fortune', 'power', 'punch', 'flame', 'infinity', 'luck_of_the_sea', 'lure', 'frost_walker', 'mending', 'binding_curse', 'vanishing_curse', 'impaling', 'riptide', 'loyalty', 'channeling', 'multishot', 'piercing', 'quick_charge', 'soul_speed', 'swift_sneak', 'wind_burst', 'density', 'breach', 'lunge'];
// Potions : index Bedrock (Potion::Type ; donnée de la potion, donnée − 1 de la flèche) → nom Java.
// 2 = « long_mundane » Bedrock, sans équivalent Java : lu comme `mundane`. 36 = décomposition (Bedrock seul).
export const POTION_BEDROCK = ['water', 'mundane', 'mundane', 'thick', 'awkward', 'night_vision', 'long_night_vision', 'invisibility', 'long_invisibility', 'leaping', 'long_leaping', 'strong_leaping', 'fire_resistance', 'long_fire_resistance', 'swiftness', 'long_swiftness', 'strong_swiftness', 'slowness', 'long_slowness', 'water_breathing', 'long_water_breathing', 'healing', 'strong_healing', 'harming', 'strong_harming', 'poison', 'long_poison', 'strong_poison', 'regeneration', 'long_regeneration', 'strong_regeneration', 'strength', 'long_strength', 'strong_strength', 'weakness', 'long_weakness', 'bedrock:decay', 'turtle_master', 'long_turtle_master', 'strong_turtle_master', 'slow_falling', 'long_slow_falling', 'strong_slowness', 'wind_charged', 'weaving', 'oozing', 'infested'];
// Teintures, ordre Java (DyeColor) ; le lit Bedrock suit cet ordre, la bannière, ses motifs, le
// bouclier et les étoiles de feu d'artifice suivent l'ordre ANCIEN inversé (0 = noir).
export const TEINTES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const teinteInversee = (i) => (num(i) === undefined ? undefined : TEINTES[15 - (num(i) & 15)]);
// Motifs de bannière : code Bedrock (ancien code Java) → nom Java.
export const MOTIFS = { b: 'base', bl: 'square_bottom_left', br: 'square_bottom_right', tl: 'square_top_left', tr: 'square_top_right', bs: 'stripe_bottom', ts: 'stripe_top', ls: 'stripe_left', rs: 'stripe_right', cs: 'stripe_center', ms: 'stripe_middle', drs: 'stripe_downright', dls: 'stripe_downleft', ss: 'small_stripes', cr: 'cross', sc: 'straight_cross', bt: 'triangle_bottom', tt: 'triangle_top', bts: 'triangles_bottom', tts: 'triangles_top', ld: 'diagonal_left', rd: 'diagonal_up_right', lud: 'diagonal_up_left', rud: 'diagonal_right', mc: 'circle', mr: 'rhombus', vh: 'half_vertical', hh: 'half_horizontal', vhr: 'half_vertical_right', hhb: 'half_horizontal_bottom', bo: 'border', cbo: 'curly_border', gra: 'gradient', gru: 'gradient_up', bri: 'bricks', glb: 'globe', cre: 'creeper', sku: 'skull', flo: 'flower', moj: 'mojang', pig: 'piglin', flw: 'flow', gus: 'guster' };
export const CORS = ['ponder', 'sing', 'seek', 'feel', 'admire', 'call', 'yearn', 'dream'];
export const FORMES = ['small_ball', 'large_ball', 'star', 'creeper', 'burst'];

// Enchantements Java sans équivalent Bedrock : ne peuvent pas être gardés à l'aller, retirés de l'attendu.
export const ENCHANT_JAVA_SEUL = new Set(['sweeping_edge']);
// (R128) composants d'objet Java qu'aucune donnée d'un objet Bedrock ne porte : comportement ou apparence redéfinis objet par objet (en Bedrock, seul un pack le fait),
// données libres. Absents d'ici : composants qui ont un porteur possible jamais mesuré (texte d'une pancarte, tessons, boussole, ragoût, nom d'origine…) — non jugés.
export const COMPOSANTS_SANS_PORTEUR = new Set(['attack_animation', 'attack_range', 'attribute_modifiers', 'blocks_attacks', 'break_sound', 'consumable', 'custom_data', 'custom_model_data', 'damage_resistant', 'damage_type', 'death_protection', 'enchantable', 'enchantment_glint_override', 'equippable', 'food', 'glider', 'item_model', 'kinetic_weapon', 'max_damage', 'max_stack_size', 'minimum_attack_charge', 'note_block_sound', 'piercing_weapon', 'profile', 'rarity', 'repairable', 'swing_animation', 'tool', 'tooltip_display', 'tooltip_style', 'use_cooldown', 'use_effects', 'use_remainder', 'weapon',
  // (R128-53, audit n° 6) mêmes natures : comportement redéfini objet par objet
  'interact_animation', 'cooking_fuel', 'brewing_fuel', 'compostable', 'villager_food', 'mob_visibility', 'dye', 'provides_pottery_pattern', 'provides_banner_patterns', 'potion_duration_scale', 'intangible_projectile'].map((n) => `minecraft:${n}`));
const trieEnch = (m) => { const l = m ? Object.entries(m).filter(([k]) => !ENCHANT_JAVA_SEUL.has(sans(k))).map(([k, v]) => `${sans(k)}:${num(v)}`).sort() : []; return l.length ? l : undefined; };
// Bannière sinistre : Java = bannière blanche nommée « ominous_banner » + motifs ; Bedrock = `Type` 1, sans
// motif ni couleur écrits. Ni ses motifs ni sa couleur ne sont jugés.
export const sinistreJava = (c) => /ominous_banner/.test(JSON.stringify([c['minecraft:item_name'], c['minecraft:custom_name']] ?? ''));
const enchJava = (c) => (c ? trieEnch(c.levels ?? c) : undefined);
// (R128-15) enchantements que Bedrock n'a pas : retirés de la comparaison, mais DITS et comptés (avant : retirés en silence dès que l'objet en portait un autre)
const enchSeuls = (...l) => { const s = [...new Set(l.flatMap((c) => Object.keys(c?.levels ?? c ?? {})).map(sans).filter((k) => ENCHANT_JAVA_SEUL.has(k)))].sort(); return s.length ? { incompatible: `enchantment-without-bedrock-carrier: ${s.join(', ')}` } : undefined; };
const enchBedrock = (l) => (Array.isArray(l) && l.length ? l.map((x) => `${ENCHANT_BEDROCK[num(x.id)] ?? `bedrock#${x.id}`}:${num(x.lvl)}`).sort() : undefined);
const potionJava = (pc) => (pc === undefined ? undefined : sans(typeof pc === 'string' ? pc : pc.potion) || undefined);
// Rapport F/G (G02) : une potion ou une flèche Java porte AUSSI des effets personnalisés, une couleur et un nom d'effet ; avant, tout
// était réduit au type de base (deux flèches à effets différents = la même). Bedrock n'a pas de porteur : la potion y est un seul
// index (`Damage`), et aucune clé de ce genre n'existe dans les chaînes du serveur officiel (cles-du-jeu-bedrock-1.26.66.1 :
// `CustomPotionEffects` / `custom_effects` absents) → incompatibilité intrinsèque à l'aller, jugée au retour par la pile entière.
const potionPersonnalisee = (pc) => {
  if (!pc || typeof pc !== 'object') return undefined;
  const o = {};
  if (Array.isArray(pc.custom_effects) && pc.custom_effects.length) o.effets = pc.custom_effects;
  if (pc.custom_color !== undefined) o.couleur = num(pc.custom_color);
  if (pc.custom_name !== undefined) o.nom = pc.custom_name;
  return Object.keys(o).length ? { incompatible: 'custom-potion-data-without-bedrock-carrier', ...o } : undefined;
};
// Composants / clés lus par detailsDe, ou jugés ailleurs, ou sans effet : tout AUTRE composant fonctionnel d'un objet rangé ou tenu
// est RECENSÉ (`mccb:sans_regle`) et compté non jugé — avant, il disparaissait en silence (G02).
// Projectiles chargés : Java écrit une entrée par projectile (Multitir : trois), Bedrock UNE pile avec son nombre (natif B02 :
// `chargedItem.Count` 3) — les entrées identiques sont réunies avant comparaison.
const projectiles = (l) => { const m = new Map(); for (const p of l || []) { const k = JSON.stringify([p.id, p.details ?? null]); if (m.has(k)) m.get(k).count += p.count; else m.set(k, { ...p }); } return [...m.values()]; };
const JAVA_LUS = new Set(['enchantments', 'stored_enchantments', 'potion_contents', 'container', 'bundle_contents', 'custom_name', 'lore', 'damage', 'unbreakable', 'repair_cost', 'written_book_content', 'writable_book_content', 'can_place_on', 'can_break', 'map_id', 'charged_projectiles', 'banner_patterns', 'base_color', 'fireworks', 'firework_explosion', 'instrument', 'ominous_bottle_amplifier', 'trim', 'dyed_color', 'intangible_projectile']);
const BEDROCK_LUS = new Set(['ench', 'Items', 'storage_item_component_content', 'display', 'Damage', 'Unbreakable', 'RepairCost', 'title', 'author', 'pages', 'generation', 'xuid', 'CanPlaceOn', 'CanDestroy', 'map_uuid', 'map_name_index', 'map_display_players', 'map_scale', 'map_is_scaling', 'map_is_init', 'chargedItem', 'Patterns', 'Type', 'Trim', 'customColor', 'Base', 'Fireworks', 'FireworksItem', 'Potion', 'wasJustBrewed', 'bundle_id']);
const sansRegle = (cles, lus) => { const l = cles.map(sans).filter((k) => !lus.has(k)).sort(); return l.length ? l : undefined; };
const nonVide = (v) => !(v === undefined || v === null || (typeof v === 'object' && !Object.keys(v).length));
// (A09) composants Java 26.x dont la valeur VIDE équivaut à l'absence (codec : liste / table vide = aucun effet) : enchantements,
// description, contenus, prédicats d'aventure (liste vide = ne peut rien, comme sans composant), données libres vides.
export const VIDES_NEUTRES = new Set(['minecraft:enchantments', 'minecraft:stored_enchantments', 'minecraft:lore', 'minecraft:container', 'minecraft:bundle_contents', 'minecraft:charged_projectiles', 'minecraft:custom_data', 'minecraft:banner_patterns', 'minecraft:can_place_on', 'minecraft:can_break', 'minecraft:recipes', 'minecraft:firework_explosion_colors', 'minecraft:bees', 'minecraft:container_loot']);
// MCCB 2026-12 (A-13) : les COULEURS d'une explosion, pas leur nombre. Java : RGB (couleurs de feu d'artifice des
// teintures, DyeColor du jar 26.3 ; une couleur libre est ramenée à la plus proche) ; Bedrock : numéro de teinture,
// ordre ancien inversé (0 = noir). Couleurs de fondu comprises.
const FEU = { white: 0xf0f0f0, orange: 0xeb8844, magenta: 0xc354cd, light_blue: 0x6689d3, yellow: 0xdecf2a, lime: 0x41cd34, pink: 0xd88198, gray: 0x434343,
  light_gray: 0xababab, cyan: 0x287697, purple: 0x7b2fbe, blue: 0x253192, brown: 0x51301a, green: 0x3b511a, red: 0xb3312c, black: 0x1e1b1b };
const teinteFeu = (rgb) => { const n = Number(rgb) >>> 0; let best = null, bd = Infinity; for (const [k, c] of Object.entries(FEU)) { const d = (((n >> 16) & 255) - ((c >> 16) & 255)) ** 2 + (((n >> 8) & 255) - ((c >> 8) & 255)) ** 2 + ((n & 255) - (c & 255)) ** 2; if (d < bd) { bd = d; best = k; } } return best; };
// (R128-22) couleur libre (aucune teinture exacte) : Bedrock n'a que les 16 teintures — approchée pour la comparaison, mais DITE et comptée (avant : arrondie en silence)
const TEINTES_FEU = new Set(Object.values(FEU));
const couleurLibre = (...xs) => (xs.filter(Boolean).some((x) => [...listeNum(x.colors), ...listeNum(x.fade_colors)].some((c) => !TEINTES_FEU.has(Number(c) >>> 0))) ? { incompatible: 'firework-colour-without-bedrock-carrier' } : undefined);
const listeNum = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' && Array.isArray(v.value) ? v.value : []);
const explosionJava = (x) => (x ? `${sans(x.shape ?? 'small_ball')}|trail:${num(x.has_trail) ? 1 : 0}|twinkle:${num(x.has_twinkle) ? 1 : 0}|couleurs:${listeNum(x.colors).map(teinteFeu).join(',')}|fondu:${listeNum(x.fade_colors).map(teinteFeu).join(',')}` : undefined);
const explosionBedrock = (x) => (x ? `${FORMES[num(x.FireworkType ?? 0)] ?? `bedrock#${x.FireworkType}`}|trail:${num(x.FireworkTrail) ? 1 : 0}|twinkle:${num(x.FireworkFlicker) ? 1 : 0}|couleurs:${listeNum(x.FireworkColor).map((c) => teinteInversee(c)).join(',')}|fondu:${listeNum(x.FireworkFade).map((c) => teinteInversee(c)).join(',')}` : undefined);
// fusée : vol 1 sans explosion = valeur par défaut du composant, que Java n'écrit pas
const fusee = (vol, explosions) => (vol === 1 && !explosions.length ? undefined : { vol, explosions });
const pile = (id, count, slot, details) => ({ id, count: num(count ?? 1), ...(slot !== undefined ? { slot: num(slot) } : {}), ...(details && Object.keys(details).length ? { details } : {}) });
// Pile Bedrock rangée dans un objet dont le `Block` porte un état disparu (ex. `stone` + stone_type=andesite,
// écriture d'avant l'aplatissement) : comme une pile de conteneur (règle 40 étendue, table 1.10), son
// identité n'est pas jugée — seul son nombre l'est. Le jeu met ce `Block` à jour en le lisant.
const blocAncien = (b) => {
  if (!b?.name || !b.states) return false;
  const reg = bedrockRegistry(); if (!reg.blocks.has(b.name)) return false;
  const cles = reg.blockStateKeys.get(b.name) || [];
  return Object.keys(b.states).some((k) => !cles.includes(k));
};
// MCCB 2026-12 (A-13) : un objet RANGÉ dans un autre garde ses détails (enchantements, usure exclue…) ; ils sont comparés.
const pilesBedrock = (l) => (Array.isArray(l) ? l.filter((x) => x && x.Name && num(x.Count) > 0).map((x) => ({ ...pile(x.Name, x.Count, x.Slot, detailsDe('bedrock', { Name: x.Name, Count: x.Count, Damage: x.Damage, tag: x.tag })), ...(blocAncien(x.Block) ? { ancien: true } : {}) })) : undefined);
// « Peut être posé sur » / « peut casser » (aventure) : liste triée des blocs, en noms Java (table d'identité).
// Audit r114 (I22) : un prédicat Java peut porter des CONDITIONS (état du bloc, données, composants) ou viser une ÉTIQUETTE
// (`#minecraft:doors`) ; la forme Bedrock (`CanPlaceOn` / `CanDestroy`) n'est qu'une liste de noms de blocs. Avant, les
// conditions étaient jetées et la liste de noms comparée seule : « cette porte ouverte » et « toutes les portes » passaient
// pour égales. Un tel prédicat n'a pas de porteur Bedrock exact : il est signalé (`sans_porteur`) et NON JUGÉ à l'aller.
const predicatsJava = (c) => {
  if (!c) return undefined;
  const l = Array.isArray(c) ? c : Array.isArray(c.predicates) ? c.predicates : [c]; const out = []; let sansPorteur = null;
  for (const p of l) {
    const b = p?.blocks;
    for (const x of Array.isArray(b) ? b : b ? [b] : []) { out.push(String(x)); if (String(x).startsWith('#')) sansPorteur ||= 'étiquette de blocs (#…) : liste Bedrock non prouvée hors du jeu'; }
    if (p && typeof p === 'object' && Object.keys(p).some((k) => k !== 'blocks')) sansPorteur ||= `condition ${Object.keys(p).filter((k) => k !== 'blocks').join(', ')} sans porteur Bedrock`;
  }
  if (!out.length && !sansPorteur) return undefined;
  const blocs = [...new Set(out)].sort();
  return sansPorteur ? { sans_porteur: sansPorteur, blocs } : blocs;
};
const predicatsBedrock = (l) => (Array.isArray(l) && l.length ? [...new Set(l.map((n) => { const e = equivalents('block', 'bedrock', String(n)); return e.status === 'equivalent' ? e.targets[0] : `bedrock#${n}`; }))].sort() : undefined);

/**
 * Détails d'un objet, forme neutre. Clé = nom du composant Java (la table de gravité les classe
 * déjà ainsi) ; `mccb:couleur` = couleur portée par le nom Java et par la donnée Bedrock (lit, bannière).
 */
export function detailsDe(edition, it) {
  const out = {};
  if (!it) return out;
  if (edition === 'java') {
    const id = it.id, c = it.components || {};
    const set = (k, v) => { if (v !== undefined) out[k] = v; };
    set('minecraft:enchantments', enchJava(c['minecraft:enchantments']));
    set('minecraft:stored_enchantments', enchJava(c['minecraft:stored_enchantments']));
    set('mccb:enchantement_java_seul', enchSeuls(c['minecraft:enchantments'], c['minecraft:stored_enchantments']));
    // (R128-16) bannière sinistre : nom, rareté, infobulle et motifs = le `Type` 1 de Bedrock, comparé comme un tout
    const sinistre = /_banner$/.test(id || '') && sinistreJava(c); if (sinistre) out['mccb:banniere_sinistre'] = true;
    set('minecraft:potion_contents', potionJava(c['minecraft:potion_contents']));
    set('mccb:potion_personnalisee', potionPersonnalisee(c['minecraft:potion_contents']));
    if (num(c['minecraft:repair_cost']) > 0) set('minecraft:repair_cost', num(c['minecraft:repair_cost']));
    set('mccb:sans_regle', sansRegle(Object.keys(c).filter((k) => (nonVide(c[k]) || !VIDES_NEUTRES.has(k)) && !(sinistre && /:(item_name|rarity|tooltip_display)$/.test(k))), JAVA_LUS));
    if (Array.isArray(c['minecraft:container'])) set('minecraft:container', c['minecraft:container'].filter((x) => x?.item?.id).map((x) => pile(x.item.id, x.item.count, x.slot, detailsDe('java', x.item))));
    if (Array.isArray(c['minecraft:bundle_contents'])) set('minecraft:bundle_contents', c['minecraft:bundle_contents'].filter((x) => x?.id).map((x) => pile(x.id, x.count, undefined, detailsDe('java', x))));
    // Audit r114 (I23) : nom, description, usure, incassable et livre d'un objet TENU ou RANGÉ dans un autre — jugés jusqu'ici
    // pour les seules piles de conteneur (item_stack, mêmes lectures : lib/facts.mjs). Pour ces piles-là, ils restent jugés par
    // leurs propres aspects (aucun double compte : item_stack les écarte).
    if (c['minecraft:custom_name'] !== undefined) set('minecraft:custom_name', textOf(c['minecraft:custom_name']) || undefined);
    if (Array.isArray(c['minecraft:lore']) && c['minecraft:lore'].length) set('minecraft:lore', c['minecraft:lore'].map(textOf));
    if (num(c['minecraft:damage']) > 0) set('minecraft:damage', num(c['minecraft:damage']));
    if (c['minecraft:unbreakable'] !== undefined) set('minecraft:unbreakable', true);
    const wb = c['minecraft:written_book_content'];
    if (wb) set('minecraft:written_book_content', { title: textOf(wb.title?.raw ?? wb.title), author: wb.author, pages: (wb.pages || []).map((pg) => textOf(pg?.raw ?? pg)) });
    if (num(wb?.generation) > 0) set('mccb:generation_livre', num(wb.generation)); // (R128-22) copie d'un livre : portée par les deux éditions, avant ni jugée ni dite
    const wr = c['minecraft:writable_book_content'];
    if (wr) set('minecraft:writable_book_content', { pages: (wr.pages || []).map((pg) => String(pg?.raw ?? pg)) });
    set('minecraft:can_place_on', predicatsJava(c['minecraft:can_place_on']));
    set('minecraft:can_break', predicatsJava(c['minecraft:can_break']));
    // Carte : la RÉFÉRENCE (son contenu est vérifié dans le monde cible par item_stack : la carte doit y exister).
    if (c['minecraft:map_id'] !== undefined) out['minecraft:map_id'] = `carte:${num(c['minecraft:map_id'])}`;
    if (Array.isArray(c['minecraft:charged_projectiles'])) set('minecraft:charged_projectiles', projectiles(c['minecraft:charged_projectiles'].filter((x) => x?.id).map((x) => pile(x.id, x.count, undefined, detailsDe('java', x)))));
    if (Array.isArray(c['minecraft:banner_patterns']) && !sinistreJava(c)) set('minecraft:banner_patterns', c['minecraft:banner_patterns'].map((p) => `${sans(p.pattern)}:${p.color ?? 'white'}`));
    set('minecraft:base_color', c['minecraft:base_color'] !== undefined ? String(c['minecraft:base_color']) : undefined);
    const fw = c['minecraft:fireworks'];
    if (fw) set('minecraft:fireworks', fusee(num(fw.flight_duration ?? 1), (fw.explosions || []).map(explosionJava)));
    set('minecraft:firework_explosion', explosionJava(c['minecraft:firework_explosion']));
    set('mccb:couleur_libre', couleurLibre(...(fw?.explosions || []), c['minecraft:firework_explosion']));
    set('minecraft:instrument', c['minecraft:instrument'] !== undefined ? sans(typeof c['minecraft:instrument'] === 'string' ? c['minecraft:instrument'] : c['minecraft:instrument'].description).replace(/_goat_horn$/, '') : undefined);
    // bouteille sinistre : amplificateur 0 = valeur par défaut, que Java n'écrit pas
    set('minecraft:ominous_bottle_amplifier', id === 'minecraft:ominous_bottle' ? num(c['minecraft:ominous_bottle_amplifier'] ?? 0) : undefined);
    const tr = c['minecraft:trim'];
    if (tr) set('minecraft:trim', `${sans(tr.material)}|${sans(tr.pattern)}`);
    const dc = c['minecraft:dyed_color'];
    if (dc !== undefined) set('minecraft:dyed_color', num(typeof dc === 'object' ? dc.rgb : dc) & 0xffffff);
    const m = /^minecraft:(.+)_(bed|banner)$/.exec(id || '');
    if (m && TEINTES.includes(m[1]) && !(m[2] === 'banner' && sinistreJava(c))) out['mccb:couleur'] = m[1];
    return out;
  }
  const id = it.Name, t = it.tag || {}, aux = num(it.Damage) ?? 0;
  const set = (k, v) => { if (v !== undefined) out[k] = v; };
  const ench = enchBedrock(t.ench);
  set(id === 'minecraft:enchanted_book' ? 'minecraft:stored_enchantments' : 'minecraft:enchantments', ench);
  // potion de décomposition (Bedrock seul) : rien à garder en Java, non jugée
  const potion = (i) => { const x = POTION_BEDROCK[i] ?? `bedrock#${i}`; return x.startsWith('bedrock:') ? undefined : x; };
  if (/^minecraft:(potion|splash_potion|lingering_potion)$/.test(id)) set('minecraft:potion_contents', potion(aux));
  if (id === 'minecraft:arrow' && aux > 0) set('minecraft:potion_contents', potion(aux - 1));
  // (R127-27) contenu de TOUT conteneur porté en objet (baril, coffre…), pas de la seule boîte de Shulker : même champ `tag.Items`
  if (/shulker_box$/.test(id || '') || (Array.isArray(t.Items) && t.Items.length)) set('minecraft:container', pilesBedrock(t.Items));
  if (/bundle$/.test(id || '')) set('minecraft:bundle_contents', pilesBedrock(t.storage_item_component_content)?.map(({ id: i, count, details }) => ({ id: i, count, ...(details ? { details } : {}) })));
  const sansCode = (x) => String(x ?? '').replace(/§./g, '');
  if (t.display?.Name !== undefined && sansCode(t.display.Name) !== '') set('minecraft:custom_name', sansCode(t.display.Name));
  if (Array.isArray(t.display?.Lore) && t.display.Lore.length) set('minecraft:lore', t.display.Lore.map(sansCode));
  if (num(t.Damage) > 0) set('minecraft:damage', num(t.Damage));
  if (num(t.Unbreakable)) set('minecraft:unbreakable', true);
  // R118 (R118-T01) : titre et pages projetés comme côté Java (`textOf`, codes `§x` retirés) — projection SYMÉTRIQUE ; auteur et livre éditable tels quels
  if (id === 'minecraft:written_book' && Array.isArray(t.pages)) set('minecraft:written_book_content', { title: t.title === undefined ? undefined : sansCode(t.title), author: t.author, pages: t.pages.map((pg) => sansCode(pg.text ?? '')) });
  if (id === 'minecraft:written_book' && num(t.generation) > 0) set('mccb:generation_livre', num(t.generation));
  if (id === 'minecraft:writable_book' && Array.isArray(t.pages)) set('minecraft:writable_book_content', { pages: t.pages.map((pg) => String(pg.text ?? '')) });
  set('minecraft:can_place_on', predicatsBedrock(t.CanPlaceOn));
  set('minecraft:can_break', predicatsBedrock(t.CanDestroy));
  if (id === 'minecraft:filled_map' && t.map_uuid !== undefined) out['minecraft:map_id'] = `carte:${String(t.map_uuid)}`;
  if (t.chargedItem?.Name) set('minecraft:charged_projectiles', projectiles(pilesBedrock([t.chargedItem])?.map(({ slot, ...p }) => p))); // G02 : avec ses détails (flèche à effet, fusée)
  if (num(t.RepairCost) > 0) set('minecraft:repair_cost', num(t.RepairCost));
  set('mccb:sans_regle', sansRegle(Object.keys(t).filter((k) => nonVide(t[k])), BEDROCK_LUS));
  // Bannière sinistre (Type 1, motif `ill`) : forme Java propre (bannière blanche nommée) — non jugée.
  if (Array.isArray(t.Patterns) && t.Patterns.length && num(t.Type) !== 1 && t.Patterns.every((p) => MOTIFS[p.Pattern])) set('minecraft:banner_patterns', t.Patterns.map((p) => `${MOTIFS[p.Pattern]}:${teinteInversee(p.Color ?? 15)}`));
  if (t.Trim) set('minecraft:trim', `${sans(t.Trim.Material)}|${sans(t.Trim.Pattern)}`);
  if (t.customColor !== undefined) set('minecraft:dyed_color', num(t.customColor) & 0xffffff);
  if (id === 'minecraft:shield' && t.Base !== undefined) set('minecraft:base_color', teinteInversee(t.Base));
  if (t.Fireworks) set('minecraft:fireworks', fusee(num(t.Fireworks.Flight ?? 1), (t.Fireworks.Explosions || []).map(explosionBedrock)));
  if (t.FireworksItem) set('minecraft:firework_explosion', explosionBedrock(t.FireworksItem));
  if (id === 'minecraft:goat_horn') set('minecraft:instrument', CORS[aux] ?? `bedrock#${aux}`);
  if (id === 'minecraft:ominous_bottle') set('minecraft:ominous_bottle_amplifier', aux);
  if (id === 'minecraft:bed') out['mccb:couleur'] = TEINTES[aux & 15];
  if (id === 'minecraft:banner' && num(t.Type) !== 1) out['mccb:couleur'] = teinteInversee(aux);
  if (id === 'minecraft:banner' && num(t.Type) === 1) out['mccb:banniere_sinistre'] = true; // (R128-16)
  return out;
}

// Comparaison d'une pile rangée DANS un objet : même objet (table d'identité du script, comme
// pour les piles des conteneurs) et même nombre.
// Rapport F/G (G03) : quatre issues distinctes, propagées à TOUS les niveaux — { ok: false } = écart certain (il survit à toute
// incertitude) ; { ok: true, nonJuges } = rien de différent trouvé mais une partie n'est pas jugeable ; { ok: true, incompatibles } =
// donnée sans porteur dans l'autre édition ; { ok: true } = conforme. Avant, la récursion ne lisait que `ok` : un prédicat
// d'aventure ou une carte non jugeables DANS une boîte devenaient conformes.
/** Mission 13/12 (K02) : TOUTES les parties non jugées et sans porteur d'une comparaison, à toute profondeur (avant : la première seule, et les
 *  incompatibilités imbriquées perdues). */
export const parties = (c) => ({ nj: c.nonJuges ? [...c.nonJuges] : c.nonJuge && !c.incompatible ? [c.nonJuge] : [], inc: [...(c.incompatibles || []), ...(c.incompatible ? [c.incompatible] : [])] });
/**
 * R115-04 — résultat d'une comparaison : TROIS listes indépendantes, à tous les niveaux. `ecarts` (différences certaines, avec leur chemin) décide de
 * `ok` ; `nonJuges` et `incompatibles` ne dépendent jamais de `ok`. Avant, la première différence faisait sortir de la comparaison : les
 * inconnues et les incompatibilités de la même pile, ou des piles voisines, disparaissaient des preuves et des compteurs.
 */
const etat = (ecarts = [], nonJuges = [], incompatibles = []) => ({ ok: !ecarts.length, ...(ecarts.length ? { ecarts } : {}), ...(nonJuges.length ? { nonJuges } : {}), ...(incompatibles.length ? { incompatibles } : {}) });
const cleEcart = (k, c) => (c.ecarts?.length ? c.ecarts.map((x) => `${k}:${x}`) : [k]);
function memePile(srcEd, e, g, cartes) {
  if (!g) return etat(['pile absente']);
  const ecarts = [], nonJuges = [], incompatibles = [];
  if (num(g.count) !== num(e.count)) ecarts.push('nombre');
  // identité d'un nom ANCIEN non jugée (règle 40 étendue) ; son nombre et — audit r114 (I23) — ses détails le sont.
  if (!e.ancien) { const t = equivalents('item', srcEd, e.id).targets; if (!(t?.length ? t : [e.id]).includes(g.id)) return etat([...ecarts, 'objet'], nonJuges, incompatibles); } else nonJuges.push('legacy-bedrock-item-no-upgrade-reference'); // (autre objet : ses détails ne sont pas ceux de la source)
  // MCCB 2026-12 (A-13) : chaque détail de l'objet rangé (source) doit se retrouver.
  for (const [k, v] of Object.entries(e.details || {})) {
    const c = comparerDetail(srcEd, k, v, g.details?.[k], cartes);
    if (!c.ok) ecarts.push(...cleEcart(k, c));
    const p = parties(c); for (const x of p.inc) incompatibles.push(`${k}:${x}`); for (const x of p.nj) nonJuges.push(`${k}:${x}`);
  }
  // Contre-audit r114 (A37) : comparaison SYMÉTRIQUE — un détail que la pile rangée de la sortie GAGNE (épée ordinaire devenue
  // enchantée dans une boîte) n'est plus la même pile (avant : seules les propriétés de la source étaient examinées).
  for (const k of detailsAjoutes(e.details || {}, g.details || {})) ecarts.push(`${k}:ajouté`);
  for (const k of ajoutsIncertains(e.details || {}, g.details || {})) nonJuges.push(`${k}:added-effect-not-proven`);
  return etat(ecarts, nonJuges, incompatibles);
}
const canonPile = (p) => JSON.stringify([p.id, p.count, p.details ?? null]);
function memesPiles(srcEd, exp, got, parCase, cartes) {
  if (!Array.isArray(got)) return etat(['contenu absent']);
  const libres = new Set(got.keys());
  // (R115-04) toutes les piles sont examinées : une pile perdue, une pile en plus et une inconnue ailleurs sont trois informations
  const bilan = (l) => etat([...l.flatMap((x) => x.ecarts || []), ...[...libres].map((j) => `pile en plus:${got[j].id}`)], l.flatMap((x) => x.nonJuges || []), l.flatMap((x) => x.incompatibles || []));
  // emplacement FONCTIONNEL (case d'une boîte) : vérifié tel quel, chaque pile de la sortie une seule fois
  if (parCase) return bilan(exp.map((e) => { const j = [...libres].find((x) => got[x].slot === e.slot); if (j !== undefined) libres.delete(j); return memePile(srcEd, e, got[j], cartes); }));
  // Contre-audit r114 (A37) : sans emplacement (sac, projectiles chargés), association EXCLUSIVE MAXIMALE — avant, gloutonne :
  // le papier ordinaire pouvait prendre le papier nommé, puis la seconde association échouait (permutation légitime refusée).
  // (G03) à nombre égal, l'association qui laisse le moins d'écarts, puis le moins de parties non jugées.
  const c = exp.map((e) => got.map((g) => memePile(srcEd, e, g, cartes))); const autreObjet = (x) => (x.ecarts || []).includes('objet');
  const m = affectationCanonique(exp, got, canonPile, canonPile, (i, j) => (autreObjet(c[i][j]) ? null : (c[i][j].ecarts || []).length * 1000 + Math.min(999, (c[i][j].nonJuges || []).length)));
  for (const j of m.values()) libres.delete(j);
  return bilan(exp.map((_, i) => (m.has(i) ? c[i][m.get(i)] : etat(['pile absente']))));
}
const depuisPiles = (b, observe) => ({ ...b, observe, ...(b.ok && b.nonJuges ? { nonJuge: b.nonJuges[0] } : {}) });

/** Un détail à l'aller : PASS / FAIL et ce qui a été vu. */
export function comparerDetail(srcEd, nom, attendu, obtenu, cartes = null) {
  // G02 : donnée sans porteur dans l'autre édition (effets personnalisés d'une potion) ; composant fonctionnel sans règle : non jugé.
  if (attendu && typeof attendu === 'object' && attendu.incompatible) return { ok: true, nonJuge: attendu.incompatible, incompatible: attendu.incompatible, observe: obtenu ?? null };
  // (R128-15) composants qu'aucune donnée d'un objet Bedrock ne porte : comptés aussi dans un objet tenu ou rangé (avant : pile ordinaire seulement)
  if (nom === 'mccb:sans_regle' && srcEd === 'java') {
    const perdus = (attendu || []).filter((k) => COMPOSANTS_SANS_PORTEUR.has(`minecraft:${k}`)), reste = (attendu || []).filter((k) => !perdus.includes(k)), motif = `item-component-without-bedrock-carrier: ${perdus.join(', ')}`;
    if (perdus.length && !reste.length) return { ok: true, nonJuge: motif, incompatible: motif, observe: obtenu ?? null };
    if (perdus.length) return { ok: true, nonJuge: 'item-component-without-cross-edition-rule', nonJuges: ['item-component-without-cross-edition-rule'], incompatibles: [motif], observe: obtenu ?? null, note: reste.join(', ') };
  }
  if (nom === 'mccb:sans_regle') return { ok: true, nonJuge: 'item-component-without-cross-edition-rule', observe: obtenu ?? null, note: (attendu || []).join(', ') };
  // I22 : prédicat à condition ou à étiquette — pas de porteur Bedrock exact, non jugé (jamais un PASS sur les seuls noms).
  // Contre-audit r114 (A38) : la REPRÉSENTABILITÉ est qualifiée AVANT la présence — un prédicat sans porteur natif absent de la
  // sortie n'est pas une perte évitable (avant : `obtenu === undefined` → échec, tandis qu'une approximation présente passait).
  // Ce non-jugement direct ne dispense pas du retour (jugé par la pile entière).
  if (attendu && !Array.isArray(attendu) && typeof attendu === 'object' && attendu.sans_porteur) return { ok: true, nonJuge: `adventure-predicate-without-exact-bedrock-carrier`, observe: obtenu ?? null, note: attendu.sans_porteur };
  // R128-72 : numéro d'une carte qui n'existe pas dans la source (carte vierge des deux côtés) — perdu ou gardé, même verdict : non jugé (avant : perdu = écart)
  if (nom === 'minecraft:map_id' && obtenu === undefined && cartes?.src) { const n = String(attendu).replace(/^carte:/, ''); if (!cartes.src.has(n) && !cartes.src.illisibles?.has(n)) return { ok: true, nonJuge: 'source-map-not-found-or-unreadable', observe: null }; }
  if (obtenu === undefined) return { ok: false, observe: null };
  if (obtenu && !Array.isArray(obtenu) && typeof obtenu === 'object' && obtenu.sans_porteur) return { ok: true, nonJuge: 'adventure-predicate-without-exact-bedrock-carrier', observe: obtenu.blocs };
  if (nom === 'minecraft:container') return depuisPiles(memesPiles(srcEd, attendu, obtenu, true, cartes), obtenu);
  if (nom === 'minecraft:map_id') {
    if (!(typeof obtenu === 'string' && obtenu.startsWith('carte:'))) return { ok: false, observe: obtenu };
    // A-12 (06/12/2026) : la carte pointée doit être la même que dans la source (lib/cartes.mjs). Sans les tables des deux mondes,
    // sa conservation n'est pas prouvée (G03 ; avant : conforme d'office, dont toute carte rangée dans une boîte).
    if (!cartes) return { ok: true, nonJuge: 'map-correspondence-not-loaded', observe: obtenu };
    const ec = ecartCarte(cartes, attendu, obtenu);
    if (ec && typeof ec === 'object' && ec.nonJuge) return { ok: true, nonJuge: ec.nonJuge, observe: obtenu };
    return ec ? { ok: false, observe: ec } : { ok: true, observe: obtenu };
  }
  if (nom === 'minecraft:can_place_on' || nom === 'minecraft:can_break') return { ok: JSON.stringify(attendu) === JSON.stringify(obtenu), observe: obtenu };
  if (nom === 'minecraft:bundle_contents' || nom === 'minecraft:charged_projectiles') return depuisPiles(memesPiles(srcEd, attendu, obtenu, false, cartes), obtenu);
  return { ok: JSON.stringify(attendu) === JSON.stringify(obtenu), observe: obtenu };
}

/**
 * Audit r114 (C7) : détails AJOUTÉS — présents dans la sortie, absents de la source. Rapport F/G (G05) : contrôle SYMÉTRIQUE de toutes
 * les propriétés lues (avant : huit seulement — une permission de casser gagnée en mode aventure, une teinture, une décoration, un
 * motif, une usure… ajoutés passaient inaperçus). `DEFAUTS_ECRITS` : seules valeurs qu'une édition écrit légitimement quand l'autre
 * n'écrit rien (même objet en jeu). Une liste vide vaut absence.
 */
const CUIR = 0xa06540; // teinte du cuir sans teinture (DyedItemColor.LEATHER_COLOR, jar 26.3)
export const DEFAUTS_ECRITS = {
  'minecraft:potion_contents': (v) => v === 'water' || v === 'mundane', // Bedrock a toujours un index : potion Java sans contenu
  'minecraft:dyed_color': (v) => Number(v) === CUIR,
  'minecraft:instrument': (v) => v === CORS[0], // cor sans composant : index Bedrock 0
  'minecraft:ominous_bottle_amplifier': (v) => Number(v) === 0,
  'mccb:couleur': () => true, // portée par le nom côté Java, par la donnée côté Bedrock : jamais absente d'un vrai lit / bannière
};
// Effet de l'ajout non établi : composant sans règle, référence de carte sur un objet que la source n'avait pas liée, bouclier `Base` seul.
const INCERTAINS = new Set(['mccb:sans_regle', 'mccb:couleur_libre', 'minecraft:map_id', 'minecraft:base_color']);
const vide = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
// R123-FP5 : `nomJava` = texte du composant `item_name` de la pile Java source quand elle n'a pas de `custom_name` (nomObjetJava) — Bedrock n'a pas
// d'item_name : le nom de la pile y est son seul porteur (`display.Name`). Le même texte côté Bedrock n'est donc pas un nom AJOUTÉ (avant : « détail
// ajouté », objet CRITIQUE, quand la conversion gardait le nom ; aucune pénalité quand elle le supprimait).
const ajouts = (a, b, nomJava) => Object.keys(b || {}).filter((k) => vide(a?.[k]) && !vide(b[k]) && !DEFAUTS_ECRITS[k]?.(b[k]) && !(k === 'minecraft:custom_name' && nomJava !== undefined && b[k] === nomJava)).sort();
export const detailsAjoutes = (a, b, nomJava) => ajouts(a, b, nomJava).filter((k) => !INCERTAINS.has(k));
/** R123-FP5 : texte de l'`item_name` d'une pile Java sans `custom_name` (hors bannière sinistre, jugée à part), sinon undefined. */
export const nomObjetJava = (it) => { const c = it?.components || {}; if (c['minecraft:custom_name'] !== undefined || c['minecraft:item_name'] === undefined || sinistreJava(c)) return undefined; return textOf(c['minecraft:item_name']) || undefined; };
/** Détails ajoutés dont l'effet n'est pas établi (comptés non jugés, jamais un écart ni une conformité). */
export const ajoutsIncertains = (a, b) => ajouts(a, b).filter((k) => INCERTAINS.has(k));

/** L'objet porte-t-il un détail JUGEABLE ? (ni composant sans règle, ni donnée sans porteur : leur perte n'est pas démontrable) */
export const aDetailJugeable = (edition, it) => Object.entries(detailsDe(edition, it)).some(([k, v]) => k !== 'mccb:sans_regle' && !v?.incompatible && !v?.sans_porteur);

/** Tous les détails d'un objet tenu (équipement, inventaire) : liste des écarts. */
export function ecartsDetails(srcEd, srcItem, dstItem, cartes = null) {
  const dstEd = srcEd === 'java' ? 'bedrock' : 'java';
  const a = detailsDe(srcEd, srcItem), b = detailsDe(dstEd, dstItem);
  // G04 : les détails non jugés et sans porteur sont RENDUS à l'appelant (avant : ignorés, le résultat restait favorable).
  const ecarts = [], nonJuges = [], incompatibles = []; let compares = 0;
  for (const [k, v] of Object.entries(a)) {
    const c = comparerDetail(srcEd, k, v, b[k], cartes);
    // (K02) chaque partie non jugée ou sans porteur compte une fois, avec son chemin ; un écart certain compte quoi qu'il y ait autour
    // (R115-04) parties non jugées et sans porteur comptées AUSSI à côté d'un écart certain du même détail
    const p = parties(c); for (const x of p.inc) incompatibles.push({ detail: k, raison: x }); for (const x of p.nj) nonJuges.push({ detail: k, raison: x });
    if (!c.ok) { compares++; ecarts.push({ detail: k, attendu: v, observe: c.observe, ...(c.ecarts ? { differs: cap(c.ecarts, 8), differs_count: c.ecarts.length } : {}) }); continue; }
    if (!p.nj.length && !c.incompatible) compares++; // unité entièrement jugée (une donnée entière sans porteur n'en est pas une)
  }
  // Audit r114 (C7) : détail que la SORTIE porte et que la source n'a pas (enchantement, contenu, nom… ajoutés).
  for (const k of detailsAjoutes(a, b)) { compares++; ecarts.push({ detail: k, attendu: null, observe: b[k], ajoute: true }); }
  for (const k of ajoutsIncertains(a, b)) nonJuges.push({ detail: k, raison: 'added-effect-not-proven' });
  // (R115-08) composants sans règle des DEUX côtés : ceux de la sortie sont inconnus aussi, pas couverts par ceux de la source
  if (a['mccb:sans_regle'] && b['mccb:sans_regle']) nonJuges.push({ detail: 'mccb:sans_regle', raison: 'added-effect-not-proven', note: b['mccb:sans_regle'].join(', ') });
  return { compares, ecarts, nonJuges, incompatibles };
}

/**
 * Objets TENUS (équipement et inventaire d'une créature, inventaire, armure et coffre de l'Ender
 * d'un joueur) : détails de chaque objet source qui en porte, comparés à l'objet retrouvé. Un objet
 * introuvable n'est pas compté ici (déjà jugé par l'aspect equipment / inventory).
 * attendus : [{ slot, id, count?, semx }] ; obtenus : [{ slot, id, count?, semantic }].
 * Rapport F/G (G07) : association EXCLUSIVE, faite en deux temps et pour tous les objets à la fois —
 *  1. l'objet de MÊME emplacement et de même type est réservé (avant, un objet déplacé pouvait prendre d'abord la pile d'un autre) ;
 *  2. les autres (déplacés, ou sans emplacement) : affectation optimale — même nombre d'abord, puis le moins de détails en écart.
 *     Avant : le premier objet de même type, sans regarder nombre ni détails (deux épées enchantées différemment étaient confondues).
 * Plusieurs cibles possibles pour un objet non localisé : `ambigus` (dit dans la preuve) ; les écarts comptés sont alors le minimum.
 */
export function verdictDetailsTenus(srcEd, attendus, obtenus, { parCase = true, cartes = null } = {}) {
  let compares = 0, objets = 0, introuvables = 0, apparies = 0, ambigus = 0;
  const ecarts = [], nonJuges = [], incompatibles = [];
  const lire = (s) => { try { return JSON.parse(s); } catch { return null; } };
  // (audit r114, C7 : un objet SANS détail est apparié lui aussi — un détail ajouté dans la sortie doit se voir)
  const src = attendus.map((a) => ({ a, obj: lire(a.semx) })).filter((x) => x.obj);
  for (const x of src) { x.details = Object.keys(detailsDe(srcEd, x.obj)).length > 0; if (x.details) objets++; const t = equivalents('item', srcEd, x.a.id).targets; x.vise = (g) => (t?.length ? t : [x.a.id]).includes(g.id); }
  const pris = new Set(); const paire = new Map();
  if (parCase) src.forEach((x, i) => { if (x.a.slot === undefined || x.a.slot === null) return; const k = obtenus.findIndex((g, j) => !pris.has(j) && g.slot === x.a.slot && x.vise(g)); if (k >= 0) { pris.add(k); paire.set(i, k); } });
  const reste = src.map((_, i) => i).filter((i) => !paire.has(i)), libres = obtenus.map((_, j) => j).filter((j) => !pris.has(j));
  const memo = new Map();
  const juge = (i, j) => { const k = `${i},${j}`; if (!memo.has(k)) memo.set(k, ecartsDetails(srcEd, src[i].obj, lire(obtenus[j].semantic), cartes)); return memo.get(k); };
  const nombre = (x, o) => { const n = x?.count ?? o?.count ?? o?.Count; return n === undefined ? undefined : Number(n); };
  const cout = (i, j) => { const g = obtenus[j]; if (!src[i].vise(g)) return null; const na = nombre(src[i].a, src[i].obj), nb = nombre(g, lire(g.semantic)); return (na !== undefined && nb !== undefined && na !== nb ? 1e6 : 0) + juge(i, j).ecarts.length * 1000 + Math.min(999, juge(i, j).nonJuges.length); };
  if (reste.length && libres.length) for (const [p, q] of affectationCanonique(reste, libres, (i) => String(src[i].a.semx ?? ''), (j) => String(obtenus[j].semantic ?? ''), (p, q) => cout(reste[p], libres[q]))) { paire.set(reste[p], libres[q]); if (libres.filter((j) => src[reste[p]].vise(obtenus[j])).length > 1) ambigus++; }
  src.forEach((x, i) => {
    if (!paire.has(i)) { if (x.details) introuvables++; return; }
    apparies++;
    const r = juge(i, paire.get(i)); const ou = { slot: x.a.slot ?? null, id: x.a.id };
    compares += r.compares;
    for (const y of r.ecarts) ecarts.push({ ...ou, ...y });
    for (const y of r.nonJuges) nonJuges.push({ ...ou, ...y });
    for (const y of r.incompatibles) incompatibles.push({ ...ou, ...y });
  });
  return { objets, introuvables, compares, ecarts, apparies, nonJuges, incompatibles, ambigus };
}
/** (R115-04) Compteurs d'UN détail comparé : 1 unité jugée (écart certain ou détail entièrement jugé), plus chaque partie non jugée et sans porteur. */
export function preuveDetail(c) {
  const p = parties(c), juge = !c.ok || (!p.nj.length && !c.incompatible) ? 1 : 0;
  return { judged: juge, ...(p.nj.length ? { not_judged: p.nj.length, non_juges_exemples: cap(p.nj, 6) } : {}), ...(p.inc.length ? { sans_porteur_count: p.inc.length, sans_porteur: cap(p.inc, 6) } : {}), ...(c.ecarts ? { differs: cap(c.ecarts, 8) } : {}) };
}
/** Preuve commune des détails non jugés / sans porteur / associés de façon ambiguë (joueurs et entités). */
export const preuveNonJuges = (l) => { const nj = l.flatMap((x) => x.nonJuges), inc = l.flatMap((x) => x.incompatibles), amb = l.reduce((n, x) => n + x.ambigus, 0);
  return { ...(nj.length ? { not_judged: nj.length, non_juges_exemples: cap(nj, 6) } : {}), ...(inc.length ? { sans_porteur_count: inc.length, sans_porteur: cap(inc, 6) } : {}), ...(amb ? { associations_ambigues: amb } : {}) }; };
/**
 * Verdict commun des détails d'objets tenus (joueur, créature) : `parts` = résultats de verdictDetailsTenus. G04 : rien de comparé mais
 * des détails non jugés = NON ÉVALUÉ (avant : PASS) ; des écarts certains survivent à toute partie non jugée.
 */
export function verdictDetails(parts, regle) {
  const compares = parts.reduce((x, y) => x + y.compares, 0), ecarts = parts.flatMap((x) => x.ecarts), np = preuveNonJuges(parts);
  if (!compares) {
    if (np.not_judged) return notEvaluated('held-item-details-not-judgeable', { compares: 0, ...np });
    if (np.sans_porteur_count) return r(NOT_APPLICABLE, `${regle}.no-carrier-in-the-other-edition`, np);
    const apparies = parts.reduce((x, y) => x + y.apparies, 0);
    return apparies ? r(PASS, regle, { compares: 0, objets_sans_detail: apparies }) : notEvaluated('held-items-with-details-not-found', { introuvables: parts.reduce((x, y) => x + y.introuvables, 0) });
  }
  return !ecarts.length ? r(PASS, regle, { compares, ...np }) : r(ecarts.length >= compares ? FAIL : PARTIAL, regle, { compares, ecarts: cap(ecarts, 12), ecarts_count: ecarts.length, ...np });
}
