// MCCB 2026-12 (A-12, banc du 06/12/2026) : une carte rangée, tenue ou posée dans un cadre doit pointer vers la MÊME carte
// que dans la source — même centre, même échelle, même dimension — et non vers une carte absente ou une autre carte
// existante (avant : seule l'existence était contrôlée, et seulement pour les coffres). L'image elle-même est jugée par la
// famille `donnees` (appariement par centre, échelle et dimension).
import { enregistrementUnique, etatInconnu } from './bedrock/world.mjs';
import fs from 'node:fs';
import { plain } from './nbt.mjs';
import { openSource } from './open.mjs';

const DIMS_BEDROCK = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };
const DIMS_JAVA_ANCIEN = { 0: 'minecraft:overworld', '-1': 'minecraft:the_nether', 1: 'minecraft:the_end' };
// Audit r114 (I2) : empreinte de l'IMAGE de chaque carte, dans un espace commun aux deux éditions (couleur RGB de la palette
// Java lue dans le jeu ; un pixel Bedrock est ramené à la couleur Java la plus proche ; transparent / inexploré = 0) — sert à
// reconnaître une référence d'objet passée à une AUTRE carte de la même zone (même centre, échelle et dimension).
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const PALETTE = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-map-colors.v1.json', import.meta.url)), 'utf8')).argb;
const memo = new Map();
function procheJava(rr, gg, bb) {
  const k = (rr << 16) | (gg << 8) | bb; let v = memo.get(k);
  if (v === undefined) { let bd = Infinity; v = 0; for (let i = 4; i < 256; i++) { const c = PALETTE[i]; if (!c) continue; const d = (rr - ((c >> 16) & 255)) ** 2 + (gg - ((c >> 8) & 255)) ** 2 + (bb - (c & 255)) ** 2; if (d < bd) { bd = d; v = i; } } memo.set(k, v); }
  return v;
}
/**
 * (R128-67) Une couleur Java (`idx`) rend-elle la couleur Bedrock (rvb) au moins aussi bien, pour l'œil, que la plus proche en distance RVB ? Aucune palette n'est
 * commune : le vert de l'herbe Bedrock (125,162,75) n'existe pas en Java ; la nuance de l'herbe Java (109,153,48) en est plus proche à l'œil (ΔE 9,7) que la plus
 * proche en RVB (127,178,56 ; ΔE 16,8). Avant, elle était comptée fausse. Une couleur moins fidèle que la référence reste un écart.
 */
