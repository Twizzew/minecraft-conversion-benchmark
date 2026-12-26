// R128-61 (8e audit) — propriétés de l'ÉTAT d'un bloc Java que Bedrock range dans le BLOC-ENTITÉ : la table des états ne les distingue pas, une perte
// n'était donc vue nulle part (UMT : 33 boîtes de Shulker tournées, 187 statues redressées). Recensement complet des propriétés Java que la table ne
// distingue pas : _work-banc-mutations/audit-r128/props.mjs ; les autres sont jugées ailleurs, passagères ou sans porteur (KNOWN_LIMITATIONS § 1.19).
//   boîte de Shulker : `facing` ↔ ShulkerBox.facing (0 bas, 1 haut, 2 nord, 3 sud, 4 ouest, 5 est) ; statue de golem : `copper_golem_pose` ↔ Pose ;
//   tête posée au sol : `rotation` (seizièmes) ↔ Skull.Rotation (degrés) ; bloc musical : `note` ↔ Music.note.
// Codages : deux convertisseurs indépendants concordants sur les 66 boîtes orientées, 239 statues, 208 têtes et 1 279 blocs musicaux de J01 (porte6.mjs).
import { fullJavaState } from './registry.mjs';
const FACES = ['down', 'up', 'north', 'south', 'west', 'east'], POSES = ['standing', 'sitting', 'running', 'star'];
const n = (v) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? undefined : Number(v));
const REGLES = [
  // `facing` absent : valeur que le jeu prend non mesurée, non jugée
  { re: /^minecraft:(\w+_)?shulker_box$/, k: 'facing', j: (p) => p.facing, b: (t) => FACES[n(t?.facing) ?? -1] },
  { re: /^minecraft:(\w+_)?copper_golem_statue$/, k: 'Pose', j: (p) => p.copper_golem_pose, b: (t) => POSES[n(t?.Pose) ?? 0] },
  { re: /^minecraft:(?!piston_head$)(?!\w*_wall_)\w+_(skull|head)$/, k: 'Rotation', j: (p) => n(p.rotation), b: (t) => ((Math.round((n(t?.Rotation) ?? 0) / 22.5) % 16) + 16) % 16 },
  { re: /^minecraft:note_?block$/, k: 'note', j: (p) => n(p.note), b: (t) => n(t?.note) ?? 0 },
];
const _r = new Map();
/** Règle du bloc `nom`, ou null (mémorisée : appelée pour chaque cellule du terrain). */
export const reglePortee = (nom) => { let r = _r.get(nom); if (r === undefined) { r = REGLES.find((x) => x.re.test(nom)) || null; _r.set(nom, r); } return r; };
/** `java` = { name, props } ; `be` = bloc-entité Bedrock lu simplement (ou null). → { k, sv, tv, ok } dans le sens de la source, { k, inconnu }, ou null. */
export function ecartPorte(srcEd, java, be) {
  const r = java && reglePortee(java.name); if (!r) return null;
  const a = r.j(fullJavaState(java.name, java.props || {}).props), b = r.b(be); if (a === undefined || b === undefined) return { k: r.k, inconnu: true };
  const [sv, tv] = srcEd === 'java' ? [a, b] : [b, a]; return { k: r.k, sv, tv, ok: a === b };
}
