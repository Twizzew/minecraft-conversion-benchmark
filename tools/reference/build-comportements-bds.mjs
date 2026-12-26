#!/usr/bin/env node
// R128-82 — comportements que le SERVEUR OFFICIEL donne à chaque créature Bedrock, lus dans ses définitions (dernier pack vanilla qui définit le fichier).
//   node tools/reference/build-comportements-bds.mjs <dossier BDS extrait> <tolerances.json>   → docs/reference/bedrock-comportements-bds.v1.json
// Une entité sauvegardée ne garde que les groupes de composants nommés dans `definitions` (`+groupe`) : le jeu ne repose PAS les groupes de naissance au
// chargement. `naissances` = ensembles de composants que donnent les naissances naturelles du même âge (tirages au hasard et filtres : toutes les branches ;
// seuls les plus petits ensembles sont gardés : épée OU arc du noyé, jamais aucun des deux), hors composants de base (toujours là) et hors valeurs
// sauvegardées par leurs propres champs. Pour chacun : `par` = groupes qui le donnent ; `etat` = groupes d'un état
// ultérieur (apprivoisé, monté, dort…) dont l'événement peut le retirer. `tolere` = manque déjà vu sur des créatures écrites par le jeu lui-même (B01–B03
// et un monde de survie natif de 7 000 entités, créatures nées dans une version plus ancienne) : jamais compté.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const [bds, tolerances] = process.argv.slice(2), ICI = path.dirname(fileURLToPath(import.meta.url));
function brarchive(f) {
  const b = fs.readFileSync(f), n = b.readUInt32LE(8), base = 16 + 256 * n, out = {};
  for (let i = 0; i < n; i++) { const o = 16 + 256 * i, l = b[o], off = b.readUInt32LE(o + 248), len = b.readUInt32LE(o + 252); out[b.subarray(o + 1, o + 1 + l).toString('utf8')] = b.subarray(base + off, base + off + len).toString('utf8'); }
  return out;
}
function sansCommentaires(t) {
  let r = '', dans = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (dans) { r += c; if (c === '\\') r += t[++i]; else if (c === '"') dans = false; continue; } if (c === '"') { dans = true; r += c; continue; }
    if (c === '/' && t[i + 1] === '/') { while (i < t.length && t[i] !== '\n') i++; continue; } if (c === '/' && t[i + 1] === '*') { i = t.indexOf('*/', i) + 1; continue; } r += c; }
  return r.replace(/,(\s*[}\]])/g, '$1');
}
const ver = (s) => (s.split('_')[1] || '0').split('.').map(Number), cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
const ENT = {}, bp = path.join(bds, 'behavior_packs');
for (const p of fs.readdirSync(bp).filter((x) => /^vanilla(_[\d.]+)?$/.test(x)).sort(cmp)) {
  const f = path.join(bp, p, '__brarchive', 'entities.brarchive'); if (!fs.existsSync(f)) continue;
  for (const t of Object.values(brarchive(f))) { try { const j = JSON.parse(sansCommentaires(t)); ENT[j['minecraft:entity'].description.identifier] = j['minecraft:entity']; } catch { /* npc.json des vieux packs : autre format */ } }
}
// valeurs jugées par leurs propres champs ou attributs (`persistent` : règle de la persistance), matériel et cavalier tirés à la naissance, minuteur bref : sans effet ici
const VALEURS = new Set(['variant', 'mark_variant', 'skin_id', 'color', 'color2', 'type_family', 'scale', 'collision_box', 'is_illager_captain', 'strength', 'annotation.break_door', 'ambient_sound_interval', 'genetics', 'spell_effects', 'attack_cooldown', 'equipment', 'addrider', 'persistent',
  'health', 'movement', 'underwater_movement', 'lava_movement', 'follow_range', 'knockback_resistance', 'attack', 'flying_speed', 'luck', 'friction_modifier', 'bounciness', 'air_drag_modifier'].map((x) => `minecraft:${x}`));
