// Family "entity": mobs, vehicles, armor stands, projectiles, items on the ground…
// docs/fixture-rules.md §3.4
import { nomObjetLu } from '../lib/noms-objets-bedrock.mjs';
import { cap, valeursDe } from '../lib/preuve.mjs';
import { enregistrementUnique, etatInconnu, NON_CHARGES } from '../lib/bedrock/world.mjs';
import { equivalents } from '../lib/identity.mjs';
import { r, notEvaluated, PASS, ADAPTED, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { readBlock, lectureImpossible } from './block.mjs';
import { keyClasses } from './block_entity.mjs';
import { isLegacyBedrockItem, LEGACY_ITEM } from './item_stack.mjs';
import { javaRegistry, bedrockRegistry } from '../lib/registry.mjs';
import { gameRead, gameReadMap, withoutDerivedItemBlock } from '../lib/nbt.mjs';
import { retirerDefautsRelus } from '../lib/defauts-relus.mjs';
import { compareByPosition, expectedSlot, positionalInventory, crossEditionSlot, itemDiff, technicalOnly, CONTENU_PILE } from '../lib/slots.mjs';
import { tradeOffers, vieMaxJava } from '../lib/facts.mjs';
import { crossData, etatBlocJava, plainOf, tableEchanges } from '../lib/cross-data.mjs';
import { faceCadre } from '../lib/face-cadre.mjs';
import { detailsDe, aDetailJugeable, verdictDetailsTenus, verdictDetails, preuveNonJuges, ecartsDetails, comparerDetail, detailsAjoutes, ajoutsIncertains, parties } from '../lib/details-objet.mjs';
import { keyDetails } from '../lib/key-detail.mjs';
import { openSource } from '../lib/open.mjs';
import { tablesCartes } from '../lib/cartes.mjs';
import { plain } from '../lib/nbt.mjs';
import { clesPrivees, cleInconnueDuJeu } from '../lib/cles-du-jeu.mjs';
import { unites } from '../lib/unites.mjs';
import { affectation, affectationCanonique, appariementMaximal } from '../lib/appariement.mjs';
import { entitesDesPacks, porteursDeTexte } from '../lib/texte-flottant.mjs';
const porteCarte = (sem) => /map_id|map_uuid/.test(String(sem ?? ''));

export const MATCH_RADIUS = { direct: 2.0, roundtrip: 0.75 };
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const REFS_BDS = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/bedrock-bds-refs.v1.json', import.meta.url)), 'utf8'));
const SANTE_BDS = REFS_BDS.sante_par_defaut;
// MCCB 2026-12 (A-9) : poses officielles du porte-armure Bedrock (pack de ressources du jeu : pose_index → angles des
// os, même convention que Java — la pose 0 a les angles Java par défaut). Java : `Pose` (parties absentes = défauts).
const POSES_B = REFS_BDS.porte_armure_poses || null;
const OS = [['Head', 'head'], ['Body', 'body'], ['LeftArm', 'leftarm'], ['RightArm', 'rightarm'], ['LeftLeg', 'leftleg'], ['RightLeg', 'rightleg']];
const POSE_J_DEFAUT = { Head: [0, 0, 0], Body: [0, 0, 0], LeftArm: [-10, 0, -10], RightArm: [-15, 0, 10], LeftLeg: [-1, 0, -1], RightLeg: [1, 0, 1] };
const ecartAngle = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const distancePose = (pj, pb) => OS.reduce((t, [j, b]) => t + [0, 1, 2].reduce((u, i) => u + ecartAngle(Number(pj[j]?.[i] ?? POSE_J_DEFAUT[j][i]), Number(pb[b]?.[i] ?? 0)), 0), 0);
export function verifierPose(srcEd, e, g) {
  if (!POSES_B || !/armor_stand$/.test(String(e?.id))) return [];
  const sem = (f, k) => { try { return JSON.parse(f?.sem?.[k] ?? 'null'); } catch { return null; } };
  if (srcEd === 'java') {
    const pj = sem(e, 'Pose') || {};
    const pbIdx = Number(sem(g, 'Pose')?.PoseIndex ?? 0);
    const d = Object.fromEntries(Object.entries(POSES_B).map(([n, p]) => [n, distancePose(pj, p)]));
    const meilleur = Math.min(...Object.values(d));
    const attendu = Object.keys(d).filter((n) => d[n] <= meilleur + 0.5).map(Number);
    return [{ k: 'Pose', sv: attendu, tv: pbIdx, ok: attendu.includes(pbIdx) }];
  }
  const idx = Number(sem(e, 'Pose')?.PoseIndex ?? 0); const preset = POSES_B[idx]; if (!preset) return [{ k: 'Pose', inconnu: true }];
  const pj = sem(g, 'Pose') || {};
  return [{ k: 'Pose', sv: idx, tv: OS.map(([j]) => pj[j] ?? POSE_J_DEFAUT[j]), ok: distancePose(pj, preset) <= 3 }];
}
export const POSITION_TOLERANCE = { direct: { horizontal: 0.5, vertical: 1.0 }, roundtrip: { horizontal: 0.01, vertical: 0.01 } };
export const HEALTH_TOLERANCE = { direct: 0.5, roundtrip: 0.001 };
// Java species that store a tamed state (Owner/Tame): the subclasses of TamableAnimal and
// AbstractHorse in the 26.3 jar (superclass chains read from the class files). A Bedrock
// "tamed" actor of any other species (e.g. happy_ghast) has nothing to map to in Java.
export const JAVA_TAMEABLE = new Set(['minecraft:wolf', 'minecraft:cat', 'minecraft:parrot', 'minecraft:nautilus', 'minecraft:zombie_nautilus',
  'minecraft:horse', 'minecraft:donkey', 'minecraft:mule', 'minecraft:llama', 'minecraft:trader_llama', 'minecraft:skeleton_horse', 'minecraft:zombie_horse',
  'minecraft:camel', 'minecraft:camel_husk']);

const RAISON_NON_CHARGE = { actorprefix_unlisted: 'bedrock-actor-not-referenced-by-any-chunk', legacy_0x32_ignore: 'bedrock-legacy-entity-record-ignored-by-the-game' };
const itemBrief = (it) => ({ id: it.id, count: it.count });
function brief(e) {
  const f = e.facts;
  return {
    id: f.id, uuid: f.uuid, pos: f.pos, custom_name: f.custom_name, tags: f.tags?.length ? f.tags : undefined, baby: f.baby, health: f.health,
    tamed: f.tamed, equipment: f.equipment.map((x) => ({ slot: x.slot, ...itemBrief(x.item), sem: x.item.snbt, semx: x.item.semantic })), inventory: f.inventory.map((x) => ({ slot: x.slot ?? null, ...itemBrief(x), sem: x.snbt, semx: x.semantic })),
    offers: f.offers, trade_tier: f.trade_tier, data: f.data, sem: f.sem, motion: f.motion, rotation: f.rotation, physique: f.physique, brain: f.brain, frame: f.frame,
  };
}

export async function enumerate(ctx) {
  const ents = await ctx.sourceView.entitiesIndex();
  const ed = ctx.source.edition;
  const subjects = [];
  const sorted = ents.slice().sort((a, b) => a.dim.localeCompare(b.dim) || String(a.facts.id).localeCompare(String(b.facts.id)) || a.facts.pos[0] - b.facts.pos[0] || a.facts.pos[2] - b.facts.pos[2] || a.facts.pos[1] - b.facts.pos[1]);
  for (const e of sorted) {
    const f = e.facts;
    if (!f.id) continue;
    const eq = equivalents('entity', ed, f.id);
    const na = eq.status === 'edition_only';
    const cross = eq.status === 'cross_family';
    const dx = (spec) => (na ? 'NA:edition-only' : cross ? `NE:cross-family-not-automated` : eq.status === 'unknown' ? `NE:${REASON.NO_IDENTITY_REFERENCE}` : spec);
    const aspects = {
      identity: { direct: na ? 'NA:edition-only' : cross ? `CROSS:${eq.targets[0]}` : eq.status === 'unknown' ? `NE:${REASON.NO_IDENTITY_REFERENCE}` : 'EQUIV', roundtrip: 'EQUAL' },
      position: { direct: dx('NEAR'), roundtrip: 'EXACT' },
    };
    if (f.custom_name !== undefined) aspects.custom_name = { direct: f.custom_name_dynamique && ed === 'java' ? 'NA:dynamic-text-without-bedrock-carrier' : dx('TEXT_EQUAL'), roundtrip: 'EQUAL' };
    if (f.baby === true) aspects.baby = { direct: dx('EQUAL'), roundtrip: 'EQUAL' };
    if (f.health !== undefined && !Number.isNaN(f.health)) aspects.health = { direct: dx('NEAR'), roundtrip: 'NEAR' };
    if (f.tamed === true) {
      const javaCanTame = ed === 'java' || (eq.targets || []).some((t) => JAVA_TAMEABLE.has(t));
      aspects.tamed = { direct: javaCanTame ? dx('EQUAL') : 'NA:java-species-stores-no-tamed-state', roundtrip: 'EQUAL' };
    }
    if (f.equipment.length) aspects.equipment = { direct: dx('EQUIV_SET'), roundtrip: 'EQUAL' };
    if (f.inventory.length) aspects.inventory = { direct: dx('EQUIV_MULTISET'), roundtrip: 'EQUAL' };
    if (f.offers?.length) aspects.trades = { direct: dx('EQUIV_OFFERS'), roundtrip: 'EQUAL' };
    // Révision 1.12 (audit 09/11/2026) : état et détails des échanges, à l'aller (voir aspectsEchanges).
    Object.assign(aspects, aspectsEchanges(ed, f.sem, aspects.trades?.direct));
    // Lot 1 (08/11/2026) : détails des objets portés ou tenus (enchantements, décorations d'armure…), à l'aller.
    if (f.equipment.length || f.inventory.length) aspects.details = { direct: dx('DETAIL'), roundtrip: `NE:${RETOUR_DETAILS}` };
    // Mission 13/12 (N01) : détails de l'objet AU SOL (livre écrit, enchantements, bannière, contenu…) — identité et nombre ne suffisent pas
    if (/^minecraft:item$/.test(String(f.id)) && f.sem?.Item) aspects.item_details = { direct: dx('DETAIL'), roundtrip: 'NE:roundtrip-judged-by-data' };
    aspects.data = { direct: `NE:${REASON.NO_RULE}`, roundtrip: 'EQUAL_DATA' };
    // MCCB 2026-12 (A-11) : l'objet d'un cadre Java (entité) devient le bloc-entité d'un cadre Bedrock (bloc).
    // Contre-audit r114 (A32) : cadre VIDE compris (il doit rester vide à l'aller).
    if (f.frame || /^minecraft:(glow_)?item_frame$/.test(String(f.id))) aspects.frame_item = { direct: cross ? 'FRAME_ITEM' : dx('FRAME_ITEM'), roundtrip: 'NE:roundtrip-judged-by-data' };
    // A Bedrock actor record that no chunk's actor list (digp) references is not loaded by
    // the game: it is not in the world as played. Kept as a subject, never judged.
    if (NON_CHARGES.has(e.origin)) for (const a of Object.values(aspects)) { a.direct = `NE:${RAISON_NON_CHARGE[e.origin]}`; a.roundtrip = `NE:${RAISON_NON_CHARGE[e.origin]}`; }
    subjects.push({ family: 'entity', locator: { dim: e.dim, pos: f.pos, origin: e.origin }, expected: { ...brief(e), targets: eq.targets }, aspects });
  }
  return subjects;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// R115-16 : la tolérance « bateau 1.20.4 (`boat` + `Type`) ≡ id par essence » (table 1.7) est retirée. Elle supposait que `BoatSplitFix` le convertit au chargement ;
// les mondes sont déjà passés par ce DataFixer : un `minecraft:boat` encore là est dans un chunk à la version courante (c33, J02_retour : 3 bateaux, DataVersion
// 5023), que le jeu ne migre pas et dont il ne connaît pas l'identifiant (registre 26.3) — l'entité n'existe pas en jeu.
/** Deterministic one-to-one matching of subjects to target entities. */
export function match(subjects, targets0, level, sourceEdition, { cartes = null } = {}) {
  // Mission 13/12 (N04) : ordre CANONIQUE des cibles (dimension, position, type, données) — l'ordre de lecture des enregistrements, sans
  // effet en jeu, ne départage plus deux candidats à coût égal (permuter des doublons changeait le nombre d'écarts et les preuves).
  const cle = (t) => [t.dim, ...(t.facts.pos || []).map((v) => Number(v).toFixed(6).padStart(24)), t.facts.id, t.facts.uuid ?? '', JSON.stringify(t.facts.data ?? null)].join('|');
  const targets = targets0.map((t) => [cle(t), t]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]);
  const same = level === 'roundtrip';
  const okType = (s, t) => (same ? t.facts.id === s.expected.id : (s.expected.targets || []).includes(t.facts.id));
  const okDim = (s, t) => t.dim === s.locator.dim;
  const assigned = new Map();
  const used = new Set();
  // Candidate lookups go through indexes (same candidate sets as scanning every target:
  // equal keys, or the grid cells that can hold a target within the radius).
  const indexBy = (keyOf) => { const m = new Map(); targets.forEach((t, i) => { const k = keyOf(t); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(i); }); return m; };
  // 1. identity keys that survive: same UUID (round trip only), same custom name
  const passes = [];
  if (same) passes.push({ index: indexBy((t) => t.facts.uuid), key: (s) => s.expected.uuid });
  passes.push({ index: indexBy((t) => t.facts.custom_name), key: (s) => s.expected.custom_name });
  // Contre-audit r114 (A04) : seule une identité UNIQUE des deux côtés (une seule source et une seule cible portent cette clé) est
  // un verrou. Avant, deux créatures homonymes étaient verrouillées « au plus proche d'abord » : l'une pouvait recevoir la cible
  // de l'autre et échouer en position alors qu'une autre affectation respectait les deux tolérances. Un groupe homonyme est
  // résolu par une AFFECTATION OPTIMALE (lib/appariement.mjs : le moins de positions hors tolérance, puis la distance totale),
  // sans verrou — il reste révisable par les étapes suivantes.
  const tol = POSITION_TOLERANCE[level];
  const horsTol = (s, t) => { const d = [0, 1, 2].map((k) => Math.abs(t.facts.pos[k] - s.locator.pos[k])); return d[0] > tol.horizontal || d[2] > tol.horizontal || d[1] > tol.vertical; };
  const parId = new Map(subjects.map((s) => [s.id, s]));
  const ecarts = new Map();
  const ecart = (sid, i) => {
    const k = `${sid}|${i}`;
    if (!ecarts.has(k)) {
      const e = parId.get(sid).expected, g = targets[i].facts;
      let n = 0;
      if (same) { const a = e.data || {}, b = g.data || {}; for (const x of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[x] !== b[x]) n++; }
      else n = crossData('entity', sourceEdition, e, g, [e.id, ...(e.targets || [])], { source: e.motion, target: g.motion })?.evidence?.differing_count ?? 0;
      ecarts.set(k, n);
    }
    return ecarts.get(k);
  };
  const egal = (d) => Math.round(d * 1e4);
  // Départage des ex æquo (même distance, même nombre de champs différents — animaux superposés, J01 : 8 paires de vaches, moutons et tortues) :
  // au retour, champs différents que lib/key-detail.mjs ne reconnaît PAS comme la même donnée réécrite (précision 32 bits, valeur par défaut).
  // Fraction < 1 pour un groupe entier : ne renverse jamais un critère précédent ; calculée seulement pour un sujet qui a des ex æquo.
  const parente = (s, i) => {
    const a = s.expected.sem || {}, b = targets[i].facts.sem || {}; const cles = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
    const c = keyDetails(cles, s.expected.sem, targets[i].facts.sem, sourceEdition, {}).key_detail || {}; return Math.min(15, cles.filter((k) => !c[k]).length) / 4096;
  };
  // R115-05 : à l'aller aussi — les objets portés, tenus ou au sol (identité, nombre, détails, carte pointée) départagent des ex æquo que la table
  // inter-éditions ne distingue pas (elle ne compare pas les objets) : avant, l'ordre canonique les croisait.
  const objets = (s, i) => {
    const e = s.expected, g = targets[i].facts; let n = 0; const lire = (x) => { try { return JSON.parse(x ?? 'null'); } catch { return null; } };
    const a = lire(e.sem?.Item), b = lire(g.sem?.Item); if (a && b) n += ecartsDetails(sourceEdition, a, b, cartes).ecarts.length;
    for (const [x, y] of [[e.equipment, g.equipment], [e.inventory, g.inventory]]) { const t = tenus(y); if (!(x || []).length && !t.length) continue; const m = appariementMaximal((x || []).length, t.length, (p, q) => (equivalents('item', sourceEdition, x[p].id).targets || [x[p].id]).includes(t[q].id) && x[p].count === t[q].count); n += (x || []).length - m.size + t.length - m.size + verdictDetailsTenus(sourceEdition, x || [], t, { cartes }).ecarts.length; }
    return Math.min(15, n) / 4096;
  };
  const parentes = new Map();
  const departage = (s, i, l) => {
    const k = `${s.id}|${i}`;
    if (!parentes.has(k)) { const r2 = (x) => `${egal(dist(s.locator.pos, targets[x].facts.pos))}|${ecart(s.id, x)}`; parentes.set(k, l.some((x) => x !== i && r2(x) === r2(i)) ? (same ? parente(s, i) : objets(s, i)) : 0); }
    return parentes.get(k);
  };
  const coutEtat = (s, i, l) => (horsTol(s, targets[i]) ? 1e8 : 0) + egal(dist(s.locator.pos, targets[i].facts.pos)) * 100 + Math.min(99, ecart(s.id, i)) + departage(s, i, l);
  const fixes = new Set(); // appariés par une identité unique (UUID, nom) : jamais déplacés ensuite
  const homonymes = [];
  for (const { index, key } of passes) {
    const groupes = new Map();
    for (const s of subjects) {
      if (assigned.has(s.id) || !s.expected.targets && !same) continue;
      const k = key(s);
      if (!k) continue;
      (groupes.get(k) || groupes.set(k, []).get(k)).push(s);
    }
    for (const [k, srcs] of [...groupes].sort(([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0))) {
      const cands = (index.get(k) || []).filter((i) => !used.has(i));
      const ok = (s, i) => okDim(s, targets[i]) && okType(s, targets[i]);
      if (srcs.length === 1 && cands.length === 1) { if (ok(srcs[0], cands[0])) { assigned.set(srcs[0].id, cands[0]); used.add(cands[0]); fixes.add(srcs[0].id); } continue; }
      const m = affectation(srcs.length, cands.length, (a, b) => (ok(srcs[a], cands[b]) ? coutEtat(srcs[a], cands[b], cands) : null));
      for (const [a, b] of m) { assigned.set(srcs[a].id, cands[b]); used.add(cands[b]); homonymes.push(srcs[a].id); }
    }
  }
  // 2. nearest free entity of an equivalent type within the radius
  const R = MATCH_RADIUS[level];
  const cell = (dim, x, z) => `${dim}|${Math.floor(x / R)}|${Math.floor(z / R)}`;
  const grid = indexBy((t) => cell(t.dim, t.facts.pos[0], t.facts.pos[2]));
  // 2a (06/11/2026). Objet au sol : à rayon égal, d'abord celui qui porte le MÊME objet. Sans cette
  // passe, un convertisseur qui renumérote les entités (je2be) voyait chaque tas d'objets mélangés
  // apparié en croix (laine ↔ mouton cuit) — des « objets changés » qui n'existent pas. Un convertisseur
  // qui garde l'UUID est apparié à l'étape 1 et n'est pas concerné.
  const contenu = (data) => { const m = /(?:^|[{,])\s*"?(?:Name|id)"?\s*:\s*"([^"]+)"/.exec(String(data?.Item ?? '')); return m ? m[1] : null; };
  const pairsItem = [];
  for (const s of subjects) {
    if (assigned.has(s.id) || !/^minecraft:item$/.test(String(s.expected.id))) continue;
    const ks = contenu(s.expected.data);
    if (!ks) continue;
    const [sx, , sz] = s.locator.pos;
    const gx = Math.floor(sx / R), gz = Math.floor(sz / R);
    for (let ax = gx - 1; ax <= gx + 1; ax++) for (let az = gz - 1; az <= gz + 1; az++) {
      for (const i of grid.get(`${s.locator.dim}|${ax}|${az}`) || []) {
        const t = targets[i];
        if (used.has(i) || !okDim(s, t) || !okType(s, t) || contenu(t.facts.data) !== ks) continue;
        const d = dist(s.locator.pos, t.facts.pos);
        if (d <= R) pairsItem.push([d, s.id, i]);
      }
    }
  }
  pairsItem.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2]);
  for (const [, sid, i] of pairsItem) if (!assigned.has(sid) && !used.has(i)) { assigned.set(sid, i); used.add(i); }
  // 2b (09/11/2026, correction A3). À distance ÉGALE (créatures superposées sur un même bloc), la paire
  // retenue est celle dont l'ÉTAT se ressemble le plus, pas celle que l'ordre des identifiants place en
  // tête : un convertisseur qui écrit deux chevaux superposés dans un autre ordre (UMT J01) voyait leurs
  // robes, couleurs et âges échangés — des pertes qui n'existent pas. Écart = règles inter-éditions en
  // désaccord (aller), champs bruts différents (retour). Hors égalité, l'ordre par distance est inchangé.
  const pairs = [];
  for (const s of subjects) {
    if (assigned.has(s.id)) continue;
    const [sx, , sz] = s.locator.pos;
    const gx = Math.floor(sx / R), gz = Math.floor(sz / R);
    for (let ax = gx - 1; ax <= gx + 1; ax++) for (let az = gz - 1; az <= gz + 1; az++) {
      for (const i of grid.get(`${s.locator.dim}|${ax}|${az}`) || []) {
        const t = targets[i];
        if (used.has(i) || !okDim(s, t) || !okType(s, t)) continue;
        const d = dist(s.locator.pos, t.facts.pos);
        if (d <= R) pairs.push([d, s.id, i]);
      }
    }
  }
  pairs.sort((a, b) => egal(a[0]) - egal(b[0]) || ecart(a[1], a[2]) - ecart(b[1], b[2]) || a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2]);
  for (const [, sid, i] of pairs) if (!assigned.has(sid) && !used.has(i)) { assigned.set(sid, i); used.add(i); }
  // 3 (audit r114, C5). APPARIEMENT MAXIMAL : le choix « au plus proche d'abord » pouvait prendre l'unique cible possible
  // d'une autre entité (A peut aller en 1 ou 2, B seulement en 1 : A→1 laissait B « perdue » et 2 « en trop »). Tout sujet
  // resté sans cible cherche un chemin augmentant (une entité déjà appariée par proximité cède sa cible si elle en a une
  // autre dans le rayon) : aucune entité n'est déclarée perdue quand une affectation complète existe. Les appariements par
  // identité (étape 1) ne bougent pas ; l'ordre de parcours est fixe (résultat reproductible).
  const parCible = new Map([...assigned].map(([sid, i]) => [i, sid]));
  const candMemo = new Map();
  const candidats = (sid) => {
    if (!candMemo.has(sid)) {
      const s = parId.get(sid); const [sx, , sz] = s.locator.pos; const gx = Math.floor(sx / R), gz = Math.floor(sz / R); const l = [];
      for (let ax = gx - 1; ax <= gx + 1; ax++) for (let az = gz - 1; az <= gz + 1; az++) for (const i of grid.get(`${s.locator.dim}|${ax}|${az}`) || []) {
        const t = targets[i]; if (!okDim(s, t) || !okType(s, t)) continue; const d = dist(s.locator.pos, t.facts.pos); if (d <= R) l.push([d, i]);
      }
      candMemo.set(sid, l.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[1]));
    }
    return candMemo.get(sid);
  };
  const essayer = (sid, vus) => {
    for (const i of candidats(sid)) {
      if (vus.has(i)) continue; vus.add(i);
      const occ = parCible.get(i);
      if (occ === undefined || (!fixes.has(occ) && essayer(occ, vus))) { assigned.set(sid, i); parCible.set(i, sid); return true; }
    }
    return false;
  };
  let reaffectes = 0;
  for (const s of subjects) if (!assigned.has(s.id) && Array.isArray(s.locator?.pos) && essayer(s.id, new Set())) reaffectes++;
  // 4 (rapport F/G, F04). AFFECTATION OPTIMALE des entités ANONYMES ambiguës : le « plus proche d'abord » puis le chemin augmentant
  // donnent un appariement complet mais pas le meilleur (sources X = 0 et 0,009, cibles 0,008 et 0,017 : 0 → 0,017 hors tolérance
  // alors que deux écarts de 0,008 existaient). Les identités établies (UUID, nom : `fixes`, homonymes) ne sont JAMAIS réouvertes : une perte
  // ne peut pas être masquée par un échange. Par groupe connexe (petit même dans un grand monde) ; critères, dans l'ordre : nombre de
  // paires, même objet au sol, positions dans la tolérance, distance totale, ressemblance de l'état à distance égale.
  const nommes = new Set(homonymes.filter((sid) => assigned.has(sid)));
  const gele = new Set([...assigned].filter(([sid]) => fixes.has(sid) || nommes.has(sid)).map(([, i]) => i));
  const libres = subjects.filter((s) => !fixes.has(s.id) && !nommes.has(s.id) && Array.isArray(s.locator?.pos) && candidats(s.id).some((i) => !gele.has(i)));
  const groupe = new Map(), racineDe = (x) => { while (groupe.get(x) !== x) { groupe.set(x, groupe.get(groupe.get(x))); x = groupe.get(x); } return x; };
  for (const s of libres) { const a = `s${s.id}`; if (!groupe.has(a)) groupe.set(a, a); for (const i of candidats(s.id)) { if (gele.has(i)) continue; const b = `t${i}`; if (!groupe.has(b)) groupe.set(b, b); groupe.set(racineDe(a), racineDe(b)); } }
  const groupes = new Map(); for (const s of libres) { const k = racineDe(`s${s.id}`); (groupes.get(k) || groupes.set(k, []).get(k)).push(s); }
  const coutDe = (s, i) => {
    if (!candidats(s.id).includes(i) || gele.has(i)) return null;
    const t = targets[i], ks = /^minecraft:item$/.test(String(s.expected.id)) ? contenu(s.expected.data) : null;
    return (ks && contenu(t.facts.data) !== ks ? 1e10 : 0) + coutEtat(s, i, candidats(s.id));
  };
  let optimises = 0, approches = 0; const approchees = new Set();
  const poser = (s, i) => { if (assigned.get(s.id) !== i) optimises++; assigned.set(s.id, i); };
  const parPos = (a, b) => { const p = targets[a].facts.pos, q = targets[b].facts.pos; return p[0] - q[0] || p[2] - q[2] || p[1] - q[1] || a - b; };
  for (const l of groupes.values()) {
    l.sort((a, b) => String(a.id).localeCompare(String(b.id))); // à coût égal : identifiants puis positions, jamais l'ordre de lecture
    const cibles = [...new Set(l.flatMap((s) => candidats(s.id)))].filter((i) => !gele.has(i)).sort(parPos);
    if (l.length === 1 && cibles.length === 1) continue;
    // Mission 13/12 (L02) : affectation EXACTE jusqu'à 250 (O(n³) ≈ 1,6·10⁷ opérations) ; au-delà, échanges deux à deux, dits (`approches`)
    if (Math.max(l.length, cibles.length) <= 250) { const m = affectation(l.length, cibles.length, (a, b) => coutDe(l[a], cibles[b])); l.forEach((s, a) => { if (m.has(a)) poser(s, cibles[m.get(a)]); else assigned.delete(s.id); }); continue; }
    // amas dense : amélioration par échanges deux à deux à partir de l'appariement complet de l'étape 3 (bornée, reproductible)
    approches += l.length; for (const s of l) approchees.add(s.id); const occ = new Map(l.filter((s) => assigned.has(s.id)).map((s) => [assigned.get(s.id), s])); const C = (s, i) => coutDe(s, i) ?? Infinity;
    for (let tour = 0, bouge = true; bouge && tour < 20; tour++) { bouge = false;
      for (const s of l) { if (!assigned.has(s.id)) continue; for (const j of candidats(s.id)) { const i = assigned.get(s.id); if (j === i || gele.has(j)) continue; const o = occ.get(j);
        if (C(s, j) + (o ? C(o, i) : 0) < C(s, i) + (o ? C(o, j) : 0)) { poser(s, j); occ.set(j, s); if (o) { poser(o, i); occ.set(i, o); } else occ.delete(i); bouge = true; } } } }
  }
  const out = new Map([...assigned].map(([sid, i]) => [sid, targets[i]]));
  out.optimises = optimises; out.approches = approches; out.approchees = approchees;
  out.reaffectes = reaffectes;
  out.homonymes = homonymes.length;
  return out;
}

