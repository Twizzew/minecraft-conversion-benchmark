// Family "entity_extra" (révision 1.13, contrôle 8 du 09/11/2026) : créatures qui n'existent QUE dans la
// sortie. La famille `entity` part des entités de la source : une créature ajoutée par un convertisseur
// (doublon, objet ou monstre sorti de nulle part) n'y était jamais comptée.
// Un sujet par dimension. Est « en trop » une entité de la sortie (acteur chargé par le jeu) :
//   • appariée à AUCUN sujet `entity` (famille entity, même appariement) ;
//   • et sans AUCUNE entité de la source, de quelque type que ce soit, à moins du rayon d'appariement
//     (une entité changée de type est déjà jugée par `entity.identity` : pas de double compte ;
//     une entité dont l'équivalence n'est pas établie n'est pas comptée en trop) ;
//   • et au-delà du nombre d'entités source du même type restées SANS cible : une entité déplacée hors du
//     rayon (Chunker J02 : tableau revenu ailleurs) est déjà comptée perdue par `entity` — pas en plus ici.
// Exclusion documentée : Bedrock → Java, cadres (`item_frame`, `glow_item_frame`) — Bedrock les stocke
// comme BLOCS (`frame`), jugés par la famille block (CROSS) ; ils ne sont pas des créatures ajoutées.
import { cap } from '../lib/preuve.mjs';
import { r, notEvaluated, PASS, FAIL, REASON } from '../lib/status.mjs';
import { MATCH_RADIUS } from './entity.mjs';
import { openSource } from '../lib/open.mjs';

import { NON_CHARGES } from '../lib/bedrock/world.mjs';
const CADRES = new Set(['minecraft:item_frame', 'minecraft:glow_item_frame']);
export const VANILLA_DIMS = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];

/** Sujets : dimensions vanilla + toute dimension de la source, peuplée ou non (G20), + les dimensions ajoutées par la sortie. */
export const AUTRES = '__autres_dimensions__';
export function sujetsEntitesEnTrop(worldId, dimsSource) {
  const dims = [...new Set([...VANILLA_DIMS, ...dimsSource])].sort();
  const suj = (dim, expected) => ({
    id: `${worldId}/entity_extra/${dim}`, family: 'entity_extra', locator: { dim }, expected,
    aspects: { extra: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } },
  });
  // Rapport F/G (G20) : un sujet de plus pour toute AUTRE dimension de la sortie (dimension que la source n'a pas).
  return [...dims.map((dim) => suj(dim, { dim })), suj(AUTRES, { dims })];
}

export async function enumerate(ctx) {
  const ents = await ctx.sourceView.entitiesIndex();
  const l = sujetsEntitesEnTrop(ctx.worldId, [...ents.map((e) => e.dim), ...(ctx.source?.edition === 'java' ? ctx.source.world.dimensions().map((d) => d.id) : [])]).map(({ id, ...s }) => s);
  // R115-01 : emplacements d'entités de la SOURCE non décodés — une entité de la sortie à cet endroit n'est pas un ajout certain
  const w = ctx.source?.world; for (const s of l) {
    const d = s.locator.dim, ill = w?.chunksActeursIllisibles ? [...w.chunksActeursIllisibles].filter((k) => k === '?' || k.startsWith(`${VANILLA_DIMS.indexOf(d)},`)).map((k) => (k === '?' ? k : k.split(',').slice(1).join(','))) : ['entities', 'region'].flatMap((k) => (w?.chunksIllisibles?.(d, k) || []).map((c) => `${c.cx},${c.cz}`));
    if (ill.length) s.expected.source_illisible = [...new Set(ill)].sort();
  }
  return l;
}

