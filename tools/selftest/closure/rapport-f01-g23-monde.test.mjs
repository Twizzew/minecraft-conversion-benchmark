// Rapport consolidé F01–F22 / G01–G23 (13/12/2026), suite : monde, terrain, structures, banc de mutations, publication.
// Même principe que rapport-f01-g23.test.mjs : un contre-exemple et un témoin conforme par référence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, view } from './helpers.mjs';
import { prismarine } from '../../lib/nbt.mjs';
import { decodeSubChunk, BedrockWorld } from '../../lib/bedrock/world.mjs';

const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = path.resolve(TOOLS, '..');
const OW = 'minecraft:overworld';

// ── monde ──────────────────────────────────────────────────────────────────────────────────────
const wb = (L) => ({ level: T.c(Object.fromEntries(Object.entries(L).map(([k, v]) => [k, typeof v === 'string' ? T.str(v) : T.i(v)]))), named: new Map() });
test('G13 : réglages plats illisibles — deux textes identiques ne prouvent aucune conformité', async () => {
  const { generateur, generateurRetour, generateurAller } = await import('../../families/world.mjs');
  const g = async (t) => (await generateur('bedrock', wb({ Generator: 2, FlatWorldLayers: t }))).dims[OW];
  const ill = await g('pas du json'), ill2 = await g('{"block_layers":[{"block_name":"minecraft:dirt"}],"biome_id":1}');
  assert.equal(ill.couches, null); assert.equal(ill2.couches, null, 'couche sans hauteur : illisible (avant : hauteur NaN)');
  const v = generateurRetour('bedrock', ill, await g('pas du json')); assert.equal(v.evaluated, false, 'avant : PASS'); assert.equal(v.evidence.texte_identique, true);
  const bon = await g('{"block_layers":[{"block_name":"minecraft:bedrock","count":1}],"biome_id":1}');
  assert.equal(generateurRetour('bedrock', bon, bon).status, 'PASS', 'témoin'); assert.equal(generateurAller('bedrock', bon, ill).evaluated, false);
});
test('G14 : générateur personnalisé du Nether jamais écarté ; définition standard reconnue par dimension', async () => {
  const { enumerate } = await import('../../families/world.mjs');
  const monde = (nether) => ({ level: T.c({}), root: null, dimensions: () => [], playerFiles: () => [], savedData: async (n) => (n === 'world_gen_settings' ? { tag: T.c({ data: T.c({ dimensions: T.c({ 'minecraft:the_nether': nether }) }) }) } : null) });
  const dim = (type, settings, biomes) => T.c({ type: T.str(type), generator: T.c({ type: T.str('minecraft:noise'), settings: T.str(settings), biome_source: T.c(biomes) }) });
  const suj = async (n) => (await enumerate({ source: { edition: 'java', world: monde(n) } })).find((s) => s.locator.key === 'generator' && s.locator.dim === 'minecraft:the_nether');
  const std = await suj(dim('minecraft:the_nether', 'minecraft:nether', { type: T.str('minecraft:multi_noise'), preset: T.str('minecraft:nether') }));
  assert.equal(std.expected.value.standard, true);
  const perso = await suj(dim('minecraft:the_nether', 'minecraft:end', { type: T.str('minecraft:fixed'), biome: T.str('minecraft:plains') }));
  assert.ok(perso, 'avant : aucun sujet (réglages de l’End dans le Nether)'); assert.equal(perso.expected.value.standard, false); assert.equal(perso.aspects.value.roundtrip, 'EQUAL');
});
test('G14 (contrôle Chunker J05) : clé ancienne ignorée par le jeu dans une définition standard = même générateur', async () => {
  const { generateurRetour } = await import('../../families/world.mjs'); const g = (brut, standard) => ({ type: 'noise', standard, brut });
  assert.equal(generateurRetour('java', g('a', true), g('a+seed', true), 'minecraft:the_nether').status, 'PASS'); assert.equal(generateurRetour('java', g('a', true), g('b', false), 'minecraft:the_nether').status, 'FAIL');
});
test('G14 : pack présent mais désactivé = sans effet', async () => {
  const { packsAjoutes } = await import('../../families/world.mjs');
  assert.equal(packsAjoutes(['p'], { p: { effet: 'execute', actif: false } }, 'x').evidence.minor_only, true); assert.equal(packsAjoutes(['p'], { p: { effet: 'execute' } }, 'x').evidence.minor_only, undefined);
});
test('G15 : couches et biome d’un monde plat = deux affirmations', async () => {
  const { generateurAller, generateurBiomeAller } = await import('../../families/world.mjs');
  const c = [{ bloc: 'minecraft:bedrock', hauteur: 1 }]; const j = (biome) => ({ type: 'flat', couches: c, biome }), b = (biome) => ({ type: 'flat', couches: c, biome });
  assert.equal(generateurAller('java', j('minecraft:plains'), b(null)).status, 'PASS'); assert.equal(generateurBiomeAller('java', j('minecraft:plains'), b(null)).evaluated, false, 'avant : PASS global');
  assert.equal(generateurBiomeAller('java', j('minecraft:the_void'), b(1)).status, 'NOT_APPLICABLE', 'incompatibilité ≠ omission');
  assert.equal(generateurBiomeAller('java', j('minecraft:plains'), b(1)).status, 'PASS'); assert.equal(generateurBiomeAller('java', j('minecraft:plains'), b(2)).status, 'FAIL');
});
test('G16 : événement, barre de boss ajoutés = écart ; conteneurs vides = initialisation ; valeur neuve inconnue = non jugée', async () => {
  const { categoriesAjoutees } = await import('../../families/world.mjs');
  const abs = ['custom_boss_events', 'scheduled_events', 'wandering_trader', 'world_border:x:y'];
  const v = (java_only, borders = {}) => categoriesAjoutees(abs, { java_only, borders });
  assert.equal(v({ custom_boss_events: '{"a:b":{"Value":1}}' }).status, 'FAIL', 'avant : aucun contrôle'); assert.equal(v({ scheduled_events: '{"events":[{"Name":"x"}]}' }).status, 'FAIL');
  const n = v({ scheduled_events: '{"events":[]}', wandering_trader: '{"spawn_delay":24000}' }, { 'x:y': '{"size":59999968,"damage_per_block":0.2}' });
  assert.equal(n.status, 'PASS', 'bordure neuve du jeu (mesurée) : initialisation'); assert.equal(n.evidence.not_judged, 1);
  assert.equal(v({}, { 'x:y': '{"size":10}' }).status, 'FAIL', 'vraie bordure ajoutée');
});
test('G17 : chunks forcés et bordure d’une dimension personnalisée lus ; chaque exclusion générique a son lecteur', async () => {
  const { javaWorldFacts } = await import('../../families/world.mjs');
  const w = { level: T.c({}), root: null, dimensions: () => [{ id: OW }, { id: 'x:y' }], savedData: async (n, d) => (d !== 'x:y' ? null : n === 'chunk_tickets' ? { tag: T.c({ data: T.c({ tickets: T.lc([T.c({ type: T.str('minecraft:forced'), chunk_pos: T.ia([3, 4]) })]) }) }) } : n === 'world_border' ? { tag: T.c({ data: T.c({ size: T.d(50) }) }) } : null) };
  const f = await javaWorldFacts(w); assert.deepEqual(f.forced['x:y'], [[3, 4]], 'avant : dimension ignorée'); assert.ok(f.borders['x:y']);
});
test('G18 : ajout de simulation — évitable, indéterminé, aucun', async () => {
  const { simulationAjoutee, ajoutMinimalEstime } = await import('../../families/world.mjs');
  const z = (a, b) => ({ dim: OW, min: [a[0] * 16, a[1] * 16], max: [b[0] * 16 + 15, b[1] * 16 + 15] });
  const douze = Array.from({ length: 12 }, (_, i) => [i * 2, 0]); const borne = ajoutMinimalEstime(douze); assert.equal(borne, 2);
  const zones = [z([0, 0], [4, 0]), ...douze.slice(3).map((c) => z(c, c))];
  const v = simulationAjoutee({ forced: { [OW]: douze } }, { ticking: zones }, 'direct'); assert.equal(v.evaluated, false, 'avant : PASS « inévitable » non démontré'); assert.equal(v.evidence.not_judged, 2);
  assert.equal(simulationAjoutee({ forced: { [OW]: douze } }, { ticking: [z([0, 0], [22, 0])] }, 'direct').status, 'FAIL', 'au-delà d’une solution connue : évitable');
  assert.equal(simulationAjoutee({ forced: { [OW]: douze.slice(0, 3) } }, { ticking: [z([0, 0], [4, 0])] }, 'direct').evidence.evitables, 2);
  assert.equal(simulationAjoutee({ forced: { [OW]: douze.slice(0, 3) } }, { ticking: douze.slice(0, 3).map((c) => z(c, c)) }, 'direct').status, 'PASS');
});

