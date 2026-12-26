// Canonical FACTS extracted from each edition's stored data. Families compare facts,
// never raw bytes. Everything a rule needs is extracted here, in one place, so the
// same reading is applied to every converter's output.
import { placeAccrochee } from './accroche.mjs';
import { cleImposee } from './defauts-relus.mjs';
import { pileLue } from './noms-objets-bedrock.mjs';
import { get, plain, snbt, textOf, semantic, put, texteDynamique } from './nbt.mjs';
import { fullJavaState, bedrockRegistry } from './registry.mjs';
import { detailsDe } from './details-objet.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
// Mobs Java dont le codec lit `IsBaby` (Zombie et sous-classes, Piglin, Zoglin) ; les autres : `Age` < 0.
export const JAVA_LIT_ISBABY = new Set(['minecraft:zombie', 'minecraft:husk', 'minecraft:drowned', 'minecraft:zombie_villager',
  'minecraft:zombified_piglin', 'minecraft:piglin', 'minecraft:zoglin']);

// Santé d'une créature Java lue COMME LE JEU (audit du 09/11/2026, jar 26.3 désassemblé) :
// LivingEntity.readAdditionalSaveData lit `attributes`, puis setHealth(getFloatOr("Health", getMaxHealth())),
// et setHealth borne à [0, getMaxHealth()]. Santé max = base de `minecraft:max_health` s'il est écrit sans
// modificateur, sinon défaut du type (docs/reference/java-default-max-health.v1.json, généré depuis
// DefaultAttributes par tools/java/src/MccbMaxHealth.java). Attribut avec modificateurs : borne inconnue,
// valeur brute gardée.
const VIE_MAX_JAVA = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-default-max-health.v1.json', import.meta.url)), 'utf8')).max_health;
export function vieMaxJava(p, id) {
  const a = (Array.isArray(p.attributes) ? p.attributes : []).find((x) => String(x?.id ?? '').replace(/^minecraft:/, '') === 'max_health');
  if (a) return Array.isArray(a.modifiers) && a.modifiers.length ? undefined : Number(a.base);
  return VIE_MAX_JAVA[id];
}

// Keys that change on every save or tick and carry no world state a player would miss.
export const VOLATILE_JAVA_ENTITY_KEYS = new Set(['UUID', 'Motion', 'fall_distance', 'FallDistance', 'OnGround', 'PortalCooldown', 'Air', 'HurtTime', 'HurtByTimestamp', 'DeathTime', 'Brain', 'current_impulse_context_reset_grace_time', 'Rotation', 'Pos', 'Fire', 'last_hurt_by_mob', 'last_hurt_by_player', 'ticks_since_last_hurt_by_mob']);
export const VOLATILE_BEDROCK_ENTITY_KEYS = new Set(['UniqueID', 'Motion', 'FallDistance', 'OnGround', 'PortalCooldown', 'Air', 'HurtTime', 'DeathTime', 'Rotation', 'Pos', 'Fire', 'LastDimensionId', 'internalComponents', 'LinksTag', 'InventoryVersion', 'TimeStamp', 'SaveTime']);
// Contre-audit r114 (A29) : état physique d'une entité, retiré des données comparées (valeurs qui bougent à chaque tick) mais
// gardé en CLASSES qui changent ce qui arrive au joueur : en feu, en train de se noyer (air épuisé), dégâts de chute en attente
// (⌈distance − 3⌉), portail en recharge. Absent = classes par défaut.
export function physiqueEntite(fire, air, fall, portal) {
  const c = { feu: Number(fire ?? 0) > 0, noyade: air !== undefined && air !== null && Number(air) <= 0, chute: Math.max(0, Math.ceil(Number(fall ?? 0) - 3)), portail: Number(portal ?? 0) > 0 };
  return c.feu || c.noyade || c.chute || c.portail ? c : undefined;
}
export const VOLATILE_JAVA_BE_KEYS = new Set(['keepPacked', 'x', 'y', 'z']);
// MCCB 2026-11 (10/11/2026) : balise PRIVÉE d'un convertisseur (`WSJava…`, `WSBedrock…`) — clé inconnue du
// jeu, que Java comme Bedrock ignorent au chargement (et suppriment à l'enregistrement) : rien de visible.
// Déjà ignorée pour les cavaliers (key-detail.mjs, passagersJava) ; ici pour l'entité elle-même.
// Audit r114 (I20) : filtre par MARQUE retiré. Une balise privée, de n'importe quel convertisseur, est reconnue par un critère
// neutre et prouvé — clé de la sortie seule et inconnue du jeu (lib/cles-du-jeu.mjs) — appliqué à la comparaison du retour.
export const CLE_PRIVEE_CONVERTISSEUR = null;
export const VOLATILE_BEDROCK_BE_KEYS = new Set(['isMovable', 'x', 'y', 'z']);

