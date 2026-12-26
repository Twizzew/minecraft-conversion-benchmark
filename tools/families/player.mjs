// Family "player": the host player's stored state (plus other stored players, round trip
// only). docs/fixture-rules.md §3.8
import { cap, valeursDe } from '../lib/preuve.mjs';
import { enregistrementUnique, etatInconnu } from '../lib/bedrock/world.mjs';
import { aDetailJugeable, verdictDetailsTenus, verdictDetails } from '../lib/details-objet.mjs';
import { tablesCartes } from '../lib/cartes.mjs';
import { comparerEffets } from '../lib/cross-data.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { plain, snbt, get, parseNbt, withoutDerivedItemBlock } from '../lib/nbt.mjs';
import { javaItem, bedrockItem } from '../lib/facts.mjs';
import { equivalents } from '../lib/identity.mjs';
import { openSource } from '../lib/open.mjs';
import { r, notEvaluated, PASS, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { gameRead, semantic } from '../lib/nbt.mjs';
import { affectation } from '../lib/appariement.mjs';
import { unites } from '../lib/unites.mjs';
import { compareByPosition, expectedSlot, itemDiff } from '../lib/slots.mjs';

const BEDROCK_EYE = 1.62; // Bedrock stores the player's eye position, Java the feet
const JAVA_GM = { 0: 0, 1: 1, 2: 2, 3: 6 };
const BEDROCK_DIM = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };

const UNSET = -2147483648; // Bedrock's "no spawn point" sentinel

// Rule 53: each stack keeps its stored position (`Slot`).
const items = (tag, key, reader) => { const l = get(tag, key); return l && l.type === 'list' ? (l.value.value || []).map((v) => { const it = reader({ type: 'compound', value: v }); return it && { ...it, slot: v.Slot?.value ?? null }; }).filter(Boolean) : []; };

// Audit 09/11/2026 (N1) : champ absent = valeur que le jeu lit à sa place (jar 26.3, désassemblé) —
// LivingEntity.readAdditionalSaveData `getFloatOr("Health", getMaxHealth())`, FoodData `getIntOr("foodLevel", 20)`,
// Player `getIntOr("XpLevel", 0)`. Vie maximale : base de `minecraft:max_health` s'il n'a aucun modificateur,
// 20 (attribut par défaut du joueur) s'il est absent ; avec modificateurs, inconnue (non jugée).
function vieMaxJava(p) {
  const a = (Array.isArray(p.attributes) ? p.attributes : []).find((x) => String(x?.id ?? '').replace(/^minecraft:/, '') === 'max_health');
  if (!a) return 20;
  return Array.isArray(a.modifiers) && a.modifiers.length ? undefined : Number(a.base ?? 20);
}
// Contre-audit r114 (A19) : propriétés PERSISTANTES du joueur que les autres aspects ne jugent pas (effets actifs, capacités,
// saturation et fatigue, emplacement choisi, score, graines, livre de recettes, lieu de la dernière mort, perles, épaules…).
// Jugées au retour (même édition : restitution exacte, forme lue par le jeu) ; à l'aller, aucune règle inter-éditions : non jugées.
export const PERSISTANTS = {
  java: ['active_effects', 'abilities', 'foodSaturationLevel', 'foodExhaustionLevel', 'foodTickTimer', 'SelectedItemSlot', 'Score', 'XpSeed', 'XpTotal', 'seenCredits', 'recipeBook', 'LastDeathLocation', 'warden_spawn_tracker', 'attributes', 'ender_pearls', 'raid_omen_position', 'entered_nether_pos', 'ShoulderEntityLeft', 'ShoulderEntityRight', 'RootVehicle', 'Fire', 'Air', 'AbsorptionAmount', 'Invulnerable'],
  bedrock: ['DeathDimension', 'DeathPositionX', 'DeathPositionY', 'DeathPositionZ', 'ActiveEffects', 'abilities', 'SelectedInventorySlot', 'SelectedContainerId', 'EnchantmentSeed', 'Attributes', 'PlayerUIItems', 'recipe_unlocking', 'EnteredNetherPosition', 'HasSeenCredits', 'fogCommandStack', 'Fire', 'Air', 'Invulnerable'],
};
// R126 (audit R125c, M-1, M-7, T-6) : état du joueur que rien ne lisait. Étiquettes et regard ont le même sens dans les deux éditions (jugés aussi à
// l'aller) ; le reste, au retour. `PortalCooldown` : compte à rebours qui se termine de lui-même, non jugé.
export const SECONDAIRES = { java: ['previousPlayerGameType'], bedrock: ['TimeSinceRest', 'playerPermissionsLevel', 'LeftShoulderRiderID', 'RightShoulderRiderID'] };
const EPAULE = /^(Left|Right)ShoulderRiderID$/; // (R128) perroquet sur l'épaule : le lien existe ou non — son numéro d'acteur change légitimement
const NULS = new Set(['AbsorptionAmount', 'Invulnerable', 'TimeSinceRest']); // valeur nulle ≡ clé absente
const etatJoueur = (ed, p, tag) => ({ tags: [...new Set((Array.isArray(p.Tags) ? p.Tags : []).map(String))].sort(), ...(Array.isArray(p.Rotation) && p.Rotation.length === 2 ? { rotation: p.Rotation.map(Number) } : {}),
  secondaire: Object.fromEntries(SECONDAIRES[ed].filter((k) => p[k] !== undefined && !(NULS.has(k) && !Number(p[k])) && !(EPAULE.test(k) && Number(p[k]) === -1)).map((k) => [k, EPAULE.test(k) ? 'occupée' : semantic(tag.value[k], k)])) });