// ── terrain ────────────────────────────────────────────────────────────────────────────────────
const nbtLE = (value) => prismarine.writeUncompressed({ type: 'compound', name: '', value }, 'little');
const palLE = (name, states = {}) => nbtLE({ name: T.str(name), states: T.c(states), version: T.i(18168865) });
const uni = (name, states) => Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), palLE(name, states)]);
const deuxCouches = (a, b) => Buffer.concat([Buffer.from([0x08, 0x02, 0x00, 1, 0, 0, 0]), palLE(a), Buffer.from([0x00, 1, 0, 0, 0]), palLE(b)]);
const monde = (chunks) => { const m = new Map(Object.entries(chunks).map(([k, o]) => [k, new Map([['44', Buffer.from([40])], ...Object.entries(o)])])); const ids = [...m.keys()].map((k) => k.split(',').map(Number));
  return { chunkIds: () => ids.map(([dim, cx, cz]) => ({ dim, cx, cz })), chunkTags: (d, x, z) => m.get(`${d},${x},${z}`) || null, subchunk: (d, x, z, y) => { const b = m.get(`${d},${x},${z}`)?.get(`47:${y}`); return b ? decodeSubChunk(b) : null; }, blockAt: () => null }; };
const jugerTerrain = async (src, cible) => { const t = await import('../../families/terrain.mjs'); const s = (await t.enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk); return t.evaluate(s, { _terrainSource: { edition: 'bedrock', world: src }, direct: null, roundtrip: view('bedrock', cible) }); };
const tick = (bloc, etat, n = 1) => nbtLE({ currentTick: T.i(0), tickList: T.lc(Array.from({ length: n }, () => T.c({ blockState: T.c({ name: T.str(bloc), states: T.c({ v: T.i(etat) }) }), time: { type: 'long', value: [0, 10] }, x: T.i(1), y: T.i(2), z: T.i(3) }))) });
test('V1 : chunk absent — pas de mise à jour « perdue » quand la source n’en avait aucune', async () => {
  const sans = { '0,0,0': { '47:0': uni('minecraft:stone') } }, avec = { '0,0,0': { '47:0': uni('minecraft:stone'), 51: tick('minecraft:anvil', 0) } }, ailleurs = monde({ '0,9,9': { '47:0': uni('minecraft:stone') } });
  const a = await jugerTerrain(monde(sans), ailleurs); assert.equal(a.ticks.roundtrip.evaluated, false, 'avant : FAIL'); assert.equal(a.blocks.roundtrip.status, 'FAIL', 'la perte du chunk reste comptée');
  assert.equal((await jugerTerrain(monde(avec), ailleurs)).ticks.roundtrip.status, 'FAIL', 'témoin : vraie mise à jour perdue');
});
test('F22 : la mesure sur les enclumes ne vaut pas pour un fluide ou la redstone', async () => {
  const j = async (bloc, a, b, n = 1) => (await jugerTerrain(monde({ '0,0,0': { '47:0': uni('minecraft:stone'), 51: tick(bloc, a) } }), monde({ '0,0,0': { '47:0': uni('minecraft:stone'), 51: tick(bloc, b, n) } }))).ticks.roundtrip;
  assert.equal((await j('minecraft:anvil', 1, 2)).status, 'PASS'); assert.equal((await j('minecraft:flowing_water', 1, 2)).evaluated, false, 'avant : PASS');
  assert.equal((await j('minecraft:unpowered_repeater', 1, 1, 2)).evaluated, false, 'doublon : effet non mesuré hors enclume'); assert.equal((await j('minecraft:unpowered_repeater', 1, 1)).status, 'PASS');
});
test('G11 : l’eau (couche 1) est jugée à part de l’état du bloc', async () => {
  const v = await jugerTerrain(monde({ '0,0,0': { '47:0': deuxCouches('minecraft:oak_stairs', 'minecraft:water') } }), monde({ '0,0,0': { '47:0': uni('minecraft:oak_stairs') } }));
  assert.equal(v.states.roundtrip.status, 'PASS', 'avant : eau perdue comptée comme état faux'); assert.equal(v.water.roundtrip.status, 'FAIL'); assert.equal(v.water.roundtrip.evidence.judged, 4096);
});
test('F18 : une différence de biome prouvée survit à une valeur inconnue de la même cellule', async () => {
  // Data3D : 512 octets de hauteurs, puis par pile : en-tête (bits<<1), mots, taille de palette, palette
  const pile = (f, pal) => { const b = Buffer.alloc(1 + 4096 / 16 * 4); b[0] = 2 << 1; for (let i = 0; i < 4096; i++) { const o = 1 + Math.floor(i / 16) * 4; b.writeUInt32LE((b.readUInt32LE(o) | (f(i) << ((i % 16) * 2))) >>> 0, o); } const p = Buffer.alloc(4 + pal.length * 4); p.writeInt32LE(pal.length, 0); pal.forEach((x, k) => p.writeInt32LE(x, 4 + k * 4)); return Buffer.concat([b, p]); };
  const d3 = (p) => Buffer.concat([Buffer.alloc(512), p]);
  const src = monde({ '0,0,0': { '47:0': uni('minecraft:stone'), 43: d3(pile(() => 0, [1])) } });
  // cellule 0 : position 0 = autre biome (certain), position 1 = indice hors palette (inconnu)
  const cible = monde({ '0,0,0': { '47:0': uni('minecraft:stone'), 43: d3(pile((i) => (i === 0 ? 1 : i === 1 ? 3 : 0), [1, 2])) } });
  const v = (await jugerTerrain(src, cible)).biomes.roundtrip; assert.ok(['FAIL', 'PARTIAL'].includes(v.status), 'avant : PASS, cellule « non jugée »'); assert.ok(v.evidence.wrong >= 1);
  const inconnu = (await jugerTerrain(src, monde({ '0,0,0': { '47:0': uni('minecraft:stone'), 43: d3(pile((i) => (i === 1 ? 3 : 0), [1, 2])) } }))).biomes.roundtrip; assert.equal(inconnu.status, 'PASS'); assert.ok(inconnu.evidence.not_judged >= 1);
});
test('V2 : format dont le plantage est mesuré = incident critique explicite', async () => {
  const w = new BedrockWorld('x'); const sept = Buffer.from([8, 1, 7 << 1, 0, 0, 0, 0]);
  w.chunkKeys.set('0,0,0', new Map([['47:0', uni('minecraft:stone')]])); assert.equal(w.formatsPlantage().length, 0); w._plantage = null; w.chunkKeys.get('0,0,0').set('47:1', sept); assert.equal(w.formatsPlantage().length, 1);
  const { evaluate } = await import('../../families/world.mjs');
  const v = (await evaluate({ locator: { key: 'formats_plantage' }, aspects: { crash: {} } }, { direct: view('bedrock', w), roundtrip: null })).crash.direct; assert.equal(v.status, 'FAIL'); assert.match(v.evidence.incident, /plantage/);
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8')); assert.equal(t.aspects.find((a) => new RegExp(a.match).test('world.crash')).class, 'CRITICAL');
});

