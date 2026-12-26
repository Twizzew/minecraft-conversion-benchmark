// Mission R127 — PERTE SANS SOLUTION (décision de l'utilisateur, 20 et 22/12/2026) : ce qu'aucune donnée du monde cible ne peut porter est une erreur
// comptée, gravité NORMALE. Chaque test porte la perte (vue) ET le témoin (rien de perdu : le verdict ne change pas).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T } from './helpers.mjs';
import { mondeJava, mondeBedrock, chunkJ, sectionJ, sousChunk, nbtLE, sujetsDe, noter, vue, etat, OW, NETHER, dossierTemporaire } from './mondes-r115.mjs';
import { r, notEvaluated, PASS, FAIL, PARTIAL, NOT_APPLICABLE } from '../../lib/status.mjs';
import { sansSolution } from '../../lib/sans-solution.mjs';
import { elementsDe } from '../../lib/donnees-java.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const imp = (p) => import(`../../${p}`);
const S = (key, value, plus = {}) => ({ locator: { key, ...plus }, expected: { value }, aspects: {} });
const na = (regle) => r(NOT_APPLICABLE, regle), ne = (motif) => notEvaluated(motif);
const compte = (v) => (v.evaluated && v.evidence?.sans_solution === true ? v.status : 'inchangé');
const monde = (regle, key, value, plus) => compte(sansSolution(S(key, value, plus), 'value', na(`world.${regle}`)));

test('R127-1 : bloc, objet, entité d’une seule édition ou au-dessus du Nether = perte ; une seule par sujet', () => {
  for (const f of ['block', 'entity', 'item_stack']) assert.equal(compte(sansSolution({ aspects: {} }, 'identity', na(`${f}.identity.edition-only`))), 'FAIL', f);
  assert.equal(compte(sansSolution({ aspects: {} }, 'identity', na('block.identity.above-bedrock-nether-height'))), 'FAIL');
  for (const [a, x] of [['state', 'block.state.above-bedrock-nether-height'], ['position', 'entity.position.edition-only'], ['count', 'item_stack.count.edition-only'], ['data', 'block_entity.data.bedrock-has-no-custom-dimension']]) assert.equal(compte(sansSolution({ aspects: {} }, a, na(x))), 'inchangé', `${x} : déjà compté par l’identité`);
  const comp = (identite) => compte(sansSolution({ aspects: { identity: { direct: identite } } }, 'component:minecraft:recipes', na('item_stack.component:minecraft:recipes.edition-only')));
  assert.equal(comp('EQ'), 'FAIL', 'objet gardé, composant perdu'); assert.equal(comp('NA:edition-only'), 'inchangé', 'objet entier déjà compté');
});

test('R127-2 : une valeur par défaut, vide ou recalculée n’est pas une perte', () => {
  assert.equal(monde('java-only-gamerule', 'gamerule:raids', 0), 'FAIL'); assert.equal(monde('java-only-gamerule', 'gamerule:raids', 1), 'inchangé');
  assert.equal(monde('bedrock-only-gamerule', 'gamerule:showcoordinates', 1), 'FAIL'); assert.equal(monde('bedrock-only-gamerule', 'gamerule:showcoordinates', 0), 'inchangé');
  const b = (o) => JSON.stringify({ center_x: 0, center_z: 0, damage_per_block: 0.2, lerp_target: 59999968, lerp_time: '0', safe_zone: 5, size: 59999968, warning_blocks: 5, warning_time: 300, ...o });
  assert.equal(monde('bedrock-has-no-world-border', 'world_border', b({ size: 1000000, lerp_target: 1000000 })), 'FAIL'); assert.equal(monde('bedrock-has-no-world-border', 'world_border', b({})), 'inchangé', 'bordure à 30 millions de blocs');
  assert.equal(monde('bedrock-stores-no-generator-for-this-dimension', 'generator', { standard: false }), 'FAIL'); assert.equal(monde('bedrock-stores-no-generator-for-this-dimension', 'generator', { standard: true }), 'inchangé');
  const j = (k, v) => monde('java-only-world-data', k, v);
  assert.equal(j('etat:difficulte_verrouillee', true), 'FAIL'); assert.equal(j('etat:difficulte_verrouillee', false), 'inchangé');
  assert.equal(j('etat:orientation_apparition', { yaw: 90, pitch: 0 }), 'FAIL'); assert.equal(j('etat:orientation_apparition', { yaw: 0, pitch: 0 }), 'inchangé');
  assert.equal(j('java_only:datapack_files', '{"p":{"effet":"contenu-propre"}}'), 'FAIL'); assert.equal(j('java_only:datapack_files', '{"p":{"effet":"execute","actif":false}}'), 'inchangé', 'pack éteint');
  assert.equal(j('java_only:custom_boss_events', '{"a:b":{"Name":"x"}}'), 'FAIL'); assert.equal(j('java_only:custom_boss_events', '{}'), 'inchangé');
  assert.equal(j('java_only:saved:data/x/command_storage.dat', '{"contents":{"a":{"v":"1"}}}'), 'FAIL'); assert.equal(j('java_only:saved:data/x/command_storage.dat', '{"contents":{}}'), 'inchangé');
  assert.equal(j('java_only:saved:dimension minecraft:overworld/minecraft/raids.dat', '{"next_id":2,"raids":[{"active":1}]}'), 'FAIL'); assert.equal(j('java_only:saved:dimension minecraft:overworld/minecraft/raids.dat', '{"next_id":2,"raids":[]}'), 'inchangé');
  for (const k of ['java_only:random_sequences', 'java_only:wandering_trader', 'java_only:data_packs', 'etat:horloges_dimensions', 'categories_java_ajoutees']) assert.equal(j(k, k.startsWith('java') ? '{"salt":0,"sequences":{"a":1},"spawn_delay":7200}' : ['x']), 'inchangé', k);
  assert.equal(elementsDe('raids', '{"raids":[1]}'), 1);
});

test('R127-3 : joueur, scores, dimensions personnalisées, packs et commandes', () => {
  const p = (n) => ({ expected: { stats: { entrees: n }, advancements: { entrees: n } }, aspects: {} });
  for (const [a, x] of [['stats', 'player.stats.bedrock-keeps-no-per-world-statistics'], ['advancements', 'player.advancements.bedrock-keeps-no-per-world-advancements']]) { assert.equal(compte(sansSolution(p(3), a, na(x))), 'FAIL'); assert.equal(compte(sansSolution(p(0), a, na(x))), 'inchangé'); }
  const score = (kind, a, regle, e = {}) => compte(sansSolution({ locator: { kind }, expected: e }, a, na(`scoreboard.${regle}`)));
  assert.equal(score('objective', 'presence', 'criteria-without-counterpart'), 'FAIL'); assert.equal(score('objective', 'display_name', 'criteria-without-counterpart'), 'inchangé'); assert.equal(score('team', 'value', 'teams-without-bedrock-counterpart'), 'FAIL');
  assert.equal(score('extras', 'value', 'score-format-without-bedrock-counterpart', { sem: '[]' }), 'inchangé'); assert.equal(score('extras', 'value', 'score-format-without-bedrock-counterpart', { sem: '[["a","b"]]' }), 'FAIL');
  const cd = (a, n) => compte(sansSolution({ locator: {}, expected: { non_air_sections: n } }, a, na('custom_dimension.bedrock-has-no-custom-dimension')));
  assert.equal(cd('blocks', 2), 'FAIL'); assert.equal(cd('blocks', 0), 'inchangé', 'chunk vide'); assert.equal(cd('biomes', 2), 'inchangé');
  const reglage = (k, v) => compte(sansSolution(S(k, v), 'value', ne('bedrock-setting-without-java-counterpart-rule')));
  assert.equal(reglage('etat:packs', { a: { actif: true } }), 'FAIL'); assert.equal(reglage('etat:packs', { a: { actif: false } }), 'inchangé'); assert.equal(reglage('etat:experiences', ['x']), 'FAIL'); assert.equal(reglage('etat:experiences', []), 'inchangé'); assert.equal(reglage('etat:reglage:bonusChestEnabled', 1), 'inchangé');
  const c = (v, texte = 'data get x') => sansSolution({ expected: { command: { text: texte } } }, 'command', v);
  assert.equal(compte(c(na('block_entity.command.j04-no-adaptation-possible'))), 'FAIL'); assert.equal(compte(c(na('block_entity.command.j04-no-adaptation-possible'), '')), 'inchangé');
  for (const x of ['removed', 'refused']) { assert.equal(compte(c(ne(`command-${x}-no-equivalent-in-target-edition`))), 'FAIL'); assert.equal(compte(c(ne(`command-${x}-transposability-undetermined`))), 'inchangé', 'équivalent inconnu : toujours non évalué'); }
  assert.equal(compte(c(r(PARTIAL, 'block_entity.command.j04-reviewed-partial', { case: 'CMD-J-238' }))), 'PARTIAL'); assert.equal(compte(c(r(FAIL, 'block_entity.command.j04-reviewed', { case: 'CMD-J-095' }))), 'FAIL');
  assert.equal(compte(c(r(FAIL, 'block_entity.command.j04-reviewed', { case: 'CMD-J-172' }))), 'inchangé', '(R127-19) objet renommé : un modèle le garde');
  assert.equal(compte(c(r(FAIL, 'block_entity.command.j04-reviewed', { case: 'CMD-J-348' }))), 'inchangé', 'invocation sans fin : dégât évitable'); assert.equal(compte(c(r(FAIL, 'block_entity.command.refused-by-target-game', {}))), 'inchangé');
});

