// Family "block": a block (name + state) at a position. docs/fixture-rules.md §3.1
import { faceCadre } from '../lib/face-cadre.mjs';
import { lireCellule } from '../lib/bedrock/world.mjs';
import fs from 'node:fs';
import { candidatePositions, drawSubchunk } from '../fixtures/zones.mjs';
import { javaBlock, bedrockBlock, bedrockBlockEntity } from '../lib/facts.mjs';
import { equivalents, AIR_LIKE } from '../lib/identity.mjs';
import { javaRegistry, bedrockRegistry, fullJavaState } from '../lib/registry.mjs';
import { r, notEvaluated, PASS, ADAPTED, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { cadreVerdict } from './entity.mjs';
import { tablesCartes } from '../lib/cartes.mjs';
import { voisinsConnexions, jugerConnexions } from '../lib/connexions-java.mjs'; // (R128-28)
import { estFeuille, distanceRecalculee, pourrit } from '../lib/feuilles.mjs'; // (R122e-F)
import { etatDirect, etatSansPorteur, stadeNonMesure, clesBedrockValides, clesPortee, cleBDeriveeAuRetour, CLES_DERIVEES_RETOUR_JAVA, ETATS_B_SANS_PORTEUR_JAVA } from '../lib/etats-geyser.mjs';
import { DEFAUTS_BEDROCK } from '../lib/defauts-bedrock.mjs';
import { reglePortee, ecartPorte } from '../lib/etat-porte.mjs'; // (R128-61)
import { openSource } from '../lib/open.mjs';
import { plain } from '../lib/nbt.mjs';
import { TEINTES } from '../lib/details-objet.mjs';

// MCCB 2026-12 (audit du 05/12/2026, constat A-7) : VARIANTE d'un bloc que la table d'identité ne distingue pas.
// Java la porte dans l'identifiant (`red_bed`, `potted_poppy`, `water_cauldron`) ; Bedrock dans un bloc-entité
// (`Bed.color`, `Banner.Base`, `FlowerPot.PlantBlock`) ou un état (`cauldron_liquid`, `fill_level`). La table
// d'identité « inverse » acceptait n'importe laquelle des 16 couleurs, des 40 pots, des 4 chaudrons.
//   lit : couleur (ordre des teintures Java, celui du lit Bedrock) ; bannière : couleur de fond (Bedrock : ordre
//   ancien inversé, 0 = noir ; bannière sinistre `Type` 1 = fond blanc, R123-FP1) ; pot : plante (nom Java, table d'identité),
//   « vide » ; chaudron : contenu (vide, water, lava, powder_snow).
export const A_VARIANTE = /^minecraft:(\w+_bed|bed|\w+?_(wall_)?banner|standing_banner|wall_banner|flower_pot|potted_\w+|(water_|lava_|powder_snow_)?cauldron)$/;
const PLANTE_JAVA_DU_POT = { azalea_bush: 'azalea', flowering_azalea_bush: 'flowering_azalea' };
export function varianteDe(edition, world, dim, pos, f) {
  const n = f?.name || '';
  if (edition === 'java') {
    let m;
    if ((m = /^minecraft:(\w+)_bed$/.exec(n)) && TEINTES.includes(m[1])) return `lit:${m[1]}`;
    if ((m = /^minecraft:(\w+?)_(wall_)?banner$/.exec(n)) && TEINTES.includes(m[1])) return `banniere:${m[1]}`;
    if (n === 'minecraft:flower_pot') return 'pot:vide';
    if ((m = /^minecraft:potted_(\w+)$/.exec(n))) return `pot:minecraft:${PLANTE_JAVA_DU_POT[m[1]] || m[1]}`;
    if (n === 'minecraft:cauldron') return 'chaudron:vide';
    if ((m = /^minecraft:(water|lava|powder_snow)_cauldron$/.exec(n))) return `chaudron:${m[1]}`;
    return undefined;
  }
  const be = () => { const d = DIM_NUM[dim]; const t = d === undefined ? null : world.blockEntityAt(d, ...pos); return t ? plain(t) : null; };
  if (n === 'minecraft:bed') { const b = be(); return b && b.color !== undefined ? `lit:${TEINTES[Number(b.color) & 15]}` : 'inconnu'; }
  if (n === 'minecraft:standing_banner' || n === 'minecraft:wall_banner') { const b = be(); if (!b) return 'inconnu'; if (Number(b.Type ?? 0) === 1) return 'banniere:white'; return `banniere:${TEINTES[15 - (Number(b.Base ?? 0) & 15)]}`; }
  if (n === 'minecraft:flower_pot') {
    const b = be(); if (!b) return 'pot:vide';
    const pb = b.PlantBlock?.name; if (!pb) return 'pot:vide';
    const reg = bedrockRegistry(); if (!reg.blocks.has(pb)) return 'inconnu';
    const e = equivalents('block', 'bedrock', pb); return e.status === 'equivalent' && e.targets?.length ? `pot:${e.targets[0]}` : 'inconnu';
  }
  if (n === 'minecraft:cauldron') { const st = f.states || {}; if (Number(st.fill_level ?? 0) === 0) return 'chaudron:vide'; return `chaudron:${st.cauldron_liquid ?? 'water'}`; }
  return undefined;
}
// Couches d'un monde plat (y → bloc attendu) : un bloc DIFFÉRENT de la couche, ou un trou, y est un sujet (constat A-2).
const coucheDe = (rule, y) => rule?.flatLayers?.[String(y)];

export const DIM_NUM = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
export const DIM_NAME = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };

