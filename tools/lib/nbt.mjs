// NBT helpers shared by every MCCB oracle.
//
// Parsing is delegated to prismarine-nbt (MIT). Everything else here is MCCB's own:
// a canonical, TYPE-PRESERVING text form used for equality and for evidence, and a
// plain-JS view used for rules. A byte 1 and an int 1 are different values in
// Minecraft; the canonical form keeps them different.
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const nbt = require('prismarine-nbt');
const { parseBigFast, mutf8 } = await import('./nbt-fast.mjs');

/**
 * An own key, whatever the key ("__proto__" included): an NBT compound key is data, never a
 * property of the JavaScript object model (v1.3 closure, pass 5).
 */
export const put = (o, k, v) => { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true }); return o; };
/**
 * prismarine-nbt stores a compound key with `obj[name] = value`: a key "__proto__" does not
 * become a key — the tag becomes the object's PROTOTYPE. The tag is still there, exactly: it is
 * put back as an own key "__proto__" and the prototype restored, at every depth.
 */
export function restoreProtoKeys(tag) {
  if (!tag || typeof tag !== 'object') return tag;
  if (tag.type === 'compound' && tag.value && typeof tag.value === 'object') {
    const v = tag.value;
    const p = Object.getPrototypeOf(v);
    if (p !== Object.prototype && p !== null && typeof p === 'object' && typeof p.type === 'string') { Object.setPrototypeOf(v, Object.prototype); put(v, '__proto__', p); }
    for (const k of Object.keys(v)) restoreProtoKeys(v[k]);
  } else if (tag.type === 'list' && tag.value) {
    const { type, value } = tag.value;
    if (type === 'compound' || type === 'list') for (const e of value || []) restoreProtoKeys({ type, value: e });
  }
  return tag;
}

/** Parse one NBT document (auto-detects gzip / zlib / raw). */
export async function parseNbt(buf, endian = 'big') {
  let raw = buf;
  if (buf[0] === 0x1f && buf[1] === 0x8b) raw = zlib.gunzipSync(buf);
  else if (buf[0] === 0x78 && (buf[1] === 0x9c || buf[1] === 0x01 || buf[1] === 0xda || buf[1] === 0x5e)) raw = zlib.inflateSync(buf);
  // 09/11/2026 : lecteur Java dédié (lib/nbt-fast.mjs), même arbre ; au moindre écart, prismarine.
  if (endian === 'big' && !process.env.MCCB_NBT_PRISMARINE) {
    try { return parseBigFast(raw); } catch { /* forme inhabituelle : lecture de référence */ }
  }
  const t = restoreProtoKeys(nbt.parseUncompressed(raw, endian));
  // Audit r114 (C11) : repli de référence (prismarine décode en UTF-8 standard). Un document Java qui contient des octets
  // propres au Modified UTF-8 ne peut pas être relu exactement par ce chemin : signalé, jamais confondu en silence.
  if (endian === 'big' && (raw.includes(0xed) || raw.includes(Buffer.from([0xc0, 0x80]))) && JSON.stringify(t).includes('�')) {
    t.mccb_chaines_non_exactes = true;
    // Contre-audit r114 (A34) : le marqueur n'était lu par personne (`plain()` le perdait). Le signal est maintenant CONSOMMÉ :
    //  • chaque chaîne possiblement mal décodée reçoit un suffixe UNIQUE — elle ne peut plus servir de preuve d'égalité (deux
    //    chaînes différentes ramenées aux mêmes caractères de remplacement ne sont plus « égales ») ;
    //  • le document est compté (`chainesNonExactes()`) : le registre refuse une source qui en porte, la notation l'écrit dans son
    //    résumé et le comparatif le signale sur la cellule.
    const n = marquerChainesNonExactes(t);
    NON_EXACTES.documents++; NON_EXACTES.chaines += n;
  }
  return t;
}
const NON_EXACTES = { documents: 0, chaines: 0 };
let numeroNonExacte = 0;
/** Documents et chaînes décodés de façon possiblement inexacte depuis le début du processus (repli de lecture, A34). */
export const chainesNonExactes = () => ({ ...NON_EXACTES });
export const MARQUE_NON_EXACTE = '\u0000mccb:chaine-non-exacte#';
function marquerChainesNonExactes(tag) {
  let n = 0;
  const voir = (x) => {
    if (!x || typeof x !== 'object') return;
    if (x.type === 'string' && typeof x.value === 'string' && x.value.includes('�')) { x.value = `${x.value}${MARQUE_NON_EXACTE}${++numeroNonExacte}`; n++; return; }
    if (x.type === 'compound' && x.value) for (const k of Object.keys(x.value)) voir(x.value[k]);
    else if (x.type === 'list' && x.value) {
      if (x.value.type === 'string') x.value.value = (x.value.value || []).map((v) => (typeof v === 'string' && v.includes('�') ? (n++, `${v}${MARQUE_NON_EXACTE}${++numeroNonExacte}`) : v));
      else if (x.value.type === 'compound' || x.value.type === 'list') for (const e of x.value.value || []) voir({ type: x.value.type, value: e });
    }
  };
  voir(tag);
  return n;
}

/** Parse every little-endian NBT compound concatenated in a Bedrock value. */
export function parseAllLittle(buf) {
  const out = [];
  let off = 0;
  while (off < buf.length) {
    const r = nbt.protos.little.parsePacketBuffer('nbt', buf, off);
    out.push(restoreProtoKeys(r.data));
    if (!r.metadata.size) break;
    off += r.metadata.size;
  }
  return out;
}

/**
 * Rapport F/G (F09) : même lecture, sans exception — { docs, erreur } : les composés lus avant l'erreur sont rendus, l'erreur est dite.
 * Une lecture impossible n'est ni une absence ni la preuve que le jeu rejette la donnée.
 */
export function parseAllLittleTolerant(buf) {
  const docs = []; let off = 0;
  try {
    while (off < buf.length) {
      const r = nbt.protos.little.parsePacketBuffer('nbt', buf, off);
      docs.push(restoreProtoKeys(r.data));
      if (!r.metadata.size) break;
      off += r.metadata.size;
    }
  } catch (e) { return { docs, erreur: `octet ${off} sur ${buf.length} : ${String(e.message || e).slice(0, 120)}` }; }
  return { docs, erreur: null };
}