test('R127-4 : une partie sans porteur devient PARTIEL ; une perte évitable garde son rang ; conforme reste conforme', () => {
  const v = (x) => sansSolution({ aspects: {} }, 'data', x);
  const p = v(r(PASS, 'block_entity.data.direct', { compared: 8, sans_porteur_count: 2 })); assert.equal(p.status, PARTIAL); assert.equal(p.evidence.compared, 8);
  assert.equal(compte(v(notEvaluated('x', { sans_porteur_count: 1, not_judged: 3 }))), 'PARTIAL', 'perte certaine à côté d’inconnues');
  assert.equal(compte(v(r(FAIL, 'block_entity.data.direct', { sans_porteur_count: 2 }))), 'inchangé'); assert.equal(compte(v(r(PASS, 'block_entity.data.direct', { compared: 8 }))), 'inchangé'); assert.equal(sansSolution({}, 'x', undefined), undefined);
});

test('R127-5 : donnée nulle d’un générateur = rien de perdu', async () => {
  const { generateurDonneesSansPorteur: g } = await imp('lib/cross-data.mjs');
  assert.deepEqual(g({ SpawnData: { entity: { id: 'minecraft:pig', NoAI: 1, Silent: 0, Tags: [] } } }), ['NoAI']);
});

test('R127-6 : terrain — biome sans équivalent, blocs au-dessus du Nether, témoins', async () => {
  const bloc = (n) => (i) => (i < 256 ? n : 'minecraft:air');
  const aller = async (dim, sections, cles) => {
    const src = await mondeJava({ chunks: { [dim]: { '0,0': chunkJ(sections) } } }), s = await sujetsDe('terrain', 'java', src);
    const out = mondeBedrock({ chunks: cles });
    const l = await noter('terrain', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', out) });
    const x = l.find(({ s: q }) => q.locator.dim === dim && q.aspects.blocks); return { x: Object.fromEntries(Object.entries(x.res).map(([a, v]) => [a, sansSolution(x.s, a, v.direct)])), brut: x.res };
  };
  const d = dimB(NETHER); const cle = (dim) => (dim === OW ? '0,0,0' : `${d},0,0`);
  const nether = await aller(NETHER, [sectionJ(0, bloc('minecraft:netherrack'), 'minecraft:nether_wastes'), sectionJ(8, bloc('minecraft:obsidian'), 'minecraft:nether_wastes')], { [cle(NETHER)]: { '47:0': sousChunk(0, bloc('minecraft:netherrack')) } });
  assert.equal(nether.brut.blocks.direct.evidence.sans_porteur_count, 256, '256 blocs à y = 128'); assert.equal(compte(nether.x.blocks), 'PARTIAL');
  const bas = await aller(NETHER, [sectionJ(0, bloc('minecraft:netherrack'), 'minecraft:nether_wastes')], { [cle(NETHER)]: { '47:0': sousChunk(0, bloc('minecraft:netherrack')) } });
  assert.equal(etat(bas.x.blocks), 'PASS', 'témoin');
  const vide = await aller(OW, Array.from({ length: 24 }, (_, k) => sectionJ(k - 4, k === 4 ? bloc('minecraft:stone') : () => 'minecraft:air', 'minecraft:the_void')), { [cle(OW)]: { '47:0': sousChunk(0, bloc('minecraft:stone')) } });
  assert.ok(vide.brut.biomes.direct.evidence.sans_porteur_count > 0, JSON.stringify(vide.brut.biomes.direct)); assert.notEqual(compte(vide.x.biomes), 'inchangé', JSON.stringify(vide.brut.biomes.direct)); assert.equal(vide.brut.biomes.direct.evidence.not_judged, 0, 'sans porteur ≠ non jugé');
  const plaine = await aller(OW, [sectionJ(0, bloc('minecraft:stone'))], { [cle(OW)]: { '47:0': sousChunk(0, bloc('minecraft:stone')) } });
  assert.equal(compte(plaine.x.biomes), 'inchangé', 'témoin : plaine');
});
const dimB = (d) => ({ [OW]: 0, [NETHER]: 1 }[d]);

test('R127-7 : gravité NORMALE, entre MINEUR et temporaire ; appliquée par le programme de notation à l’aller seulement', () => {
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8')), ids = t.classes.map((c) => c.id);
  assert.equal(t.no_solution_class, 'NORMAL'); assert.equal(ids.indexOf('NORMAL'), ids.indexOf('MINOR') + 1); assert.equal(ids.indexOf('TRANSIENT'), ids.indexOf('NORMAL') + 1);
  const src = fs.readFileSync(path.join(REPO, 'tools', 'oracles', 'evaluate.mjs'), 'utf8');
  assert.match(src, /if \(!nonPrisEnCharge\) levels\.direct = sansSolution\(s, aspect, levels\.direct\)/); assert.doesNotMatch(src, /levels\.roundtrip = sansSolution/);
});

/** Notation SYNTHÉTIQUE authentifiable puis VRAI tri (impact-report.mjs) — même procédé que r125-contrats.test.mjs. */
async function trier(lignes, { monde = 'J02@2.0', edition = 'java' } = {}) {
  const dir = dossierTemporaire('mccb-r127-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
  const texte = Buffer.from([{ world: monde, source_edition: edition, java_reference: ref }, ...lignes.map((l) => l.sujet)].map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(fx, zlib.gzipSync(texte));
  const rows = lignes.map((l) => l.row), res = zlib.gzipSync(rows.map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(path.join(dir, 'results.jsonl.gz'), res);
  const { recompter } = await imp('lib/verif-notation.mjs'), { compteurs, couverture } = recompter(rows); const n = ({ not_evaluated, ...counts }) => ({ counts, not_evaluated });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ world: monde, converter: 'x', direct_run: 'a', roundtrip_run: 'b', families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(res), subjects: rows.length }, fixtures: { file: path.relative(REPO, fx).replace(/\\/g, '/'), file_sha256: sha(fs.readFileSync(fx)), content_sha256: sha(texte) }, grading: { mode: 'dev' }, editions_detectees: { direct: edition === 'java' ? 'bedrock' : 'java', roundtrip: edition },
    java_oracle: { authenticated: true, problems: [], reports: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c' }, game: { jar_sha256: 'j', classpath_sha256: 'p', library_problems: [], environnement: 'e' }, mondes_normalises: edition === 'java' ? { roundtrip: 'e' } : { direct: 'e' } }, couverture_interne: couverture,
    summary: Object.entries(compteurs).map(([k, c]) => { const [family, aspect, level] = k.split('|'); return { family, aspect, level, ...n(c) }; }) }));
  const p = spawnSync(process.execPath, [path.join(REPO, 'tools', 'results', 'impact-report.mjs'), dir, '--json', path.join(dir, 'i.json')], { encoding: 'utf8' });
  return { code: p.status, sortie: `${p.stdout}${p.stderr}`, json: p.status === 0 ? JSON.parse(fs.readFileSync(path.join(dir, 'i.json'), 'utf8')) : null };
}

test('R127-8 : le tri range « sans solution » en NORMAL et garde sa gravité à la même perte évitable', async () => {
  const ligne = (n, family, aspect, expected, locator, direct) => ({ sujet: { id: `J02@2.0/${family}/${n}`, family, locator, expected, aspects: { [aspect]: { direct: 'x', roundtrip: 'x' } } },
    row: { id: `J02@2.0/${family}/${n}`, family, aspects: { [aspect]: { direct, behavior: ne('n'), roundtrip: ne('n') } } } });
  const bloc = [{ name: 'minecraft:stone', props: {} }, { dim: OW, pos: [0, 0, 0] }], evitable = r(FAIL, 'block.identity.direct', { observed: 'minecraft:air' });
  const l = [ligne('000001', 'block', 'identity', ...bloc, evitable), ligne('000002', 'block', 'identity', ...bloc, r(FAIL, 'sans-solution.block.identity.edition-only', { sans_solution: true })), ligne('000003', 'block', 'identity', ...bloc, r(PARTIAL, 'x', { sans_solution: 'oui' }))];
  const t = await trier(l); assert.equal(t.code, 0, t.sortie);
  const cls = Object.fromEntries(Object.entries(t.json.levels.direct).flatMap(([c, b]) => b.items.map((i) => [i.id.slice(-1), c])));
  assert.equal(cls[2], 'NORMAL'); assert.ok(['CRITICAL', 'MAJOR'].includes(cls[1]), `témoin : ${cls[1]}`); assert.notEqual(cls[3], 'NORMAL', 'seul le drapeau exact compte');
});

/** Monde Bedrock avec un pack de comportement (définition d'une entité à lui) et ses acteurs. */
function sortieAvecPack(acteurs, { actif = true, gravite = false, id = 'autre:texte' } = {}) {
  const root = dossierTemporaire('mccb-r127-pack-'), p = path.join(root, 'behavior_packs', 'p'); fs.mkdirSync(path.join(p, 'entities'), { recursive: true });
  fs.writeFileSync(path.join(p, 'manifest.json'), JSON.stringify({ header: { uuid: 'AAAA-1' } }));
  fs.writeFileSync(path.join(p, 'entities', 'e.json'), JSON.stringify({ 'minecraft:entity': { description: { identifier: id }, components: { 'minecraft:physics': { has_gravity: gravite }, 'minecraft:collision_box': { width: 0.1, height: 0.1 } } } }));
  fs.writeFileSync(path.join(root, 'world_behavior_packs.json'), JSON.stringify(actif ? [{ pack_id: 'aaaa-1', version: [1, 0, 0] }] : []));
  const uid = (i) => `00000001000000${String(i + 1).padStart(2, '0')}`, ent = {}, digp = {};
  acteurs.forEach(([type, nom, pos], i) => { ent[uid(i)] = nbtLE({ identifier: T.str(type), CustomName: T.str(nom), Pos: { type: 'list', value: { type: 'float', value: pos } }, UniqueID: { type: 'long', value: [1, i + 1] } }); (digp['0,0,0'] ||= []).push(uid(i)); });
  const w = mondeBedrock({ chunks: { '0,0,0': { '47:0': sousChunk(0, () => 'minecraft:air') } }, acteurs: ent, digp }); w.root = root; return w;
}
test('R127-9 : hologramme porté par l’entité d’un pack = adapté ; porte-armure gardé = jugé comme avant ; texte perdu, changé, déplacé ou qui tombe = perte', async () => {
  const stand = (u, x, nom, plus = {}) => T.c({ id: T.str('minecraft:armor_stand'), UUID: { type: 'intArray', value: [1, 2, 3, u] }, Pos: { type: 'list', value: { type: 'double', value: [x, 10, 4.5] } }, CustomName: T.str(nom), CustomNameVisible: T.b(1), Invisible: T.b(1), Marker: T.b(1), ...plus }).value;
  const src = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, () => 'minecraft:air')]) } }, entites: { [OW]: { '0,0': { type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: { type: 'intArray', value: [0, 0] }, Entities: T.lc([stand(1, 2.5, 'Texte A'), stand(2, 6.5, 'Texte A'), stand(3, 10.5, 'Garde', { Invisible: T.b(0) })].map((value) => ({ type: 'compound', value }))) } } } } });
  const s = await sujetsDe('entity', 'java', src); assert.equal(s.length, 3);
  const juge = async (w) => { const l = await noter('entity', s, { source: { edition: 'java', world: src }, direct: await vue('bedrock', w) }); return l.map(({ res }) => [...new Set(['identity', 'custom_name', 'position'].map((a) => etat(res[a]?.direct)))].join('+')); };
  const A = (x, nom = 'Texte A', y = 9.8) => ['autre:texte', nom, [x, y, 4.5]];
  assert.deepEqual(await juge(sortieAvecPack([A(2.5), A(6.5)])), ['ADAPTED', 'ADAPTED', 'FAIL'], 'le porte-armure visible n’est pas un texte flottant');
  assert.deepEqual(await juge(sortieAvecPack([A(2.5), A(10.5, 'Garde')])), ['ADAPTED', 'FAIL', 'FAIL'], 'un porteur ne sert qu’une fois ; un porte-armure visible n’est pas remplacé');
  assert.deepEqual((await juge(sortieAvecPack([['minecraft:armor_stand', 'Texte A', [2.5, 10, 4.5]], A(6.5)]))).slice(0, 2), ['PASS', 'ADAPTED'], 'témoin : porte-armure gardé jugé comme avant');
  for (const [quoi, w] of [['texte changé', sortieAvecPack([A(2.5, 'Texte B')])], ['déplacé', sortieAvecPack([A(4.5)])], ['trop bas', sortieAvecPack([A(2.5, 'Texte A', 5)])], ['pack inactif', sortieAvecPack([A(2.5)], { actif: false })],
    ['tombe', sortieAvecPack([A(2.5)], { gravite: true })], ['type du jeu', sortieAvecPack([['minecraft:bat', 'Texte A', [2.5, 9.8, 4.5]]], { id: 'minecraft:bat' })]]) assert.equal((await juge(w))[0], 'FAIL', quoi);
  const { porteursDeTexte } = await imp('lib/texte-flottant.mjs'), porteur = { dim: OW, facts: { id: 'autre:texte', custom_name: 'Texte A', pos: [2.5, 9.8, 4.5] } };
  assert.equal(porteursDeTexte([s[0], { ...s[0], id: 'entity-double' }], [porteur], new Map([['autre:texte', { sansGravite: true, hauteur: 0.1 }]])).size, 1, 'deux textes identiques au même endroit : un porteur n’en garde qu’un');
  const perdu = na('entity.identity.edition-only'), de = (id) => compte(sansSolution({ expected: { id }, aspects: {} }, 'identity', perdu));
  assert.equal(de('minecraft:text_display'), 'inchangé', 'ne pas ajouter de pack n’est compté à personne'); assert.equal(de('minecraft:block_display'), 'FAIL', 'témoin');
});