/**
 * R115-11 — un BLOC de la sortie ne représente qu'UNE entité de la source : deux cadres Java posés sur deux faces du même emplacement donnent au plus
 * un bloc cadre Bedrock (avant : les deux passaient sur le même bloc). Le bloc revient au cadre dont l'objet correspond le mieux, puis à l'ordre
 * canonique ; rend l'identifiant du sujet qui le tient.
 */
const cleBloc = (s) => `${s.locator.dim}|${(s.expected.pos || []).map(Math.floor).join(',')}`;
async function porteurDuBloc(groupe, view, ctx) {
  const t = await view.blockEntityAt(groupe[0].locator.dim, groupe[0].expected.pos.map(Math.floor)); const cartes = await tablesCartes(ctx, 'direct');
  const note = (s) => { const v = cadreVerdict(ctx.sourceEdition, s.expected.frame, t?.facts?.frame, 'x', cartes); return v.status === PASS ? 0 : v.status === PARTIAL ? 1 : 2; };
  return groupe.map((s) => [note(s), JSON.stringify(s.expected.frame ?? null), String(s.id)]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) || a[2].localeCompare(b[2]))[0][2];
}
export async function prepare(ctx, subjects) {
  ctx._blocsPartages = new Map(); for (const s of subjects) if (String(s.aspects.identity?.direct || '').startsWith('CROSS:')) (ctx._blocsPartages.get(cleBloc(s)) || ctx._blocsPartages.set(cleBloc(s), []).get(cleBloc(s))).push(s);
  ctx._entityMatch = {};
  ctx._entitySubjects = subjects;
  for (const level of ['direct', 'roundtrip']) {
    const view = ctx[level];
    if (!view?.world) continue;
    // Orphan actor records of a Bedrock target are not loaded by the game either.
    const targets = (await view.entitiesIndex()).filter((t) => !NON_CHARGES.has(t.origin));
    // Contre-audit r114 (A04) : un acteur Bedrock orphelin de la SOURCE (non chargé par le jeu, jamais noté) ne consomme plus de
    // cible : il pouvait priver un sujet évalué de sa correspondance.
    const notes = subjects.filter((s) => (s.expected.targets || level === 'roundtrip') && !NON_CHARGES.has(s.locator?.origin));
    const cartes = level === 'direct' && notes.some((s) => ['Item', 'equipment', 'Inventory', 'Items', 'Mainhand', 'Armor', 'ChestItems'].some((k) => porteCarte(s.expected.sem?.[k]))) ? await tablesCartes(ctx, level) : null;
    ctx._entityMatch[level] = match(notes, targets, level, ctx.sourceEdition, { cartes });
    // R127-9 : hologramme sans cible, porté par une entité d'un pack de la sortie (lib/texte-flottant.mjs)
    if (level === 'direct' && ctx.sourceEdition === 'java' && view.edition === 'bedrock') {
      const m = ctx._entityMatch.direct, prises = new Set(m.values());
      ctx._textesPortes = porteursDeTexte(notes.filter((s) => !m.has(s.id)), targets.filter((t) => !prises.has(t)), entitesDesPacks(view.world.rawRoot || view.world.root));
      for (const [id, t] of ctx._textesPortes) m.set(id, t);
    }
  }
  // Contrôles 6 et 9 (09/11/2026) : relations — passagers de chaque monture et propriétaire (joueur HÔTE,
  // le seul joueur que MCCB sait apparier d'une édition à l'autre, comme la famille player).
  // MCCB 2026-12 (constat E-9) : une source qui ne s'ouvre pas est une ERREUR, jamais des relations non jugées en silence.
  const src = ctx.worldId && (ctx.direct?.world || ctx.roundtrip?.world) ? await openSource(ctx.worldId) : null;
  ctx._relations = { hote: {}, montures: {}, uid: {} };
  // R123-FP9 : raids appariés source → retour (Java, même dimension, centre le plus proche à ≤ 8 blocs, unique) : `RaidId` d'un pillard est une RÉFÉRENCE
  // au raid de `raids.dat`, renumérotée par le jeu ou le convertisseur ; le raid lui-même est jugé à part (world.value). Avant : comparé comme une valeur.
  ctx._raids = src?.world && ctx.sourceEdition === 'java' && ctx.roundtrip?.world ? await apparierRaids(src.world, ctx.roundtrip.world) : null;
  if (src?.world) {
    ctx._relations.hote.source = await hote(ctx.sourceEdition, src.world);
    if (ctx.sourceEdition === 'bedrock') ctx._relations.montures.source = monturesBedrock(src.world.allActors().map((a) => a.tag).filter(Boolean));
  }
  for (const level of ['direct', 'roundtrip']) {
    const view = ctx[level];
    if (!view?.world) continue;
    ctx._relations.hote[level] = await hote(view.edition, view.world);
    if (view.edition === 'bedrock') {
      const idx = (await view.entitiesIndex()).filter((t) => !NON_CHARGES.has(t.origin));
      ctx._relations.montures[level] = monturesBedrock(idx.map((t) => t.tag));
    }
  }
  // Audit r114 (I13, I14) : IDENTITÉ des passagers et du point d'attache d'une laisse, à l'aller. Sujet par identifiant
  // source, cible appariée de chaque sujet, acteurs Bedrock par `UniqueID` (source et sortie).
  ctx._relations.sujetParUuid = new Map(subjects.filter((x) => x.expected?.uuid !== undefined).map((x) => [String(x.expected.uuid), x]));
  ctx._relations.apparie = ctx._entityMatch.direct || null;
  // (R125-FN2b) passagers du côté JAVA (identifiants cités par le `Passengers` d'un véhicule) : persistance effective (lib/cross-data.mjs)
  const passagersJava = (liste) => new Set(liste.flatMap((f) => passagersUuid('java', f) || []).filter(Boolean).map(String));
  if (ctx.sourceEdition === 'java') ctx._relations.passagersSource = passagersJava(subjects.map((x) => x.expected));
  ctx._relations.acteurs = {};
  if (src?.world && ctx.sourceEdition === 'bedrock') { ctx._relations.acteurs.source = acteursBedrock(src.world); ctx._relations.villageoisSource = villageoisReserves(src.world); }
  if (ctx.direct?.world && ctx.direct.edition === 'bedrock') ctx._relations.villageoisDirect = villageoisReserves(ctx.direct.world); // (L04)
  if (ctx.direct?.world && ctx.direct.edition === 'bedrock') ctx._relations.acteurs.direct = acteursBedrock(ctx.direct.world);
  if (ctx.direct?.world && ctx.direct.edition === 'java') ctx._relations.parUuidDirect = new Map((await ctx.direct.entitiesIndex()).filter((t) => t.facts.uuid).map((t) => [String(t.facts.uuid), t]));
  if (ctx._relations.parUuidDirect) ctx._relations.passagersDirect = passagersJava((await ctx.direct.entitiesIndex()).map((t) => t.facts));
  // Liens vers un joueur (lib/key-detail.mjs) : clé du joueur par `UniqueID`, source et retour.
  if (ctx.sourceEdition === 'bedrock' && ctx.worldId && ctx.roundtrip?.world?.named && src?.world) {
    ctx._joueurs = { source: joueursBedrock(src.world), roundtrip: joueursBedrock(ctx.roundtrip.world) };
    // Table 1.8 : liens vers un ACTEUR (balle → shulker, flèche → squelette) — chaque acteur
    // reçoit un nouvel `UniqueID` au J→B ; le lien est intact s'il désigne le même acteur
    // (même type, même place), ou s'il ne désigne RIEN dans les deux mondes (le jeu résout le
    // lien par `UniqueID` : cible absente = aucun tireur, des deux côtés).
    ctx._joueurs.acteurs = { source: acteursBedrock(src.world), roundtrip: acteursBedrock(ctx.roundtrip.world) };
    // (L10) identité prouvée : UniqueID de chaque acteur source apparié → UniqueID de sa cible au retour
    const cle = (u) => String(u).replace(',', ':').replace(/L$/, '');
    const parIdS = new Map(subjects.map((x) => [x.id, x])); ctx._joueurs.identite = new Map([...(ctx._entityMatch.roundtrip || new Map())].map(([sid, t]) => [parIdS.get(sid)?.expected?.uuid, t?.facts?.uuid]).filter(([a, b]) => a !== undefined && b !== undefined).map(([a, b]) => [cle(a), cle(b)]));
  }
}
// Joueur hôte : Java = `singleplayer_uuid` du level.dat, sinon l'unique fichier joueur (UUID en hexadécimal) ;
// Bedrock = `UniqueID` de `~local_player`, sinon de l'unique `player_server_*`. Inconnu : null.
async function hote(ed, w) {
  if (ed === 'java') {
    const L = plain(w.level) || {};
    if (Array.isArray(L.singleplayer_uuid)) return L.singleplayer_uuid.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
    const f = w.playerFiles?.() || [];
    return f.length === 1 ? f[0].uuid.replace(/-/g, '').toLowerCase() : null;
  }
  const cles = [...(w.named?.keys?.() || [])].filter((k) => k === '~local_player' || k.startsWith('player_server_'));
  const k = cles.includes('~local_player') ? '~local_player' : cles.length === 1 ? cles[0] : null;
  const e = k ? enregistrementUnique(w, k) : null; const t = e?.etat === 'lu' ? plain(e.doc) : null; // (R116 N04) documents contradictoires : hôte inconnu
  return t?.UniqueID !== undefined ? String(t.UniqueID) : null;
}
// Bedrock : passagers d'un acteur = `LinksTag[].entityID` (UniqueID du passager) → identifiants.
function monturesBedrock(tags) {
  const parUid = new Map(), liens = new Map();
  for (const tag of tags) {
    const t = plain(tag);
    if (t?.UniqueID === undefined) continue;
    parUid.set(String(t.UniqueID), String(t.identifier || ''));
    if (Array.isArray(t.LinksTag) && t.LinksTag.length) liens.set(String(t.UniqueID), t.LinksTag.map((l) => String(l.entityID)));
  }
  const out = new Map();
  for (const [uid, ids] of liens) out.set(uid, ids.map((x) => parUid.get(x) ?? '?'));
  out.uids = liens; // UniqueID des passagers (identité, audit r114 I13)
  return out;
}
// Identifiants des passagers (Java : `UUID` de chaque passager ; Bedrock : `UniqueID` des liens), ou null si inconnus.
function passagersUuid(ed, facts, montures) {
  if (ed === 'java') { const p = semJson(facts, 'Passengers'); return Array.isArray(p) ? p.map((x) => ownerHex(x?.UUID)) : []; }
  if (!montures?.uids) return null;
  return montures.uids.get(String(facts?.uuid)) || [];
}
// Laisse (audit r114, I14) : à QUOI l'entité est attachée. Java `leash` = [x, y, z] (nœud sur une barrière) ou { UUID }
// (entité, joueur) ; Bedrock `LeasherID` = UniqueID du nœud (`minecraft:leash_knot`), de l'entité ou du joueur.
function attache(ed, facts, rel, cote) {
  if (ed === 'java') {
    const l = semJson(facts, 'leash') ?? semJson(facts, 'Leash');
    if (l === null || l === undefined) return null;
    if (Array.isArray(l) && l.length === 3) return { noeud: l.map(Number) };
    if (l && typeof l === 'object' && ['X', 'Y', 'Z'].every((k) => k in l)) return { noeud: [l.X, l.Y, l.Z].map(Number) };
    const u = ownerHex(l?.UUID); return u ? { uuid: u } : { inconnu: true };
  }
  const id = semJson(facts, 'LeasherID');
  if (id === null || id === undefined || String(id) === '-1') return null;
  const a = rel?.acteurs?.[cote]?.get(String(id));
  if (a && /leash_knot$/.test(a.id)) return { noeud: a.pos.map((v) => Math.floor(v)) };
  return { uuid: String(id), ...(a ? {} : { hors_acteurs: true }) };
}
function relationLaisse(srcEd, dstEd, e, g, rel) {
  const a = attache(srcEd, e, rel, 'source'), b = attache(dstEd, g, rel, 'direct');
  if (!a || !b) return []; // présence / absence : déjà jugée par la règle `leash` de cross-data
  if (a.inconnu || b.inconnu) return [{ k: 'leash', inconnu: true }];
  if (a.noeud) return [{ k: 'leash', sv: `noeud ${a.noeud.join(',')}`, tv: b.noeud ? `noeud ${b.noeud.join(',')}` : 'entité', ok: !!b.noeud && a.noeud.every((v, i) => v === b.noeud[i]) }];
  // attachée à une entité ou à un joueur : la cible appariée de ce porteur (joueur hôte : hôte de la sortie)
  if (rel?.hote?.source && a.uuid === rel.hote.source) return rel.hote.direct ? [{ k: 'leash', sv: 'joueur-hote', tv: b.uuid === rel.hote.direct ? 'joueur-hote' : 'autre', ok: b.uuid === rel.hote.direct }] : [{ k: 'leash', inconnu: true }];
  const porteur = rel?.sujetParUuid?.get(a.uuid); const cible = porteur && rel?.apparie?.get(porteur.id);
  if (!cible?.facts?.uuid) return [{ k: 'leash', inconnu: true }];
  return [{ k: 'leash', sv: `entité ${porteur.expected.id}`, tv: b.noeud ? 'noeud' : b.uuid === String(cible.facts.uuid) ? 'même entité' : 'autre entité', ok: b.uuid === String(cible.facts.uuid) }];
}
// Passagers d'un sujet ou d'une cible : identifiants (Java : `Passengers` du véhicule ; Bedrock : liens).
function passagers(ed, facts, montures) {
  if (ed === 'java') { const p = semJson(facts, 'Passengers'); return Array.isArray(p) ? p.map((x) => String(x?.id ?? '?')) : []; }
  if (!montures) return null;
  return montures.get(String(facts?.uuid)) || [];
}
const ownerHex = (v) => (Array.isArray(v) && v.length === 4 ? v.map((x) => (Number(x) >>> 0).toString(16).padStart(8, '0')).join('') : null);
function proprietaire(ed, facts) {
  if (ed === 'java') { const o = semJson(facts, 'Owner') ?? semJson(facts, 'owner'); return ownerHex(o); }
  const o = semJson(facts, 'OwnerNew');
  return o === null || o === undefined || String(o) === '-1' ? null : String(o);
}
/** Contrôles de relation à l'aller, au format de crossData ({ k, sv, tv, ok } ou { k, inconnu }). */
export function relationsAller(srcEd, dstEd, e, g, rel) {
  const out = [];
  // Passagers : chaque passager de la source retrouvé (type équivalent), et aucun en plus.
  const ps = passagers(srcEd, e, rel?.montures?.source), pg = passagers(dstEd, g, rel?.montures?.direct);
  if (ps === null || (pg === null && ps.length)) { if (ps?.length) out.push({ k: 'Passengers', inconnu: true }); }
  else if (ps.length || pg?.length) {
    const reste = [...(pg || [])];
    let ok = true;
    { const m = affectation(ps.length, reste.length, (a, b) => ((equivalents('entity', srcEd, ps[a]).targets || []).includes(reste[b]) ? 0 : null)); ok = m.size === ps.length; const pris = new Set(m.values()); for (let b = reste.length - 1; b >= 0; b--) if (pris.has(b)) reste.splice(b, 1); }
    // Audit r114 (I13) : les passagers doivent être LES MÊMES entités (cible appariée de chaque passager source), pas
    // seulement du même type — deux véhicules dont les passagers de même type sont échangés ne sont pas le même état.
    let memes = true; let identite = 'non établie';
    const us = passagersUuid(srcEd, e, rel?.montures?.source), ug = passagersUuid(dstEd, g, rel?.montures?.direct);
    if (ok && !reste.length && us && ug && rel?.apparie && rel?.sujetParUuid && us.every((u) => u && rel.sujetParUuid.has(String(u)))) {
      const attendus = us.map((u) => rel.apparie.get(rel.sujetParUuid.get(String(u)).id)?.facts?.uuid);
      if (attendus.every((u) => u !== undefined) && ug.every((u) => u)) { identite = 'établie'; memes = attendus.map(String).sort().join() === ug.map(String).sort().join(); }
    }
    // Mission 13/12 (L06) : mêmes types mais identité NON ÉTABLIE — inconnu (non jugé), jamais conforme ; un type manquant ou en plus reste un écart
    if (ok && !reste.length && identite !== 'établie' && ps.length) out.push({ k: 'Passengers', inconnu: true, note: 'mêmes types de passagers, identité non établie' });
    else out.push({ k: 'Passengers', sv: ps.slice().sort(), tv: memes ? (pg || []).slice().sort() : 'mêmes types, autres entités', ok: ok && !reste.length && memes, ...(identite === 'établie' ? {} : { identite }) });
  }
  out.push(...relationLaisse(srcEd, dstEd, e, g, rel));
  // Propriétaire : animal APPRIVOISÉ du joueur hôte → animal du joueur hôte de la sortie. Autre joueur : non
  // apparié. Seulement les espèces apprivoisables (essai r113 du 09/11/2026 : `OwnerNew` d'un objet au sol =
  // son lanceur, d'un allay = le joueur suivi — Java les range ailleurs ; 584 faux écarts sur R01).
  const apprivoise = e?.tamed === true && [e?.id, ...(e?.targets || [])].some((id) => JAVA_TAMEABLE.has(id));
  const os = apprivoise ? proprietaire(srcEd, e) : null;
  if (os && rel?.hote?.source && os === rel.hote.source) {
    if (!rel.hote.direct) out.push({ k: 'Owner', inconnu: true });
    else { const og = proprietaire(dstEd, g); out.push({ k: 'Owner', sv: 'joueur-hote', tv: og === rel.hote.direct ? 'joueur-hote' : og ?? undefined, ok: og === rel.hote.direct }); }
  }
  return out;
}
/**
 * Audit r114 (C7) : ce que la SORTIE porte et que la source n'a pas, à l'aller — les aspects `equipment`, `inventory`,
 * `custom_name` n'existent que si la source en a : une armure, un objet ou un nom AJOUTÉ n'était jugé nulle part. Jugé dans
 * `data` (présent pour toute entité). Emplacements comparables dans les deux éditions seulement (tête, torse, jambes,
 * pieds, mains) : selle, tapis, harnais ont des porteurs propres à chaque édition, déjà jugés par leurs règles.
 */
