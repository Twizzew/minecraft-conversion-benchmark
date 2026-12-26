#!/usr/bin/env node
// Mission 13/12 (L05) — valeurs d'ATTRIBUTS par défaut de chaque espèce, lues dans le SERVEUR OFFICIEL Bedrock (définitions d'entités du
// dernier pack vanilla qui définit chaque fichier, composants de base et groupes). Une entrée d'attribut perdue n'est « technique » que si
// sa valeur est celle que le jeu repose depuis ces composants ; une valeur tirée au hasard (plage) ou personnalisée garde sa gravité.
//   node tools/reference/build-attributs-bds.mjs <dossier BDS extrait>   → docs/reference/bedrock-attributs-defaut-bds.v1.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const bds = process.argv[2]; const ICI = path.dirname(fileURLToPath(import.meta.url));
function lireBrarchive(f) {
  const b = fs.readFileSync(f); const n = b.readUInt32LE(8); const base = 16 + 256 * n; const out = {};
  for (let i = 0; i < n; i++) { const o = 16 + 256 * i; const l = b[o]; const nom = b.subarray(o + 1, o + 1 + l).toString('utf8'); const off = b.readUInt32LE(o + 248), len = b.readUInt32LE(o + 252); out[nom] = b.subarray(base + off, base + off + len).toString('utf8'); }
  return out;
}
const ver = (s) => (s.split('_')[1] || '0').split('.').map(Number);
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const bp = path.join(bds, 'behavior_packs'); const ent = {};
for (const p of fs.readdirSync(bp).filter((x) => /^vanilla(_[\d.]+)?$/.test(x)).sort(cmp)) {
  const f = path.join(bp, p, '__brarchive', 'entities.brarchive'); if (!fs.existsSync(f)) continue;
  for (const txt of Object.values(lireBrarchive(f))) { try { const j = JSON.parse(txt.replace(/^\s*\/\/.*$/gm, '')); ent[j['minecraft:entity'].description.identifier] = j['minecraft:entity']; } catch { /* fichier non JSON */ } }
}
// composant → attribut sauvegardé, et champ de la valeur
const COMPOSANTS = { 'minecraft:movement': ['minecraft:movement', 'value'], 'minecraft:underwater_movement': ['minecraft:underwater_movement', 'value'], 'minecraft:lava_movement': ['minecraft:lava_movement', 'value'], 'minecraft:follow_range': ['minecraft:follow_range', 'value'], 'minecraft:knockback_resistance': ['minecraft:knockback_resistance', 'value'], 'minecraft:attack': ['minecraft:attack_damage', 'damage'], 'minecraft:attack_damage': ['minecraft:attack_damage', 'value'], 'minecraft:friction_modifier': ['minecraft:friction_modifier', 'value'], 'minecraft:air_drag_modifier': ['minecraft:air_drag_modifier', 'value'], 'minecraft:horse.jump_strength': ['minecraft:horse.jump_strength', 'value'] };
// Défauts du MOTEUR quand l'espèce n'a pas le composant : valeur sauvegardée unique sur les acteurs natifs concernés. Établis sur B01–B03 (106
// entités, 23 espèces) et vérifiés sur R01, monde de survie indépendant (6 961 entités ; nombre d'espèces portant la valeur entre parenthèses) :
// portée 16 (45), lave 0,02 (61), nage 0,02 (52), frottement et traînée 1 (26). Porte-armure : déplacement 0,7 (22 entités sur 22).
const MOTEUR = { 'minecraft:follow_range': 16, 'minecraft:lava_movement': 0.02, 'minecraft:underwater_movement': 0.02, 'minecraft:friction_modifier': 1, 'minecraft:air_drag_modifier': 1, 'minecraft:absorption': 0, 'minecraft:luck': 0, 'minecraft:bounciness': 0, 'minecraft:knockback_resistance': 0 };
const out = {};
for (const [id, def] of Object.entries(ent)) {
  const a = {}; const noter = (c, plage) => { for (const [comp, [attr, champ]] of Object.entries(COMPOSANTS)) { const v = c?.[comp]?.[champ]; if (v === undefined) continue; const x = (a[attr] ||= { valeurs: [], plage: false }); if (typeof v === 'number') { if (!x.valeurs.includes(v)) x.valeurs.push(v); }
    // dégâts en plage : l'attribut sauvegardé est la borne basse (golem de fer {7, 21} → 7 : tous les natifs, B02, B03 et R01), pas un tirage
    else if (attr === 'minecraft:attack_damage' && Number.isFinite(v?.range_min ?? v?.[0])) { const b = v.range_min ?? v[0]; if (!x.valeurs.includes(b)) x.valeurs.push(b); }
    else x.plage = true; if (plage) x.groupe = true; } };
  noter(def.components); for (const g of Object.values(def.component_groups || {})) noter(g, true);
  if (Object.keys(a).length) out[id] = a;
}
(out['minecraft:armor_stand'] ||= {})['minecraft:movement'] = { valeurs: [0.7], plage: false, mesure: 'acteurs natifs (22 sur 22)' };
const dest = path.join(ICI, '..', '..', 'docs', 'reference', 'bedrock-attributs-defaut-bds.v1.json');
fs.writeFileSync(dest, JSON.stringify({ schema: 'mccb.bedrock-attributs-defaut/1', source: { serveur: 'bds', dossier: path.basename(path.resolve(bds)) }, moteur: MOTEUR, especes: Object.fromEntries(Object.entries(out).sort()) }, null, 1) + '\n');
console.log(`${Object.keys(out).length} espèces → ${dest}`);