// ── Audit indépendant du 22/12/2026 (05-rapports/AUDIT-AGENT-R127-2026-12-22.md) ──
test('R127-10 : `distance` d’une feuille — de 1 à 6 même effet en jeu ; 7 près d’un tronc (pourrit) ou 1 sans tronc (ne pourrira pas) = écart', async () => {
  const f = (d) => `minecraft:oak_leaves[distance=${d},persistent=false,waterlogged=false]`;
  const ch = (d, tronc) => chunkJ([sectionJ(0, (i) => ({ ...(tronc ? { [256 + 85]: 'minecraft:oak_log[axis=y]' } : {}), [256 + 86]: f(tronc ? 1 : 7), [256 + 87]: f(d) })[i] ?? 'minecraft:air')]);
  const jug = async (a, b, tronc = true) => { const src = await mondeJava({ chunks: { [OW]: { '0,0': ch(a, tronc) } } }), s = await sujetsDe('terrain', 'java', src);
    return (await noter('terrain', s, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': ch(b, tronc) } } })) })).find(({ s: q }) => q.locator.chunk?.join() === '0,0').res.states.roundtrip.status; };
  assert.equal(await jug(2, 1), 'PASS'); assert.equal(await jug(2, 6), 'PASS'); assert.equal(await jug(2, 7), 'PARTIAL', 'pourrit'); assert.equal(await jug(7, 1, false), 'PARTIAL', 'devrait pourrir');
  const { evaluate } = await imp('families/block.mjs');
  const monde1 = (d) => ({ blockAt: async (_, x, y, z) => (y !== 64 || z ? { name: 'minecraft:air', props: {} } : x === 0 ? { name: 'minecraft:oak_log', props: { axis: 'y' } } : x === 1 || x === 2 ? { name: 'minecraft:oak_leaves', props: { distance: String(x === 1 ? 1 : d), persistent: 'false', waterlogged: 'false' } } : { name: 'minecraft:air', props: {} }) });
  const suj = { id: 'b', family: 'block', locator: { dim: OW, pos: [2, 64, 0] }, expected: { name: 'minecraft:oak_leaves', states: { update_bit: 0, persistent_bit: 0 }, targets: ['minecraft:oak_leaves'] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL' } } };
  const aller = async (d) => (await evaluate(suj, { sourceEdition: 'bedrock', direct: { edition: 'java', world: monde1(d) }, roundtrip: null })).state.direct;
  assert.equal(etat(await aller(1)), 'PASS'); assert.equal(etat(await aller(7)), 'FAIL');
});

test('R127-11 : chunk inachevé absent de la sortie — non jugé si le jeu le régénère pareil ; perdu si la graine ou le générateur change', async () => {
  const noise = (d) => T.c({ type: T.str('minecraft:noise'), settings: T.str(`minecraft:${d}`), biome_source: T.c({ type: T.str('minecraft:multi_noise'), preset: T.str(`minecraft:${d}`) }) });
  const plat = T.c({ type: T.str('minecraft:flat'), settings: T.c({ biome: T.str('minecraft:plains'), layers: T.lc([T.c({ block: T.str('minecraft:stone'), height: T.i(1) })]) }) });
  const wgs = (graine, gen) => T.c({ DataVersion: T.i(4790), data: T.c({ seed: { type: 'long', value: [0, graine] }, dimensions: T.c({ [OW]: T.c({ type: T.str(OW), generator: gen }) }) }) }).value;
  const { memeGeneration } = await imp('families/world.mjs');
  const m = (graine, gen) => mondeJava({ dat: { 'data/minecraft/world_gen_settings.dat': wgs(graine, gen) }, chunks: { [OW]: { '5,5': chunkJ([sectionJ(0, () => 'minecraft:stone')]) } } });
  const g = async (a, b) => memeGeneration('java', a, 'java', b, OW);
  assert.equal(await g(await m(7, noise('overworld')), await m(7, noise('overworld'))), true); assert.equal(await g(await m(7, noise('overworld')), await m(8, noise('overworld'))), false, 'autre graine');
  assert.equal(await g(await m(7, plat), await m(8, plat)), true, 'monde plat : la graine n’y change rien'); assert.equal(await g(await m(7, noise('overworld')), await m(7, plat)), false, 'autre générateur');
  assert.equal(await g(await m(7, noise('overworld')), await mondeJava({})), false, 'réglages absents : rien de prouvé');
  const src = await m(7, plat), base = (await sujetsDe('terrain', 'java', src)).find((s) => s.locator.chunk?.join() === '5,5');
  const inacheve = { ...base, aspects: { ...base.aspects, blocks: { direct: 'NE:neighbour-decoration-pending', roundtrip: 'NE:neighbour-decoration-pending' } } };
  const juge = async (s, gen) => { const w = await mondeJava({ dat: { 'data/minecraft/world_gen_settings.dat': wgs(7, gen) }, chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, () => 'minecraft:stone')]) } } }); return etat((await noter('terrain', [s], { source: { edition: 'java', world: src }, retour: await vue('java', w) }))[0].res.biomes.roundtrip); };
  assert.equal(await juge(inacheve, plat), 'NE:unfinished-source-chunk-generated-by-target-game'); assert.equal(await juge(inacheve, noise('overworld')), 'FAIL', 'autre générateur'); assert.equal(await juge(base, plat), 'FAIL', 'chunk TERMINÉ : toujours perdu');
});

