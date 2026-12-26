// R128-39 (audit n° 5, F2/F3) — place RÉELLE d'un tableau ou d'un cadre Java. Jar 26.3 : BlockAttachedEntity.readAdditionalSaveData lit `block_pos` (gardé s'il
// est à moins de 16 blocs de `Pos`), puis setDirection → recalculateBoundingBox → setPosRaw(centre de la boîte) : la `Pos` enregistrée est remplacée.
// Painting.calculateBoundingBox et ItemFrame.createBoundingBox : centre du bloc reculé de 0,46875 vers le mur ; un tableau de taille paire est décalé de 0,5.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let _t = null; const tailles = () => (_t ||= JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/tableaux-java-26.3.json', import.meta.url)), 'utf8')).tailles);
const PLAT = [[0, 0, 1], [-1, 0, 0], [0, 0, -1], [1, 0, 0]], ANTI = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]]; // 0 sud, 1 ouest, 2 nord, 3 est ; sens antihoraire
const ESPACE = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]]; // 0 bas, 1 haut, 2 nord, 3 sud, 4 ouest, 5 est
/** Position que le jeu donne à l'entité `p` (NBT lu à plat) ; undefined : pas une entité accrochée, ou calcul impossible → la position écrite fait foi. */
export function placeAccrochee(p) {
  const tableau = p.id === 'minecraft:painting'; if (!tableau && !/^minecraft:(glow_)?item_frame$/.test(String(p.id))) return undefined;
  const b = Array.isArray(p.block_pos) && p.block_pos.length === 3 ? p.block_pos.map(Number) : undefined, pos = Array.isArray(p.Pos) ? p.Pos.map(Number) : undefined;
  if (!b || pos?.length !== 3 || [...b, ...pos].some((x) => !Number.isFinite(x))) return undefined;
  if (Math.hypot(...b.map((x, i) => x - Math.floor(pos[i]))) >= 16) return undefined; // refusé par le jeu
  const n = Number(tableau ? p.facing ?? 0 : p.Facing ?? 0), d = (tableau ? PLAT : ESPACE)[n]; if (!d) return undefined;
  const c = b.map((x, i) => x + 0.5 - d[i] * 0.46875); if (!tableau) return c;
  const t = tailles()[String(p.variant ?? 'alban').replace(/^minecraft:/, '')]; if (!t) return undefined; // tableau d'un datapack : taille inconnue
  const pair = (x) => (x % 2 === 0 ? 0.5 : 0); return [c[0] + ANTI[n][0] * pair(t[0]), c[1] + pair(t[1]), c[2] + ANTI[n][2] * pair(t[0])];
}
