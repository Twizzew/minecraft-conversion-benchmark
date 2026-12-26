// Données de monde propres à Java : contenu réel ou état neuf du jeu (sorties de families/world.mjs en R127 pour être partagées avec lib/sans-solution.mjs).
import { valeurLibre } from './nbt.mjs';
export const lireSem = (v) => { if (v === undefined || v === null) return undefined; try { return JSON.parse(v); } catch { return undefined; } };
export const CATEGORIES_ELEMENTS = { scheduled_events: (d) => (d?.events || []).length, custom_boss_events: (d) => Object.keys(d || {}).length, stopwatches: (d) => Object.keys(d?.stopwatches || d || {}).length, custom_clocks: (d) => Object.keys(d || {}).length, raids: (d) => (d?.raids || []).length,
  random_sequences: (d) => Object.keys(d?.sequences || {}).length + (Number(valeurLibre(d?.salt ?? 0)) ? 1 : 0) }; // (R117) scalaires typés des données libres
export const BORDURE_NEUVE = { center_x: 0, center_z: 0, damage_per_block: 0.2, lerp_target: 59999968, lerp_time: 0, safe_zone: 5, size: 59999968, warning_blocks: 5, warning_time: 15 };
export const bordureNeuve = (v) => { const d = lireSem(v); return !d || Object.entries(d).every(([k, x]) => k in BORDURE_NEUVE && Math.abs(Number(valeurLibre(x)) - BORDURE_NEUVE[k]) < 1e-6); };
/**
 * R128-79 : bordure que le jeu a vraiment sans fichier. La valeur 15 ci-dessus est celle du constructeur seul ; ServerLevel.getWorldBorder applique ensuite
 * WorldBorder.Settings.DEFAULT, dont `warning_time` vaut 300 (jar 26.3 : docs/reference/java-dragon-26.3-r128.txt § 7). Les deux valent « neuve ».
 */
export const bordureDuJeu = (v) => { const d = lireSem(v); return bordureNeuve(v) || (Number(valeurLibre(d?.warning_time ?? 15)) === 300 && bordureNeuve(JSON.stringify({ ...d, warning_time: 15 }))); };
/**
 * R127-16 (jar 26.3, WorldBorder.StaticBorderExtent.updateBox) : chaque bord est plafonné à ±29 999 984 — centrée à l'origine et immobile, une bordure de
 * 60 000 000 est celle de 59 999 968. Les autres réglages (dégâts, avertissements) restent comparés.
 */
const bordurePlafonnee = (v) => { const d = lireSem(v); if (!d) return null; const n = (k) => Number(valeurLibre(d[k] ?? BORDURE_NEUVE[k])), M = BORDURE_NEUVE.size; if (n('center_x') === 0 && n('center_z') === 0 && n('lerp_time') === 0 && n('size') >= M && n('lerp_target') >= M) { d.size = M; d.lerp_target = M; } return JSON.stringify(Object.fromEntries(Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1)))); };
export const memeBordure = (a, b) => { const x = bordurePlafonnee(a); return x !== null && x === bordurePlafonnee(b); };
export const elementsDe = (c, v) => CATEGORIES_ELEMENTS[c](lireSem(v));
/** Bordure qui n'arrête personne : centre et taille d'origine (dégâts et avertissements n'ont d'effet qu'à la bordure). */
export const bordureSansLimite = (v) => { const d = lireSem(v); const n = (k) => Number(valeurLibre(d[k] ?? BORDURE_NEUVE[k])), M = BORDURE_NEUVE.size; return !d || (['center_x', 'center_z'].every((k) => n(k) === 0) && n('size') >= M && (n('lerp_time') === 0 || n('lerp_target') >= M)); }; // (R128-79) plafond du jeu ; cible ignorée quand la bordure est immobile