/** Joueur local que le jeu Java 26.3 ouvrira (PlayerList.loadPlayerData) : le fichier nommé par `singleplayer_uuid` ; sans cette clé, celui du compte. */
const lienHote = (L, uuid, fichiers) => (uuid ? (fichiers.includes(uuid) ? { etat: 'lie', uuid } : { etat: 'fichier-absent', uuid }) : { etat: 'sans-identifiant' });
// R123-FP3 / FP11 — défauts lus par le jeu quand une propriété persistante MANQUE, appliqués aux DEUX côtés avant la comparaison (avant : comparaison
// brute — clés absentes à leur défaut = perte MAJEURE). Java 26.3 : Abilities (mayBuild vrai, flySpeed 0,05, walkSpeed 0,1, le reste faux),
// FoodData.foodTickTimer 0, WardenSpawnTracker (niveau 0 et délai 0 : le compteur ne fait que retirer un niveau déjà nul), attributs du joueur à la
// base par défaut sans modificateur (docs/reference/java-attributs-defaut-26.3.v1.json), Fire ≤ 0 = non enflammé. Bedrock : PlayerUIItems vide,
// SelectedContainerId 0 (lecture entière par défaut 0 ; non mesuré au BDS : un joueur hors ligne n'est jamais réenregistré).
const ATTR_JOUEUR = (() => { try { return JSON.parse(fs.readFileSync(new URL('../../docs/reference/java-attributs-defaut-26.3.v1.json', import.meta.url), 'utf8')).especes['minecraft:player'] || {}; } catch { return {}; } })();
const CAPACITES_JAVA = { flying: 0, mayfly: 0, instabuild: 0, invulnerable: 0, mayBuild: 1, flySpeed: 0.05, walkSpeed: 0.1 };
const vautDefaut = (x, y) => Number.isFinite(Number(x)) && Math.abs(Number(x) - Number(y)) <= 1e-6 * Math.max(1, Math.abs(Number(y)));
export function persistantsLus(ed, o) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) {
    let x; try { x = JSON.parse(v); } catch { out[k] = v; continue; }
    if (ed === 'java') {
      if (k === 'foodTickTimer' && Number(x) === 0) continue;
      if (NULS.has(k) && !Number(x)) continue; // R126
      if (k === 'Fire' && Number(x) <= 0) { out[k] = 'non-enflamme'; continue; }
      if (k === 'abilities' && x && typeof x === 'object' && !Array.isArray(x)) { const r = Object.fromEntries(Object.entries(x).filter(([c, w]) => !(c in CAPACITES_JAVA && vautDefaut(w, CAPACITES_JAVA[c]))).sort(([c], [d]) => (c < d ? -1 : c > d ? 1 : 0))); if (Object.keys(r).length) out[k] = JSON.stringify(r); continue; }
      if (k === 'warden_spawn_tracker' && x && typeof x === 'object' && !Number(x.warning_level ?? 0) && !Number(x.cooldown_ticks ?? 0)) continue;
      // R124-FP19 (réaudit R123) : effet actif — amplifier 0, ambient faux, show_particles vrai = valeurs par défaut du codec (MobEffectInstance$Details :
      // optionalFieldOf, jar 26.3 ; docs/reference/java-preuves-r124-26.3.txt). show_icon (défaut = show_particles) et duration restent comparés tels quels.
      if (k === 'active_effects' && Array.isArray(x)) { out[k] = JSON.stringify(x.map((f) => (f && typeof f === 'object' && !Array.isArray(f) ? Object.fromEntries(Object.entries(f).filter(([c, w]) => !((c === 'amplifier' && Number(w) === 0) || (c === 'ambient' && Number(w) === 0) || (c === 'show_particles' && Number(w) === 1))).sort(([c], [d]) => (c < d ? -1 : c > d ? 1 : 0))) : f))); continue; }
      if (k === 'attributes' && Array.isArray(x)) {
        const r = x.filter((a) => { const id = `minecraft:${String(a?.id ?? '').replace(/^minecraft:/, '')}`; return !((!Array.isArray(a?.modifiers) || !a.modifiers.length) && id in ATTR_JOUEUR && vautDefaut(a?.base, ATTR_JOUEUR[id])); });
        if (r.length) out[k] = JSON.stringify(r); continue;
      }
    } else {
      if (k === 'PlayerUIItems' && Array.isArray(x) && !x.length) continue;
      if (k === 'SelectedContainerId' && Number(x) === 0) continue;
      if (NULS.has(k) && !Number(x)) continue; // R126
    }
    out[k] = v;
  }
  return out;
}
const persistants = (ed, tag) => { const o = {}; for (const k of PERSISTANTS[ed]) { const v = tag?.value?.[k]; if (v !== undefined) o[k] = semantic(v, k); } return o; };
export function javaPlayerFacts(tag, key) {
  const p = plain(tag);
  if (p.Health === undefined) p.Health = vieMaxJava(p);
  if (p.foodLevel === undefined) p.foodLevel = 20;
  if (p.XpLevel === undefined) p.XpLevel = 0;
  const eq = get(tag, 'equipment');
  const armor = eq && eq.type === 'compound' ? Object.entries(eq.value).map(([slot, v]) => ({ slot, item: javaItem(v) })).filter((x) => x.item) : [];
  return {
    key, pos: (p.Pos || []).map(Number), dim: p.Dimension, game_mode: p.playerGameType, health: p.Health !== undefined ? Number(p.Health) : undefined,
    food: p.foodLevel, xp_level: p.XpLevel, inventory: items(tag, 'Inventory', javaItem), ender: items(tag, 'EnderItems', javaItem), armor,
    // R115-12 : Java garde UNE position, dont le SENS dépend de `forced` (jar 26.3, ServerPlayer.findRespawnAndUseSpawnBlock) — faux : le BLOC
    // d'ancrage (lit, ancre), le jeu cherche une case libre autour ; vrai (/spawnpoint) : la case de réapparition elle-même, sans ancrage.
    spawn: p.respawn?.pos && Number(p.respawn.forced ?? 0) ? p.respawn.pos.map(Number) : undefined, spawn_block: p.respawn?.pos && !Number(p.respawn.forced ?? 0) ? p.respawn.pos.map(Number) : undefined, snbt: snbt(tag),
    // Audit r114 (I15, I16) : dimension de la réapparition (défaut du jeu : Overworld) ; progression vers le niveau suivant
    // (`XpP`, lu 0 quand il manque : Player.readAdditionalSaveData).
    spawn_dim: p.respawn?.pos ? String(p.respawn.dimension ?? 'minecraft:overworld') : undefined, xp_progress: p.XpP !== undefined ? Number(p.XpP) : 0,
    persistant: persistants('java', tag), ...etatJoueur('java', p, tag),
  };
}
function bedrockPlayerFacts(tag, key) {
  const p = plain(tag);
  const attr = (n) => (p.Attributes || []).find((a) => a.Name === n);
  const armor = [];
  const names = ['head', 'chest', 'legs', 'feet', 'body'];
  (get(tag, 'Armor')?.value?.value || []).forEach((v, i) => { const it = bedrockItem({ type: 'compound', value: v }); if (it) armor.push({ slot: names[i], item: it }); });
  (get(tag, 'Offhand')?.value?.value || []).forEach((v) => { const it = bedrockItem({ type: 'compound', value: v }); if (it) armor.push({ slot: 'offhand', item: it }); });
  const pos = (p.Pos || []).map(Number);
  return {
    key, pos: pos.length ? [pos[0], pos[1] - BEDROCK_EYE, pos[2]] : [], dim: BEDROCK_DIM[p.DimensionId] ?? `dim${p.DimensionId}`, game_mode: p.PlayerGameMode,
    health: attr('minecraft:health') ? Number(attr('minecraft:health').Current) : undefined, food: attr('minecraft:player.hunger') ? Number(attr('minecraft:player.hunger').Current) : undefined,
    xp_level: p.PlayerLevel, inventory: items(tag, 'Inventory', bedrockItem), ender: items(tag, 'EnderChestInventory', bedrockItem), armor,
    // Bedrock stores TWO: where the player reappears (SpawnX/Y/Z) and the respawn BLOCK
    // (SpawnBlockPosition*), the one that corresponds to Java's respawn.pos.
    spawn: p.SpawnX !== undefined && p.SpawnX !== UNSET ? [p.SpawnX, p.SpawnY, p.SpawnZ].map(Number) : undefined,
    spawn_block: p.SpawnBlockPositionX !== undefined && p.SpawnBlockPositionX !== UNSET ? [p.SpawnBlockPositionX, p.SpawnBlockPositionY, p.SpawnBlockPositionZ].map(Number) : undefined, snbt: snbt(tag),
    spawn_dim: p.SpawnX !== undefined && p.SpawnX !== UNSET && p.SpawnDimension !== undefined ? (BEDROCK_DIM[p.SpawnDimension] ?? `dim${p.SpawnDimension}`) : undefined,
    xp_progress: p.PlayerLevelProgress !== undefined ? Number(p.PlayerLevelProgress) : undefined,
    // (A19) dimension de réapparition : absente alors qu'une position est écrite = 0 (Overworld), lecture d'un entier absent par
    // le jeu Bedrock (mesuré pour 76 clés sur 77 : docs/reference/bedrock-cles-absentes-bds.txt) — implicite, dit comme tel.
    ...(p.SpawnX !== undefined && p.SpawnX !== UNSET && p.SpawnDimension === undefined ? { spawn_dim_implicite: true } : {}),
    persistant: persistants('bedrock', tag), ...etatJoueur('bedrock', p, tag),
  };
}