// Audit r114 (I17) : un cadre Java n'est excusé que là où la source Bedrock a un BLOC cadre (bloc-entité ItemFrame /
// GlowItemFrame au même bloc) — avant, TOUS les cadres Java d'une sortie B→J étaient retirés du contrôle des ajouts.
export async function prepare(ctx) {
  ctx._cadresSource = null;
  if (ctx.sourceEdition !== 'bedrock' || !ctx.worldId || ctx.direct?.edition !== 'java' || !ctx.direct.world) return;
  const src = await openSource(ctx.worldId);
  const set = new Map();
  for (const { dim, cx, cz } of src.world.chunkIds()) for (const [, be] of src.world.blockEntities(dim, cx, cz)) {
    const id = be.value?.id?.value; if (id !== 'ItemFrame' && id !== 'GlowItemFrame') continue;
    const k = `${VANILLA_DIMS[dim]}|${be.value.x?.value},${be.value.y?.value},${be.value.z?.value}`;
    set.set(k, (set.get(k) || 0) + 1);
  }
  ctx._cadresSource = set;
}

/**
 * Audit r114 (C6) : chaque entité source SANS cible excuse AU PLUS UNE entité de la sortie — d'abord la plus proche dans le
 * rayon (entité changée de type, déjà comptée par `entity.identity`), puis une entité de son type attendu ailleurs (entité
 * déplacée hors du rayon, déjà comptée perdue). Avant : une seule entité perdue excusait TOUTES ses voisines.
 */
export function entitesEnTrop(candidats, sansCible, R, typesDe) {
  const libres = new Set(sansCible.map((_, i) => i));
  const pris = new Set();
  const paires = [];
  const grille = new Map();
  sansCible.forEach((s, i) => { const p = s.locator?.pos; if (!p) return; const k = `${Math.floor(p[0] / R)}|${Math.floor(p[2] / R)}`; if (!grille.has(k)) grille.set(k, []); grille.get(k).push(i); });
  candidats.forEach((t, j) => {
    const q = t.facts.pos, gx = Math.floor(q[0] / R), gz = Math.floor(q[2] / R);
    for (let ax = gx - 1; ax <= gx + 1; ax++) for (let az = gz - 1; az <= gz + 1; az++) for (const i of grille.get(`${ax}|${az}`) || []) {
      const p = sansCible[i].locator.pos; const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d <= R) paires.push([d, j, i]);
    }
  });
  paires.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const deJ = new Map(), deI = new Map(), voisins = new Map(); // candidat → source perdue, et l'inverse
  for (const [, j, i] of paires) { (voisins.get(i) || voisins.set(i, []).get(i)).push(j); if (!pris.has(j) && libres.has(i)) { pris.add(j); libres.delete(i); deJ.set(j, i); deI.set(i, j); } }
  // (même défaut que F04) le plus proche d'abord pouvait prendre l'unique voisine d'une autre entité perdue, laissant une entité « en trop »
  // inventée : chemins augmentants jusqu'au nombre maximal d'excuses.
  const essayer = (i, vus) => { for (const j of voisins.get(i) || []) { if (vus.has(j)) continue; vus.add(j); if (!deJ.has(j) || essayer(deJ.get(j), vus)) { deJ.set(j, i); deI.set(i, j); return true; } } return false; };
  for (const i of [...libres]) if (voisins.has(i) && essayer(i, new Set())) libres.delete(i);
  for (const j of deJ.keys()) pris.add(j);
  const enTrop = [];
  candidats.forEach((t, j) => {
    if (pris.has(j)) return;
    const i = [...libres].find((k) => typesDe(sansCible[k]).includes(t.facts.id));
    if (i !== undefined) libres.delete(i); else enTrop.push(t);
  });
  return enTrop;
}

