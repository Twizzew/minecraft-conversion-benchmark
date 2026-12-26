// R115-14 — VALIDITÉ d'un argument de commande, bornée aux types dont la grammaire est fermée et connue. Trois réponses, jamais confondues :
//   true  : conforme au type ; false : contraire au type (la commande source ne s'exécute pas) ; null : non vérifié (aucune conclusion).
// Ce n'est pas un parseur complet : un type absent d'ici reste « non vérifié », donc jamais « transposable ».
// Avant : `scoreboard players set @a o banana`, `weather clear banana` et un entier hors de 32 bits passaient pour des commandes valides.
const INT_MIN = -2147483648n, INT_MAX = 2147483647n;
/** Entier 32 bits signé, dans les bornes [min, max] du type. */
export function entier(t, { min, max } = {}) {
  if (!/^-?\d+$/.test(t)) return false; const v = BigInt(t);
  return v >= INT_MIN && v <= INT_MAX && (min === undefined || v >= BigInt(min)) && (max === undefined || v <= BigInt(max));
}
export function reel(t, { min, max } = {}, limite = Number.MAX_VALUE) { if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return false; const v = Number(t); return Math.abs(v) <= limite && (min === undefined || v >= min) && (max === undefined || v <= max); }
const FLOTTANT = 3.4028234663852886e38;
/** Plage `n`, `n..`, `..n`, `n..m` (bornes 32 bits, n ≤ m). */
export function plage(t) {
  const m = /^(-?\d+)?(\.\.)?(-?\d+)?$/.exec(t); if (!m || (!m[1] && !m[3])) return false;
  if (!m[2]) return !m[3] && entier(m[1]);
  return (!m[1] || entier(m[1])) && (!m[3] || entier(m[3])) && (!m[1] || !m[3] || BigInt(m[1]) <= BigInt(m[3]));
}
/** Coordonnées : absolues ou relatives (`~`), ou toutes locales (`^`) — jamais les deux familles mêlées ; position de BLOC Java : absolues entières. */
export function coordonnees(l, { entieres = false, locales = true } = {}) {
  const ok = (m) => (/^[~^]/.test(m) ? m.length === 1 || reel(m.slice(1)) : entieres ? entier(m) : reel(m));
  if (!l.length || !l.every((m) => m !== '' && ok(m))) return false; const loc = l.filter((m) => m[0] === '^').length;
  return loc ? locales && loc === l.length : true;
}
const OPERATIONS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '<', '>', '><']), IDENTIFIANT = /^([a-z0-9_.-]+:)?[a-z0-9_./-]+$/;
const OPTIONS_JAVA = new Set(['x', 'y', 'z', 'dx', 'dy', 'dz', 'distance', 'type', 'name', 'tag', 'scores', 'limit', 'level', 'gamemode', 'x_rotation', 'y_rotation', 'sort', 'team', 'nbt', 'advancements', 'predicate']);
const OPTIONS_BEDROCK = new Set(['x', 'y', 'z', 'dx', 'dy', 'dz', 'r', 'rm', 'type', 'name', 'tag', 'family', 'scores', 'c', 'l', 'lm', 'm', 'rx', 'rxm', 'ry', 'rym', 'hasitem', 'haspermission', 'has_property']);
/**
 * R116 (lot D, R115-14, T13) — VALEURS des options de sélecteur, selon leur type. Java : EntitySelectorOptions 26.3 (bornes de MinMaxBounds, `limit` ≥ 1,
 * `distance` et `level` positifs, tris et modes de jeu fermés) ; Bedrock : types numériques des options (forme), sans borne non attestée. Une option
 * complexe sans grammaire prise en charge (`nbt`, `advancements`, `predicate`, `hasitem`, `haspermission`, `has_property`) = non vérifiée (null).
 * Avant : seule la forme et le NOM de l'option étaient vérifiés — `limit=banana`, `distance=banana`, `c=banana`, `r=banana` passaient pour valides.
 */