test('R127-12 : commande traduite qui perd ses données = perte partielle sans solution ; perdue en entier alors que son effet principal s’écrit = perte ordinaire', async () => {
  const { donneesPerdues: d, principalTransposable: p } = await imp('lib/pertes-commande.mjs');
  assert.deepEqual(d('summon minecraft:villager 1 2 3 {Tags:["a"],NoAI:1b,Offers:{Recipes:[{buy:{id:"minecraft:emerald"}}]}}', 'summon minecraft:villager 1 2 3'), ['Tags', 'NoAI', 'Offers']);
  assert.deepEqual(d('summon minecraft:pig 1 2 3 {CustomName:{text:"Rosy, la reine"},CustomNameVisible:1b,Rotation:[90f,0f],NoAI:0b,Tags:[]}', 'summon minecraft:pig 1 2 3 90 0 minecraft:entity_spawned "Rosy, la reine"'), [], 'nom et orientation gardés, valeurs vides');
  assert.deepEqual(d('execute in minecraft:the_nether run summon minecraft:pig 1 2 3 {Tags:["a"]}', 'execute in nether run summon minecraft:pig 1 2 3'), ['Tags']);
  assert.deepEqual(d('setblock 1 2 3 minecraft:oak_sign[rotation=0]{front_text:{messages:["a","b"]}}', 'setblock 1 2 3 minecraft:standing_sign ["ground_sign_direction"=0]'), ['front_text']);
  assert.deepEqual(d('give @p[distance=..5] minecraft:paper[minecraft:custom_name={text:"x"}] 1', 'give @p[r=5] minecraft:paper 1'), ['minecraft:custom_name']);
  assert.deepEqual(d('tellraw @p {text:"a",click_event:{action:"run_command",command:"b"}}', 'tellraw @p {"rawtext":[{"text":"a"}]}'), ['click_event']);
  for (const [s, g] of [['tellraw @p {text:"a",color:"red"}', 'tellraw @p {"rawtext":[{"text":"§ca"}]}'], ['setblock 1 2 3 minecraft:barrel', 'setblock 1 2 3 minecraft:barrel ["facing_direction"=2]'], ['summon minecraft:pig 1 2 3 {Tags:["a"]}', 'structure load x:y 1 2 3'], ['give @p minecraft:iron_sword[damage=5] 1', 'give @p minecraft:iron_sword 1 5']]) assert.deepEqual(d(s, g), [], s);
  assert.equal(p('summon minecraft:pig 1 2 3 {Tags:["a"]}'), true); assert.equal(p('summon minecraft:pig 1 2 3'), false, 'aucune donnée : règle ordinaire'); assert.equal(p('summon minecraft:block_display 1 2 3 {Tags:["a"]}'), false, 'aucun effet principal dans Bedrock');
  const { directAspect } = await imp('families/block_entity.mjs'), v = (s, g) => directAspect('command', 'CMD_UNCLASSIFIED', { command: { text: s } }, { facts: { command: { text: g }, command_version: 38 } }, { edition: 'bedrock' });
  const partiel = v('summon minecraft:pig 1 2 3 {Tags:["a"]}', 'summon minecraft:pig 1 2 3'); assert.equal(partiel.rule, 'block_entity.command.data-lost'); assert.equal(compte(sansSolution({ expected: { command: { text: 'x' } }, aspects: {} }, 'command', partiel)), 'inchangé', '(R127-19) étiquette : un modèle la garde');
  const gravite = v('summon minecraft:pig 1 2 3 {NoAI:1b}', 'summon minecraft:pig 1 2 3'); assert.equal(compte(sansSolution({ expected: { command: { text: 'x' } }, aspects: {} }, 'command', gravite)), 'PARTIAL', 'ignoré par Bedrock : sans solution');
  const vide = v('summon minecraft:pig 1 2 3 {Tags:["a"]}', ''); assert.equal(etat(vide), 'FAIL'); assert.equal(compte(sansSolution({ expected: { command: { text: 'x' } }, aspects: {} }, 'command', vide)), 'inchangé', 'perte évitable');
});

test('R127-13 : fonction recopiée mais absente de la sortie = même perte que vidée ; présente dans un pack de la sortie = non jugée', async () => {
  const { directAspect } = await imp('families/block_entity.mjs'); const racine = dossierTemporaire('mccb-r127-fn-'), avec = dossierTemporaire('mccb-r127-fn-');
  fs.mkdirSync(path.join(avec, 'behavior_packs', 'p', 'functions', 'a'), { recursive: true }); fs.writeFileSync(path.join(avec, 'behavior_packs', 'p', 'functions', 'a', 'b.mcfunction'), 'say x');
  const s = { expected: { command: { text: 'function a:b' } }, aspects: {} }, v = (g, root) => sansSolution(s, 'command', directAspect('command', 'CMD_UNCLASSIFIED', s.expected, { facts: { command: { text: g }, command_version: 38 } }, { edition: 'bedrock', world: { root } }));
  assert.equal(compte(v('function a:b', racine)), 'FAIL'); assert.equal(compte(v('', racine)), 'FAIL', 'vidée : même verdict'); assert.equal(compte(v('function a:b', avec)), 'inchangé');
});

test('R127-14 / R127-15 : tri — place réservée d’un villageois MINEURE ; offres seulement en plus MAJEURES ; offre perdue CRITIQUE', async () => {
  const l = (n, family, aspect, direct) => ({ sujet: { id: `J02@2.0/${family}/${n}`, family, locator: { dim: OW, pos: [0, 0, 0] }, expected: {}, aspects: { [aspect]: { direct: 'x', roundtrip: 'x' } } }, row: { id: `J02@2.0/${family}/${n}`, family, aspects: { [aspect]: { direct, behavior: ne('n'), roundtrip: ne('n') } } } });
  const t = await trier([l('000001', 'donnees', 'record', r(FAIL, 'donnees.village_poi.direct', {})), l('000002', 'donnees', 'record', r(FAIL, 'donnees.carte', {})),
    l('000003', 'entity', 'trades', r(PARTIAL, 'entity.trades.direct', { matching_offers: 4, expected_offers: 4, observed_offers: 9, extra_accessible_offers: 5 })), l('000004', 'entity', 'trades', r(PARTIAL, 'entity.trades.direct', { matching_offers: 3, expected_offers: 4, observed_offers: 9, extra_accessible_offers: 6 }))]);
  assert.equal(t.code, 0, t.sortie); const c = Object.fromEntries(Object.entries(t.json.levels.direct).flatMap(([k, b]) => b.items.map((i) => [i.id.slice(-1), k])));
  assert.deepEqual(c, { 1: 'MINOR', 2: 'MAJOR', 3: 'MAJOR', 4: 'CRITICAL' });
});

test('R127-16 : bordure de 60 000 000 = bordure de 59 999 968 (bords plafonnés par le jeu) ; taille, centre ou réglage différent = écart', async () => {
  const { memeBordure: m } = await imp('lib/donnees-java.mjs'), b = (o) => JSON.stringify({ center_x: 0, center_z: 0, damage_per_block: 0.2, lerp_target: 59999968, lerp_time: '0', safe_zone: 5, size: 59999968, warning_blocks: 5, warning_time: 300, ...o }), grande = { size: 60000000, lerp_target: 60000000 };
  assert.equal(m(b({}), b(grande)), true); assert.equal(m(b({ center_x: 100 }), b({ ...grande, center_x: 100 })), false, 'bordure décentrée : le bord opposé n’est pas plafonné');
  for (const o of [{ size: 1000, lerp_target: 1000 }, { ...grande, center_x: 100 }, { ...grande, warning_time: 15 }, { ...grande, lerp_target: 500, lerp_time: '40' }]) assert.equal(m(b({}), b(o)), false, JSON.stringify(o));
  const { evaluate } = await imp('families/world.mjs'), s = { locator: { key: 'world_border', dim: OW }, expected: { value: b({}) }, aspects: { value: { direct: 'NA:x', roundtrip: 'EQUAL' } } };
  const v = async (x) => (await evaluate(s, { sourceEdition: 'java', direct: { world: null }, roundtrip: { edition: 'java', world: {}, _worldFacts: { java_only: {}, borders: { [OW]: x }, gamerules: {} } } })).value.roundtrip.status;
  assert.equal(await v(b(grande)), 'PASS'); assert.equal(await v(b({ size: 1000, lerp_target: 1000 })), 'FAIL');
});

test('R127-17 : nom d’objet que Bedrock lit encore (sans préfixe, ancien nom) = même objet ; nom que le jeu refuse = perte', async () => {
  const { bedrockItem } = await imp('lib/facts.mjs'), pile = (n, d = 0) => bedrockItem(T.c({ Name: T.str(n), Count: T.b(1), Damage: T.s(d) }));
  for (const [ecrit, lu] of [['golden_chestplate', 'golden_chestplate'], ['minecraft:netherstar', 'nether_star'], ['netherstar', 'nether_star'], ['minecraft:skull', 'skeleton_skull']]) assert.deepEqual(pile(ecrit), pile('minecraft:' + lu), ecrit);
  assert.equal(pile('minecraft:mossy_cobbletone_slab').id, 'minecraft:mossy_cobbletone_slab', 'faute de frappe : refusée par le jeu'); assert.equal(pile('minecraft:skull', 1).id, 'minecraft:wither_skeleton_skull', 'valeur 1 mesurée (R128-70)');
});