export function parseOneLittle(buf) {
  return restoreProtoKeys(nbt.protos.little.parsePacketBuffer('nbt', buf, 0).data);
}

const longToString = (v) => {
  if (typeof v === 'bigint') return v.toString();
  if (Array.isArray(v)) return ((BigInt(v[0]) << 32n) | BigInt(v[1] >>> 0)).toString();
  return String(v);
};

/** Canonical typed text of a tag ({type,value} as produced by prismarine-nbt). */
export function snbt(tag) {
  if (tag == null) return 'null';
  const { type, value } = tag;
  switch (type) {
    case 'byte': return `${value}b`;
    case 'short': return `${value}s`;
    case 'int': return `${value}`;
    case 'long': return `${longToString(value)}L`;
    // R117 (K01/C21) : zéro négatif écrit tel qu'il est stocké (avant : `0f`, confondu avec +0) ; NaN et infinis gardent leur nom
    case 'float': return `${Object.is(value, -0) ? '-0.0' : value}f`;
    case 'double': return `${Object.is(value, -0) ? '-0.0' : value}d`;
    case 'string': return JSON.stringify(value);
    case 'byteArray': return `[B;${value.map((x) => `${x}b`).join(',')}]`;
    case 'intArray': return `[I;${value.join(',')}]`;
    case 'longArray': return `[L;${value.map((x) => `${longToString(x)}L`).join(',')}]`;
    case 'list': return `[${(value.value || []).map((v) => snbt({ type: value.type, value: v })).join(',')}]`;
    case 'compound': {
      const keys = Object.keys(value).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${snbt(value[k])}`).join(',')}}`;
    }
    default: return `?${type}:${JSON.stringify(value)}`;
  }
}

/** Plain JS view (numbers, strings, arrays, objects; longs as decimal strings). */
export function plain(tag) {
  if (tag == null) return tag;
  const { type, value } = tag;
  switch (type) {
    case 'long': return longToString(value);
    case 'longArray': return value.map(longToString);
    case 'list': return (value.value || []).map((v) => plain({ type: value.type, value: v }));
    case 'compound': {
      const o = {};
      for (const k of Object.keys(value)) put(o, k, plain(value[k]));
      return o;
    }
    default: return value;
  }
}

/**
 * Semantic canonical form (METHODOLOGY §5.4): the plain value with
 *  - a text component that is only {text:"x"} written as the string "x" (Minecraft
 *    reads both identically),
 *  - empty compounds / empty lists removed from compounds (absent ≡ empty),
 *  - numeric width ignored (1b ≡ 1s ≡ 1), compound keys sorted.
 * Used only as a SECOND chance after strict equality; results say which one matched.
 */
// Audit r114 (C21) : « { text: "x" } ≡ "x" » n'est vrai que pour un COMPOSANT DE TEXTE. Avant, la réduction s'appliquait à
// tout composé, à toute profondeur : `{quest:{text:"done"}}` et `{quest:"done"}` (données libres d'un `custom_data`, d'un
// marqueur…) étaient déclarés égaux alors qu'une commande qui lit `quest.text` les distingue. Elle ne s'applique plus que là
// où le schéma du jeu attend un composant de texte (TEXTE_RACINE : la valeur de ces clés, et tout ce qu'elle contient), et
// jamais sous une clé de données LIBRES (DONNEES_LIBRES, à toute profondeur).
export const TEXTE_RACINE = new Set(['CustomName', 'minecraft:custom_name', 'minecraft:item_name', 'minecraft:lore', 'messages', 'filtered_messages', 'raw', 'filtered', 'DisplayName', 'text', 'LastOutput']);
export const DONNEES_LIBRES = new Set(['minecraft:custom_data', 'BukkitValues', 'PublicBukkitValues', 'data']);
/** État de texte de la valeur rangée sous `cle` dans un parent d'état `etat` ('non' | 'oui' | 'libre'). */
/**
 * R117 (K01/C21) — deux états de conteneur : 'libre' = données réellement LIBRES (vides, tableaux typés ET types scalaires gardés) : composant `custom_data`,
 * `BukkitValues`, `data` d'une entité Java (marqueur), et les racines désignées par l'appelant (fichier de données inconnu, enregistrement Bedrock sans
 * règle : `semanticLibre`) ; 'vides' = clé `data` d'une STRUCTURE du jeu (coffre-fort Bedrock, bloc de structure, fichiers vanilla lus par codec) : vides
 * et tableaux typés gardés comme en R116, largeur des scalaires sans effet (règle 2). Mesuré sur les registres : une clé `data` n'est pas libre par son nom.
 */
const TYPES_LIBRES = new Set(['minecraft:custom_data', 'BukkitValues', 'PublicBukkitValues']);
export const etatTexte = (etat, cle) => (etat === 'libre' || TYPES_LIBRES.has(cle) ? 'libre' : etat === 'vides' || DONNEES_LIBRES.has(cle) ? 'vides' : etat === 'oui' || TEXTE_RACINE.has(cle) ? 'oui' : 'non');
/** `cle` : clé sous laquelle la valeur est rangée, quand l'appelant la connaît (ex. nom du composant d'objet). */
export function semantic(tag, cle = null) { return JSON.stringify(semNode(tag, cle === null ? 'non' : etatTexte('non', cle))); }
/** Projection d'une racine de données LIBRES désignée par l'appelant (types scalaires gardés). */
export function semanticLibre(tag) { return JSON.stringify(semNode(tag, 'libre')); }
/**
 * R116 (lot B, K01/C21) — la projection ne réduit JAMAIS des données LIBRES (`custom_data`, `data` d'un marqueur, contenu d'un fichier de données
 * sauvegardées…) : un composé ou une liste vides y sont des valeurs, et un tableau typé (`[I;…]`, `[B;…]`, `[L;…]`) y reste distinct d'une liste
 * (forme ['I', [...]] : impossible pour une liste NBT, toujours homogène). Avant, `{quest:{}}` et l'absence de `quest`, `[I;1,2]` et `[1,2]`
 * avaient la même projection : 12 variantes U16 égales, papier « technique » (U13), stockage restitué amputé en PASS (U18). Ailleurs, la projection
 * reste celle de la recherche de candidats (vides retirés, sauf VIDES_FONCTIONNELS) : une égalité n'y est jamais une preuve à elle seule.
 */