const NOMBRE = /^-?(\d+\.?\d*|\.\d+)$/;
const plageReelle = (t, positif = false) => { const m = /^([^.]*(?:\.\d+)?)?(\.\.)?(.*)?$/.exec(t); if (!t || t === '..') return false; const p = t.split('..'); if (p.length > 2) return false; const [a, b] = p.length === 2 ? p : [p[0], p[0]]; if ((a && !NOMBRE.test(a)) || (b && !NOMBRE.test(b)) || (!a && !b)) return false; void m; return (!a || !b || Number(a) <= Number(b)) && (!positif || ((!a || Number(a) >= 0) && (!b || Number(b) >= 0))); };
const sauf = (v) => v.replace(/^!/, '');
const SCORES = (v) => { const m = /^\{(.*)\}$/s.exec(v); if (!m) return false; if (!m[1].trim()) return true; return m[1].split(',').every((x) => { const j = x.indexOf('='); return j > 0 && /^[A-Za-z0-9_.+\-]+$/.test(x.slice(0, j).trim()) && plage(sauf(x.slice(j + 1).trim())); }); };
const VALEURS_JAVA = {
  x: (v) => NOMBRE.test(v), y: (v) => NOMBRE.test(v), z: (v) => NOMBRE.test(v), dx: (v) => NOMBRE.test(v), dy: (v) => NOMBRE.test(v), dz: (v) => NOMBRE.test(v),
  distance: (v) => plageReelle(v, true), x_rotation: (v) => plageReelle(v), y_rotation: (v) => plageReelle(v),
  limit: (v) => entier(v, { min: 1 }), level: (v) => plage(v) && !/(^|\.\.)-/.test(v),
  sort: (v) => ['nearest', 'furthest', 'random', 'arbitrary'].includes(v), gamemode: (v) => ['survival', 'creative', 'adventure', 'spectator'].includes(sauf(v)),
  type: (v) => /^!?#?([a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(v), name: (v) => /^!?("([^"\\]|\\.)*"|'([^'\\]|\\.)*'|[^\s,\]"']*)$/.test(v),
  tag: (v) => /^!?[A-Za-z0-9_.+\-]*$/.test(v), team: (v) => /^!?[A-Za-z0-9_.+\-]*$/.test(v), scores: SCORES,
  nbt: () => null, advancements: () => null, predicate: () => null,
};
const VALEURS_BEDROCK = {
  x: (v) => /^~?$/.test(v) || NOMBRE.test(v.replace(/^~/, '')), y: (v) => /^~?$/.test(v) || NOMBRE.test(v.replace(/^~/, '')), z: (v) => /^~?$/.test(v) || NOMBRE.test(v.replace(/^~/, '')),
  dx: (v) => NOMBRE.test(v), dy: (v) => NOMBRE.test(v), dz: (v) => NOMBRE.test(v), r: (v) => NOMBRE.test(v), rm: (v) => NOMBRE.test(v),
  rx: (v) => NOMBRE.test(v), rxm: (v) => NOMBRE.test(v), ry: (v) => NOMBRE.test(v), rym: (v) => NOMBRE.test(v), c: (v) => entier(v), l: (v) => entier(v), lm: (v) => entier(v),
  m: (v) => (['survival', 'creative', 'adventure', 'spectator', 'default', 's', 'c', 'a', 'd', '0', '1', '2', '5'].includes(sauf(v).toLowerCase()) ? true : null),
  type: (v) => /^!?([a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(v), name: (v) => /^!?("[^"]*"|[^\s,\]"]*)$/.test(v), tag: (v) => /^!?[^\s,\]]*$/.test(v), family: (v) => /^!?[a-z0-9_]+$/.test(v), scores: SCORES,
  hasitem: () => null, haspermission: () => null, has_property: () => null,
};
/**
 * R117 (R115-14) — APPLICABILITÉ des options Java (EntitySelectorOptions 26.3 : chaque option a une condition d'emploi, vérifiée AVANT sa valeur ; « option
 * inapplicable » = commande refusée). Avant : seules la forme et la valeur étaient vues — `@s[limit=1]`, `@a[type=cow]`, `@e[limit=1,limit=2]`,
 * `@e[name=a,name=b]` passaient pour valides et transposables. Règles prises en charge (grammaire fermée, sans parseur universel) :
 *   • une seule fois : x, y, z, dx, dy, dz, distance, limit, sort, level, x_rotation, y_rotation, scores, advancements ;
 *   • `limit` et `sort` : jamais avec @s (entité courante) ;
 *   • `type` : jamais avec @a, @p, @r (déjà limités aux joueurs), ni après un `type` positif ;
 *   • `name`, `gamemode`, `team` : plus aucune occurrence après une occurrence positive (les négations se cumulent).
 * Bedrock : aucune règle d'applicabilité ajoutée (non attestée par une source officielle ici) — limite écrite (KNOWN_LIMITATIONS §1.7).
 */
