// R128-49 (audit indépendant n° 6, 23/12/2026) — marques `PostProcessing` d'un chunk Java : cases que le jeu termine au premier chargement actif du chunk.
// LevelChunk.postProcessGeneration (jar 26.3), pour chaque marque : `FluidState.tick` si le bloc contient un fluide ; puis, hors bloc liquide,
// `Block.updateFromNeighbourShapes` (faces d'une barrière… recalculées des voisins ; sable et gravier : chute programmée) et `setBlock` sans effet sur les voisins.
// Essai au serveur 26.3 (docs/reference/java-marques-postprocessing-26.3.txt) : 28 cases marquées de J03 sur 28 changent dans la source ; aucune dans une sortie sans marques.
import { plain } from './nbt.mjs';
import { bits, plein, voisinsConnexions } from './connexions-java.mjs';
const memo = new WeakMap(), VIDE = new Set();
/** Cases marquées du chunk (`tag` NBT) : ensemble de « x,y,z » absolus. */
export function marquesDe(tag) {
  const root = tag?.value?.Level?.value || tag?.value; if (!root?.PostProcessing) return VIDE;
  if (!memo.has(tag)) {
    const X = Number(plain(root.xPos)) * 16, Z = Number(plain(root.zPos)) * 16, Y = Number(plain(root.yPos ?? { type: 'int', value: -4 })), o = new Set();
    (plain(root.PostProcessing) || []).forEach((l, i) => { for (const v of l || []) o.add(`${X + (v & 15)},${(Y + i) * 16 + ((v >> 4) & 15)},${Z + ((v >> 8) & 15)}`); });
    memo.set(tag, o);
  }
  return memo.get(tag);
}
const AIR = /^minecraft:(cave_|void_)?air$/, LIQUIDE = /^minecraft:(water|lava)$/;
const NOYE = /^minecraft:(kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)$/; // toujours dans l'eau (pas de propriété)
const OUVERT = /^minecraft:(water|lava|kelp|kelp_plant|seagrass|tall_seagrass|bubble_column|glow_lichen|sculk_vein)$/; // sans collision : le fluide sort par toutes ses faces
const TOMBE = /^minecraft:(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|dragon_egg|[a-z_]+_concrete_powder|(chipped_|damaged_)?anvil)$/;
const fluideDe = (b) => (LIQUIDE.test(b.name) ? b.name : NOYE.test(b.name) || b.props?.waterlogged === 'true' ? 'minecraft:water' : null);
/** R128-75 : fluide exact de la case, comme `FluidState` (jar 26.3) — `level` ≠ 0 : fluide qui coule, un AUTRE fluide pour les mises à jour programmées. */
export const fluideTick = (b) => { const f = fluideDe(b); return f && LIQUIDE.test(b.name) && !estSource(b) ? f.replace(':', ':flowing_') : f; };
const estSource = (b) => !LIQUIDE.test(b.name) || String(b.props?.level ?? '0') === '0';
/** Mise à jour programmée équivalente à la marque de ce bloc : { genre, i } comme dans `fluid_ticks` / `block_ticks`, ou null. */
export function actionsMarque(b) {
  if (!b) return []; const f = fluideTick(b); return [...(f ? [{ genre: 'fluide', i: f }] : []), ...(LIQUIDE.test(b.name) ? [] : [{ genre: 'bloc', i: b.name }])];
}
const MULTIFACE = /^minecraft:(glow_lichen|sculk_vein|resin_clump)$/, OPPOSE = { north: 'south', south: 'north', east: 'west', west: 'east' };
const DIRS = { down: [0, -1, 0, 'up'], up: [0, 1, 0, 'down'], north: [0, 0, -1, 'south'], south: [0, 0, 1, 'north'], west: [-1, 0, 0, 'east'], east: [1, 0, 0, 'west'] };
const COTES = [[1, 0, 0, 'west'], [-1, 0, 0, 'east'], [0, 0, 1, 'north'], [0, 0, -1, 'south']];
/** Le fluide `f` entre-t-il dans le bloc `n` par sa face `face` ? (FlowingFluid.canMaybePassThrough) null : non établi. */
function entre(f, n, face) {
  if (!n) return null; if (AIR.test(n.name)) return true;
  if (fluideDe(n) === f) return estSource(n) ? false : face === 'up' ? false : null; // eau sur eau, lave sur lave : pas remplacée vers le bas (canBeReplacedWith)
  if (fluideDe(n)) return null; const p = plein(n, face); return p === true ? false : null;
}
// (R128-87) barrière, vitre, muret : aucune face pleine, ni de forme ni de collision (MultifaceBlock.canAttachTo) — mesuré : lichen de J03 tenu par une barrière, retiré par le serveur 26.3
const JAMAIS_PLEIN = /(_fence|_pane|_bars|_wall)$/;
const sansAppui = ([x, y, z, face], lire) => { const n = lire(x, y, z); return !n ? null : AIR.test(n.name) || JAMAIS_PLEIN.test(n.name) ? true : plein(n, face) === true ? false : null; };
export const estMultiface = (nom) => MULTIFACE.test(nom);
/** Faces présentes d'un lichen (MultifaceBlock.updateShape) : { face: true (sans appui, tombe) | false (tenue) | null (non établi) }. */
export const facesSansAppui = (b, lire) => Object.fromEntries(Object.entries(DIRS).filter(([k]) => b.props?.[k] === 'true').map(([k, d]) => [k, sansAppui(d, lire)]));
/**
 * La marque du bloc `b` change-t-elle le monde ? `lire(dx, dy, dz)` → bloc voisin { name, props } ou undefined (illisible, hors du chunk lu).
 * true : oui (écoulement dans l'air, chute) ; false : non ; null : non établi. Les liaisons (barrières…) sont jugées avec les états, pas ici.
 */
export function effetMarque(b, lire) {
  if (!b || AIR.test(b.name)) return false;
  const f = fluideDe(b);
  if (f) {
    const bas = entre(f, lire(0, -1, 0), 'up'), cotes = COTES.map(([x, y, z, face]) => entre(f, lire(x, y, z), face));
    if (OUVERT.test(b.name) && (bas === true || (estSource(b) && cotes.includes(true)))) return true;
    return bas === false && cotes.every((x) => x === false) && (estSource(b)) ? false : null;
  }
  if (TOMBE.test(b.name)) { const n = lire(0, -1, 0); if (!n) return null; if (AIR.test(n.name) || LIQUIDE.test(n.name) || /^minecraft:(soul_)?fire$/.test(n.name)) return true; return plein(n, 'up') === true ? false : null; }
  if (voisinsConnexions(b.name)) return false; // faces recalculées : jugées avec les états du bloc (families/terrain.mjs, etatApresMarque)
  // lichen, veine de sculk, résine : les faces sans appui tombent (jugées avec les états, facesSansAppui) ; sans aucune face, le bloc disparaît. Torche murale : tombe sans appui.
  if (MULTIFACE.test(b.name)) { const l = Object.values(facesSansAppui(b, lire)); return l.length && l.every((x) => x === true) ? true : l.includes(false) ? false : null; }
  if (/_?wall_torch$/.test(b.name) && DIRS[OPPOSE[b.props?.facing]]) return sansAppui(DIRS[OPPOSE[b.props.facing]], lire);
  const v = bits(b); return v !== null && (v & 63) === 63 ? false : null; // cube plein : aucune mise à jour de forme
}