const TABLEAU = { byteArray: 'B', intArray: 'I', longArray: 'L' };
/**
 * R117 (K01/C21) — dans des données LIBRES, un scalaire garde son TYPE NBT dans la projection aussi : byte, short, int, long (exact), float, double y sont
 * des valeurs différentes (une commande `execute if data` les distingue), et un long n'y devient jamais la chaîne de ses chiffres (avant : `{quest:1L}` et
 * `{quest:"1"}` avaient la même projection, PASS ; 72 des 120 combinaisons du contre-audit). Forme : texte `\u0001<t>:<valeur exacte>` (zéro négatif,
 * NaN et infinis compris) ; une chaîne qui commencerait par `\u0001` est échappée (`\u0001S:`), aucune collision. Les listes portent le type de leurs
 * éléments par les éléments eux-mêmes ; composés et listes restent des objets et tableaux (consommateurs inchangés).
 */
export const MARQUE_LIBRE = '\u0001';
const TYPE_SCALAIRE = { byte: 'b', short: 's', int: 'i', long: 'l', float: 'f', double: 'd' };
const nombreExact = (v) => (Object.is(v, -0) ? '-0' : String(v));
/** Scalaire typé relu comme la projection ordinaire (long : ses chiffres, autre nombre : nombre) — pour une structure CONNUE du jeu rangée en données libres. */
export const scalaireClassique = (x) => (typeof x === 'string' && x[0] === MARQUE_LIBRE ? (x[1] === 'S' ? x.slice(3) : x[1] === 'l' ? x.slice(3) : Number(x.slice(3))) : x);
/** Valeur d'un scalaire de données libres (projection) : nombre pour un scalaire typé, texte pour une chaîne, sinon inchangée. */
export const valeurLibre = (x) => (typeof x === 'string' && x[0] === MARQUE_LIBRE ? (x[1] === 'S' ? x.slice(3) : Number(x.slice(3))) : x);
function semNode(t, etat) {
  if (t == null || typeof t !== 'object' || typeof t.type !== 'string' || !('value' in t)) return semVal(t, etat); // valeur déjà simple
  const { type, value } = t;
  if (etat === 'libre' && TYPE_SCALAIRE[type]) return `${MARQUE_LIBRE}${TYPE_SCALAIRE[type]}:${type === 'long' ? longToString(value) : nombreExact(value)}`;
  if (etat === 'libre' && type === 'string' && typeof value === 'string' && value[0] === MARQUE_LIBRE) return `${MARQUE_LIBRE}S:${value}`;
  if (type === 'compound') {
    const keys = Object.keys(value);
    if (etat === 'oui' && keys.length === 1 && keys[0] === 'text' && value.text?.type === 'string') return value.text.value;
    const o = {};
    for (const k of keys.sort()) {
      const ek = etatTexte(etat, k), x = semNode(value[k], ek), garde = ek === 'libre' || ek === 'vides' || VIDES_FONCTIONNELS.has(k);
      if (!garde && x && typeof x === 'object' && !Object.keys(x).length) continue; // (objet ou liste vides, hors données libres)
      put(o, k, x);
    }
    return o;
  }
  if (type === 'list') return (value?.value || []).map((v) => semNode({ type: value.type, value: v }, etat));
  if (TABLEAU[type]) return etat === 'libre' || etat === 'vides' ? [TABLEAU[type], plain(t)] : plain(t);
  return plain(t);
}
/**
 * R116 (lot B) — chemins où deux valeurs diffèrent DANS LA FORME FIDÈLE (gameRead : présence, type structurel, valeurs vides comprises). Sert quand la
 * projection ne montre aucun écart mais que la forme fidèle en a : la différence est NOMMÉE, jamais « technique » faute de chemin.
 */
