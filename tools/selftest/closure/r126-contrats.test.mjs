// Mission R126 — erreurs MANQUÉES de l'audit de la notation R125c (22/12/2026, 05-rapports/AUDIT-NOTATION-R125c-2026-12-22.md, M-1..M-7 et T-1..T-7).
// Chaque test porte la perte (elle doit être vue) ET le témoin (une sortie fidèle ne donne aucun écart).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T } from './helpers.mjs';
import { dossierTemporaire, mondeJava, mondeBedrock, chunkJ, sectionJ, sousChunk, nbtLE, sujetsDe, noter, vue, etat, OW, NETHER, END } from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const UUID = '00000000-0000-0000-0000-000000000001', IA = T.ia([0, 0, 0, 1]);

const joueurJ = (plus = {}) => ({ Pos: T.ld([0.5, 64, 0.5]), Rotation: T.lf([170, 10]), Dimension: T.str(OW), UUID: IA, ...plus });
const mJ = (joueur, { uuid = IA, fichier = UUID, ...o } = {}) => mondeJava({ level: { ...(uuid ? { singleplayer_uuid: uuid } : {}), ...o.level }, dat: { ...(joueur ? { [`players/data/${fichier}.dat`]: joueur } : {}), ...o.dat }, chunks: o.chunks });
const joueurB = (plus = {}) => ({ identifier: T.str('minecraft:player'), Pos: T.lf([0.5, 65.62, 0.5]), Rotation: T.lf([170, 10]), DimensionId: T.i(0), ...plus });
const mB = (joueur, plus = {}) => mondeBedrock({ nommes: joueur ? { '~local_player': joueur } : {}, ...plus });
/** Statuts d'un aspect du premier joueur, pour une jambe. */
async function joueur(edS, src, edT, out, jambe) {
  const s = await sujetsDe('player', edS, src), l = s.filter((x) => x.expected?.position || x.expected?.pos || x.aspects.position);
  const [{ res }] = await noter('player', l.slice(0, 1), { source: { edition: edS, world: src }, [jambe === 'direct' ? 'direct' : 'retour']: await vue(edT, out) });
  return Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v[jambe]]));
}
/** Verdicts des sujets `etat:` : { nom: verdict }. */
async function monde(edS, src, edT, out, jambe) {
  const s = (await sujetsDe('world', edS, src)).filter((x) => String(x.locator.key).startsWith('etat:'));
  const l = await noter('world', s, { source: { edition: edS, world: src }, [jambe === 'direct' ? 'direct' : 'retour']: await vue(edT, out) });
  return Object.fromEntries(l.map(({ s: x, res }) => [x.locator.key.slice(5), res.value[jambe]]));
}

test('R126-M1 : étiquettes, regard et état secondaire du joueur — perte vue dans les deux sens, copie fidèle conforme', async () => {
  const src = await mJ(joueurJ({ Tags: T.ls(['equipe_a']), previousPlayerGameType: T.i(1) }));
  const meme = await joueur('java', src, 'java', await mJ(joueurJ({ Tags: T.ls(['equipe_a']), previousPlayerGameType: T.i(1), Rotation: T.lf([530, 10]) })), 'roundtrip');
  for (const a of ['tags', 'rotation', 'secondary', 'host_link', 'persistent']) assert.equal(etat(meme[a]), 'PASS', `témoin ${a} (530° = 170°)`);
  const perdu = await joueur('java', src, 'java', await mJ(joueurJ({ Rotation: T.lf([80, 10]) })), 'roundtrip');
  for (const a of ['tags', 'rotation', 'secondary']) assert.equal(etat(perdu[a]), 'FAIL', a);
  assert.equal(etat((await joueur('java', src, 'bedrock', mB(joueurB({ Tags: T.ls(['equipe_a']) })), 'direct')).tags), 'PASS', 'témoin aller');
  const al = await joueur('java', src, 'bedrock', mB(joueurB({ Rotation: T.lf([-10, 10]) })), 'direct'); assert.equal(etat(al.tags), 'FAIL'); assert.equal(etat(al.rotation), 'FAIL');
});