// Audit r114 (I16) : statistiques et progrès d'un joueur Java (`players/stats/<uuid>.json`, `players/advancements/<uuid>.json` ;
// avant 26.x : `stats/`, `advancements/`). Empreinte du contenu (clés triées, `DataVersion` retiré). Bedrock ne garde rien de
// tel par monde (succès de compte) : jugés au retour seulement.
import crypto from 'node:crypto';
function fichierJoueur(w, sorte, uuid) {
  if (!w?.root) return null; // monde de test sans dossier
  for (const rel of [path.join('players', sorte), sorte]) { const f = path.join(w.root, rel, `${uuid}.json`); if (fs.existsSync(f)) return f; }
  return null;
}
export function progressionJava(w, sorte, uuid) {
  const f = fichierJoueur(w, sorte, uuid); if (!f) return undefined;
  let d; try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return { sha1: 'illisible', entrees: 0, illisible: true }; }
  delete d.DataVersion;
  const tri = (x) => (Array.isArray(x) ? x.map(tri) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, tri(x[k])])) : x);
  const entrees = sorte === 'stats' ? Object.values(d.stats || {}).reduce((n, o) => n + Object.keys(o || {}).length, 0) : Object.keys(d).length;
  return { sha1: crypto.createHash('sha1').update(JSON.stringify(tri(d))).digest('hex'), entrees };
}

/** (R128-24) ticks depuis le dernier repos (`minecraft:custom` / `time_since_rest`, lu par PhantomSpawner) ; fichier ou clé absents = 0 ; illisible = inconnu. */
export function sansDormir(w, uuid) {
  const f = fichierJoueur(w, 'stats', uuid); if (!f) return 0;
  try { return Number(JSON.parse(fs.readFileSync(f, 'utf8')).stats?.['minecraft:custom']?.['minecraft:time_since_rest'] ?? 0); } catch { return undefined; }
}
export async function players(edition, w) {
  const out = [];
  if (edition === 'java') {
    const L = plain(w.level) || {};
    const host = Array.isArray(L.singleplayer_uuid) ? L.singleplayer_uuid.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : null;
    const files = w.playerFiles();
    for (const f of files) {
      // R115-01 : enregistrement joueur présent mais non décodé — le joueur existe, son contenu est inconnu (avant : la notation s'arrêtait)
      // (R116 N04/U08) enregistrement d'une disposition dont la priorité native n'est pas établie : contenu inconnu, jamais lu comme le joueur
      if (f.ambigu) { out.push({ key: f.uuid, host: f.uuid === host || files.length === 1, illisible: true, motif: 'ambiguous', pos: [], inventory: [], ender: [], armor: [] }); continue; }
      let tag; try { tag = await parseNbt(fs.readFileSync(f.file)); } catch (e) { w.noterIllisible?.(f.file, 0, String(e.message || e)); out.push({ key: f.uuid, host: f.uuid === host || files.length === 1, illisible: true, pos: [], inventory: [], ender: [], armor: [] }); continue; }
      out.push({ ...javaPlayerFacts(tag, f.uuid), host: f.uuid === host || files.length === 1, stats: progressionJava(w, 'stats', f.uuid), advancements: progressionJava(w, 'advancements', f.uuid), repos: sansDormir(w, f.uuid) });
    }
    if (L.Player && !out.some((x) => x.host)) out.push({ ...javaPlayerFacts(get(w.level, 'Player'), 'level.dat'), host: true });
    for (const p of out) if (p.host) p.lien_hote = p.key === 'level.dat' ? { etat: 'lie', uuid: 'level.dat' } : lienHote(L, host, files.map((f) => f.uuid)); // R126-T2
  } else {
    for (const [k] of w.named) {
      if (k !== '~local_player' && !k.startsWith('player_server_')) continue;
      const e = enregistrementUnique(w, k); // (F09, R116 N04/U14) illisible ou documents contradictoires : le joueur existe, son contenu est inconnu
      if (etatInconnu(e)) { out.push({ key: k, host: k === '~local_player', illisible: true, motif: e.etat === 'ambigu' ? 'ambiguous' : 'unreadable', pos: [], inventory: [], ender: [], armor: [] }); continue; }
      const t = e.doc;
      if (!t) continue;
      const f = bedrockPlayerFacts(t, k);
      // PlayerGameMode 5 = "the world's default game mode" (level.dat GameType).
      if (Number(f.game_mode) === 5) f.game_mode_effective = plain(w.level)?.GameType;
      out.push({ ...f, host: k === '~local_player' });
    }
  }
  return out;
}

export async function enumerate(ctx) {
  const ps = await players(ctx.source.edition, ctx.source.world);
  const out = [];
  for (const p of ps.sort((a, b) => Number(b.host) - Number(a.host) || String(a.key).localeCompare(String(b.key)))) {
    // MCCB 2026-12 (A-14) : un joueur NON hôte est jugé à l'aller lui aussi ; il est apparié au joueur non hôte de la
    // sortie qui se tient au même endroit (même dimension, à 1 bloc près) — son identité de compte n'est pas jugée.
    if (p.illisible) { out.push({ family: 'player', locator: { key: p.key, host: p.host }, expected: { key: p.key, host: p.host, illisible: true, pos: [], inventory: [], ender: [], armor: [] }, aspects: Object.fromEntries(['position', 'dimension', 'game_mode', 'inventory', 'ender_chest', 'armor', 'persistent'].map((a) => [a, { direct: `NE:source-player-record-${p.motif || 'unreadable'}`, roundtrip: `NE:source-player-record-${p.motif || 'unreadable'}` }])) }); continue; }
    const dx = null;
    const aspects = {
      position: { direct: dx || 'NEAR', roundtrip: 'EQUAL' }, dimension: { direct: dx || 'EQUAL', roundtrip: 'EQUAL' }, game_mode: { direct: dx || 'EQUAL', roundtrip: 'EQUAL' },
    };
    if (p.health !== undefined) aspects.health = { direct: dx || 'NEAR', roundtrip: 'EQUAL' };
    if (p.food !== undefined) aspects.food = { direct: dx || 'EQUAL', roundtrip: 'EQUAL' };
    if (p.xp_level !== undefined) aspects.xp_level = { direct: dx || 'EQUAL', roundtrip: 'EQUAL' };
    // Audit r114 (C7) : inventaire, coffre de l'Ender et armure TOUJOURS jugés — avant, un inventaire vide à la source ne
    // faisait pas d'assertion : des objets apparus dans la sortie n'étaient vus nulle part (4 joueurs sur 9 sans aspect
    // inventaire, 8 sur 9 sans coffre de l'Ender). Vide attendu = vide observé ; toute pile en plus compte.
    aspects.inventory = { direct: dx || 'EQUIV_MULTISET', roundtrip: 'EQUAL' };
    aspects.ender_chest = { direct: dx || 'EQUIV_MULTISET', roundtrip: 'EQUAL' };
    aspects.armor = { direct: dx || 'EQUIV_MULTISET', roundtrip: 'EQUAL' };
    if (p.xp_progress !== undefined) aspects.xp_progress = { direct: dx || 'NEAR', roundtrip: 'EQUAL' };
    if (p.stats) aspects.stats = { direct: 'NA:bedrock-keeps-no-per-world-statistics', roundtrip: 'EQUAL' };
    if (p.advancements) aspects.advancements = { direct: 'NA:bedrock-keeps-no-per-world-advancements', roundtrip: 'EQUAL' };
    // Lot 1 (08/11/2026) : détails des objets du joueur (enchantements, décorations d'armure, potions…), à l'aller.
    if (p.inventory.length || p.ender.length || p.armor.length) aspects.details = { direct: dx || 'DETAIL', roundtrip: `NE:${RETOUR_DETAILS_JOUEUR}` };
    // Mission 13/12 (H08) : point de réapparition PERSONNEL jugé aussi quand la source n'en a pas (absent → présent = ajout)
    aspects.spawn_point = { direct: dx || (p.spawn || p.spawn_block ? 'SAME_RESPAWN' : 'NONE'), roundtrip: 'EQUAL' };
    aspects.persistent = { direct: 'NE:player-persistent-properties-cross-edition-rule-not-automated', roundtrip: 'EQUAL' };
    // R126 : étiquettes et regard (deux sens), état secondaire (retour), lien de l'hôte Java avec son fichier
    aspects.tags = { direct: 'EQUAL', roundtrip: 'EQUAL' };
    if (p.rotation) aspects.rotation = { direct: 'NEAR', roundtrip: 'EQUAL' };
    aspects.secondary = { direct: 'NE:player-secondary-state-cross-edition-rule-not-automated', roundtrip: 'EQUAL' };
    if (p.host) aspects.host_link = ctx.source.edition === 'java' ? { direct: 'NE:bedrock-host-record-judged-by-other-aspects', roundtrip: 'HOST_LOADED' } : { direct: 'HOST_LOADED', roundtrip: 'NE:bedrock-host-record-judged-by-other-aspects' };
    // Rule 53: the position is recorded (inventory / ender chest: `Slot`; armour: slot name).
    const brief = (l) => l.map((x) => ({ slot: x.slot ?? null, id: (x.item || x).id, count: (x.item || x).count, sem: (x.item || x).snbt, semx: (x.item || x).semantic }));
    out.push({ family: 'player', locator: { key: p.key, host: p.host }, expected: { ...p, inventory: brief(p.inventory), ender: brief(p.ender), armor: brief(p.armor), snbt: undefined }, aspects });
  }
  // Contre-audit r114 (A19) : joueurs AJOUTÉS par la sortie (aucun joueur de la source ne leur correspond), dans les deux sens.
  out.push({ family: 'player', locator: { key: '__joueurs_ajoutes__', host: false, ajouts: true }, expected: { cles: ps.map((p) => String(p.key)).sort(), hote: ps.some((p) => p.host), ...(ps.some((p) => p.illisible && !p.host) ? { illisibles: ps.filter((p) => p.illisible && !p.host).length } : {}) }, aspects: { added_players: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } });
  return out;
}