/** R123-FP9 : Map « id du raid source » → id du raid retour apparié (ids présents dans une seule dimension de chaque côté ; sinon non apparié). */
/**
 * R124-FP14 (réaudit R123) : entité suspendue Java (cadre, cadre lumineux, tableau, nœud de laisse) — `NoGravity` n'est jamais lu : BlockAttachedEntity.tick
 * et move n'appellent ni applyGravity ni isNoGravity, l'entité ne tombe jamais (jar 26.3, docs/reference/java-preuves-r124-26.3.txt). La clé est hors de la
 * comparaison pour ces entités seulement (ailleurs elle décide de la chute).
 */
const SUSPENDUES = new Set(['minecraft:item_frame', 'minecraft:glow_item_frame', 'minecraft:painting', 'minecraft:leash_knot']);
export const cleNonLue = (edition, id, k) => edition === 'java' && k === 'NoGravity' && SUSPENDUES.has(id);
export async function apparierRaids(ws, wt) {
  const lire = async (w) => { const out = []; for (const d of (w.dimensions?.() || [])) { const id = d.id ?? d; const t = await w.donnee?.('raids', id); if (t?.etat !== 'lu') continue; for (const r of (plain(t.tag)?.data ?? plain(t.tag))?.raids || []) { const c = Array.isArray(r.center) ? r.center.map(Number) : null; if (c && r.id !== undefined) out.push({ dim: String(id), id: Number(r.id), c }); } } return out; };
  const S = await lire(ws), T = await lire(wt), m = new Map(), uniques = (l) => new Set(l.map((r) => r.id).filter((id, i, a) => a.indexOf(id) === i && a.lastIndexOf(id) === i));
  const uS = uniques(S), uT = uniques(T), pris = new Set();
  for (const r of S) { if (!uS.has(r.id)) continue; const c = T.filter((x) => x.dim === r.dim && uT.has(x.id) && Math.max(...x.c.map((v, i) => Math.abs(v - r.c[i]))) <= 8);
    if (c.length !== 1 || pris.has(c[0].id)) continue; pris.add(c[0].id); m.set(r.id, c[0].id); }
  return m;
}
export const raidApparie = (ctx, a, b) => { const x = Number(String(a ?? '').replace(/[^\d-]/g, '')), y = Number(String(b ?? '').replace(/[^\d-]/g, '')); return a !== undefined && b !== undefined && Number.isFinite(x) && ctx._raids?.get(x) === y; };
const EMPLACEMENTS_COMMUNS = new Set(['head', 'chest', 'legs', 'feet', 'mainhand', 'offhand']);
export function ajoutsAller(e, g, connuJava = null) {
  const out = [];
  const vus = (l) => (l || []).filter((x) => !(x.item || x).virtual && (!connuJava || connuJava((x.item || x).id)));
  // R123-FP6 : bloc porté par l'enderman — depuis Bedrock 1.26 le jeu le range dans la main (`Mainhand[0].Block`, lu comme bloc porté par la règle
  // carriedBlockState de lib/cross-data.mjs) : cette main n'est pas un équipement AJOUTÉ (avant : la même donnée conforme pour l'une, fautive pour l'autre).
  let porte = null; if (e.id === 'minecraft:enderman') { const v = e.sem?.carriedBlockState ?? e.data?.carriedBlockState; let x = v; try { x = typeof v === 'string' ? JSON.parse(v) : v; } catch { /* écriture brute */ } const b = etatBlocJava(x); porte = b && typeof b === 'object' && b.name ? b.name : null; }
  const blocPorte = (x) => porte !== null && x.slot === 'mainhand' && (x.item || x).id === porte;
  if (!(e.equipment || []).length) { const plus = vus(g.equipment).filter((x) => EMPLACEMENTS_COMMUNS.has(x.slot) && !blocPorte(x)); if (plus.length) out.push({ k: 'equipment', sv: 'aucun', tv: plus.map((x) => `${x.slot}:${x.item.id}`), ok: false }); }
  if (!(e.inventory || []).length) { const plus = vus(g.inventory); if (plus.length) out.push({ k: 'Inventory', sv: 'aucun', tv: cap(plus, 8).map((x) => `${x.id}x${x.count}`), ok: false }); }
  if (e.custom_name === undefined && g.custom_name !== undefined && g.custom_name !== '') out.push({ k: 'CustomName', sv: 'aucun', tv: g.custom_name, ok: false });
  // Contre-audit r114 (A14) : source SANS offre (aucun aspect `trades`) — les offres que la sortie écrit ne sont pas jugées
  // fausses (le jeu en tire lui-même au premier échange), mais elles sont DITES (inconnues), jamais passées sous silence.
  if (!(e.offers || []).length && (g.offers || []).length) out.push({ k: 'Offers', inconnu: true, note: `${g.offers.length} offre(s) dans la sortie, aucune à la source` });
  return out;
}
/**
 * Mission 13/12 (L04) — mémoire de villageois AJOUTÉE à l'aller. B→J : mémoire fonctionnelle Java pour un villageois qu'aucune réservation de
 * village de la source ne désigne ; J→B : réservation Bedrock pour un villageois sans mémoire à la source. Les états transitoires (dernier
 * travail, golem vu…) ne sont pas lus (lib/facts.mjs) ; une réservation que la source avait est jugée par `donnees.village_poi`.
 */