// Java properties that Minecraft recomputes from neighbouring blocks (or redstone signals) and that Bedrock
// does not store. After a round trip through Bedrock they come back RECOMPUTED; a
// difference limited to them is ADAPTED, not FAIL (METHODOLOGY §5.3).
// R122-C1/C4 (contre-audit du 18/12/2026) : la MÊME liste que l'aller B → J (lib/etats-geyser.mjs, CLES_RECALCULEES_JAVA) — avant, une
// liste propre au retour, sans murs (north…west, up), `in_wall` des portillons ni signaux de redstone (`power`, `powered`…).
// R122b-C1 (preuve : serveur Java 26.3, le jeu ne recalcule rien au chargement) : au retour Java, seuls les états transitoires (P2-C) restent dérivés ;
// murs, barrières, vitres, escaliers, portillons, poudre, signaux de redstone… sont jugés (avant R122b : ADAPTED, sur une hypothèse non mesurée).
export const DERIVED_JAVA_PROPERTIES = CLES_DERIVEES_RETOUR_JAVA;
// Java "body" blocks that Java turns into the "head" block (and back) from the block
// above; Bedrock stores one block with an age only. A round trip returning the other
// member of the pair is ADAPTED.
export const DERIVED_JAVA_IDENTITY = [
  ['minecraft:kelp_plant', 'minecraft:kelp'], ['minecraft:weeping_vines_plant', 'minecraft:weeping_vines'],
  ['minecraft:twisting_vines_plant', 'minecraft:twisting_vines'], ['minecraft:cave_vines_plant', 'minecraft:cave_vines'],
];
const derivedIdentity = (a, b) => DERIVED_JAVA_IDENTITY.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
// Table 1.6 : Bedrock nomme `water` ou `flowing_water` un même fluide selon qu'un écoulement est en
// attente ; Java n'a qu'un identifiant et le niveau. Même fluide, même `liquid_depth` : rien ne change
// en jeu (vérifié par l'utilisateur le 03/11/2026 : eau et lave identiques). Compté, classé TECHNICAL.
const fluide = (n) => /^minecraft:(flowing_)?(water|lava)$/.exec(n || '')?.[2];
const memeFluide = (src, exp, obs) => (src === 'bedrock' && fluide(exp.name) && fluide(exp.name) === fluide(obs.name)
  && Number(exp.states?.liquid_depth) === Number(obs.states?.liquid_depth) ? { technical_only: true } : {});
// Bedrock states that are internal bookkeeping recomputed by the game.
export const DERIVED_BEDROCK_STATES = [[/leaves/, ['update_bit']]];
const derivedFor = (list, name) => list.filter(([re]) => re.test(name)).flatMap(([, p]) => p);

export async function readBlock(edition, world, locator) {
  if (edition === 'java') return javaBlock(await world.blockAt(locator.dim, ...locator.pos));
  const d = DIM_NUM[locator.dim];
  if (d === undefined) return null;
  const b = world.blockAt(d, ...locator.pos);
  // Audit r114 (C8, C23) : sous-chunk que ce lecteur ne décode pas — retenu, jamais lu comme de l'air.
  if (b?.nonDecode) (world._nonDecode ||= new Map()).set(`${locator.dim}|${locator.pos.join(',')}`, b.corrompu ? `corrompu : ${b.corrompu}` : `version ${b.version}`);
  return bedrockBlock(b);
}

const isWaterlogged = (edition, f) => (edition === 'java' ? f.props?.waterlogged === 'true' : /water/.test(f.layer1 || ''));