const stripSection = (s) => String(s ?? '').replace(/§./g, '');

// ── Items ───────────────────────────────────────────────────────────────────
/** Java 1.20.5+ item stack: { id, count, components:{name: snbt}, text:{...} } */
const listeDeComposes = (t) => t?.type === 'list' && (!(t.value?.value || []).length || t.value.type === 'compound');
export function javaItem(tag) {
  if (!tag) return null;
  const p = plain(tag);
  const id = p.id;
  if (!id || id === 'minecraft:air') return null;
  // The 26.3 item codec reads `count` only (default 1). A pre-1.20.5 `Count` left in data the
  // DataFixer did not upgrade is ignored by the game, so it is ignored here too.
  const count = p.count ?? 1;
  const comps = {};
  const ct = get(tag, 'components');
  const compsSem = {};
  if (ct && ct.type === 'compound') for (const [k, v] of Object.entries(ct.value)) { put(comps, k, snbt(v)); put(compsSem, k, semantic(v, k)); }
  const pc = p.components || {};
  return {
    id, count: Number(count), components: comps, components_sem: compsSem,
    text: {
      custom_name: pc['minecraft:custom_name'] !== undefined ? textOf(pc['minecraft:custom_name']) : undefined,
      lore: Array.isArray(pc['minecraft:lore']) ? pc['minecraft:lore'].map(textOf) : undefined,
      // audit r114 (I29) : partie que seul Java résout (score, sélecteur, traduction à arguments…) dans le nom, la description ou les pages
      ...(texteDynamique(pc['minecraft:custom_name']) || texteDynamique(pc['minecraft:lore']) || texteDynamique(pc['minecraft:written_book_content']?.pages) ? { dynamique: true } : {}),
      // mission 13/12 (K07) : CHAMP par champ — un texte dynamique dans la description n'empêche plus de juger un nom statique
      ...((d) => (d.length ? { champs_dynamiques: d } : {}))([['custom_name', pc['minecraft:custom_name']], ['lore', pc['minecraft:lore']], ['pages', pc['minecraft:written_book_content']?.pages]].filter(([, v]) => texteDynamique(v)).map(([k]) => k)),
    },
    damage: pc['minecraft:damage'], unbreakable: pc['minecraft:unbreakable'] !== undefined ? true : undefined,
    repair_cost: pc['minecraft:repair_cost'],
    trim: pc['minecraft:trim'] ? { material: String(pc['minecraft:trim'].material ?? '').replace(/^minecraft:/, ''), pattern: String(pc['minecraft:trim'].pattern ?? '').replace(/^minecraft:/, '') } : undefined,
    dyed_color: pc['minecraft:dyed_color'] !== undefined ? (typeof pc['minecraft:dyed_color'] === 'object' ? pc['minecraft:dyed_color'].rgb : pc['minecraft:dyed_color']) : undefined,
    written_book: pc['minecraft:written_book_content'] ? {
      title: textOf(pc['minecraft:written_book_content'].title?.raw ?? pc['minecraft:written_book_content'].title),
      author: pc['minecraft:written_book_content'].author,
      pages: (pc['minecraft:written_book_content'].pages || []).map((pg) => textOf(pg?.raw ?? pg)),
    } : undefined,
    writable_book: pc['minecraft:writable_book_content'] ? { pages: (pc['minecraft:writable_book_content'].pages || []).map((pg) => String(pg?.raw ?? pg)) } : undefined,
    snbt: snbt(tag), semantic: semantic(tag),
  };
}

