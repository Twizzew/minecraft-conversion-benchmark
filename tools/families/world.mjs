// Family "world": level-wide settings and state (name, seed, mode, rules, time, weather,
// border, schedules, forced chunks / ticking areas). docs/fixture-rules.md §3.5
import { cap, collecteur, valeursDe } from '../lib/preuve.mjs';
import { artefactsRecuperation } from '../lib/artefacts.mjs';
import { sujetsEtat, jugerEtat } from '../lib/etat-monde.mjs';
import fs from 'node:fs';
import { plain, semantic, semanticLibre, valeurLibre } from '../lib/nbt.mjs';
import { lireSem, memeBordure, CATEGORIES_ELEMENTS, BORDURE_NEUVE, bordureNeuve, bordureDuJeu, bordureSansLimite, elementsDe } from '../lib/donnees-java.mjs';
import { r, notEvaluated, PASS, ADAPTED, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { equivalents } from '../lib/identity.mjs';
import { bedrockRegistry } from '../lib/registry.mjs';
import { mondeSource } from '../lib/open.mjs';
import { biomesGeyser } from '../lib/etats-geyser.mjs';
import { GAMERULE_J2B, GAMERULE_B2J, GAMERULE_DIFFERENT_UNIT, GAMERULE_JAVA_ONLY, GAMERULE_BEDROCK_ONLY, BEDROCK_GAMERULE_FIELDS } from '../reference/gamerules.v1.mjs';

// Rule 45: a game rule absent from `game_rules.dat` is read by the game as its registry
// default (Mojang's DataFixer even omits `fire_spread_radius_around_player` when it equals
// 128). Defaults read from the jar: docs/reference/java-gamerule-defaults.v1.json.
let _javaGameruleDefaults = null;
function javaGameruleDefaults() {
  if (!_javaGameruleDefaults) {
    const f = new URL('../../docs/reference/java-gamerule-defaults.v1.json', import.meta.url);
    _javaGameruleDefaults = JSON.parse(fs.readFileSync(f, 'utf8')).defaults;
  }
  return _javaGameruleDefaults;
}

// Stored rules first (subject order and ids unchanged), then the defaults of missing ones.
const withDefaults = (got, dflt) => { const o = { ...got }; for (const [k, v] of Object.entries(dflt)) if (!(k in o)) o[k] = v; return o; };

const JAVA_GAMETYPE_TO_BEDROCK = { 0: 0, 1: 1, 2: 2, 3: 6 };
const DEFAUTS_BEDROCK = JSON.parse(fs.readFileSync(new URL('../../docs/reference/bedrock-bds-refs.v1.json', import.meta.url), 'utf8')).gamerule_defaults;
const BEDROCK_GAMETYPE_TO_JAVA = { 0: 0, 1: 1, 2: 2, 6: 3 };
const DIFF = ['peaceful', 'easy', 'normal', 'hard'];
const JAVA_DIMS = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];
const BEDROCK_DIM = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };

// ── Audit r114 (I9, C9) : GÉNÉRATEUR de chaque dimension — ce que le jeu posera dans tout chunk pas encore écrit ────────
// Java : `world_gen_settings` (dimensions.<id>.generator) ; Bedrock : level.dat `Generator` (0 ancien monde limité, 1 infini,
// 2 plat) et `FlatWorldLayers` (couches du monde plat, du bas vers le haut). La graine est jugée à part.
const AIR_COUCHE = /^minecraft:(cave_|void_)?air$/;
const sansAirDuHaut = (c) => { const l = (c || []).filter((x) => x.hauteur > 0); while (l.length && AIR_COUCHE.test(l[l.length - 1].bloc)) l.pop(); return l; };
/**
 * Rapport F/G (G13) : couches d'un monde plat VALIDÉES — null quand la liste manque ou qu'une couche n'a pas un nom de bloc et une hauteur
 * entière positive ou nulle (avant : un réglage illisible donnait des champs nuls, et deux réglages illisibles identiques, PASS ; une
 * liste absente en Java valait « aucune couche »).
 */
const couchesDe = (l, nom, haut) => (Array.isArray(l) && l.every((c) => c && typeof c[nom] === 'string' && c[nom] && Number.isInteger(Number(c[haut])) && Number(c[haut]) >= 0) ? sansAirDuHaut(l.map((c) => ({ bloc: c[nom], hauteur: Number(c[haut]) }))) : null);
/**
 * Définition STANDARD d'une dimension Java 26.3 (relevée dans les mondes natifs du corpus ; G14) : générateur, source de biomes et type
 * de dimension de CETTE dimension. Avant, des réglages `minecraft:end` dans le Nether, une source de biomes ou un type personnalisés
 * passaient pour standard dès que le nom des réglages était l'un des deux du jeu.
 */
const STANDARD = { 'minecraft:overworld': { settings: 'minecraft:overworld', biomes: '{"preset":"minecraft:overworld","type":"minecraft:multi_noise"}' },
  'minecraft:the_nether': { settings: 'minecraft:nether', biomes: '{"preset":"minecraft:nether","type":"minecraft:multi_noise"}' }, 'minecraft:the_end': { settings: 'minecraft:end', biomes: '{"type":"minecraft:the_end"}' } };