/**
 * Position conservée à l'aller : ±0,5 bloc en X et Z, ±1 en hauteur. Rapport F/G (F05) : UN seul critère pour apparier un joueur non hôte
 * et pour juger sa position (avant : distance euclidienne ≤ 1 pour l'appariement — un déplacement (0,5 ; 1 ; 0,5), conforme au
 * jugement, laissait le joueur « perdu » et sa copie « ajoutée »). L'arrondi à 3 décimales est celui du jugement au retour.
 */
const proche = (a, b) => { const d = [0, 1, 2].map((i) => Math.abs(+((b[i] ?? NaN) - a[i]).toFixed(3))); return d[0] <= 0.5 && d[2] <= 0.5 && d[1] <= 1; };
export async function prepare(ctx, subjects = []) {
  for (const level of ['direct', 'roundtrip']) { const v = ctx[level]; if (v?.world) v._players = await players(v.edition, v.world); }
  // (R128-24) temps sans dormir d'un joueur Java : dans ses statistiques, que le registre ne garde qu'en empreinte — relu dans la source
  if (ctx.worldId && ctx.sourceEdition === 'java' && ctx.direct?._players && subjects.some((s) => s.expected?.stats)) { const src = await openSource(ctx.worldId); ctx._reposSource = new Map(subjects.filter((s) => s.expected?.stats).map((s) => [s.locator.key, sansDormir(src.world, s.locator.key)])); }
  for (const level of ['direct', 'roundtrip']) if (ctx[level]?._players) apparierJoueurs(ctx[level], subjects, level, ctx.sourceEdition);
}
/** Nombre de propriétés observables qui diffèrent entre un joueur source et un joueur de la sortie : départage seulement des positions égales. */
function ecartJoueur(e, p, same, srcEd) {
  const ids = (l) => objetsDe(l).map((x) => [x.slot ?? null, x.id, Number(x.count ?? 1)]); let n = 0;
  for (const [a, b] of [[e.inventory, p.inventory], [e.ender, p.ender], [e.armor, p.armor]]) {
    const A = ids(a), B = ids(b); const m = affectation(A.length, B.length, (i, j) => ((same ? B[j][1] === A[i][1] : (equivalents('item', srcEd, A[i][1]).targets || [A[i][1]]).includes(B[j][1])) ? (A[i][2] === B[j][2] ? 0 : 1) + (A[i][0] === B[j][0] ? 0 : 1) : null));
    n += (A.length - m.size) * 4 + (B.length - m.size) * 4; for (const [i, j] of m) n += (A[i][2] === B[j][2] ? 0 : 1) + (A[i][0] === B[j][0] ? 0 : 1);
  }
  for (const k of ['food', 'xp_level']) if (e[k] !== undefined && p[k] !== undefined && Number(e[k]) !== Number(p[k])) n++;
  if (e.health !== undefined && p.health !== undefined && Math.abs(Number(e.health) - Number(p.health)) > 0.5) n++;
  return n;
}
// Audit r114 (I4) : joueurs NON hôtes à l'aller — appariement EXCLUSIF par la position (même dimension, critère du jugement : F05) : un
// joueur de la sortie ne peut valoir que pour UN joueur de la source (avant : deux joueurs proches « retrouvés » dans le même).
/**
 * R115-11 — UNE correspondance par jambe, exclusive, lue par tous les aspects ET par le contrôle des ajouts : un joueur de la sortie ne vaut que
 * pour un joueur de la source. Avant, au retour, l'hôte (« le joueur hôte de la sortie ») et un autre joueur (« même identifiant ») pouvaient
 * désigner le même enregistrement : deux joueurs, un seul survivant devenu hôte, aucune disparition.
 *   retour : même identifiant (preuve) ; puis l'hôte de la source prend l'hôte de la sortie s'il n'est pas déjà un autre joueur connu ;
 *   aller  : hôte ↔ hôte ; les autres par la position. Une source SANS hôte (monde de serveur) peut avoir pour joueur l'hôte de la sortie.
 * R115-05 — à position égale, le contenu départage (jamais l'ordre de lecture) ; les candidats sont d'abord rangés dans un ordre canonique.
 */
export function apparierJoueurs(d, subjects, level = 'direct', srcEd = 'java') {
  const same = level === 'roundtrip', sujets = subjects.filter((s) => !s.locator.ajouts), hoteSrc = sujets.find((s) => s.locator.host);
  const m = new Map(), pris = new Set(); const lier = (s, p) => { m.set(s.locator.key, p); pris.add(p); };
  d._joueursApparies = m;
  if (same) {
    for (const s of sujets) { const p = d._players.find((x) => !pris.has(x) && String(x.key) === String(s.locator.key)); if (p) lier(s, p); }
    const h = d._players.find((p) => p.host && !pris.has(p)); if (hoteSrc && !m.has(hoteSrc.locator.key) && h) lier(hoteSrc, h);
    return;
  }
  { const h = d._players.find((p) => p.host); if (hoteSrc && h) lier(hoteSrc, h); }
  const canon = (p) => JSON.stringify([p.dim, p.pos, p.inventory, p.ender, p.armor, p.key]);
  const src = sujets.filter((s) => !s.locator.host && Array.isArray(s.expected.pos) && s.expected.pos.length === 3);
  const cibles = d._players.filter((p) => !pris.has(p) && (!p.host || !hoteSrc) && p.pos?.length === 3).map((p) => [canon(p), p]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]);
  // Contre-audit r114 (A05) : appariement COMPLET quand il existe (le plus de joueurs appariés, puis la plus petite distance
  // totale) — avant, glouton : la paire la plus proche pouvait laisser un autre joueur sans cible admissible (perte inventée).
  const dist = (s, p) => { if (p.dim !== s.expected.dim) return null; const e = s.expected.pos; return proche(e, p.pos) ? Math.round(Math.hypot(p.pos[0] - e[0], p.pos[1] - e[1], p.pos[2] - e[2]) * 1000) * 10000 + Math.min(9999, ecartJoueur(s.expected, p, false, srcEd)) : null; };
  for (const [i, j] of affectation(src.length, cibles.length, (i, j) => dist(src[i], cibles[j]))) lier(src[i], cibles[j]);
}