/** Bedrock item stack: { id, count, aux, tag snbt, text:{...} } */
export function bedrockItem(tag) {
  if (!tag) return null;
  tag = pileLue(tag); // (R127-17) nom tel que le jeu le lit
  const p = plain(tag);
  const id = p.Name;
  if (!id || id === 'minecraft:air' || !(p.Count > 0)) return null;
  const t = p.tag || {};
  const disp = t.display || {};
  const fact = {
    id, count: Number(p.Count), aux: p.Damage,
    text: {
      custom_name: disp.Name !== undefined ? stripSection(disp.Name) : undefined,
      lore: Array.isArray(disp.Lore) ? disp.Lore.map(stripSection) : undefined,
    },
    damage: t.Damage, unbreakable: t.Unbreakable ? true : undefined, repair_cost: t.RepairCost,
    trim: t.Trim ? { material: String(t.Trim.Material ?? '').replace(/^minecraft:/, ''), pattern: String(t.Trim.Pattern ?? '').replace(/^minecraft:/, '') } : undefined,
    dyed_color: t.customColor !== undefined ? t.customColor : undefined,
    written_book: (id === 'minecraft:written_book' && t.pages) ? { title: t.title, author: t.author, pages: t.pages.map((pg) => String(pg.text ?? '')) } : undefined,
    writable_book: (id === 'minecraft:writable_book' && t.pages) ? { pages: t.pages.map((pg) => String(pg.text ?? '')) } : undefined,
    tag: t && Object.keys(t).length ? snbt(get(tag, 'tag')) : null,
    tag_sem: tagSemantic(get(tag, 'tag')),
    block: p.Block ? snbt(get(tag, 'Block')) : null,
    snbt: snbt(tag), semantic: semantic(tag),
  };
  // Table 1.10 (07/11/2026) : nom et clés d'état du `Block` de la pile, pour la règle 40 étendue
  // (families/item_stack.mjs). Non énumérable : ne change aucune comparaison ni aucun SNBT.
  if (p.Block?.name) Object.defineProperty(fact, 'blockEntry', { value: { name: p.Block.name, stateKeys: Object.keys(p.Block.states || {}) }, enumerable: false });
  return fact;
}

// Rule 39 (audit 2026-09-25): an item `tag` compared as the GAME reads it. Bedrock writes
// `Damage:0` / `RepairCost:0` on some stacks and not on others, and an empty list (a
// firework's `Explosions:[]`) is the same as no list: all are the default state. They are
// removed before comparing; a tag that is then empty is no tag at all.
function tagSemantic(t) {
  if (!t || t.type !== 'compound') return null;
  const strip = (v, top) => {
    if (v?.type === 'compound') {
      const o = {};
      for (const [k, x] of Object.entries(v.value)) {
        if (top && (k === 'Damage' || k === 'RepairCost') && Number(x?.value) === 0) continue;
        const y = strip(x, false);
        if (y !== undefined) put(o, k, y);
      }
      return { type: 'compound', value: o };
    }
    if (v?.type === 'list' && !(v.value?.value || []).length) return undefined;
    return v;
  };
  const s = strip(t, true);
  return Object.keys(s.value).length ? semantic(s) : null;
}

// ── Block entities ──────────────────────────────────────────────────────────
const lines4 = (a) => (Array.isArray(a) ? a.map((x) => textOf(x)) : []);
/** Java block entity facts. */
export function javaBlockEntity(tag) {
  const p = plain(tag);
  const f = { id: p.id, pos: [p.x, p.y, p.z], data: {}, sem: {} };
  for (const [k, v] of Object.entries(tag.value)) if (!VOLATILE_JAVA_BE_KEYS.has(k)) { put(f.data, k, snbt(v)); put(f.sem, k, semantic(v, k)); }
  if (p.CustomName !== undefined) f.custom_name = textOf(p.CustomName);
  if (texteDynamique(p.CustomName)) f.custom_name_dynamique = true;
  const items = get(tag, 'Items');
  if (items) f.items = (items.value.value || []).map((v) => ({ slot: v.Slot?.value ?? null, item: javaItem({ type: 'compound', value: v }) })).filter((x) => x.item);
  if (items && !listeDeComposes(items)) f.items_illisibles = true; // mission 13/12 (F06) : contenu présent mais non lisible comme des piles
  if (p.front_text || p.back_text) {
    f.sign = {
      front: lines4(p.front_text?.messages), back: lines4(p.back_text?.messages),
      front_color: p.front_text?.color ?? 'black', back_color: p.back_text?.color ?? 'black',
      front_glowing: !!p.front_text?.has_glowing_text, back_glowing: !!p.back_text?.has_glowing_text, waxed: !!p.is_waxed,
      ...(texteDynamique(p.front_text?.messages) || texteDynamique(p.back_text?.messages) ? { dynamique: true } : {}),
      ...((d) => (d.length ? { faces_dynamiques: d } : {}))(['front', 'back'].filter((k) => texteDynamique(p[`${k}_text`]?.messages))), // (K07)
    };
  }
  if (/command_block/.test(p.id || '')) f.command = { text: String(p.Command ?? ''), auto: !!p.auto, track_output: p.TrackOutput === undefined ? true : !!p.TrackOutput };
  if (p.Book) f.lectern_book = javaItem(get(tag, 'Book'));
  if (p.RecordItem) f.record = javaItem(get(tag, 'RecordItem'));
  return f;
}

