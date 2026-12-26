// MCCB 2026-12 (règle 81, 06/12/2026) : quelles données d'un chunk Java NON terminé sont DÉFINITIVES.
// Preuve : pyramide de génération du jeu 26.3 (net.minecraft.world.level.chunk.status.ChunkPyramid.GENERATION_PYRAMID,
// lue par réflexion sur le jar 4508d006 — docs/reference/java-chunk-pyramid-26.3.txt) :
//   • étapes : empty → structure_starts → structure_references → biomes → terrain → features → initialize_light → light →
//     spawn → full ;
//   • `features` écrit des blocs dans un rayon de 1 chunk (blockStateWriteRadius = 1) : décorer un voisin peut encore
//     modifier ce chunk (arbre, lac, filon, pièce de structure, créature de structure) ;
//   • `initialize_light` ne dépend que du chunk lui-même (directDependencies = [features]) : ses voisins peuvent ne pas être
//     décorés ;
//   • `light` exige les 8 voisins à `initialize_light` (donc décorés) ; `initialize_light`, `light`, `spawn`, `full` n'écrivent
//     aucun bloc (blockStateWriteRadius = −1) ; les créatures de départ n'arrivent qu'à `spawn` ;
//   • les biomes sont fixés par l'étape `biomes` et ne changent plus.
// Donc :
//   'fini'      : full (ou sans statut) — tout est jugé (comme avant) ;
//   'definitif' : light ou spawn, ou initialize_light dont les 8 voisins sont au moins à `features` — blocs, états, biomes,
//                 blocs-entités, objets et entités PRÉSENTS sont définitifs (les créatures de `spawn` n'existent pas encore :
//                 rien à juger pour elles) ;
//   'biomes'    : initialize_light avec un voisin non décoré — seuls les biomes sont définitifs ;
//   'incomplet' : avant initialize_light — non jugé (règle 38 inchangée pour ces chunks).
// Critère identique pour tous les convertisseurs : il ne lit que la SOURCE.
export const ORDRE = ['empty', 'structure_starts', 'structure_references', 'biomes', 'terrain', 'features', 'initialize_light', 'light', 'spawn', 'full'];
const rang = (st) => (st === undefined || st === null ? ORDRE.length - 1 : ORDRE.indexOf(String(st).replace(/^minecraft:/, '')));
export const statutDe = (tag) => tag?.value?.Status?.value ?? tag?.value?.Level?.value?.Status?.value;

const caches = new WeakMap();
async function rangVoisin(world, dim, cx, cz) {
  let c = caches.get(world); if (!c) { c = new Map(); caches.set(world, c); }
  const k = `${dim}|${cx}|${cz}`;
  if (!c.has(k)) { const t = await world.chunk(dim, cx, cz); c.set(k, t ? rang(statutDe(t)) : -1); }
  return c.get(k);
}

/** Catégorie d'un chunk Java de la source : 'fini' | 'definitif' | 'biomes' | 'incomplet' (+ statut lu). */
export async function categorieJava(world, dim, cx, cz, tag) {
  const st = statutDe(tag); const r = rang(st);
  const statut = st === undefined ? 'full' : String(st).replace(/^minecraft:/, '');
  if (r === ORDRE.length - 1) return { categorie: 'fini', statut };
  if (r === ORDRE.indexOf('light') || r === ORDRE.indexOf('spawn')) return { categorie: 'definitif', statut };
  if (r === ORDRE.indexOf('initialize_light')) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      if ((await rangVoisin(world, dim, cx + dx, cz + dz)) < ORDRE.indexOf('features')) return { categorie: 'biomes', statut };
    }
    return { categorie: 'definitif', statut };
  }
  return { categorie: 'incomplet', statut };
}
