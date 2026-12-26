// R128-85 (audit n° 17) — créature ORDINAIRE (attribut de son espèce, écrit ou absent) à qui la sortie donne la valeur de l'AUTRE édition : le jeu la garde.
//   Bedrock 1.26.70.3 (mesuré, docs/reference/bedrock-attributs-ecrits-r128-1.26.70.txt) : seule la VITESSE écrite change la créature ; la portée de vue n'a aucun
//   effet (les distances sont dans les comportements) et l'attaque est reposée au chargement → non jugées. Java 26.3 lit les quatre.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const lire = (f) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../../docs/reference/${f}`, import.meta.url)), 'utf8'));
const JAVA = lire('java-attributs-defaut-26.3.v1.json').especes, { especes: BEDROCK, moteur: MOTEUR } = lire('bedrock-attributs-defaut-bds.v1.json');
const num = (v) => Number(v?.value ?? v), proche = (a, b) => Math.abs(a - b) <= 1e-3, ns = (x) => (String(x).includes(':') ? String(x) : `minecraft:${x}`);
// (nom Java, nom Bedrock) ; `minecraft:attack` : nom du composant dans la table Bedrock
const NOMS = [['minecraft:movement_speed', 'minecraft:movement'], ['minecraft:attack_damage', 'minecraft:attack_damage'], ['minecraft:follow_range', 'minecraft:follow_range'], ['minecraft:knockback_resistance', 'minecraft:knockback_resistance']];
// vitesse écrite sans effet mesuré (calmar, calmar luisant, vex, dauphin et axolotl dans l’eau), reposée par le jeu (shulker) ou effet non mesuré (phantom, wither, dragon)
const SANS_EFFET = /^minecraft:(squid|glow_squid|vex|dolphin|axolotl|shulker|phantom|wither|ender_dragon)$/;
// valeurs natives que la table des définitions ne donne pas (B01 à B03 et un monde de survie natif de 7 000 entités)
const NATIVES = { 'minecraft:drowned': { 'minecraft:movement': [0.25] }, 'minecraft:hoglin': { 'minecraft:knockback_resistance': [0] } };
// valeurs que Java 26.3 pose LUI-MÊME (appels à setBaseValue du jar) : null = toute valeur
const POSEES = { 'minecraft:panda': { 'minecraft:movement_speed': [0.07] }, 'minecraft:wither_skeleton': { 'minecraft:attack_damage': [4] }, 'minecraft:goat': { 'minecraft:attack_damage': [1] }, 'minecraft:hoglin': { 'minecraft:attack_damage': [0.5] },
  'minecraft:zoglin': { 'minecraft:attack_damage': [0.5] }, 'minecraft:phantom': { 'minecraft:attack_damage': null }, 'minecraft:ravager': { 'minecraft:movement_speed': null },
  // sans effet en jeu : Creeper.doHurtTarget rend vrai sans blesser ; le porte-armure n'est pas repoussé ; recul du dragon non mesuré
  'minecraft:creeper': { 'minecraft:attack_damage': null }, 'minecraft:armor_stand': { 'minecraft:knockback_resistance': null }, 'minecraft:ender_dragon': { 'minecraft:knockback_resistance': null } };
const TAILLE = /^minecraft:(slime|magma_cube|sulfur_cube)$/, TIREE = /^minecraft:(horse|zombie_horse)$/;
const MONTURES = /^minecraft:(donkey|mule|camel|camel_husk|skeleton_horse|llama|trader_llama)$/; // vitesse depuis Bedrock : déjà jugée par la règle des montures
const base = (d, ed, nom) => { const a = (Array.isArray(d[ed === 'java' ? 'attributes' : 'Attributes']) ? d[ed === 'java' ? 'attributes' : 'Attributes'] : []).find((x) => ns(ed === 'java' ? x?.id : x?.Name) === nom); const v = a && num(ed === 'java' ? a.base : a.Base ?? a.Current); return Number.isFinite(v) ? v : undefined; };
/** Valeurs de l'espèce Bedrock (celles de ses groupes comprises, R128-86), sinon celle du moteur, ou null (inconnue ou tirée au sort). */
function especeBedrock(id, nom) {
  const x = BEDROCK[id]?.[nom] ?? (nom === 'minecraft:attack_damage' ? BEDROCK[id]?.['minecraft:attack'] : undefined); if (!x && BEDROCK[id] && MOTEUR[nom] !== undefined) return [MOTEUR[nom]]; if (!x || x.plage || !x.valeurs.length) return null; return [...x.valeurs, ...(NATIVES[id]?.[nom] || [])];
}
/** Attributs de la sortie qui ne sont pas ceux de l'espèce alors que la source est ordinaire : { juges: [noms], faux: [[nom, attendu, écrit]] }. */
export function attributsAutreEdition(sourceEdition, srcId, tgtId, s, t) {
  const juges = [], faux = []; if (TAILLE.test(srcId) || TIREE.test(srcId)) return { juges, faux };
  for (const [j, b] of NOMS) {
    if (sourceEdition === 'java') {
      if (b !== 'minecraft:movement' || SANS_EFFET.test(tgtId) || num(s.NoAI) === 1) continue; // figée par `NoAI` : elle ne se déplace pas
      const def = JAVA[srcId]?.[j], v = base(s, 'java', j), ok = especeBedrock(tgtId, b), w = base(t, 'bedrock', b);
      if (def === undefined || !ok || w === undefined || (v !== undefined && !proche(v, def))) continue; // réglée à la source : règles de R128-64 et des montures
      juges.push(b); if (!ok.some((x) => proche(x, w))) faux.push([b, ok[0], w]);
    } else {
      if (b === 'minecraft:movement' && MONTURES.test(srcId)) continue;
      const def = JAVA[tgtId]?.[j], v = base(s, 'bedrock', b), ok = especeBedrock(srcId, b), w = base(t, 'java', j), pose = POSEES[tgtId]?.[j];
      if (def === undefined || pose === null || w === undefined || (v !== undefined && ok && !ok.some((x) => proche(x, v)))) continue; // absente : le jeu prend celle de l'espèce
      if (v !== undefined && !ok) continue; juges.push(j); if (![def, ...(pose || [])].some((x) => proche(x, w))) faux.push([j, def, w]);
    }
  }
  return { juges, faux };
}
