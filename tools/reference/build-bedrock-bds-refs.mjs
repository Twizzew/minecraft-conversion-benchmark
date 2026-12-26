#!/usr/bin/env node
// Références Bedrock tirées du SERVEUR OFFICIEL (Bedrock Dedicated Server de Mojang), jamais d'un convertisseur.
//   node tools/reference/build-bedrock-bds-refs.mjs <dossier BDS extrait> <sortie-aide.txt> <level.dat d'un monde neuf>
// Entrées : les définitions d'entités du serveur (behavior_packs/vanilla*/__brarchive/entities.brarchive, dernier pack
// qui définit chaque fichier), la sortie console de `/help 1…45` (triches activées) et le level.dat d'un monde créé
// par le serveur sans réglage (valeurs par défaut des règles de jeu). Sortie : docs/reference/bedrock-bds-refs.v1.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNbt, plain } from '../lib/nbt.mjs';
import { BEDROCK_GAMERULE_FIELDS } from './gamerules.v1.mjs';

const [bds, aide, levelDat] = process.argv.slice(2);
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : null; };
// --client <resource_packs/vanilla/__brarchive du jeu Bedrock installé> : poses officielles du porte-armure.
// --biomes <biomes-ids.json> : identifiant numérique de chaque biome, relevé dans le Data3D d'un monde généré par le
//   serveur à la position que `/locate biome` lui donne (tools/banc-mutations : procédure du 05/12/2026).
const ICI = path.dirname(fileURLToPath(import.meta.url));
function lireBrarchive(f) {
  const b = fs.readFileSync(f); const n = b.readUInt32LE(8); const base = 16 + 256 * n; const out = {};
  for (let i = 0; i < n; i++) { const o = 16 + 256 * i; const l = b[o]; const nom = b.subarray(o + 1, o + 1 + l).toString('utf8'); const off = b.readUInt32LE(o + 248), len = b.readUInt32LE(o + 252); out[nom] = b.subarray(base + off, base + off + len).toString('utf8'); }
  return out;
}
const ver = (s) => (s.split('_')[1] || '0').split('.').map(Number);
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const bp = path.join(bds, 'behavior_packs');
const ent = {};
for (const p of fs.readdirSync(bp).filter((x) => /^vanilla(_[\d.]+)?$/.test(x)).sort(cmp)) {
  const f = path.join(bp, p, '__brarchive', 'entities.brarchive'); if (!fs.existsSync(f)) continue;
  for (const txt of Object.values(lireBrarchive(f))) { try { const j = JSON.parse(txt.replace(/^\s*\/\/.*$/gm, '')); ent[j['minecraft:entity'].description.identifier] = { pack: p, def: j['minecraft:entity'] }; } catch { /* non JSON */ } }
}
// Santé : seulement une valeur FIXE (`value` nombre) ; une plage (cheval 15–30) est tirée au hasard : pas de défaut.
const sante = {}, santePlage = {}, santeGroupe = {};
for (const [id, { def }] of Object.entries(ent)) {
  const h = def.components?.['minecraft:health'];
  if (h && typeof h.value === 'number') sante[id] = { value: h.value, max: h.max ?? h.value };
  else if (h && h.value && typeof h.value === 'object') santePlage[id] = { min: h.value.range_min, max: h.value.range_max };
  else if (!h) {
    // Audit O8 (06/12/2026) : santé dans les GROUPES de composants (chat : sauvage 10 / apprivoisé 20 ; happy_ghast : 20).
    const g = Object.fromEntries(Object.entries(def.component_groups || {}).map(([n, c]) => [n, c['minecraft:health']]).filter(([, x]) => x && typeof x.value === 'number').map(([n, x]) => [n, x.value]));
    const vals = [...new Set(Object.values(g))];
    if (vals.length === 1) sante[id] = { value: vals[0], max: vals[0], groupes: Object.keys(g) };
    else if (vals.length > 1) santeGroupe[id] = g;
  }
}
// Poses du porte-armure : `controller.animation.armor_stand.pose` (pose_index → état) et les angles de chaque animation
// (« -this + v » = angle absolu v, en degrés, même convention que Java : la pose par défaut a les angles Java par défaut).
let poses = null;
if (opt('client')) {
  const anim = JSON.parse(lireBrarchive(path.join(opt('client'), 'animations.brarchive'))['armor_stand.animation.json'].replace(/^\s*\/\/.*$/gm, ''));
  const ctlF = lireBrarchive(path.join(opt('client'), 'animation_controllers.brarchive'));
  const ctl = JSON.parse(Object.entries(ctlF).find(([n]) => /armor_stand/.test(n))[1].replace(/^\s*\/\/.*$/gm, '')).animation_controllers['controller.animation.armor_stand.pose'];
  const num = (e) => { const m = /^-this\s*([+-])?\s*([\d.]+)?$/.exec(String(e).trim()); return m && m[2] ? (m[1] === '-' ? -1 : 1) * Number(m[2]) : 0; };
  const angles = (nom) => Object.fromEntries(Object.entries(anim.animations[`animation.armor_stand.${nom}`].bones).filter(([b]) => b !== 'rightitem').map(([b, v]) => [b, (v.rotation || [0, 0, 0]).map(num)]));
  poses = { 0: angles('default_pose') };
  for (const t of ctl.states.default.transitions) { const [etat, cond] = Object.entries(t)[0]; const n = Number(/pose_index == (\d+)/.exec(cond)?.[1]); const a = ctl.states[etat]?.animations?.[0]; const nom = typeof a === 'string' ? a : Object.keys(a || {})[0]; if (n && nom) poses[n] = angles(nom.replace(/^.*\./, '').replace(/^animation\.armor_stand\./, '')); }
}
const biomesBedrock = [];
// Audit O1 (06/12/2026) : TOUS les packs vanilla* (le pack `vanilla` seul n'a que 71 biomes ; crimson_forest, deep_dark,
// cherry_grove… sont définis dans vanilla_1.16 … vanilla_1.26.x).
for (const p of fs.readdirSync(bp).filter((x) => /^vanilla(_[\d.]+)?$/.test(x))) { const f = path.join(bp, p, '__brarchive', 'biomes.brarchive'); if (fs.existsSync(f)) for (const t of Object.values(lireBrarchive(f))) { try { const id = JSON.parse(t.toString().replace(/^\s*\/\/.*$/gm, ''))['minecraft:biome'].description.identifier; if (!biomesBedrock.includes(id)) biomesBedrock.push(id); } catch { /* non JSON */ } } }
const biomes = opt('biomes') ? Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(opt('biomes'), 'utf8'))).filter(([, v]) => v !== null)) : null;
// Variante des groupes `minecraft:variant` (shulker : couleur).
const variantes = (id) => Object.fromEntries(Object.entries(ent[id]?.def.component_groups || {}).filter(([, g]) => g['minecraft:variant']).map(([n, g]) => [n, g['minecraft:variant'].value]));
const genes = ent['minecraft:panda']?.def.components?.['minecraft:genetics'];
const commandes = [...new Set([...fs.readFileSync(aide, 'utf8').matchAll(/^\/([a-z?]+)/gm)].map((m) => m[1]))].filter((c) => c !== '?').sort();
const b = fs.readFileSync(levelDat); const L = plain(await parseNbt(b.subarray(8, 8 + b.readInt32LE(4)), 'little'));
const out = {
  schema: 'mccb.bedrock-bds-refs/1',
  source: { serveur: path.basename(path.resolve(bds)), entites: 'behavior_packs/vanilla*/__brarchive/entities.brarchive (dernier pack)', commandes: '/help 1…45, triches activées', regles: 'level.dat d’un monde neuf créé par le serveur' },
  gamerule_defaults: Object.fromEntries(BEDROCK_GAMERULE_FIELDS.filter((k) => L[k] !== undefined).map((k) => [k, Number(L[k])])),
  commandes,
  sante_par_defaut: sante,
  sante_plage: santePlage,
  sante_par_groupe: santeGroupe,
  ...(poses ? { porte_armure_poses: poses } : {}),
  ...(biomes ? { biomes_ids: biomes } : {}),
  biomes_bedrock: biomesBedrock.sort(),
  shulker_variantes: variantes('minecraft:shulker'),
  panda_genetique: genes,
  creeper_charge_groupe: Object.keys(ent['minecraft:creeper']?.def.component_groups || {}).filter((g) => ent['minecraft:creeper'].def.component_groups[g]['minecraft:is_charged']),
  proprietes_entites: Object.fromEntries(Object.entries(ent).filter(([, v]) => v.def.description?.properties).map(([id, v]) => [id, v.def.description.properties])),
};
fs.writeFileSync(path.join(ICI, '..', '..', 'docs', 'reference', 'bedrock-bds-refs.v1.json'), JSON.stringify(out, null, 1) + '\n');
console.log(`${Object.keys(sante).length} santés, ${commandes.length} commandes, ${Object.keys(out.gamerule_defaults).length} règles`);