test('R126-M1 (Bedrock) : temps sans sommeil perdu = écart ; nul ≡ absent ; permission absente non jugée, changée = écart', async () => {
  const v = async (a, b) => etat((await joueur('bedrock', mB(joueurB(a)), 'bedrock', mB(joueurB(b)), 'roundtrip')).secondary);
  assert.equal(await v({ TimeSinceRest: T.i(29013) }, {}), 'FAIL'); assert.equal(await v({ TimeSinceRest: T.i(0) }, {}), 'PASS');
  assert.equal(await v({ playerPermissionsLevel: T.i(2) }, {}), 'NE:player-permission-default-not-established'); assert.equal(await v({ playerPermissionsLevel: T.i(2) }, { playerPermissionsLevel: T.i(0) }), 'FAIL');
});

test('R126-T6 : cœurs d’absorption et invulnérabilité du joueur — ajout ou perte vus, zéro ≡ absent', async () => {
  const v = async (a, b) => etat((await joueur('java', await mJ(joueurJ(a)), 'java', await mJ(joueurJ(b)), 'roundtrip')).persistent);
  assert.notEqual(await v({ AbsorptionAmount: T.f(4) }, {}), 'PASS'); assert.notEqual(await v({}, { Invulnerable: T.b(1) }), 'PASS');
  assert.equal(await v({ AbsorptionAmount: T.f(0), Invulnerable: T.b(0) }, {}), 'PASS');
});

test('R126-T2 : l’hôte doit être le joueur que le jeu ouvre (singleplayer_uuid → fichier)', async () => {
  const src = await mJ(joueurJ());
  assert.equal(etat((await joueur('java', src, 'java', await mJ(joueurJ()), 'roundtrip')).host_link), 'PASS');
  const casse = (await joueur('java', src, 'java', await mJ(joueurJ(), { uuid: T.ia([9, 9, 9, 9]) }), 'roundtrip')).host_link; assert.equal(etat(casse), 'FAIL', 'identifiant sans fichier : le jeu crée un joueur neuf');
  const compte = (await joueur('java', src, 'java', await mJ(joueurJ(), { uuid: null }), 'roundtrip')).host_link; assert.equal(etat(compte), 'PARTIAL'); assert.equal(compte.evidence.minor_only, true);
  assert.equal(etat((await joueur('bedrock', mB(joueurB()), 'java', await mJ(joueurJ(), { uuid: null }), 'direct')).host_link), 'FAIL', 'B → J : fichier au nom inventé, relié à rien');
  assert.equal(etat((await joueur('bedrock', mB(joueurB()), 'java', await mJ(joueurJ()), 'direct')).host_link), 'PASS');
});