const groupe = (id, g) => Object.keys(ENT[id].component_groups?.[g] || {}), muet = (id, g) => groupe(id, g).every((x) => VALEURS.has(x));
const composants = (id, G) => { const s = new Set(Object.keys(ENT[id].components || {})); for (const g of G) for (const k of groupe(id, g)) s.add(k); return s; };
const uniq = (l) => [...new Map(l.map((s) => [[...s].sort().join('|'), s])).values()], et = (l) => (l.includes(false) ? false : l.includes(null) ? null : true);
function filtre(id, f, G) { // vrai / faux si décidable sur les composants de l'entité ; null : les deux branches
  if (!f) return true; if (Array.isArray(f)) return et(f.map((x) => filtre(id, x, G))); const r = [], l = (k) => [].concat(f[k]).map((x) => filtre(id, x, G));
  if (f.all_of) r.push(et(l('all_of'))); if (f.any_of) { const v = l('any_of'); r.push(v.includes(true) ? true : v.every((x) => x === false) ? false : null); } if (f.none_of) { const v = l('none_of'); r.push(v.includes(true) ? false : v.every((x) => x === false) ? true : null); }
  if (f.test) { if (f.test === 'has_component' && (!f.subject || f.subject === 'self')) { const a = composants(id, G).has(String(f.value)); r.push(/^(!=|not|<>)$/.test(f.operator || '') || f.value === false ? !a : a); } else r.push(null); }
  return et(r);
}
function issues(id, evt, depart = [new Set()]) {
  const E = ENT[id], go = (ev, S, d) => {
    if (!ev || d > 12) return S; const oui = [], non = []; for (const s of S) { const v = filtre(id, ev.filters, s); if (v !== false) oui.push(s); if (v !== true) non.push(s); }
    let R = oui; if (!R.length) return uniq(non);
    if (ev.sequence) for (const x of ev.sequence) R = go(x, R, d + 1);
    if (ev.randomize) { const o = []; for (const x of ev.randomize) o.push(...go(x, R, d + 1)); R = uniq(o).slice(0, 1500); }
    if (ev.first_valid) { const o = [...R]; for (const x of ev.first_valid) o.push(...go(x, R, d + 1)); R = uniq(o).slice(0, 1500); }
    if (ev.remove) R = R.map((s) => { const t = new Set(s); for (const g of ev.remove.component_groups || []) t.delete(g); return t; });
    if (ev.add) R = R.map((s) => { const t = new Set(s); for (const g of ev.add.component_groups || []) if (!muet(id, g)) t.add(g); return t; });
    if (ev.trigger) { const n = typeof ev.trigger === 'string' ? ev.trigger : ev.trigger.event, f = typeof ev.trigger === 'object' ? ev.trigger.filters : undefined; R = go({ ...E.events?.[n], ...(f ? { filters: f } : {}) }, R, d + 1); }
    return uniq([...R, ...non]);
  };
  return uniq(go(E.events?.[evt], depart, 0));
}
const NAISSANCES = /^minecraft:(entity_spawned|entity_born|from_\w+|spawn_\w+)$/, TOL = JSON.parse(fs.readFileSync(tolerances, 'utf8')), court = (x) => x.replace('minecraft:', ''), out = {};
for (const id of Object.keys(ENT).sort()) {
  const E = ENT[id], nais = Object.keys(E.events || {}).filter((e) => NAISSANCES.test(e)), S0 = uniq([...(E.events?.['minecraft:entity_spawned'] ? [] : [new Set()]), ...nais.flatMap((e) => issues(id, e))]), r = {};
  for (const [age, bebe] of [['adulte', false], ['bebe', true]]) {
    const S = S0.filter((g) => composants(id, g).has('minecraft:is_baby') === bebe); if (!S.length) continue;
    const C = S.map((g) => composants(id, g)), base = new Set(Object.keys(E.components || {})), tol = new Set(TOL[id + (bebe ? ' bebe' : '')] || []),
      utiles = uniq(C.map((c) => new Set([...c].filter((x) => !VALEURS.has(x) && !base.has(x) && !tol.has(x))))), mini = utiles.filter((a) => !utiles.some((b) => b !== a && b.size < a.size && [...b].every((x) => a.has(x)))), requis = [...new Set(mini.flatMap((a) => [...a]))], dansN = new Set(S.flatMap((g) => [...g]));
    const ech = S.length > 40 ? S.filter((_, i) => i % Math.ceil(S.length / 40) === 0) : S, etat = Object.fromEntries(requis.map((x) => [x, new Set()]));
    for (const ev of Object.keys(E.events || {})) for (const R of issues(id, ev, ech)) { const c = composants(id, R); for (const g of R) if (!dansN.has(g)) for (const x of requis) if (!c.has(x)) etat[x].add(g); }
    const o = {};
    for (const x of requis.sort()) o[court(x)] = { par: Object.keys(E.component_groups || {}).filter((g) => groupe(id, g).includes(x)).map(court), ...(etat[x].size ? { etat: [...etat[x]].map(court).sort() } : {}) };
    r[age] = { naissances: mini.map((a) => [...a].map(court).sort()).sort((a, b) => a.length - b.length || String(a).localeCompare(String(b))), composants: o }; if (tol.size) r.tolere = [...new Set([...(r.tolere || []), ...[...tol].map(court)])].sort();
  }
  const nes = new Set(S0.flatMap((g) => [...g])); r.etats = Object.keys(E.component_groups || {}).filter((g) => !nes.has(g) && !muet(id, g)).map(court).sort();
  if (Object.keys(r.adulte?.composants || {}).length || Object.keys(r.bebe?.composants || {}).length || r.etats.length) out[id] = r;
}
const f = path.join(ICI, '..', '..', 'docs', 'reference', 'bedrock-comportements-bds.v1.json');
fs.writeFileSync(f, `${JSON.stringify({ source: 'serveur officiel Bedrock 1.26.70.3, packs vanilla', types: out }, null, 1)}\n`); console.log(Object.keys(out).length, 'types →', f);