export function cheminsFideles(a, b, { root = null } = {}) {
  const A = a == null ? null : JSON.parse(gameRead(a, { root }) ?? 'null'), B = b == null ? null : JSON.parse(gameRead(b, { root }) ?? 'null'), out = [];
  // R117b (F03 rejoué) : chemin INJECTIF — une clé qui contient `.`, `[`, `]`, `"` ou `\` (ou vide) est écrite entre guillemets (avant : la clé littérale `a.b`
  // et le chemin a → b donnaient tous deux `a.b`).
  const seg = (k) => (/^[^.[\]"\\]+$/.test(k) ? k : JSON.stringify(k));
  const walk = (x, y, p) => {
    // R124-FP18 : prédicat seul ≡ liste d'un prédicat (can_break / can_place_on) ; R124-FP17 : `ench` Bedrock comparé comme un ensemble — mêmes règles que lib/slots.mjs itemDiff
    if (/(^|\.)minecraft:can_(break|place_on)$/.test(p)) { if (Array.isArray(x) && x[0] === 'c') x = ['l', [x]]; if (Array.isArray(y) && y[0] === 'c') y = ['l', [y]]; }
    if (/(^|\.)ench$/.test(p) && Array.isArray(x) && Array.isArray(y) && x[0] === 'l' && y[0] === 'l') { const tri = (l) => ['l', [...l[1]].sort((u, v) => (JSON.stringify(u) < JSON.stringify(v) ? -1 : JSON.stringify(u) > JSON.stringify(v) ? 1 : 0))]; x = tri(x); y = tri(y); }
    // R124-FP18 (rejeu WS J01) : abeilles d'une ruche — seul le temps restant max(0, min_ticks_in_hive − ticks_in_hive) décide de la sortie (BeeData.tick,
    // jar 26.3) ; même règle que lib/slots.mjs itemDiff (R123-FP10), absente de la forme fidèle, que `can_break` masquait
    if (/(^|\.)minecraft:bees$/.test(p) && Array.isArray(x) && Array.isArray(y) && x[0] === 'l' && y[0] === 'l' && x[1].length === y[1].length) {
      const estC = (o) => Array.isArray(o) && o[0] === 'c' && o[1] && typeof o[1] === 'object';
      const reste = (o) => Math.max(0, Number(o[1].min_ticks_in_hive?.[1] ?? 0) - Number(o[1].ticks_in_hive?.[1] ?? 0));
      const sans = (o) => { const { min_ticks_in_hive: _a, ticks_in_hive: _b, ...r } = o[1]; return ['c', r]; };
      x[1].forEach((v, i) => { const w = y[1][i]; if (estC(v) && estC(w) && reste(v) === reste(w)) walk(sans(v), sans(w), `${p}[${i}]`); else walk(v, w, `${p}[${i}]`); });
      return;
    }
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (Array.isArray(x) && Array.isArray(y) && x[0] === 'c' && y[0] === 'c') { for (const k of new Set([...Object.keys(x[1]), ...Object.keys(y[1])])) walk(x[1][k], y[1][k], p ? `${p}.${seg(k)}` : seg(k)); return; }
    if (Array.isArray(x) && Array.isArray(y) && x[0] === 'l' && y[0] === 'l' && x[1].length === y[1].length) { x[1].forEach((v, i) => walk(v, y[1][i], `${p}[${i}]`)); return; }
    out.push(p || '.');
  };
  walk(A, B, ''); return out;
}
/**
 * Mission 13/12 (K01) : composants dont la PRÉSENCE est l'effet (codec Unit du jeu : incassable, planeur, projectile intangible, case
 * créative verrouillée) et liste vide FONCTIONNELLE (`attribute_modifiers: []` retire les modificateurs par défaut). Leur valeur vide n'est
 * jamais effacée de la forme sémantique — avant, une épée incassable devenait ordinaire (aller : 0 détail ; retour : « technique »).
 */
export const VIDES_FONCTIONNELS = new Set(['minecraft:unbreakable', 'minecraft:glider', 'minecraft:intangible_projectile', 'minecraft:creative_slot_lock', 'minecraft:attribute_modifiers']);
function semVal(v, etat = 'non') {
  if (Array.isArray(v)) return v.map((x) => semVal(x, etat));
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    if (etat === 'oui' && keys.length === 1 && keys[0] === 'text' && typeof v.text === 'string') return v.text;
    const o = {};
    for (const k of keys.sort()) {
      const x = semVal(v[k], etatTexte(etat, k));
      if (x && typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length && !VIDES_FONCTIONNELS.has(k)) continue;
      if (Array.isArray(x) && !x.length && !VIDES_FONCTIONNELS.has(k)) continue;
      put(o, k, x);
    }
    return o;
  }
  return v;
}

/**
 * Rule 54 (v1.3 closure; replaces rule 46 and the empty-container part of rule 2 in the
 * round-trip comparisons): a stored value AS THE GAME READS IT, built from the TYPED snbt
 * (not from semantic(), which drops every empty compound / list). DEFAULT-DENY: nothing is
 * equal to its absence unless the field, in its context, is listed in KNOWN_DEFAULTS.
 * Kept from rule 2 (representation, not absence): the width of a numeric SCALAR is ignored
 * for equal values (1b ≡ 1s ≡ 1 ≡ 1L, 1.0f ≡ 1.0d) — but the STRUCTURAL types are kept (a byte,
 * int or long array is never a list); a text component that is only {text:"x"} ≡ "x";
 * compound keys sorted. Item specifics apply only where the extraction path says "item"
 * (ITEM_PATHS below, or the caller's `root`), never because of a compound's shape: an item's
 * `Block.version` (block-state format stamp) is ignored; a Bedrock EMPTY item stack (`Name`
 * "" or `Count` 0 — the reader's own "no item", facts.mjs) in a list of items is one value
 * whatever its other keys. Items at paths not listed (e.g. inside trade offers or inside
 * another item's contents) get no item rule: they are compared as stored (deny). An empty list, an empty compound, 0, "" and false are values: `Tags:[]`, `x:{}`,
 * `Fuse:0s`, `HasLeftHorn:0b` (NBT booleans are bytes) all differ from an absent key.
 * KNOWN_DEFAULTS is the complete list of exceptions applied — NOT a list of every Minecraft
 * default: a field missing from it is compared as stored.
 * Returns the canonical JSON string, or null for an absent value.
 */
// Rule 54 (v1.3 closure, pass 3): WHERE an item is comes from the extraction path, never from
// the shape of a compound alone (a `minecraft:custom_data` or a marker's `data` may hold any
// {Name, Count, tag} or {id, count, components}). ITEM_PATHS: in a compound of context C,
// key K holds an item / a list of items / a compound of items / a list of entities.
const ITEM_PATHS = {
  'java-entity': { equipment: 'item-map', Inventory: 'item-list', Items: 'item-list', Item: 'item', Passengers: 'entity-list' },
  'bedrock-entity': { Armor: 'item-list', Mainhand: 'item-list', Offhand: 'item-list', ChestItems: 'item-list', Inventory: 'item-list', Item: 'item' },
  'java-block-entity': { Items: 'item-list', Book: 'item', RecordItem: 'item', item: 'item' },
  // MCCB 2026-11 : les objets RANGÉS DANS un objet (sac, boîte de Shulker, arbalète chargée).
  'java-item-components': { 'minecraft:bundle_contents': 'item-list', 'minecraft:charged_projectiles': 'item-list', 'minecraft:container': 'entry-list' },
  'java-container-entry': { item: 'item' },
  'bedrock-block-entity': { Items: 'item-list', book: 'item', RecordItem: 'item', item: 'item', Item1: 'item', Item2: 'item', Item3: 'item', Item4: 'item' },
};
const editionOf = (ctx) => (ctx && ctx.startsWith('bedrock') ? 'bedrock' : 'java');
// context of the value stored under `key` in a compound of context `parentCtx`
const BLOCS_BEDROCK_RANGES = new Set(['PlantBlock', 'movingBlock', 'movingBlockExtra', 'FallingBlock', 'carriedBlock']); // (R125-FP23)
function childCtx(parentCtx, key) {
  if (parentCtx === 'bedrock-item' && key === 'tag') return 'bedrock-item-tag';
  if (parentCtx === 'java-item' && key === 'components') return 'java-item-components';
  if (parentCtx === 'java-item-components' && key === 'minecraft:tooltip_display') return 'java-tooltip-display'; // (R116) défaut hide_tooltip
  if (parentCtx === 'java-block-entity' && key === 'sherds') return 'java-pot-sherds';
  const kind = ITEM_PATHS[parentCtx]?.[key];
  if (!kind) return null;
  const ed = editionOf(parentCtx);
  if (kind === 'entry-list') return 'list:java-container-entry';
  if (parentCtx === 'java-container-entry') return 'java-item';
  return kind === 'entity-list' ? `list:${ed}-entity` : kind === 'item-list' ? `list:${ed}-item` : kind === 'item-map' ? `map:${ed}-item` : `${ed}-item`;
}
const R128_17 = 'R128-17 : BDS 1.26.70.3 — clé retirée de la base, réécrite à cette valeur par le jeu (docs/reference/bedrock-blocs-entites-defauts-r128-1.26.70.txt)';
/** Champ de valeur `y` égal à son absence, dans un composé de contexte `ctx` et d'identifiant `id` (`ids` : la mesure ne vaut que pour ces blocs). */
const estDefaut = (ctx, key, y, id) => KNOWN_DEFAULTS.some((d) => d.ctx === ctx && d.key === key && (!d.ids || d.ids.test(id ?? '')) && sameVal(d.value, y));
/** Field-specific defaults: in a compound of context `ctx`, key `key` holding `value` reads like no key. */
export const KNOWN_DEFAULTS = [
  { ctx: 'bedrock-item-tag', key: 'Damage', value: 0, why: 'rule 39: the Bedrock game writes tag.Damage:0 on some stacks and not on others (native stacks)' },
  { ctx: 'bedrock-item-tag', key: 'RepairCost', value: 0, why: 'rule 39: same observation for tag.RepairCost:0' },
  { ctx: 'bedrock-item', key: 'tag', value: {}, why: 'rule 39: a tag left empty once its default values are read is no tag' },
  { ctx: 'java-item-components', key: 'minecraft:damage', value: 0, why: 'rule 48 / rule 24: the 26.3 item codec does not save damage 0 (Mojang code run by the normaliser)' },
  { ctx: 'java-tooltip-display', key: 'hide_tooltip', value: 0, why: 'R116 / table 1.8 : TooltipDisplay, optionalFieldOf("hide_tooltip", false), jar 26.3 — le DataFixer l’écrit en clair en migrant HideFlags ; itemDiff le savait déjà, la lecture fidèle aussi désormais (WorldSwitch J05, vindicateur 000108)' },
  { ctx: 'java-item-components', key: 'minecraft:repair_cost', value: 0, why: 'rule 48 / rule 24: same for repair_cost 0' },
  { ctx: 'java-item', key: 'count', value: 1, why: 'MCCB 2026-11 : le codec d’objet 26.3 a `count` optionnel, défaut 1, non écrit à 1 (objets imbriqués de J01 natifs : absent ; même objet relu après le DataFixer : 1)' },
  { ctx: 'java-item', key: 'components', value: {}, why: 'rule 2 / rule 24: an empty component patch is not saved by the 26.3 item codec' },
  // MCCB 2026-11 (10/11/2026, essai r113 : 719 « tessons ajoutés » R01) : un pot décoré sans tesson sur une face montre une
  // BRIQUE — Bedrock écrit ou non `sherds` (4 × brick) ; Java 26.3 n'écrit que les faces décorées (DecoratedPotPatterns).
  { ctx: 'bedrock-block-entity', key: 'sherds', value: ['l', [['s', 'minecraft:brick'], ['s', 'minecraft:brick'], ['s', 'minecraft:brick'], ['s', 'minecraft:brick']]], why: 'pot décoré : 4 briques = aucun tesson (même rendu)' },
  { ctx: 'java-pot-sherds', key: 'back', value: ['c', { id: ['s', 'minecraft:brick'] }], why: 'face de pot décoré en brique = face non écrite (codec 26.3)' },
  { ctx: 'java-pot-sherds', key: 'left', value: ['c', { id: ['s', 'minecraft:brick'] }], why: 'face de pot décoré en brique = face non écrite (codec 26.3)' },
  { ctx: 'java-pot-sherds', key: 'right', value: ['c', { id: ['s', 'minecraft:brick'] }], why: 'face de pot décoré en brique = face non écrite (codec 26.3)' },
  { ctx: 'java-pot-sherds', key: 'front', value: ['c', { id: ['s', 'minecraft:brick'] }], why: 'face de pot décoré en brique = face non écrite (codec 26.3)' },
  { ctx: 'java-block-entity', key: 'sherds', value: {}, why: 'pot décoré sans aucune face décorée : pas de clé (codec 26.3)' },
  // MCCB 2026-11 (10/11/2026, J05 zombie-villageois « IsBaby perdu » = 0b) : Java lit `IsBaby` par défaut à faux
  // (Zombie, Piglin, Zoglin : getBooleanOr("IsBaby", false)) et l'ignore ailleurs ; 0b ≡ absent.
  { ctx: 'java-entity', key: 'IsBaby', value: 0, why: 'IsBaby:0b = adulte = clé absente (codec 26.3, lecture par défaut à faux)' },
  { ctx: 'bedrock-block-entity', key: 'CustomName', value: ['s', ''], why: 'R123-FP2 : BDS 1.26.70.3 — bloc de commande chargé SANS CustomName, réenregistré avec CustomName "" (docs/reference/bedrock-commandblock-defauts-1.26.70-r123.txt) ; le jeu écrit toujours la clé, vide' },
  // R128-17 (audit indépendant n° 2) — `auto` n'y est PAS : absent, le jeu écrit 1 pour un bloc en chaîne
  ...["powered", "conditionMet", "LPCommandMode", "LPCondionalMode", "LPRedstoneMode", "ExecuteOnFirstTick", "SuccessCount", "TickDelay", "LastExecution", "LastOutputIsRawMessage"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(CommandBlock)$/, key, value: 0, why: R128_17 })),
  ...["TrackOutput"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(CommandBlock)$/, key, value: 1, why: R128_17 })),
  { ctx: 'bedrock-block-entity', ids: /^(CommandBlock)$/, key: 'LastOutput', value: ['s', ''], why: R128_17 },
  { ctx: 'bedrock-block-entity', ids: /^(CommandBlock)$/, key: 'LastOutputParams', value: ['l', []], why: R128_17 },
  ...["Findable"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(Chest|EnderChest|ShulkerBox|Barrel)$/, key, value: 0, why: R128_17 })),
  ...["facing"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(ShulkerBox)$/, key, value: 0, why: R128_17 })),
  ...["ShouldSpawnBees"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(Beehive)$/, key, value: 0, why: R128_17 })),
  ...["BurnDuration", "BurnTime", "CookTime", "StoredXPInt"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(Furnace|BlastFurnace|Smoker)$/, key, value: 0, why: R128_17 })),
  ...["CookTime", "FuelAmount", "FuelTotal"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(BrewingStand)$/, key, value: 0, why: R128_17 })),
  ...["TransferCooldown"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(Hopper)$/, key, value: 0, why: R128_17 })),
  ...["ItemTime1", "ItemTime2", "ItemTime3", "ItemTime4"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(Campfire|SoulCampfire)$/, key, value: 0, why: R128_17 })),
  ...["primary", "secondary"].map((key) => ({ ctx: 'bedrock-block-entity', ids: /^(Beacon)$/, key, value: 0, why: R128_17 })),
  ...Object.entries({ DisplayEntityHeight: 1.7999999523162842, DisplayEntityScale: 1, DisplayEntityWidth: 0.800000011920929, MaxNearbyEntities: 6, MaxSpawnDelay: 800, MinSpawnDelay: 200, RequiredPlayerRange: 16, SpawnCount: 4, SpawnRange: 4 }).map(([key, value]) => ({ ctx: 'bedrock-block-entity', ids: /^MobSpawner$/, key, value, why: R128_17 })),
  ...[0, -1].map((value) => ({ ctx: 'java-block-entity', ids: /^minecraft:hopper$/, key: 'TransferCooldown', value, why: 'R128-17 : HopperBlockEntity 26.3 — lu -1 quand la clé manque, décrémenté puis testé « > 0 » : 0, -1 et absent agissent de même' })),
  { ctx: 'bedrock-block-entity', key: 'BlockEntityVersion', value: 0, why: 'rule 54: optional with default 0 in the best public Bedrock schema; native data hold both forms (B01–B03 write 0 on every block entity, R01 never writes it)' },
];
// Canonical form (v1.3 closure, pass 4): every value is a TAGGED pair — ['c', {k: v}] compound,
// ['l', [...]] list, ['B'|'I'|'L', [...]] byte / int / long array, ['n', exact decimal] number,
// ['s', text] string, plus ['null'], ['empty-stack'] (an empty Bedrock stack in a list of items)
// and ['raw', text] (unparsable). No user value can take another value's form: a compound
// whose key is "B", a string "9007199254740993" or "<empty>" all stay what they are.
// Numbers: the width of a SCALAR is ignored and the comparison is EXACT — integers (and
// integral floats / doubles) are compared by their exact integer value (a long keeps all its
// digits: 2^53 + 1 L is not the double 2^53), other floats / doubles by their exact shortest
// decimal form.
const enc = (x) => (typeof x === 'number' ? ['n', String(x)] : x && typeof x === 'object' && !Array.isArray(x) && !Object.keys(x).length ? ['c', {}] : x);
const sameVal = (a, b) => JSON.stringify(enc(a)) === JSON.stringify(b);
const exactNumber = (text, suffix) => {
  if (/^(NaN|-?Infinity)$/.test(text)) return text;
  if (suffix === 'L' || /^-?\d+$/.test(text)) return BigInt(text).toString();
  const n = Number(text);
  return Number.isInteger(n) ? BigInt(n).toString() : String(n);
};
/** Parse MCCB's canonical typed text (snbt() above) into tagged nodes {k, v}. */
function parseNodes(text) {
  let i = 0;
  const ws = () => { while (/\s/.test(text[i])) i++; };
  const value = () => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; const o = {}; ws();
      if (text[i] === '}') { i++; return { k: 'c', v: o }; }
      for (;;) { ws(); const key = str(); ws(); if (text[i++] !== ':') throw new Error(`snbt: ':' expected at ${i}`); put(o, key, value()); ws(); const d = text[i++]; if (d === '}') return { k: 'c', v: o }; if (d !== ',') throw new Error(`snbt: ',' expected at ${i}`); }
    }
    if (c === '[') {
      i++;
      let kind = 'l';
      if (/[BIL]/.test(text[i]) && text[i + 1] === ';') { kind = text[i]; i += 2; }
      const a = []; ws();
      if (text[i] === ']') { i++; return { k: kind, v: a }; }
      for (;;) { a.push(value()); ws(); const d = text[i++]; if (d === ']') return { k: kind, v: a }; if (d !== ',') throw new Error(`snbt: ',' expected at ${i}`); }
    }
    if (c === '"') return { k: 's', v: str() };
    if (text.startsWith('null', i)) { i += 4; return { k: 'null' }; }
    const m = /^(-?(?:\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|Infinity|NaN))([bslLfd]?)/.exec(text.slice(i, i + 400));
    if (!m) throw new Error(`snbt: value expected at ${i}`);
    i += m[0].length;
    // (R117, K01) type écrit (sans suffixe : int, ou double pour une forme décimale) et zéro négatif, lus seulement dans les données libres
    return { k: 'n', v: exactNumber(m[1], m[2]), t: m[2] ? m[2].toLowerCase() : /[.eE]|Infinity|NaN/.test(m[1]) ? 'd' : 'i', z: /^-0(?:\.0*)?(?:[eE][+-]?\d+)?$/.test(m[1]) };
  };
  const str = () => { const m = /^"(?:[^"\\]|\\.)*"/.exec(text.slice(i)); if (!m) throw new Error(`snbt: string expected at ${i}`); i += m[0].length; return JSON.parse(m[0]); };
  const v = value(); ws();
  if (i !== text.length) throw new Error(`snbt: trailing data at ${i}`);
  return v;
}
/** The numeric value of a stored scalar (NaN when it is not a number). */
export function numberOf(text) {
  try { const n = parseNodes(text); return n.k === 'n' ? Number(n.v) : NaN; } catch { return NaN; }
}
const isEmptyBedrockStack = (n) => n?.k === 'c' && n.v.Name?.k === 's' && n.v.Count?.k === 'n' && (n.v.Name.v === '' || !(Number(n.v.Count.v) > 0));
// R128-71 : couleur d'un cuir teint — le jeu écrase l'opacité (jar 26.3 : DyedItemColor.getOrDefault → ARGB.opaque(rgb)) : seuls les 24 bits de couleur comptent
const couleurLue = (k, y) => (k === 'minecraft:dyed_color' && y[0] === 'n' ? ['n', typeof y[1] === 'number' ? y[1] & 0xffffff : String(Number(y[1]) & 0xffffff)] : y);
// one node read under context `ctx` (null = arbitrary data: no item rule applies)
function readValue(n, ctx, etat = 'non') {
  if (n.k === 'l') {
    const el = ctx && ctx.startsWith('list:') ? ctx.slice(5) : null;
    // an EMPTY Bedrock stack is one value whatever its other keys — only in a list of items
    return ['l', n.v.map((e) => (el === 'bedrock-item' && isEmptyBedrockStack(e) ? ['empty-stack'] : readValue(e, el, etat)))];
  }
  if (n.k === 'B' || n.k === 'I' || n.k === 'L') return [n.k, n.v.map((e) => readValue(e, null))];
  if (n.k === 'c') {
    const keys = Object.keys(n.v);
    if (etat === 'oui' && keys.length === 1 && keys[0] === 'text' && n.v.text.k === 's') return ['s', n.v.text.v]; // rule 2, composant de texte seulement (C21)
    const here = ctx && ctx.startsWith('map:') ? null : ctx;
    const o = {};
    for (const k of keys.sort()) {
      if ((here === 'bedrock-item' || here === 'java-item') && k === 'Block') { const b = readValue(n.v[k], null); if (b[0] === 'c') delete b[1].version; put(o, k, b); continue; }
      // R125-FP23 (réaudit R124) : même estampille de format (`version`) sur tout bloc Bedrock rangé dans une donnée — pot de fleurs `PlantBlock`, bloc qui
      // bouge, bloc qui tombe, bloc de l'enderman : le jeu met à jour à la lecture tout bloc d'une version antérieure (parité avec les objets ci-dessus).
      if (here && here.startsWith('bedrock-') && BLOCS_BEDROCK_RANGES.has(k) && n.v[k]?.k === 'c' && n.v[k].v?.name) { const b = readValue(n.v[k], null); delete b[1].version; put(o, k, b); continue; }
      const y = readValue(n.v[k], ctx && ctx.startsWith('map:') ? ctx.slice(4) : childCtx(here, k), here === 'java-entity' && k === 'data' ? 'libre' : etatTexte(etat, k)); // (R117) `data` d'une entité Java = données libres du marqueur
      if (here === 'bedrock-item-tag' && k === 'ench' && y[0] === 'l') y[1].sort((u, v) => (JSON.stringify(u) < JSON.stringify(v) ? -1 : 1)); // (R128-18) ensemble, comme R124-FP17
      if (here && estDefaut(here, k, y, n.v.id?.v)) continue;
      put(o, k, here === 'java-item-components' ? couleurLue(k, y) : y);
    }
    return ['c', o];
  }
  if (n.k === 'null') return ['null'];
  // R117 (K01/C21) : données LIBRES — la largeur d'un scalaire est une donnée (1b ≠ 1s ≠ 1 ≠ 1L, 1f ≠ 1d), le zéro négatif aussi ; ailleurs, règle 2 inchangée
  if (n.k === 'n' && etat === 'libre') return [`n${n.t}`, n.z ? '-0' : n.v];
  return [n.k, n.v];
}
/**
 * The stored value `s` (snbt) as the game reads it. `root` = the context the CALLER knows the
 * value is in ('java-item', 'bedrock-item', 'bedrock-item-tag'…); null = arbitrary data.
 */