const horloge = (ticks, plus = {}, autres = {}) => ({ 'data/minecraft/world_clocks.dat': { data: T.c({ [OW]: T.c({ total_ticks: T.i(ticks), ...plus }), ...autres }) } });
test('R126-M2, M-4, T-4, T-5 : jour, horloge arrêtée, verrou de difficulté, orientation d’apparition (Java)', async () => {
  const lvl = (yaw, locked) => ({ spawn: T.c({ dimension: T.str(OW), pos: T.ia([0, 64, 0]), yaw: T.f(yaw), pitch: T.f(0) }), difficulty_settings: T.c({ difficulty: T.str('easy'), locked: T.b(locked) }) });
  const src = await mJ(null, { level: lvl(0, 0), dat: horloge(72000 + 500, {}, { [END]: T.c({ total_ticks: T.i(9) }) }) });
  const ok = await monde('java', src, 'java', await mJ(null, { level: lvl(360, 0), dat: horloge(72000 + 500, { paused: T.b(0) }, { [END]: T.c({ total_ticks: T.i(9) }) }) }), 'roundtrip');
  for (const k of ['jour', 'horloge_arretee', 'horloges_dimensions', 'difficulte_verrouillee', 'orientation_apparition']) assert.equal(etat(ok[k]), 'PASS', `témoin ${k}`);
  const ko = await monde('java', src, 'java', await mJ(null, { level: lvl(90, 1), dat: horloge(500, { paused: T.b(1) }) }), 'roundtrip');
  for (const k of ['jour', 'horloge_arretee', 'difficulte_verrouillee', 'orientation_apparition']) assert.equal(etat(ko[k]), 'FAIL', k);
  assert.equal(etat(ko.horloges_dimensions), 'PARTIAL'); assert.equal(ko.horloges_dimensions.evidence.transient_only, true, 'avance de l’horloge de l’End : dite, jamais comptée');
  const jour0 = await mJ(null, { level: lvl(0, 0), dat: horloge(500) }); assert.equal(etat((await monde('java', jour0, 'java', await mJ(null, { level: lvl(0, 0) }), 'roundtrip')).jour), 'PASS', 'horloge absente = jour 0 pour le jeu');
  // advance_time à 0 : temps arrêté des deux côtés, seule la pause diffère (J03) → secondaire
  const regle0 = { 'data/minecraft/game_rules.dat': { data: T.c({ 'minecraft:advance_time': T.b(0) }) } }, stop = (p) => mJ(null, { level: lvl(0, 0), dat: { ...horloge(500, { paused: T.b(p) }), ...regle0 } });
  const p0 = (await monde('java', await stop(1), 'java', await stop(0), 'roundtrip')).horloge_arretee; assert.equal(etat(p0), 'PARTIAL'); assert.equal(p0.evidence.minor_only, true);
  // aller : horloge arrêtée ↔ cycle du jour coupé
  const arret = await mJ(null, { level: lvl(0, 0), dat: horloge(500, { paused: T.b(1) }) }), B = (cycle) => mB(null, { level: { Time: { type: 'long', value: [0, 500] }, dodaylightcycle: T.b(cycle) } });
  assert.equal(etat((await monde('java', arret, 'bedrock', B(1), 'direct')).horloge_arretee), 'FAIL'); assert.equal(etat((await monde('java', arret, 'bedrock', B(0), 'direct')).horloge_arretee), 'PASS');
  assert.equal(etat((await monde('java', src, 'bedrock', B(1), 'direct')).horloge_arretee), 'NE:running-clock-judged-by-daylight-cycle-rule');
});

test('R126-M3 : réglages, expériences et packs Bedrock — changement vu, absence sans défaut établi non jugée, expériences éteintes sans effet', async () => {
  const pack = (actif, texte = 'a') => { const d = dossierTemporaire('mccb-r126-'); fs.mkdirSync(path.join(d, 'behavior_packs', 'p'), { recursive: true }); fs.writeFileSync(path.join(d, 'behavior_packs', 'p', 'manifest.json'), JSON.stringify({ header: { uuid: 'AB-1' } })); fs.writeFileSync(path.join(d, 'behavior_packs', 'p', 'f.txt'), texte); fs.writeFileSync(path.join(d, 'world_behavior_packs.json'), JSON.stringify(actif ? [{ pack_id: 'ab-1', version: [1, 0, 0] }] : [])); fs.writeFileSync(path.join(d, 'world_icon.jpeg'), 'x'); return d; };
  const m = (root, level) => { const w = mB(null, { level }); w.root = root; return w; }; const vide = () => dossierTemporaire('mccb-r126-');
  const exp = (o) => T.c(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, T.b(v)])));
  const src = m(pack(true), { serverChunkTickRange: T.i(4), playerPermissionsLevel: T.i(1), experiments: exp({ gametest: 1, experiments_ever_used: 0 }) });
  const ok = await monde('bedrock', src, 'bedrock', m(pack(true), { serverChunkTickRange: T.i(4), playerPermissionsLevel: T.i(1), experiments: exp({ gametest: 1 }) }), 'roundtrip');
  for (const k of ['reglage:serverChunkTickRange', 'reglage:playerPermissionsLevel', 'experiences', 'packs', 'icone']) assert.equal(etat(ok[k]), 'PASS', `témoin ${k}`);
  const ko = await monde('bedrock', src, 'bedrock', m(vide(), { playerPermissionsLevel: T.i(2) }), 'roundtrip');
  assert.equal(etat(ko['reglage:playerPermissionsLevel']), 'FAIL'); assert.equal(etat(ko['reglage:serverChunkTickRange']), 'NE:target-stores-no-value'); assert.equal(etat(ko.experiences), 'FAIL'); assert.equal(etat(ko.icone), 'FAIL');
  assert.equal(etat(ko.packs), 'FAIL'); assert.equal(ko.packs.evidence.minor_only, undefined, 'pack ACTIF perdu : compté plein');
  const inactif = m(pack(false), {}); const pi = (await monde('bedrock', inactif, 'bedrock', m(vide(), {}), 'roundtrip')).packs; assert.equal(pi.evidence.minor_only, true, 'pack non activé : secondaire');
  assert.notEqual(etat((await monde('bedrock', src, 'bedrock', m(pack(true, 'b'), {}), 'roundtrip')).packs), 'PASS', 'contenu du pack changé');
});