export async function evaluate(subject, ctx) {
  const res = { extra: {} };
  const dim = subject.locator.dim;
  const sujets = (ctx._entitySubjects || []).filter((s) => s.locator?.dim === dim);
  for (const level of ['direct', 'roundtrip']) {
    const view = ctx[level];
    if (!view) { res.extra[level] = notEvaluated(REASON.NO_ROUNDTRIP); continue; }
    if (!view.world) { res.extra[level] = notEvaluated('world-does-not-open-judged-by-world-opens'); continue; }
    const R = MATCH_RADIUS[level];
    const apparies = new Set([...(ctx._entityMatch?.[level]?.values() || [])]);
    const cibles = (await view.entitiesIndex()).filter((t) => !NON_CHARGES.has(t.origin) && (dim === AUTRES ? !(subject.expected.dims || []).includes(t.dim) : t.dim === dim));
    // Cadres B→J (I17) : un cadre Java par bloc cadre de la source ; sans table des cadres de la source (famille évaluée
    // seule, hors notation), l'exclusion historique de tous les cadres est gardée.
    const cadres = ctx._cadresSource ? new Map(ctx._cadresSource) : null;
    const cadreExcuse = (t) => {
      if (!(ctx.sourceEdition === 'bedrock' && view.edition === 'java' && CADRES.has(t.facts.id))) return false;
      if (!cadres) return true;
      const k = `${dim}|${t.facts.pos.map((v) => Math.floor(v)).join(',')}`; const n = cadres.get(k) || 0;
      if (!n) return false;
      cadres.set(k, n - 1); return true;
    };
    const candidats = cibles.filter((t) => !apparies.has(t) && Array.isArray(t.facts.pos) && t.facts.pos.length === 3 && !cadreExcuse(t));
    // Sujets source sans cible (retour : même identifiant ; aller : équivalents).
    const sansCible = sujets.filter((s) => !ctx._entityMatch?.[level]?.has(s.id));
    const enTrop0 = entitesEnTrop(candidats, sansCible, R, (s) => (level === 'roundtrip' ? [s.expected?.id] : s.expected?.targets || []));
    const srcIll = new Set(subject.expected?.source_illisible || []); const douteuse = (t) => srcIll.has('?') || [-R, R].some((dx) => [-R, R].some((dz) => srcIll.has(`${Math.floor((t.facts.pos[0] + dx) / 16)},${Math.floor((t.facts.pos[2] + dz) / 16)}`)));
    const enTrop = srcIll.size ? enTrop0.filter((t) => !douteuse(t)) : enTrop0, douteuses = enTrop0.length - enTrop.length;
    const sansPos = cibles.filter((t) => !apparies.has(t) && !(Array.isArray(t.facts.pos) && t.facts.pos.length === 3)).length;
    // Mission 13/12 (F03) : entités présentes mais non décodées dans ce périmètre — inconnues, jamais « aucune entité en trop »
    const illisibles = dim === AUTRES && view.edition === 'java' ? (await Promise.all((view.world.dimensions?.() || []).filter((d) => !(subject.expected.dims || []).includes(d.id)).map((d) => view.entitesIllisibles?.(d.id)))).reduce((a, b) => a + b, 0) : (await view.entitesIllisibles?.(dim)) || 0;
    const nj = illisibles || douteuses || sansPos ? { ...(illisibles ? { emplacements_illisibles: illisibles } : {}), ...(douteuses ? { source_illisible_au_meme_endroit: douteuses } : {}), not_judged: sansPos + illisibles + douteuses, judged: cibles.length - sansPos - douteuses } : {};
    if (!enTrop.length && (illisibles || douteuses)) { res.extra[level] = notEvaluated('target-entities-unreadable', { target_entities: cibles.length, ...nj }); continue; }
    if (!enTrop.length) { res.extra[level] = r(PASS, `entity_extra.extra.${level}`, { target_entities: cibles.length, ...(sansPos ? { ...nj, note: 'entités de la sortie sans position lisible : non jugées' } : {}) }); continue; }
    const parType = {};
    for (const t of enTrop) parType[t.facts.id] = (parType[t.facts.id] || 0) + 1;
    res.extra[level] = r(FAIL, `entity_extra.extra.${level}`, {
      extra_count: enTrop.length, by_type: parType, ...nj,
      sample: cap(enTrop, 12).map((t) => `${t.facts.id}@${t.facts.pos.map((x) => Math.round(x * 10) / 10).join(' ')}`), ...(cap(enTrop, 12).length === enTrop.length ? { sample_complet: true } : {}), // (R117)
    });
  }
  return res;
}