// Rule 47 (MCCB v1.3, defect F10 found after the v1.2 freeze): player items compared as the
// game reads them — rule 54 (v1.3 closure, lib/nbt.mjs gameRead: typed data, only field-specific
// demonstrated defaults; `Block.version` ignored), like the other families.
// Rule 53 (v1.3 closure): compared POSITION BY POSITION — inventory / ender chest by `Slot`
// (same numbering in both editions: hotbar 0–8, then 9–35; ender chest 0–26), armour and
// offhand by slot name. A stack in another position is not the same state.
const sameItem = (same, srcEd, e) => {
  if (same) { const root = `${srcEd}-item`; const ez = gameRead(e.sem, { root }); const eb = srcEd === 'bedrock' ? withoutDerivedItemBlock(e.sem) : null;
    return (g) => g.snbt === e.sem || gameRead(g.snbt, { root }) === ez || (eb !== null && withoutDerivedItemBlock(g.snbt) === eb); }
  const targets = equivalents('item', srcEd, e.id).targets || [];
  return (g) => targets.includes(g.id) && g.count === e.count;
};
// Round trip (EQUAL): the inventory must come back with the same stacks and nothing else
// (rule 57: a stack the source did not hold is not the same inventory).
function positional(exp, got, same, srcEd, armor) {
  // armour entries of the frozen v1.3 fixtures carry no slot name: position unknown.
  const key = (e) => (armor ? (e.slot ?? undefined) : expectedSlot(e));
  const obs = got.map((x) => (x.item ? { slot: x.slot, item: x.item } : { slot: x.slot, item: x }));
  const diff = same ? (e, g) => itemDiff(e.semx, g.semantic ?? g.semx, { dropBlock: srcEd === 'bedrock' }) : null;
  const m = compareByPosition(exp, obs, key, (e, g) => sameItem(same, srcEd, e)(g), { exact: true, diff, racineFidele: same ? `${srcEd}-item` : null, memeObjet: (e, g) => (same ? g.id === e.id : (equivalents('item', srcEd, e.id).targets || [e.id]).includes(g.id)) }); // A-4 : en trop aussi à l'aller
  return { ...m, hit: m.matched };
}

/**
 * R127-22 (22/12/2026) — aller : trois propriétés persistantes ont le même sens dans les deux éditions et sont jugées — effets actifs (même comparateur que
 * les créatures), case choisie de la barre, vol en cours. Absente = 0, vide ou faux, des deux côtés. Écart = MINEUR (état passager : quelques secondes
 * d'effet, une case, une chute sans dégâts en créatif). Les autres clés restent sans règle entre éditions, comptées non jugées.
 * R128-24 (23/12/2026) — sept de plus, portées par les deux formats (docs/reference/joueur-porteurs-r128.txt) : saturation, fatigue, absorption, générique
 * de fin vu, lieu de la dernière mort, perroquets sur les épaules, temps sans dormir (fantômes) ; recettes débloquées : seule leur perte TOTALE est jugée
 * (noms sans table). Clé absente = défaut lu par le jeu (Java 26.3 : saturation 5, le reste 0). Les clés restantes sont NOMMÉES (`non_juges`).
 */
const JUGEES_DIRECT = new Set(['active_effects', 'ActiveEffects', 'SelectedItemSlot', 'SelectedInventorySlot', 'abilities', 'foodSaturationLevel', 'foodExhaustionLevel', 'AbsorptionAmount', 'seenCredits', 'HasSeenCredits',
  'LastDeathLocation', 'DeathDimension', 'DeathPositionX', 'DeathPositionY', 'DeathPositionZ', 'ShoulderEntityLeft', 'ShoulderEntityRight']);
export function persistantDirect(edS, e, t, autres = {}) {
  const edT = edS === 'java' ? 'bedrock' : 'java', lire = (p, k, d) => { try { return p?.[k] === undefined ? d : JSON.parse(p[k]); } catch { return undefined; } };
  const val = (ed, p) => ({ effets: { active_effects: lire(p, 'active_effects', []), ActiveEffects: lire(p, 'ActiveEffects', []) }, case_choisie: Number(lire(p, ed === 'java' ? 'SelectedItemSlot' : 'SelectedInventorySlot', 0) ?? NaN), vol: Number(lire(p, 'abilities', {})?.flying ?? 0) });
  const porteurs = (ed, p, x = {}) => {
    if (ed === 'java') { const m = lire(p, 'LastDeathLocation', null), ep = (k) => (lire(p, k, {})?.id ? 1 : 0);
      return { saturation: Number(lire(p, 'foodSaturationLevel', 5)), fatigue: Number(lire(p, 'foodExhaustionLevel', 0)), absorption: Number(lire(p, 'AbsorptionAmount', 0)), generique_vu: Number(lire(p, 'seenCredits', 0)) ? 1 : 0,
        derniere_mort: Array.isArray(m?.pos) ? `${m.dimension} ${m.pos.map(Number).join(' ')}` : null, epaules: ep('ShoulderEntityLeft') + ep('ShoulderEntityRight'), sans_dormir: x.repos, recettes: (lire(p, 'recipeBook', {})?.recipes || []).length }; }
    const at = lire(p, 'Attributes', []), a = (n, d) => { const v = (Array.isArray(at) ? at : []).find((y) => y?.Name === `minecraft:${n}`)?.Current; return v === undefined ? d : Number(v); }, c = ['X', 'Y', 'Z'].map((k) => lire(p, `DeathPosition${k}`, null));
    return { saturation: a('player.saturation', 5), fatigue: a('player.exhaustion', 0), absorption: a('absorption', 0), generique_vu: Number(lire(p, 'HasSeenCredits', 0)) ? 1 : 0,
      derniere_mort: c.every((v) => v !== null) ? `${BEDROCK_DIM[lire(p, 'DeathDimension', 0)] ?? '?'} ${c.map(Number).join(' ')}` : null, epaules: ['Left', 'Right'].filter((k) => x.secondaire?.[`${k}ShoulderRiderID`]).length,
      sans_dormir: Number(x.secondaire?.TimeSinceRest ?? 0), recettes: (lire(p, 'recipe_unlocking', {})?.unlocked_recipes || []).length };
  };
  const a = val(edS, e), b = val(edT, t), ef = comparerEffets(a.effets, b.effets, edS, edT), diff = {};
  for (const c of ef?.checks || []) if (!c.ok) diff.effets = [c.sv, c.tv ?? []];
  for (const k of ['case_choisie', 'vol']) if (a[k] !== b[k]) diff[k] = [a[k], b[k]];
  const pa = porteurs(edS, e, autres.source), pb = porteurs(edT, t, autres.sortie); let juges = 3;
  for (const k of Object.keys(pa)) {
    if (k === 'recettes') { if (pa[k] && pb[k]) continue; juges++; if (pa[k]) diff[k] = [pa[k], pb[k]]; continue; }
    if (pa[k] === undefined || pb[k] === undefined || Number.isNaN(pa[k]) || Number.isNaN(pb[k])) continue;
    juges++; if (typeof pa[k] === 'number' ? Math.abs(pa[k] - pb[k]) > 0.01 : pa[k] !== pb[k]) diff[k] = [pa[k], pb[k]];
  }
  const reste = Object.keys(e || {}).filter((k) => !JUGEES_DIRECT.has(k) && !(/^(recipeBook|recipe_unlocking)$/.test(k) && !(pa.recettes && pb.recettes))).map((k) => (k === 'Attributes' ? 'Attributes (autres)' : k)).sort(), nj = [...reste, ...(ef?.inconnus || [])];
  const cles = Object.keys(diff), cpt = { judged: juges, not_judged: nj.length, ...(nj.length ? { non_juges: nj } : {}) };
  return cles.length ? r(PARTIAL, 'player.persistent.direct', { ...cpt, differing_keys: cles, differing_count: cles.length, attendu: Object.fromEntries(cles.map((k) => [k, diff[k][0]])), observed: Object.fromEntries(cles.map((k) => [k, diff[k][1]])), minor_only: true }) : r(PASS, 'player.persistent.direct', cpt);
}