const biomes = (n) => ({ sections: [sectionJ(4, () => 'minecraft:stone')], extra: n === null ? {} : { InhabitedTime: { type: 'long', value: [0, n] } } });
const chJ = (n, plus = {}) => { const b = biomes(n), c = chunkJ(b.sections, { ...b.extra, xPos: T.i(0), zPos: T.i(0), ...plus }); return c; };
test('R126-M6 : temps d’occupation du chunk (difficulté locale) — perdu = écart, égal = conforme, chunk absent jugé ailleurs', async () => {
  const src = await mJ(null, { chunks: { [OW]: { '0,0': chJ(700) } } }); const v = async (c) => etat((await monde('java', src, 'java', await mJ(null, { chunks: { [OW]: c } }), 'roundtrip')).occupation);
  assert.equal(await v({ '0,0': chJ(700) }), 'PASS'); assert.equal(await v({ '0,0': chJ(null) }), 'FAIL'); assert.equal(await v({ '1,0': chJ(700) }), 'NE:chunks-missing-judged-by-terrain');
});

test('R126-T1 : chunk Java sans statut = refusé par le jeu, donc absent', async () => {
  const src = await mJ(null, { chunks: { [OW]: { '0,0': chJ(null) } } }), s = await sujetsDe('terrain', 'java', src);
  const v = async (c) => (await noter('terrain', s, { source: { edition: 'java', world: src }, retour: await vue('java', await mJ(null, { chunks: { [OW]: { '0,0': c } } })) })).map(({ res }) => res.blocks?.roundtrip).filter(Boolean);
  assert.ok((await v(chJ(null))).every((x) => x.status === 'PASS'), 'témoin');
  const sans = chJ(null); delete sans.value.Status; const l = await v(sans); assert.ok(l.length && l.every((x) => x.status === 'FAIL' && x.evidence.observed === 'chunk-missing'));
});