export function gameRead(s, { root = null, cle = null, libre = false } = {}) {
  if (s == null) return null;
  let v;
  try { v = parseNodes(s); } catch { return JSON.stringify(['raw', s]); }
  const out = couleurLue(libre ? null : cle, readValue(v, root, libre ? 'libre' : cle === null ? 'non' : etatTexte('non', cle)));
  // A root that IS a defaultable container (a Bedrock item tag) reads like none when empty.
  if (root === 'bedrock-item-tag' && out[0] === 'c' && !Object.keys(out[1]).length) return null;
  return JSON.stringify(out);
}
/** gameRead over the {key: snbt} map of a block entity / entity whose context `root` is known. */
export function gameReadMap(m, { root = null } = {}) {
  const o = {}; let id; try { id = parseNodes(m.id).v; } catch { /* sans identifiant : aucun défaut propre à un bloc */ }
  for (const [k, v] of Object.entries(m || {})) {
    let y;
    try { y = readValue(parseNodes(v), childCtx(root, k), root === 'java-entity' && k === 'data' ? 'libre' : etatTexte('non', k)); } catch { y = ['raw', v]; }
    if (root && root.startsWith('bedrock-') && BLOCS_BEDROCK_RANGES.has(k) && y[0] === 'c' && y[1]?.name) delete y[1].version; // (R125-FP23) clé de premier niveau
    if (root && estDefaut(root, k, y, id)) continue;
    put(o, k, JSON.stringify(y));
  }
  return o;
}