test('R127-18 : commande à données remplacée par un modèle du monde — modèle ouvert et comparé ; une clé que Bedrock ignore n’est pas une donnée gardée', async () => {
  const { jugerModele: j, memeLieu, snbt } = await imp('lib/modele-commande.mjs');
  const ent = (id, plus = {}, pos = [0.5, 0, 0.5]) => T.c({ identifier: T.str(id), Pos: T.lf(pos), ...plus }), tags = (...l) => ({ Tags: T.ls(l) });
  const mod = (ents, palette = {}) => T.c({ size: T.ld([1, 1, 1]), structure_world_origin: T.ld([0, 0, 0]), structure: T.c({ entities: T.lc(ents), palette: T.c({ default: T.c(palette) }) }) });
  const w = (m) => ({ named: new Map(m ? [['structuretemplate_a:b', 1]] : []), namedNbt: () => [m] }), S1 = 'summon minecraft:pig 1 2 3 {Tags:["x"],CustomName:{text:"Rosy"},NoAI:1b}', L = 'structure load a:b 1 2 3';
  assert.equal(j(w(null), S1, 'summon minecraft:pig 1 2 3'), null, 'pas un modèle'); assert.equal(j(w(null), S1, L).etat, 'absent');
  const plein = j(w(mod([ent('minecraft:pig', { ...tags('x'), CustomName: T.str('§aRosy'), NoAI: T.b(1) })])), S1, L); assert.deepEqual(plein.perdues, ['NoAI'], 'NoAI recopié mais ignoré par le jeu');
  assert.deepEqual(j(w(mod([ent('minecraft:pig', { NoAI: T.b(1) })])), S1, L).perdues, ['Tags', 'CustomName', 'NoAI']); assert.ok(j(w(mod([ent('minecraft:cow')])), S1, L).objet, 'autre créature');
  assert.equal(j(w(mod([ent('minecraft:pig', tags('x')), ent('minecraft:chicken', {}, [0, 64, 0])])), S1, L).mal_places.length, 1, 'passager 64 blocs trop haut');
  assert.equal(memeLieu(S1, plein), true); assert.equal(memeLieu(S1, j(w(mod([ent('minecraft:pig')])), S1, 'structure load a:b 1 9 3')), false, 'posé ailleurs');
  const objet = (nom, plus) => mod([ent('minecraft:item', { Item: T.c({ Name: T.str(nom), Count: T.b(1), Damage: T.s(0), tag: T.c(plus) }) })]), G = 'give @p minecraft:diamond_sword[minecraft:enchantments={"minecraft:sharpness":3}] 1', GL = 'execute as @p at @s run structure load a:b ~ ~ ~';
  const ench = (n) => ({ ench: T.lc([T.c({ id: T.s(9), lvl: T.s(n) })]) }); assert.deepEqual(j(w(objet('minecraft:diamond_sword', ench(3))), G, GL).perdues, []); assert.deepEqual(j(w(objet('minecraft:diamond_sword', ench(2))), G, GL).perdues, ['minecraft:enchantments']);
  assert.equal(memeLieu(G, j(w(objet('minecraft:diamond_sword', ench(3))), G, GL)), true); assert.ok(j(w(objet('minecraft:stick', {})), G, GL).objet);
  assert.deepEqual(snbt('{a:["1",2b],"b:c":{d:"x,y"}}'), { a: ['1', 2], 'b:c': { d: 'x,y' } });
  const { directAspect } = await imp('families/block_entity.mjs'), v = (m, src = S1) => directAspect('command', 'CMD_UNCLASSIFIED', { command: { text: src } }, { facts: { command: { text: L }, command_version: 38 } }, { edition: 'bedrock', world: w(m) });
  assert.equal(v(null).rule, 'block_entity.command.template-absent'); assert.equal(v(null).status, 'FAIL'); assert.equal(v(mod([ent('minecraft:cow')])).status, 'FAIL');
  assert.equal(v(mod([ent('minecraft:pig', tags('x')), ent('minecraft:chicken', {}, [0, 64, 0])])).rule, 'block_entity.command.template-content-misplaced');
  const pertes = (m) => compte(sansSolution({ expected: { command: { text: S1 } }, aspects: {} }, 'command', v(m))); assert.equal(pertes(mod([ent('minecraft:pig', { ...tags('x'), CustomName: T.str('Rosy') })])), 'PARTIAL', 'NoAI seul : sans solution'); assert.equal(pertes(mod([ent('minecraft:pig')])), 'inchangé', 'étiquette perdue : évitable');
  assert.equal(etat(v(mod([ent('minecraft:pig', { ...tags('x') })]), 'summon minecraft:pig 1 2 3 {Tags:["x"]}')), 'NE:command-template-complete-without-game-reading', 'complet mais commande jamais lue par le jeu');
});

test('R127-19 : objet au sol invoqué (CMD-J-150, 164) — une adaptation existe : commande vidée ou refusée = perte ordinaire', async () => {
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/reference/j04-commandes-decisions.v1.json'), 'utf8')).cas;
  for (const c of ['CMD-J-150', 'CMD-J-164']) { assert.equal(t[c].adaptation_existe, true); for (const s of Object.values(t[c].sorties)) assert.equal(s.verdict, 'ERREUR', c); }
  const partiel = (perdues) => r(PARTIAL, 'block_entity.command.data-lost', { donnees_perdues: perdues, donnees_recuperables: perdues.filter((k) => k === 'Tags') }), sujet = { expected: { command: { text: 'x' } }, aspects: {} };
  assert.equal(compte(sansSolution(sujet, 'command', partiel(['Tags', 'NoAI']))), 'inchangé', 'étiquette perdue : évitable'); assert.equal(compte(sansSolution(sujet, 'command', partiel(['NoAI']))), 'PARTIAL');
  assert.equal(compte(sansSolution(sujet, 'command', r(FAIL, 'block_entity.command.j04-reviewed', { case: 'CMD-J-172', adaptation_exists: true }))), 'inchangé', 'objet renommé : évitable');
  const { recuperables } = await imp('lib/modele-commande.mjs'); assert.deepEqual(recuperables('execute in x run summon minecraft:pig 1 2 3 {}', ['Tags', 'NoGravity']), ['Tags']); assert.deepEqual(recuperables('item replace block 1 2 3 container.0 with minecraft:paper[a=1]', ['minecraft:custom_name']), [], 'aucune écriture pour une seule case');
});

test('R127-20 : fonction d’un pack jugée sur son CONTENU (pack actif, fonctions et modèles appelés compris), jamais sur son nom', async () => {
  const { contenuFonction: c, fonctionBedrock } = await imp('lib/fonctions-bedrock.mjs'), monde = (fichiers, actif = true, modele = 'A') => {
    const root = dossierTemporaire(), dir = path.join(root, 'behavior_packs/p/functions'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, 'behavior_packs/p/manifest.json'), JSON.stringify({ header: { uuid: 'u1' } })); fs.writeFileSync(path.join(root, 'world_behavior_packs.json'), JSON.stringify(actif ? [{ pack_id: 'u1' }] : []));
    for (const [n, x] of Object.entries(fichiers)) fs.writeFileSync(path.join(dir, n + '.mcfunction'), x); return { root, named: new Map([['structuretemplate_a:b', Buffer.from(modele)]]) };
  };
  assert.equal(fonctionBedrock('execute as @s run function a/b'), 'a/b'); assert.equal(fonctionBedrock('say function a b'), null);
  const f = { a: 'say 1\nexecute as @s run function b', b: 'structure load a:b ~ ~ ~' }, ref = c(monde(f), 'a').empreinte; assert.ok(ref);
  assert.equal(c(monde({ ...f, a: '# note\n' + f.a }), 'a').empreinte, ref, 'commentaire'); assert.notEqual(c(monde({ ...f, b: 'say 2' }), 'a').empreinte, ref, 'fonction appelée changée'); assert.notEqual(c(monde(f, true, 'B'), 'a').empreinte, ref, 'modèle changé');
  assert.equal(c(monde({ a: f.a }), 'a').absente, 'b'); assert.equal(c(monde(f, false), 'a').absente, 'a', 'pack inactif');
  const { directAspect, family } = await imp('families/block_entity.mjs'), t = JSON.parse(fs.readFileSync(path.join(REPO, 'tools/reference/j04-commandes-decisions.v1.json'), 'utf8')).cas;
  for (const [n, k] of Object.entries(t)) for (const [s, d] of Object.entries(k.sorties)) { assert.ok(['OK', 'PARTIEL', 'ERREUR', 'ADAPTE'].includes(d.verdict), n); if (/(^|run )function wscmd\//.test(s)) assert.match(d.contenu ?? '', /^[0-9a-f]{32}$/, n); if (d.verdict === 'ADAPTE') assert.equal(k.adaptation_existe, false, n + ' : réussi pour qui le fait, NORMAL pour les autres'); }
});

test('R127-20 : texte flottant invoqué par un modèle — porté par une entité sans gravité d’un pack actif, au même texte', async () => {
  const { jugerModele: j } = await imp('lib/modele-commande.mjs'), root = dossierTemporaire(), dir = path.join(root, 'behavior_packs/p/entities'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, 'behavior_packs/p/manifest.json'), JSON.stringify({ header: { uuid: 'u1' } })); fs.writeFileSync(path.join(root, 'world_behavior_packs.json'), '[{"pack_id":"u1"}]');
  fs.writeFileSync(path.join(dir, 't.json'), JSON.stringify({ 'minecraft:entity': { description: { identifier: 'x:texte' }, components: { 'minecraft:physics': { has_gravity: false } } } }));
  const m = (nom, id = 'x:texte') => ({ root, named: new Map([['structuretemplate_a:b', 1]]), namedNbt: () => [T.c({ size: T.ld([1, 1, 1]), structure_world_origin: T.ld([0, 0, 0]), structure: T.c({ entities: T.lc([T.c({ identifier: T.str(id), Pos: T.lf([0.5, -0.5, 0.5]), CustomName: T.str(nom), CustomNameVisible: T.b(1), Tags: T.ls(['g']) })]), palette: T.c({ default: T.c({}) }) }) })] });
  const src = 'summon minecraft:text_display 1 2 3 {Tags:["g"],text:{text:"Bonjour"}}', L = 'structure load a:b 1 2 3';
  assert.deepEqual([j(m('Bonjour'), src, L).objet, j(m('Bonjour'), src, L).perdues], [undefined, []]); assert.ok(j(m('Bonsoir'), src, L).objet, 'autre texte'); assert.ok(j(m('Bonjour', 'minecraft:pig'), src, L).objet, 'entité du jeu');
  assert.deepEqual(j(m('Bonjour'), src.replace('"g"', '"h"'), L).perdues, ['Tags'], 'étiquette perdue');
});