test('R126-M5 : mises à jour de feu Bedrock (clé 0x3a) — feu réel perdu = écart ; case vidée ou feu éternel de l’End = sans effet mesuré', async () => {
  const { jugerTicksRetour, grille } = await imp('families/terrain.mjs');
  const doc = nbtLE({ currentTick: T.i(10), tickList: T.lc([T.c({ blockState: T.c({ name: T.str('minecraft:fire'), states: T.c({ age: T.i(0) }) }), time: { type: 'long', value: [0, 30] }, x: T.i(1), y: T.i(1), z: T.i(1) })]) });
  const g = async (dim, dessus, dessous, tick) => { const i = (1 << 8) | (1 << 4) | 1, bas = (1 << 4) | 1, w = mondeBedrock({ chunks: { [`${dim},0,0`]: { '47:0': sousChunk(0, (k) => (k === i ? dessus : k === bas ? dessous : 'minecraft:air')), ...(tick ? { 58: doc } : {}) } } }); return grille('bedrock', w, [OW, NETHER, END][dim], 0, 0); };
  const juge = async (dim, a, b) => etat(jugerTicksRetour('bedrock', await g(dim, a, b, true), 'bedrock', await g(dim, a, b, false)));
  const temoin = await g(0, 'minecraft:fire', 'minecraft:planks', true); assert.equal(temoin.get(0)?.noms[(1 << 8) | 17], 'minecraft:fire', 'le monde de test porte bien le feu');
  assert.equal(await juge(0, 'minecraft:fire', 'minecraft:planks'), 'FAIL'); assert.equal(await juge(1, 'minecraft:fire', 'minecraft:crimson_nylium'), 'FAIL');
  assert.equal(await juge(0, 'minecraft:fire', 'minecraft:bedrock'), 'FAIL', 'la bedrock n’est un feu éternel que dans l’End');
  assert.equal(await juge(2, 'minecraft:fire', 'minecraft:bedrock'), 'PASS'); assert.equal(await juge(0, 'minecraft:air', 'minecraft:planks'), 'PASS');
  assert.equal(etat(jugerTicksRetour('bedrock', temoin, 'bedrock', temoin)), 'PASS');
});

test('R126-T3 : face des cadres, tableaux et shulkers jugée à l’aller', async () => {
  const { faceCadre } = await imp('lib/face-cadre.mjs'), { crossData } = await imp('lib/cross-data.mjs');
  assert.equal(etat(faceCadre('3b', 3, 'x')), 'PASS'); const f = faceCadre('3b', 2, 'x'); assert.equal(etat(f), 'PARTIAL'); assert.equal(f.rule, 'x.facing'); assert.equal(etat(faceCadre(undefined, 2, 'x')), 'PASS', 'face non lue : dite, pas d’écart inventé');
  const E = (cle) => (id, data) => { const d = { [cle]: id, ...data }; return { id, data: d, sem: d }; }, J = E('id'), B = E('identifier');
  const jb = (id, a, b) => crossData('entity', 'java', J(id, a), B(id, b), [id, id], {})?.evidence?.differing_keys || [], bj = (id, a, b) => crossData('entity', 'bedrock', B(id, a), J(id, b), [id, id], {})?.evidence?.differing_keys || [];
  assert.deepEqual(jb('minecraft:painting', { variant: 'minecraft:kebab', facing: '2' }, { Motif: 'Kebab', Direction: '2' }), []); assert.deepEqual(jb('minecraft:painting', { variant: 'minecraft:kebab', facing: '2' }, { Motif: 'Kebab', Direction: '0' }), ['Direction']);
  assert.deepEqual(jb('minecraft:shulker', { AttachFace: '1' }, { AttachFace: '0' }), ['AttachFace']); assert.deepEqual(bj('minecraft:shulker', { AttachFace: '4' }, { AttachFace: '4' }), []); assert.deepEqual(bj('minecraft:shulker', { AttachFace: '4' }, {}), ['AttachFace']);
});

test('R126-T7 : gravité des nouveaux écarts (table 1.31) et transitoires jamais comptés', () => {
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8')); const cl = (k) => t.aspects.find((a) => new RegExp(a.match).test(k))?.class;
  assert.equal(cl('player.host_link'), 'CRITICAL'); assert.equal(cl('player.tags'), 'MAJOR'); assert.equal(cl('player.rotation'), 'MINOR'); assert.equal(cl('player.secondary'), 'MINOR');
  for (const k of ['horloge_arretee', 'experiences', 'packs']) assert.equal(cl(`world.value:etat:${k}`), 'MAJOR', k);
  for (const k of ['jour', 'icone', 'occupation', 'difficulte_verrouillee', 'reglage:serverChunkTickRange']) assert.equal(cl(`world.value:etat:${k}`), 'MINOR', k);
});