const UNE_FOIS_JAVA = new Set(['x', 'y', 'z', 'dx', 'dy', 'dz', 'distance', 'limit', 'sort', 'level', 'x_rotation', 'y_rotation', 'scores', 'advancements']);
function applicablesJava(sel, options) {
  const vus = new Set(), positifs = new Set();
  for (const [k, v0] of options) {
    const v = String(v0), negatif = v.startsWith('!');
    if (UNE_FOIS_JAVA.has(k) && vus.has(k)) return false;
    if ((k === 'limit' || k === 'sort') && sel === 's') return false;
    if (k === 'type' && (['a', 'p', 'r'].includes(sel) || positifs.has('type'))) return false;
    if (['name', 'gamemode', 'team'].includes(k) && positifs.has(k)) return false;
    vus.add(k); if (!negatif && ['type', 'name', 'gamemode', 'team'].includes(k)) positifs.add(k);
  }
  return true;
}
/** Sélecteur ou nom : forme, nom ET valeur de chaque option. true : conforme ; false : contraire au type ; null : une option non vérifiée. */
export function cible(ed, t, options = null) {
  if (t === '*') return true;
  if (!t.startsWith('@')) return /^"[^"]*"$|^[^\s@]+$/.test(t);
  if (!(ed === 'java' ? /^@[aeprsn](\[.*\])?$/s : /^@(a|e|p|r|s|n|initiator|c|v)(\[.*\])?$/s).test(t)) return false;
  if (!options) return true;
  const noms = ed === 'java' ? OPTIONS_JAVA : OPTIONS_BEDROCK, valeurs = ed === 'java' ? VALEURS_JAVA : VALEURS_BEDROCK; let doute = false;
  for (const [k, v] of options) { if (v === null) { if (ed === 'java') return false; doute = true; continue; } /* R117b (R115-14, V07 rejoué) : option sans « = » — invalide en Java (EntitySelectorParser exige « = »), non vérifiée en Bedrock */ if (!noms.has(k)) return false; const r = valeurs[k] ? valeurs[k](String(v)) : null; if (r === false) return false; if (r === null) doute = true; }
  if (ed === 'java' && !applicablesJava(t[1], options)) return false; // (R117)
  return doute ? null : true;
}
/** Argument Java selon son type officiel (`commands.json` 26.3 : parser, properties) ; `l` = mots de l'argument. */
export function validerJava(parser, props = {}, l, options = null) {
  const t = l[0];
  switch (parser) {
    case 'brigadier:integer': return entier(t, props);
    case 'brigadier:float': return reel(t, props, FLOTTANT);
    case 'brigadier:double': return reel(t, props);
    case 'brigadier:bool': return t === 'true' || t === 'false';
    case 'brigadier:string': return props.type === 'greedy' ? true : props.type === 'word' ? /^[0-9A-Za-z_\-.+]+$/.test(t) : /^"(?:[^"\\]|\\.)*"$|^'(?:[^'\\]|\\.)*'$|^[0-9A-Za-z_\-.+]+$/.test(t);
    case 'minecraft:message': return true;
    case 'minecraft:block_pos': case 'minecraft:column_pos': return coordonnees(l, { entieres: true, locales: parser !== 'minecraft:column_pos' });
    case 'minecraft:vec3': return coordonnees(l);
    case 'minecraft:vec2': return coordonnees(l, { locales: false });
    case 'minecraft:rotation': return coordonnees(l, { locales: false });
    case 'minecraft:time': { const m = /^(\d+\.?\d*|\.\d+)([dst]?)$/.exec(t); return !!m && Number(m[1]) * { d: 24000, s: 20, t: 1, '': 1 }[m[2]] >= Math.max(0, props.min ?? 0); }
    case 'minecraft:gamemode': return ['survival', 'creative', 'adventure', 'spectator'].includes(t);
    case 'minecraft:entity_anchor': return t === 'eyes' || t === 'feet';
    case 'minecraft:swizzle': return /^[xyz]{1,3}$/.test(t) && new Set(t).size === t.length;
    case 'minecraft:int_range': return plage(t);
    case 'minecraft:operation': return OPERATIONS.has(t);
    case 'minecraft:objective': return /^\S+$/.test(t);
    case 'minecraft:scoreboard_slot': return /^(list|sidebar|below_name|sidebar\.team\.[a-z_]+)$/.test(t);
    case 'minecraft:entity': case 'minecraft:game_profile': case 'minecraft:score_holder': return cible('java', t, options);
    case 'minecraft:resource': case 'minecraft:resource_key': case 'minecraft:resource_location': case 'minecraft:dimension': return IDENTIFIANT.test(t);
    case 'minecraft:resource_or_tag': case 'minecraft:resource_or_tag_key': return IDENTIFIANT.test(t.replace(/^#/, ''));
    case 'minecraft:loot_table': return IDENTIFIANT.test(t) ? true : null; // (une table écrite sur place est permise : non lue ici)
    case 'minecraft:uuid': return /^[0-9a-f]{1,8}(-[0-9a-f]{1,4}){3}-[0-9a-f]{1,12}$/i.test(t);
    default: return null;
  }
}
// Valeurs des énumérations Bedrock FERMÉES que les formes de `/help` ne détaillent pas ; toute autre énumération : non vérifiée.
const ENUMS_BEDROCK = {
  GameMode: ['survival', 'creative', 'adventure', 'default', 'spectator', 's', 'c', 'a', 'd'], Difficulty: ['peaceful', 'easy', 'normal', 'hard', 'p', 'e', 'n', 'h'],
  TimeSpec: ['day', 'noon', 'night', 'midnight', 'sunrise', 'sunset'], FillMode: ['destroy', 'hollow', 'keep', 'outline', 'replace'], MaskMode: ['replace', 'masked'], CloneMode: ['normal', 'force', 'move'],
  ReplaceMode: ['destroy', 'keep'], TitleRawSet: ['title', 'subtitle', 'actionbar'], BlocksScanMode: ['all', 'masked'], TimeQuery: ['daytime', 'gametime', 'day'], Dimension: ['overworld', 'nether', 'the_end'],
};
/**
 * Argument Bedrock selon le type écrit dans l'aide officielle du serveur (`<nom: type>`). `connus` : valeurs établies par d'autres tables
 * ({ Effect: Set, Enchant: Set, Item: Set, Block: Set, EntityType: Set, BoolGameRule: Set, IntGameRule: Set }) — identifiants, sans préfixe.
 */
