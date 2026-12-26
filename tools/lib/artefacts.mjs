// MCCB 2026-12 (règle 84, 06/12/2026) : COPIE DE SECOURS des objets d'un joueur posée dans le monde par un convertisseur.
// Ce n'est ni une conversion ni une adaptation imposée par l'édition (METHODOLOGY : ADAPTED réservé à 3 règles) : c'est un
// AJOUT (blocs et objets en double). Il n'est pas masqué : il sort de `terrain.added` (qui garde TOUT autre ajout) pour
// être compté à part, en échec, par l'assertion `world` « artefacts_ajoutes » (positions, joueur, piles en double).
// Critère identique pour tous les convertisseurs, prouvé sur les mondes et non sur le texte d'un panneau :
//   • conteneur (coffre, coffre piégé, tonneau, boîte de Shulker) de la SORTIE, à une position où la SOURCE n'a ni bloc
//     (air) ni bloc-entité ;
//   • non vide, et CHAQUE pile (le contenu d'une boîte de Shulker servant d'emballage) reproduit une pile distincte d'UN SEUL joueur de la source (inventaire, armure, coffre de
//     l'Ender) : même objet (équivalent d'édition à l'aller, identique au retour) et même nombre ;
//   • panneau ajouté (source : air) touchant un tel conteneur (distance ≤ 1 sur chaque axe).
import { allBlockEntities } from '../families/block_entity.mjs';
import { players } from '../families/player.mjs';
import { equivalents, AIR_LIKE } from './identity.mjs';
import { openSource } from './open.mjs';

const CONTENEUR = /(^|:)((trapped_)?chest|barrel|([a-z_]+_)?shulker_box)$|^(Chest|Barrel|ShulkerBox)$/;
const PANNEAU = /(^|:)([a-z_]+_)?(hanging_)?sign$|^(Sign|HangingSign)$/;
const DIM_NUM = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
const objets = (l) => (l || []).map((x) => x.item || x).filter((x) => x?.id);
// Emballage : une boîte de Shulker de la sortie compte pour son CONTENU (chaque pile contenue doit reproduire le joueur) ;
// une boîte vide ou illisible n'est pas un emballage (elle reste une pile à reproduire).
const BOITE = /(^|:)([a-z_]+_)?shulker_box$/;
function aPlat(it) {
  if (!BOITE.test(it.id || '')) return [it];
  let x; try { x = JSON.parse(it.semantic ?? it.semx ?? 'null'); } catch { x = null; }
  const java = x?.components?.['minecraft:container']; const bed = x?.tag?.Items;
  const dedans = Array.isArray(java) ? java.map((e) => ({ id: e?.item?.id, count: e?.item?.count ?? 1, semantic: JSON.stringify(e?.item ?? {}) }))
    : Array.isArray(bed) ? bed.map((e) => ({ id: e?.Name, count: e?.Count ?? 1, semantic: JSON.stringify(e ?? {}) })) : [];
  const ok = dedans.filter((e) => e.id && !/^(minecraft:)?air$/.test(e.id));
  return ok.length ? ok.flatMap(aPlat) : [it];
}

export function artefactsRecuperation(ctx, level) {
  ctx._artefacts ||= {};
  ctx._artefacts[level] ||= calculer(ctx, level);
  return ctx._artefacts[level];
}

async function calculer(ctx, level) {
  const vide = { positions: new Set(), liste: [] };
  const view = ctx[level];
  if (!view?.world || !ctx.worldId) return vide;
  ctx._artefactsSource ||= openSource(ctx.worldId);
  const src = await ctx._artefactsSource; if (!src?.world) return vide;
  const srcEd = src.edition, meme = view.edition === srcEd;
  const reserves = (await players(srcEd, src.world)).map((p) => ({ cle: p.key ?? p.uuid ?? null, piles: [...objets(p.inventory), ...objets(p.armor), ...objets(p.ender)] })).filter((p) => p.piles.length);
  if (!reserves.length) return vide;
  const srcBloc = async (dim, [x, y, z]) => (srcEd === 'java' ? await src.world.blockAt(dim, x, y, z) : src.world.blockAt(DIM_NUM[dim], x, y, z));
  const srcBE = async (dim, [x, y, z]) => (srcEd === 'java' ? await src.world.blockEntityAt(dim, x, y, z) : (src.world.blockEntityAt ? src.world.blockEntityAt(DIM_NUM[dim], x, y, z) : null));
  const ajoute = async (dim, pos) => { const b = await srcBloc(dim, pos); return (!b || AIR_LIKE.has(b.name)) && !(await srcBE(dim, pos)); };
  const vise = (idSrc, idCible) => (meme ? idSrc === idCible : (equivalents('item', srcEd, idSrc).targets || [idSrc]).includes(idCible));
  const copieDe = (piles) => {
    for (const r of reserves) {
      const libre = r.piles.slice(); let ok = true;
      for (const it of piles) { const k = libre.findIndex((s) => vise(s.id, it.id) && Number(s.count ?? 1) === Number(it.count ?? 1)); if (k < 0) { ok = false; break; } libre.splice(k, 1); }
      if (ok) return r.cle ?? '?';
    }
    return null;
  };
  const bes = await allBlockEntities(view.edition, view.world);
  const out = { positions: new Set(), liste: [] };
  const conteneurs = [];
  for (const be of bes) {
    if (!CONTENEUR.test(be.facts.id || '')) continue;
    const piles = objets(be.facts.items).flatMap(aPlat); if (!piles.length) continue;
    if (!(await ajoute(be.dim, be.pos))) continue;
    const joueur = copieDe(piles); if (joueur === null) continue;
    conteneurs.push(be); out.positions.add(`${be.dim}|${be.pos.join(',')}`);
    out.liste.push({ dim: be.dim, pos: be.pos, type: be.facts.id, joueur, piles_en_double: piles.length, nom: be.facts.custom_name ?? null });
  }
  for (const be of bes) {
    if (!PANNEAU.test(be.facts.id || '')) continue;
    if (!conteneurs.some((c) => c.dim === be.dim && c.pos.every((v, i) => Math.abs(v - be.pos[i]) <= 1))) continue;
    if (!(await ajoute(be.dim, be.pos))) continue;
    out.positions.add(`${be.dim}|${be.pos.join(',')}`); out.liste.push({ dim: be.dim, pos: be.pos, type: be.facts.id, panneau: true });
  }
  return out;
}