export async function enumerate(ctx) {
  const { worldId, source } = ctx;
  const { rule, positions } = candidatePositions(worldId, source.rawRoot);
  const out = [];
  const bReg = source.edition === 'bedrock' ? bedrockRegistry() : null;
  const add = (loc, f, origin) => {
    if (!f || AIR_LIKE.has(f.name)) return;
    const eq = equivalents('block', source.edition, f.name);
    let direct = eq.status === 'equivalent' ? 'EQUIV' : eq.status === 'edition_only' ? 'NA:edition-only'
      : eq.status === 'cross_family' ? `CROSS:${eq.targets[0]}` : `NE:${REASON.NO_IDENTITY_REFERENCE}`;
    // A Bedrock palette entry the current game no longer defines (old name, or a state the
    // block no longer has, e.g. stone + stone_type=granite) is upgraded by the game when the
    // chunk loads. MCCB has no neutral upgrade table: neither level can be judged.
    const legacy = bReg && (!bReg.blocks.has(f.name) || Object.keys(f.states || {}).some((k) => !(bReg.blockStateKeys.get(f.name) || []).includes(k)));
    const NE_LEGACY = 'NE:legacy-bedrock-block-entry-no-upgrade-reference';
    if (legacy) direct = NE_LEGACY;
    const aspects = { identity: { direct, roundtrip: legacy ? NE_LEGACY : 'EQUAL' } };
    const hasState = source.edition === 'java' ? Object.keys(f.props || {}).length > 0 : Object.keys(f.states || {}).length > 0;
    if (hasState) aspects.state = { direct: legacy ? NE_LEGACY : eq.status === 'equivalent' ? 'STATE_TABLE' : `NE:${REASON.NO_STATE_REFERENCE}`, roundtrip: legacy ? NE_LEGACY : 'EQUAL_OR_DERIVED' };
    if (isWaterlogged(source.edition, f)) aspects.waterlog = { direct: 'WATERLOGGED', roundtrip: 'EQUAL' };
    out.push({ family: 'block', locator: loc, origin, expected: { ...f, ...(eq.targets ? { targets: eq.targets } : {}) }, aspects });
  };
  // Every non-air block of one Bedrock sub-chunk (optionally only above a height).
  const scanSubchunk = (w, dim, cx, cz, sy, origin, minY = -Infinity) => {
    const sc = w.subchunk(dim, cx, cz, sy);
    if (!sc || sc.unsupported || !sc.layers[0]) return;
    for (let i = 0; i < 4096; i++) {
      const y = sy * 16 + (i & 15);
      // Contre-audit r114 (A36) : lecture canonique (couche 1 sous de l'air comprise), la même que `blockAt` et le terrain.
      const p = lireCellule(sc, i);
      const x = cx * 16 + (i >> 8), z = cz * 16 + ((i >> 4) & 15);
      const couche = y <= minY ? coucheDe(rule, y) : null;
      if (!p || AIR_LIKE.has(p.name)) { if (couche && DIM_NAME[dim] === 'minecraft:overworld' && w.blockAt(dim, x, -64, z)?.name === coucheDe(rule, -64)) addVide({ dim: DIM_NAME[dim], pos: [x, y, z] }, 'scan:flat-terrain-hole'); continue; }
      if (y <= minY && (!couche || couche === p.name || DIM_NAME[dim] !== 'minecraft:overworld')) continue;
      add({ dim: DIM_NAME[dim], pos: [x, y, z] }, bedrockBlock(w.blockAt(dim, x, y, z)), y <= minY ? 'scan:flat-terrain-modified' : origin);
    }
  };
  // Trou dans une couche du monde plat : on y attend de l'AIR (constat A-2).
  const addVide = (loc, origin) => out.push({ family: 'block', locator: loc, origin, expected: { name: 'minecraft:air', props: {}, states: {}, targets: [...AIR_LIKE] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' } } });
  const addVideJ = (loc, origin) => out.push({ family: 'block', locator: loc, origin, expected: { name: 'minecraft:air', props: {}, targets: [...AIR_LIKE] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' } } });
  if (rule?.kind === 'above-flat-terrain' && source.edition === 'java') {
    // MCCB 2026-11 : même règle pour un monde Java plat (J05), section par section.
    const w = source.world;
    for (const dim of rule.dims || ['minecraft:overworld']) {
      for await (const { cx, cz, tag } of w.chunks(dim)) {
        const s64 = w.sections(tag).get(-4);
        const colonnePlate = (x, z) => { if (!s64) return false; const i = ((z & 15) << 4) | (x & 15); const p = s64.idx ? s64.palette[s64.idx[i]] : s64.palette[0]; return p?.name === coucheDe(rule, -64); };
        for (const [sy, s] of w.sections(tag)) {
          for (let i = 0; i < 4096; i++) {
            const p = s.idx ? s.palette[s.idx[i]] : s.palette[0];
            const y = sy * 16 + (i >> 8);
            const x = cx * 16 + (i & 15), z = cz * 16 + ((i >> 4) & 15);
            const couche = y <= rule.flatTop ? coucheDe(rule, y) : null;
            if (!p || AIR_LIKE.has(p.name)) { if (couche && colonnePlate(x, z)) addVideJ({ dim, pos: [x, y, z] }, 'scan:flat-terrain-hole'); continue; }
            if (y <= rule.flatTop && (!couche || couche === p.name)) continue;
            add({ dim, pos: [x, y, z] }, javaBlock(p), y <= rule.flatTop ? 'scan:flat-terrain-modified' : 'scan:above-flat-terrain');
          }
        }
      }
    }
  } else if (rule?.kind === 'above-flat-terrain') {
    const w = source.world;
    for (const { dim, cx, cz } of w.chunkIds()) {
      for (const k of w.chunkTags(dim, cx, cz).keys()) if (k.startsWith('47:')) scanSubchunk(w, dim, cx, cz, +k.slice(3), 'scan:above-flat-terrain', rule.flatTop);
    }
  } else if (rule?.kind === 'sampled-subchunks') {
    if (source.edition !== 'bedrock') throw new Error('sampled-subchunks: implemented for Bedrock sources only');
    const w = source.world;
    for (const { dim, cx, cz } of w.chunkIds()) {
      if (!DIM_NAME[dim]) continue;
      const keys = [...w.chunkTags(dim, cx, cz).keys()].filter((k) => k.startsWith('47:'));
      if (!keys.length) continue;
      let beSy = null; // sub-chunk indices holding a block entity, read only when a "built" stratum needs it
      for (const k of keys) {
        const sy = +k.slice(3);
        const hit = [];
        for (const s of rule.strata) {
          if (!drawSubchunk(s, dim, cx, sy, cz)) continue;
          if (s.requireBlockEntity) {
            beSy ||= new Set([...w.blockEntities(dim, cx, cz).keys()].map((p) => Math.floor(+p.split(',')[1] / 16)));
            if (!beSy.has(sy)) continue;
          }
          hit.push(s.label);
        }
        if (hit.length) scanSubchunk(w, dim, cx, cz, sy, `sample:${hit.join('+')}`);
      }
    }
  } else {
    for (const p of positions || []) add({ dim: p.dim, pos: p.pos }, await readBlock(source.edition, source.world, p), p.origin);
  }
  out.sort((a, b) => a.locator.dim.localeCompare(b.locator.dim) || a.locator.pos[1] - b.locator.pos[1] || a.locator.pos[0] - b.locator.pos[0] || a.locator.pos[2] - b.locator.pos[2]);
  for (const sj of out) {
    if (!A_VARIANTE.test(sj.expected.name || '') || String(sj.aspects.identity.direct).startsWith('NA:')) continue;
    const v = varianteDe(source.edition, source.world, sj.locator.dim, sj.locator.pos, sj.expected);
    if (v === undefined) continue;
    sj.expected.variant = v;
    sj.aspects.variant = { direct: v === 'inconnu' ? 'NE:variant-not-readable-in-source' : String(sj.aspects.identity.direct).startsWith('NE:') ? sj.aspects.identity.direct : 'VARIANT', roundtrip: 'NE:roundtrip-judged-by-identity-or-block-entity-data' };
  }
  // MCCB 2026-12 (A-11) : objet d'un cadre Bedrock (bloc + bloc-entité) → entité cadre Java au même bloc.
  if (source.edition === 'bedrock') for (const sj of out) {
    if (!String(sj.aspects.identity.direct).startsWith('CROSS:')) continue;
    const d = DIM_NUM[sj.locator.dim]; const t = d === undefined ? null : source.world.blockEntityAt(d, ...sj.locator.pos);
    const be = t ? bedrockBlockEntity(t) : null; const f = be?.frame || null;
    // Contre-audit r114 (A32) : un cadre VIDE est jugé aussi (il doit rester vide) — avant, aucun aspect sans objet à la source.
    if (f || /ItemFrame$/.test(String(be?.id || ''))) { sj.expected.frame = f; sj.aspects.frame_item = { direct: 'FRAME_ITEM', roundtrip: 'NE:roundtrip-judged-by-block-entity-data' }; }
  }
  return out;
}

let _bedrockDefaults = null;
function bedrockDefaultStates() {
  // Règle 82 : défauts relevés sur le serveur officiel (lib/defauts-bedrock.mjs), table « valeur 0 » en repli.
  if (!_bedrockDefaults) _bedrockDefaults = DEFAUTS_BEDROCK;
  return _bedrockDefaults;
}

function propsDiff(a = {}, b = {}) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => String(a[k]) !== String(b[k])).sort();
}

/** R128-61 : propriété de l'état Java que Bedrock range dans le bloc-entité (boîte de Shulker, statue, tête, bloc musical) → { k, sv, tv, ok }, { k, inconnu } ou null. */
async function porteParBlocEntite(ctx, subject, dObs) {
  const d = ctx.direct, { dim, pos } = subject.locator, srcEd = ctx.sourceEdition; if (!reglePortee((srcEd === 'java' ? subject.expected : dObs).name)) return null;
  const monde = srcEd === 'java' ? d.world : (ctx._terrainSource || (ctx.worldId ? (ctx._potSource ||= await openSource(ctx.worldId)) : null))?.world;
  if (!monde || DIM_NUM[dim] === undefined) return null;
  const t = monde.blockEntityAt(DIM_NUM[dim], ...pos); return ecartPorte(srcEd, srcEd === 'java' ? subject.expected : dObs, t ? plain(t) : null);
}

/** Entité qui porte la représentation alternative d'un bloc (cadre Bedrock → entité cadre Java), ou { illisible } si les entités de son chunk ne sont pas décodées. */
async function entiteDuBloc(target, subject) {
  const want = subject.expected.targets?.[0]?.replace(/^entity:/, '') || '';
  const [x, y, z] = subject.locator.pos;
  const hit = (await target.entitiesIndex()).find((e) => e.dim === subject.locator.dim && e.facts.id === want && Math.floor(e.facts.pos[0]) === x && Math.floor(e.facts.pos[1]) === y && Math.floor(e.facts.pos[2]) === z);
  // Mission 13/12 (N06) : l'état de lecture passe d'une famille à l'autre — entités du chunk non décodées = représentation inconnue, pas absente
  return hit || ((await target.entitesIllisibles?.(subject.locator.dim, [Math.floor(x / 16), Math.floor(z / 16)])) ? { illisible: true } : null);
}
async function crossFamilyEntity(target, subject, targetEdition) {
  // a Bedrock item-frame BLOCK must become a Java item-frame ENTITY at that block
  if (!target.world || targetEdition !== 'java') return null;
  const hit = await entiteDuBloc(target, subject);
  if (hit?.illisible) return notEvaluated('target-chunk-entities-unreadable');
  return hit ? faceCadre(subject.expected.states?.facing_direction, hit.facts.data?.Facing, 'block.identity.cross-family', { observed: hit.facts.id }) : r(FAIL, 'block.identity.cross-family', { observed: 'no matching entity at this block' });
}
/**
 * Mission 13/12 (M05) — bloc de la sortie IMPOSSIBLE À LIRE par ce lecteur (raison), distinct d'une absence prouvée et d'une corruption
 * prouvée : sous-chunk Bedrock d'un format ancien que le jeu met à jour, ou forme réseau (identifiants runtime, effet non mesuré) ; chunk
 * Java présent mais non décodé. Un sous-chunk corrompu ou d'une version inconnue reste lu comme le jeu le lit (bloc perdu).
 */
export async function lectureImpossible(edition, world, locator) {
  if (!world || !locator?.pos) return null;
  if (edition === 'java') { const cx = Math.floor(locator.pos[0] / 16), cz = Math.floor(locator.pos[2] / 16); return world.chunkIllisible?.(locator.dim, cx, cz) && !(await world.chunk?.(locator.dim, cx, cz)) ? 'target-chunk-unreadable' : null; }
  const d = DIM_NUM[locator.dim]; if (d === undefined) return null;
  const b = world.blockAt(d, ...locator.pos);
  return b?.nonDecode && !b.corrompu && (b.nonProuve || [0, 2, 3, 4, 5, 6, 7].includes(b.version)) ? 'target-subchunk-format-not-decoded-by-reader' : null;
}

/**
 * Audit r114 (C8) : un bloc situé dans un sous-chunk de la SORTIE d'un format ancien que le jeu sait lire (versions 0, 2–7)
 * mais pas ce lecteur n'est pas jugé (limite du lecteur, jamais attribuée au convertisseur) ; un sous-chunk corrompu ou de
 * version inconnue reste en échec (le bloc lu vaut « ? »).
 */
/** R128-28 : propriétés calculées des voisins du bloc Java `obs` de la sortie — { attendu, juges, faux, props }, ou null (aucune). */
async function connexions(world, { dim, pos: [x, y, z] }, obs, source) {
  const off = voisinsConnexions(obs.name); if (!off) return null; const vus = new Map(), complet = (o) => ({ name: o.name, props: fullJavaState(o.name, o.props).props });
  for (const o of off) { const n = await world.blockAt(dim, x + o[0], y + o[1], z + o[2]); vus.set(o.join(), n && !n.nonDecode && n.name !== '?' ? complet(n) : undefined); }
  const b = complet(obs); return { ...jugerConnexions(b, (o) => vus.get(o.join()), source), props: b.props };
}

export async function evaluate(subject, ctx) {
  const res = await evaluer(subject, ctx);
  for (const [level, v] of [['direct', ctx.direct], ['roundtrip', ctx.roundtrip]]) {
    const pb = v?.world ? await lectureImpossible(v.edition, v.world, subject.locator) : null;
    if (!pb) continue;
    // (M05) aucun verdict fabriqué sur un bloc illisible ; le cadre (entité) se juge à part, il garde son verdict
    for (const a of Object.keys(res)) if (res[a]?.[level]?.evaluated && res[a][level].status !== NOT_APPLICABLE && a !== 'frame_item' && !String(subject.aspects[a]?.[level] || '').startsWith('CROSS:')) res[a][level] = notEvaluated(pb, { ...(v.world._nonDecode?.get(`${subject.locator.dim}|${subject.locator.pos.join(',')}`) ? { sous_chunk: v.world._nonDecode.get(`${subject.locator.dim}|${subject.locator.pos.join(',')}`) } : {}) });
  }
  return res;
}
async function evaluer(subject, ctx) {
  const res = {};
  const src = ctx.sourceEdition;
  const exp = subject.expected;
  // ── direct (other edition, same position) ──
  const d = ctx.direct;
  let dObs = null;
  if (d.world) dObs = await readBlock(d.edition, d.world, subject.locator);
  // R122b (décision de l'utilisateur du 18/12/2026, annule R122-C3) : CHAQUE élément perdu compte — un bloc absent ou remplacé fait échouer son
  // identité ET son état, sa variante, son eau (comptage multiple, comme avant R122).
  for (const [aspect, spec] of Object.entries(subject.aspects)) {
    res[aspect] = {};
    const dx = spec.direct;
    let out;
    if (!d.world) out = r(FAIL, `block.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN });
    else if (dx.startsWith('NE:')) out = notEvaluated(dx.slice(3), dObs ? { observed: dObs.name } : {});
    else if (dx.startsWith('NA:')) out = r(NOT_APPLICABLE, `block.${aspect}.${dx.slice(3)}`, { observed: dObs?.name ?? null });
    else if (aspect === 'frame_item') {
      const hit = d.edition === 'java' ? await entiteDuBloc(d, subject) : null;
      out = hit?.illisible ? notEvaluated('target-chunk-entities-unreadable') : !hit ? r(FAIL, 'block.frame_item.direct', { observed: 'no matching entity at this block' }) : cadreVerdict('bedrock', subject.expected.frame, hit.facts.frame, 'block.frame_item.direct', await tablesCartes(ctx, 'direct'));
    }
    else if (dx.startsWith('CROSS:')) out = (await crossFamilyEntity(d, subject, d.edition)) || notEvaluated('cross-family-target-not-readable');
    else if (aspect === 'identity') {
      if (!dObs) out = r(FAIL, 'block.identity.equivalent', { observed: 'chunk-missing' });
      else {
        // Constat A-22, révisé par la règle 86 (06/12/2026) : une clé que le bloc Bedrock ne définit pas n'est PAS refusée par
        // le jeu — le serveur officiel 1.26.66.1 l'efface et garde le bloc et ses vraies clés (réplique de la mutation A22b :
        // lit + `mccb_etat_invalide` → lit intact ; docs/reference/bedrock-unknown-state-key-bds.txt). L'identité est donc
        // jugée sur le nom seul ; l'état (vraies clés, défaut pour les absentes) reste jugé par l'aspect `state`.
        const cles = d.edition === 'bedrock' ? clesBedrockValides(dObs.name) : null;
        const inconnues = cles ? Object.keys(dObs.states || {}).filter((k) => !cles.has(k)) : [];
        out = !exp.targets.includes(dObs.name) ? r(FAIL, 'block.identity.equivalent', { observed: dObs.name })
          : r(PASS, 'block.identity.equivalent', { observed: dObs.name, ...(inconnues.length ? { cles_inconnues_effacees_par_le_jeu: inconnues } : {}) });
      }
    } else if (aspect === 'state') {
      if (!dObs) out = r(FAIL, 'block.state.direct', { observed: 'chunk-missing' });
      // R122d-ETAT (décision de l'utilisateur, 19/12/2026, comptage multiple) : bloc PERDU ou remplacé par un bloc que l'identité n'admet pas — son état
      // est perdu avec lui (FAIL), comme au retour et comme dans un chunk absent. Avant : NOT_EVALUATED `state-not-in-neutral-table` (exclusion déclarée).
      else if (!(exp.targets || []).includes(dObs.name)) out = r(FAIL, 'block.state.direct.block-lost', { observed: dObs.name, note: 'bloc perdu ou remplacé : état perdu avec lui' });
      else {
        const v = etatDirect(src, exp, dObs, { liaisons: d.edition === 'bedrock' && d.world.liaisonsGardees?.(DIM_NUM[subject.locator.dim], subject.locator.pos[0] >> 4, subject.locator.pos[2] >> 4) === true }); // (R128-30)
        // R122e-F : aller B → J, `distance` de la feuille Java de sortie jugée contre celle que le jeu recalcule (avant : non jugée, sans référence Bedrock)
        const rcF = v?.ok && d.edition === 'java' && estFeuille(dObs.name) && dObs.props?.distance !== undefined
          ? await distanceRecalculee(async (...p) => { const o = await d.world.blockAt(subject.locator.dim, ...p); return o && !o.nonDecode && o.name !== '?' ? o.name : undefined; }, ...subject.locator.pos) : null;
        // R128-28 : aller B → J, propriétés que Java calcule des voisins (faces d'une barrière, forme d'escalier, poudre de redstone, feu, liane…) — le jeu ne les
        // recalcule pas au chargement : jugées contre ce qu'il calculerait dans la SORTIE (lib/connexions-java.mjs)
        const cx = v?.ok && d.edition === 'java' ? await connexions(d.world, subject.locator, dObs, exp) : null;
        const po = v?.ok ? await porteParBlocEntite(ctx, subject, dObs) : null;
        if (po && !po.inconnu && !po.ok) out = r(FAIL, 'block.state.direct.carried-by-block-entity', { attendu: { [po.k]: po.sv }, observed: { [po.k]: po.tv }, note: 'état que Bedrock range dans le bloc-entité' });
        else if (rcF !== null && pourrit(dObs.props) !== pourrit({ ...dObs.props, distance: rcF })) out = r(FAIL, 'block.state.direct.leaf-distance', { attendu: { distance: rcF }, observed: { distance: Number(dObs.props.distance) }, note: 'distance recalculée par le jeu d’après les troncs de la sortie' });
        else if (v && !v.ok && d.edition === 'bedrock' && stadeNonMesure(v)) out = notEvaluated('bedrock-stage-equivalence-not-measured', { attendu: v.attendu, observed: v.observe, note: 'R125-D2 : valeur Bedrock choisie par la table GeyserMC, équivalence des autres valeurs non mesurée' });
        else if (cx?.faux.length) out = r(FAIL, 'block.state.direct.neighbour-properties', { attendu: `${dObs.name}[${cx.faux.map((p) => `${p}=${cx.attendu[p]}`).join(',')}]`, observed: `${dObs.name}[${cx.faux.map((p) => `${p}=${cx.props[p]}`).join(',')}]`, note: 'propriétés que Java calcule des voisins, écrites différemment ; non recalculées au chargement' });
        else if (cx) { const nj = (v.nonJuge || []).filter((k) => !cx.juges.includes(k) && !(rcF !== null && k === 'distance')); out = r(PASS, 'block.state.direct.neutral-table', { ...(cx.juges.length ? { proprietes_voisines_jugees: cx.juges.length } : {}), ...(nj.length ? { proprietes_non_jugees: Object.fromEntries(nj.map((k) => [k, 1])) } : {}) }); }
        else if (!v && etatSansPorteur(src, exp, subject.locator.dim)) { const sp = etatSansPorteur(src, exp, subject.locator.dim); out = sp.garde ? r(PASS, 'block.state.direct.neutral-table') : notEvaluated('block-state-without-carrier-in-target-edition', { observed: dObs.name, sans_porteur: sp.perdu }); } // (R128-29)
        else out = !v ? notEvaluated('state-not-in-neutral-table', { observed: dObs.name })
          : v.ok ? r(PASS, 'block.state.direct.neutral-table', v.nonJuge?.filter((k) => !(rcF !== null && k === 'distance')).length ? { proprietes_non_jugees: Object.fromEntries(v.nonJuge.filter((k) => !(rcF !== null && k === 'distance')).map((k) => [k, 1])) } : {}) : // (G12) (R122e-F : distance jugée)
            r(FAIL, 'block.state.direct.neutral-table', { attendu: v.attendu, observed: v.observe });
      }
    } else if (aspect === 'variant') {
      if (!dObs) out = r(FAIL, 'block.variant', { observed: 'chunk-missing' });
      else {
        const v = varianteDe(d.edition, d.world, subject.locator.dim, subject.locator.pos, dObs);
        out = v === exp.variant ? r(PASS, 'block.variant') : r(FAIL, 'block.variant', { attendu: exp.variant, observed: v ?? dObs.name });
      }
    } else if (aspect === 'waterlog') {
      if (!dObs) out = r(FAIL, 'block.waterlog', { observed: 'chunk-missing' });
      else if (d.edition === 'bedrock') out = r(/water/.test(dObs.layer1 || '') ? PASS : FAIL, 'block.waterlog.j2b', { observed: dObs.layer1 });
      else {
        const hasProp = !!javaRegistry().blocks.get(dObs.name)?.properties?.waterlogged;
        // R122c-P2W (contre-audit n° 6) : bloc noyé PERDU ou remplacé par un bloc que l'identité n'admet pas — son eau est perdue avec lui (FAIL), comme
        // dans le sens J → B ; NOT_APPLICABLE reste réservé au bloc GARDÉ que Java ne sait pas noyer. Avant : NA, donc aucun compte dans ce sens.
        out = !exp.targets?.includes(dObs.name) && !AIR_LIKE.has(exp.name) ? r(FAIL, 'block.waterlog.b2j', { observed: `${dObs.name} (bloc perdu ou remplacé)` }) : hasProp ? r(dObs.props.waterlogged === 'true' ? PASS : FAIL, 'block.waterlog.b2j', { observed: `${dObs.name}[waterlogged=${dObs.props.waterlogged}]` })
          : r(NOT_APPLICABLE, 'block.waterlog.b2j.java-block-not-waterloggable', { observed: dObs.name });
      }
    } else out = notEvaluated('unknown-aspect');
    res[aspect].direct = out;
  }
  // ── round trip (source edition, same position) ──
  const rt = ctx.roundtrip;
  let rObs = null;
  if (rt?.world) rObs = await readBlock(rt.edition, rt.world, subject.locator);
  for (const aspect of Object.keys(subject.aspects)) {
    let out;
    const rx = subject.aspects[aspect].roundtrip || '';
    if (!rt) out = notEvaluated(REASON.NO_ROUNDTRIP);
    else if (!rt.world) out = r(FAIL, `block.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN });
    else if (rx.startsWith('NE:')) out = notEvaluated(rx.slice(3), rObs ? { observed: rObs.name } : {});
    else if (rx.startsWith('NA:')) out = r(NOT_APPLICABLE, `block.${aspect}.${rx.slice(3)}`, { observed: rObs?.name ?? null });
    else if (!rObs) out = r(FAIL, `block.${aspect}.roundtrip`, { observed: 'chunk-missing' });
    else if (aspect === 'identity') {
      if (rObs.name === exp.name || (AIR_LIKE.has(exp.name) && AIR_LIKE.has(rObs.name))) out = r(PASS, 'block.identity.roundtrip');
      else if (src === 'java' && derivedIdentity(exp.name, rObs.name)) out = r(ADAPTED, 'block.identity.roundtrip.derived-recomputed', { observed: rObs.name });
      else out = r(FAIL, 'block.identity.roundtrip', { observed: rObs.name, ...memeFluide(src, exp, rObs) });
    }
    else if (aspect === 'state') {
      if (rObs.name !== exp.name && src === 'java' && derivedIdentity(exp.name, rObs.name)) {
        // Audit 09/11 A1 : tête ↔ corps admis, mais une propriété portée par les DEUX blocs
        // (`berries` des lianes de grotte) reste comparée ; `age` (tête seule) est recalculé.
        const a = exp.props || {}, b = rObs.props || {};
        const lost = Object.keys(a).filter((k) => b[k] !== undefined && String(a[k]) !== String(b[k])).sort();
        out = lost.length
          ? r(FAIL, 'block.state.roundtrip', { observed: { name: rObs.name, ...Object.fromEntries(lost.map((k) => [k, `${a[k]} -> ${b[k]}`])) } })
          : r(ADAPTED, 'block.state.roundtrip.derived-recomputed', { observed: rObs.name });
      } else if (rObs.name !== exp.name) out = r(FAIL, 'block.state.roundtrip', { observed: rObs.name, note: 'identity-changed', ...memeFluide(src, exp, rObs) });
      else {
        let a = src === 'java' ? exp.props : exp.states;
        let b = src === 'java' ? rObs.props : rObs.states;
        // Rule 43 (audit 2026-09-25): a Bedrock state the converter omitted is completed by
        // the game with the block's default. Where Mojang's official data-value table gives
        // that default (data value 0, docs/reference/bedrock-default-states.v1.json), the
        // omitted key is judged against it; elsewhere it stays NOT_EVALUATED.
        // Audit 09/11 A3 : appliqué des DEUX côtés (source comme retour), et seulement aux clés
        // que le registre figé (1.26.70 depuis R120-A1 ; avant 1.26.40) définit pour ce bloc.
        if (src !== 'java') {
          const dflt = bedrockDefaultStates()[exp.name];
          const keys = bedrockRegistry().blockStateKeys.get(exp.name) || [];
          if (dflt) {
            a = { ...a }; b = { ...b };
            for (const [k, v] of Object.entries(dflt)) {
              if (!keys.includes(k)) continue;
              if (b[k] === undefined && a[k] !== undefined) b[k] = v;
              else if (a[k] === undefined && b[k] !== undefined) a[k] = v;
            }
          }
        }
        // Règle 86 (06/12/2026) : une clé que le bloc n'a pas est EFFACÉE par le jeu à la lecture, les vraies clés gardées et
        // les absentes complétées (serveur officiel 1.26.66.1 : structure_block{mode} → structure_block_type=save ;
        // dispenser{facing_direction,triggered} → triggered_bit=0 ; observer/cauldron + clé inconnue → clé retirée ;
        // _work-banc-mutations/cle-etrangere.mjs). Elle n'est donc ni une perte ni un « non évalué ».
        if (src !== 'java') {
          const valides = bedrockRegistry().blocks.has(exp.name) ? clesBedrockValides(exp.name) : null; // registre 1.26.70 ∪ table 1.26.60
          const keys = valides ? [...valides] : null;
          if (keys) { // bloc connu sans clé (terre) compris — banc R86r, 07/12
            // la source n'a pas de clé étrangère ici (sinon : entrée ancienne, NE_LEGACY dès le registre) ; sortie seulement
            if (Object.keys(a || {}).every((k) => keys.includes(k))) b = Object.fromEntries(Object.entries(b || {}).filter(([k]) => keys.includes(k)));
          }
        }
        // Contrôle du 06/12/2026 : clés que le jeu ne lit pas pour cet état Bedrock (moitié de porte, mode du panneau suspendu)
        const portee = src !== 'java' ? clesPortee(exp.name, a, true) : null;
        // R122b (P2-G) : l'eau d'un bloc source noyé est jugée par l'aspect `waterlog` — `waterlogged` n'est pas comptée une seconde fois dans l'état
        // (une eau AJOUTÉE, sans aspect `waterlog`, reste un écart d'état).
        const diff = propsDiff(a, b).filter((k) => (!portee || portee.has(k)) && !(src === 'java' && k === 'waterlogged' && subject.aspects.waterlog));
        // R122e-F : `distance` d'une feuille Java = valeur DÉRIVÉE (lib/feuilles.mjs) — juste si égale à la source ou à celle que le jeu recalcule dans la sortie
        let distanceNonJugee = false;
        // R128-74 : même devenir que la source (pourrit ou non) = conforme ; sinon, si le jeu recalculerait la valeur de la sortie, une mise à jour en attente (non lue ici, jugée par le terrain) peut l'expliquer : non jugée
        if (src === 'java' && estFeuille(exp.name) && diff.includes('distance') && pourrit(a) === pourrit(b)) diff.splice(diff.indexOf('distance'), 1);
        else if (src === 'java' && estFeuille(exp.name) && diff.includes('distance')) {
          const rc = await distanceRecalculee(async (...p) => { const o = await rt.world.blockAt(subject.locator.dim, ...p); return o && !o.nonDecode && o.name !== '?' ? o.name : undefined; }, ...subject.locator.pos);
          if (rc === null || pourrit(b) === pourrit({ ...b, distance: rc })) { distanceNonJugee = true; diff.splice(diff.indexOf('distance'), 1); }
        }
        // A key present on one side only, with no default reference: not a verdict.
        const oneSided = diff.filter((k) => a?.[k] === undefined || b?.[k] === undefined);
        const conflicting = diff.filter((k) => !oneSided.includes(k));
        const derived = derivedFor(src === 'java' ? DERIVED_JAVA_PROPERTIES : DERIVED_BEDROCK_STATES, exp.name);
        // (audit 3, P1-C) au retour Bedrock, une clé recalculée des voisins (coin, connexions, murs : CLE_B_DERIVEE) est dérivée, comme à l'aller ;
        // (R122-C4) de même les bits de redstone et clés constantes que l'aller ne juge pas (CLE_B_NON_JUGEE : toggle_bit, powered_bit…)
        // (R122c-B10) sauf les clés que le serveur Bedrock GARDE au chargement (murs, portillon, bouton, fil, observateur, paratonnerre, plaque, comparateur) : jugées
        const onlyDerived = conflicting.every((k) => derived.includes(k) || (src !== 'java' && cleBDeriveeAuRetour(exp.name, k)));
        if (!diff.length && distanceNonJugee) out = notEvaluated('leaf-distance-not-determinable', { observed: { distance: `${a?.distance} -> ${b?.distance}` } }); // (R122e-F)
        else if (!diff.length) out = r(PASS, 'block.state.roundtrip');
        // Audit 09/11 A2 : une clé non résolue empêche ADAPTED ; seule une valeur connue différente
        // (non dérivée) fait FAIL.
        else if (onlyDerived && oneSided.length) out = notEvaluated('state-key-omitted-engine-default-unknown', { observed: Object.fromEntries(diff.map((k) => [k, `${a?.[k]} -> ${b?.[k]}`])) });
        else {
          const obs = Object.fromEntries(diff.map((k) => [k, `${a?.[k]} -> ${b?.[k]}`]));
          // Table 1.8 : pot de fleurs, `update_bit` seul. R01 : les 5 pots à 1 portent une plante
          // enregistrée par une version ancienne (18158598, 18161159) ; les 10 pots plantés récents
          // (18168865) sont à 0. Même plante, même rendu : compté, classé TECHNICAL.
          const potTech = src === 'bedrock' && exp.name === 'minecraft:flower_pot' && diff.length === 1 && conflicting[0] === 'update_bit'; // (R115-16) cette clé SEULE : une autre clé, même non résolue, n'est pas excusée
          // (R122-C6) état Bedrock qu'aucun état Java ne porte (aller : sans référence) : perte comptée, DÉCLARÉE (KNOWN_LIMITATIONS § 2), dite dans la preuve
          const sansPorteur = src !== 'java' && !onlyDerived && diff.every((k) => (ETATS_B_SANS_PORTEUR_JAVA[exp.name] || []).includes(k));
          out = r(onlyDerived ? ADAPTED : FAIL, onlyDerived ? 'block.state.roundtrip.derived-recomputed' : 'block.state.roundtrip', { observed: obs, ...(potTech ? { technical_only: true } : {}), ...(sansPorteur ? { sans_porteur_java: diff } : {}) });
        }
      }
    } else if (aspect === 'waterlog') {
      const ok = src === 'java' ? rObs.props?.waterlogged === 'true' : /water/.test(rObs.layer1 || '');
      out = r(ok ? PASS : FAIL, 'block.waterlog.roundtrip', ok ? {} : { observed: src === 'java' ? rObs.props?.waterlogged : rObs.layer1 });
    }
    res[aspect].roundtrip = out;
  }
  return res;
}