export function memoireAjoutee(srcEd, e, g, rel) {
  if (srcEd === 'bedrock') {
    if (!g?.brain || !rel?.villageoisSource) return [];
    if (!rel.villageoisSource.has(String(e.uuid)) && rel.villageoisSource.illisibles) return [{ k: 'Brain', inconnu: true, note: 'réservations de village de la source non décodées' }]; // (R115-01)
    return rel.villageoisSource.has(String(e.uuid)) ? [] : [{ k: 'Brain', sv: 'aucune réservation', tv: Object.keys(JSON.parse(g.brain)).sort(), ok: false }];
  }
  if (e?.brain || !rel?.villageoisDirect) return [];
  if (!rel.villageoisDirect.has(String(g?.uuid)) && rel.villageoisDirect.illisibles) return [{ k: 'Brain', inconnu: true, note: 'réservations de village de la sortie non décodées' }];
  return rel.villageoisDirect.has(String(g?.uuid)) ? [{ k: 'Brain', sv: 'aucune mémoire', tv: 'réservation de village', ok: false }] : [];
}
const villageoisReserves = (w) => { const s = new Set(); s.illisibles = 0; for (const k of w?.named?.keys?.() || []) if (/^VILLAGE_.*_POI$/.test(k)) { const e = enregistrementUnique(w, k); if (etatInconnu(e)) s.illisibles++; else for (const v of plain(e.doc)?.POI || []) if ((v.instances || []).some((i) => !Number(i.Skip))) s.add(String(v.VillagerID)); } return s; };
function acteursBedrock(w) {
  const m = new Map();
  for (const a of w?.allActors?.() || []) {
    const t = a.tag ? plain(a.tag) : null;
    if (t?.UniqueID === undefined) continue;
    m.set(String(Array.isArray(t.UniqueID) ? t.UniqueID.join(':') : t.UniqueID).replace(/L$/, ''),
      { id: String(t.identifier || ''), pos: (t.Pos || []).map(Number) });
  }
  return m;
}
function joueursBedrock(w) {
  const m = new Map();
  for (const [k] of w?.named || []) {
    if (k !== '~local_player' && !k.startsWith('player_server_')) continue;
    const e = enregistrementUnique(w, k), t = e.etat === 'lu' ? plain(e.doc) : null; // (R116 N04)
    if (t?.UniqueID !== undefined) m.set(String(Array.isArray(t.UniqueID) ? t.UniqueID.join(':') : t.UniqueID).replace(/L$/, ''), k);
  }
  return m;
}

// Rule 53 (v1.3 closure): held items are compared POSITION BY POSITION — equipment by slot
// name (both editions' readers name the slots: head … feet, body, mainhand, offhand, saddle),
// inventories of containers a player opens by `Slot` (lib/slots.mjs). Inventories the player
// never sees, stored without positions by Java (villager, piglin…), stay unordered.
// Rule 57: in the round trip (EQUAL) a stack the source did not hold keeps the aspect from PASS,
// positional or not; the direct level does not judge extra stacks.
// Espèces dont la vie MAXIMALE dépend de l'édition (et, en Bedrock, de la difficulté) : la PROPORTION de
// vie est comparée. Contrôle 1 (09/11/2026) : les maxima sont lus dans les données (Bedrock `Attributes`
// minecraft:health Max ; Java attribut `max_health`, sinon défaut du type du jar 26.3) au lieu de 300/450
// figés ; et dans les DEUX sens (B→J n'était jamais mis à l'échelle : la sortie Java n'a pas de Max stocké).
// R122-C2 (contre-audit du 18/12/2026) : l'ensemble est DÉDUIT des deux références (jar 26.3 : java-default-max-health ; serveur officiel :
// bedrock-bds-refs `sante_par_defaut`) — toute espèce dont la vie maximale diffère. Avant : le flétrisseur seul, écrit à la main ; le support
// d'armure (Java 20, Bedrock 6) était comparé en valeur absolue (UMT : 514 échecs pour un support à pleine vie des deux côtés).
const VIE_MAX_JAVA_DEFAUT = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-default-max-health.v1.json', import.meta.url)), 'utf8')).max_health;
// R122b (P2-I) : maxima CONDITIONNELS du serveur officiel (`sante_par_groupe`, groupes sauvage / apprivoisé : chat 10 / 20 contre 10 en Java) — inclus.
const GROUPES_APPRIVOISEMENT = Object.fromEntries(Object.entries(REFS_BDS.sante_par_groupe || {}).filter(([, g]) => Object.keys(g).length && Object.keys(g).every((k) => /_(tame|wild)$/.test(k))));
export const VIE_MAX_PAR_EDITION = new Set([...Object.keys(SANTE_BDS).filter((id) => VIE_MAX_JAVA_DEFAUT[id] !== undefined && Number(SANTE_BDS[id].max ?? SANTE_BDS[id].value) !== Number(VIE_MAX_JAVA_DEFAUT[id])),
  ...Object.keys(GROUPES_APPRIVOISEMENT).filter((id) => VIE_MAX_JAVA_DEFAUT[id] !== undefined && Object.values(GROUPES_APPRIVOISEMENT[id]).some((v) => Number(v) !== Number(VIE_MAX_JAVA_DEFAUT[id])))]);
/** (R122-C2) vie maximale d'une entité Bedrock qui ne la stocke pas : celle de sa définition dans le serveur officiel (le jeu l'applique). */
const vieMaxNative = (ed, id, f) => { if (ed !== 'bedrock') return undefined; if (SANTE_BDS[id]?.max !== undefined) return SANTE_BDS[id].max; const g = GROUPES_APPRIVOISEMENT[id]; const k = g && Object.keys(g).find((n) => (f?.tamed === true ? /_tame$/ : /_wild$/).test(n)); return k ? Number(g[k]) : undefined; }; // (R122b P2-I : groupe selon l'apprivoisement)
const semJson = (facts, k) => { try { return JSON.parse(facts?.sem?.[k] ?? 'null'); } catch { return null; } };
export function vieMaxDe(ed, facts) {
  if (facts?.max_health !== undefined) return facts.max_health;
  if (ed === 'bedrock') {
    const a = semJson(facts, 'Attributes');
    const h = Array.isArray(a) ? a.find((x) => x?.Name === 'minecraft:health') : null;
    return h?.Max !== undefined ? Number(h.Max) : undefined;
  }
  const at = semJson(facts, 'attributes');
  return vieMaxJava(Array.isArray(at) ? { attributes: at } : {}, facts?.id);
}

function heldCompare(aspect, entityId, sourceEdition, exp, got, same) {
  if (!exp.length) return null;
  const root = `${sourceEdition}-item`; // the caller knows these are items (rule 54: context from the path)
  const match = (e, g) => (same ? (g.sem === e.sem || gameRead(g.sem, { root }) === gameRead(e.sem, { root })
    || (sourceEdition === 'bedrock' && withoutDerivedItemBlock(g.sem) === withoutDerivedItemBlock(e.sem))) : (e.targets || [e.id]).includes(g.id) && g.count === e.count);
  // Règle 59 : la bannière d'un capitaine est sur la TÊTE en Java, au PLASTRON en Bedrock
  // (capitaines natifs relevés, table BDS `slot.armor.chest`) : à l'aller, c'est là qu'on l'attend.
  const raider = /(pillager|vindicator)$/.test(String(entityId));
  const slotOf = (e) => {
    // Cube de soufre : le bloc qu'il contient = `body` Java, `Mainhand` Bedrock (relevé natif, moteur B→J).
    if (!same && /sulfur_cube$/.test(String(entityId))) {
      if (sourceEdition === 'java' && e.slot === 'body') return 'mainhand';
      if (sourceEdition === 'bedrock' && e.slot === 'mainhand') return 'body';
    }
    if (same || !raider || !/banner/.test(String(e.id))) return e.slot;
    if (sourceEdition === 'java' && e.slot === 'head') return 'chest';
    if (sourceEdition === 'bedrock' && e.slot === 'chest') return 'head';
    return e.slot;
  };
  // Aller-retour : même objet, données différentes → champs en cause notés (lib/slots.mjs itemDiff).
  const diff = same ? (e, g, unordered = false) => itemDiff(e.semx, g.semx, { dropBlock: sourceEdition === 'bedrock', unordered }) : null;
  const memeObjet = (e, g) => (same ? g.id === e.id : (e.targets || [e.id]).includes(g.id));
  if (aspect === 'equipment') return compareByPosition(exp, got, slotOf, match, { exact: true, diff, memeObjet, racineFidele: same ? `${sourceEdition}-item` : null }); // (R116 lot B)
  if (!positionalInventory(entityId)) {
    const pool = got.slice();
    let hit = 0;
    const wrong = [];
    const reste = [];
    // (R115-05) d'abord le plus de piles identiques (exact : avant, la première qui convenait pouvait priver une autre de sa seule correspondance)
    { const m0 = appariementMaximal(exp.length, pool.length, (i, j) => match(exp[i], pool[j].item)); hit = m0.size; exp.forEach((e, i) => { if (!m0.has(i)) reste.push(e); }); const pris0 = new Set(m0.values()); for (let j = pool.length - 1; j >= 0; j--) if (pris0.has(j)) pool.splice(j, 1); }
    // Inventaire sans position (villageois, piglin…) : chaque pile restante prend la pile la plus proche du même objet. Rapport F/G
    // (G06) : affectation EXCLUSIVE et optimale, à l'aller comme au retour — avant, à l'aller, 1 carotte → 2 carottes ne donnait
    // aucun écart mais un ajout, et au retour le choix glouton dépendait de l'ordre.
    const ecart = (e, g) => { if (diff) { const d = diff(e, g.item, true); if (d) return d; } return memeObjet(e, g.item) ? (e.count !== g.item.count ? ['count'] : ['data']) : null; };
    const m = affectationCanonique(reste, pool, (e) => e.semx ?? e.sem ?? `${e.id}x${e.count}`, (g) => g.item.semx ?? g.item.sem ?? `${g.item.id}x${g.item.count}`, (i, j) => ecart(reste[i], pool[j])?.length ?? null);
    reste.forEach((e, i) => {
      if (!m.has(i)) { wrong.push({ id: e.id, observed: null, type: 'perte' }); return; }
      const g = pool[m.get(i)], bd = ecart(e, g);
      wrong.push({ id: e.id, observed: g.item.id, type: e.count !== g.item.count ? 'quantite' : 'donnees', differs: cap(bd, 8), ...(technicalOnly(bd) ? { technical: true } : {}), ...(bd.some((p) => CONTENU_PILE.test(p)) ? { contenu: true } : {}) });
    });
    const pris = new Set(m.values()); for (let j = pool.length - 1; j >= 0; j--) if (pris.has(j)) pool.splice(j, 1);
    // MCCB 2026-12 (A-4) : une pile que la source n'avait pas compte aussi à l'aller.
    const extra = pool.map((g) => ({ slot: g.slot ?? null, observed: g.item.id, count: g.item.count }));
    const technical_only = wrong.length > 0 && !extra.length && wrong.every((w) => w.technical);
    return { status: hit === exp.length && !extra.length ? PASS : hit ? PARTIAL : FAIL, matched: hit, of: exp.length, wrong, extra, ...(technical_only ? { technical_only } : {}) };
  }
  return compareByPosition(exp, got, (e) => (same ? expectedSlot(e) : crossEditionSlot(entityId, expectedSlot(e), sourceEdition)), match, { exact: true, diff, memeObjet });
}