const lab = (r, g, b) => { const l = [r, g, b].map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const [x, y, z] = [(0.4124564 * l[0] + 0.3575761 * l[1] + 0.1804375 * l[2]) / 0.95047, 0.2126729 * l[0] + 0.7151522 * l[1] + 0.072175 * l[2], (0.0193339 * l[0] + 0.119192 * l[1] + 0.9503041 * l[2]) / 1.08883].map(f); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
const memoFidele = new Map();
export function couleurFidele(r, g, b, idx) {
  const k = ((r << 16) | (g << 8) | b) * 256 + idx; let v = memoFidele.get(k);
  if (v === undefined) {
    const s = lab(r, g, b), e = (i) => { const c = PALETTE[i]; const t = lab((c >> 16) & 255, (c >> 8) & 255, c & 255); return Math.hypot(s[0] - t[0], s[1] - t[1], s[2] - t[2]); };
    v = Boolean(PALETTE[idx]) && idx >> 2 !== 0 && e(idx) <= e(procheJava(r, g, b)) + 1e-9; memoFidele.set(k, v);
  }
  return v;
}
export function empreinteImage(edition, colors) {
  if (!Array.isArray(colors) && !Buffer.isBuffer(colors)) return null;
  // Rapport F/G (F11) : longueur Bedrock invalide = image non jugeable (avant : empreinte d'une image vierge) ; Java : toute longueur
  // autre que 16 384 est lue vierge par le jeu (docs/reference/java-preuves-fg-26.3.txt).
  if (edition === 'bedrock' && colors.length !== 65536) return null;
  if (edition === 'java' && colors.length !== 16384) colors = Buffer.alloc(16384);
  const out = Buffer.alloc(16384 * 3);
  for (let i = 0; i < 16384; i++) {
    let idx;
    if (edition === 'java') { const v = Number(colors[i] ?? 0) & 255; idx = v >> 2 === 0 ? 0 : v; }
    else idx = colors.length < 65536 || (Number(colors[i * 4 + 3]) & 255) === 0 ? 0 : procheJava(Number(colors[i * 4]) & 255, Number(colors[i * 4 + 1]) & 255, Number(colors[i * 4 + 2]) & 255);
    const c = idx ? (PALETTE[idx] & 0xffffff) : 0; out[i * 3] = c >> 16; out[i * 3 + 1] = (c >> 8) & 255; out[i * 3 + 2] = c & 255;
  }
  return crypto.createHash('sha1').update(out).digest('hex');
}
const parMonde = new WeakMap();
const sources = new Map();

/** id de carte → { scale, x, z, dim } de toutes les cartes d'un monde (lu une fois par monde). */
export function cartesDe(edition, world) {
  if (!world) return Promise.resolve(new Map());
  let p = parMonde.get(world);
  if (!p) { p = lire(edition, world); parMonde.set(world, p); }
  return p;
}

async function lire(edition, world) {
  const out = new Map();
  const sig = (d, dims) => ({ scale: Number(d.scale ?? 0), x: Number(d.xCenter), z: Number(d.zCenter), dim: typeof d.dimension === 'string' ? d.dimension : dims[Number(d.dimension ?? 0)] ?? `dim${d.dimension}`, img: empreinteImage(edition, d.colors) });
  if (edition === 'bedrock') {
    for (const k of world.named?.keys() || []) {
      if (!k.startsWith('map_')) continue;
      const e = enregistrementUnique(world, k); if (etatInconnu(e)) { (out.illisibles ||= new Set()).add(k.slice(4)); continue; } // (F09 ; R116 N04)
      const d = e.etat === 'lu' ? plain(e.doc) : null;
      if (d) out.set(k.slice(4), sig(d, DIMS_BEDROCK));
    }
    return out;
  }
  // R115-13 : MÊME inventaire que la famille `donnees` (une entrée par identifiant ; collision contradictoire = inconnue, jamais la dernière lue)
  for (const c of (await world.cartes?.()) || []) { if (c.etat !== 'lu') (out.illisibles ||= new Set()).add(c.id); else if (c.data.colors !== undefined) out.set(c.id, sig(c.data, DIMS_JAVA_ANCIEN)); }
  return out;
}

/** Tables de cartes de la source (ouverte une fois par monde) et de la cible d'un niveau. */
// Contre-audit r114 (A21) : la CORRESPONDANCE des cartes (carte source → carte cible) est celle de la famille `donnees` — même
// fonction (`apparierCartes` : appariement exclusif par zone, images les plus proches d'abord), mêmes entrées — partagée par le
// contrôle des données et celui des objets. Avant, les objets ne regardaient que zone et image : deux objets liés à deux cartes
// distinctes de même zone pouvaient finir liés à une seule.
const pairesParMonde = new WeakMap();
async function pairesDe(ctx, level) {
  const w = ctx[level].world; let p = pairesParMonde.get(w);
  if (!p) {
    p = (async () => {
      const { apparierCartes, cartesCompletes } = await import('../families/donnees.mjs');
      const o = await openSource(ctx.worldId);
      return apparierCartes(ctx.sourceEdition ?? o.edition, await cartesCompletes(o.edition, o.world), await cartesCompletes(ctx[level].edition, w), level === 'roundtrip');
    })();
    pairesParMonde.set(w, p);
  }
  return p;
}
export async function tablesCartes(ctx, level) {
  if (!ctx.worldId || !ctx[level]?.world) return null;
  let s = sources.get(ctx.worldId);
  if (!s) { s = openSource(ctx.worldId).then((o) => cartesDe(o.edition, o.world)); sources.set(ctx.worldId, s); }
  // (F09) correspondance impossible à établir : dite (`erreur`), plus jamais remplacée en silence par la seule zone
  let paires = null, erreur = null; try { paires = await pairesDe(ctx, level); } catch (e) { erreur = String(e.message || e); }
  return { src: await s, dst: await cartesDe(ctx[level].edition, ctx[level].world), paires, ...(erreur ? { erreur } : {}) };
}

/** null = conforme ou non jugeable (carte absente de la source : la source elle-même est vierge) ; sinon ce qui a été vu. */
export function ecartCarte(cartes, attendu, obtenu) {
  if (!cartes) return null;
  const idA = String(attendu).replace(/^carte:/, ''), idB = String(obtenu).replace(/^carte:/, '');
  const a = cartes.src.get(idA);
  // (A21) carte source illisible ou introuvable : sa conservation n'est pas prouvable — non jugée (jamais conforme d'office)
  if (!a) return { nonJuge: 'source-map-not-found-or-unreadable' };
  const b = cartes.dst.get(idB);
  if (!b) return cartes.dst.illisibles?.has(idB) ? { nonJuge: 'target-map-unreadable' } : `${obtenu} (carte absente du monde cible)`;
  if (cartes.erreur && !cartes.paires) return { nonJuge: 'map-correspondence-not-established' };
  // (A21) la carte cible doit être CELLE qui correspond à la carte source (appariement partagé avec `donnees`)
  const p = cartes.paires?.get(idA);
  // (F06) plusieurs cartes de la sortie ressemblent AUTANT à la carte source : l'association n'est pas une identité — non jugé.
  // R115-11 : même quand les images sont identiques — la cible affectée à CETTE carte est une autre ; une carte équivalente appartient, dans
  // l'affectation exclusive, à une autre carte de la source (deux cartes distinctes pointées vers une seule passaient toutes deux). Une permutation
  // complète de cartes jumelles reste possible : ni conforme, ni fautive.
  if (p?.equivalentes?.includes(idB) && String(p.cible.id) !== idB) return { nonJuge: 'ambiguous-map-association' };
  if (cartes.paires && !p) return { nonJuge: 'map-correspondence-not-established' }; // jamais un repli local sur la seule zone
  if (p?.cible && String(p.cible.id) !== idB) return `${obtenu} (autre carte ; la carte ${idA} de la source correspond à la carte ${p.cible.id} de la sortie)`;
  if (p && !p.cible && p.prise && a.scale === b.scale && a.x === b.x && a.z === b.z && a.dim === b.dim) return `${obtenu} (carte de même zone qui correspond déjà à une autre carte de la source)`;
  if (!(a.scale === b.scale && a.x === b.x && a.z === b.z && a.dim === b.dim)) return `${obtenu} (autre carte : centre ${b.x},${b.z} échelle ${b.scale} ${b.dim} ; attendu ${a.x},${a.z} échelle ${a.scale} ${a.dim})`;
  // Audit r114 (I2) : même zone, mais l'image pointée est EXACTEMENT celle d'une autre carte de la source (deux cartes
  // verrouillées de la même zone à deux dates : références interverties). Une image seulement dégradée reste jugée par `donnees`.
  if (a.img && b.img && a.img !== b.img) {
    const idA = String(attendu).replace(/^carte:/, '');
    for (const [id3, a2] of cartes.src) if (id3 !== idA && a2.scale === a.scale && a2.x === a.x && a2.z === a.z && a2.dim === a.dim && a2.img === b.img) return `${obtenu} (image de la carte ${id3} de la source, pas de la carte ${idA})`;
  }
  return null;
}