// R124-FP15 (réaudit R123) : la source de biomes de l'End ne lit AUCUN champ (TheEndBiomeSource.CODEC : 5 RegistryOps.retrieveElement, jar 26.3 —
// docs/reference/java-preuves-r124-26.3.txt) — une ancienne `seed` à côté de son `type` (sortie Chunker J01–J05) ne la rend pas personnalisée.
const sourceBiomesLue = (b) => (b && typeof b === 'object' && b.type === 'minecraft:the_end' ? { type: b.type } : b);
export const estStandard = (dim, gen, type) => { const s = STANDARD[dim]; return !!s && gen.type === 'minecraft:noise' && gen.settings === s.settings && JSON.stringify(sourceBiomesLue(gen.biome_source), trie) === s.biomes && type === dim; };
/** (R115-01) donnée sauvegardée Java en trois états — toujours par JavaWorld.donnee ; un monde de test n'a que `savedData`. */
const donnee = async (w, n, dim = null, opts = {}) => { if (w.donnee) return w.donnee(n, dim, opts); const t = await w.savedData(n, dim, opts); return t ? { etat: 'lu', ...t } : { etat: 'absent' }; };
export async function generateur(edition, w) {
  if (w._generateur) return w._generateur;
  const g = { dims: {} };
  if (edition === 'java') {
    const t = await donnee(w, 'world_gen_settings'); if (t.etat === 'illisible') g.illisible = true; // (R115-01) réglages présents mais non décodés
    const d = t.etat === 'lu' ? plain(t.tag)?.data ?? plain(t.tag) : null;
    // R128-77 : « générer les structures » du monde ; absent, le jeu lit 1 (WorldOptions.CODEC exécuté : docs/reference/java-dragon-26.3-r128.txt § 5)
    if (d) g.structures = Number(d.generate_structures ?? 1);
    for (const [dim, v] of Object.entries(d?.dimensions || plain(w.level)?.WorldGenSettings?.dimensions || {})) {
      const gen = v?.generator || {}; const type = String(gen.type || '').replace(/^minecraft:/, '') || 'inconnu';
      // Contre-audit r114 (A15) : la définition de la dimension = générateur ET type de dimension (hauteur, échelle, éclairage,
      // comportement : référence ou définition en ligne ; une référence de pack est jugée avec le contenu du pack).
      const brut = JSON.stringify({ generator: gen, type_dimension: v?.type ?? null }, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
      g.dims[dim] = type === 'flat'
        ? { type: 'flat', couches: couchesDe(gen.settings?.layers, 'block', 'height'), biome: gen.settings?.biome ?? null, brut }
        : { type, reglages: typeof gen.settings === 'string' ? gen.settings : gen.settings ? 'personnalisé' : null, standard: estStandard(dim, gen, v?.type), brut };
    }
  } else {
    const L = plain(w.level) || {}; const G = L.Generator === undefined ? undefined : Number(L.Generator);
    let plat = null;
    if (G === 2) { try { const f = L.FlatWorldLayers === undefined ? PLAT_PAR_DEFAUT : JSON.parse(L.FlatWorldLayers); plat = { couches: couchesDe(f?.block_layers, 'block_name', 'count'), biome: f?.biome_id ?? null, version_monde: f?.world_version ?? null }; } catch { plat = { couches: null, biome: null, version_monde: null }; } }
    const brut = JSON.stringify({ Generator: G ?? null, FlatWorldLayers: G === 2 ? String(L.FlatWorldLayers ?? '') : null });
    g.dims['minecraft:overworld'] = G === 2 ? { type: 'flat', ...plat, brut } : { type: G === 1 ? 'noise' : G === 0 ? 'ancien-monde-limite' : `bedrock#${L.Generator}`, reglages: G === 1 ? 'minecraft:overworld' : null, brut };
    // Nether et End d'un monde Bedrock : toujours le générateur du jeu (aucun réglage stocké).
    g.dims['minecraft:the_nether'] = { type: 'noise', reglages: 'minecraft:nether', brut: 'defaut' };
    g.dims['minecraft:the_end'] = { type: 'noise', reglages: 'minecraft:end', brut: 'defaut' };
  }
  w._generateur = g;
  return g;
}
/**
 * R127-11 : la sortie générera-t-elle un chunk absent comme la source ? Même générateur (aller : règle inter-éditions ; retour : même définition) et, sauf
 * monde plat, même graine. Une valeur inconnue ne prouve rien (false).
 */
const graineDe = async (edition, w) => { const x = edition === 'java' ? await (async () => { const t = await donnee(w, 'world_gen_settings'), d = t.etat === 'lu' ? plain(t.tag)?.data ?? plain(t.tag) : null; return d?.seed ?? plain(w.level)?.WorldGenSettings?.seed; })() : plain(w.level)?.RandomSeed; return x === undefined || x === null ? null : String(x); };
export async function memeGeneration(edS, wS, edT, wT, dim, { structures = false } = {}) {
  // (R128-77) ne sert qu'aux BIOMES d'un chunk inachevé absent : `generate_structures` ne les change pas, il n'est donc pas comparé ici
  // (R128-94) sauf demande : pour les BLOCS du chunk, l'interrupteur des structures doit être le même (Bedrock n'en a pas : toujours générées)
  if (structures && ((await generateur(edS, wS)).structures ?? 1) !== ((await generateur(edT, wT)).structures ?? 1)) return false;
  const a = (await generateur(edS, wS)).dims[dim], b = (await generateur(edT, wT)).dims[dim]; if (!a || !b) return false;
  const v = edS === edT ? generateurRetour(edS, a, b, dim) : dim === 'minecraft:overworld' ? generateurAller(edS, a, b) : a.standard !== false && b.standard !== false ? { status: PASS } : null;
  if (v?.status !== PASS) return false;
  if (a.type === 'flat') return edS === edT || generateurBiomeAller(edS, a, b)?.status === PASS;
  const g = await graineDe(edS, wS); return g !== null && g === await graineDe(edT, wT);
}
// Réglages de relief dont TOUT chunk généré porte des blocs (sol de bedrock de l'Overworld et du Nether). End, îles
// flottantes, grottes, réglages personnalisés : un chunk peut naître vide — non prouvé.
const RELIEF_PLEIN = new Set(['minecraft:overworld', 'minecraft:large_biomes', 'minecraft:amplified', 'minecraft:nether']);
/** true : la dimension se (ré)génère VIDE ; false : avec du terrain ; null : non prouvé. */
export async function generateurVide(edition, w, dim) {
  const d = (await generateur(edition, w)).dims[dim];
  if (!d) return null;
  if (d.type === 'flat') return d.couches ? d.couches.length === 0 : null;
  if (d.type === 'noise' && RELIEF_PLEIN.has(String(d.reglages))) {
    // (G14) un pack ACTIF qui remplace des données du jeu peut changer le relief d'un réglage standard : non prouvé.
    if (edition === 'java') { w._packs ||= empreintesPacks(w.root, plain(w.level)?.DataPacks?.Disabled) || {}; if (Object.values(w._packs).some((p) => p.actif !== false && !['vide', 'contenu-propre', 'remise'].includes(p.effet))) return null; }
    return false;
  }
  return null;
}

// ── Audit r114 (C13) : CONTENU des packs de données (pas seulement leur liste dans level.dat) ───────────────────────────
// Empreinte par pack = fichiers (chemin, SHA-1), que le pack soit un dossier ou un zip (l'emballage n'est pas jugé).
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const AdmZip = createRequire(import.meta.url)('adm-zip');
/** Rapport F/G (G14) : `actif` = le pack est UTILISÉ par le monde (pas rangé dans `DataPacks.Disabled` de level.dat), pas seulement présent. */
export function empreintesPacks(racine, desactives = []) {
  if (!racine) return null;
  const eteints = new Set((desactives || []).map((x) => String(x).replace(/^file\//, '')));
  const dir = path.join(racine, 'datapacks');
  if (!fs.existsSync(dir)) return null;
  const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
  const out = {}, suite = [], declarees = new Set(['minecraft:overworld', 'minecraft:the_end']); // horloges que le jeu 26.3 connaît sans pack
  const noms = fs.readdirSync(dir).sort();
  for (const n of noms) {
    const p = path.join(dir, n); const fichiers = [], textes = [];
    if (fs.statSync(p).isDirectory()) {
      const marche = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r2 = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) marche(path.join(d, e.name), r2); else { const o = fs.readFileSync(path.join(d, e.name)); fichiers.push([r2, sha1(o)]); if (UTILE_PACK.test(r2)) textes.push([r2, o.toString('utf8')]); } } };
      marche(p, '');
    } else if (/\.zip$/i.test(n)) {
      for (const e of new AdmZip(p).getEntries()) if (!e.isDirectory) { const r2 = e.entryName.replace(/\\/g, '/'), o = e.getData(); fichiers.push([r2, sha1(o)]); if (UTILE_PACK.test(r2)) textes.push([r2, o.toString('utf8')]); }
    } else continue;
    fichiers.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    // Contre-audit r114 (A16) : `foo` (dossier) et `foo.zip` dans le même monde sont DEUX packs — l'emballage n'est retiré du nom
    // que s'il ne crée pas de collision (avant : l'un écrasait l'autre).
    const base = n.replace(/\.zip$/i, '');
    const cle = base !== n && noms.includes(base) ? n : base;
    // (R128-90) fichiers vus par le jeu 26.3 : les surcouches actives s'ajoutent au pack ; pack qui ne fait que remettre bordures et horloges : « remise »
    const vu = surcouches(fichiers.map((x) => x[0]), textes), brut = effetPack(vu.chemins); if (!eteints.has(n)) for (const c of vu.chemins) { const m = /^data\/([^/]+)\/world_clock\/(.+)\.json$/.exec(c); if (m) declarees.add(`${m[1]}:${m[2]}`); }
    suite.push(() => {
    const remise = brut === 'execute' && !eteints.has(n) ? remiseDuPack(vu, declarees) : null;
    const effet = remise ? 'remise' : brut, cibles = effet === 'execute' ? ciblesDuPack(vu.textes.filter(([c]) => /\.mcfunction$/.test(c))) : null; // (R125-G1)
    const rendu = cibles ? proprietaireRendu(vu.textes.filter(([c]) => /\.mcfunction$/.test(c))) : null; // (R128-95)
    out[cle] = { fichiers: fichiers.length, sha1: sha1(fichiers.map((x) => x.join('\u0000')).join('\n')), effet: cibles ? 'execute-cible' : effet, ...(cibles ? { cibles } : {}), ...(rendu ? { proprietaire_rendu: rendu } : {}), ...(remise ? { remise } : {}), ...(eteints.has(n) ? { actif: false } : {}) };
    });
  }
  for (const f of suite) f();
  return Object.keys(out).length ? out : null;
}
const UTILE_PACK = /\.mcfunction$|^pack\.mcmeta$|tags\/functions?\/(load|tick)\.json$/, FORMAT_DONNEES_26_3 = 121; // (version.json du jar 26.3 : data_major)
/**
 * R128-90 — SURCOUCHES d'un pack (`overlays` de pack.mcmeta) : le jeu ajoute au pack le dossier de chaque entrée dont l'intervalle contient son format, la dernière
 * l'emportant. Avant : un pack dont tout le contenu est dans une surcouche était dit « vide » (WorldSwitch J03), même s'il exécute des commandes. Bornes illisibles : active.
 */
export function surcouches(chemins, textes) {
  let l = []; try { l = JSON.parse(textes.find(([c]) => c === 'pack.mcmeta')?.[1].replace(/^\uFEFF/, '') ?? '{}').overlays?.entries || []; } catch { l = []; }
  const borne = (x, def) => { const n = Number(Array.isArray(x) ? x[0] : x); return Number.isFinite(n) && x !== undefined && x !== null ? n : def; }, F = FORMAT_DONNEES_26_3;
  const actives = (Array.isArray(l) ? l : []).filter((e) => typeof e?.directory === 'string').filter((e) => { const f = e.formats, [a, b] = Array.isArray(f) ? f : f && typeof f === 'object' ? [f.min_inclusive, f.max_inclusive] : [f, f];
    return borne(e.min_format ?? a, 0) <= F && F <= borne(e.max_format ?? b, Infinity); }).map((e) => `${e.directory}/`);
  const m = new Map(textes), vus = new Set(chemins);
  for (const d of actives) for (const c of chemins) if (c.startsWith(`${d}data/`)) { const r2 = c.slice(d.length); vus.add(r2); if (m.has(c)) m.set(r2, m.get(c)); }
  return { chemins: [...vus].sort(), textes: [...m] };
}
/**
 * R128-90 — pack de REMISE : joué au chargement (jamais à chaque tick), il ne contient que des commandes qui posent la bordure d'une dimension ou l'heure et la pause d'une
 * horloge, plus un drapeau « déjà fait » dans un stockage à lui. Rend les valeurs posées dans l'ordre d'exécution ; une seule commande hors de cette liste → null (pack qui
 * exécute, comme avant). Commandes et arrondis du jeu 26.3, vérifiés au serveur sur J03 (bordures 125 000 et 500 000, horloge 12 345 en pause). Jamais lié à un nom de pack.
 */
export function remiseDuPack({ chemins, textes }, declarees = new Set()) {
  const T = new Map(textes), lire = (c) => T.get(c); if (chemins.some((c) => /^data\/minecraft\/(?!tags\/functions?\/load\.json$)/.test(c) || /^data\/[^/]+\/(?!functions?\/)/.test(c) && !c.startsWith('data/minecraft/'))) return null;
  let depart; try { depart = JSON.parse(lire(chemins.find((c) => /^data\/minecraft\/tags\/functions?\/load\.json$/.test(c)))).values; } catch { return null; }
  if (!Array.isArray(depart) || !depart.length || depart.some((x) => typeof x !== 'string')) return null;
  const NB = '(-?\\d+(?:\\.\\d+)?)', ID = '([a-z0-9_.-]+:[a-z0-9_./-]+)', o = { bordures: {}, horloges: {}, stockages: [] }; let ok = true;
  const poser = (d, v) => { Object.assign(o.bordures[d] ||= {}, v); }, re = (s) => new RegExp(`^${s}$`), f32 = (x) => Math.fround(Number(x));
  const centre = (x) => (/\./.test(x) ? Number(x) : Number(x) + 0.5); // coordonnée entière : le jeu vise le milieu du bloc
  const REGLES = [
    [re(`execute in ${ID} run worldborder center ${NB} ${NB}`), (d, x, z) => poser(d, { center_x: centre(x), center_z: centre(z) })],
    [re(`execute in ${ID} run worldborder set ${NB}`), (d, x) => poser(d, { size: Number(x), lerp_target: Number(x), lerp_time: '0' })],
    [re(`execute in ${ID} run worldborder damage amount ${NB}`), (d, x) => poser(d, { damage_per_block: f32(x) })],
    [re(`execute in ${ID} run worldborder damage buffer ${NB}`), (d, x) => poser(d, { safe_zone: f32(x) })],
    [re(`execute in ${ID} run worldborder warning distance (\\d+)`), (d, x) => poser(d, { warning_blocks: Number(x) })],
    [re(`execute in ${ID} run worldborder warning time (\\d+)`), (d, x) => poser(d, { warning_time: Number(x) })],
    [re(`time of ${ID} set (\\d+)`), (h, x) => { (o.horloges[h] ||= {}).total_ticks = x; }], [re(`time of ${ID} (pause|resume)`), (h, x) => { (o.horloges[h] ||= {}).paused = x === 'pause'; }],
    [re(`data modify storage ${ID} [a-z_]+ set value "[^"]*"`), (s) => { o.stockages.push(s); }],
    [re(`execute unless data storage ${ID} \\{[a-z_]+:"[^"]*"\\} run function ${ID}`), (s, f) => { o.stockages.push(s); jouer(f, 1); }], [re(`function ${ID}`), (f) => jouer(f, 1)],
  ];
  const vues = new Set();
  function jouer(id, prof) { const [ns, nom] = id.split(':'), t = lire(`data/${ns}/function/${nom}.mcfunction`); if (t === undefined || vues.has(id) || prof > 40) { ok = false; return; } vues.add(id);
    if ([...t.matchAll(/^\s*time of (\S+)/gm)].some((m) => !declarees.has(m[1]))) return; // horloge inconnue : le jeu refuse cette fonction entière, les autres se jouent
    for (const brut of t.split(/\r?\n/)) { const c = brut.trim(); if (!ok) return; if (!c || c.startsWith('#')) continue; const g = REGLES.map(([e, f]) => [e.exec(c), f]).find(([m]) => m); if (!g) { ok = false; return; } g[1](...g[0].slice(1)); } }
  for (const f of depart) jouer(f, 0);
  if ([...T.keys()].some((c) => /^data\/.*\.mcfunction$/.test(c) && !vues.has(c.replace(/^data\/([^/]+)\/functions?\/(.*)\.mcfunction$/, '$1:$2')))) return null; // fonction jamais jouée : contenu non établi
  return ok && (Object.keys(o.bordures).length || Object.keys(o.horloges).length) ? { ...o, stockages: [...new Set(o.stockages)] } : null;
}
/** R128-90 — remises que le jeu jouera au premier chargement (drapeau déjà rangé dans la sortie : plus jamais jouées), et horloges une fois jouées. */
export function remisesDe(w) {
  w._packs ||= empreintesPacks(w.root, plain(w.level)?.DataPacks?.Disabled) || {};
  const fait = (s) => { const n = s.split(':')[0]; return [`data/${n}/command_storage.dat`, `data/command_storage_${n}.dat`].some((x) => fs.existsSync(path.join(w.root, x))); };
  return Object.values(w._packs).map((p) => p.remise).filter((q) => q && !q.stockages.some(fait));
}
export function horlogesApresRemise(horloges, remises) {
  const o = { ...horloges }; for (const q of remises) for (const [h, v] of Object.entries(q.horloges)) { const n = { ...(o[h] || {}), total_ticks: v.total_ticks ?? o[h]?.total_ticks ?? '0' }; if (v.paused !== undefined) { delete n.paused; if (v.paused) n.paused = 1; } o[h] = Object.fromEntries(Object.keys(n).sort().map((k) => [k, n[k]])); }
  return remises.length ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : horloges;
}
const bordureApresRemise = (texte, dim, remises) => { for (const q of remises) if (q.bordures[dim] && typeof texte === 'string' && texte !== ILLISIBLE) { const n = { ...JSON.parse(texte), ...q.bordures[dim] }; texte = JSON.stringify(Object.fromEntries(Object.keys(n).sort().map((k) => [k, n[k]]))); } return texte; };
/**
 * Contre-audit r114 (A16) : ce qu'un pack PEUT changer, d'après ses fichiers (sans l'exécuter) —
 *  • `execute`             : fonctions branchées sur `#minecraft:load` / `#minecraft:tick` ;
 *  • `surcharge-vanilla`   : fichiers sous `data/minecraft/` (recettes, butin, génération, étiquettes… du jeu remplacés) ;
 *  • `nouvelle-dimension`  : dimension ou type de dimension définis ;
 *  • `contenu-propre`      : données dans son propre espace de noms, sans branchement démontré (effet non démontré) ;
 *  • `vide`                : rien d'autre que pack.mcmeta / pack.png.
 */
/**
 * R125-G1 (réaudit R124, décision de l'utilisateur du 21/12) — pack à fonctions de chargement / tick dont CHAQUE commande est soit sans effet sur le monde
 * (objectif factice, score d'un joueur fictif `#…`, appel d'une fonction, condition sur un tel score), soit une modification d'entités désignées par un
 * filtre NBT (`data modify entity @e[…,nbt={…},…] …`, éventuellement sous `execute as @a|@s / at @s`) : rend la liste de ces filtres, sinon null.
 * Son effet se mesure alors aux entités de la sortie que ces filtres désignent (cibles_touchees, javaWorldFacts) : aucune → ajout visible secondaire
 * (un objectif dans la liste des scores) ; au moins une → pack qui change le jeu. Règle générale, jamais liée au nom d'un pack ou d'un convertisseur.
 */
export function ciblesDuPack(textes) {
  const cibles = new Set();
  const fictif = /^#[A-Za-z0-9_.+-]+$/, obj = /^[A-Za-z0-9_.+-]+$/;
  const simple = (c) => { const t = c.split(/\s+/);
    if (t[0] === 'scoreboard' && t[1] === 'objectives' && t[2] === 'add' && obj.test(t[3] || '') && t[4] === 'dummy') return true;
    if (t[0] === 'scoreboard' && t[1] === 'players' && ['add', 'set', 'remove', 'reset'].includes(t[2]) && fictif.test(t[3] || '') && obj.test(t[4] || '') && t.length <= 6 && (t.length < 6 || /^-?\d+$/.test(t[5]))) return true;
    if (t[0] === 'scoreboard' && t[1] === 'players' && t[2] === 'operation' && t.length === 8 && fictif.test(t[3]) && fictif.test(t[6])) return true;
    if (t[0] === 'function' && t.length === 2 && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(t[1])) return true;
    if (c.startsWith('data modify entity @e[')) { let n = 0, j = 'data modify entity @e'.length; for (; j < c.length; j++) { if (c[j] === '[' || c[j] === '{') n++; else if (c[j] === ']' || c[j] === '}') { n--; if (n === 0) break; } } // sélecteur équilibré (le filtre contient des [ ])
      const sel = c.slice('data modify entity @e['.length, j); const f = /(?:^|,)nbt=(\{.*\})(?=,[a-z_]+=|$)/.exec(sel); if (n === 0 && c[j + 1] === ' ' && f && lireFiltreSnbt(f[1]) !== undefined) { cibles.add(f[1]); return true; } }
    return false; };
  const commande = (c) => { if (simple(c)) return true;
    const m = /^execute ((?:(?:as @[as]|at @s|(?:if|unless) score #[A-Za-z0-9_.+-]+ [A-Za-z0-9_.+-]+ matches -?\d*\.{0,2}-?\d*) )+)run (.+)$/.exec(c); return !!m && commande(m[2]); };
  for (const [, t] of textes) for (const brut of t.split(/\r?\n/)) { const c = brut.trim(); if (!c || c.startsWith('#')) continue; if (!commande(c)) return null; }
  return cibles.size ? [...cibles].sort() : null;
}
/**
 * R128-95 (décision de l'utilisateur du 25/12/2026) — pack à cibles dont CHAQUE modification donne au joueur le plus proche les animaux d'un propriétaire désigné par son
 * UUID, et rien d'autre : rend cet UUID (hexadécimal), sinon null. Règle générale, jamais liée au nom d'un pack ou d'un convertisseur.
 */
export function proprietaireRendu(textes) {
  const vus = new Set(), forme = /^execute as @a at @s run data modify entity @e\[(?:type=[a-z0-9_:.]+,)?nbt=\{Owner:\[I;(-?\d+),(-?\d+),(-?\d+),(-?\d+)\]\},distance=\.\.\d+,limit=1,sort=nearest\] Owner set from entity @s UUID$/;
  for (const [, t] of textes) for (const brut of t.split(/\r?\n/)) { const c = brut.trim(); if (c.startsWith('#') || !/\bdata modify\b/.test(c)) continue; const m = forme.exec(c); if (!m) return null; vus.add(m.slice(1).map((x) => (Number(x) >>> 0).toString(16).padStart(8, '0')).join('')); }
  return vus.size === 1 ? [...vus][0] : null;
}
/** Filtre NBT d'un sélecteur (sous-ensemble SNBT : composés, tableaux typés [I;…], listes, nombres suffixés, chaînes) → valeur JS, ou undefined. */
export function lireFiltreSnbt(t) {
  let i = 0; const ws = () => { while (/\s/.test(t[i] || '')) i++; };
  const val = () => { ws(); const c = t[i];
    if (c === '{') { i++; const o = {}; ws(); if (t[i] === '}') { i++; return o; } for (;;) { ws(); const k = /^("([^"]*)"|[A-Za-z0-9_.+-]+)/.exec(t.slice(i)); if (!k) throw 0; i += k[0].length; ws(); if (t[i++] !== ':') throw 0; o[k[2] ?? k[1]] = val(); ws(); if (t[i] === ',') { i++; continue; } if (t[i++] === '}') return o; throw 0; } }
    if (c === '[') { i++; ws(); if (/^[BIL];/.test(t.slice(i, i + 2))) i += 2; const l = []; ws(); if (t[i] === ']') { i++; return l; } for (;;) { l.push(val()); ws(); if (t[i] === ',') { i++; continue; } if (t[i++] === ']') return l; throw 0; } }
    if (c === '"') { const k = /^"((?:[^"\\]|\\.)*)"/.exec(t.slice(i)); if (!k) throw 0; i += k[0].length; return k[1]; }
    const k = /^-?\d+(\.\d+)?[bBsSlLfFdD]?/.exec(t.slice(i)); if (k) { i += k[0].length; return Number(k[0].replace(/[bBsSlLfFdD]$/, '')); }
    const w = /^[A-Za-z0-9_.:+-]+/.exec(t.slice(i)); if (w) { i += w[0].length; return w[0] === 'true' ? 1 : w[0] === 'false' ? 0 : w[0]; } throw 0; };
  try { const v = val(); ws(); return i === t.length ? v : undefined; } catch { return undefined; }
}
/** L'entité (valeurs simples) porte-t-elle le filtre ? Composé : chaque clé du filtre ; liste / tableau : égalité exacte ; nombre : valeur. */
export function porteFiltre(e, f) {
  if (f && typeof f === 'object' && !Array.isArray(f)) return !!e && typeof e === 'object' && Object.entries(f).every(([k, v]) => porteFiltre(e[k], v));
  if (Array.isArray(f)) return Array.isArray(e) && e.length === f.length && f.every((v, j) => porteFiltre(e[j], v));
  if (typeof f === 'number') return e !== undefined && e !== null && Number(e) === f;
  return e === f;
}
export function effetPack(chemins) {
  const c = chemins.map((x) => String(x).replace(/^\.\//, ''));
  if (c.some((x) => /^data\/minecraft\/tags\/functions?\/(load|tick)\.json$/.test(x))) return 'execute';
  if (c.some((x) => /^data\/minecraft\//.test(x))) return 'surcharge-vanilla';
  if (c.some((x) => /^data\/[^/]+\/(dimension|dimension_type)\//.test(x))) return 'nouvelle-dimension';
  if (c.some((x) => /^data\//.test(x))) return 'contenu-propre';
  return 'vide';
}

// ── Audit r114 (C20) : TOUTE donnée sauvegardée Java qu'aucune autre règle ne lit (command_storage, raids par dimension,
// fichier inconnu…) — avant, seuls les noms d'une liste fixe, cherchés dans le dossier global, étaient comparés : le stockage
// des commandes (`data/<espace>/command_storage.dat`) et les raids 26.x (`dimensions/…/data/minecraft/raids.dat`) n'étaient
// jugés nulle part. Fichiers déjà couverts ailleurs (cartes, scoreboard, générateur, règles, horloges, météo, bordure,
// chunks forcés, combat du dragon, événements programmés…) exclus. Un fichier sans contenu (`{}`) ne fait pas de sujet.
// Contre-audit r114 (A17) : exclusion par CHEMIN EXACT, celui que lit la règle propriétaire (`savedData` : `<base>/minecraft/<nom>.dat`
// ou `<base>/<nom>.dat`, `<base>` = `data` ou le dossier de données de la dimension ; cartes : `data/minecraft/maps/<id>.dat`,
// `data/map_<id>.dat`) — avant, un nom pris n'importe où (`data/autre_mod/scoreboard.dat`, `…/maps/…`) était exclu sans être
// couvert ailleurs.
const DEJA_COUVERT = /^(data|dimension [^/]+)\/(minecraft\/)?(scoreboard|world_gen_settings|game_rules|world_clocks|weather|scheduled_events|custom_boss_events|random_sequences|stopwatches|wandering_trader|world_border|chunk_tickets|ender_dragon_fight|idcounts|last_id)\.dat$|^data\/(minecraft\/maps\/(-?\d+|last_id)|map_-?\d+)\.dat$/; // (last_id : compteur de numéros de cartes du jeu, rangé avec elles en 26.x)
const RAIDS_VANILLA = /^(data|dimension [^/]+)\/(minecraft\/)?raids\.dat$/;
export const ILLISIBLE = 'illisible';
export async function autresDonneesSauvegardees(w) {
  const out = {};
  if (!w?.root || !w.dimensions) return out;
  const marche = async (dir, prefixe) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = `${prefixe}/${e.name}`;
      if (e.isDirectory()) { await marche(path.join(dir, e.name), rel); continue; }
      if (!/\.dat$/.test(e.name) || DEJA_COUVERT.test(rel)) continue;
      let t; try { t = await w.readDat(path.relative(w.root, path.join(dir, e.name))); } catch { out[rel] = 'illisible'; continue; }
      const d = t?.value?.data ?? t;
      // raids : sans raid en cours, le fichier VANILLA ne porte qu'un compteur — rien à perdre. R118 (C20/A17) : exception limitée au CHEMIN que lit le jeu
      // (`<base>/raids.dat`, `<base>/minecraft/raids.dat`) — avant, tout fichier nommé `raids.dat` (`data/audit/raids.dat` d'un mod) était écarté du registre
      // avant la distinction vanilla / libre, et sa disparition au retour ignorée.
      if (RAIDS_VANILLA.test(rel) && !(plain(d)?.raids || []).length) continue;
      // R116 (lot B, U18) : contenu d'un fichier de données = données LIBRES (projection fidèle : vides et types gardés) — avant, `{anchor:1,quest:{}}` et
      // `{anchor:1}` étaient égaux (PASS), et un fichier ne portant que `quest:{}` disparaissait de l'univers. Seul un fichier vraiment vide est sans contenu.
      // (R117) stockage de commandes et fichiers d'un autre espace de noms (mods) : données LIBRES typées ; fichier vanilla (raids, …) lu par le codec du jeu :
      // vides gardés, largeur sans effet (mesuré : raids.dat de J05 typé à tort par la première version)
      const libre = /command_storage/.test(rel) || !/^(data|dimension [^/]+)\/(minecraft\/)?[^/]+\.dat$/.test(rel);
      const v = libre ? semanticLibre(d) : semantic(d, 'data');
      if (v !== '{}' && v !== '[]') out[rel] = v;
    }
  };
  // R115-13 : chaque dossier de données UNE fois (celui de l'Overworld est le dossier global dans l'ancienne disposition : stockage compté deux fois)
  const dossiers = w.dossiersDonnees ? w.dossiersDonnees() : [{ dir: path.join(w.root, 'data'), prefixe: 'data' }, ...w.dimensions().filter((d) => path.resolve(d.data) !== path.resolve(w.root, 'data')).map((d) => ({ dir: d.data, prefixe: `dimension ${d.id}` }))];
  for (const { dir, prefixe } of dossiers) await marche(dir, prefixe);
  return out;
}

/** World-level facts of a Java world (normalised to 26.3). */
export async function javaWorldFacts(w) {
  const L = plain(w.level) || {};
  // R115-01 : une donnée présente mais non décodée est INCONNUE (`illisibles` : faits qu'elle porte ; ILLISIBLE pour une donnée comparée entière)
  const illisibles = new Set(); const PORTE = { world_gen_settings: ['seed', 'generator'], world_clocks: ['day_time'], weather: ['raining', 'thundering'], game_rules: ['gamerule'] };
  const sd = async (n) => { const t = await donnee(w, n); if (t.etat === 'illisible') for (const k of PORTE[n] || [n]) illisibles.add(k); return t.etat === 'lu' ? plain(t.tag).data ?? plain(t.tag) : null; };
  const semDe = async (n, dim, opts) => { const t = await donnee(w, n, dim, opts); return t.etat === 'illisible' ? ILLISIBLE : t.etat === 'lu' ? semantic(t.tag.value?.data ?? t.tag, 'data') : null; }; // (R116 lot B) restitution comparée sur la projection FIDÈLE
  const sdSem = (n, dim) => semDe(n, dim), sdSemPropre = (n, dim) => semDe(n, dim, { propreALaDimension: true });
  const wgs = await sd('world_gen_settings');
  const remises = remisesDe(w), clocks = horlogesApresRemise((await sd('world_clocks')) || {}, remises); // (R128-90)
  const weather = (await sd('weather')) || {};
  const gr = (await sd('game_rules')) || {};
  const f = {
    level_name: L.LevelName, seed: wgs?.seed !== undefined ? String(wgs.seed) : undefined,
    game_type: L.GameType, difficulty: L.difficulty_settings?.difficulty, hardcore: L.difficulty_settings ? !!L.difficulty_settings.hardcore : undefined,
    commands: L.allowCommands !== undefined ? !!L.allowCommands : undefined,
    spawn: L.spawn?.pos ? { pos: L.spawn.pos.map(Number), dim: L.spawn.dimension } : undefined,
    day_time: clocks['minecraft:overworld']?.total_ticks !== undefined ? Number(clocks['minecraft:overworld'].total_ticks) % 24000 : undefined,
    raining: weather.raining !== undefined ? !!weather.raining : undefined, thundering: weather.thundering !== undefined ? !!weather.thundering : undefined,
    gamerules: withDefaults(Object.fromEntries(Object.entries(gr).map(([k, v]) => [k.replace(/^minecraft:/, ''), Number(v)])), javaGameruleDefaults()),
    java_only: {
      data_packs: L.DataPacks ? JSON.stringify(L.DataPacks) : undefined,
      scheduled_events: await sdSem('scheduled_events'),
      custom_clocks: JSON.stringify(Object.fromEntries(Object.entries(clocks).filter(([k]) => !JAVA_DIMS.includes(k)))),
      custom_boss_events: await sdSem('custom_boss_events'),
      random_sequences: await sdSem('random_sequences'),
      stopwatches: await sdSem('stopwatches'),
      wandering_trader: await sdSem('wandering_trader'),
      raids: await sdSem('raids'),
    },
    borders: {}, forced: {}, ...(illisibles.size ? { illisibles: [...illisibles].sort() } : {}),
  };
  if (illisibles.has('gamerule')) f.gamerules = {}; // (défauts du registre : seulement quand le fichier est absent ou lu)
  if (illisibles.has('day_time')) f.java_only.custom_clocks = ILLISIBLE;
  // Audit r114 (C13, C20) : contenu des packs de données et toute autre donnée sauvegardée, au retour.
  // (A16) toujours écrit, même sans pack : un pack AJOUTÉ par la sortie se voit aussi quand la source n'en a aucun.
  { const packs = empreintesPacks(w.root, L.DataPacks?.Disabled) || {};
    // (R125-G1) entités de la sortie que désignent les filtres d'un pack à cibles — une lecture de toutes les entités, seulement s'il y a un tel pack
    const aCibles = Object.values(packs).filter((p) => p.cibles); if (aCibles.length) { const filtres = new Map(aCibles.flatMap((p) => p.cibles).map((c) => [c, lireFiltreSnbt(c)])); const n = new Map([...filtres.keys()].map((c) => [c, 0]));
      try { for (const d of w.dimensions()) for (const e of await w.entities(d.id)) { const v = plain(e.tag); for (const [c, f] of filtres) if (f !== undefined && porteFiltre(v, f)) n.set(c, n.get(c) + 1); } } catch { for (const c of n.keys()) n.set(c, null); }
      for (const p of aCibles) { const t = p.cibles.map((c) => (filtres.get(c) === undefined ? null : n.get(c))); p.cibles_touchees = t.some((x) => x === null) ? null : t.reduce((a, b) => a + b, 0); } }
    // (R128-95) le propriétaire que ces packs remplacent est-il le joueur hôte de la sortie (et non un autre joueur) ?
    for (const p of Object.values(packs)) if (p.proprietaire_rendu) { const l = w.playerFiles?.() || [], h = Array.isArray(L.singleplayer_uuid) ? L.singleplayer_uuid.map((x) => (Number(x) >>> 0).toString(16).padStart(8, '0')).join('') : l.length === 1 ? l[0].uuid.replace(/-/g, '').toLowerCase() : null; p.rend_a_l_hote = h !== null && h === p.proprietaire_rendu; }
    f.java_only.datapack_files = JSON.stringify(packs); }
  for (const [rel, v] of Object.entries(await autresDonneesSauvegardees(w))) f.java_only[`saved:${rel}`] = v;
  // Rapport F/G (G17) : toutes les dimensions du monde (avant : les trois du jeu, alors que les fichiers `chunk_tickets` et `world_border`
  // des dimensions personnalisées étaient déjà exclus du contrôle générique — jugés nulle part).
  for (const d of [...new Set([...JAVA_DIMS, ...(w.dimensions?.() || []).map((x) => x.id)])]) {
    f.borders[d] = await (d === 'minecraft:overworld' || JAVA_DIMS.includes(d) ? sdSem('world_border', d) : sdSemPropre('world_border', d));
    f.borders[d] = bordureApresRemise(f.borders[d], d, remises); // (R128-90) bordure que le jeu posera au premier chargement
    const t = await donnee(w, 'chunk_tickets', d, JAVA_DIMS.includes(d) ? {} : { propreALaDimension: true }); if (t.etat === 'illisible') { (f.forced_illisibles ||= []).push(d); continue; } // (H11)
    f.forced[d] = ((t.etat === 'lu' ? plain(t.tag).data ?? plain(t.tag) : null)?.tickets || []).filter((x) => /forced/.test(x.type)).map((x) => x.chunk_pos.map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  return f;
}

/** World-level facts of a Bedrock world. */
export function bedrockWorldFacts(w) {
  const L = plain(w.level) || {};
  const f = {
    level_name: L.LevelName, seed: L.RandomSeed !== undefined ? String(L.RandomSeed) : undefined,
    game_type: L.GameType, difficulty: L.Difficulty !== undefined ? DIFF[L.Difficulty] : undefined, hardcore: !!L.IsHardcore, /* (R128) absent de level.dat = faux, défaut lu par le jeu */
    commands: L.commandsEnabled !== undefined ? !!L.commandsEnabled : undefined,
    spawn: L.SpawnX !== undefined ? { pos: [L.SpawnX, L.SpawnY, L.SpawnZ].map(Number), dim: 'minecraft:overworld' } : undefined,
    day_time: L.Time !== undefined ? Number(L.Time) % 24000 : undefined,
    raining: L.rainLevel !== undefined ? Number(L.rainLevel) > 0 : undefined, thundering: L.lightningLevel !== undefined ? Number(L.lightningLevel) > 0 : undefined,
    gamerules: Object.fromEntries(BEDROCK_GAMERULE_FIELDS.filter((k) => L[k] !== undefined).map((k) => [k, Number(L[k])])),
    ticking: [],
  };
  for (const [k] of w.named) {
    if (!k.startsWith('tickingarea_')) continue;
    if (w.etatNomme?.(k).etat === 'illisible') { f.ticking_illisibles = (f.ticking_illisibles || 0) + 1; continue; } // mission 13/12 (H11) : jamais « aucune zone »
    for (const t of w.namedNbt(k) || []) {
      const p = plain(t);
      f.ticking.push({ name: p.Name, dim: BEDROCK_DIM[p.Dimension] || `dim${p.Dimension}`, min: [Number(p.MinX), Number(p.MinZ)], max: [Number(p.MaxX), Number(p.MaxZ)], circle: !!p.IsCircle, preload: !!p.Preload });
    }
  }
  f.ticking.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return f;
}

const SOURCE_ILLISIBLE = ['NE:source-record-unreadable', 'NE:source-record-unreadable'];
const S = (k, locator, expected, direct, roundtrip = 'EQUAL') => ({ family: 'world', locator: { key: k, ...locator }, expected, aspects: { value: { direct, roundtrip } } });

/**
 * Rapport F/G (G16) — inventaire BILATÉRAL des données propres à Java. `vide` : contenu sans aucun élément (liste d'événements, barres de
 * boss, chronomètres, horloges vides) = ce que le jeu écrit de lui-même, aucun ajout. `certain` : catégories faites d'ÉLÉMENTS (un élément
 * de plus est un ajout). Bordure et séquences aléatoires : comparées à la valeur NEUVE du jeu 26.3 (mesurée : tools/reference/
 * DefautsDonneesSauvegardees.java → docs/reference/java-preuves-fg-26.3.txt § 6) ; toute autre valeur est un ajout. Marchand ambulant : compteurs
 * que le jeu fait avancer (neuf : {}) — un contenu apparu est DIT et non jugé.
 */
// R125-P6 (audit de la notation du 20/12, P-6) : marchand ambulant — `spawn_delay` est un COMPTE À REBOURS (ticks avant la prochaine tentative ;
// WanderingTraderSpawner, jar 26.3) ; `spawn_chance` absent = 25 (défaut du codec). Seul le délai diffère → écart TRANSITOIRE (le marchand vient plus tôt
// ou plus tard) ; une autre chance d'apparition, ou une donnée absente d'un côté, n'est pas traitée ici (null : règle générale).
export function verdictMarchand(attendu, obtenu) {
  const lit = (v) => { try { const o = typeof v === 'string' ? JSON.parse(v) : v; return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; } };
  const a = lit(attendu), b = lit(obtenu); if (!a || !b) return null;
  const sans = (o) => { const x = { ...o, spawn_chance: Number(o.spawn_chance ?? 25) }; delete x.spawn_delay; return JSON.stringify(Object.keys(x).sort().map((c) => [c, x[c]])); };
  if (sans(a) !== sans(b)) return null;
  return Number(a.spawn_delay ?? 24000) === Number(b.spawn_delay ?? 24000) ? r(PASS, 'world.java_only.roundtrip.wandering-trader')
    : r(PARTIAL, 'world.java_only.roundtrip.wandering-trader-delay', { transient_only: true, attendu: a, observed: b, note: 'seul le compte à rebours du marchand ambulant diffère' });
}
const CATEGORIES_INCERTAINES = ['wandering_trader'];
/** (R116) fichier de données VANILLA connu (pas une donnée libre) réduit à des conteneurs vides, ex. scheduled_events {events:[]}, stopwatches {stopwatches:{}} :
 *  c'est l'état que le jeu recrée quand le fichier manque — l'absence équivaut, pas de sujet (comme avant la conservation des vides de R116). */
export const fichierVanillaVide = (k, v) => !!CATEGORIES_ELEMENTS[k] && (() => { const d = lireSem(v); return !!d && typeof d === 'object' && !Array.isArray(d) && Object.values(d).every((x) => x && typeof x === 'object' && Object.keys(x).length === 0); })();
/** (R115-08) catégories à ÉLÉMENTS d'un monde Java qui en portent (`random_sequences` exceptée : état de tirage que tout monde généré peut porter). */
export const categoriesPresentes = (f) => Object.keys(CATEGORIES_ELEMENTS).filter((c) => c !== 'random_sequences' && f.java_only[c] !== ILLISIBLE && elementsDe(c, f.java_only[c])).map((c) => `${c} (${elementsDe(c, f.java_only[c])})`);
/** R128-79 : bordures qui arrêtent quelqu'un, dans une sortie Java d'un monde Bedrock (qui n'en a pas). */
export const borduresAjoutees = (f) => Object.entries(f.borders || {}).filter(([, v]) => v && v !== ILLISIBLE && !bordureSansLimite(v)).map(([d, v]) => `world_border:${d} : ${cap(String(v), 120)}`);
function categoriesAbsentes(f) {
  const abs = Object.keys(CATEGORIES_ELEMENTS).filter((c) => f.java_only[c] !== ILLISIBLE && !elementsDe(c, f.java_only[c])); // (R115-01) catégorie illisible à la source : ni absente ni présente
  for (const c of CATEGORIES_INCERTAINES) if (f.java_only[c] === undefined || f.java_only[c] === null || f.java_only[c] === '{}') abs.push(c);
  for (const [d, v] of Object.entries(f.borders)) if (v !== ILLISIBLE && bordureNeuve(v)) abs.push(`world_border:${d}`);
  return abs.sort();
}
export function categoriesAjoutees(absentes, tf) {
  const plus = [], incertains = []; let illisibles = 0;
  for (const c of absentes || []) {
    if ((c.startsWith('world_border:') ? tf.borders?.[c.slice(13)] : tf.java_only?.[c]) === ILLISIBLE) { incertains.push(`${c} : non décodée`); illisibles++; continue; } // (R115-01)
    if (CATEGORIES_ELEMENTS[c]) { const n = elementsDe(c, tf.java_only?.[c]); if (n) plus.push(`${c} (${n})`); continue; }
    if (c.startsWith('world_border:')) { const b = tf.borders?.[c.slice(13)]; if (!bordureDuJeu(b)) plus.push(`${c} : ${cap(String(b), 120)}`); continue; }
    const v = tf.java_only?.[c];
    if (v && v !== '{}' && v !== '[]') incertains.push(`${c} : ${cap(String(v), 120)}`);
  }
  const np = { judged: (absentes || []).length - incertains.length, ...(incertains.length ? { not_judged: incertains.length, compteurs_du_jeu: cap(incertains, 8) } : {}) };
  return plus.length ? r(FAIL, 'world.categories_java_ajoutees.roundtrip', { ajoutees: plus, count: plus.length, ...np }) : illisibles ? notEvaluated('saved-data-unreadable', { cote: 'sortie', ...np }) : r(PASS, 'world.categories_java_ajoutees.roundtrip', np);
}
export async function enumerate(ctx) {
  const ed = ctx.source.edition;
  const f = ed === 'java' ? await javaWorldFacts(ctx.source.world) : bedrockWorldFacts(ctx.source.world);
  const out = [];
  // Behaviour-level check that MCCB can run offline: does the reference Java game accept
  // the world (Mojang's world-upgrade file migration)? Bedrock targets: no runtime.
  out.push({ family: 'world', locator: { key: 'opens_in_reference_game' }, expected: { value: true },
    aspects: { opens: { direct: 'NE:measured-at-behavior-level', behavior: ed === 'bedrock' ? 'JAVA_OPENS' : 'NE:no-bedrock-runtime-in-v1.1', roundtrip: ed === 'java' ? 'JAVA_OPENS' : 'NE:no-bedrock-runtime-in-v1.1' } } });
  // Règle 84 : copies de secours d'objets de joueurs posées par le convertisseur (lib/artefacts.mjs) — un AJOUT, compté ici.
  out.push({ family: 'world', locator: { key: 'artefacts_ajoutes' }, expected: { value: [] }, aspects: { artefacts: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } });
  for (const k of ['level_name', 'seed', 'game_type', 'difficulty', 'hardcore', 'commands', 'spawn', 'day_time', 'raining', 'thundering']) {
    if (f.illisibles?.includes(k)) { out.push(S(k, {}, { illisible: true }, ...SOURCE_ILLISIBLE)); continue; } // (R115-01) le sujet reste dans l'univers, non jugé
    if (f[k] === undefined) continue;
    out.push(S(k, {}, { value: f[k] }, `MAP:${k}`));
  }
  if (f.illisibles?.includes('gamerule')) out.push(S('gamerules', {}, { illisible: true }, ...SOURCE_ILLISIBLE));
  for (const [name, v] of Object.entries(f.gamerules)) {
    let direct;
    if (ed === 'java') direct = GAMERULE_J2B[name] ? `GAMERULE:${GAMERULE_J2B[name]}` : GAMERULE_JAVA_ONLY.includes(name) ? 'NA:java-only-gamerule' : GAMERULE_DIFFERENT_UNIT[name] ? 'NE:gamerule-different-unit' : `NE:${REASON.NO_RULE}`;
    else direct = GAMERULE_B2J[name] ? `GAMERULE:${GAMERULE_B2J[name]}` : GAMERULE_BEDROCK_ONLY.includes(name) ? 'NA:bedrock-only-gamerule' : Object.values(GAMERULE_DIFFERENT_UNIT).some((x) => x.startsWith(name)) ? 'NE:gamerule-different-unit' : `NE:${REASON.NO_RULE}`;
    out.push(S(`gamerule:${name}`, {}, { value: v }, direct));
  }
  // Audit r114 (I9) : générateur de l'Overworld (et de toute dimension au générateur non standard) ; (I12) simulation ajoutée.
  const gen = await generateur(ed, ctx.source.world); const enFin = [];
  if (gen.illisible) out.push(S('generator', { dim: 'minecraft:overworld' }, { illisible: true }, ...SOURCE_ILLISIBLE));
  for (const [dim, g] of Object.entries(gen.dims).sort(([a], [b]) => a.localeCompare(b))) {
    const vanilla = JAVA_DIMS.includes(dim);
    // (G14) Bedrock ne stocke aucun réglage pour le Nether et l'End : rien à juger pour une source Bedrock. Pour une source Java, le sujet
    // existe toujours (avant : écarté dès que ses réglages étaient ceux du Nether OU de l'End, quels que soient dimension, biomes et type).
    if (ed === 'bedrock' && dim !== 'minecraft:overworld') continue;
    const direct = !vanilla ? 'NA:bedrock-has-no-custom-dimension' : dim !== 'minecraft:overworld' ? 'NA:bedrock-stores-no-generator-for-this-dimension'
      : g.type === 'flat' || (g.type === 'noise' && g.reglages === 'minecraft:overworld' && (ed === 'bedrock' || g.standard)) ? 'GENERATOR' : ed === 'java' ? 'NA:java-generator-without-bedrock-counterpart' : `NE:${REASON.NO_RULE}`;
    const suj = S('generator', { dim }, { value: g }, direct);
    // (G15) le BIOME d'un monde plat est une affirmation séparée des couches : son inconnue ne se cache plus dans un PASS.
    if (direct === 'GENERATOR' && g.type === 'flat') suj.aspects.biome = { direct: 'GENERATOR_BIOME', roundtrip: 'NE:flat-biome-judged-by-value-in-roundtrip' };
    // (Nether et End standard : sujet nouveau, en fin de liste)
    (vanilla && dim !== 'minecraft:overworld' && g.standard ? enFin : out).push(suj);
  }
  out.push({ family: 'world', locator: { key: 'simulation_ajoutee' }, expected: { value: ed === 'java' ? { forced: f.forced, ...(f.forced_illisibles ? { forced_illisibles: f.forced_illisibles } : {}) } : { ticking: f.ticking, ...(f.ticking_illisibles ? { ticking_illisibles: f.ticking_illisibles } : {}) } }, aspects: { value: { direct: 'NO_EXTRA_SIMULATION', roundtrip: 'NO_EXTRA_SIMULATION' } } });
  if (ed === 'java') {
    for (const [k, v] of Object.entries(f.java_only)) if (v !== undefined && v !== null && ((v !== '{}' && v !== '[]' && !fichierVanillaVide(k, v)) || k === 'datapack_files')) out.push(S(`java_only:${k}`, {}, { value: v }, 'NA:java-only-world-data'));
    // Contre-audit r114 (A17) : données sauvegardées AJOUTÉES par la sortie (fichier que la source n'a pas), au retour.
    out.push(S('donnees_sauvegardees_ajoutees', {}, { value: Object.keys(f.java_only).filter((k) => k.startsWith('saved:')).sort() }, 'NA:java-only-world-data', 'NONE_ADDED'));
    for (const [d, v] of Object.entries(f.borders)) if (v) out.push(S('world_border', { dim: d }, { value: v }, JAVA_DIMS.includes(d) ? 'NA:bedrock-has-no-world-border' : 'NA:bedrock-has-no-custom-dimension'));
    for (const d of f.forced_illisibles || []) out.push(S('forced_chunks', { dim: d }, { illisible: true }, ...SOURCE_ILLISIBLE));
    for (const [d, list] of Object.entries(f.forced)) if (list.length) out.push(S('forced_chunks', { dim: d }, { value: list }, JAVA_DIMS.includes(d) ? 'FORCED_TO_TICKING' : 'NA:bedrock-has-no-custom-dimension'));
    // Rapport F/G (G16) : catégories que la source n'a pas — un ajout de la sortie n'était vu que pour les fichiers `saved:`.
    out.push(S('categories_java_ajoutees', {}, { value: categoriesAbsentes(f) }, 'NA:java-only-world-data', 'NONE_ADDED_OR_DEFAULT'));
  } else {
    for (const t of f.ticking) out.push(S('ticking_area', { name: t.name }, { value: t }, 'TICKING_TO_FORCED'));
    if (f.ticking_illisibles) out.push(S('ticking_area', { illisibles: f.ticking_illisibles }, { illisible: true }, ...SOURCE_ILLISIBLE));
    // Contre-audit r114 (A16) : packs de données que la sortie Java AJOUTE à un monde Bedrock (qui n'en a pas), jugés par leur effet.
    out.push(S('packs_ajoutes', {}, { value: {} }, 'NONE_ADDED', 'NE:bedrock-target-has-no-java-datapack'));
  }
  // (nouveaux sujets du 13/12/2026 en fin de liste : les identifiants des sujets existants ne bougent pas)
  out.push(...enFin);
  // Vérification V2 : format de sous-chunk dont le PLANTAGE du serveur officiel est mesuré — incident critique explicite.
  out.push({ family: 'world', locator: { key: 'formats_plantage' }, expected: { value: [] }, aspects: { crash: { direct: 'NO_CRASH_FORMAT', roundtrip: 'NO_CRASH_FORMAT' } } });
  out.push(...await sujetsEtat(ed, ctx.source.world)); // R126 : jour, horloge arrêtée, réglages, packs, occupation… (lib/etat-monde.mjs)
  return out;
}

const chunksOfArea = (t) => {
  const out = [];
  for (let x = Math.floor(t.min[0] / 16); x <= Math.floor(t.max[0] / 16); x++) for (let z = Math.floor(t.min[1] / 16); z <= Math.floor(t.max[1] / 16); z++) out.push([x, z]);
  return out;
};

/** (R115-01) fait de la sortie porté par une donnée présente mais non décodée : inconnu, jamais « absent ». */
/**
 * R128-59 (7e audit) — règles d'échelles différentes (ticks aléatoires, feu) : les valeurs ne se comparent pas, mais 0 = ARRÊTÉ dans les deux jeux (feu Java 26.3 :
 * ServerLevel.canSpreadFireAround = rayon -1 partout, sinon joueur à moins de ce rayon). Arrêtée d'un seul côté = écart ; ni l'une ni l'autre à 0 = non évalué.
 */
const ARRET = { random_tick_speed: ['randomtickspeed', 3], fire_spread_radius_around_player: ['dofiretick', 128] }; // [nom Bedrock, défaut Java]
export function regleArretee(nom, v, regles, edT) {
  const [j, b] = Object.entries(ARRET).map(([a, [x]]) => [a, x]).find((x) => x.includes(nom)) || []; if (!j) return notEvaluated('gamerule-different-unit');
  const lu = edT === 'java' ? regles[j] ?? ARRET[j][1] : regles[b] ?? DEFAUTS_BEDROCK[b]; if (lu === undefined) return notEvaluated('gamerule-different-unit');
  const a = Number(v) === 0, c = Number(lu) === 0;
  return a !== c ? r(FAIL, 'world.gamerule.stopped', { attendu: Number(v), observed: Number(lu), note: a ? 'arrêtée dans la source, active dans la sortie' : 'active dans la source, arrêtée dans la sortie' }) : a ? r(PASS, 'world.gamerule.stopped') : notEvaluated('gamerule-different-unit');
}
const faitIllisible = (tf, key) => !!tf?.illisibles?.includes(key.startsWith('gamerule:') ? 'gamerule' : key);
// (R128) UMT demande le nom du monde dans sa fenêtre d'export : l'opérateur du banc y tape l'identifiant de l'exécution (`J05_aller`, `B02_retour`). Ce nom ne
// dit rien du convertisseur : ni gardé, ni perdu.
const nomDuBanc = (lu, attendu) => typeof lu === 'string' && lu !== attendu && /^[JB]0[1-5]_(aller|retour)$/.test(lu);
function directValue(key, exp, srcEd, tf) {
  const v = exp.value;
  switch (key) {
    case 'level_name': return nomDuBanc(tf.level_name, v) ? notEvaluated('name-typed-by-the-benchmark-operator', { observed: tf.level_name }) : tf.level_name === v ? r(PASS, 'world.level_name') : r(FAIL, 'world.level_name', { observed: tf.level_name ?? null });
    case 'seed': return String(tf.seed) === String(v) ? r(PASS, 'world.seed') : r(FAIL, 'world.seed', { observed: tf.seed ?? null });
    case 'game_type': { const want = srcEd === 'java' ? JAVA_GAMETYPE_TO_BEDROCK[v] : BEDROCK_GAMETYPE_TO_JAVA[v]; return tf.game_type === want ? r(PASS, 'world.game_type') : r(FAIL, 'world.game_type', { observed: tf.game_type ?? null }); }
    case 'difficulty': return tf.difficulty === v ? r(PASS, 'world.difficulty') : r(FAIL, 'world.difficulty', { observed: tf.difficulty ?? null });
    case 'hardcore': case 'commands': case 'raining': case 'thundering': return tf[key] === v ? r(PASS, `world.${key}`) : r(FAIL, `world.${key}`, { observed: tf[key] ?? null });
    case 'day_time': return tf.day_time === v ? r(PASS, 'world.day_time') : r(FAIL, 'world.day_time', { observed: tf.day_time ?? null });
    case 'spawn': {
      if (!tf.spawn) return r(FAIL, 'world.spawn', { observed: null });
      // Contre-audit r114 (A35) : X/Z, mais aussi DIMENSION et HAUTEUR. Bedrock garde le point d'apparition du monde dans
      // l'Overworld seulement : une source Java hors Overworld est une incompatibilité native (non applicable), pas une perte.
      // Hauteur : `SpawnY` 32767 = « surface cherchée par le jeu » (Bedrock) — alors la hauteur n'est pas jugée (non évaluée) ;
      // sinon même hauteur exigée (avant : Y=64 devenu Y=180 passait).
      const dimS = v.dim ?? 'minecraft:overworld', dimT = tf.spawn.dim ?? 'minecraft:overworld';
      if (srcEd === 'java' && dimS !== 'minecraft:overworld') return r(NOT_APPLICABLE, 'world.spawn.bedrock-world-spawn-is-overworld-only', { attendu: dimS });
      if (dimS !== dimT) return r(FAIL, 'world.spawn.dimension', { attendu: dimS, observed: dimT });
      const okXZ = tf.spawn.pos[0] === v.pos[0] && tf.spawn.pos[2] === v.pos[2];
      if (!okXZ) return r(FAIL, 'world.spawn.xz', { observed: tf.spawn.pos });
      const cherche = (y) => Number(y) === 32767;
      if (cherche(v.pos[1]) || cherche(tf.spawn.pos[1])) return notEvaluated('world-spawn-height-searched-by-bedrock-game', { observed_y: tf.spawn.pos[1], attendu_y: v.pos[1] });
      return tf.spawn.pos[1] === v.pos[1] ? r(PASS, 'world.spawn.xyz') : r(FAIL, 'world.spawn.y', { attendu_y: v.pos[1], observed_y: tf.spawn.pos[1] });
    }
    default: return notEvaluated('unknown-world-key');
  }
}

// R128-23 : `FlatWorldLayers` absent d'un monde Bedrock plat — le serveur officiel 1.26.70.3 génère et réécrit ce monde plat classique
// (docs/reference/bedrock-monde-plat-defaut-r128-1.26.70.txt). Clé présente mais illisible : toujours non évaluée.
const PLAT_PAR_DEFAUT = { biome_id: 1, block_layers: [{ block_name: 'minecraft:bedrock', count: 1 }, { block_name: 'minecraft:dirt', count: 2 }, { block_name: 'minecraft:grass_block', count: 1 }], world_version: 'version.post_1_18' };
// Biomes Java qui ont un vrai équivalent Bedrock (même définition que families/terrain.mjs : liste du serveur officiel).
const NOMS_BIOMES = JSON.parse(fs.readFileSync(new URL('../../docs/reference/biome-names.v1.json', import.meta.url), 'utf8'));
const BIOMES_AVEC_EQUIVALENT = new Set([...(JSON.parse(fs.readFileSync(new URL('../../docs/reference/bedrock-bds-refs.v1.json', import.meta.url), 'utf8')).biomes_bedrock || []).map((n) => NOMS_BIOMES.bedrock_to_java[n] || n), ...Object.keys(NOMS_BIOMES.java_vers_bedrock_supplementaires)]);
/** Audit r114 (I9) : même générateur d'Overworld dans l'autre édition (type ; monde plat : mêmes couches, même biome). */
export function generateurAller(srcEd, exp, cible) {
  if (!cible) return r(FAIL, 'world.generator', { observed: 'absent' });
  if (exp.type !== cible.type) return r(FAIL, 'world.generator.type', { attendu: exp.type, observed: cible.type, ...(cible.couches ? { couches: cible.couches } : {}) });
  if (exp.type === 'noise') {
    if (cible.reglages !== 'minecraft:overworld') return r(FAIL, 'world.generator.noise', { observed: cible.reglages });
    // Mission 13/12 (M08) : la SOURCE DE BIOMES et les paramètres comptent, pas seulement la classe `noise` — un biome désertique unique
    // n'est pas le générateur standard. Java → Bedrock : une source non standard n'a pas de porteur Bedrock (incompatibilité) ; Bedrock →
    // Java : la sortie doit être la définition standard (prouvée par sa forme), sinon écart ; forme non établie : non évalué.
    if (srcEd === 'java' && exp.standard === false) return r(NOT_APPLICABLE, 'world.generator.noise.java-non-standard-generator-without-bedrock-counterpart', { attendu: exp.brut ? cap(String(exp.brut), 200) : null });
    if (srcEd === 'bedrock' && cible.standard === false) return r(FAIL, 'world.generator.noise.non-standard', { observed: cap(String(cible.brut || ''), 300), portee: 'génération future des chunks non encore générés' });
    if (srcEd === 'bedrock' && cible.standard !== true) return notEvaluated('target-generator-standardness-not-established', { observed: cap(String(cible.brut || ''), 200) });
    return r(PASS, 'world.generator.noise');
  }
  if (!exp.couches || !cible.couches) return notEvaluated('flat-layers-unreadable', { cote: !exp.couches ? 'source' : 'sortie' });
  const memeBloc = (a, b) => a === b || (equivalents('block', srcEd, a).targets || []).includes(b);
  const couches = exp.couches.length === cible.couches.length && exp.couches.every((c, i) => c.hauteur === cible.couches[i].hauteur && memeBloc(c.bloc, cible.couches[i].bloc));
  return couches ? r(PASS, 'world.generator.flat', { couches: exp.couches.length }) : r(FAIL, 'world.generator.flat', { attendu: { couches: exp.couches }, observed: { couches: cible.couches } });
}
/**
 * Rapport F/G (G15) : biome d'un monde plat, jugé À PART des couches. Nom Java ↔ numéro Bedrock par la table validée ; biome Java sans
 * équivalent Bedrock (the_void) : incompatibilité ; numéro ou nom absent : non évalué (avant : PASS avec une simple mention).
 */
export function generateurBiomeAller(srcEd, exp, cible) {
  if (!cible || cible.type !== 'flat') return notEvaluated('target-generator-type-judged-by-value');
  const ids = biomesGeyser().versId || {};
  const [nomJ, idB] = srcEd === 'java' ? [exp.biome, cible.biome] : [cible.biome, exp.biome];
  if (srcEd === 'java' && nomJ && !BIOMES_AVEC_EQUIVALENT.has(String(nomJ))) return r(NOT_APPLICABLE, 'world.generator.flat-biome.java-biome-without-bedrock-counterpart', { attendu: nomJ, observed: idB });
  if (nomJ === null || nomJ === undefined || idB === null || idB === undefined || ids[String(nomJ)] === undefined) return notEvaluated('flat-biome-without-proven-counterpart', { source: exp.biome ?? null, observed: cible.biome ?? null });
  return Number(ids[String(nomJ)]) === Number(idB) ? r(PASS, 'world.generator.flat-biome') : r(FAIL, 'world.generator.flat-biome', { attendu: exp.biome, observed: cible.biome });
}

/** R128-77 (relevé brut des réglages, J01–J05) : `generate_structures` changé au retour Java — villages et autres structures (dés)activés dans tout nouveau chunk. */
export function avecStructures(v, dim, src, dst) {
  if (dim !== 'minecraft:overworld' || src === undefined || dst === undefined || src === dst) return v;
  const e = { generate_structures: { attendu: src, observed: dst } };
  return v.evaluated && v.status === PASS ? r(PARTIAL, 'world.generator.roundtrip.structures', { differing_keys: ['generate_structures'], ...e }) : { ...v, evidence: { ...v.evidence, ...e } };
}
/**
 * Audit r114 (I9) : générateur au RETOUR (même édition). Java : le composé `generator` revient identique. Bedrock : même type ;
 * monde plat : mêmes couches (bloc, hauteur), même biome, même version de monde — l'ÉCRITURE du texte `FlatWorldLayers` (ordre
 * des clés, espaces, `preset_id`) n'est pas jugée. Couches illisibles, ou couche écrite sous un nom de bloc que le registre
 * actuel n'a pas (ancien nom : équivalence non prouvée hors du jeu) : non évalué, jamais deviné.
 */
const trie = (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x);
export function generateurRetour(edition, exp, cible, dim = 'minecraft:overworld') {
  // (G14) Nether ou End absents des réglages de la sortie : effet du jeu non mesuré (l'Overworld, lui, est obligatoire)
  if (!cible) return dim === 'minecraft:overworld' ? r(FAIL, 'world.generator.roundtrip', { observed: 'absent' }) : notEvaluated('dimension-absent-from-target-generator-settings', { dim });
  // (G13) égalité de deux textes ≠ validité : un réglage plat illisible ne prouve aucune conformité fonctionnelle.
  if (exp.type === 'flat' && cible.type === 'flat' && (!exp.couches || !cible.couches)) return notEvaluated('flat-layers-unreadable', { texte_identique: cible.brut === exp.brut, cote: !exp.couches ? 'source' : 'sortie' });
  if (cible.brut === exp.brut) return r(PASS, 'world.generator.roundtrip');
  // même définition standard de la dimension, écrite avec une clé que le codec du jeu ne lit pas (ancienne graine `seed` dans le générateur,
  // sortie Chunker J05) : le même générateur.
  if (edition === 'java' && exp.standard && cible.standard) return r(PASS, 'world.generator.roundtrip.same-standard-definition');
  // (A15) registre antérieur au 09/12 : `brut` = générateur seul (sans type de dimension) — comparé au générateur de la sortie,
  // le type de dimension est dit non jugé (jamais un faux écart de format).
  if (edition === 'java' && typeof exp.brut === 'string' && !exp.brut.startsWith('{"generator"')) {
    let g = null; try { g = JSON.stringify(JSON.parse(cible.brut).generator ?? null, trie); } catch { g = null; }
    if (g !== null && g === exp.brut) return r(PASS, 'world.generator.roundtrip', { type_dimension_non_juge: 'registre antérieur au contre-audit (générateur seul)' });
  }
  const vu = { type: cible.type, reglages: cible.reglages, couches: cible.couches, biome: cible.biome };
  if (edition === 'java' || exp.type !== cible.type) return r(FAIL, 'world.generator.roundtrip', { observed: vu });
  if (exp.type !== 'flat') return r(PASS, 'world.generator.roundtrip.same-type');
  if (!exp.couches || !cible.couches) return notEvaluated('flat-layers-unreadable', { observed: vu });
  const reg = bedrockRegistry();
  if (cible.couches.some((c) => !reg.blocks.has(c.bloc))) return notEvaluated('flat-layer-under-a-block-name-not-in-current-registry', { observed: vu });
  const memes = exp.couches.length === cible.couches.length && exp.couches.every((c, i) => c.bloc === cible.couches[i].bloc && c.hauteur === cible.couches[i].hauteur);
  const ok = memes && String(exp.biome) === String(cible.biome) && (exp.version_monde ?? null) === (cible.version_monde ?? null);
  return ok ? r(PASS, 'world.generator.roundtrip.same-layers', { note: 'texte FlatWorldLayers écrit autrement, mêmes couches' }) : r(FAIL, 'world.generator.roundtrip', { attendu: { couches: exp.couches, biome: exp.biome, version_monde: exp.version_monde }, observed: { ...vu, version_monde: cible.version_monde } });
}

/**
 * Audit r114 (C13) : packs de données au retour, pack par pack. Pack de la source absent ou au contenu changé = perte (FAIL /
 * PARTIAL). Pack que la source n'avait pas, tous les siens étant intacts = AJOUT du convertisseur : compté, classé secondaire
 * (comme la copie de secours de la règle 84) — il ne retire rien au monde, mais il s'exécute.
 */
// Contre-audit r114 (A16) : un pack ajouté est jugé selon son EFFET démontrable (effetPack) — vide ou contenu propre sans
// branchement : écart secondaire (auxiliaire, aucun effet démontré) ; surcharge du jeu, fonctions de chargement / tick, nouvelle
// dimension : écart fonctionnel, classé par la table (avant : tout pack ajouté était automatiquement mineur).
const EFFET_SECONDAIRE = new Set(['vide', 'contenu-propre', 'désactivé', 'remise']); // (R128-90) remise : les valeurs posées sont jugées par leurs propres sujets
export function packsAjoutes(ajoutes, b, regle) {
  const effets = Object.fromEntries(ajoutes.map((n) => [n, b[n]?.actif === false ? 'désactivé' : b[n]?.effet ?? 'inconnu']));
  // (R125-G1) pack à cibles dont aucune entité de la sortie ne porte le filtre : son seul effet visible est un objectif factice — secondaire
  const secondaire = ajoutes.every((n) => EFFET_SECONDAIRE.has(effets[n]) || (effets[n] === 'execute-cible' && b[n]?.cibles_touchees === 0));
  return r(PARTIAL, regle, { packs_ajoutes: ajoutes, effets, ...valeursDe(ajoutes.map((n) => [n, null, b[n] ?? null])), ...(secondaire ? { minor_only: true, note: 'pack ajouté sans effet démontré (vide ou contenu propre non branché)' } : { note: 'pack ajouté qui change le jeu (surcharge, exécution ou dimension)' }) });
}
export function packsRetour(attendu, obtenu) {
  const a = JSON.parse(attendu || '{}'); let b = {}; try { b = JSON.parse(obtenu || '{}'); } catch { b = {}; }
  const manquants = Object.keys(a).filter((n) => !b[n]), modifies = Object.keys(a).filter((n) => b[n] && b[n].sha1 !== a[n].sha1), ajoutes = Object.keys(b).filter((n) => !a[n]);
  if (!manquants.length && !modifies.length && !ajoutes.length) return r(PASS, 'world.datapack_files.roundtrip');
  if (!manquants.length && !modifies.length) return packsAjoutes(ajoutes, b, 'world.datapack_files.roundtrip.added-pack');
  return r(manquants.length + modifies.length >= Object.keys(a).length ? FAIL : PARTIAL, 'world.datapack_files.roundtrip', { packs_manquants: manquants, packs_modifies: modifies, ...(ajoutes.length ? { packs_ajoutes: ajoutes } : {}), ...valeursDe([...manquants.map((n) => [n, a[n], null]), ...modifies.map((n) => [n, a[n], b[n]]), ...ajoutes.map((n) => [n, null, b[n]])]) }); // (R119, R115-17) valeurs des différences, mode banc seulement
}

/**
 * Audit r114 (I12) : simulation AJOUTÉE — chunks que la sortie garde chargés et que la source ne demandait pas. Avant, couvrir
 * les chunks forcés suffisait : 1 chunk forcé devenu 100 était « adapté ». Java → Bedrock : une zone de tick est un rectangle
 * (10 zones au plus) ; tout chunk tenu chargé HORS de la boîte englobante des chunks forcés de la dimension est un ajout (à
 * l'intérieur de la boîte : agrandissement imposé par la forme, noté sans être compté). Bedrock → Java et retours : tout chunk
 * chargé hors de ceux de la source.
 */
// Contre-audit r114 (A12) : la boîte englobante n'est plus admise d'office. Bedrock garde au plus 10 zones de tick (rectangles) :
// avec 10 chunks forcés ou moins, chacun tient dans sa propre zone — aucun ajout n'est nécessaire. Rapport F/G (G18) : au-delà, la fusion
// gloutonne en 10 rectangles est une solution RÉALISABLE, donc une borne SUPÉRIEURE de l'ajout nécessaire — pas un minimum prouvé. Quatre
// cas distincts : aucun ajout ; ajout ÉVITABLE (10 chunks ou moins, hors de la boîte englobante, ou au-delà de la borne : une meilleure
// solution est connue) ; ajout INDÉTERMINÉ (jusqu'à la borne : nécessité non démontrée — non évalué, avant : admis) ; recouvrement exact.
export const ZONES_BEDROCK_MAX = 10;
export function ajoutMinimalEstime(chunks, max = ZONES_BEDROCK_MAX) {
  let rects = chunks.map(([x, z]) => [x, z, x, z]);
  const aire = (r2) => (r2[2] - r2[0] + 1) * (r2[3] - r2[1] + 1);
  while (rects.length > max) {
    let best = null;
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const u = [Math.min(rects[i][0], rects[j][0]), Math.min(rects[i][1], rects[j][1]), Math.max(rects[i][2], rects[j][2]), Math.max(rects[i][3], rects[j][3])];
      const cout = aire(u) - aire(rects[i]) - aire(rects[j]);
      if (!best || cout < best[0]) best = [cout, i, j, u];
    }
    rects = rects.filter((_, k) => k !== best[1] && k !== best[2]); rects.push(best[3]);
  }
  const couverts = new Set(); for (const r2 of rects) for (let x = r2[0]; x <= r2[2]; x++) for (let z = r2[1]; z <= r2[3]; z++) couverts.add(`${x},${z}`);
  return couverts.size - new Set(chunks.map((c) => c.join(','))).size;
}
export function simulationAjoutee(src, tf, level) {
  const cle = (c) => c.join(',');
  const parDim = {}; let total = 0; let dansBoite = 0; const ex = collecteur(6); // (R117) extrait attesté / empreinté
  const cibles = {}; // dim -> Set de chunks tenus chargés par la sortie
  for (const [d, l] of Object.entries(tf.forced || {})) for (const c of l) (cibles[d] ||= new Set()).add(cle(c));
  for (const t of tf.ticking || []) for (const c of chunksOfArea(t)) (cibles[t.dim] ||= new Set()).add(cle(c));
  for (const [d, set] of Object.entries(cibles)) {
    const voulus = new Set(); let boite = null;
    for (const c of src.forced?.[d] || []) { voulus.add(cle(c)); boite = boite ? [Math.min(boite[0], c[0]), Math.min(boite[1], c[1]), Math.max(boite[2], c[0]), Math.max(boite[3], c[1])] : [c[0], c[1], c[0], c[1]]; }
    for (const t of (src.ticking || []).filter((x) => x.dim === d)) for (const c of chunksOfArea(t)) voulus.add(cle(c));
    // ajout admis seulement quand la sortie est en zones de tick (Bedrock) et la source en chunks forcés (Java), et seulement à
    // hauteur de l'ajout inévitable estimé, dans la boîte englobante
    const borne = src.forced && (tf.ticking || []).length > 0 ? ajoutMinimalEstime(src.forced[d] || []) : 0;
    let horsVoulus = 0, dans = 0;
    for (const k of set) {
      if (voulus.has(k)) continue;
      const [x, z] = k.split(',').map(Number);
      horsVoulus++;
      if (boite && x >= boite[0] && z >= boite[1] && x <= boite[2] && z <= boite[3]) dans++;
      else { total++; parDim[d] = (parDim[d] || 0) + 1; ex.add(`${d.replace('minecraft:', '')} ${k}`); }
    }
    const admis = Math.min(dans, borne); dansBoite += admis;
    if (dans > admis) { total += dans - admis; parDim[d] = (parDim[d] || 0) + dans - admis; ex.add(`${d.replace('minecraft:', '')} ${dans - admis} chunk(s) dans la boîte au-delà d'une solution connue (${borne})`); }
    void horsVoulus;
  }
  const ind = dansBoite ? { not_judged: dansBoite, necessite_non_demontree: dansBoite } : {};
  // Mission 13/12 (H11) : zones ou chunks forcés NON DÉCODÉS — de la sortie : simulation inconnue (jamais « aucun ajout ») ; de la source :
  // un chunk de la sortie peut être celui d'une zone source illisible (ajout non certain). Un écart prouvé ailleurs reste un écart.
  // R115-02 : l'inconnue garde son PÉRIMÈTRE — chunks forcés illisibles : la dimension du fichier ; zone Bedrock illisible : dimension inconnue, donc
  // toutes. Un ajout certain dans une autre dimension reste un écart (avant : Nether illisible à la source = ajout de l'Overworld non évalué).
  const illS = Number(src.ticking_illisibles || 0) + (src.forced_illisibles?.length || 0), illT = Number(tf.ticking_illisibles || 0) + (tf.forced_illisibles?.length || 0);
  if (illS || illT) {
    const douteuse = (d) => !!src.ticking_illisibles || !!src.forced_illisibles?.includes(d);
    const certains = Object.fromEntries(Object.entries(parDim).filter(([d]) => !douteuse(d))), n = Object.values(certains).reduce((a, b) => a + b, 0);
    const nj = { ...ind, not_judged: (ind.not_judged || 0) + (total - n) + illS + illT, enregistrements_illisibles: { source: illS, sortie: illT }, ...(total - n ? { chunks_en_plus_non_certains: total - n } : {}) };
    return n ? r(FAIL, `world.simulation_ajoutee.${level}`, { chunks_en_plus: n, evitables: n, par_dimension: certains, sample: [...ex], ...ex.attestation(), ...nj }) : notEvaluated('simulation-records-unreadable', nj);
  }
  if (total) return r(FAIL, `world.simulation_ajoutee.${level}`, { chunks_en_plus: total, evitables: total, par_dimension: parDim, sample: [...ex], ...ex.attestation(), ...ind });
  return dansBoite ? notEvaluated('added-simulation-necessity-not-proven', ind) : r(PASS, `world.simulation_ajoutee.${level}`);
}

export async function prepare(ctx) {
  // R128-77 : le registre ne porte pas `generate_structures` ; relu dans la source Java pour juger le retour
  if (ctx.sourceEdition === 'java' && ctx.roundtrip?.world) { const w = await mondeSource(ctx); ctx._structuresSource = w ? (await generateur('java', w)).structures : undefined; }
  for (const level of ['direct', 'roundtrip']) {
    const v = ctx[level];
    if (!v?.world) continue;
    v._worldFacts = v.edition === 'java' ? await javaWorldFacts(v.world) : bedrockWorldFacts(v.world);
    v._worldFacts.generateur = await generateur(v.edition, v.world);
  }
}

export async function evaluate(subject, ctx) {
  const k = subject.locator.key;
  if (k === 'opens_in_reference_game') {
    const spec = subject.aspects.opens;
    const opens = (view, code) => {
      if (!view) return notEvaluated(REASON.NO_ROUNDTRIP);
      if (code.startsWith('NE:')) return notEvaluated(code.slice(3));
      const n = view.normalize;
      // Audit r114 (C17, I11) : ce contrôle est la migration de fichiers et le DataFixer de Mojang, PAS un chargement complet par
      // le jeu ; une unité (chunk, fichier) que le DataFixer n'a pas pu lire ou mettre à jour est ÉCARTÉE du monde normalisé —
      // comptée ici (PARTIAL), jamais passée sous silence derrière « world_opens: true ».
      const errs = n?.errors?.length || 0;
      if (view.opens && errs) return r(PARTIAL, 'world.opens.java-file-fix-accepted-with-unreadable-units', { file_fix: n?.file_fix, unites_ecartees: errs, exemples: cap(n.errors, 5), portee: 'migration de fichiers + DataFixer (pas un chargement en jeu)' });
      return view.opens ? r(PASS, 'world.opens.java-file-fix-accepted', { file_fix: n?.file_fix, data_version_before: n?.level_data_version_before, portee: 'migration de fichiers + DataFixer (pas un chargement en jeu)' })
        : r(FAIL, 'world.opens.java-file-fix-refused', { error: n?.error });
    };
    return { opens: { direct: notEvaluated(spec.direct.slice(3)), behavior: opens(ctx.direct, spec.behavior), roundtrip: opens(ctx.roundtrip, spec.roundtrip) } };
  }
  if (k === 'artefacts_ajoutes') {
    const juge = async (level) => {
      const v = ctx[level];
      if (!v) return notEvaluated(REASON.NO_ROUNDTRIP);
      if (!v.world) return r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
      const a = await artefactsRecuperation(ctx, level);
      return !a.liste.length ? r(PASS, `world.artefacts.${level}`) : r(FAIL, `world.artefacts.${level}`, { copie_de_secours: true, blocs: a.liste.length, piles_en_double: a.liste.reduce((n, x) => n + (x.piles_en_double || 0), 0), liste: cap(a.liste, 12) });
    };
    return { artefacts: { direct: await juge('direct'), roundtrip: await juge('roundtrip') } };
  }
  if (k === 'formats_plantage') {
    const un = (v) => {
      if (!v) return notEvaluated(REASON.NO_ROUNDTRIP);
      if (!v.world) return r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
      if (v.edition !== 'bedrock') return r(NOT_APPLICABLE, 'world.crash.java-target-read-by-mojang-code');
      const l = v.world.formatsPlantage?.() || [];
      return l.length ? r(FAIL, 'world.crash.bedrock-format-measured-to-crash', { incident: 'plantage du serveur officiel au chargement du chunk', mesure: 'BDS 1.26.66.1', count: l.length, sample: cap(l, 8), ...(l.length <= 8 || cap(l, 8).length === l.length ? { sample_complet: true } : {}) }) : r(PASS, 'world.crash.none', { portee: 'seul format dont le plantage est mesuré : 7 bits par cellule' });
    };
    return { crash: { direct: un(ctx.direct), roundtrip: un(ctx.roundtrip) } };
  }
  if (k.startsWith('etat:')) { // R126
    const un = async (level) => { const c = subject.aspects.value[level]; return c.startsWith('NE:') ? notEvaluated(c.slice(3)) : c.startsWith('NA:') ? r(NOT_APPLICABLE, `world.${c.slice(3)}`) : jugerEtat(subject, ctx[level], level, ctx[level]?._worldFacts?.gamerules); };
    return { value: { direct: await un('direct'), roundtrip: await un('roundtrip') } };
  }
  if (k === 'simulation_ajoutee') {
    const un = (level) => {
      const v = ctx[level];
      if (!v) return notEvaluated(REASON.NO_ROUNDTRIP);
      if (!v.world) return r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
      return simulationAjoutee(subject.expected.value, v._worldFacts, level);
    };
    return { value: { direct: un('direct'), roundtrip: un('roundtrip') } };
  }
  const spec = subject.aspects.value;
  const exp = subject.expected;
  const d = ctx.direct, rt = ctx.roundtrip;
  let dr;
  const biome = () => (subject.aspects.biome ? { biome: { direct: !d.world ? r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN }) : generateurBiomeAller(ctx.sourceEdition, exp.value, d._worldFacts.generateur?.dims?.['minecraft:overworld']), roundtrip: notEvaluated(rt ? 'flat-biome-judged-by-value-in-roundtrip' : REASON.NO_ROUNDTRIP) } } : {});
  if (!d.world) dr = r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
  else if (spec.direct === 'NE:gamerule-different-unit') dr = faitIllisible(d._worldFacts, k) ? notEvaluated('target-record-unreadable') : regleArretee(k.slice(9), exp.value, d._worldFacts.gamerules || {}, d.edition);
  else if (spec.direct.startsWith('NE:')) dr = notEvaluated(spec.direct.slice(3));
  else if (spec.direct.startsWith('NA:')) dr = r(NOT_APPLICABLE, `world.${spec.direct.slice(3)}`);
  else {
    const tf = d._worldFacts;
    if ((spec.direct.startsWith('MAP:') || spec.direct.startsWith('GAMERULE:')) && faitIllisible(tf, k)) dr = notEvaluated('target-record-unreadable');
    else if (spec.direct === 'GENERATOR' && tf.generateur?.illisible) dr = notEvaluated('target-record-unreadable');
    else if (spec.direct.startsWith('MAP:')) dr = directValue(k, exp, ctx.sourceEdition, tf);
    else if (spec.direct.startsWith('GAMERULE:')) {
      const t = spec.direct.slice(9);
      const got = tf.gamerules[t];
      // MCCB 2026-12 (C-1) : une règle absente d'un level.dat Bedrock vaut sa valeur par défaut, relevée sur un monde neuf
      // du serveur officiel (docs/reference/bedrock-bds-refs.v1.json) — comme l'absence côté Java (règle 45).
      const dflt = d.edition === 'bedrock' ? DEFAUTS_BEDROCK[t] : undefined;
      const lu = got ?? dflt;
      dr = lu === undefined ? r(FAIL, 'world.gamerule', { observed: 'absent' }) : lu === exp.value ? r(PASS, 'world.gamerule', got === undefined ? { read_as_default: dflt } : {}) : r(FAIL, 'world.gamerule', { observed: got ?? `absent (défaut ${dflt})` });
    } else if (spec.direct === 'NONE_ADDED' && k === 'packs_ajoutes') {
      let b = {}; try { b = JSON.parse(tf.java_only?.datapack_files || '{}'); } catch { b = {}; }
      // R128-95 : vers Java, le compte du joueur est inconnu du convertisseur (protocole : aucun compte donné). Un pack qui ne fait que rendre au joueur les animaux de l'hôte
      // répare ce que le format ne peut pas dire : fidèle. Au retour, le vrai propriétaire est dans la source : règle inchangée (packsRetour).
      const tous = d.edition === 'java' ? Object.keys(b) : [], rendus = tous.filter((n) => b[n].rend_a_l_hote === true), ajoutes = tous.filter((n) => !rendus.includes(n));
      dr = ajoutes.length ? packsAjoutes(ajoutes, b, 'world.packs_ajoutes.direct') : r(PASS, 'world.packs_ajoutes.direct', rendus.length ? { packs_admis: rendus, note: 'rend au joueur les animaux apprivoisés de l’hôte ; en multijoueur, le premier joueur proche les reçoit' } : {});
    } else if (spec.direct === 'GENERATOR') dr = generateurAller(ctx.sourceEdition, exp.value, tf.generateur?.dims?.['minecraft:overworld']);
    else if (spec.direct === 'FORCED_TO_TICKING') {
      const covered = new Set();
      for (const t of tf.ticking.filter((x) => x.dim === subject.locator.dim)) for (const c of chunksOfArea(t)) covered.add(c.join(','));
      const hit = exp.value.filter((c) => covered.has(c.join(','))).length;
      // (R115-01) zone de la sortie non décodée : les chunks non couverts le sont peut-être par elle
      if (hit < exp.value.length && tf.ticking_illisibles) dr = notEvaluated('target-record-unreadable', { judged: hit, not_judged: exp.value.length - hit });
      else dr = r(hit === exp.value.length ? ADAPTED : hit ? PARTIAL : FAIL, 'world.forced_chunks.as-ticking-areas', { covered: hit, forced: exp.value.length });
    } else if (spec.direct === 'TICKING_TO_FORCED') {
      const forced = new Set((tf.forced?.[exp.value.dim] || []).map((c) => c.join(',')));
      const need = chunksOfArea(exp.value);
      const hit = need.filter((c) => forced.has(c.join(','))).length;
      if (hit < need.length && tf.forced_illisibles?.includes(exp.value.dim)) dr = notEvaluated('target-record-unreadable', { judged: hit, not_judged: need.length - hit });
      else dr = r(hit === need.length ? ADAPTED : hit ? PARTIAL : FAIL, 'world.ticking_area.as-forced-chunks', { covered: hit, chunks: need.length });
    } else dr = notEvaluated('unknown-world-spec');
  }
  let rr;
  if (!rt) rr = notEvaluated(REASON.NO_ROUNDTRIP);
  else if (!rt.world) rr = r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
  else if (String(spec.roundtrip || '').startsWith('NE:')) rr = notEvaluated(spec.roundtrip.slice(3));
  else {
    const tf = rt._worldFacts;
    let got;
    // R115-01 : fait, chunks forcés ou zone de la sortie portés par une donnée non décodée — inconnus, ni absents ni perdus
    if (faitIllisible(tf, k) || (k === 'generator' && tf.generateur?.illisible) || (k === 'forced_chunks' && tf.forced_illisibles?.includes(subject.locator.dim)) || (k === 'ticking_area' && tf.ticking_illisibles && !(tf.ticking || []).some((t) => t.name === subject.locator.name))) return { value: { direct: dr, roundtrip: notEvaluated('target-record-unreadable') }, ...biome() };
    if (k.startsWith('gamerule:')) got = tf.gamerules[k.slice(9)] ?? (rt.edition === 'bedrock' ? DEFAUTS_BEDROCK[k.slice(9)] : undefined);
    else if (k === 'java_only:datapack_files') return { value: { direct: dr, roundtrip: packsRetour(exp.value, tf.java_only?.datapack_files) } };
    else if (k === 'donnees_sauvegardees_ajoutees') {
      const vus = Object.keys(tf.java_only || {}).filter((x) => x.startsWith('saved:')); const att = new Set(exp.value || []);
      const nouveaux = vus.filter((x) => !att.has(x)).sort(), plus = nouveaux.filter((x) => tf.java_only[x] !== ILLISIBLE), ill = nouveaux.length - plus.length;
      const nj = ill ? { not_judged: ill, fichiers_non_decodes: cap(nouveaux.filter((x) => !plus.includes(x)), 12) } : {}; // (R115-01) contenu inconnu (peut-être vide) : ni ajout certain, ni « rien »
      return { value: { direct: dr, roundtrip: plus.length ? r(FAIL, 'world.donnees_sauvegardees_ajoutees.roundtrip', { ajoutees: cap(plus, 12), count: plus.length, ...nj }) : ill ? notEvaluated('saved-data-unreadable', { cote: 'sortie', ...nj }) : r(PASS, 'world.donnees_sauvegardees_ajoutees.roundtrip') } };
    }
    else if (k === 'categories_java_ajoutees') return { value: { direct: dr, roundtrip: categoriesAjoutees(exp.value, tf) } };
    else if (k.startsWith('java_only:')) got = tf.java_only?.[k.slice(10)];
    else if (k === 'world_border') got = tf.borders?.[subject.locator.dim];
    else if (k === 'forced_chunks') got = tf.forced?.[subject.locator.dim];
    else if (k === 'ticking_area') got = (tf.ticking || []).find((t) => t.name === subject.locator.name);
    else if (k === 'generator') return { value: { direct: dr, roundtrip: avecStructures(generateurRetour(rt.edition, exp.value, tf.generateur?.dims?.[subject.locator.dim], subject.locator.dim), subject.locator.dim, ctx._structuresSource, tf.generateur?.structures) }, ...biome() };
    else got = tf[k];
    // Contre-audit r114 (A17) : deux lectures ÉCHOUÉES ne prouvent aucune égalité (avant : « illisible » === « illisible » → PASS).
    if (exp.value === ILLISIBLE || got === ILLISIBLE) return { value: { direct: dr, roundtrip: notEvaluated('saved-data-unreadable', { cote: exp.value === ILLISIBLE ? 'source' : 'sortie' }) } };
    // Mission 13/12 (M06) : donnée absente d'un côté et, de l'autre, égale à la valeur NEUVE que le jeu crée sans fichier (mesurée : java-
    // preuves-fg-26.3.txt § 6 — séquences aléatoires, bordure, marchand ; catégories d'éléments sans élément) = même état ; rien d'autre.
    const neutre = (v) => v === undefined || (k === 'world_border' ? bordureDuJeu(v) : k === 'java_only:wandering_trader' ? v === '{}' : CATEGORIES_ELEMENTS[k.slice(10)] && k.startsWith('java_only:') ? elementsDe(k.slice(10), v) === 0 : false);
    if (JSON.stringify(got) !== JSON.stringify(exp.value) && (got === undefined || exp.value === undefined) && neutre(got) && neutre(exp.value)) return { value: { direct: dr, roundtrip: r(PASS, `world.${k.split(':')[0]}.roundtrip.native-default`, { note: 'absente d’un côté, valeur neuve du jeu de l’autre (mesurée)', observed: got === undefined ? 'absent' : cap(String(got), 120) }) }, ...biome() };
    // R125-P6 (audit de la notation du 20/12, P-6) : marchand ambulant — `spawn_delay` est un COMPTE À REBOURS (ticks avant la prochaine tentative ;
    // WanderingTraderSpawner, jar 26.3) ; `spawn_chance` absent = 25 (défaut du codec). Seul le délai diffère → écart TRANSITOIRE (le marchand vient plus tôt
    // ou plus tard) ; une autre chance d'apparition reste un écart de sa classe.
    if (k === 'java_only:wandering_trader') { const m = verdictMarchand(exp.value, got ?? '{}'); /* (R128-78) fichier absent = réglages neufs du jeu */ if (m) return { value: { direct: dr, roundtrip: m }, ...biome() }; }
    if (k === 'world_border' && got !== exp.value && memeBordure(exp.value, got)) return { value: { direct: dr, roundtrip: r(PASS, 'world.world_border.roundtrip.same-effective-border', { note: 'le jeu plafonne la bordure à ±29 999 984 : même bordure', observed: cap(String(got), 300) }) }, ...biome() }; // (R127-16)
    if (k === 'level_name' && nomDuBanc(got, exp.value)) return { value: { direct: dr, roundtrip: notEvaluated('name-typed-by-the-benchmark-operator', { observed: got }) }, ...biome() };
    // (R128) même règle qu'à l'aller : Y 32767 = « hauteur cherchée par le jeu » ; le nombre écrit à sa place par un passage en Java n'est pas un déplacement
    if (k === 'spawn' && rt.edition === 'bedrock' && got?.pos && exp.value?.pos && got.dim === exp.value.dim && got.pos[0] === exp.value.pos[0] && got.pos[2] === exp.value.pos[2] && got.pos[1] !== exp.value.pos[1] && [got.pos[1], exp.value.pos[1]].some((y) => Number(y) === 32767)) return { value: { direct: dr, roundtrip: notEvaluated('world-spawn-height-searched-by-bedrock-game', { observed_y: got.pos[1], attendu_y: exp.value.pos[1] }) }, ...biome() };
    const same = JSON.stringify(got) === JSON.stringify(exp.value);
    rr = same ? r(PASS, `world.${k.split(':')[0]}.roundtrip`) : r(FAIL, `world.${k.split(':')[0]}.roundtrip`, { observed: got === undefined ? 'absent' : (typeof got === 'string' ? cap(got, 300) : got) });
  }
  return { value: { direct: dr, roundtrip: rr }, ...biome() };
}