test('R127-21 : score porté par une entité — perdu avec certitude (aucune ligne d’entité possible) = perte ; ligne possible = identité non prouvée', async () => {
  const { prepare, evaluate } = await imp('families/scoreboard.mjs'), U = '4c49f737-a337-4839-a5d7-bf279623d72e';
  const s = { id: 's', family: 'scoreboard', locator: { kind: 'score', objective: 'o', holder: U }, expected: { objective: 'o', holder: U, value: 7 }, aspects: { value: { direct: 'NE:entity-holder-identity-not-mappable', roundtrip: 'EQUAL' } } };
  const juger = async (entrees, vivant = true) => {
    const ctx = { sourceEdition: 'java', roundtrip: null, _registre: vivant ? [{ family: 'entity', expected: { uuid: U.replaceAll('-', '') }, aspects: { identity: { direct: 'EQUIV' } } }] : [], direct: { edition: 'bedrock', world: { named: new Map() } } };
    await prepare(ctx, [s]); ctx.direct._scoreboard = entrees && { objectives: [{ name: 'o', criteria: 'dummy' }], scores: entrees, slots: {} }; return etat((await evaluate(s, ctx)).value.direct);
  };
  assert.equal(await juger(null), 'FAIL', 'aucun score dans la sortie'); assert.equal(await juger([]), 'FAIL'); assert.equal(await juger([{ objective: 'o', holder: U, kind: 'fake', value: 7 }]), 'FAIL', 'texte de l’UUID : pas l’entité');
  assert.equal(await juger([{ objective: 'o', holder: '-42', kind: 'entity', value: 7 }]), 'NE:entity-holder-identity-not-mappable'); assert.equal(await juger([{ objective: 'o', holder: '-42', kind: 'entity', value: 3 }]), 'FAIL', 'valeur changée');
  assert.equal(await juger(null, false), 'NE:entity-holder-identity-not-mappable', 'entité disparue de la source : score orphelin');
});

test('R127-22 : joueur à l’aller — effets actifs, case choisie et vol jugés (mineur) ; absents = valeur nulle', async () => {
  const { persistantDirect: p } = await imp('families/player.mjs'), j = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)]));
  const J = j({ active_effects: [{ id: 'minecraft:night_vision', duration: 82, show_icon: 1 }], SelectedItemSlot: 2, abilities: { flying: 1 } });
  const B = (id = 16, slot = 2, vol = 1) => j({ ActiveEffects: [{ Id: id, Amplifier: 0, Duration: 82, Ambient: 0, ShowParticles: 1 }], SelectedInventorySlot: slot, abilities: { flying: vol } });
  assert.equal(p('java', J, B()).status, 'PASS'); assert.equal(p('bedrock', B(), J).status, 'PASS'); assert.equal(p('java', {}, {}).status, 'PASS');
  for (const [t, k] of [[B(19), 'effets'], [B(16, 0), 'case_choisie'], [B(16, 2, 0), 'vol']]) { const v = p('java', J, t); assert.deepEqual([v.status, v.evidence.differing_keys, v.evidence.minor_only], ['PARTIAL', [k], true]); }
  assert.deepEqual(p('java', J, {}).evidence.differing_keys, ['effets', 'case_choisie', 'vol'], 'rien d’écrit');
});

test('R127-23 : texte flottant — étiquettes perdues par le porteur = perte ; commande qui invoque un text_display perdue = comptée à personne', async () => {
  const n = na('block_entity.command.j04-no-adaptation-possible'), c = (text) => compte(sansSolution({ expected: { command: { text } }, aspects: {} }, 'command', n));
  assert.equal(c('summon minecraft:text_display 1 2 3 {text:"a"}'), 'inchangé'); assert.equal(c('execute at @s run summon text_display ~ ~ ~'), 'inchangé'); assert.equal(c('summon minecraft:item_display 1 2 3'), 'FAIL', 'témoin');
  const { evaluate } = await imp('families/entity.mjs'), sujet = { id: 'e', family: 'entity', locator: { dim: OW, pos: [1, 2, 3] }, expected: { id: 'minecraft:armor_stand', pos: [1, 2, 3], tags: ['g'] }, aspects: { data: { direct: 'DATA', roundtrip: 'EQUAL' } } };
  const juge = async (tags) => (await evaluate(sujet, { sourceEdition: 'java', direct: { edition: 'bedrock', world: { named: new Map() } }, roundtrip: null, _entityMatch: { direct: new Map() }, _textesPortes: new Map([['e', { facts: { id: 'x:t', tags } }]]) })).data.direct.status;
  assert.equal(await juge(['g']), 'ADAPTED'); assert.equal(await juge([]), 'PARTIAL');
});

test('R127-25 : objectif ajouté — écart MINEUR s’il est seul ; affiché, ou avec un score ajouté dans un objectif de la source : gravité ordinaire', async () => {
  const { evaluate } = await imp('families/scoreboard.mjs'), suj = { id: 's', family: 'scoreboard', locator: { kind: 'additions' }, expected: { objectives: ['a'] }, aspects: { value: { direct: 'NONE', roundtrip: 'NONE' } } };
  const j = async (scores, slots) => { const ctx = { sourceEdition: 'java', roundtrip: null, _scoreSujets: [], direct: { edition: 'bedrock', world: { named: new Map() }, _scoreboard: { objectives: [{ name: 'a', criteria: 'dummy' }, { name: 'ajout', criteria: 'dummy' }], scores, slots } } }; const v = (await evaluate(suj, ctx)).value.direct; return [v.status, v.evidence.minor_only === true]; };
  assert.deepEqual(await j([], {}), ['FAIL', true]); assert.deepEqual(await j([], { sidebar: 'ajout' }), ['FAIL', false]); assert.deepEqual(await j([{ objective: 'a', holder: 'x', kind: 'fake', value: 1 }], {}), ['FAIL', false]);
});

test('R127-26 : effets d’une créature au retour — durées par difficulté seules changées = MINEUR ; durée restante, force ou nature changée = gravité de la table', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs'), e = (o = {}) => JSON.stringify([{ Id: 16, Amplifier: 0, Duration: 1672, DurationEasy: 5015, DurationNormal: 5015, DurationHard: 5015, ...o }]);
  const k = (o) => keyDetail('ActiveEffects', e(), e(o), 'bedrock', { entityId: 'minecraft:parrot' });
  assert.equal(k({ DurationEasy: 1672, DurationNormal: 1672, DurationHard: 1672 }), 'MINOR'); for (const o of [{ Duration: 5 }, { Amplifier: 1 }, { Id: 1 }]) assert.equal(k(o), null);
});

test('R127-27 : contenu d’un conteneur porté en objet (baril, coffre) lu côté Bedrock comme celui d’une boîte de Shulker', async () => {
  const { detailsDe } = await imp('lib/details-objet.mjs'), K = 'minecraft:container', pile = [{ Name: 'minecraft:diamond', Count: 7, Slot: 3, Damage: 0 }];
  const b = (Name, tag) => detailsDe('bedrock', { Name, Count: 1, Damage: 0, tag })[K];
  for (const n of ['minecraft:barrel', 'minecraft:chest', 'minecraft:brown_shulker_box']) assert.deepEqual(b(n, { Items: pile })?.map((x) => [x.id, x.count, x.slot]), [['minecraft:diamond', 7, 3]], n);
  assert.equal(b('minecraft:barrel', {}), undefined, 'baril sans contenu : rien de lu, la perte reste comptée'); assert.equal(b('minecraft:barrel', { Items: [] }), undefined);
});

test('R128-63 : le tri range une règle arrêtée d’un seul côté en MAJEUR, une autre échelle en MINEUR', async () => {
  const l = (n, regle) => ({ sujet: { id: `B01@1.0/world/${n}`, family: 'world', locator: { key: 'gamerule:randomtickspeed' }, expected: { value: 0 }, aspects: { value: { direct: 'x', roundtrip: 'x' } } }, row: { id: `B01@1.0/world/${n}`, family: 'world', aspects: { value: { direct: r(FAIL, regle, { attendu: 0, observed: 2 }), behavior: ne('n'), roundtrip: ne('n') } } } });
  const t = await trier([l('000001', 'world.gamerule.stopped'), l('000002', 'world.gamerule.direct')], { monde: 'B01@1.0', edition: 'bedrock' }); assert.equal(t.code, 0, t.sortie);
  assert.deepEqual(Object.fromEntries(Object.entries(t.json.levels.direct).flatMap(([c, b]) => b.items.map((i) => [i.id.slice(-1), c]))), { 1: 'MAJOR', 2: 'MINOR' });
});

test('R128-94 : chunk jamais fini ni visité, absent de la sortie = refait par le jeu, hors des comptes ; visité, terminé, autre graine ou structures coupées : perdu', async () => {
  const gen = T.c({ type: T.str('minecraft:noise'), settings: T.str('minecraft:overworld'), biome_source: T.c({ type: T.str('minecraft:multi_noise'), preset: T.str('minecraft:overworld') }) });
  const wgs = (g, s) => ({ 'data/minecraft/world_gen_settings.dat': T.c({ DataVersion: T.i(4790), data: T.c({ seed: { type: 'long', value: [0, g] }, generate_structures: T.b(s), dimensions: T.c({ [OW]: T.c({ type: T.str(OW), generator: gen }) }) }) }).value });
  const pierre = () => chunkJ([sectionJ(0, () => 'minecraft:stone')]), un = async (statut, temps, graine = 7, struct = 1) => {
    const c = pierre(); (c.value ?? c).Status = T.str(statut); (c.value ?? c).InhabitedTime = { type: 'long', value: [0, temps] };
    const src = await mondeJava({ dat: wgs(7, 1), chunks: { [OW]: { '5,5': c } } }), base = (await sujetsDe('terrain', 'java', src)).find((s) => s.locator.chunk?.join() === '5,5');
    const res = (await noter('terrain', [base], { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ dat: wgs(graine, struct), chunks: { [OW]: { '0,0': pierre() } } })) }))[0].res; return ['blocks', 'states', 'biomes', 'generation'].map((a) => etat(res[a]?.roundtrip)).join(); };
  const NE = 'NE:unfinished-source-chunk-generated-by-target-game', refait = [NE, NE, NE, NE].join(), perdu = 'FAIL,FAIL,FAIL,FAIL';
  assert.equal(await un('minecraft:light', 0), refait, 'avant : perdu (UMT, 27 chunks de J01 et J03)');
  assert.equal(await un('minecraft:light', 40), perdu, 'un joueur y est resté'); assert.equal(await un('minecraft:full', 0), perdu, 'terminé'); assert.equal(await un('minecraft:light', 0, 8), perdu, 'autre graine'); assert.equal(await un('minecraft:light', 0, 7, 0), perdu, 'structures coupées');
});