/** Typed child lookup: get(tag, 'a', 'b', 0, 'c'). */
export function get(tag, ...path) {
  let t = tag;
  for (const p of path) {
    if (t == null) return undefined;
    if (t.type === 'compound') t = t.value[p];
    else if (t.type === 'list') { const v = t.value.value?.[p]; t = v === undefined ? undefined : { type: t.value.type, value: v }; }
    else return undefined;
  }
  return t;
}

/** Remove keys (at the top level of a compound) — returns a shallow copy. */
export function without(tag, keys) {
  if (!tag || tag.type !== 'compound') return tag;
  const value = { ...tag.value };
  for (const k of keys) delete value[k];
  return { type: 'compound', value };
}

/**
 * Plain text of a text component AS THE REFERENCE GAME READS IT: in Java 26.x (all Java
 * data is normalised to 26.3 first) and in Bedrock, a string IS the literal text — it is
 * never parsed as JSON. A 1.20.4-style JSON string that Mojang's upgrader did not
 * convert is therefore shown in game as raw JSON, and is compared as such.
 */
/**
 * R118 (R118-T01) — PROJECTION TEXTUELLE d'une comparaison interédition (fixture-rules : les codes `§x` sont de la mise en forme, pas du texte, dans les deux
 * éditions). Appliquée des DEUX côtés et seulement aux champs de texte affichés (titres, pages de livre écrit, noms d'affichage) ; la valeur brute reste celle des
 * faits. Ni auteurs, ni livres éditables, ni identifiants, ni NBT libre, ni commandes.
 */