export function validerBedrock(type, l, options = null, connus = {}) {
  const t = l[0];
  switch (type) {
    case 'int': return entier(t);
    case 'wildcard int': return t === '*' || entier(t);
    case 'value': case 'float': return /^~/.test(t) ? t === '~' || reel(t.slice(1)) : reel(t, {}, FLOTTANT);
    case 'Boolean': return t === 'true' || t === 'false';
    case 'x y z': case 'x z': return coordonnees(l);
    case 'target': return cible('bedrock', t, options);
    case 'string': return /^"[^"]*"$|^[^\s"]+$/.test(t);
    case 'message': case 'text': case 'command': return true;
    case 'json': try { JSON.parse(l.join(' ')); return true; } catch { return false; }
    case 'integer range': return plage(t.replace(/^!/, ''));
    case 'compare operator': return ['<', '<=', '=', '>=', '>'].includes(t);
    case 'operator': return OPERATIONS.has(t);
    case 'block states': return /^\[.*\]$/s.test(t);
    default: break;
  }
  if (ENUMS_BEDROCK[type]) return ENUMS_BEDROCK[type].includes(t.toLowerCase());
  if (connus[type]) return connus[type].has(t.toLowerCase().replace(/^minecraft:/, '')) ? true : null; // (nom inconnu de la table : peut-être un nom ancien)
  return null;
}