const GEN_26 = T.c({ type: T.str('minecraft:noise'), settings: T.str('minecraft:overworld'), biome_source: T.c({ type: T.str('minecraft:multi_noise'), preset: T.str('minecraft:overworld') }) });
const GRAINE = (g = 7) => ({ 'data/minecraft/world_gen_settings.dat': T.c({ DataVersion: T.i(4790), data: T.c({ seed: { type: 'long', value: [0, g] }, generate_structures: T.b(1), dimensions: T.c({ [OW]: T.c({ type: T.str(OW), generator: GEN_26 }) }) }) }).value });

test('R128-96 : enregistrement vide que le jeu recrée = compté, sans effet ; contenu réel, coffre-fort sinistre, bloc absent, coffre-fort perdu en Java : perte entière', async () => {
  const { recreeParLeJeu: x } = await imp('lib/bloc-recree.mjs'), cle = (k) => `{"key_item":{"count":1,"id":"minecraft:${k}"}}`, C = (config, plus = {}) => ({ id: 'minecraft:vault', data: { components: '{}', id: '"minecraft:vault"', config, shared_data: '{}', server_data: '{"state_updating_resumes_at":1401L}', ...plus } });
  assert.equal(x('bedrock', C(cle('trial_key')), 'minecraft:vault'), true); assert.equal(x('java', C(cle('trial_key')), 'minecraft:vault'), false, 'Java : reste éteint devant le joueur');
  assert.equal(x('bedrock', C(cle('ominous_trial_key')), 'minecraft:vault'), false, 'recréé en coffre ordinaire'); assert.equal(x('bedrock', C(cle('trial_key'), { server_data: '{"rewarded_players":[[I;1,2,3,4]]}' }), 'minecraft:vault'), false, 'joueurs déjà servis');
  assert.equal(x('bedrock', C(cle('trial_key')), 'minecraft:air'), false, 'bloc perdu'); assert.equal(x('bedrock', { id: 'minecraft:beehive', data: { components: '{}', bees: '[{}]' } }, 'minecraft:beehive'), false, 'habitée');
  assert.equal(x('java', { id: 'minecraft:crafter', data: { crafting_ticks_remaining: '0', triggered: '0', disabled_slots: '[I;]' }, items: [{ id: 'minecraft:stick' }] }, 'minecraft:crafter'), false, 'garni'); assert.equal(x('java', { id: 'minecraft:creaking_heart', data: { components: '{}' } }, 'minecraft:creaking_heart'), false, 'agit seul : non recréé tant que personne n’y touche');
  const ruche = (nom, be) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, (i) => (i ? 'minecraft:air' : nom))], be ? { block_entities: T.lc([T.c({ id: T.str('minecraft:beehive'), x: T.i(0), y: T.i(0), z: T.i(0), bees: T.lc([]) })]) } : {}) } } });
  const src = await ruche('minecraft:beehive', true), S96 = (await sujetsDe('block_entity', 'java', src)).filter((s) => s.locator.pos), v = async (nom) => (await noter('block_entity', S96, { source: { edition: 'java', world: src }, retour: await vue('java', await ruche(nom, false)) }))[0].res;
  const ok = await v('minecraft:beehive'); assert.equal(ok.presence.roundtrip.status, 'FAIL', 'toujours compté'); assert.equal(ok.presence.roundtrip.evidence.technical_only, true, 'avant : MAJEUR'); assert.equal(ok.data.roundtrip.evidence.technical_only, true);
  assert.equal((await v('minecraft:air')).presence.roundtrip.evidence.technical_only, undefined, 'bloc disparu');
});

test('R128-97 : morceau de structure d’un chunk refait par le jeu = hors des comptes ; début de la structure perdu dans un chunk gardé : structure perdue, terrain refait', async () => {
  const REFS = T.c({ 'minecraft:mineshaft': { type: 'longArray', value: [[0, 0]] } }), DEBUT = T.c({ 'minecraft:mineshaft': T.c({ id: T.str('minecraft:mineshaft'), ChunkX: T.i(0), ChunkZ: T.i(0), Children: T.lc([T.c({ BB: T.ia([0, 0, 0, 31, 4, 15]), id: T.str('minecraft:mscorridor') })]) }) });
  const pierre = (o = {}, plus = {}) => chunkJ([sectionJ(0, () => 'minecraft:stone')], { structures: T.c(o), ...plus }), debut = () => pierre({ starts: DEBUT, References: REFS });
  const src = await mondeJava({ dat: GRAINE(), chunks: { [OW]: { '0,0': debut(), '1,0': pierre({ References: REFS }, { Status: T.str('minecraft:light') }) } } });
  const un = async (chunks, graine) => { const w = await vue('java', await mondeJava({ dat: GRAINE(graine), chunks: { [OW]: { '5,5': pierre(), ...chunks } } })), o = { source: { edition: 'java', world: src }, retour: w, plus: { _structSource: { edition: 'java', world: src } } }, ici = (s) => s.locator.chunk?.join() === '1,0';
    const [t] = await noter('terrain', (await sujetsDe('terrain', 'java', src)).filter(ici), o), [z] = await noter('structure', (await sujetsDe('structure', 'java', src)).filter((s) => ici(s) && s.locator.kind === 'java_piece'), o); return [etat(t.res.blocks.roundtrip), etat(z.res.spawn_zone.roundtrip)].join(); };
  const NE = 'NE:unfinished-source-chunk-generated-by-target-game';
  assert.equal(await un({ '0,0': debut() }), `${NE},${NE}`, 'avant : structure CRITIQUE (UMT, J01 et J03)'); assert.equal(await un({}), `${NE},${NE}`, 'chunk du début à refaire aussi : le jeu le repose');
  assert.equal(await un({ '0,0': pierre() }), `${NE},FAIL`, 'terrain refait, couloir de mine perdu (UMT, J03 -24,38)'); assert.equal(await un({ '0,0': debut() }, 8), 'FAIL,FAIL', 'autre graine');
});

test('R128-98 : clé `Slot` laissée dans une pièce d’équipement Java = ignorée par le jeu ; autre donnée changée : écart', async () => {
  const cheval = (selle) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, () => 'minecraft:stone')]) } }, entites: { [OW]: { '0,0': { type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: T.ia([0, 0]), Entities: T.lc([T.c({ id: T.str('minecraft:horse'), Pos: T.ld([1, 64, 1]), UUID: T.ia([1, 2, 3, 4]), equipment: T.c({ saddle: T.c({ id: T.str('minecraft:saddle'), count: T.i(1), ...selle }) }) })]) } } } } });
  const src = await cheval({}), S98 = (await sujetsDe('entity', 'java', src)).filter((s) => s.aspects.equipment), v = async (selle) => etat((await noter('entity', S98, { source: { edition: 'java', world: src }, retour: await vue('java', await cheval(selle)) }))[0].res.equipment.roundtrip);
  assert.equal(await v({}), 'PASS'); assert.equal(await v({ Slot: T.b(0) }), 'PASS', 'avant : MAJEUR (UMT J02, 3 selles)');
  assert.notEqual(await v({ Slot: T.b(0), components: T.c({ 'minecraft:custom_name': T.str('x') }) }), 'PASS'); assert.notEqual(await v({ components: T.c({ 'minecraft:custom_name': T.str('x') }) }), 'PASS');
});

test('R128-99 : piglin, brute, hoglin que Java ne transforme pas mais que Bedrock transformera = écart ; capteur retiré, Nether ou créature ordinaire : rien', async () => {
  const { crossData } = await imp('lib/cross-data.mjs'), f = (o) => { const d = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])); return { data: d, sem: d }; };
  const v = (id, s, defs, dim = OW) => { const x = crossData('entity', 'java', f({ id, ...s }), { id, ...f({ identifier: id, definitions: defs }) }, [id], undefined, [], { dim }); return JSON.stringify(x?.evidence ?? {}).includes('zombification'); };
  const H = ['+minecraft:hoglin', '+minecraft:hoglin_adult', '+huntable_adult'], Z = [...H, '+zombification_sensor'];
  assert.equal(v('minecraft:hoglin', { NoAI: 1 }, Z), true, 'avant : NORMAL (J02, 3 créatures, vues en jeu)'); assert.equal(v('minecraft:hoglin', { NoAI: 1 }, H), false); assert.equal(v('minecraft:hoglin', { NoAI: 1 }, Z, NETHER), false);
  assert.equal(v('minecraft:hoglin', {}, Z), false, 'se transforme aussi en Java'); assert.equal(v('minecraft:hoglin', { IsImmuneToZombification: 1 }, Z), true); assert.equal(v('minecraft:hoglin', { NoAI: 1 }, [...Z, '-zombification_sensor']), false, 'capteur retiré ensuite');
});

test('R128-100 : chunk `light` dont le jeu n’ajoute rien (mesuré) = conforme ; autre chunk, autre monde, terrain changé : mineur', async () => {
  const { rejoueeSansEffet, jugerGeneration } = await imp('families/terrain.mjs'), m = (g) => mondeJava({ dat: GRAINE(g), chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, () => 'minecraft:stone')]) } } }), src = { edition: 'java', world: await m(7) };
  const un = async (cx, worldId, { blocs = PASS, graine = 7, st = 'light' } = {}) => etat(await rejoueeSansEffet(jugerGeneration('FINISHED', 'java', { tag: { value: { Status: { value: `minecraft:${st}` } } }, tags: null }, 'direct'), { worldId }, src, { edition: 'java', world: await m(graine) }, OW, cx, 2, r(blocs, 'terrain.blocks.direct')));
  assert.equal(await un(-1, 'B03@1.0'), 'PASS', 'avant : MINEUR (WorldSwitch B03, 22 chunks)'); assert.equal(await un(-5, 'B03@1.0'), 'FAIL', 'autre chunk'); assert.equal(await un(-1, 'B01@1.0'), 'FAIL', 'autre monde');
  assert.equal(await un(-1, 'B03@1.0', { blocs: FAIL }), 'FAIL', 'terrain changé'); assert.equal(await un(-1, 'B03@1.0', { graine: 8 }), 'FAIL', 'autre graine'); assert.equal(await un(-1, 'B03@1.0', { st: 'features' }), 'FAIL', 'redécoré');
});

