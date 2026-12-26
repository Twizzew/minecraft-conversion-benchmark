// R122e-F (19/12/2026) — `distance` d'une feuille Java : valeur DÉRIVÉE, que le jeu recalcule (LeavesBlock.updateDistance, jar 26.3 : minimum sur les
// 6 voisins de getOptionalDistanceAt + 1, plafonné à 7 ; un voisin du tag `prevents_nearby_leaf_decay` = `#logs` vaut 0, une feuille vaut sa distance).
// Mesuré sur Java 26.4 (coordinateur, 19/12) : la source J01 porte des ticks en retard sur ses feuilles et le jeu recalcule `distance=7` dès le chargement —
// la distance stockée d'une source n'est donc pas ce que le joueur aura. Règle : la distance d'une SORTIE Java est juste si elle est celle de la source
// (retour) ou celle que le jeu recalcule d'après les troncs et les feuilles de la sortie (chemin de feuilles, rayon 6) ; sinon c'est un écart (une feuille
// non persistante à 7 près d'un tronc pourrit : vraie perte). Distance indéterminable (chemin qui sort de la zone lue) : non jugée.
const BOIS = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'pale_oak', 'mangrove', 'cherry', 'poplar'];
// tags `minecraft:logs` du jar 26.3 (logs_that_burn + crimson_stems + warped_stems, relus le 19/12/2026)
export const TRONCS = new Set([...BOIS.flatMap((b) => [`minecraft:${b}_log`, `minecraft:${b}_wood`, `minecraft:stripped_${b}_log`, `minecraft:stripped_${b}_wood`]),
  ...['crimson', 'warped'].flatMap((b) => [`minecraft:${b}_stem`, `minecraft:stripped_${b}_stem`, `minecraft:${b}_hyphae`, `minecraft:stripped_${b}_hyphae`])]);
export const estFeuille = (n) => /^minecraft:[a-z_]*_leaves$/.test(String(n || ''));
/**
 * R128-74, complète R127-10 (jar 26.3, LeavesBlock.decaying et isRandomlyTicking) : une feuille pourrit si `distance` = 7 ET `persistent` = false, dans aucun autre cas. Deux états
 * de feuille ont le même effet s'ils pourrissent tous deux, ou aucun des deux ; `persistent` lui-même est comparé à part.
 */
export const pourrit = (p) => Number(p?.distance) === 7 && String(p?.persistent) !== 'true';
/**
 * R128-74 — retour Java, feuille de même nom dont la distance diffère : true (même devenir), false (écart), null (non établi). Le jeu garde la valeur écrite, sauf si une
 * mise à jour attend sur la feuille (`tickA` source, `tickB` sortie : elle recalcule la distance d'après les troncs ; `rcA`, `rcB` : fonctions qui la donnent, null = illisible).
 */
export async function memeDevenir(a, b, tickA, tickB, rcA, rcB) {
  if (pourrit(a) === pourrit(b)) return true;
  const da = tickA ? await rcA() : a.distance, db = tickB ? await rcB() : b.distance; if (da === null || db === null) return null;
  return pourrit({ ...a, distance: da }) === pourrit({ ...b, distance: db });
}
const V = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/**
 * Distance que le jeu recalcule pour la feuille en (x, y, z) : 1 à 6 (tronc atteint par un chemin de feuilles), 7 (aucun), ou null (une case nécessaire
 * est illisible : `lire` rend undefined). `lire(x, y, z)` → nom du bloc (synchrone ou promesse).
 */
export async function distanceRecalculee(lire, x, y, z) {
  const vus = new Set([`${x},${y},${z}`]); let front = [[x, y, z]];
  for (let d = 0; d <= 5; d++) {
    const suivant = []; let inconnu = false;
    for (const [a, b, c] of front) for (const [dx, dy, dz] of V) {
      const p = [a + dx, b + dy, c + dz], k = p.join(','); const n = await lire(...p);
      if (n === undefined) { inconnu = true; continue; }
      if (TRONCS.has(n)) return d + 1;
      if (estFeuille(n) && !vus.has(k)) { vus.add(k); suivant.push(p); }
    }
    if (inconnu) return null; // un tronc pourrait être à d + 1 dans la case illisible
    if (!suivant.length) return 7;
    front = suivant;
  }
  return 7;
}