// Lot 1 : le retour de ces détails est déjà jugé par equipment / inventory (objets comparés entiers).
export const RETOUR_DETAILS = 'roundtrip-judged-by-equipment-inventory';

// ── Échanges des villageois et du marchand ambulant : ÉTAT et DÉTAILS, à l'aller ─────────────────
// Révision 1.12 (audit 09/11/2026). L'aspect `trades` juge objets, quantités et prix ; restaient non jugés :
//   • trade_uses  : échanges déjà faits (`uses`) — épuisé ou non ; le villageois réassortit (TRANSIENT) ;
//   • trade_terms : stock maximal (`maxUses`), expérience gagnée par le villageois (Java `xp` ↔ Bedrock
//     `traderExp`), expérience donnée au joueur (`rewardExp`) ;
//   • trade_details : détails des objets échangés (enchantement du livre d'un bibliothécaire, outil
//     enchanté, potion, cuir teint…), lus par lib/details-objet.mjs comme les objets tenus.
// Valeurs : Java = codec `MerchantOffer` du jar 26.3 (désassemblé : uses 0, maxUses 4, rewardExp vrai,
// xp 1 quand le champ manque). Bedrock = champs de l'offre ; absent = valeur non prouvée, non jugée.
// Sens des champs Bedrock relevé sur les mondes natifs (B02 : charbon 15 → 1 émeraude, maxUses 16,
// traderExp 2, rewardExp 1 — les valeurs de la table Java du même échange). `demand` (prix futur) n'est
// pas jugé : la formule Bedrock n'est pas établie. Une offre absente n'est jugée qu'une fois, par
// `trades` ; ces aspects ne comparent que les offres retrouvées (pas de double compte).
export const RETOUR_ECHANGES = 'roundtrip-judged-by-data-Offers';
const nb = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));
const offresBrutes = (sem) => { try { return JSON.parse(sem?.Offers ?? 'null')?.Recipes || []; } catch { return []; } };
const videO = (n) => !n || n === 'minecraft:air' || n === 'air';
const cotes = (ed) => (ed === 'java' ? ['buy', 'buyB', 'sell'] : ['buyA', 'buyB', 'sell']);
const idO = (ed, it) => (it ? (ed === 'java' ? it.id : nomObjetLu(it.Name, it.Damage)) : undefined);
const nbO = (ed, it) => (videO(idO(ed, it)) ? undefined : ed === 'java' ? Number(it.count ?? 1) : Number(it.Count));
const aDetails = (ed, it) => !!it && !videO(idO(ed, it)) && Object.keys(detailsDe(ed, it)).length > 0;
export function offresAvecDetails(ed, sem) { return offresBrutes(sem).some((o) => cotes(ed).some((k) => aDetails(ed, o[k]))); }
/** Aspects d'échange ajoutés à un sujet qui a des offres ; `code` = code de l'aller de `trades`. */
export function aspectsEchanges(ed, sem, code) {
  if (!code || !offresBrutes(sem).length) return {};
  const d = /^(NE|NA):/.test(String(code)) ? code : null;
  const rt = `NE:${RETOUR_ECHANGES}`;
  return {
    trade_uses: { direct: d || 'OFFER_USES', roundtrip: rt },
    ...aspectsConditions(d, rt),
    // Mission 13/12 (K03) : détails des objets échangés jugés même quand la source n'en porte aucun (épée vendue devenue enchantée)
    trade_details: { direct: d || 'OFFER_DETAILS', roundtrip: rt },
  };
}
// Révision 1.13 (contrôle 10, 09/11/2026) : `trade_terms` passait dès que `maxUses` était égal, même quand
// l'expérience n'était pas stockée par la sortie (non prouvée). Une condition = un aspect, chacun jugé ou
// non jugé pour son compte : stock maximal, expérience du villageois, expérience donnée au joueur.
export const CONDITIONS_ECHANGE = { trade_max_uses: ['maxUses'], trade_xp: ['xp'], trade_reward_xp: ['rewardExp'] };
function aspectsConditions(d, rt) {
  return Object.fromEntries(Object.keys(CONDITIONS_ECHANGE).map((k) => [k, { direct: d || 'OFFER_TERMS', roundtrip: rt }]));
}
function termesOffre(ed, o) {
  if (ed === 'java') return { uses: nb(o.uses ?? 0), maxUses: nb(o.maxUses ?? 4), xp: nb(o.xp ?? 1), rewardExp: o.rewardExp === undefined ? 1 : (o.rewardExp === true || Number(o.rewardExp) ? 1 : 0) };
  return { uses: nb(o.uses), maxUses: nb(o.maxUses), xp: nb(o.traderExp), rewardExp: o.rewardExp === undefined ? undefined : (o.rewardExp === true || Number(o.rewardExp) ? 1 : 0) };
}
/** Offres source (débloquées) appariées aux offres de la sortie : mêmes objets, de préférence mêmes quantités. */
export function paireOffres(srcEd, eo, go, tradeTier, tradeTierCible, cartes = null) {
  const dstEd = srcEd === 'java' ? 'bedrock' : 'java';
  const want = srcEd === 'bedrock' && tradeTier !== undefined ? eo.filter((o) => o.tier === undefined || Number(o.tier) <= Number(tradeTier)) : eo;
  const eqId = (a, b) => (videO(a) && videO(b)) || (!videO(a) && !videO(b) && ((srcEd === 'bedrock' && isLegacyBedrockItem(a)) || (equivalents('item', srcEd, a).targets || []).includes(b)));
  const [sa, sb, ss] = cotes(srcEd), [da, db, ds] = cotes(dstEd);
  const memes = (o, x) => eqId(idO(srcEd, o[sa]), idO(dstEd, x[da])) && eqId(idO(srcEd, o[sb]), idO(dstEd, x[db])) && eqId(idO(srcEd, o[ss]), idO(dstEd, x[ds]));
  const qte = (o, x) => nbO(srcEd, o[sa]) === nbO(dstEd, x[da]) && nbO(srcEd, o[ss]) === nbO(dstEd, x[ds]);
  const qteB = (o, x) => nbO(srcEd, o[sb]) === nbO(dstEd, x[db]);
  // Contrôle 2 (09/11/2026) : passes successives sur TOUTES les offres — mêmes objets et mêmes quantités
  // (second ingrédient compris), puis mêmes quantités hors second ingrédient, puis mêmes objets. Avant, la
  // première offre prenait la première cible aux mêmes objets : deux offres réordonnées qui ne diffèrent que
  // par la quantité du second ingrédient étaient appariées en croix (faux écarts).
  // Contre-audit r114 (A30) : AFFECTATION OPTIMALE sur toutes les propriétés pertinentes (lib/appariement.mjs), la même pour
  // tous les aspects d'échange. Avant, la première offre prenait la première cible aux mêmes objets : deux offres identiques en
  // objets et quantités, au stock 4 et 12, permutées dans la sortie, étaient appariées en croix (deux faux écarts de stock).
  // Coût : quantités (prioritaires), puis conditions connues différentes (stock, expérience, usages) ; (A14) à l'aller vers
  // Bedrock, une offre VERROUILLÉE (niveau > TradeTier de la sortie) ne vient qu'en dernier recours.
  const ta = (o) => termesOffre(srcEd, o), tb = (x) => termesOffre(dstEd, x);
  const verrou = (x) => dstEd === 'bedrock' && tradeTierCible !== undefined && x.tier !== undefined && Number(x.tier) > Number(tradeTierCible);
  // R115-05 : critères dans l'ordre — offre accessible, quantités, détails CERTAINS en écart (correspondance de cartes du monde comprise), conditions,
  // puis parties non jugeables ; offres rangées par leur contenu avant l'affectation : permuter la liste ne change plus ni les paires ni les écarts.
  const cleOffre = (o) => JSON.stringify(o, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
  const m = affectationCanonique(want, go, cleOffre, cleOffre, (n, j) => {
    const o = want[n], x = go[j];
    if (!memes(o, x)) return null;
    const a = ta(o), b = tb(x);
    const conds = ['maxUses', 'xp', 'rewardExp', 'uses'].filter((k) => a[k] !== undefined && b[k] !== undefined && a[k] !== b[k]).length;
    // Mission 13/12 (K04) : détails des objets échangés (nom, enchantements…) — deux offres « 5 émeraudes → épée » ne diffèrent que par là
    let det = 0, nj = 0;
    for (const [k1, k2] of [[sa, da], [sb, db], [ss, ds]]) if (o[k1] && x[k2] && (aDetails(srcEd, o[k1]) || aDetails(dstEd, x[k2]))) { const d = ecartsDetails(srcEd, o[k1], x[k2], cartes); det += d.ecarts.length; nj += d.nonJuges.length; }
    return (verrou(x) ? 1e7 : 0) + (qte(o, x) ? 0 : 1e6) + (qteB(o, x) ? 0 : 1e5) + Math.min(99, det) * 1000 + conds * 100 + Math.min(99, nj);
  });
  const pairs = [...m].map(([n, j]) => ({ n, o: want[n], x: go[j], ...(verrou(go[j]) ? { verrouillee: true } : {}) }));
  pairs.sort((a, b) => a.n - b.n);
  return { want, pairs };
}
export function verdictEchanges(aspect, srcEd, e, g, level, cartes = null) {
  const dstEd = srcEd === 'java' ? 'bedrock' : 'java';
  const { pairs } = paireOffres(srcEd, offresBrutes(e.sem), offresBrutes(g.sem), e.trade_tier, g.trade_tier, cartes);
  if (!pairs.length) return notEvaluated('no-matched-offer', { note: 'offres absentes : jugées par trades' });
  const rule = `entity.${aspect}.${level}`;
  let compares = 0;
  const ecarts = [];
  const inconnusTermes = new Set(); let nonJuges = 0;
  const details = []; // (G04) détails non jugés des objets échangés : rendus dans la preuve
  if (aspect === 'trade_details') {
    const [sa, sb, ss] = cotes(srcEd), [da, db, ds] = cotes(dstEd);
    for (const { n, o, x } of pairs) for (const [k1, k2] of [[sa, da], [sb, db], [ss, ds]]) {
      if (!aDetails(srcEd, o[k1]) && !aDetails(dstEd, x[k2])) continue; // (K03) les ajouts de la sortie aussi, objet par objet
      const res = ecartsDetails(srcEd, o[k1], x[k2] ?? {}, cartes); details.push({ ...res, ambigus: 0 });
      compares += res.compares;
      for (const ec of res.ecarts) ecarts.push({ offre: n, objet: idO(srcEd, o[k1]), ...ec });
    }
    if (!compares) { const nj = preuveNonJuges(details); if (!nj.not_judged && !nj.sans_porteur_count && pairs.length) return r(PASS, rule, { compares: 0, judged: 0, offres: pairs.length, note: 'aucun détail de part et d’autre' }); return notEvaluated(nj.not_judged || nj.sans_porteur_count ? 'offer-item-details-not-judgeable' : 'no-matched-offer-with-details', nj); }
  } else {
    const cles = aspect === 'trade_uses' ? ['uses'] : CONDITIONS_ECHANGE[aspect] || ['maxUses', 'xp', 'rewardExp'];
    const inconnus = new Set();
    for (const { n, o, x } of pairs) {
      const a = termesOffre(srcEd, o), b = termesOffre(dstEd, x);
      for (const k of cles) {
        if (a[k] === undefined) continue;
        if (b[k] === undefined) { inconnus.add(k); inconnusTermes.add(k); nonJuges++; continue; }
        compares++;
        if (a[k] !== b[k]) ecarts.push({ offre: n, cle: k, attendu: a[k], observe: b[k] });
      }
    }
    if (!compares) return notEvaluated('target-offer-field-not-stored', { unproven_in_target: [...inconnus], judged: 0, not_judged: nonJuges });
  }
  // Contre-audit r114 (A31) : toute condition INCONNUE de la sortie reste visible, pour CHAQUE aspect (avant : seulement l'ancien
  // `trade_terms`) — nombre et cause ; jamais comptée comme perte, jamais confondue avec une vérification complète.
  const np = inconnusTermes.size ? { unproven_in_target: [...inconnusTermes].sort(), not_judged: nonJuges, complete: false } : details.length ? preuveNonJuges(details) : {};
  const verrouillees = pairs.filter((p) => p.verrouillee).length;
  const vr = verrouillees ? { offres_verrouillees_dans_la_sortie: verrouillees } : {};
  return !ecarts.length ? r(PASS, rule, { compares, judged: compares, offres: pairs.length, ...np, ...vr })
    : r(ecarts.length >= compares ? FAIL : PARTIAL, rule, { compares, judged: compares, offres: pairs.length, ecarts: cap(ecarts, 12), ecarts_count: ecarts.length, ...np, ...vr });
}
export function aDesDetails(ed, objets) {
  return objets.some((it) => { let x; try { x = JSON.parse(it.semantic ?? it.semx); } catch { return false; } return aDetailJugeable(ed, x); });
}
const tenus = (l) => (l || []).map((x) => ({ slot: x.slot, id: (x.item || x).id, count: (x.item || x).count, semantic: (x.item || x).semantic }));

// Audit r114 (C22) : objet au sol Bedrock dont le `Block` porte un état ANCIEN (ex. `sand` + sand_type=red). Le jeu le met à
// jour en le lisant ; revenu sous son nom actuel, ce n'est pas une perte — à condition que ce soit bien LUI : même nombre, nom
// présent dans le registre actuel, et nom formé de l'ancien nom et des valeurs de son état (sand + red → red_sand ;
// stone + andesite_smooth → polished_andesite ; red_flower + allium → allium). Sinon l'écart `Item` garde sa gravité.
const SYNONYMES_ANCIENS = { silver: ['light', 'gray'], smooth: ['polished'] };
// Contre-audit r114 (A10) : valeurs d'état ANCIENNES qui ne changent pas le nom moderne (variante de base) — seules celles-là
// permettent de revenir sous le MÊME nom. Avant, même nom et même nombre suffisaient : du sable rouge ancien (sand_type=red)
// revenu en sable ordinaire était « plausible ».
const VALEURS_DE_BASE = new Set(['normal', 'default', 'stone', 'oak', 'white', 'top', 'bottom', 'none', 'north', 'south', 'east', 'west', 'up', 'down', 'x', 'y', 'z', 'false', 'true', '0']);
/** true : modernisation native plausible ; false : incompatible ; null : inconnue (aucun référentiel, ni équivalence ni perte). */
export function modernisationPlausible(src, dst) {
  if (!src || !dst || Number(src.Count) !== Number(dst.Count)) return false;
  const nom = (x) => String(x ?? '').replace(/^minecraft:/, '');
  const a = nom(src.Name), b = nom(dst.Name); const reg = bedrockRegistry();
  if (!reg.items.has(`minecraft:${b}`) && !reg.blocks.has(`minecraft:${b}`)) return false;
  const valeurs = Object.values(src.Block?.states || {}).filter((v) => typeof v === 'string');
  const distinctives = valeurs.filter((v) => !VALEURS_DE_BASE.has(v));
  if (a === b) return !distinctives.length; // même nom : seulement si l'état ancien ne portait que la variante de base
  const jetons = new Set([...a.split('_'), 'block']);
  for (const v of valeurs) for (const t of v.split('_')) { jetons.add(t); for (const y of SYNONYMES_ANCIENS[t] || []) jetons.add(y); }
  if (!b.split('_').every((t) => jetons.has(t))) return false;
  // le nouveau nom doit porter la variante (au moins un jeton d'une valeur distinctive) ; sinon : non prouvé
  const porte = distinctives.some((v) => v.split('_').some((t) => b.split('_').includes(t) || (SYNONYMES_ANCIENS[t] || []).some((y) => b.split('_').includes(y))));
  return distinctives.length && !porte ? false : distinctives.length ? true : null;
}
// (A10) propriétés de la pile hors identité mise à jour (nom, `Block`, valeur de donnée) : nombre, tag (nom, enchantements…).
const residuel = (it) => JSON.stringify({ Count: Number(it?.Count ?? 0), tag: it?.tag ?? null });
function preuveObjetAncien(srcEd, keys, e, g) {
  if (srcEd !== 'bedrock' || !keys.includes('Item')) return {};
  let a, b; try { a = JSON.parse(e.sem?.Item ?? 'null'); b = JSON.parse(g.sem?.Item ?? 'null'); } catch { return {}; }
  const st = a?.Block?.states; if (!a?.Block?.name || !st || typeof st !== 'object') return {};
  const reg = bedrockRegistry(); if (!reg.blocks.has(a.Block.name)) return {};
  const cles = reg.blockStateKeys.get(a.Block.name) || [];
  if (!Object.keys(st).some((k) => !cles.includes(k))) return {};
  // (A10) la modernisation n'excuse que l'identité : nom, description, enchantements… de la pile restent jugés séparément.
  const resteOk = !!b && residuel(a) === residuel(b);
  const p = modernisationPlausible(a, b);
  return { legacy_item: { plausible: p === true && resteOk ? true : p === null && resteOk ? null : false, modernisation: p, proprietes_residuelles_identiques: resteOk, attendu: `${a.Name} x${a.Count}`, observed: b ? `${b.Name} x${b.Count}` : null } };
}
/**
 * (R115-08) Cavaliers Java : clés AJOUTÉES par la sortie et inconnues du jeu, à toute profondeur (`Passengers[0].X`). Rend { cles, egaux } — `egaux` :
 * sans elles, les cavaliers sont identiques. Les autres différences restent des écarts.
 */
function cavaliersConnus(ed, aSem, bSem) {
  const lire = (s) => { try { return JSON.parse(s ?? 'null'); } catch { return undefined; } }; const a = lire(aSem), b = lire(bSem), cles = [];
  if (!Array.isArray(a) || !Array.isArray(b)) return { cles, egaux: false };
  const nettoyer = (x, y, chemin) => y.map((v, i) => { const u = x?.[i]; if (!v || typeof v !== 'object' || !u) return v; const o = {}; for (const [k, w] of Object.entries(v)) { if (!(k in u) && cleInconnueDuJeu(ed, k)) { cles.push(`${chemin}[${i}].${k}`); continue; } o[k] = k === 'Passengers' && Array.isArray(w) ? nettoyer(u.Passengers, w, `${chemin}[${i}].Passengers`) : w; } return o; });
  const canon = (z) => JSON.stringify(z, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
  const net = nettoyer(a, b, 'Passengers'); return { cles, egaux: cles.length > 0 && canon(net) === canon(a) };
}
const same0 = (level) => level === 'roundtrip';
// Contre-audit r114 (A06) : passagers au retour (même édition que la source Bedrock) — identité, rôle (ordre).
export function liensRetour(e, g, ctx) {
  const ms = ctx.sourceEdition === 'bedrock' ? ctx._relations?.montures?.source : null, mr = ctx._relations?.montures?.roundtrip;
  if (!ms || !mr) return { liensDiff: false, liensNonEtablis: 0 };
  const us = ms.uids?.get(String(e.uuid)) || [], ug = mr.uids?.get(String(g.uuid)) || [];
  if (!us.length && !ug.length) return { liensDiff: false, liensNonEtablis: 0 };
  const app = ctx._entityMatch?.roundtrip, parUuid = ctx._relations?.sujetParUuid;
  const attendus = us.map((u) => { const sj = parUuid?.get(String(u)); const t = sj && app?.get(sj.id); return t?.facts?.uuid !== undefined ? String(t.facts.uuid) : null; });
  if (attendus.every((x) => x !== null)) return { liensDiff: attendus.join(',') !== ug.map(String).join(','), liensNonEtablis: 0 };
  const types = (m, uid) => (m.get(String(uid)) || []).join(',');
  return types(ms, e.uuid) !== types(mr, g.uuid) ? { liensDiff: true, liensNonEtablis: 0 } : { liensDiff: false, liensNonEtablis: us.length };
}
// Contre-audit r114 (A29) : `Motion` / `Rotation` restent volatils pour une créature (l'IA les réécrit au premier tick), mais pour
// un projectile ou un véhicule ils SONT l'état sauvegardé (trajectoire, cap) : une flèche revenue immobile n'est plus la même.
const PROJECTILE = /^minecraft:(arrow|spectral_arrow|trident|thrown_trident|fireball|small_fireball|dragon_fireball|wither_skull|wither_skull_dangerous|snowball|egg|ender_pearl|potion|splash_potion|lingering_potion|experience_bottle|xp_bottle|wind_charge|wind_charge_projectile|breeze_wind_charge|shulker_bullet|llama_spit|firework_rocket|fireworks_rocket|fishing_bobber|fishing_hook)$/;
const VEHICULE = /^minecraft:(\w+_)?(boat|chest_boat|raft|chest_raft|minecart)$|^minecraft:(chest|furnace|hopper|tnt|command_block)_minecart$/;
/** Contre-audit r114 (A29) : classes d'état physique (lib/facts.mjs physiqueEntite) qui diffèrent entre source et retour. */
export function physiqueRetour(e, g) {
  const D = { feu: false, noyade: false, chute: 0, portail: false };
  const a = { ...D, ...(e?.physique || {}) }, b = { ...D, ...(g?.physique || {}) };
  return Object.keys(D).filter((k) => a[k] !== b[k]).map((k) => ({ feu: 'Fire', noyade: 'Air', chute: 'FallDistance', portail: 'PortalCooldown' })[k]);
}
export function mouvementRetour(e, g) {
  const id = String(e?.id || '');
  const proj = PROJECTILE.test(id), veh = VEHICULE.test(id);
  const m0 = Array.isArray(e?.motion) && e.motion.some((x) => Math.abs(Number(x)) > 1e-9);
  if (!proj && !veh) return { motion: false, rotation: false, nonJuge: m0 ? 'Motion (créature : réécrit par le jeu, non jugé)' : null };
  const vec = (v) => (Array.isArray(v) ? v.map(Number) : [0, 0, 0]);
  const a = vec(e.motion), b = vec(g?.motion);
  const motion = a.some((x, k) => Math.abs(x - (b[k] ?? 0)) > 1e-6);
  const ang = (x) => ((((Number(x) % 360) + 540) % 360) - 180);
  const ra = Array.isArray(e?.rotation) ? e.rotation : null, rb = Array.isArray(g?.rotation) ? g.rotation : null;
  const rotation = !!ra && (!rb || Math.abs(ang(ra[0] - rb[0])) > 0.5 || (proj && Math.abs(Number(ra[1] ?? 0) - Number(rb[1] ?? 0)) > 0.5));
  return { motion, rotation, nonJuge: null };
}
/** Objet d'un cadre, d'une édition à l'autre : même objet (table d'identité), même nombre, même rotation (0–7). */
export function cadreVerdict(srcEd, a, b, regle, cartes = null) {
  // Contre-audit r114 (A32) : état vide / occupé dans les deux sens — un cadre vide qui reçoit un objet n'est plus le même.
  if (!a) return !b ? r(PASS, `${regle}.empty-stays-empty`) : r(FAIL, `${regle}.filled`, { attendu: 'cadre vide', observed: b });
  if (!b) return r(FAIL, regle, { attendu: a, observed: 'no item in frame' });
  const okId = (equivalents('item', srcEd, a.item).targets || [a.item]).includes(b.item);
  // détails de l'objet (registre r114 reconstruit le 06/12 : avant, `a.details` absent = non comparés) ; (A32) détails AJOUTÉS
  // (enchantement, nom…) comptés aussi, comme pour les piles (lib/details-objet.mjs detailsAjoutes).
  const compares = okId ? Object.entries(a.details || {}).map(([k, v]) => [k, comparerDetail(srcEd, k, v, b.details?.[k], cartes)]) : [];
  // (G04) détails de l'objet encadré qui ne peuvent pas être jugés : dits et comptés, jamais confondus avec du conforme.
  // Mission 13/12 (K05) : TOUTES les parties non jugées / sans porteur des détails, à toute profondeur (lib/details-objet.mjs parties),
  // et les unités jugées comptées une par une : objet, nombre, rotation, puis chaque détail entièrement jugé.
  const pts = compares.map(([k, c]) => [k, parties(c), c]); // (R115-04) détails en écart compris : leurs inconnues restent
  const nonJuges = okId ? [...pts.flatMap(([k, p]) => p.nj.map((x) => `${k}:${x}`)), ...ajoutsIncertains(a.details || {}, b.details || {}).map((k) => `${k}:added-effect-not-proven`)] : [];
  const sansPorteur = pts.flatMap(([k, p]) => p.inc.map((x) => `${k}:${x}`));
  const jugesDetails = compares.filter(([, c]) => !c.ok || (!parties(c).nj.length && !c.incompatible)).length + detailsAjoutes(a.details || {}, b.details || {}).length;
  const np = { compares: 3 + jugesDetails, judged: 3 + jugesDetails, ...(nonJuges.length ? { not_judged: nonJuges.length, non_juges_exemples: cap(nonJuges, 6) } : {}), ...(sansPorteur.length ? { sans_porteur: sansPorteur, sans_porteur_count: sansPorteur.length } : {}) };
  const ecarts = okId ? [...compares.filter(([, c]) => !c.ok).map(([k, c]) => ({ detail: k, observe: c.observe, ...(c.ecarts ? { differs: cap(c.ecarts, 8) } : {}) })),
    ...detailsAjoutes(a.details || {}, b.details || {}).map((k) => ({ detail: k, observe: b.details[k], ajoute: true }))] : [];
  const ok = okId && a.count === b.count && (a.rotation & 7) === (b.rotation & 7) && !ecarts.length;
  return ok ? r(PASS, regle, np) : r(okId ? PARTIAL : FAIL, regle, { attendu: a, observed: b, ...(ecarts.length ? { ecarts } : {}), ...np });
}
/** Orientation d'un porte-armure (Java et Bedrock : lacet en degrés, même sens) à 0,5° près. */
export function rotationPorteArmure(e, g) {
  if (!/armor_stand$/.test(String(e?.id)) || !Array.isArray(e.rotation) || !Array.isArray(g?.rotation)) return [];
  const m = (x) => (((x % 360) + 540) % 360) - 180;
  return [{ k: 'Rotation', sv: m(e.rotation[0]), tv: m(g.rotation[0]), ok: Math.abs(m(e.rotation[0] - g.rotation[0])) <= 0.5 }];
}

const DIMS_B = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
/** Entités non décodées là où celle-ci pouvait se trouver : tout chunk à portée d'appariement (R115-01 : avant, le seul chunk de départ). */
function entitesIllisibles(view, dim, pos, id = null, R = 0) {
  if (id === 'minecraft:parrot' && view._epaulesIllisibles) return true; // perroquet d'épaule : rangé dans le fichier d'un joueur
  if (!Array.isArray(pos) || pos.length !== 3) return false; const w = view.world;
  for (const cx of new Set([pos[0] - R, pos[0] + R].map((v) => Math.floor(v / 16)))) for (const cz of new Set([pos[2] - R, pos[2] + R].map((v) => Math.floor(v / 16))))
    if (view.edition === 'bedrock' ? w.acteursIllisibles?.(DIMS_B[dim], cx, cz) : w.chunkIllisible?.(dim, cx, cz, 'entities') || w.chunkIllisible?.(dim, cx, cz, 'region')) return true;
  return false;
}
export async function evaluate(subject, ctx) {
  const res = {};
  const e = subject.expected;
  for (const level of ['direct', 'roundtrip']) {
    const view = ctx[level]; const voisins = level === 'direct' ? ctx._blocsPartages?.get(cleBloc(subject)) : null;
    const autrePorteur = voisins?.length > 1 && view?.world && (await porteurDuBloc(voisins, view, ctx)) !== String(subject.id);
    for (const [aspect, spec] of Object.entries(subject.aspects)) {
      res[aspect] ||= {};
      const code = spec[level];
      let out;
      if (level === 'roundtrip' && !view) out = notEvaluated(REASON.NO_ROUNDTRIP);
      else if (!view.world) out = r(FAIL, `entity.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN });
      // Règle 59 (MCCB 2026-11) : `data` À L'ALLER est jugé par la table inter-éditions (lib/cross-data.mjs).
      else if (code.startsWith('NE:') && !(aspect === 'data' && level === 'direct' && code === `NE:${REASON.NO_RULE}` && !/^(NA|NE|CROSS):/.test(String(subject.aspects.identity?.direct || '')))) out = notEvaluated(code.slice(3)); // (N03)
      else if (code.startsWith('NA:')) out = r(NOT_APPLICABLE, `entity.${aspect}.${code.slice(3)}`);
      else if (aspect === 'frame_item' && code === 'FRAME_ITEM' && !same0(level)) {
        // Cadre Java (entité) → cadre Bedrock (bloc + bloc-entité au même bloc) : objet, nombre et rotation.
        const t = await view.blockEntityAt(subject.locator.dim, e.pos.map(Math.floor)); const cartes = await tablesCartes(ctx, 'direct');
        // Mission 13/12 (N06) : bloc-entité du cadre non décodé = représentation inconnue ; enregistrements contradictoires = un verdict commun ou non évalué
        if (t?.illisible) out = notEvaluated('target-block-entity-data-unreadable');
        else if (autrePorteur) out = r(FAIL, 'entity.frame_item.direct', { attendu: e.frame ?? null, observed: 'block already stands for another source frame' });
        else { const v = (t?.variantes || [t]).map((x) => cadreVerdict(ctx.sourceEdition, e.frame, x?.facts?.frame, 'entity.frame_item.direct', cartes)); const cle = (x) => (x.evaluated ? x.status : `NE:${x.reason}`); out = v.every((x) => cle(x) === cle(v[0])) ? v[0] : notEvaluated('contradictory-duplicate-block-entities', { verdicts: v.map(cle) }); }
      } else if (code.startsWith('CROSS:')) {
        const want = code.slice(6).replace(/^block:/, '');
        const ou = { dim: subject.locator.dim, pos: e.pos.map(Math.floor) }, b = await readBlock(view.edition, view.world, ou), pb = await lectureImpossible(view.edition, view.world, ou);
        out = pb ? notEvaluated(pb) : b && b.name === want && autrePorteur ? r(FAIL, 'entity.identity.cross-family-block.already-stands-for-another-entity', { observed: b.name, sujets_au_meme_bloc: voisins.length }) : b && b.name === want ? faceCadre(e.data?.Facing, b.states?.facing_direction, 'entity.identity.cross-family-block') : r(FAIL, 'entity.identity.cross-family-block', { observed: b?.name ?? 'chunk-missing' });
      } else {
        const t = ctx._entityMatch?.[level]?.get(subject.id);
        const texte = level === 'direct' ? ctx._textesPortes?.get(subject.id) : null; // (R127-9) rien d'autre que ce texte n'est visible à la source
        // Révision 1.12 : créature absente — ses échanges sont déjà comptés perdus par `identity` et `trades` ;
        // leur état et leurs détails ne sont pas comptés une troisième fois.
        // (R127-23) ses ÉTIQUETTES aussi comptent : une commande `@e[tag=…]` ne trouverait plus le texte
        const etiquettes = texte && aspect === 'data' ? (e.tags || []).filter((x) => !(texte.facts.tags || []).includes(x)) : [];
        if (etiquettes.length) out = r(PARTIAL, 'entity.data.floating-text-carried-by-pack.tags-lost', { observed: texte.facts.id, differing_keys: ['Tags'], perdues: cap(etiquettes, 12), count: etiquettes.length });
        else if (texte) out = r(ADAPTED, `entity.${aspect}.floating-text-carried-by-pack`, { observed: texte.facts.id });
        else if (!t && /^trade_(uses|terms|details|max_uses|xp|reward_xp)$/.test(aspect)) out = notEvaluated('entity-not-found-judged-by-identity-and-trades');
        // (audit r114 : l'aspect `details` existe pour toute entité qui porte des objets ; si elle est absente et que ses objets
        //  n'ont aucun détail, il n'y a rien de plus à compter que ce qu'`identity` et `equipment` comptent déjà)
        // R122c-P2X (contre-audit n° 6, comptage multiple) : objet au sol perdu — ses détails (enchantements, contenu…) comptent comme ceux d'une
        // créature (`details`) ; seul un objet SANS détail jugeable reste non évalué (rien de plus à perdre). Avant : toujours non évalué.
        else if (!t && aspect === 'item_details' && !aDesDetails(ctx.sourceEdition, [{ semantic: e.sem?.Item }])) out = notEvaluated('entity-not-found-judged-by-identity');
        else if (!t && aspect === 'details' && !aDesDetails(ctx.sourceEdition, [...(e.equipment || []), ...(e.inventory || [])])) out = notEvaluated('entity-not-found-judged-by-identity');
        // (F09) le chunk de la sortie porte des entités que ce lecteur n'a pas pu décoder : pas une perte certaine
        else if (!t && entitesIllisibles(view, subject.locator.dim, e.pos, e.id, MATCH_RADIUS[level])) out = notEvaluated('target-chunk-entities-unreadable');
        else if (!t) out = r(FAIL, `entity.${aspect}.${level}`, { observed: 'no matching entity' });
        else {
          const g = t.facts;
          const same = level === 'roundtrip';
          switch (aspect) {
            case 'identity': out = r(PASS, `entity.identity.${level}`, same ? {} : { observed: g.id }); break;
            case 'position': {
              const tol = POSITION_TOLERANCE[level];
              const d = [0, 1, 2].map((i) => +(g.pos[i] - e.pos[i]).toFixed(4));
              const ok = Math.abs(d[0]) <= tol.horizontal && Math.abs(d[2]) <= tol.horizontal && Math.abs(d[1]) <= tol.vertical;
              out = r(ok ? PASS : FAIL, `entity.position.${level}`, ok && !same ? {} : { delta: d });
              break;
            }
            case 'custom_name': out = g.custom_name === e.custom_name ? r(PASS, `entity.custom_name.${level}`) : r(FAIL, `entity.custom_name.${level}`, { observed: g.custom_name ?? null }); break;
            case 'baby': out = g.baby === true ? r(PASS, `entity.baby.${level}`) : r(FAIL, `entity.baby.${level}`, { observed: g.baby ?? null }); break;
            case 'health':
              // MCCB 2026-12 (B-1) : santé non écrite par une sortie Bedrock = valeur FIXE de l'entité dans le serveur officiel
              // (composant `minecraft:health`, docs/reference/bedrock-bds-refs.v1.json) ; une plage (cheval) reste non jugée.
              if (g.health === undefined && view.edition === 'bedrock' && SANTE_BDS[g.id]) g.health = SANTE_BDS[g.id].value;
              // Audit O8 (06/12/2026) : santé définie par groupe de composants selon l'apprivoisement (chat : sauvage 10,
              // apprivoisé 20). Groupes par taille (slime, cube de magma) : taille non lue ici → reste non jugé.
              if (g.health === undefined && view.edition === 'bedrock' && REFS_BDS.sante_par_groupe?.[g.id]) {
                const grp = REFS_BDS.sante_par_groupe[g.id]; const k = Object.keys(grp).find((n) => (g.tamed === true ? /_tame$/ : /_wild$/).test(n));
                if (k) g.health = grp[k];
              }
              // Santé tirée au hasard par le jeu (plage : cheval 15–30) quand la sortie ne l'écrit pas : la valeur source est perdue.
              if (g.health === undefined && view.edition === 'bedrock' && REFS_BDS.sante_plage?.[g.id]) { out = r(FAIL, `entity.health.${level}.game-rerolls-range`, { observed: 'not stored', plage: REFS_BDS.sante_plage[g.id] }); break; }
              if (g.health === undefined) { out = notEvaluated('target-stores-no-health-value', { observed: null }); break; }
              // Règle 59 : vie maximale différente selon l'édition (flétrisseur : 300 Java, 450 relevé sur
              // monde Bedrock natif) → la PROPORTION de vie est comparée, pas le nombre.
              if (!same && (VIE_MAX_PAR_EDITION.has(e.id) || VIE_MAX_PAR_EDITION.has(g.id))) {
                const srcMax = vieMaxDe(ctx.sourceEdition, e) ?? vieMaxNative(ctx.sourceEdition, e.id, e), dstMax = vieMaxDe(view.edition, g) ?? vieMaxNative(view.edition, g.id, g); // (R122-C2)
                if (!(srcMax > 0) || !(dstMax > 0)) { out = notEvaluated('max-health-not-stored', { observed: g.health }); break; }
                const ok = Math.abs(g.health / dstMax - e.health / srcMax) <= 0.01;
                out = ok ? r(PASS, `entity.health.${level}.scaled`) : r(FAIL, `entity.health.${level}.scaled`, { observed: g.health, observed_max: dstMax, expected_max: srcMax });
                break;
              }
              out = Math.abs(g.health - e.health) <= HEALTH_TOLERANCE[level] ? r(PASS, `entity.health.${level}`) : r(FAIL, `entity.health.${level}`, { observed: g.health, ...(g.max_health !== undefined ? { observed_max: g.max_health } : {}) });
              break;
            case 'tamed': out = g.tamed === true ? r(PASS, `entity.tamed.${level}`) : r(FAIL, `entity.tamed.${level}`, { observed: g.tamed ?? null }); break;
            case 'equipment':
            case 'inventory': {
              // Rule 40: items under a legacy Bedrock name have no identity reference — left
              // out of the comparison; nothing left to compare = NOT_EVALUATED.
              const tous = aspect === 'equipment' ? e.equipment : e.inventory;
              const src = tous.filter((x) => !(ctx.sourceEdition === 'bedrock' && isLegacyBedrockItem(x.id)));
              const anciens = tous.filter((x) => !src.includes(x));
              if (!src.length) { out = notEvaluated(LEGACY_ITEM); break; }
              const exp = src.map((x) => ({ ...x, targets: same ? null : equivalents('item', ctx.sourceEdition, x.id).targets }));
              let got = (aspect === 'equipment' ? g.equipment : g.inventory.map((x) => ({ slot: x.slot, item: x })))
                .map((x) => ({ slot: x.slot, item: { id: x.item.id, count: x.item.count, sem: x.item.snbt, semx: x.item.semantic } }));
              // Rule 41 (audit 2026-09-25): entities are not loaded by the game in MCCB (only
              // upgraded), so an item id the Java 26.3 registry does not know was counted as
              // present — the game DELETES it. It is removed before comparing, as the game does.
              if (view.edition === 'java') got = got.filter((x) => javaRegistry().items.has(x.item.id));
              const m = heldCompare(aspect, e.id, ctx.sourceEdition, exp, got, same);
              // Audit r114 (I31) : un objet source au nom ANCIEN n'est pas jugé (règle 40), mais sa pile renommée par le jeu
              // ou par le convertisseur ne doit pas être comptée « en trop » : chaque ancien excuse UNE pile en trop, de même
              // nombre (et de même emplacement quand il est connu).
              if (anciens.length && m.extra?.length) {
                for (const a of anciens) {
                  const sl = a.slot ?? null;
                  let k = sl !== null ? m.extra.findIndex((x) => x.count === a.count && x.slot === sl) : -1;
                  if (k < 0 && (sl === null || (aspect === 'inventory' && !positionalInventory(e.id)))) k = m.extra.findIndex((x) => x.count === a.count);
                  if (k >= 0) m.extra.splice(k, 1);
                }
                if (m.status !== null && !m.wrong?.length && !m.extra.length) m.status = PASS;
              }
              if (m.status === null) { out = notEvaluated(m.reason, { matched_without_position: m.unverified, expected: m.of }); break; }
              // R128-98 (règle 484) : clé `Slot` laissée dans une pièce d'équipement Java — l'emplacement est déjà la clé de `equipment`, le jeu ignore puis efface celle-ci (vu en jeu)
              if (aspect === 'equipment' && view.edition === 'java' && m.wrong?.length) {
                const n = m.wrong.length; m.wrong = m.wrong.filter((w) => !(w.observed === w.id && w.differs?.length === 1 && w.differs[0] === 'Slot'));
                if (m.wrong.length < n) m.status = !m.wrong.length && !m.extra?.length ? PASS : PARTIAL;
              }
              // Audit r114 (I32) : le tri par gravité lit `internal_only`, calculé ICI sur la liste complète (la preuve
              // `wrong` est tronquée à 12 piles et `differs` à 8 champs).
              const interne = (m.wrong?.length || 0) > 0 && !m.extra?.length && m.wrong.every((w) => w.observed && w.observed === w.id && !w.contenu);
              out = r(m.status, `entity.${aspect}.${level}`, m.status === PASS ? (anciens.length ? { legacy_not_judged: anciens.length } : {}) : { internal_only: interne, wrong_count: m.wrong?.length || 0, ...(anciens.length ? { legacy_not_judged: anciens.length } : {}), observed: cap(got, 12).map((x) => `${x.slot ?? '-'}:${x.item.id}x${x.item.count}`), ...(m.wrong?.length ? { wrong: cap(m.wrong, 12) } : {}), ...(m.extra?.length ? { extra: cap(m.extra, 12), extra_count: m.extra.length } : {}), ...(m.technical_only ? { technical_only: true } : {}) });
              break;
            }
            case 'trades': {
              const go = g.offers || [];
              // Rule 40 here too (MCCB 2026-11, R01 wandering traders): a source offer item under a
              // legacy Bedrock name (`sapling`, `red_flower`, variant in the aux value) has no neutral
              // rename table — its identity is not judged, its counts still are.
              const eqId = (a, b) => (ctx.sourceEdition === 'bedrock' && isLegacyBedrockItem(a) && b !== undefined)
                || (same ? a === b : (a === undefined && b === undefined) || (equivalents('item', ctx.sourceEdition, a).targets || []).includes(b));
              // Rule 58: the source offers are read from the fixture's stored `Offers` (all costs:
              // the fixture's `offers` summary dropped the second cost's count and Bedrock's
              // buyCountA / buyCountB), with the same reader as the target (lib/facts.mjs).
              const eo = e.sem?.Offers ? tradeOffers(ctx.sourceEdition, JSON.parse(e.sem.Offers)) : e.offers;
              // Direct: every source offer must exist (Bedrock also stores the offers of
              // locked higher tiers, so extra target offers are noted, not penalised); first and
              // second cost (item and count) and the result (item and count).
              // Round trip: the offer list must come back identical, in order — every cost field
              // the edition stores (Bedrock: also buyCountA / buyCountB).
              // MCCB 2026-11 (B02, vérifié en jeu par l'utilisateur) : un villageois Bedrock
              // REMISÉ affiche `buyCountA` / `buyCountB` (prix après remise), pas le prix de base
              // `buyA.Count`. En direct, le prix Java (stocké ou avec `specialPrice`) peut donc
              // valoir l'un ou l'autre ; au retour, la règle stricte reste.
              // Le prix de base stocké par Bedrock n'inclut pas la remise de SOIN : le jeu la calcule
              // à l'affichage. Réputation plafonnée comme dans Java 26.3 (`GossipType` :
              // minor_positive plafond 25, major_positive ×5 plafond 20) ; remise d'un échange =
              // ⌊réputation × priceMultiplierA⌋, prix affiché ≥ 1.
              const nb = (k) => Math.abs(Number(e.sem?.[k] ?? 0)) || 0;
              const rep = Math.min(nb('LowTierCuredDiscount'), 25) + nb('NearbyCuredDiscount') + 5 * Math.min(nb('HighTierCuredDiscount'), 20);
              const affiche = (o) => (rep && o.pmA ? Math.max(1, o.buyCount - Math.floor(rep * o.pmA)) : undefined);
              const prixOk = (o, x, base, remise, jc) => o[base] === x[base]
                || (!same && ctx.sourceEdition === 'bedrock' && o[remise] !== undefined && (o[remise] === x[base] || o[remise] === jc))
                || (!same && ctx.sourceEdition === 'bedrock' && base === 'buyCount' && affiche(o) !== undefined && (affiche(o) === x[base] || affiche(o) === jc))
                // Monde ancien (R01) : `buyA.Count` garde une remise périmée, plus basse que le prix de
                // base `buyCountA` ; le jeu recalcule le prix affiché (vérifié en jeu le 02/11/2026 : mêmes
                // prix dans les 3 mondes). Tout prix entre les deux est le même échange.
                || (!same && ctx.sourceEdition === 'bedrock' && base === 'buyCount' && o.buyCountA !== undefined && o.buyCount < o.buyCountA
                  && x[base] >= o.buyCount && x[base] <= o.buyCountA);
              const same4 = (o, x) => x && eqId(o.buy, x.buy) && eqId(o.sell, x.sell) && eqId(o.buyB, x.buyB)
                && prixOk(o, x, 'buyCount', 'buyCountA', x.buyCountEff) && prixOk(o, x, 'buyBCount', 'buyCountB', undefined) && o.sellCount === x.sellCount
                && (!same || (o.buyCountA === x.buyCountA && o.buyCountB === x.buyCountB));
              let ok = 0;
              // A Bedrock source also stores locked higher-tier offers: in direct only the
              // unlocked ones (tier <= TradeTier) are expected in Java.
              const want = !same && ctx.sourceEdition === 'bedrock' && e.trade_tier !== undefined
                ? eo.filter((o) => o.tier === undefined || o.tier <= e.trade_tier) : eo;
              // Aller-retour, monde ancien (R01) : `buyA.Count` source = remise périmée, rendue au
              // retour comme le prix de base `buyCountA` (inchangé). Le jeu recalcule le prix affiché
              // (vérifié en jeu le 02/11/2026) : différence TECHNIQUE, comptée à part.
              const perime = (o, x) => same && ctx.sourceEdition === 'bedrock' && x && o.buyCountA !== undefined && o.buyCount < o.buyCountA
                && x.buyCount !== o.buyCount && x.buyCount >= o.buyCount && x.buyCount <= o.buyCountA && same4(o, { ...x, buyCount: o.buyCount });
              let tech = 0;
              if (same) want.forEach((o, i) => { if (same4(o, go[i])) ok++; else if (perime(o, go[i])) tech++; });
              // Audit r114 (I24) : offres EN PLUS à l'aller. Bedrock garde les offres des niveaux pas encore atteints
              // (`tier` > `TradeTier`) : celles-là ne sont pas des ajouts. Toute autre offre que la source n'a pas — offre
              // Bedrock d'un niveau atteint, ou n'importe quelle offre Java (Java ne stocke aucune offre verrouillée) — est un
              // échange inventé, accessible tout de suite.
              let enPlus = 0, verrouillees = 0;
              if (!same) {
                // Contre-audit r114 (A14) : vers Bedrock, une offre retrouvée mais VERROUILLÉE (niveau > TradeTier de la sortie) ne
                // conserve pas un échange disponible tout de suite : cherchée d'abord parmi les offres accessibles, comptée à part.
                const accessible = (x) => view.edition !== 'bedrock' || g.trade_tier === undefined || x.tier === undefined || Number(x.tier) <= Number(g.trade_tier);
                // (même défaut que F04) affectation exclusive : le plus d'offres retrouvées, accessibles d'abord — avant, la première qui convient
                const m = affectation(want.length, go.length, (a, b) => (same4(want[a], go[b]) ? (accessible(go[b]) ? 0 : 1) : null));
                for (const b of m.values()) if (accessible(go[b])) ok++; else verrouillees++;
                const prises = new Set(m.values()), pool = go.filter((_, b) => !prises.has(b));
                // offres VERROUILLÉES de la source Bedrock (hors `want`) rendues accessibles en Java : comptées aussi
                enPlus = view.edition === 'bedrock' ? (g.trade_tier === undefined ? 0 : pool.filter((x) => x.tier === undefined || Number(x.tier) <= Number(g.trade_tier)).length) : pool.length;
              }
              // (R128-46) sortie Bedrock dont la table d'échanges contredit le métier : le jeu remplace toutes les offres au chargement
              if (!same && view.edition === 'bedrock' && want.length && g.sem && tableEchanges(plainOf(g)) === 'incoherente') { out = r(FAIL, 'entity.trades.direct.table-replaced-by-the-game', { matching_offers: 0, expected_offers: want.length, observed_offers: go.length, trade_table: g.sem.TradeTablePath }); break; }
              const st = ok === want.length && (!same || go.length === want.length) && !enPlus ? PASS : ok + tech + verrouillees ? PARTIAL : FAIL;
              const techOnly = st !== PASS && tech > 0 && ok + tech === want.length && go.length === want.length;
              out = r(st, `entity.trades.${level}`, st === PASS ? {} : { matching_offers: ok, expected_offers: want.length, observed_offers: go.length, ...(enPlus ? { extra_accessible_offers: enPlus } : {}), ...(verrouillees ? { offres_retrouvees_verrouillees: verrouillees } : {}), ...(tech ? { stale_discount_offers: tech } : {}), ...(techOnly ? { technical_only: true } : {}) });
              break;
            }
            case 'frame_item': out = r(PASS, 'entity.frame_item.same-family-not-applicable'); break;
            case 'trade_uses': case 'trade_terms': case 'trade_details': case 'trade_max_uses': case 'trade_xp': case 'trade_reward_xp':
              // (R115-05) mêmes tables pour TOUS les aspects d'échange : ils lisent la même correspondance d'offres
              out = verdictEchanges(aspect, ctx.sourceEdition, e, g, level, aspect === 'trade_details' || porteCarte(e.sem?.Offers) || porteCarte(g.sem?.Offers) ? await tablesCartes(ctx, level) : null);
              break;
            case 'item_details': {
              let a, b; try { a = JSON.parse(e.sem?.Item ?? 'null'); b = JSON.parse(g.sem?.Item ?? 'null'); } catch { a = null; }
              if (!a || !b) { out = !a ? notEvaluated('source-ground-item-unreadable') : r(FAIL, `entity.item_details.${level}`, { observed: 'no item' }); break; }
              const x = ecartsDetails(ctx.sourceEdition, a, b, await tablesCartes(ctx, level));
              out = verdictDetails([{ ...x, objets: 1, introuvables: 0, apparies: 1, ambigus: 0 }], `entity.item_details.${level}`);
              break;
            }
            case 'details': {
              const cartes = await tablesCartes(ctx, level);
              const opt = { parCase: true, cartes };
              const a = verdictDetailsTenus(ctx.sourceEdition, e.equipment || [], tenus(g.equipment), opt);
              const b = verdictDetailsTenus(ctx.sourceEdition, e.inventory || [], tenus(g.inventory), { parCase: positionalInventory(e.id), cartes });
              out = verdictDetails([a, b], `entity.details.${level}`);
              break;
            }
            case 'data': {
              if (!same) {
                const v = crossData('entity', ctx.sourceEdition, e, g, [e.id, ...(e.targets || [])], { source: e.motion, target: g.motion },
                  [...relationsAller(ctx.sourceEdition, view.edition, e, g, ctx._relations), ...rotationPorteArmure(e, g), ...verifierPose(ctx.sourceEdition, e, g),
                    ...ajoutsAller(e, g, view.edition === 'java' ? (id) => javaRegistry().items.has(id) : null), ...memoireAjoutee(ctx.sourceEdition, e, g, ctx._relations)],
                  { dim: subject.locator?.dim, passagerJava: ctx.sourceEdition === 'java' ? !!ctx._relations?.passagersSource?.has(String(e.uuid)) : !!ctx._relations?.passagersDirect?.has(String(g.uuid)) });
                out = v || notEvaluated(code.startsWith('NE:') ? code.slice(3) : 'no-cross-edition-data-rule');
                break;
              }
              // Audit r114 (I20) : clé de la sortie seule ET absente des chaînes du jeu = balise probablement privée d'un convertisseur.
              // Décision du 09/12/2026 : cette absence ne PROUVE pas la neutralité — la clé est recensée à part
              // (`cles_inconnues_du_jeu`), jamais comptée comme écart, jamais comme équivalence : seule différence = NON ÉVALUÉ
              // (code `unknown-game-key-effect-not-proven`) ; avec d'autres écarts, ceux-ci seuls sont comptés.
              const privees = new Set(clesPrivees(view.edition, e.data, g.data));
              // R115-08 : une clé inconnue du jeu ajoutée à un CAVALIER est recensée comme celle d'une entité de premier niveau (avant : écart « technique »
              // d'office, sans preuve) ; si elle est la seule différence du cavalier, ses données sont par ailleurs identiques
              const cav = e.data.Passengers !== undefined && g.data.Passengers !== undefined && e.data.Passengers !== g.data.Passengers ? cavaliersConnus(view.edition, e.sem?.Passengers, g.sem?.Passengers) : { cles: [], egaux: false };
              for (const k of cav.cles) privees.add(k);
              const union = [...new Set([...Object.keys(e.data), ...Object.keys(g.data)])].filter((k) => !privees.has(k));
              const strict = union.filter((k) => e.data[k] !== g.data[k] && !(k === 'Passengers' && cav.egaux) && !(k === 'RaidId' && raidApparie(ctx, e.data[k], g.data[k])) && !cleNonLue(ctx.sourceEdition, e.id, k)); // (R123-FP9, R124-FP14)
              // Contrôle 6 (09/11/2026) : Bedrock range les passagers dans `LinksTag` (UniqueID renouvelés,
              // hors des données comparées) — comparés par TYPE de passager.
              // Contre-audit r114 (A06) : les passagers sont comparés par IDENTITÉ (cible appariée de chaque passager source, dans
              // l'ordre : le premier conduit), pas par type — deux passagers de même type échangés n'étaient pas vus. Identité non
              // établie (passager hors registre ou non apparié) : types comparés, et l'égalité de types n'est PAS une preuve.
              const { liensDiff, liensNonEtablis } = liensRetour(e, g, ctx);
              // MCCB 2026-12 (A-20, A-15) : orientation d'un porte-armure, mémoires persistantes d'un villageois.
              // Contre-audit r114 (A29) : mouvement et orientation d'un PROJECTILE ou d'un VÉHICULE (état sauvegardé qui décide de sa
              // trajectoire) comparés au retour ; ailleurs non jugés et dits dans la preuve quand la source bouge.
              const mouv = mouvementRetour(e, g);
              const rotDiff = rotationPorteArmure(e, g).some((c) => !c.ok) || mouv.rotation;
              // Mission 13/12 (L04) : mémoire fonctionnelle (lit, poste, rassemblement : lib/facts.mjs) comparée dans les DEUX sens — gagnée comme perdue
              const brainDiff = (e.brain ?? null) !== (g.brain ?? null);
              const phys = physiqueRetour(e, g);
              // R115-07 : unités du retour — clés comparées (source et sortie), plus chaque écart de relation ou de mouvement ; non jugées : clés inconnues du
              // jeu, passagers d'identité non établie, mouvement d'une créature. Avant : 2 609 verdicts signalaient des clés inconnues sans les compter.
              const horsCles = [liensDiff, rotDiff, brainDiff, mouv.motion].filter(Boolean).length + phys.length, nonJ = privees.size + liensNonEtablis + (mouv.nonJuge ? 1 : 0);
              const cpt = { judged: union.length + horsCles, ...(nonJ ? { not_judged: nonJ } : {}), unites: unites('cles-de-la-source', union.length + horsCles, union.every((k) => k in e.data) && !horsCles ? undefined : null) };
              if (!strict.length && !liensDiff && !rotDiff && !brainDiff && !mouv.motion && !phys.length) {
                out = liensNonEtablis ? notEvaluated('passenger-identity-not-established', { passagers: liensNonEtablis, ...cpt })
                  : privees.size ? notEvaluated('unknown-game-key-effect-not-proven', { cles_inconnues_du_jeu: [...privees].sort(), ...cpt, ...(mouv.nonJuge ? { mouvement_non_juge: mouv.nonJuge } : {}) })
                  : r(PASS, 'entity.data.roundtrip', { ...cpt, ...(mouv.nonJuge ? { mouvement_non_juge: mouv.nonJuge } : {}) });
                break;
              }
              // Rule 54: stored values as the game reads them, from the typed data (lib/nbt.mjs
              // gameRead): only field-specific demonstrated defaults read like absent keys.
              const root = `${ctx.sourceEdition}-entity`;
              const es = gameReadMap(e.data, { root }), gs = gameReadMap(g.data, { root });
              retirerDefautsRelus(es, gs, { edition: ctx.sourceEdition, famille: 'entity', id: e.id }); // (R128-31) clé absente ≡ valeur que le jeu lit alors
              // (R128-36) Java : `Health` brut au-dessus du maximum de l'espèce est ramené à ce maximum au chargement (LivingEntity.setHealth, jar 26.3) — même vie lue, clé non comptée
              if (ctx.sourceEdition === 'java' && e.health !== undefined && e.health === g.health) { delete es.Health; delete gs.Health; }
              const keys = [...new Set([...Object.keys(es), ...Object.keys(gs)])].filter((k) => es[k] !== gs[k] && !privees.has(k) && !(k === 'Passengers' && cav.egaux) && !(k === 'RaidId' && raidApparie(ctx, e.data[k], g.data[k])) && !cleNonLue(ctx.sourceEdition, e.id, k)).concat(liensDiff ? ['LinksTag'] : [], rotDiff ? ['Rotation'] : [], brainDiff ? ['Brain'] : [], mouv.motion ? ['Motion'] : [], phys).sort();
              if (!keys.length && !liensNonEtablis && privees.size) { out = notEvaluated('unknown-game-key-effect-not-proven', { cles_inconnues_du_jeu: [...privees].sort(), ...cpt }); break; } // (R128-31) même suite que sans écart strict
              if (!keys.length && liensNonEtablis) { out = notEvaluated('passenger-identity-not-established', { passagers: liensNonEtablis, ...cpt }); break; }
              const pa = preuveObjetAncien(ctx.sourceEdition, keys, e, g);
              // (A10) seule différence : la pile au sol d'un ancien `Block`, revenue sous un nom dont la modernisation n'est ni
              // prouvée ni contredite — non jugée (ni équivalence déduite d'un nom voisin, ni perte faute de référentiel).
              if (keys.length === 1 && keys[0] === 'Item' && pa.legacy_item && pa.legacy_item.plausible === null) { out = notEvaluated('legacy-item-modernisation-unknown', { ...pa, judged: cpt.judged - 1, not_judged: nonJ + 1 }); break; }
              out = keys.length ? r(PARTIAL, 'entity.data.roundtrip', { ...cpt, ...(liensNonEtablis ? { passagers_non_etablis: liensNonEtablis } : {}), differing_keys: cap(keys, 25), differing_count: keys.length, ...keyClasses(keys, es, gs), ...keyDetails(keys, e.sem, g.sem, ctx.sourceEdition, { joueurs: ctx._joueurs, fideles: { e: es, g: gs } }), ...preuveObjetAncien(ctx.sourceEdition, keys, e, g), ...(privees.size ? { cles_inconnues_du_jeu: [...privees].sort() } : {}), ...valeursDe(keys.map((k) => (k in es || k in gs ? [k, k in es ? [es[k]] : [], k in gs ? [gs[k]] : []] : [k, null, g]))) }) : privees.size ? notEvaluated('unknown-game-key-effect-not-proven', { cles_inconnues_du_jeu: [...privees].sort(), ...cpt }) : r(PASS, 'entity.data.roundtrip.semantic-equal', cpt);
              break;
            }
            default: out = notEvaluated('unknown-aspect');
          }
        }
      }
      // R115-07 (L02) : au-delà de 250 entités liées, l'affectation est APPROCHÉE — dit dans le résultat de chaque sujet concerné, compté par la couverture
      if (aspect === 'identity' && ctx._entityMatch?.[level]?.approchees?.has(subject.id)) out = { ...out, evidence: { ...(out.evidence || {}), appariement_approche: true } };
      res[aspect][level] = out;
    }
  }
  return res;
}