export const sansCodes = (s) => String(s ?? '').replace(/§./g, '');
/** Livre écrit projeté : titre et pages sans codes `§x`, auteur tel quel. */
export const livreProjete = (b) => (b && typeof b === 'object' ? { title: sansCodes(b.title), author: b.author, pages: (b.pages || []).map(sansCodes) } : b);
export function textOf(v) {
  return rawText(v).replace(/§./g, ''); // § formatting codes are formatting, not text
}
function rawText(v) {
  if (v == null) return '';
  if (typeof v === 'object' && v.type) return rawText(plain(v));
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(textOf).join('');
  if (typeof v === 'object') {
    let s = '';
    if (typeof v.text === 'string') s += v.text;
    else if (typeof v[''] === 'string') s += v[''];
    // Audit r114 (I29) : les parties DYNAMIQUES font partie du texte comparé. Avant : arguments d'une traduction, score,
    // sélecteur, touche et donnée NBT étaient ignorés — « %s a gagné » avec Alice ou avec Bob, ou un score face à un texte
    // vide, donnaient le même texte. Elles sont rendues en signature stable (jamais un texte affichable par hasard).
    if (typeof v.translate === 'string' && !v.text) s += v.translate + (Array.isArray(v.with) && v.with.length ? `\u27e8${v.with.map(textOf).join('\u27e9\u27e8')}\u27e9` : '');
    if (v.score && typeof v.score === 'object') s += `\u27e6score:${v.score.name ?? ''}:${v.score.objective ?? ''}\u27e7`;
    if (typeof v.selector === 'string') s += `\u27e6selector:${v.selector}\u27e7`;
    if (typeof v.keybind === 'string') s += `\u27e6keybind:${v.keybind}\u27e7`;
    if (typeof v.nbt === 'string') s += `\u27e6nbt:${v.nbt}:${v.block ?? v.entity ?? v.storage ?? ''}\u27e7`;
    if (Array.isArray(v.extra)) s += v.extra.map(textOf).join('');
    return s;
  }
  return String(v);
}