test('R128-101 : santé Bedrock sans `Current` (serveur 1.26.70.3) = valeur de base', async () => {
  const facts = await imp('lib/facts.mjs'), lire = Object.entries(facts).find(([k]) => /^bedrock(Entity|Actor)/i.test(k))[1], a = (o) => lire({ type: 'compound', name: '', value: { identifier: T.str('minecraft:cow'), Attributes: T.lc([T.c({ Name: T.str('minecraft:health'), Base: T.f(10), Max: T.f(10), ...o })]) } });
  assert.equal(a({}).health, 10, 'avant : inconnue'); assert.equal(a({ Current: T.f(4) }).health, 4); assert.equal(a({ Current: T.f(0) }).health, 0);
});

test('R128-102 : lit enregistré occupé et rendu libre à l’aller vers Bedrock = conforme (dit) ; recopié = conforme ; lit libre rendu occupé, tourné ou coupé = écart', async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs'), lit = (occupied, name = 'minecraft:red_bed') => ({ name, props: { facing: 'north', part: 'foot', occupied } });
  const b = (occ, o = {}, name = 'minecraft:bed') => ({ name, states: { direction: 2, head_piece_bit: 0, occupied_bit: occ, ...o } }), v = (s, t) => etatDirect('java', s, t);
  assert.deepEqual(v(lit('true'), b(0)), { ok: true, nonJuge: ['occupied'] }, 'avant : MAJEUR (J01, 126 moitiés de lit)'); assert.equal(v(lit('true'), b(1)).ok, true); assert.equal(v(lit('false'), b(0)).ok, true);
  assert.equal(v(lit('false'), b(1)).ok, false, 'aucun dormeur dans la source'); assert.equal(v(lit('true'), b(0, { direction: 1 })).ok, false); assert.equal(v(lit('true'), b(0, { head_piece_bit: 1 })).ok, false);
  assert.equal(etat(etatDirect('bedrock', { name: 'minecraft:bed', states: { direction: 2, head_piece_bit: 0, occupied_bit: 0 } }, { name: 'minecraft:red_bed', props: { facing: 'north', part: 'foot', occupied: 'true' } })?.ok === false ? r(FAIL, 'x') : r(PASS, 'x')), 'FAIL', 'règle limitée au sens Java → Bedrock');
});

test('R128-103 : échéance de fluide au nom du bloc de sa case = la même sous les deux noms ; au nom de l’autre = coulée figée, perdue', async () => {
  const { jugerTicksRetour, grille } = await imp('families/terrain.mjs');
  const g = (bloc, tick, delai = 30) => { const i = (1 << 8) | (1 << 4) | 1, doc = nbtLE({ currentTick: T.i(10), tickList: T.lc(tick ? [T.c({ blockState: T.c({ name: T.str(`minecraft:${tick}`), states: T.c({ liquid_depth: T.i(2) }) }), time: { type: 'long', value: [0, delai] }, x: T.i(1), y: T.i(1), z: T.i(1) })] : []) });
    return grille('bedrock', mondeBedrock({ chunks: { '0,0,0': { '47:0': sousChunk(0, (k) => (k === i ? `minecraft:${bloc}` : 'minecraft:stone')), 51: doc } } }), OW, 0, 0); };
  const j = async (a, b) => etat(jugerTicksRetour('bedrock', await g(...a), 'bedrock', await g(...b)));
  for (const f of ['lava', 'water']) {
    assert.equal(await j([f, f], [`flowing_${f}`, `flowing_${f}`]), 'PASS', 'avant : perdue (B03, 26 échéances de lave)'); assert.equal(await j([`flowing_${f}`, `flowing_${f}`], [f, f]), 'PASS'); assert.equal(await j([f, f], [f, f]), 'PASS');
    assert.equal(await j([f, f], [`flowing_${f}`, f]), 'FAIL', 'avant : conforme, alors que la coulée est figée en jeu'); assert.equal(await j([f, f], [f, `flowing_${f}`]), 'FAIL'); assert.equal(await j([f, f], [`flowing_${f}`, null]), 'FAIL', 'échéance disparue');
  }
  assert.equal(await j(['lava', 'lava'], ['flowing_water', 'flowing_water']), 'FAIL', 'autre fluide'); assert.equal(await j(['lava', 'lava'], ['flowing_lava', 'flowing_lava', 90]), 'FAIL', 'autre délai');
  assert.equal(await j(['flowing_lava', 'lava'], ['flowing_lava', 'lava']), 'PASS', 'sans effet des deux côtés');
});

test('R128-95 : pack ajouté qui ne fait que rendre au joueur les animaux de l’hôte = fidèle à l’aller ; autre propriétaire, autre commande, ou retour : compté', async () => {
  const { proprietaireRendu, packsRetour, empreintesPacks } = await imp('families/world.mjs'), fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const H = [-173948706, 16384, -2147483648, 1], hex = 'f5a1c0de000040008000000000000001', cmd = (o = H, fin = 'Owner set from entity @s UUID') => `execute as @a at @s run data modify entity @e[type=wolf,nbt={Owner:[I;${o.join(',')}]},distance=..16,limit=1,sort=nearest] ${fin}`;
  const p = (...l) => proprietaireRendu([['a.mcfunction', l.join('\n')]]);
  assert.equal(p('scoreboard players set #t x 0', cmd()), hex); assert.equal(p(cmd(), cmd([1, 2, 3, 4])), null, 'deux propriétaires'); assert.equal(p(cmd(), cmd(H, 'Health set value 1')), null, 'autre donnée');
  assert.equal(p(cmd().replace(',distance=..16,limit=1,sort=nearest', '')), null, 'tous les animaux d’un coup'); assert.equal(p('scoreboard players set #t x 0'), null);
  const src = await mondeBedrock({}), sujet = (await sujetsDe('world', 'bedrock', src)).find((s) => s.locator.key === 'packs_ajoutes' || s.locator.k === 'packs_ajoutes' || JSON.stringify(s.locator).includes('packs_ajoutes')); assert.ok(sujet);
  const juge = async (hote, ...lignes) => { const w = await mondeJava({ level: { singleplayer_uuid: { type: 'intArray', value: hote } } }), d = path.join(w.root, 'datapacks', 'p', 'data'); // monde de test dans son dossier temporaire
    fs.mkdirSync(path.join(d, 'x', 'function'), { recursive: true }); fs.mkdirSync(path.join(d, 'minecraft', 'tags', 'function'), { recursive: true });
    fs.writeFileSync(path.join(d, '..', 'pack.mcmeta'), '{"pack":{}}'); fs.writeFileSync(path.join(d, 'x', 'function', 'tick.mcfunction'), lignes.join('\n')); fs.writeFileSync(path.join(d, 'minecraft', 'tags', 'function', 'tick.json'), '{"values":["x:tick"]}');
    return (await noter('world', [sujet], { source: { edition: 'bedrock', world: src }, direct: await vue('java', w) }))[0].res.value.direct; };
  const ok = await juge(H, cmd()); assert.equal(ok.status, 'PASS', 'avant : MAJEUR'); assert.deepEqual(ok.evidence.packs_admis, ['p']);
  assert.equal((await juge([9, 9, 9, 9], cmd())).status, 'PARTIAL', 'animaux d’un autre joueur que l’hôte'); assert.equal((await juge(H, cmd(), 'give @a diamond')).status, 'PARTIAL', 'une commande de plus');
  assert.equal(packsRetour('{}', JSON.stringify({ p: { effet: 'execute-cible', cibles: ['x'], cibles_touchees: 1, proprietaire_rendu: hex, rend_a_l_hote: true } })).status, 'PARTIAL', 'retour : le vrai propriétaire est connu');
});

test('R128-91 : panneau vide perdu avec son bloc = MAJEUR ; panneau écrit perdu, texte dynamique perdu ou texte remplacé = CRITIQUE', async () => {
  const V = ['', '', '', ''], l = (n, sign, observed = 'no block entity') => ({ sujet: { id: `B01@1.0/block_entity/${n}`, family: 'block_entity', locator: { dim: 'minecraft:overworld', pos: [0, 0, 0] }, expected: { id: 'Sign', sign }, aspects: { sign_text: { direct: 'x', roundtrip: 'x' } } }, row: { id: `B01@1.0/block_entity/${n}`, family: 'block_entity', aspects: { sign_text: { direct: r(FAIL, 'block_entity.sign_text', { observed }), behavior: ne('n'), roundtrip: ne('n') } } } });
  const t = await trier([l('000001', { front: V, back: V }), l('000002', { front: V, back: ['', 'Coffre', '', ''] }), l('000003', { front: V, back: V, dynamique: true }), l('000004', { front: V, back: V }, { front: ['Autre', '', '', ''], back: V })], { monde: 'B01@1.0', edition: 'bedrock' }); assert.equal(t.code, 0, t.sortie);
  assert.deepEqual(Object.fromEntries(Object.entries(t.json.levels.direct).flatMap(([c, b]) => b.items.map((i) => [i.id.slice(-1), c]))), { 1: 'MAJOR', 2: 'CRITICAL', 3: 'CRITICAL', 4: 'CRITICAL' }, 'avant : 1 en CRITIQUE');
});