// ── structures ─────────────────────────────────────────────────────────────────────────────────
test('F21 : tolérance d’un bloc non mesurée — ni excuse ni accusation, volume compté', async () => {
  const { couvertureToleree: c } = await import('../../families/structure.mjs');
  const bb = [0, 0, 0, 3, 3, 3]; const un = (z) => c([{ bb, zones: z ? [z] : [] }], 'x');
  assert.equal(un(bb).status, 'PASS'); assert.equal(un(bb).evidence.judged, 64);
  const noyau = un([1, 1, 1, 2, 2, 2]); assert.equal(noyau.evaluated, false, 'avant : PASS alors que 87,5 % du volume manque'); assert.equal(noyau.evidence.not_judged, 56);
  assert.equal(un([0, 0, 0, 3, 1, 3]).status, 'PARTIAL', 'deux couches manquantes : une est certaine'); assert.equal(un(null).status, 'FAIL');
  assert.equal(c([{ bb: [0, 0, 0, 15, 1, 15], zones: [] }], 'x').status, 'FAIL', 'pièce fine jugée sur tout son volume (avant : un point)');
});

// ── banc de mutations ──────────────────────────────────────────────────────────────────────────
test('G21, G22 : baisse du compteur signalée ; cible introuvable jamais détectée ; mutation globale filtrée par aspect', async () => {
  const { comparer, preuveAuPoint } = await import('../../banc-mutations/justesse.mjs'); const V = (s, n) => ({ evaluated: true, status: s, evidence: n === undefined ? {} : { differing_count: n } });
  const un = (a, b, vises, asp = null) => comparer(new Map([['s1|x|direct', a]]), new Map([['s1|x|direct', b]]), ['direct'], vises, new Set(['s1']), asp, null, null, { aggravation: true }); // (R117) obligation qui admet l'aggravation
  // 13/12/2026 (banc complet) : perte mineure devenue grave = aggravation ; sujet de chunk = cible seulement si la preuve cite le point muté
  const G = (ev) => ({ evaluated: true, status: 'FAIL', evidence: ev });
  assert.equal(un(G({ observed: 'full', minor_only: true }), G({ observed: 'features' }), new Set(['s1'])).detect.length, 1);
  assert.equal(un(G({ observed: 'features' }), G({ observed: 'full', minor_only: true }), new Set(['s1'])).ameliorations.length, 1);
  const T = { evaluated: true, status: 'PARTIAL', evidence: { judged: 9, wrong: 1, sample: ['0 99 0 a -> b'] } }, P = { evaluated: true, status: 'PASS', evidence: { judged: 9, wrong: 0 } };
  const chunk = (cible) => comparer(new Map([['s1|blocks|direct', P]]), new Map([['s1|blocks|direct', T]]), ['direct'], new Set(['s1']), new Set(['s1']), null, (_, v) => preuveAuPoint(v, cible));
  assert.equal(chunk({ pos: [0, 99, 0] }).detect.length, 1); assert.equal(chunk({ pos: [0, 96, 0], sous_chunk: [0, 6, 0] }).detect.length, 1);
  assert.equal(chunk({ pos: [9, 99, 9] }).detect.length, 0); assert.equal(chunk({ pos: [9, 99, 9] }).horsCible.length, 1);
  const baisse = un(V('PARTIAL', 2), V('PARTIAL', 1), new Set(['s1'])); assert.deepEqual([baisse.ameliorations.length, baisse.preuves.length], [1, 0], 'avant : preuve seule');
  const perdu = un(V('PASS'), V('FAIL'), null); assert.equal(perdu.introuvable, true); assert.equal(perdu.detect.length, 0, 'avant : détection'); assert.equal(perdu.horsCible.length, 1);
  assert.equal(un(V('PASS'), V('FAIL'), 'global').detect.length, 1); assert.equal(un(V('PASS'), V('FAIL'), 'global', new Set(['y'])).detect.length, 0, 'filtre d’aspect actif');
  const { MUTATIONS } = await import('../../banc-mutations/mutations.mjs'); assert.equal(new Set(MUTATIONS.map((m) => m.id)).size, MUTATIONS.length);
  assert.ok(MUTATIONS.every((m) => ['detectee', 'non-evaluee', 'sans-ecart', 'cible-introuvable'].includes(m.attendu)));
});