/**
 * Audit r114 (I29) : le composant porte-t-il une partie que seul le jeu Java résout (score, sélecteur, touche, donnée NBT,
 * traduction avec arguments) ? Bedrock range noms, panneaux et livres en texte simple : ces parties n'y ont pas de porteur —
 * la comparaison de texte à l'aller est alors NON APPLICABLE (jamais un PASS sur un texte vide).
 */
export function texteDynamique(v) {
  if (v == null) return false;
  if (typeof v === 'object' && v.type) return texteDynamique(plain(v));
  if (Array.isArray(v)) return v.some(texteDynamique);
  if (typeof v !== 'object') return false;
  if ((v.score && typeof v.score === 'object') || typeof v.selector === 'string' || typeof v.keybind === 'string' || typeof v.nbt === 'string') return true;
  if (typeof v.translate === 'string' && Array.isArray(v.with) && v.with.length) return true;
  return ['extra', 'with', 'raw', 'filtered'].some((k) => texteDynamique(v[k]));
}

export { nbt as prismarine };

// MCCB 2026-11 (B01/B02, vérifié en jeu par l'utilisateur : la pile s'empile toujours) — l'état
// de bloc `Block{name,states,version}` d'un OBJET-BLOC Bedrock se déduit de son nom ; le jeu le
// recalcule. Il est retiré avant de comparer deux piles, seulement quand il désigne le bloc du
// même nom que l'objet (états compris : c'est l'état d'objet du jeu, pas une donnée du joueur).
export function withoutDerivedItemBlock(s) {
  if (typeof s !== 'string') return s;
  // Every nested stack too (contents of a Shulker box held by the player): Bedrock derives each
  // `Block` from that stack's own `Name`.
  try {
    // Plain (`{"Name":"…"}`) or typed SNBT-JSON (`["c",{"Name":["s","…"]}]`, player stacks).
    const str = (x) => (Array.isArray(x) && x[0] === 's' ? x[1] : x);
    const comp = (x) => (Array.isArray(x) && x[0] === 'c' ? x[1] : x);
    const strip = (v) => {
      if (Array.isArray(v)) return v.map(strip);
      if (!v || typeof v !== 'object') return v;
      const o = {};
      const name = str(v.Name);
      for (const [k, x] of Object.entries(v)) {
        if (k === 'Block' && typeof name === 'string' && str(comp(x)?.name) === name) continue;
        o[k] = strip(x);
      }
      return o;
    };
    return JSON.stringify(strip(JSON.parse(s)));
  } catch { /* not JSON: first Block only, below */ }
  const i = s.indexOf('"Block":{');
  if (i < 0) return s;
  let d = 0, j = i + 8;
  for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; }
  const block = s.slice(i, j + 1);
  const bn = /"name":"([^"]+)"/.exec(block)?.[1], n = /"Name":"([^"]+)"/.exec(s.slice(0, i) + s.slice(j + 1))?.[1];
  if (!bn || bn !== n) return s;
  return (s.slice(0, i) + s.slice(j + 1)).replace(/\{,/, '{').replace(/,,/, ',').replace(/,\}/, '}');
}