export const RETOUR_DETAILS_JOUEUR = 'roundtrip-judged-by-inventory-armor-ender';
const objetsDe = (l) => (l || []).map((x) => x.item || x);
export function aDesDetailsJoueur(ed, p) {
  return [...objetsDe(p.inventory), ...objetsDe(p.ender), ...objetsDe(p.armor)].some((it) => { let x; try { x = JSON.parse(it.semantic ?? it.semx); } catch { return false; } return aDetailJugeable(ed, x); });
}
const tenusJ = (l) => (l || []).map((x) => ({ slot: x.slot, id: (x.item || x).id, count: (x.item || x).count, semantic: (x.item || x).semantic }));

const memePoint = (a, b) => !!a && !!b && a.every((x, i) => Number(x) === Number(b[i]));
/**
 * R115-12 — point de réapparition : ancrage ↔ ancrage, position ↔ position. La position effective d'un joueur Bedrock ANCRÉ n'a pas de porteur Java
 * (le jeu la recalcule autour du lit) : non jugée, dite. Une information que la sortie ne stocke pas n'est une perte que si ce qu'elle stocke la
 * contredit (point éloigné de l'ancrage) ; sinon non évaluée.
 */
export function reapparition(e, t, same, edT, level) {
  const vu = { observed: t.spawn ?? null, observed_block: t.spawn_block ?? null }, regle = `player.spawn_point.${level}`;
  const eB = e.spawn_block, tB = t.spawn_block;
  if (same) {
    if ((eB ? memePoint(eB, tB) : !tB) && (e.spawn ? memePoint(e.spawn, t.spawn) : !t.spawn)) return r(PASS, regle);
    // Table 1.6 : même ancrage, seule la case où le joueur se tient à côté diffère (Java ne la stocke pas) ; Java : mêmes coordonnées, seul le
    // caractère forcé change (le jeu regarde d'abord le bloc : même lit) — dans les deux cas, secondaire.
    const memeAncrage = (eB && memePoint(eB, tB)) || (edT === 'java' && memePoint(eB || e.spawn, tB || t.spawn));
    return r(FAIL, regle, { attendu: e.spawn ?? null, attendu_block: eB ?? null, ...vu, ...(memeAncrage ? { minor_only: true, note: 'same respawn block' } : {}) });
  }
  if (eB) {
    const nj = e.spawn && !memePoint(e.spawn, eB) ? { judged: 1, not_judged: 1, position_effective: 'recalculée par le jeu Java autour de l’ancrage : non jugée' } : {};
    // (jar 26.3 : un lit est cherché au point stocké, forcé ou non)
    if (memePoint(eB, tB) || (edT === 'java' && memePoint(eB, t.spawn))) return r(PASS, `${regle}.same-respawn-block`, nj);
    if (tB) return r(FAIL, `${regle}.other-respawn-block`, { attendu_block: eB, ...vu });
    if (!t.spawn) return r(FAIL, regle, { attendu_block: eB, ...vu });
    if (memePoint(e.spawn, t.spawn)) return r(PARTIAL, `${regle}.position-kept-anchor-lost`, { attendu: e.spawn, attendu_block: eB, ...vu });
    const loin = t.spawn.some((x, i) => Math.abs(Number(x) - eB[i]) > 3);
    return loin ? r(FAIL, `${regle}.away-from-respawn-block`, { attendu_block: eB, ...vu }) : notEvaluated('target-stores-no-respawn-block', { attendu_block: eB, ...vu });
  }
  const proches = (a, b) => !!a && !!b && a[0] === b[0] && a[2] === b[2] && Math.abs(a[1] - b[1]) <= 1;
  if (proches(e.spawn, t.spawn)) return r(PASS, regle);
  if (!t.spawn && proches(e.spawn, tB)) return notEvaluated('respawn-position-stored-as-anchor-effect-depends-on-the-block', { attendu: e.spawn, ...vu });
  return r(FAIL, regle, { attendu: e.spawn, ...vu });
}