/** Bedrock block entity facts. */
export function bedrockBlockEntity(tag) {
  const p = plain(tag);
  const f = { id: p.id, pos: [p.x, p.y, p.z], data: {}, sem: {} };
  for (const [k, v] of Object.entries(tag.value)) if (!VOLATILE_BEDROCK_BE_KEYS.has(k)) { put(f.data, k, snbt(v)); put(f.sem, k, semantic(v, k)); }
  if (p.CustomName !== undefined) f.custom_name = stripSection(p.CustomName);
  const items = get(tag, 'Items');
  // Rule 44: a POSITIONAL list (no entry carries `Slot`, e.g. ChiseledBookshelf's six
  // fixed entries, empty ones included) is indexed by position, taken before empty
  // entries are dropped. With `slot: null` every book of a shelf matched the first one.
  if (items) {
    const list = items.value.value || [];
    const positional = !list.some((v) => v.Slot);
    f.items = list.map((v, i) => ({ slot: v.Slot?.value ?? (positional ? i : null), item: bedrockItem({ type: 'compound', value: v }) })).filter((x) => x.item);
    if (!listeDeComposes(items)) f.items_illisibles = true; // (F06)
  }
  // Rule 56: a Bedrock campfire keeps its four positions as Item1..Item4 (no Items list);
  // position i+1 is Java slot i (je2be-core 8dfc4de, both directions).
  if ((p.id === 'Campfire' || p.id === 'SoulCampfire') && !items) {
    f.items = [1, 2, 3, 4].map((n) => ({ slot: n - 1, item: bedrockItem(get(tag, `Item${n}`)) })).filter((x) => x.item);
  }
  if (p.id === 'Sign' || p.id === 'HangingSign') {
    const face = (t) => (t ? String(t.Text ?? '').split('\n') : []);
    f.sign = {
      front: face(p.FrontText), back: face(p.BackText),
      front_color_argb: p.FrontText?.SignTextColor, back_color_argb: p.BackText?.SignTextColor,
      front_glowing: !!p.FrontText?.IgnoreLighting, back_glowing: !!p.BackText?.IgnoreLighting, waxed: !!p.IsWaxed,
    };
  }
  // MCCB 2026-12 (A-11) : objet d'un cadre Bedrock (bloc-entité) ; rotation en degrés (Java : 0–7 × 45°).
  if ((p.id === 'ItemFrame' || p.id === 'GlowItemFrame') && p.Item?.Name) f.frame = cadre(p.Item.Name, Number(p.Item.Count ?? 1), Math.round(Number(p.ItemRotation ?? 0) / 45) & 7, 'bedrock', p.Item);
  if (p.id === 'CommandBlock') f.command = { text: String(p.Command ?? ''), auto: !!p.auto, track_output: p.TrackOutput === undefined ? true : !!p.TrackOutput };
  // Audit r114 (I8) : la clé `Version` du bloc décide de la GRAMMAIRE avec laquelle le jeu lit la commande (mesuré sur le serveur
  // officiel : docs/reference/bedrock-commande-version-bds.txt). Gardée à part de `command` (le registre ne change pas).
  if (p.id === 'CommandBlock') f.command_version = Number.isInteger(p.Version) ? p.Version : null;
  if (p.book) f.lectern_book = bedrockItem(get(tag, 'book'));
  if (p.RecordItem) f.record = bedrockItem(get(tag, 'RecordItem'));
  return f;
}