// ── publication ────────────────────────────────────────────────────────────────────────────────
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const notationSynthetique = (dir, falsifier = () => {}) => {
  fs.mkdirSync(dir, { recursive: true });
  const fx = path.join(dir, 'fx.jsonl.gz'); const sujets = [{ id: 'B01@1.0/world/000001', family: 'world', locator: { key: 'seed' }, expected: { value: '1' }, aspects: { value: { direct: 'x', roundtrip: 'x' } } }];
  const texte = Buffer.from([{ world: 'B01@1.0', source_edition: 'bedrock', java_reference: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' } }, ...sujets].map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(fx, zlib.gzipSync(texte));
  const rows = [{ id: sujets[0].id, family: 'world', aspects: { value: { direct: { evaluated: true, status: 'FAIL', rule: 'world.seed' }, behavior: { evaluated: false, reason: 'n' }, roundtrip: { evaluated: true, status: 'PASS', rule: 'x' } } } }];
  const res = zlib.gzipSync(rows.map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(path.join(dir, 'results.jsonl.gz'), res);
  const c = (o) => ({ PASS: 0, ADAPTED: 0, PARTIAL: 0, FAIL: 0, UNSUPPORTED: 0, NOT_APPLICABLE: 0, ...o });
  const s = { world: 'B01@1.0', converter: 'x', direct_run: 'B01_aller', roundtrip_run: 'B01_retour', families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(res), subjects: 1 }, fixtures: { file: path.relative(REPO, fx).replace(/\\/g, '/'), file_sha256: sha(fs.readFileSync(fx)), content_sha256: sha(texte) },
    editions_detectees: { direct: 'java', roundtrip: 'bedrock' }, java_oracle: { authenticated: true, problems: [], reports: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c' }, game: { jar_sha256: 'j', manifest_sha256: 'm', classpath_sha256: 'p', library_problems: [], environnement: 'e' }, mondes_normalises: { direct: 'e' } }, // (R115-10)
    grading: { mode: 'dev' }, couverture_interne: Object.fromEntries(['direct', 'roundtrip'].map((l) => [`world.value.${l}`, { juges: 0, non_juges: 0, sujets: 1, sujets_non_evalues: 0, sujets_non_applicables: 0 }])),
    summary: [{ family: 'world', aspect: 'value', level: 'direct', counts: c({ FAIL: 1 }), not_evaluated: 0 }, { family: 'world', aspect: 'value', level: 'behavior', counts: c({}), not_evaluated: 1 }, { family: 'world', aspect: 'value', level: 'roundtrip', counts: c({ PASS: 1 }), not_evaluated: 0 }] };
  falsifier(s, dir); fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(s));
};
test('F02, V3 : le tri authentifie les octets lus et recompte — résumé retouché, résultats remplacés : refusés', async () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-tri-')); const { verifierNotation } = await import('../../lib/verif-notation.mjs');
  const cas = (nom, f) => { const d = path.join(racine, nom); notationSynthetique(d, f); return { d, v: verifierNotation(d, { registre: path.join(d, 'fx.jsonl.gz') }) }; };
  const bon = cas('bon'); assert.deepEqual(bon.v.problemes, []); assert.equal(bon.v.empreintes.results_sha256, sha(fs.readFileSync(path.join(bon.d, 'results.jsonl.gz'))));
  assert.match(cas('compteur', (s) => { s.summary[0].counts.FAIL = 0; s.summary[0].counts.PASS = 1; }).v.problemes.join(), /compteurs du résumé ≠ résultats/, 'avant : empreintes déclarées recopiées');
  assert.match(cas('octets', (s, d) => fs.writeFileSync(path.join(d, 'results.jsonl.gz'), zlib.gzipSync('{"id":"z","family":"world","aspects":{}}\n'))).v.problemes.join(), /empreinte réelle différente/);
  assert.match(cas('monde', (s) => { s.world = 'B02@1.0'; }).v.problemes.join(), /registre du monde B01@1.0, notation du monde B02@1.0/);
  // R115-10 : identité Java observée ≠ référence du registre — refusée même avec authenticated: true ; un manifeste réécrit, octets identiques, n'est pas un écart
  assert.match(cas('bibliotheques', (s) => { s.java_oracle.game.classpath_sha256 = 'autre'; }).v.problemes.join(), /classpath used is autre/);
  assert.match(cas('rapport', (s) => { s.java_oracle.reports.blocks_json_sha256 = 'autre'; }).v.problemes.join(), /blocks\.json used is autre/);
  assert.match(cas('cache', (s) => { s.java_oracle.mondes_normalises.direct = 'vieux'; }).v.problemes.join(), /normalisé par un autre environnement/);
  const p = spawnSync(process.execPath, [path.join(TOOLS, 'results', 'impact-report.mjs'), cas('cli', (s) => { s.summary[0].counts.FAIL = 5; }).d], { encoding: 'utf8' }); assert.equal(p.status, 2); assert.match(p.stderr, /TRI REFUSÉ/);
  fs.rmSync(racine, { recursive: true, force: true });
});
test('F17 : intersection d’assertions ≠ intersection d’unités', async () => {
  const { comparabilite } = await import('../../lib/couverture.mjs');
  const s = (j, n = 0) => new Map([['a|blocks', { fam: 'terrain.blocks', j, n }]]);
  assert.match(comparabilite([s(1000), s(50, 950)])['terrain.blocks'].etat, /INDÉTERMINÉE/, 'avant : « périmètre commun »');
  assert.match(comparabilite([s(1000), s(1000)])['terrain.blocks'].etat, /NON DÉMONTRÉE/, 'R115-03 : mêmes nombres, unités non identifiées (l’attente « établie » était fausse)');
  assert.equal(comparabilite([s(null), s(null)])['terrain.blocks'].etat, 'assertions entières');
});
test('Règle 178 : le comparatif prend le périmètre du gel authentifié, sans colonne oubliée ni ajoutée', async () => {
  const { perimetreDuGel } = await import('../../lib/perimetre.mjs'); const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-per-')), f = path.join(d, 'g.json');
  const cols = ['a', 'b', 'c'].map((x) => ({ nom: x, runs: `03-conversions-${x}` })), mondes = ['J01', 'B01', 'R01']; const lu = (g, ok = true) => { const t = JSON.stringify(g); fs.writeFileSync(f, t); return perimetreDuGel(f, cols, mondes, ok ? { [crypto.createHash('sha256').update(t).digest('hex')]: 'x' } : {}); };
  const g = { sorties: { c: [], a: [] }, fixtures: [{ world: 'B01@1.0' }, { world: 'J01@2.0' }] };
  const p = lu(g); assert.deepEqual([p.colonnes.map((c) => c.nom), p.mondes], [['c', 'a'], ['J01', 'B01']]); assert.ok(p.gel);
  const faux = lu(g, false); assert.equal(faux.gel, null, 'gel non inscrit : ignoré'); assert.equal(faux.colonnes.length, 3); assert.equal(perimetreDuGel(path.join(d, 'absent'), cols, mondes, {}).mondes.length, 3);
  assert.throws(() => lu({ ...g, sorties: { a: [], z: [] } }), /non couvert.*z/); assert.throws(() => lu({ ...g, fixtures: [{ world: 'J09@1.0' }] }), /non couvert.*J09/);
  fs.rmSync(d, { recursive: true, force: true });
});
test('F20 : valeur nulle Java perdue — technique seulement si l’absence est prouvée équivalente', () => {
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8')); const j = t.zero_lost_proven.java;
  assert.match('minecraft:creeper', new RegExp(j.powered)); assert.doesNotMatch('minecraft:bell', new RegExp(j.powered)); assert.equal(j.Fuse, undefined); assert.equal(j.Silent, undefined, 'non relevé : classe ordinaire'); // (R122e-B2 : `Invulnerable`, témoin d'origine, est relevé pour vache et coussin — bytecode ET serveur 26.3 — témoin remplacé par `Silent`)
  assert.doesNotMatch('minecraft:zombie', new RegExp(j.Invulnerable), 'R122e-B2 : seulement les types mesurés');
});
test('F01 : registre canonique routé et contrôlé ; F03 : édition détectée imposée', async () => {
  const { registreRoute, fixtureFile, registreDeBase } = await import('../../lib/fixtures-io.mjs');
  assert.equal(registreRoute('INCONNU@1.0'), null); assert.equal(fixtureFile('INCONNU@1.0'), registreDeBase('INCONNU@1.0'));
  for (const m of ['B01@1.0', 'J04@2.0']) { const x = registreRoute(m); if (!x) continue; assert.equal(fixtureFile(m), path.join(REPO, x.file)); }
  const ev = fs.readFileSync(path.join(TOOLS, 'oracles', 'evaluate.mjs'), 'utf8'); assert.match(ev, /dOut\.edition !== autre/); assert.ok(ev.indexOf('dOut.edition !== autre') < ev.indexOf('for (const f of FAMILIES)'), 'contrôle avant toute notation');
});