function joueursAjoutes(subject, ctx) {
  const out = {};
  for (const level of ['direct', 'roundtrip']) {
    const v = ctx[level];
    if (!v) { out[level] = notEvaluated(REASON.NO_ROUNDTRIP); continue; }
    if (!v.world) { out[level] = r(FAIL, 'player.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN }); continue; }
    // (R115-11) même correspondance que la conservation ; (R115-01) un joueur illisible de la source peut être UN joueur en plus de la sortie
    const ps = v._players || [], apparies = new Set((v._joueursApparies || new Map()).values()); const libres = ps.filter((p) => !apparies.has(p));
    const plus = libres.filter((p) => !p.illisible).map((p) => String(p.key)), ill = libres.length - plus.length;
    const srcIll = level === 'direct' ? Number(subject.expected.illisibles || 0) : 0, certains = Math.max(0, plus.length - srcIll), nonC = plus.length - certains + ill;
    const nj = nonC ? { not_judged: nonC, ...(ill ? { illisibles: ill } : {}), ...(srcIll ? { joueurs_source_illisibles: srcIll } : {}) } : {};
    out[level] = certains ? r(FAIL, `player.added_players.${level}`, { joueurs: cap(plus, 12), count: certains, ...nj }) : nonC ? notEvaluated(ill ? 'target-player-record-unreadable' : 'source-player-record-unreadable', nj) : r(PASS, `player.added_players.${level}`);
  }
  return { added_players: out };
}

export async function evaluate(subject, ctx) {
  if (subject.locator.ajouts) return joueursAjoutes(subject, ctx);
  const res = {};
  const e = subject.expected;
  for (const level of ['direct', 'roundtrip']) {
    const v = ctx[level];
    const same = level === 'roundtrip';
    if (v?._players && !v._joueursApparies) apparierJoueurs(v, [subject], level, ctx.sourceEdition); // (famille évaluée sans `prepare`)
    const target = v?._players ? v._joueursApparies?.get(subject.locator.key) || null : null; // (R115-11) la correspondance établie une fois, jamais un repli local
    for (const [aspect, spec] of Object.entries(subject.aspects)) {
      res[aspect] ||= {};
      const code = spec[level];
      let out;
      if (!v) out = notEvaluated(REASON.NO_ROUNDTRIP);
      else if (!v.world) out = r(FAIL, 'player.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
      else if (code === 'NE:player-persistent-properties-cross-edition-rule-not-automated' && target && !target.illisible) out = persistantDirect(ctx.sourceEdition, e.persistant, target.persistant, { source: { secondaire: e.secondaire, repos: ctx._reposSource?.get(subject.locator.key) }, sortie: target }); // (R127-22, R128-24)
      else if (code.startsWith('NE:')) out = notEvaluated(code.slice(3));
      else if (code.startsWith('NA:')) out = r(NOT_APPLICABLE, `player.${aspect}.${code.slice(3)}`);
      // (F09) l'enregistrement de ce joueur (ou, à l'aller, celui d'un joueur non hôte quelconque) est là mais illisible : pas une perte
      else if (target?.illisible || (!target && !subject.locator.host && !same && v._players.some((p) => p.illisible && !p.host))) out = notEvaluated('target-player-record-unreadable');
      // (audit r114, C7 : les aspects toujours émis ne comptent pas une perte de plus quand le joueur manque et que la source
      //  n'a rien à cet endroit — le joueur absent est déjà compté par position, dimension, mode de jeu…)
      else if (!target && ((aspect === 'inventory' && !e.inventory.length) || (aspect === 'ender_chest' && !e.ender.length) || (aspect === 'armor' && !e.armor.length) || (aspect === 'xp_progress' && !Number(e.xp_progress)) || (aspect === 'details' && !aDesDetailsJoueur(ctx.sourceEdition, e)) || (aspect === 'persistent' && !Object.keys(e.persistant || {}).length) || (aspect === 'spawn_point' && !e.spawn && !e.spawn_block) || (aspect === 'tags' && !e.tags?.length) || (aspect === 'secondary' && !Object.keys(e.secondaire || {}).length) || aspect === 'host_link')) out = notEvaluated('player-not-found-judged-by-other-aspects');
      else if (!target) out = r(FAIL, `player.${aspect}.${level}`, { observed: 'no player' });
      else {
        const t = target;
        switch (aspect) {
          case 'position': {
            const d = [0, 1, 2].map((i) => +((t.pos[i] ?? NaN) - e.pos[i]).toFixed(3));
            const ok = same ? d.every((x) => Math.abs(x) <= 0.01) : proche(e.pos, t.pos);
            out = r(ok ? PASS : FAIL, `player.position.${level}`, ok ? {} : { delta: d }); break;
          }
          case 'dimension': out = t.dim === e.dim ? r(PASS, `player.dimension.${level}`) : r(FAIL, `player.dimension.${level}`, { observed: t.dim }); break;
          case 'game_mode': {
            // Direct: the mode the player actually plays in (Bedrock 5 = the world default).
            const src = same ? e.game_mode : (e.game_mode_effective ?? e.game_mode);
            const got = same ? t.game_mode : (t.game_mode_effective ?? t.game_mode);
            const want = same ? src : ctx.sourceEdition === 'java' ? JAVA_GM[src] : Object.keys(JAVA_GM).find((k) => JAVA_GM[k] === Number(src));
            out = String(got) === String(want) ? r(PASS, `player.game_mode.${level}`, !same && e.game_mode_effective !== undefined ? { note: 'source mode 5 = world default' } : {}) : r(FAIL, `player.game_mode.${level}`, { observed: t.game_mode,
              // Table 1.6 : source en mode 5 (« celui du monde ») et retour écrit en clair : le même
              // mode joué. Java n'a pas de valeur « celui du monde ».
              ...(same && Number(e.game_mode) === 5 && String(e.game_mode_effective) === String(t.game_mode) ? { technical_only: true, note: 'source mode 5 = world default' } : {}) });
            break;
          }
          // Audit 09/11/2026 (N1) : valeur absente côté Bedrock (attribut ou `PlayerLevel` non écrit) — la
          // valeur que BDS relit à sa place n'est pas prouvée hors jeu : non jugée, ni perdue ni conservée.
          case 'health': case 'food': case 'xp_level': {
            // Audit O7 (06/12/2026) : niveau d'XP omis = 0, valeur du composant `minecraft:player.level` du joueur dans le serveur
            // officiel (behavior_packs/vanilla_1.26.30 player.json). Santé et faim du joueur : absentes des données du jeu
            // (moteur) — non prouvées, non jugées (mesure avec un client connecté à faire).
            if (t[aspect] === undefined && v.edition === 'bedrock' && aspect === 'xp_level') t[aspect] = 0;
            // (R128-47) valeur qui n'est pas celle d'un joueur neuf (20) : aucune relecture fixe ne peut la rendre, elle est perdue ; à 20, on ne sait pas
            if (t[aspect] === undefined && v.edition === 'bedrock' && Math.abs(Number(e[aspect]) - 20) > 0.5) { out = r(FAIL, `player.${aspect}.${level}`, { observed: 'not stored' }); break; }
            if (t[aspect] === undefined && v.edition === 'bedrock') { out = notEvaluated('target-stores-no-value', { observed: null }); break; }
            const ok = aspect === 'health' ? t.health !== undefined && Math.abs(t.health - e.health) <= (same ? 0.001 : 0.5) : Number(t[aspect]) === Number(e[aspect]);
            out = ok ? r(PASS, `player.${aspect}.${level}`) : r(FAIL, `player.${aspect}.${level}`, { observed: t[aspect] ?? null });
            break;
          }
          case 'xp_progress': {
            // R122c-P2X (contre-audit n° 6) : progression omise par une sortie Bedrock = 0, comme le niveau (O7) — composant `minecraft:player.experience`
            // { value: 0, max: 1 } du joueur dans les définitions du serveur officiel (behavior_packs/vanilla/entities/player.json, BDS 1.21.60.10 du labo,
            // l. 92-95, à côté de `minecraft:player.level` value 0). Avant : non jugée (Chunker J01 0,19 et J05 0,64 perdues sans compte).
            if (t.xp_progress === undefined && v.edition === 'bedrock') t.xp_progress = 0;
            if (t.xp_progress === undefined) { out = notEvaluated('target-stores-no-value', { observed: null }); break; }
            const ok = Math.abs(Number(t.xp_progress) - Number(e.xp_progress)) <= (same ? 1e-6 : 0.01);
            out = ok ? r(PASS, `player.xp_progress.${level}`) : r(FAIL, `player.xp_progress.${level}`, { attendu: e.xp_progress, observed: t.xp_progress });
            break;
          }
          case 'stats': case 'advancements': {
            const g = t[aspect];
            // Contre-audit r114 (A19) : une lecture échouée ne prouve aucune égalité (avant : « illisible » === « illisible »).
            if (e[aspect]?.illisible || e[aspect]?.sha1 === 'illisible' || g?.illisible) { out = notEvaluated('player-progress-file-unreadable', { cote: e[aspect]?.illisible || e[aspect]?.sha1 === 'illisible' ? 'source' : 'sortie' }); break; }
            out = g && g.sha1 === e[aspect].sha1 ? r(PASS, `player.${aspect}.${level}`) : r(FAIL, `player.${aspect}.${level}`, { observed: g ? `${g.entrees} entrée(s), contenu différent` : 'absent', attendu: `${e[aspect].entrees} entrée(s)`, ...valeursDe([[aspect, e[aspect]?.sha1 ?? null, g ? g.sha1 ?? null : null]]) }); // (R119, R115-17) valeurs des différences, mode banc seulement
            break;
          }
          case 'inventory': case 'ender_chest': case 'armor': {
            const src = aspect === 'inventory' ? e.inventory : aspect === 'ender_chest' ? e.ender : e.armor;
            const got = aspect === 'inventory' ? t.inventory : aspect === 'ender_chest' ? t.ender : t.armor;
            const m = positional(src, got, same, ctx.sourceEdition, aspect === 'armor');
            if (m.status === null) { out = notEvaluated(m.reason, { matched_without_position: m.unverified, expected: m.of }); break; }
            out = r(m.status, `player.${aspect}.${level}`, m.status === PASS ? {} : { matched: m.hit, expected: m.of, ...(m.unverified ? { matched_without_position: m.unverified } : {}), wrong: cap(m.wrong, 12), wrong_count: m.wrong.length,
              // Audit r114 (I32) : lu par le tri par gravité, calculé sur la liste complète (la preuve est tronquée à 12 piles)
              internal_only: m.wrong.length > 0 && !m.extra.length && m.wrong.every((w) => w.observed && w.observed === w.id && !w.contenu), ...(m.extra.length ? { extra: cap(m.extra, 12), extra_count: m.extra.length } : {}), ...(m.technical_only ? { technical_only: true } : {}) }); break;
          }
          case 'details': {
            const cartes = await tablesCartes(ctx, level);
            const parts = [[e.inventory, t.inventory], [e.ender, t.ender], [e.armor, t.armor]].map(([a, b]) => verdictDetailsTenus(ctx.sourceEdition, a || [], tenusJ(b), { cartes }));
            out = verdictDetails(parts, `player.details.${level}`);
            break;
          }
          case 'spawn_point': {
            // Audit r114 (I15) : à l'aller, même X/Z ET même hauteur à un bloc près (avant : toute hauteur — réapparition en
            // surface au lieu d'une base souterraine acceptée), et même DIMENSION quand les deux côtés la stockent.
            // Contre-audit r114 (A19) : une dimension ABSENTE de la sortie n'est acceptée que si elle vaut implicitement celle de la
            // source (Bedrock : entier absent lu 0 = Overworld) ; une dimension source explicite autre n'est jamais « omise » sans écart.
            // (H08) aucun point personnel à la source : la sortie ne doit pas en inventer un (le point du monde n'en est pas un)
            // R115-12 : deux CONCEPTS, comparés chacun à son homologue — l'ANCRAGE (bloc : lit, ancre) et la POSITION effective de réapparition
            // (case du joueur). Avant, un point de la sortie égal à l'un OU à l'autre passait : source ancrée en (9,64,10), réapparue en (10,64,10),
            // les blocs Java (9,64,10) et (10,64,10) étaient tous deux conformes.
            const aE = e.spawn || e.spawn_block, aT = t.spawn || t.spawn_block;
            if (!aE) {
              const lv = plain(v.world?.level) || {}, mondial = lv.SpawnX !== undefined ? [lv.SpawnX, lv.SpawnY, lv.SpawnZ].map(Number) : Array.isArray(lv.spawn?.pos) ? lv.spawn.pos.map(Number) : null;
              const ajout = aT && !(mondial && !t.spawn_block && JSON.stringify(mondial) === JSON.stringify(t.spawn));
              out = ajout ? r(FAIL, `player.spawn_point.${level}.added`, { attendu: 'aucun point personnel', observed: t.spawn ?? null, observed_block: t.spawn_block ?? null }) : r(PASS, `player.spawn_point.${level}.none`, aT ? { note: 'point du monde recopié, pas un point personnel' } : {});
              break;
            }
            const dimT = t.spawn_dim ?? (aT && (v.edition === 'bedrock' || t.spawn_dim_implicite) ? 'minecraft:overworld' : undefined);
            // Mission 13/12 (F02) : la même valeur implicite des deux côtés — dimension absente d'un point Bedrock = entier absent lu 0 = Overworld
            // (A19, déjà appliqué à la sortie) ; avant, côté source, l'absence dispensait de toute comparaison.
            const dimE = e.spawn_dim ?? (aE && (ctx.sourceEdition === 'bedrock' || e.spawn_dim_implicite) ? 'minecraft:overworld' : undefined);
            const dimOk = dimE === undefined || (dimT === undefined ? false : dimE === dimT);
            if (!dimOk) { out = r(FAIL, `player.spawn_point.${level}.dimension`, { attendu: dimE, ...(e.spawn_dim === undefined ? { attendu_implicite: true } : {}), observed: t.spawn_dim, observed_pos: t.spawn ?? null }); break; }
            out = reapparition(e, t, same, v.edition, level); break;
          }
          case 'persistent': {
            const a = persistantsLus(ctx.sourceEdition, e.persistant), b = persistantsLus(ctx.sourceEdition, t.persistant); // (R123-FP3/FP11) défauts du jeu
            const union = [...new Set([...Object.keys(a), ...Object.keys(b)])], diff = union.filter((k) => a[k] !== b[k]).sort(); const cpt = { judged: union.length, unites: unites('cles-de-la-source', union.length, union.every((k) => k in a) ? undefined : null) };
            out = !diff.length ? r(PASS, `player.persistent.${level}`, cpt) : r(PARTIAL, `player.persistent.${level}`, { ...cpt, differing_keys: diff, differing_count: diff.length, perdues: diff.filter((k) => !(k in b)), ajoutees: diff.filter((k) => !(k in a)), ...valeursDe(diff.map((k) => [k, k in a ? [a[k]] : [], k in b ? [b[k]] : []])) }); // (R119, R115-17) valeurs des différences, mode banc seulement
            break;
          }
          case 'tags': {
            const a = e.tags || [], b = t.tags || [], perdues = a.filter((x) => !b.includes(x)), ajoutees = b.filter((x) => !a.includes(x));
            out = !perdues.length && !ajoutees.length ? r(PASS, `player.tags.${level}`) : r(a.length && perdues.length < a.length ? PARTIAL : FAIL, `player.tags.${level}`, { perdues: cap(perdues, 12), ajoutees: cap(ajoutees, 12), count: perdues.length + ajoutees.length }); break;
          }
          case 'rotation': {
            const d = t.rotation ? [Math.abs((((t.rotation[0] - e.rotation[0]) % 360) + 540) % 360 - 180), Math.abs(t.rotation[1] - e.rotation[1])] : null, tol = same ? 0.01 : 1;
            out = d && d.every((x) => x <= tol) ? r(PASS, `player.rotation.${level}`) : r(FAIL, `player.rotation.${level}`, { attendu: e.rotation, observed: t.rotation ?? null }); break;
          }
          case 'secondary': {
            // permission absente d'un côté : défaut du jeu non établi, clé non jugée
            const a = { ...e.secondaire }, b = { ...t.secondaire }, muette = (a.playerPermissionsLevel === undefined) !== (b.playerPermissionsLevel === undefined); if (muette) { delete a.playerPermissionsLevel; delete b.playerPermissionsLevel; }
            const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
            out = !diff.length ? (muette ? notEvaluated('player-permission-default-not-established') : r(PASS, `player.secondary.${level}`)) : r(FAIL, `player.secondary.${level}`, { differing_keys: diff, differing_count: diff.length, attendu: Object.fromEntries(diff.map((k) => [k, a[k] ?? null])), observed: Object.fromEntries(diff.map((k) => [k, b[k] ?? null])) }); break;
          }
          case 'host_link': {
            const l = t.lien_hote; const vu = { observed: l ?? null };
            if (l?.etat === 'lie') out = r(PASS, `player.host_link.${level}`);
            else if (!l || l.etat === 'fichier-absent') out = r(FAIL, `player.host_link.${level}`, { ...vu, note: 'le jeu ouvre un autre joueur : inventaire et position de l’hôte non chargés' });
            // sans identifiant, le jeu prend le fichier du compte : le même joueur seulement si ce fichier porte encore son identifiant d'origine
            else out = same && t.key === e.key ? r(PARTIAL, `player.host_link.${level}.account-only`, { ...vu, minor_only: true, note: 'hôte retrouvé seulement par le compte d’origine' }) : r(FAIL, `player.host_link.${level}`, { ...vu, note: 'aucun fichier relié au joueur local' });
            break;
          }
          default: out = notEvaluated('unknown-aspect');
        }
      }
      res[aspect][level] = out;
    }
  }
  return res;
}