// ── Trades ──────────────────────────────────────────────────────────────────
// Rule 58 (v1.3 closure): a trade offer is read with ALL its costs. Java: `buy` and `buyB` are
// item stacks (count: codec default 1). Bedrock: `buyA` / `buyB` stacks (current cost, `Count`)
// and `buyCountA` / `buyCountB` (base cost: they differ when a discount applies, e.g. a cured
// villager in R01: buyA.Count 17, buyCountA 24). The same reader serves the source (from the
// fixture's stored `Offers`) and the target, so both sides are read alike.
const jCount = (it) => (it?.id ? Number(it.count ?? 1) : undefined); // same codec default as items
export function tradeOffers(edition, offers) {
  const list = offers?.Recipes;
  if (!Array.isArray(list)) return undefined;
  // `buyCountEff` : prix affiché par Java hors demande et réputation (base + `specialPrice`).
  if (edition === 'java') return list.map((o) => ({ buy: o.buy?.id, buyCount: jCount(o.buy), buyB: o.buyB?.id, buyBCount: jCount(o.buyB), sell: o.sell?.id, sellCount: jCount(o.sell),
    buyCountEff: jCount(o.buy) === undefined ? undefined : Math.max(1, jCount(o.buy) + Number(o.specialPrice ?? 0)) }));
  return list.map((o) => {
    const b = o.buyB?.Name || undefined;
    return { buy: o.buyA?.Name, buyCount: o.buyA?.Count, buyB: b, buyBCount: b ? o.buyB?.Count : undefined, sell: o.sell?.Name, sellCount: o.sell?.Count, tier: o.tier, buyCountA: o.buyCountA, buyCountB: o.buyCountB, pmA: o.priceMultiplierA === undefined ? undefined : Number(o.priceMultiplierA) };
  });
}

// ── Entities ────────────────────────────────────────────────────────────────
const num = (v) => (v === undefined || v === null ? undefined : Number(v));
/** Java entity facts. */
export function javaEntity(tag) {
  const p = plain(tag);
  const f = { id: p.id, pos: placeAccrochee(p) ?? (p.Pos || []).map(Number), data: {}, sem: {} }; // (R128-39) tableau, cadre : place recalculée par le jeu
  // MCCB 2026-11 : mouvement gardé à part (exclu de `data`, volatil au retour) pour la règle
  // inter-éditions des états temporaires (lib/cross-data.mjs).
  if (Array.isArray(p.Motion)) f.motion = p.Motion.map(Number);
  { const ph = physiqueEntite(p.Fire, p.Air, p.fall_distance ?? p.FallDistance, p.PortalCooldown); if (ph) f.physique = ph; }
  // MCCB 2026-12 (A-20, A-15) : orientation gardée à part (comparée pour les porte-armures) ; mémoires PERSISTANTES
  // du villageois (lit, poste, rassemblement) — `Brain` reste volatil pour le reste.
  if (Array.isArray(p.Rotation)) f.rotation = p.Rotation.map(Number);
  const mem = p.Brain?.memories;
  if (mem && typeof mem === 'object') { const garde = Object.fromEntries(Object.entries(mem).filter(([k]) => /(^|:)(home|job_site|potential_job_site|meeting_point)$/.test(k)).sort(([a], [b]) => a.localeCompare(b))); if (Object.keys(garde).length) f.brain = JSON.stringify(garde); }
  if (p.Item && /item_frame$/.test(String(p.id))) f.frame = cadre(p.Item.id, Number(p.Item.count ?? 1), Number(p.ItemRotation ?? 0), 'java', p.Item);
  for (const [k, v] of Object.entries(tag.value)) if (!VOLATILE_JAVA_ENTITY_KEYS.has(k)) { put(f.data, k, snbt(v)); put(f.sem, k, semantic(v, k)); }
  f.tags = p.Tags || [];
  f.uuid = Array.isArray(p.UUID) ? p.UUID.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('') : undefined;
  if (p.CustomName !== undefined) f.custom_name = textOf(p.CustomName);
  if (texteDynamique(p.CustomName)) f.custom_name_dynamique = true;
  const vieMax = vieMaxJava(p, p.id);
  f.living = p.DeathTime !== undefined || Array.isArray(p.attributes) || Array.isArray(p.Attributes) || VIE_MAX_JAVA[p.id] !== undefined;
  const brute = f.living ? num(p.Health) : undefined;
  f.health = !f.living ? undefined : vieMax === undefined ? brute : brute === undefined ? vieMax : Math.min(Math.max(brute, 0), vieMax);
  // Objet au sol / orbe : `Age` négatif = minuteur de disparition, pas un bébé (MCCB 2026-11).
  // Le jeu ne lit `IsBaby` que pour la famille zombie, le piglin et le zoglin (JAVA_LIT_ISBABY) ; tout
  // autre mob (hoglin compris : Animal → AgeableMob) est bébé par `Age` < 0 et ignore `IsBaby` (10/11/2026 :
  // J03, hoglin Java 26.3 source = `Age`, sans `IsBaby`).
  f.baby = /^minecraft:(item|experience_orb|xp_orb)$/.test(String(f.id)) ? undefined
    : JAVA_LIT_ISBABY.has(String(p.id)) ? (p.IsBaby !== undefined ? !!p.IsBaby : (p.Age !== undefined ? Number(p.Age) < 0 : undefined))
    : (p.Age !== undefined ? Number(p.Age) < 0 : p.IsBaby !== undefined ? false : undefined);
  f.tamed = p.Owner !== undefined || p.Tame === 1 ? true : (p.Tame === 0 ? false : undefined);
  f.persistent = p.PersistenceRequired !== undefined ? !!p.PersistenceRequired : undefined;
  const eq = [];
  const e = get(tag, 'equipment');
  if (e && e.type === 'compound') for (const [slot, v] of Object.entries(e.value)) { const it = javaItem(v); if (it) eq.push({ slot, item: it }); }
  f.equipment = eq;
  // Rule 53: each stack keeps its stored position (`Slot`; Java villager-like `Inventory`
  // lists store none: null).
  const inv = [];
  for (const k of ['Inventory', 'Items']) {
    const l = get(tag, k);
    if (l && l.type === 'list') for (const v of l.value.value || []) { const it = javaItem({ type: 'compound', value: v }); if (it) inv.push({ ...it, slot: v.Slot?.value ?? null }); }
  }
  f.inventory = inv;
  f.passengers = (p.Passengers || []).map((x) => x.id);
  f.offers = tradeOffers('java', p.Offers);
  return f;
}

/** Bedrock actor facts. */
/**
 * R128 — type que le JEU crée pour un acteur Bedrock. `definitions` nomme l'entité (`+minecraft:<type>`) ; quand il en nomme UNE AUTRE que `identifier` sans
 * nommer la sienne, le serveur officiel 1.26.70 crée l'autre (mesuré : `piglin_brute` avec `+minecraft:piglin`, réenregistré `minecraft:piglin`). Un
 * `identifier` inconnu du jeu reste tel quel : l'acteur n'est pas créé du tout (mesuré : `zombified_piglin`).
 */
export function identiteBedrock(p) {
  const id = p.identifier, connus = bedrockRegistry().entities; if (!connus.has(id)) return id;
  const noms = (Array.isArray(p.definitions) ? p.definitions : []).map(String).filter((x) => x.startsWith('+')).map((x) => x.slice(1)).filter((x) => connus.has(x));
  return noms.length && !noms.includes(id) ? noms[0] : id;
}
export function bedrockEntity(tag) {
  const p = plain(tag); const id = identiteBedrock(p);
  const f = { id, pos: (p.Pos || []).map(Number), data: {}, sem: {} };
  // MCCB 2026-11 : mouvement gardé à part (exclu de `data`, volatil au retour) pour la règle
  // inter-éditions des états temporaires (lib/cross-data.mjs).
  if (Array.isArray(p.Motion)) f.motion = p.Motion.map(Number);
  { const ph = physiqueEntite(p.Fire, p.Air, p.fall_distance ?? p.FallDistance, p.PortalCooldown); if (ph) f.physique = ph; }
  if (Array.isArray(p.Rotation)) f.rotation = p.Rotation.map(Number);
  for (const [k, v] of Object.entries(tag.value)) if (!VOLATILE_BEDROCK_ENTITY_KEYS.has(k)) { put(f.data, k, snbt(v)); put(f.sem, k, semantic(v, k)); }
  if (id === 'minecraft:wandering_trader' && tag.value.TimeStamp) put(f.sem, 'TimeStamp', semantic(tag.value.TimeStamp, 'TimeStamp')); // (R128-44) départ du marchand : lu par sa seule règle
  f.tags = p.Tags || [];
  f.uuid = p.UniqueID !== undefined ? String(p.UniqueID) : undefined;
  if (p.CustomName !== undefined && p.CustomName !== '') f.custom_name = stripSection(p.CustomName);
  const hp = (p.Attributes || []).find((a) => a.Name === 'minecraft:health');
  f.living = !!hp;
  f.health = hp ? Number(hp.Current ?? hp.Base) : undefined; // (R128-101) le serveur 1.26.70.3 n'écrit plus `Current` quand il égale `Base`
  f.max_health = hp ? Number(hp.Max) : undefined;
  f.baby = p.IsBaby !== undefined ? !!p.IsBaby : undefined;
  f.tamed = cleImposee('bedrock', 'entity', f.id, 'IsTamed') ? true : p.IsTamed !== undefined ? !!p.IsTamed : undefined; // (R128-38) espèce toujours apprivoisée
  f.persistent = p.Persistent !== undefined ? !!p.Persistent : undefined;
  const eq = [];
  const slotNames = { Armor: ['head', 'chest', 'legs', 'feet', 'body'], Mainhand: ['mainhand'], Offhand: ['offhand'] };
  for (const [k, names] of Object.entries(slotNames)) {
    const l = get(tag, k);
    if (l && l.type === 'list') (l.value.value || []).forEach((v, i) => { const it = bedrockItem({ type: 'compound', value: v }); if (it) eq.push({ slot: names[i] || `${k}${i}`, item: it }); });
  }
  // REPRESENTATION (docs/fixture-rules.md §3.4): Bedrock keeps a mount's saddle as the
  // Saddled flag, and the mount's equipment in the first ChestItems slots — read back as the
  // Java equipment slots 'saddle' / 'body'. The layout depends on the species (rule 55):
  //   horse (and skeleton / zombie horse): 0 saddle, 1 armour (B02, built in the retail client);
  //   donkey, mule: 0 saddle, 1–15 = the 15 chest slots (B02 donkey: 16 entries) — slot 1 is
  //     NOT armour (a donkey wears none);
  //   llama, trader llama: 0 carpet ('body'), then the chest slots;
  //   camel, camel husk: 0 saddle, 1 'body' (unchanged, no native example).
  const layout = /^minecraft:(donkey|mule)$/.test(id || '') ? { 0: 'saddle' }
    : /llama/.test(id) ? { 0: 'body' }
    : /(horse|camel)/.test(id) ? { 0: 'saddle', 1: 'body' } : {};
  const inv = [];
  const has = (slot) => eq.some((x) => x.slot === slot);
  for (const k of ['ChestItems', 'Inventory']) {
    const l = get(tag, k);
    if (!l || l.type !== 'list') continue;
    for (const v of l.value.value || []) {
      const it = bedrockItem({ type: 'compound', value: v });
      if (!it) continue;
      const slot = v.Slot?.value;
      const as = k === 'ChestItems' ? layout[slot] : undefined;
      if (as) { if (!has(as)) eq.push({ slot: as, item: it }); continue; }
      inv.push({ ...it, slot: slot ?? null }); // rule 53: position kept
    }
  }
  if (p.Saddled && !has('saddle')) eq.push({ slot: 'saddle', item: { id: 'minecraft:saddle', count: 1, snbt: 'Saddled:1b', virtual: true } });
  f.equipment = eq;
  f.inventory = inv;
  f.offers = tradeOffers('bedrock', p.Offers);
  // Bedrock keeps the offers of every tier; only tiers <= TradeTier are unlocked.
  f.trade_tier = p.TradeTier;
  return f;
}

// ── Blocks ──────────────────────────────────────────────────────────────────
export function javaBlock(b) { return b ? fullJavaState(b.name, b.props) : null; }
export function bedrockBlock(b) { return b ? { name: b.name, states: b.states || {}, layer1: b.layer1 ? b.layer1.name : null } : null; }

// MCCB 2026-12 (A-11/A-12, 06/12/2026) : objet d'un cadre avec ses DÉTAILS (carte pointée, nom, enchantements…) — une
// carte murale qui perd sa carte ou pointe vers une autre n'était pas vue (seuls l'objet, le nombre et la rotation l'étaient).
function cadre(item, count, rotation, edition, it) {
  let details = {}; try { details = detailsDe(edition, it); } catch { details = {}; }
  return Object.keys(details).length ? { item, count, rotation, details } : { item, count, rotation };
}
