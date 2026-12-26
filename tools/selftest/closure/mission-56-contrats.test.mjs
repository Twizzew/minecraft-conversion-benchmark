// Mission du 13/12/2026 (56 constats r114) — TESTS DE CONTRAT, paramétrés par état d'observation et par jambe.
// Un contrat = un invariant commun à plusieurs familles ; chaque cas porte la référence du constat qu'il reproduit, avec son témoin
// valide. Les résultats attendus sont fixés ici, à la main, d'après le contrat (jamais recopiés d'une sortie du code testé).
//   O  observation : lecture impossible ≠ absence prouvée ≠ ensemble vide prouvé
//   C  composition : une perte prouvée survit à une inconnue indépendante ; une jambe ne dépend pas de l'autre
//   P  provenance / publication : ensemble exact des assertions, rattachement au gel, couverture cohérente
//   M  métrologie : détection par différence témoin / mutant, au point et sur la jambe visés
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T, view } from './helpers.mjs';
import { prismarine } from '../../lib/nbt.mjs';
import { BedrockWorld } from '../../lib/bedrock/world.mjs';
import { TargetView } from '../../oracles/target.mjs';

const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = path.resolve(TOOLS, '..');
const OW = 'minecraft:overworld';
const st = (v) => (!v ? 'absent' : v.evaluated ? v.status : 'NE');
const ferme = () => new TargetView({ edition: 'none', world: null, opens: false });

// ── mondes synthétiques ──────────────────────────────────────────────────────────────────────────
const nbtLE = (value) => prismarine.writeUncompressed({ type: 'compound', name: '', value }, 'little');
const palLE = (name) => nbtLE({ name: T.str(name), states: T.c({}), version: T.i(18168865) });
const uni = (name) => Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), palLE(name)]);
const ILLISIBLE = Buffer.from([0x0a, 0x00, 0x00, 0x08, 0x05]); // composé NBT tronqué
const VERSION = Buffer.from([40]);
/** BedrockWorld réel : chunks { "dim,cx,cz": { tag: Buffer } }, acteurs { uid: Buffer } listés par chunk, enregistrements nommés. */
function bedrock({ chunks = {}, actors = {}, digp = {}, named = {} } = {}) {
  const w = new BedrockWorld('x');
  for (const [k, o] of Object.entries(chunks)) w.chunkKeys.set(k, new Map(Object.entries(o)));
  for (const [u, b] of Object.entries(actors)) w.actors.set(u, b);
  for (const [k, l] of Object.entries(digp)) w.digp.set(k, Buffer.concat(l.map((u) => Buffer.from(u, 'hex'))));
  for (const [k, b] of Object.entries(named)) w.named.set(k, b);
  return w;
}
const be = (o) => nbtLE(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? T.str(v) : v && typeof v === 'object' ? v : T.i(v)])));
const acteur = (id, pos, uid) => nbtLE({ identifier: T.str(id), Pos: T.lf(pos), UniqueID: { type: 'long', value: [0, uid] } });

// ═════════════════════════════ P — publication ═════════════════════════════
test('Q01 (P) : ensemble EXACT des assertions — omission, ajout, niveau, verdict mal formé refusés ; témoin accepté', async () => {
  const { assertionsAttendues } = await import('../../lib/verif-notation.mjs');
  const V = (s = 'PASS') => ({ evaluated: true, status: s, rule: 'x' });
  const sujets = [{ id: 'a', family: 'entity', aspects: { identity: {}, position: {} } }, { id: 'b', family: 'entity', aspects: { identity: {} } }];
  const ligne = (id, asp) => ({ id, family: 'entity', aspects: Object.fromEntries(asp.map((a) => [a, { direct: V('FAIL'), behavior: { evaluated: false, status: null, reason: 'n' }, roundtrip: V() }])) });
  const temoin = [ligne('a', ['identity', 'position']), ligne('b', ['identity'])];
  assert.deepEqual(assertionsAttendues(temoin, sujets), []);
  const cas = {
    'assertion en échec retirée (Chunker B01, 23 → 22)': (r) => { delete r[0].aspects.identity; },
    'aspect inconnu': (r) => { r[1].aspects.extra = r[1].aspects.identity; },
    'niveau absent': (r) => { delete r[0].aspects.position.roundtrip; },
    'niveau inconnu': (r) => { r[0].aspects.position.autre = V(); },
    'statut invalide': (r) => { r[0].aspects.position.direct = { evaluated: true, status: 'OK', rule: 'x' }; },
    'non évalué sans raison': (r) => { r[0].aspects.position.behavior = { evaluated: false, status: null }; },
    'mauvaise famille': (r) => { r[1].family = 'block'; },
    'couverture incohérente (Q02)': (r) => { r[1].aspects.identity.direct = { ...V('PARTIAL'), evidence: { judged: 2, wrong: 3 } }; },
  };
  for (const [nom, f] of Object.entries(cas)) { const r = JSON.parse(JSON.stringify(temoin)); f(r); assert.ok(assertionsAttendues(r, sujets).length, nom); }
});

test('Q02 (P) : preuves de couverture — entiers positifs, alias concordants, écarts ≤ unités jugées', async () => {
  const { incoherences, unitesDe } = await import('../../lib/couverture.mjs');
  const e = (evidence) => ({ evaluated: true, status: 'PARTIAL', evidence });
  assert.deepEqual(incoherences(e({ judged: 10, not_judged: 2, wrong: 3 })), []);
  for (const ev of [{ judged: -1 }, { judged: 1.5 }, { judged: 4, compares: 5 }, { not_judged: 2, not_compared_count: 3 }, { judged: 2, wrong: 3 }, { compares: 1, ecarts_count: 2 }, { proprietes_non_jugees: { facing: -2 } }]) assert.ok(incoherences(e(ev)).length, JSON.stringify(ev));
  assert.deepEqual(unitesDe(e({ compares: 3, unproven_in_target: ['a', 'b'], sans_porteur_count: 4 })), { juges: 3, non: 2, incompatibles: 4 }, 'une seule lecture des unités pour le résumé, le recomptage et le comparatif');
});

test('Q03 (P) : rattachement au gel — chaque référence officielle relue et authentifiée ; contradiction = refus', async () => {
  const { verifierRattachement } = await import('../../lib/verif-notation.mjs');
  const gel = JSON.parse(fs.readFileSync(path.join(REPO, 'reports', 'freeze', 'FREEZE-r114.json'), 'utf8'));
  const sorties = fs.readFileSync(path.join(REPO, 'reports', 'freeze', 'OUTPUTS-r114-chunker-1.21.0.sha256'), 'utf8');
  const hash = (run) => new RegExp(`^([0-9a-f]{64})\\s+${run}\\s`, 'm').exec(sorties)[1];
  const sha = (f) => (await_sha(f));
  const fx = gel.fixtures.find((x) => x.world === 'B01@1.0');
  const nominal = () => ({ world: 'B01@1.0', direct_run: 'B01_aller', roundtrip_run: 'B01_retour', direct_output_sha256: hash('B01_aller'), roundtrip_output_sha256: hash('B01_retour'), families: 'toutes',
    fixtures: { content_sha256: fx.content_sha256 }, scorer: { files: { ...gel.verificateur.fichiers } }, ruleset: { fingerprint: gel.regles.fingerprint }, editions_detectees: { direct: 'java', roundtrip: 'bedrock' },
    // (R115-10) identité OBSERVÉE : avant, « authenticated: true » suffisait
    java_oracle: { authenticated: true, problems: [], reports: { ...gel.references.java_reports }, game: { jar_sha256: gel.references.java_game.jar_sha256, manifest_sha256: gel.references.java_game.manifest_sha256, classpath_sha256: 'c', library_problems: [], environnement: 'e' }, mondes_normalises: { direct: 'e' } },
    grading: { mode: 'official', freeze: [{ file: 'reports/freeze/FREEZE-r114.json', sha256: sha('reports/freeze/FREEZE-r114.json') }], fixtures_content_expected: fx.content_sha256, java_game_expected: gel.references.java_game, outputs: [{ file: 'reports/freeze/OUTPUTS-r114-chunker-1.21.0.sha256', sha256: sha('reports/freeze/OUTPUTS-r114-chunker-1.21.0.sha256') }] } });
  assert.deepEqual(verifierRattachement(nominal(), { convertisseur: 'chunker-1.21.0' }), [], 'cellule nominale');
  assert.deepEqual(verifierRattachement({ grading: { mode: 'dev' } }), [], 'développement : non officiel, accepté comme tel');
  const cas = {
    'gel cité remplacé': (s) => { s.grading.freeze[0].sha256 = '0'.repeat(64); },
    'gel non officiel': (s) => { s.grading.freeze = [{ file: 'reports/freeze/FREEZE-v1.2.json', sha256: sha('reports/freeze/FREEZE-v1.2.json') }]; },
    'registre attendu modifié': (s) => { s.grading.fixtures_content_expected = 'f'.repeat(64); },
    'jeu Java modifié': (s) => { s.grading.java_game_expected = { ...s.grading.java_game_expected, jar_sha256: '1'.repeat(64) }; },
    'registre de sorties retiré': (s) => { delete s.grading.outputs; },
    'sortie notée hors registre': (s) => { s.direct_output_sha256 = '2'.repeat(64); },
    'sorties d’un autre convertisseur': (s) => { s.grading.outputs = [{ file: 'reports/freeze/OUTPUTS-r114-umt-1.5.10.sha256', sha256: sha('reports/freeze/OUTPUTS-r114-umt-1.5.10.sha256') }]; },
    'vérificateur hors gel': (s) => { s.scorer.files['tools/families/block.mjs'] = '3'.repeat(64); },
    'oracle Java non authentifié': (s) => { s.java_oracle.authenticated = false; },
    'R115-10 jar observé ≠ gel, drapeau vrai': (s) => { s.java_oracle.game.jar_sha256 = '4'.repeat(64); },
    'R115-10 manifeste observé ≠ gel (seule référence des bibliothèques)': (s) => { s.java_oracle.game.manifest_sha256 = '5'.repeat(64); },
    'R115-10 rapport observé ≠ gel': (s) => { s.java_oracle.reports.commands_json_sha256 = '6'.repeat(64); },
    'R115-10 bibliothèque non conforme': (s) => { s.java_oracle.game.library_problems = ['datafixerupper: SHA-1 differs']; },
    'R115-10 identité observée absente': (s) => { delete s.java_oracle.game; },
    'R115-10 contrôle des bibliothèques absent': (s) => { delete s.java_oracle.game.library_problems; },
    'R115-10 monde normalisé par un autre environnement': (s) => { s.java_oracle.mondes_normalises.direct = 'autre'; },
    'R115-10 normalisation non enregistrée': (s) => { s.java_oracle.mondes_normalises = {}; },
    'mode inconnu': (s) => { s.grading.mode = 'officiel'; },
    'développement qui cite un gel': (s) => { s.grading.mode = 'dev'; },
  };
  for (const [nom, f] of Object.entries(cas)) { const s = nominal(); f(s); assert.ok(verifierRattachement(s, { convertisseur: 'chunker-1.21.0' }).length, nom); }
});
import crypto from 'node:crypto';
function await_sha(rel) { return crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, rel))).digest('hex'); }

// R115-03 (14/12) : l'attente « 100 jugées, 0 non jugée de part et d'autre = établie » était elle-même fausse — deux sorties qui perdent chacune une moitié
// différente d'un chunk affichent ces nombres. Seule l'identité des unités établit la comparaison.
test('X01 (P) : mêmes NOMBRES d’unités jugées ≠ mêmes unités — comparabilité établie seulement sur des ensembles identifiés', async () => {
  const { comparabilite } = await import('../../lib/couverture.mjs'); const { unites } = await import('../../lib/unites.mjs');
  const s = (j, n, u = null) => new Map([['a|blocks', { fam: 'terrain.blocks', j, n, u }]]);
  assert.match(comparabilite([s(50, 50), s(50, 50)])['terrain.blocks'].etat, /NON DÉMONTRÉE/, 'avant : « établie » (deux moitiés peut-être disjointes)');
  assert.match(comparabilite([s(100, 0), s(100, 0)])['terrain.blocks'].etat, /NON DÉMONTRÉE/, 'nombres pleins sans identité');
  assert.match(comparabilite([s(100, 0, unites('c', 100)), s(100, 0, unites('c', 100))])['terrain.blocks'].etat, /^établie/);
  assert.match(comparabilite([s(100, 0, unites('c', 100)), s(50, 50, unites('c', 100, Array.from({ length: 50 }, (_, i) => i)))])['terrain.blocks'].etat, /INDÉTERMINÉE/);
});

// ═════════════════════════════ M — banc de mutations ═════════════════════════════
test('Q04 (M) : détection par DIFFÉRENCE au point visé — erreur préexistante au point + nouvelle ailleurs ≠ détection', async () => {
  const { comparer, changementAuPoint, auPoint } = await import('../../banc-mutations/justesse.mjs');
  const cible = { pos: [0, 99, 0] };
  const V = (status, wrong, sample) => ({ evaluated: true, status, evidence: { judged: 100, wrong, ...(sample ? { sample } : {}) } });
  const banc = (a, b) => comparer(new Map([['s|blocks|direct', a]]), new Map([['s|blocks|direct', b]]), ['direct'], new Set(['s']), new Set(['s']), null, (_, v, pa) => auPoint(changementAuPoint(pa, v, cible)));
  const avant = V('PARTIAL', 1, ['0 99 0 stone -> dirt']);
  // contre-exemple de l'audit : l'erreur du point existait déjà, la nouvelle est ailleurs
  const ailleurs = banc(avant, V('PARTIAL', 2, ['0 99 0 stone -> dirt', '9 9 9 stone -> air']));
  assert.equal(ailleurs.detect.length, 0, 'avant : détectée sur la cible'); assert.equal(ailleurs.horsCible.length, 1);
  // R115-06 (attente corrigée) : la position était DÉJÀ fausse au témoin, la perte nouvelle est ailleurs — une erreur devenue autre n'est pas une perte de plus
  assert.equal(banc(avant, V('PARTIAL', 2, ['0 99 0 stone -> air', '1 1 1 a -> b'])).detect.length, 0);
  assert.equal(banc(V('PARTIAL', 1, ['1 1 1 a -> b']), V('PARTIAL', 2, ['0 99 0 stone -> air', '1 1 1 a -> b'])).detect.length, 1, 'vraie perte nouvelle au point');
  assert.equal(banc(V('PASS', 0), V('PARTIAL', 1, ['0 99 0 stone -> air'])).detect.length, 1, 'témoin conforme → erreur au point');
  // échantillon tronqué : ce qui se passe au point n'est pas montré → indéterminé, jamais une détection
  const tronque = banc(V('PARTIAL', 7, ['1 1 1 a', '2 2 2 a', '3 3 3 a', '4 4 4 a', '5 5 5 a']), V('PARTIAL', 8, ['1 1 1 a', '2 2 2 a', '3 3 3 a', '4 4 4 a', '5 5 5 a']));
  assert.equal(tronque.detect.length, 0); assert.equal(tronque.indeterminees.length, 1);
});

test('L08 (M) : ampleur sur compteurs exhaustifs, unité par unité — four PARTIAL→PARTIAL 1→2 = aggravation', async () => {
  const { comparer, evolution, ampleur } = await import('../../banc-mutations/justesse.mjs');
  const F = (n, lost, changed) => ({ evaluated: true, status: 'PARTIAL', evidence: { differing_keys: [...lost, ...changed], differing_count: n, lost, changed } });
  const un = (a, b, ob = { aggravation: true }) => comparer(new Map([['s|data|direct', a]]), new Map([['s|data|direct', b]]), ['direct'], new Set(['s']), new Set(['s']), null, null, null, ob); // (R117) obligation qui admet l'aggravation
  assert.equal(un(F(1, ['BurnTime'], []), F(2, ['BurnTime'], ['CookTime'])).detect.length, 1, 'avant : « preuve seule » (listes lost/changed)');
  assert.equal(un(F(1, ['BurnTime'], []), F(2, ['BurnTime'], ['CookTime']), {}).detect.length, 0, 'R117 : sans obligation qui l’admet, l’aggravation n’est pas créditée');
  assert.equal(un(F(2, ['BurnTime'], ['CookTime']), F(1, ['BurnTime'], [])).ameliorations.length, 1);
  const X = (ev) => ({ evaluated: true, status: 'PARTIAL', evidence: ev });
  assert.equal(evolution(X({ wrong: 2, added: 1 }), X({ wrong: 1, added: 3 })), 'preuve', 'sens contraires dans deux unités : non conclu (jamais une somme)');
  assert.equal(ampleur(X({ ecarts: [1, 2] })), null, 'liste sans compteur : inconnue');
});

// ═════════════════════════════ O — observation ═════════════════════════════
// Une matrice : pour chaque contrôle d'AJOUTS, le même monde de sortie en trois états — rien de plus (lu), un enregistrement illisible,
// un ajout lisible + un illisible. Attendu, d'après le contrat : PASS / NE / FAIL.
const AJOUTS = {
  'F03 entity_extra': async (etat) => {
    const { evaluate } = await import('../../families/entity_extra.mjs');
    const actors = { '0000000000000001': etat === 'lu' ? acteur('minecraft:pig', [1, 70, 1], 1) : ILLISIBLE }; const digp = { '0,0,0': ['0000000000000001'] };
    if (etat === 'ajout+illisible') { actors['0000000000000002'] = acteur('minecraft:cow', [5, 70, 5], 2); digp['0,0,0'].push('0000000000000002'); }
    const s = { locator: { dim: OW }, expected: { dim: OW }, aspects: { extra: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
    const src = [{ id: 'p', locator: { dim: OW, pos: [1, 70, 1] }, expected: { id: 'minecraft:pig', targets: ['minecraft:pig'] } }];
    const v = view('bedrock', bedrock({ actors, digp })); const t = (await v.entitiesIndex())[0];
    return (await evaluate(s, { sourceEdition: 'java', direct: v, roundtrip: null, _entitySubjects: src, _entityMatch: { direct: new Map(etat === 'lu' ? [['p', t]] : []) } })).extra.direct;
  },
  'H09 block_entity.added': async (etat) => {
    const { evaluate } = await import('../../families/block_entity.mjs');
    const coffre = be({ id: 'Chest', x: 1, y: 2, z: 3 });
    const chunks = { '0,0,0': { 44: VERSION, 49: etat === 'lu' ? coffre : etat === 'illisible' ? ILLISIBLE : Buffer.concat([coffre, be({ id: 'Barrel', x: 4, y: 2, z: 3 }), ILLISIBLE]) } };
    const s = { locator: { dim: OW, ajouts: true }, expected: { chunks: ['0,0'] }, aspects: { added: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
    return (await evaluate(s, { sourceEdition: 'java', direct: view('bedrock', bedrock({ chunks })), roundtrip: null, _beSource: new Map([[OW, new Set(['1,2,3'])]]) })).added.direct;
  },
  'H02/M07 donnees.ajouts': async (etat) => {
    const { evaluate } = await import('../../families/donnees.mjs');
    const carte = nbtLE({ scale: T.b(0), xCenter: T.i(0), zCenter: T.i(0), dimension: T.b(0), colors: { type: 'byteArray', value: new Array(65536).fill(0) } });
    const named = etat === 'lu' ? {} : etat === 'illisible' ? { map_1: ILLISIBLE } : { map_1: ILLISIBLE, map_2: carte };
    const ctx = { sourceEdition: 'bedrock', direct: ferme(), roundtrip: view('bedrock', bedrock({ named })) };
    const s = { locator: { key: '__ajouts__' }, expected: { kind: 'ajouts', dragon: false }, aspects: { record: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
    const { prepare } = await import('../../families/donnees.mjs'); await prepare(ctx, [s]);
    return (await evaluate(s, ctx)).record.roundtrip;
  },
  'H03 structure.added_structures': async (etat) => {
    const { evaluate, prepare } = await import('../../families/structure.mjs');
    const zone = (t, x) => { const b = Buffer.alloc(4 + 25); b.writeInt32LE(1, 0); [x, 60, 0, x + 3, 63, 3].forEach((v, i) => b.writeInt32LE(v, 4 + i * 4)); b[28] = t; return b; };
    const chunks = { '0,0,0': { 44: VERSION, 57: etat === 'lu' ? zone(3, 0) : etat === 'illisible' ? Buffer.from([1, 2]) : zone(3, 0) }, ...(etat === 'ajout+illisible' ? { '0,1,0': { 44: VERSION, 57: zone(4, 16), 119: Buffer.from([9]) } } : {}) };
    const s = { locator: { kind: 'structures_ajoutees', dim: OW }, expected: { zones_completes: ['0,0|0x39|3'] }, aspects: { added_structures: { direct: 'NE:x', roundtrip: 'NONE_ADDED' } } };
    const ctx = { sourceEdition: 'bedrock', direct: ferme(), roundtrip: view('bedrock', bedrock({ chunks })) }; await prepare(ctx, [s]);
    return (await evaluate(s, ctx)).added_structures.roundtrip;
  },
};
for (const [nom, f] of Object.entries(AJOUTS)) test(`O — ${nom} : ajouts jugés seulement sur un périmètre observé (lu → PASS, illisible → NE, ajout + illisible → FAIL)`, async () => {
  assert.equal(st(await f('lu')), 'PASS', 'témoin : rien en plus, tout lu');
  assert.equal(st(await f('illisible')), 'NE', 'avant : PASS (illisible lu comme vide)');
  assert.equal(st(await f('ajout+illisible')), 'FAIL', 'un ajout prouvé survit à une inconnue');
});

test('F06 (O) : conteneur illisible ≠ conteneur vide pour les objets en trop', async () => {
  const { evaluate } = await import('../../families/block_entity.mjs');
  const s = { locator: { dim: OW, pos: [1, 2, 3] }, expected: { id: 'Chest', items: [] }, aspects: { extra_items: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
  const jambe = async (b) => (await evaluate(s, { sourceEdition: 'bedrock', direct: ferme(), roundtrip: view('bedrock', bedrock({ chunks: { '0,0,0': { 44: VERSION, 49: b } } })) })).extra_items.roundtrip;
  assert.equal(st(await jambe(be({ id: 'Chest', x: 1, y: 2, z: 3, Items: { type: 'list', value: { type: 'end', value: [] } } }))), 'PASS', 'témoin : vide prouvé');
  assert.equal(st(await jambe(ILLISIBLE)), 'NE', 'avant : PASS');
});

test('F05 (O) : chunk de dimension personnalisée présent mais illisible ≠ chunk absent', async () => {
  const { evaluate } = await import('../../families/custom_dimension.mjs');
  const s = { locator: { dim: 'mccb26:x', chunk: [0, 0] }, expected: { sections: { 0: 'h' }, non_air_sections: 1, biomes: {} }, aspects: { blocks: { direct: 'NA:x', roundtrip: 'EQUAL' }, biomes: { direct: 'NA:x', roundtrip: 'EQUAL' } } };
  const w = (ill) => ({ dimensions: () => [], chunk: async () => null, chunkIllisible: () => ill, sections: () => new Map() });
  const v = async (ill) => (await evaluate(s, { direct: ferme(), roundtrip: new TargetView({ edition: 'java', world: w(ill) }) })).blocks.roundtrip;
  assert.equal(st(await v(false)), 'FAIL', 'témoin : absent prouvé'); assert.equal(st(await v(true)), 'NE', 'avant : FAIL chunk-missing');
});

test('H06, H07 (O) : présence d’un chunk = notion du jeu ; volume source non décodé ≠ air', async () => {
  const t = await import('../../families/terrain.mjs');
  const s = { locator: { dim: OW, hors_source: true }, aspects: { hors_source: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
  const plein = { 44: VERSION, '47:0': uni('minecraft:stone') };
  const hs = async (srcChunk) => (await t.evaluate(s, { _terrainSource: { edition: 'bedrock', world: bedrock({ chunks: { '0,1,1': srcChunk } }) }, direct: null, roundtrip: view('bedrock', bedrock({ chunks: { '0,1,1': plein } })) })).hors_source.roundtrip;
  assert.equal(st(await hs({ 54: Buffer.from([2, 0, 0, 0]) })), 'FAIL', 'avant : PASS — une clé FinalizedState seule n’est pas un chunk (4 096 blocs ajoutés)');
  assert.equal(st(await hs({ 44: VERSION, '47:0': uni('minecraft:air') })), 'PASS', 'témoin : chunk enregistré à la source');
  // H07 : sous-chunk source d'un format ancien (non décodé), rien d'ajouté ailleurs
  const src = bedrock({ chunks: { '0,0,0': { 44: VERSION, '47:0': uni('minecraft:stone'), '47:1': Buffer.from([3]) } } });
  const sj = (await t.enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk);
  const v = await t.evaluate(sj, { _terrainSource: { edition: 'bedrock', world: src }, direct: null, roundtrip: view('bedrock', bedrock({ chunks: { '0,0,0': { 44: VERSION, '47:0': uni('minecraft:stone') } } })) });
  assert.equal(st(v.added.roundtrip), 'NE', 'avant : PASS sur un volume source inconnu'); assert.equal(st(v.blocks.roundtrip), 'PASS', 'les parties jugées le restent');
});

test('H04, H05 (C) : structures — perte 0x39 certaine malgré un 0x77 illisible ; étendue non observée ≠ conforme', async () => {
  const { evaluate, prepare } = await import('../../families/structure.mjs');
  const zone = (t) => { const b = Buffer.alloc(29); b.writeInt32LE(1, 0); [0, 60, 0, 4, 64, 4].forEach((v, i) => b.writeInt32LE(v, 4 + i * 4)); b[28] = t; return b; };
  const ctx = (tags) => ({ sourceEdition: 'bedrock', direct: ferme(), roundtrip: view('bedrock', bedrock({ chunks: { '0,0,0': { 44: VERSION, '47:0': uni('minecraft:stone'), ...tags } } })) });
  const z = { locator: { kind: 'bedrock_zone', dim: OW, chunk: [0, 0], pos: [2, 62, 2] }, expected: { structure: 'minecraft:swamp_hut', src: '0x39', bedrock: { type: 3 }, bb: [0, 60, 0, 4, 64, 4] }, aspects: { spawn_zone: { direct: 'JAVA_PIECE', roundtrip: 'SAME_MECHANISM' } } };
  const rt = async (tags) => { const c = ctx(tags); await prepare(c, [z]); return (await evaluate(z, c)).spawn_zone.roundtrip; };
  assert.equal(st(await rt({ 119: Buffer.from([1]) })), 'FAIL', 'avant : NE — un 0x77 illisible masquait la disparition de la zone 0x39');
  assert.equal(st(await rt({ 57: Buffer.from([1]) })), 'NE', 'même mécanisme illisible : inconnu');
  assert.equal(st(await rt({ 57: zone(3) })), 'PASS', 'témoin');
  const e = { locator: { kind: 'bedrock_extent', dim: OW, chunk: [0, 0], pos: [8, 60, 8] }, expected: { structure: 'minecraft:swamp_hut', src: '0x39', bedrock: { type: 3 }, boxes: [[0, 60, 0, 4, 64, 4]] }, aspects: { spawn_zone_extent: { direct: 'NE:x', roundtrip: 'SAME_MECHANISM_EXTENT' } } };
  const ext = async (tags) => (await evaluate(e, ctx(tags))).spawn_zone_extent.roundtrip;
  assert.equal(st(await ext({ 57: Buffer.from([1]) })), 'NE', 'avant : PASS (125 blocs, sortie illisible, 0 couvert)'); assert.equal(st(await ext({ 57: zone(3) })), 'PASS', 'témoin');
});

test('M05 (O) : bloc impossible à lire ≠ bloc différent ; corruption prouvée reste une perte', async () => {
  const { evaluate } = await import('../../families/block.mjs');
  const s = { locator: { dim: OW, pos: [1, 2, 3] }, expected: { name: 'minecraft:stone', states: {} }, aspects: { identity: { direct: 'NE:x', roundtrip: 'EQUAL' } } };
  const v = async (sc) => (await evaluate(s, { sourceEdition: 'bedrock', direct: ferme(), roundtrip: view('bedrock', bedrock({ chunks: { '0,0,0': { 44: VERSION, '47:0': sc } } })) })).identity.roundtrip;
  assert.equal(st(await v(Buffer.from([8, 1, 0x01, 1, 0, 0, 0]))), 'NE', 'forme réseau (runtime) : effet non mesuré — avant : FAIL');
  assert.equal(st(await v(Buffer.from([8]))), 'FAIL', 'tronqué : corrompu, perdu pour le jeu (mesuré)');
  assert.equal(st(await v(uni('minecraft:stone'))), 'PASS', 'témoin');
});

test('N06 (O) : illisibilité transmise entre familles — cadre bloc → entité', async () => {
  const { evaluate } = await import('../../families/block.mjs');
  const s = { locator: { dim: OW, pos: [1, 2, 3] }, expected: { name: 'minecraft:frame', targets: ['entity:minecraft:item_frame'] }, aspects: { identity: { direct: 'CROSS:entity:minecraft:item_frame', roundtrip: 'NE:x' } } };
  const w = (ill) => ({ dimensions: () => [{ id: OW }], entities: async () => [], playerFiles: () => [], blockAt: async () => null, chunksIllisibles: (d, k) => (ill && k === 'entities' ? [{ cx: 0, cz: 0 }] : []) });
  const v = async (ill) => (await evaluate(s, { sourceEdition: 'bedrock', direct: new TargetView({ edition: 'java', world: w(ill) }), roundtrip: null })).identity.direct;
  assert.equal(st(await v(false)), 'FAIL', 'témoin : aucune entité, tout lu'); assert.equal(st(await v(true)), 'NE', 'avant : FAIL');
});

// ═════════════════════════════ C — composition ═════════════════════════════
test('N05 (C) : CMD-J-175 — le verdict de l’aller ne dépend pas de l’état du retour', async () => {
  const { evaluate } = await import('../../families/block_entity.mjs');
  const s = { locator: { dim: OW, pos: [1, 2, 3] }, declared: { case: 'CMD-J-175' }, expected: { id: 'minecraft:command_block', command: { text: 'clear @p minecraft:stick 1', auto: false, track_output: true } }, aspects: { command: { direct: 'CMD_DIRECT', roundtrip: 'EQUAL' } } };
  const d = view('bedrock', bedrock({ chunks: { '0,0,0': { 44: VERSION, 49: be({ id: 'CommandBlock', x: 1, y: 2, z: 3, Command: 'clear @p minecraft:stick 1', Version: 42 }) } } }));
  const retours = { 'sans retour': null, 'retour illisible': new TargetView({ edition: 'java', world: { chunk: async () => null, blockEntityAt: async () => null, chunkIllisible: () => true } }), 'retour lu, bloc absent': new TargetView({ edition: 'java', world: { chunk: async () => null, blockEntityAt: async () => null, chunkIllisible: () => false } }) };
  const v = {}; for (const [k, rt] of Object.entries(retours)) v[k] = await evaluate(s, { sourceEdition: 'java', direct: d, roundtrip: rt });
  assert.equal(st(v['sans retour'].command.direct), 'FAIL');
  for (const k of Object.keys(retours)) assert.deepEqual(v[k].command.direct, v['sans retour'].command.direct, `${k} (avant : NE avec un retour illisible)`);
  assert.equal(st(v['retour illisible'].command.roundtrip), 'NE'); assert.equal(st(v['retour lu, bloc absent'].command.roundtrip), 'FAIL');
});

test('N03 (C) : source ambiguë — aucun comparateur spécialisé ne la juge (la table inter-éditions comprise)', async () => {
  const { directAspect } = await import('../../families/block_entity.mjs');
  const obs = { facts: { id: 'Furnace', data: { BurnTime: '5s' }, sem: {} } }, exp = { id: 'minecraft:furnace', data: { BurnTime: '7s' }, sem: {} };
  assert.equal(st(directAspect('data', 'NE:source-duplicate-block-entities', exp, obs, { edition: 'bedrock' })), 'NE', 'avant : jugée par crossData');
});

test('K07 (C) : texte dynamique — une face dynamique ne neutralise pas la face statique', async () => {
  const { directAspect } = await import('../../families/block_entity.mjs');
  const exp = { sign: { front: ['a', '', '', ''], back: ['?', '', '', ''], dynamique: true, faces_dynamiques: ['back'] } };
  const signe = (front) => ({ facts: { sign: { front, back: [''] } } });
  assert.equal(st(directAspect('sign_text', 'TEXT_EQUAL', exp, signe(['b']), { edition: 'bedrock' })), 'FAIL', 'face statique différente : jugée');
  const ok = directAspect('sign_text', 'TEXT_EQUAL', exp, signe(['a']), { edition: 'bedrock' }); assert.equal(ok.status, 'PASS'); assert.equal(ok.evidence.not_judged, 1);
  const { javaItem } = await import('../../lib/facts.mjs');
  const it = javaItem(T.c({ id: T.str('minecraft:paper'), count: T.i(1), components: T.c({ 'minecraft:custom_name': T.str('Nom'), 'minecraft:lore': { type: 'list', value: { type: 'compound', value: [{ score: T.c({ name: T.str('@p'), objective: T.str('o') }) }] } } }) }));
  assert.deepEqual(it.text.champs_dynamiques, ['lore'], 'nom statique jugeable, description dynamique seule sans porteur');
});

test('H11 (O) : zones de simulation illisibles — jamais « aucun ajout » ; écart prouvé ailleurs gardé', async () => {
  const { simulationAjoutee } = await import('../../families/world.mjs');
  const z = (a, b) => ({ name: 'z', dim: OW, min: a, max: b });
  assert.equal(st(simulationAjoutee({ forced: { [OW]: [[0, 0]] } }, { ticking: [z([0, 0], [0, 0])] }, 'direct')), 'PASS', 'témoin');
  assert.equal(st(simulationAjoutee({ forced: { [OW]: [[0, 0]] } }, { ticking: [z([0, 0], [0, 0])], ticking_illisibles: 1 }, 'direct')), 'NE', 'avant : PASS');
  assert.equal(st(simulationAjoutee({ forced: { [OW]: [[0, 0]] } }, { ticking: [z([0, 0], [40, 0])], ticking_illisibles: 1 }, 'direct')), 'FAIL', 'ajout prouvé conservé');
  assert.equal(st(simulationAjoutee({ ticking: [z([0, 0], [0, 0])], ticking_illisibles: 1 }, { ticking: [z([0, 0], [40, 0])] }, 'roundtrip')), 'NE', 'zone source illisible : ajout non certain');
});

// ═════════════════════════════ S — symétrie des comparaisons ═════════════════════════════
// Pour chaque propriété dont l'absence a une valeur établie : absent→absent (rien), absent→présent (ajout = écart), présent→absent (perte),
// présent→même valeur (conforme), dans les deux sens d'édition quand la propriété existe des deux côtés.
const facts = (ed, o) => ({ id: o.id, data: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])), sem: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])) });
test('N02 (S) : table inter-éditions — propriété absente de la source : la cible est consultée (étiquettes, effets), deux sens', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs');
  const cas = [
    ['java', { id: 'minecraft:pig', Health: 10 }, { identifier: 'minecraft:pig', Tags: ['ajout'] }, 'Tags'],
    ['bedrock', { identifier: 'minecraft:pig', Health: 10 }, { id: 'minecraft:pig', Tags: ['ajout'] }, 'Tags'],
    ['java', { id: 'minecraft:pig', Health: 10 }, { identifier: 'minecraft:pig', ActiveEffects: [{ Id: 19, Amplifier: 0, Duration: 200 }] }, 'active_effects'],
    ['bedrock', { identifier: 'minecraft:pig', Health: 10 }, { id: 'minecraft:pig', active_effects: [{ id: 'minecraft:poison', amplifier: 0, duration: 200 }] }, 'active_effects'],
  ];
  for (const [ed, s, t, k] of cas) {
    const v = crossData('entity', ed, facts(ed, s), facts(ed === 'java' ? 'bedrock' : 'java', t), ['minecraft:pig']);
    assert.ok(v && v.status !== 'PASS' && v.evidence.differing_keys.includes(k), `${ed} → ajout de ${k} (avant : accepté)`);
    const vide = crossData('entity', ed, facts(ed, s), facts(ed === 'java' ? 'bedrock' : 'java', { ...t, Tags: undefined, ActiveEffects: undefined, active_effects: undefined }), ['minecraft:pig']);
    assert.ok(!vide || !(vide.evidence.differing_keys || []).includes(k), 'témoin : absent de part et d’autre');
  }
});

test('L09 (S) : unités de la table inter-éditions — four conservé, mêmes comptes dans les deux sens, alias concordants', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs'); const { incoherences } = await import('../../lib/couverture.mjs');
  const J = facts('java', { id: 'minecraft:furnace', lit_time_remaining: 50, cooking_time_spent: 30, lit_total_time: 100 }), B = facts('bedrock', { id: 'Furnace', BurnTime: 50, CookTime: 30, BurnDuration: 100 });
  const ab = crossData('block_entity', 'java', J, B, ['minecraft:furnace']), ba = crossData('block_entity', 'bedrock', B, J, ['Furnace']);
  for (const v of [ab, ba]) { assert.equal(v.status, 'PASS'); assert.equal(v.evidence.compared, 3); assert.deepEqual(incoherences(v), [], JSON.stringify(v.evidence)); }
  assert.equal(ab.evidence.not_judged, ba.evidence.not_judged, 'avant : 3 + 1 contre 3 + 4 (noms Bedrock bruts comptés « restants »)');
});

test('N03 (S) : témoin discriminant — la même donnée, code générique « sans règle » : jugée ; code de source ambiguë : jamais', async () => {
  const { directAspect } = await import('../../families/block_entity.mjs');
  const exp = { id: 'minecraft:furnace', ...facts('java', { id: 'minecraft:furnace', lit_time_remaining: 50, cooking_time_spent: 30 }) };
  const obs = { facts: facts('bedrock', { id: 'Furnace', BurnTime: 7, CookTime: 30 }) };
  assert.equal(st(directAspect('data', 'NE:no-mccb-v1.1-rule-for-this-property', exp, obs, { edition: 'bedrock' })), 'PARTIAL', 'témoin : la table juge');
  assert.equal(st(directAspect('data', 'NE:source-duplicate-block-entities', exp, obs, { edition: 'bedrock' })), 'NE', 'avant : PARTIAL');
});

test('K09 (S) : nom personnalisé AJOUTÉ à un bloc-entité existant (aller)', async () => {
  const { directAspect } = await import('../../families/block_entity.mjs');
  const exp = { id: 'minecraft:barrel', data: {}, sem: {} };
  assert.equal(st(directAspect('data', 'NE:no-mccb-v1.1-rule-for-this-property', exp, { facts: { id: 'Barrel', custom_name: 'Coffre', data: {}, sem: {} } }, { edition: 'bedrock' })), 'FAIL', 'avant : non évalué (aucune règle, nom absent à la source)');
  assert.notEqual(st(directAspect('data', 'NE:no-mccb-v1.1-rule-for-this-property', exp, { facts: { id: 'Barrel', custom_name: '', data: {}, sem: {} } }, { edition: 'bedrock' })), 'FAIL', 'nom vide = aucun nom');
});

test('K03 (S) : détails d’un objet échangé gagnés sans détail à la source — même si une autre offre a des détails', async () => {
  const { verdictEchanges, aspectsEchanges } = await import('../../families/entity.mjs');
  const offre = (sell) => ({ buy: { id: 'minecraft:emerald', count: 5 }, sell });
  const epee = { id: 'minecraft:iron_sword', count: 1 }, enchantee = { id: 'minecraft:iron_sword', count: 1, components: { 'minecraft:enchantments': { 'minecraft:sharpness': 3 } } };
  const livre = { id: 'minecraft:enchanted_book', count: 1, components: { 'minecraft:stored_enchantments': { 'minecraft:mending': 1 } } };
  const e = { sem: { Offers: JSON.stringify({ Recipes: [offre(epee), offre(livre)] }) } };
  assert.ok(aspectsEchanges('java', { Offers: JSON.stringify({ Recipes: [offre(epee)] }) }, 'EQUIV_OFFERS').trade_details, 'aspect émis sans détail source');
  // sortie Bedrock (aller J→B) : épée Bedrock nue ou enchantée (Tranchant = 9), livre Raccommodage (26) conservé
  const offreB = (sell) => ({ buyA: { Name: 'minecraft:emerald', Count: 5 }, sell: { Name: sell.Name, Count: 1, ...(sell.tag ? { tag: sell.tag } : {}) } });
  const g = (s) => ({ sem: { Offers: JSON.stringify({ Recipes: [offreB(s), offreB({ Name: 'minecraft:enchanted_book', tag: { ench: [{ id: 26, lvl: 1 }] } })] }) } });
  void enchantee;
  assert.equal(st(verdictEchanges('trade_details', 'java', e, g({ Name: 'minecraft:iron_sword', tag: { ench: [{ id: 9, lvl: 3 }] } }), 'direct')), 'PARTIAL', 'avant : PASS (Tranchant III gagné)');
  assert.equal(st(verdictEchanges('trade_details', 'java', e, g({ Name: 'minecraft:iron_sword' }), 'direct')), 'PASS', 'témoin');
});

test('N01 (S) : objet au sol — détails jugés (livre vidé), ajout compris', async () => {
  const { evaluate } = await import('../../families/entity.mjs');
  const livre = (pages) => JSON.stringify({ id: 'minecraft:written_book', count: 1, components: { 'minecraft:written_book_content': { title: { raw: 'Journal du pupitre' }, author: 'MCCB', pages: pages.map((p) => ({ raw: p })) } } });
  const s = { id: 'J01@2.0/entity/001058', locator: { dim: OW, pos: [0, 64, 0] }, expected: { id: 'minecraft:item', sem: { Item: livre(['un', 'deux', 'trois']) }, data: {} }, aspects: { item_details: { direct: 'DETAIL', roundtrip: 'NE:x' } } };
  const v = async (item) => (await evaluate(s, { sourceEdition: 'java', direct: { world: {} }, roundtrip: null, _entityMatch: { direct: new Map([[s.id, { facts: { id: 'minecraft:item', sem: { Item: item } } }]]) } })).item_details.direct;
  const livreB = (pages) => JSON.stringify({ Name: 'minecraft:written_book', Count: 1, Damage: 0, tag: { title: 'Journal du pupitre', author: 'MCCB', pages: pages.map((p) => ({ text: p })) } });
  assert.equal(st(await v(livreB([]))), 'FAIL', 'livre vidé (avant : identité, position, données PASS)');
  assert.equal(st(await v(livreB(['un', 'deux', 'trois']))), 'PASS', 'témoin');
  const { enumerate } = await import('../../families/entity.mjs'); void enumerate;
});

test('H08, F02 (S) : point de réapparition personnel — absent→présent, présent→absent, dimension implicite', async () => {
  const { evaluate } = await import('../../families/player.mjs');
  const s = (spawn, extra = {}) => ({ locator: { key: 'p', host: true }, expected: { key: 'p', host: true, ...(spawn ? { spawn, spawn_block: spawn } : {}), ...extra }, aspects: { spawn_point: { direct: spawn ? 'EQUAL_XZ' : 'NONE', roundtrip: 'EQUAL' } } });
  const v = async (subj, t, ed = 'bedrock') => (await evaluate(subj, { sourceEdition: 'java', direct: { edition: ed, world: { level: T.c({}) }, _players: [{ host: true, key: 'p', ...t }] }, roundtrip: null })).spawn_point.direct;
  assert.equal(st(await v(s(null), { spawn: [5, 70, 5], spawn_block: [5, 70, 5] })), 'FAIL', 'ajout (avant : aucune assertion)');
  assert.equal(st(await v(s(null), {})), 'PASS', 'témoin absent → absent');
  assert.equal(st(await v(s([5, 70, 5], { spawn_dim: 'minecraft:overworld' }), {})), 'FAIL', 'perte');
  // joueur absent de la sortie : déjà compté ailleurs ; ici, perte seulement si la source avait un point personnel
  const absent = async (subj) => (await evaluate(subj, { sourceEdition: 'java', direct: { edition: 'bedrock', world: { level: T.c({}) }, _players: [] }, roundtrip: null })).spawn_point.direct;
  assert.equal(st(await absent(s(null))), 'NE', 'rien à perdre : pas une perte'); assert.equal(st(await absent(s([5, 70, 5], { spawn_dim: 'minecraft:overworld' }))), 'FAIL');
  // F02 : source Bedrock, dimension absente = Overworld implicite ; cible Java dans le Nether au même endroit
  const b = { locator: { key: 'p', host: true }, expected: { key: 'p', host: true, spawn: [5, 70, 5], spawn_block: [5, 70, 5], spawn_dim_implicite: true }, aspects: { spawn_point: { direct: 'EQUAL_XZ', roundtrip: 'EQUAL' } } };
  const vb = async (dim) => (await evaluate(b, { sourceEdition: 'bedrock', direct: { edition: 'java', world: { level: T.c({}) }, _players: [{ host: true, key: 'p', spawn: [5, 70, 5], spawn_block: [5, 70, 5], spawn_dim: dim }] }, roundtrip: null })).spawn_point.direct;
  assert.equal(st(await vb('minecraft:the_nether')), 'FAIL', 'avant : PASS (dimension source ignorée)'); assert.equal(st(await vb('minecraft:overworld')), 'PASS');
});

test('M02, M03 (S) : ticks et statut de génération — même règle en dimension personnalisée qu’en dimension du jeu', async () => {
  const { jugerTicksRetour, jugerGeneration } = await import('../../families/terrain.mjs');
  const { evaluate } = await import('../../families/custom_dimension.mjs');
  const tick = { type: 'list', value: { type: 'compound', value: [{ i: T.str('minecraft:anvil'), x: T.i(1), y: T.i(64), z: T.i(1), t: T.i(5), p: T.i(0) }] } };
  const avec = T.c({ Status: T.str('minecraft:full'), block_ticks: tick }), sans = T.c({ Status: T.str('minecraft:full') }), vide = T.c({ Status: T.str('minecraft:empty') });
  assert.equal(st(jugerTicksRetour('java', { tag: avec }, 'java', { tag: sans })), 'FAIL'); assert.equal(st(jugerTicksRetour('java', { tag: avec }, 'java', { tag: avec })), 'PASS');
  const s = { locator: { dim: 'mccb26:x', chunk: [0, 0] }, expected: { sections: {}, non_air_sections: 0, biomes: {} }, aspects: { blocks: { direct: 'NA:x', roundtrip: 'EQUAL' }, ticks: { direct: 'NA:x', roundtrip: 'EQUAL_ALL' }, generation: { direct: 'NA:x', roundtrip: 'FINISHED' } } };
  const w = (tag) => ({ dimensions: () => [], chunk: async () => tag, chunkIllisible: () => false, sections: () => new Map() });
  const v = async (tagT) => evaluate(s, { direct: ferme(), roundtrip: new TargetView({ edition: 'java', world: w(tagT) }), _cdSourceWorld: w(avec) });
  const perdu = await v(sans); assert.equal(st(perdu.ticks.roundtrip), 'FAIL', 'avant : aucune assertion (PASS dans une dimension personnalisée)');
  assert.equal(st((await v(vide)).generation.roundtrip), 'FAIL', 'full → empty (avant : non détecté)');
  const manquant = await v(null); assert.equal(st(manquant.ticks.roundtrip), 'FAIL', 'chunk absent, ticks à la source : perte certaine');
  const sansTick = await evaluate(s, { direct: ferme(), roundtrip: new TargetView({ edition: 'java', world: w(null) }), _cdSourceWorld: w(sans) }); assert.equal(st(sansTick.ticks.roundtrip), 'NE', 'chunk absent, aucun tick à la source : rien à perdre');
  const bon = await v(avec); assert.equal(st(bon.ticks.roundtrip), 'PASS'); assert.equal(st(bon.generation.roundtrip), 'PASS');
  void jugerGeneration;
});

test('M09 (S) : dimension ajoutée seulement dans world_gen_settings (aucune région)', async () => {
  const { evaluate } = await import('../../families/custom_dimension.mjs');
  const w = (dims) => ({ level: T.c({}), root: null, dimensions: () => [], playerFiles: () => [], savedData: async (n) => (n === 'world_gen_settings' ? { tag: T.c({ data: T.c({ dimensions: T.c(Object.fromEntries(dims.map((d) => [d, T.c({ type: T.str('minecraft:overworld'), generator: T.c({ type: T.str('minecraft:noise'), settings: T.str('minecraft:overworld') }) })]))) }) }) } : null) });
  const s = { locator: { dimensions_ajoutees: true }, expected: { dims: [] }, aspects: { dimensions_ajoutees: { direct: 'NA:x', roundtrip: 'NONE_ADDED' } } };
  const v = async (src, dst) => (await evaluate(s, { direct: ferme(), roundtrip: new TargetView({ edition: 'java', world: w(dst) }), _cdSourceWorld: w(src) })).dimensions_ajoutees.roundtrip;
  assert.equal(st(await v([], ['mccb26:nouvelle'])), 'FAIL', 'avant : ignorée tant qu’aucune région n’existe');
  assert.equal(st(await v(['mccb26:nouvelle'], ['mccb26:nouvelle'])), 'PASS', 'témoin : déclarée des deux côtés');
});

test('L04 (S) : mémoire persistante de villageois — gagnée comme perdue', async () => {
  const { memoireAjoutee } = await import('../../families/entity.mjs');
  const brain = JSON.stringify({ 'minecraft:home': { pos: [1, 2, 3] } });
  assert.equal(memoireAjoutee('bedrock', { uuid: '7' }, { brain }, { villageoisSource: new Set() }).length, 1, 'B→J : mémoire sans réservation à la source');
  assert.equal(memoireAjoutee('bedrock', { uuid: '7' }, { brain }, { villageoisSource: new Set(['7']) }).length, 0, 'témoin : réservée à la source');
  assert.equal(memoireAjoutee('java', {}, { uuid: '9' }, { villageoisDirect: new Set(['9']) }).length, 1, 'J→B : réservation sans mémoire à la source');
  assert.equal(memoireAjoutee('java', { brain }, { uuid: '9' }, { villageoisDirect: new Set(['9']) }).length, 0);
});

test('F04 (S) : format de score Java — sujet même sans réglage à la source ; un format ajouté se voit au retour', async () => {
  const { enumerate, evaluate, prepare } = await import('../../families/scoreboard.mjs');
  const sb = (scores) => ({ level: T.c({}), savedData: async (n) => (n === 'scoreboard' ? { tag: T.c({ data: T.c({ Objectives: { type: 'list', value: { type: 'compound', value: [{ Name: T.str('o'), CriteriaName: T.str('dummy'), DisplayName: T.str('o'), RenderType: T.str('integer') }] } }, PlayerScores: { type: 'list', value: { type: 'compound', value: scores } } }) }) } : null), playerFiles: () => [], dimensions: () => [] });
  const sujets = await enumerate({ source: { edition: 'java', world: sb([{ Name: T.str('a'), Objective: T.str('o'), Score: T.i(1) }]) } });
  const ex = sujets.find((x) => x.locator.kind === 'extras'); assert.ok(ex, 'avant : aucun sujet sans format à la source'); assert.equal(ex.expected.sem, '[]');
  const vide = { level: T.c({}), savedData: async () => null, playerFiles: () => [], dimensions: () => [] }; const ctxV = async (sem, monde) => { const c = { direct: ferme(), roundtrip: { edition: 'java', world: monde } }; await prepare(c, []); return (await evaluate({ ...ex, id: 'x', expected: { sem } }, c)).value.roundtrip; };
  assert.equal(st(await ctxV('[]', vide)), 'PASS', 'aucun réglage à la source, aucun tableau à la sortie : rien de perdu'); assert.equal(st(await ctxV('[["o",1,null]]', vide)), 'FAIL', 'réglage source, tableau absent : perte');
});

// ═════════════════════════════ N — normalisation ═════════════════════════════
test('K01 (N) : composé vide FONCTIONNEL gardé (incassable) — conservation, disparition, ajout ; vide neutre retiré', async () => {
  const { semantic } = await import('../../lib/nbt.mjs'); const { detailsDe, ecartsDetails } = await import('../../lib/details-objet.mjs');
  const item = (c) => JSON.parse(semantic(T.c({ id: T.str('minecraft:iron_sword'), count: T.i(1), components: T.c(c) })));
  const inc = item({ 'minecraft:unbreakable': T.c({}) }), ord = item({}), neutre = item({ 'minecraft:custom_data': T.c({}) });
  assert.equal(detailsDe('java', inc)['minecraft:unbreakable'], true, 'avant : effacé par la forme sémantique');
  // R116 (lot B, K01/C21) : attente corrigée — un composé vide de DONNÉES LIBRES n'est pas neutre par défaut (aucune preuve native ; il change au moins l'empilement) : gardé
  assert.deepEqual(neutre.components?.['minecraft:custom_data'], {}, 'vide de données libres : gardé (avant : retiré sans preuve)');
  const B = (tag) => ({ Name: 'minecraft:iron_sword', Count: 1, Damage: 0, ...(tag ? { tag } : {}) });
  assert.equal(ecartsDetails('java', inc, B(null)).ecarts.length, 1, 'disparition à l’aller (avant : 0 détail)');
  assert.equal(ecartsDetails('java', ord, B({ Unbreakable: 1 })).ecarts.length, 1, 'ajout');
  assert.equal(ecartsDetails('java', inc, B({ Unbreakable: 1 })).ecarts.length, 0, 'conservation');
  const { itemDiff } = await import('../../lib/slots.mjs'); assert.ok(itemDiff(JSON.stringify(inc), JSON.stringify(ord))?.length, 'retour : écart réel, pas « semx:equal » technique');
});

test('K02, K05 (N) : compteurs exacts à toute profondeur — potion personnalisée dans un sac dans une boîte ; cadre', async () => {
  const { ecartsDetails } = await import('../../lib/details-objet.mjs');
  const potion = { id: 'minecraft:potion', count: 1, components: { 'minecraft:potion_contents': { potion: 'minecraft:water', custom_effects: [{ id: 'minecraft:speed' }] } } };
  const pred = { id: 'minecraft:stone_pickaxe', count: 1, components: { 'minecraft:can_break': { predicates: [{ blocks: '#minecraft:logs' }] } } };
  const sac = { id: 'minecraft:bundle', count: 1, components: { 'minecraft:bundle_contents': [potion, pred] } };
  const boite = { id: 'minecraft:shulker_box', count: 1, components: { 'minecraft:container': [{ slot: 0, item: sac }] } };
  const potB = { Name: 'minecraft:potion', Count: 1, Damage: 0 }, pioB = { Name: 'minecraft:stone_pickaxe', Count: 1, Damage: 0, tag: { CanDestroy: ['minecraft:oak_log'] } };
  const boiteB = { Name: 'minecraft:shulker_box', Count: 1, Damage: 0, tag: { Items: [{ Slot: 0, Name: 'minecraft:bundle', Count: 1, Damage: 0, tag: { storage_item_component_content: [potB, pioB] } }] } };
  const r = ecartsDetails('java', boite, boiteB);
  assert.equal(r.ecarts.length, 0); assert.equal(r.incompatibles.length, 1, 'avant : incompatibilité ramenée à zéro');
  assert.ok(r.nonJuges.length >= 1, 'parties non jugées comptées');
  const { cadreVerdict } = await import('../../families/entity.mjs');
  const v = cadreVerdict('java', { item: 'minecraft:bundle', count: 1, rotation: 0, details: { 'minecraft:bundle_contents': [{ id: 'minecraft:bundle', count: 1, details: { 'minecraft:bundle_contents': [{ id: 'minecraft:potion', count: 1, details: { 'mccb:potion_personnalisee': { incompatible: 'x' } } }, { id: 'minecraft:paper', count: 1, details: { 'mccb:sans_regle': ['minecraft:a'] } }, { id: 'minecraft:stick', count: 1, details: { 'mccb:sans_regle': ['minecraft:b'] } }] } }] } }, { item: 'minecraft:bundle', count: 1, rotation: 0, details: { 'minecraft:bundle_contents': [{ id: 'minecraft:bundle', count: 1, details: { 'minecraft:bundle_contents': [{ id: 'minecraft:potion', count: 1 }, { id: 'minecraft:paper', count: 1 }, { id: 'minecraft:stick', count: 1 }] } }] } }, 'x');
  assert.equal(v.evidence.not_judged, 2, 'deux propriétés non jugées (avant : une)'); assert.equal(v.evidence.sans_porteur_count, 1, 'incompatibilité imbriquée gardée');
});

test('L05 (N) : attribut perdu — technique seulement si la valeur est celle que le jeu repose (serveur officiel)', async () => {
  const { keyDetails } = await import('../../lib/key-detail.mjs');
  const att = (base) => JSON.stringify([{ Name: 'minecraft:movement', Base: base, Current: base, Max: 3.4e38 }]);
  const cas = (base) => keyDetails(['Attributes'], { identifier: JSON.stringify('minecraft:pig'), Attributes: att(base) }, { identifier: JSON.stringify('minecraft:pig'), Attributes: '[]' }, 'bedrock').key_detail?.Attributes;
  assert.equal(cas(0.25), 'TECHNICAL', 'valeur du composant minecraft:movement du cochon : reposée par le jeu');
  assert.equal(cas(0.4), undefined, 'vitesse personnalisée perdue : gravité de la table (avant : technique)');
  const un = (id, n, base) => keyDetails(['Attributes'], { identifier: JSON.stringify(id), Attributes: JSON.stringify([{ Name: n, Base: base, Current: base }]) }, { identifier: JSON.stringify(id), Attributes: '[]' }, 'bedrock').key_detail?.Attributes;
  // défauts du moteur, relevés sur les acteurs natifs (contrôle du 14/12 : sans eux, 104 fausses pertes majeures sur B01–B03)
  for (const [id, n, v] of [['minecraft:cow', 'minecraft:follow_range', 16], ['minecraft:bee', 'minecraft:lava_movement', 0.019999999552965164], ['minecraft:cat', 'minecraft:friction_modifier', 1], ['minecraft:iron_golem', 'minecraft:attack_damage', 7], ['minecraft:armor_stand', 'minecraft:movement', 0.7]]) assert.equal(un(id, n, v), 'TECHNICAL', `${id} ${n} ${v}`);
  assert.equal(un('minecraft:horse', 'minecraft:movement', 0.2395), undefined, 'cheval de B02 (entity/000012) : vitesse propre à l’individu, perdue (avant : technique)');
  assert.equal(un('minecraft:cow', 'minecraft:follow_range', 40), undefined, 'portée personnalisée');
});

test('L10 (N) : lien vers un acteur — identité prouvée prime sur la ressemblance', async () => {
  const { keyDetail } = await import('../../lib/key-detail.mjs');
  const acteurs = { source: new Map([['10', { id: 'minecraft:wolf', pos: [0, 64, 0] }]]), roundtrip: new Map([['20', { id: 'minecraft:wolf', pos: [0, 64, 0] }], ['21', { id: 'minecraft:wolf', pos: [0.5, 64, 0] }]]) };
  const j = { source: new Map(), roundtrip: new Map(), acteurs, identite: new Map([['10', '20']]) };
  assert.equal(keyDetail('OwnerNew', '10', '20', 'bedrock', { joueurs: j }), 'TECHNICAL', 'renumérotation : même acteur apparié');
  assert.equal(keyDetail('OwnerNew', '10', '21', 'bedrock', { joueurs: j }), null, 'autre acteur ressemblant (avant : TECHNICAL, même type à 1 bloc)');
});

test('M01 (N) : liane des cavernes — corps devenu tête admis, baies perdues visibles dans terrain.states', async () => {
  const t = await import('../../families/terrain.mjs');
  const pal = (props) => ({ name: 'x', props });
  const sec = (name, props) => { const idx = new Uint16Array(4096); idx[0] = 1; return { palette: [{ name: 'minecraft:air', props: {} }, { name, props }], idx }; }; // un seul bloc, en bout de tige
  const monde = (name, props) => ({ dimensions: () => [{ id: OW }], chunk: async () => ({ tag: true }), sections: () => new Map([[4, sec(name, props)]]), async *chunks() {} });
  void pal;
  const src = monde('minecraft:cave_vines_plant', { berries: 'true' });
  const s = { locator: { dim: OW, chunk: [0, 0] }, expected: { non_air: 1 }, aspects: { blocks: { direct: 'NE:x', roundtrip: 'EQUAL_ALL' }, states: { direct: 'NE:x', roundtrip: 'EQUAL_ALL' } } };
  const v = async (name, props) => (await t.evaluate(s, { _terrainSource: { edition: 'java', world: src }, direct: null, roundtrip: new TargetView({ edition: 'java', world: monde(name, props) }) })).states.roundtrip;
  assert.equal(st(await v('minecraft:cave_vines', { berries: 'false', age: '3' })), 'FAIL', 'baies perdues (avant : PASS)');
  assert.equal(st(await v('minecraft:cave_vines', { berries: 'true', age: '3' })), 'PASS', 'adaptation légitime tête ↔ corps');
});

test('M06 (N) : donnée absente d’un côté, valeur neuve mesurée de l’autre = même état ; écart non neutre gardé', async () => {
  const { evaluate } = await import('../../families/world.mjs');
  const s = (k, v) => ({ locator: { key: k, ...(k === 'world_border' ? { dim: OW } : {}) }, expected: { value: v }, aspects: { value: { direct: 'NA:x', roundtrip: 'EQUAL' } } });
  const rt = (jo, borders = {}) => ({ edition: 'java', world: {}, _worldFacts: { java_only: jo, borders, gamerules: {} } });
  const v = async (subj, r2) => (await evaluate(subj, { sourceEdition: 'java', direct: { world: null }, roundtrip: r2 })).value.roundtrip;
  assert.equal(st(await v(s('java_only:random_sequences', '{"salt":0,"sequences":{}}'), rt({}))), 'PASS', 'avant : FAIL (fichier neuf disparu)');
  assert.equal(st(await v(s('java_only:random_sequences', '{"salt":7,"sequences":{}}'), rt({}))), 'FAIL', 'graine non neutre perdue');
  assert.equal(st(await v(s('world_border', undefined), rt({}, { [OW]: '{"size":59999968}' }))), 'PASS', 'apparition de la valeur neuve');
  assert.equal(st(await v(s('world_border', undefined), rt({}, { [OW]: '{"size":100}' }))), 'FAIL');
});

test('M08 (N) : générateur Bedrock → Java — la source de biomes compte (désert unique ≠ standard)', async () => {
  const { generateurAller } = await import('../../families/world.mjs');
  const exp = { type: 'noise', reglages: 'minecraft:overworld' };
  assert.equal(st(generateurAller('bedrock', exp, { type: 'noise', reglages: 'minecraft:overworld', standard: false, brut: '{"biome_source":{"type":"minecraft:fixed","biome":"minecraft:desert"}}' })), 'FAIL', 'avant : PASS');
  assert.equal(st(generateurAller('bedrock', exp, { type: 'noise', reglages: 'minecraft:overworld', standard: true })), 'PASS', 'témoin');
  assert.equal(st(generateurAller('bedrock', exp, { type: 'noise', reglages: 'minecraft:amplified' })), 'FAIL', 'amplifié');
  assert.equal(st(generateurAller('java', { ...exp, standard: false }, { type: 'noise', reglages: 'minecraft:overworld' })), 'NOT_APPLICABLE', 'J→B : pas de porteur Bedrock');
});

// ═════════════════════════════ I — identités et appariements ═════════════════════════════
// Invariant métamorphique : PERMUTER des enregistrements sans sémantique d'ordre ne change aucun verdict ; l'identité prouvée prime ;
// une ambiguïté réelle reste dite. Les petits groupes sont confrontés à une recherche exhaustive.
const permutations = (l) => (l.length <= 1 ? [l] : l.flatMap((x, i) => permutations([...l.slice(0, i), ...l.slice(i + 1)]).map((p) => [x, ...p])));
test('H01 (I) : cartes — verrou pris dans la correspondance ; permutation des identifiants sans effet', async () => {
  const { apparierCartes } = await import('../../families/donnees.mjs');
  const c = (id, verrou) => ({ id, scale: 0, x: 0, z: 0, dim: OW, colors: Buffer.alloc(65536), props: { verrouillee: verrou, suivi: null, suivi_illimite: null }, bannieres: [] });
  const src = [c('1', 1), c('2', 0)];
  for (const cibles of permutations([c('1', 0), c('2', 1)])) {
    const p = apparierCartes('bedrock', src, cibles, true);
    assert.equal(p.get('1').cible.props.verrouillee, 1, 'carte verrouillée ↔ carte verrouillée (avant : identifiant d’abord, deux écarts)'); assert.equal(p.get('2').cible.props.verrouillee, 0);
  }
});

test('K04 (I) : offres permutées — les détails des objets décident (5 émeraudes → épée A / épée Z)', async () => {
  const { paireOffres } = await import('../../families/entity.mjs');
  const o = (nom) => ({ buy: { id: 'minecraft:emerald', count: 5 }, sell: { id: 'minecraft:iron_sword', count: 1, components: { 'minecraft:custom_name': nom } } });
  const ob = (nom) => ({ buyA: { Name: 'minecraft:emerald', Count: 5 }, sell: { Name: 'minecraft:iron_sword', Count: 1, tag: { display: { Name: nom } } } });
  for (const go of permutations([ob('A'), ob('Z')])) {
    const { pairs } = paireOffres('java', [o('A'), o('Z')], go);
    for (const p of pairs) assert.equal(p.x.sell.tag.display.Name, p.o.sell.components['minecraft:custom_name'], 'avant : appariement croisé, deux FAIL de nom');
  }
});

test('L02 (I) : au-delà de 48 entités anonymes — affectation exacte (49/49 dans la tolérance)', async () => {
  const { match } = await import('../../families/entity.mjs');
  // 49 cochons en file, cible décalée : chaque cible n'est dans la tolérance que de « sa » source, mais la plus proche est la voisine
  const n = 49, sujets = [], cibles = [];
  for (let i = 0; i < n; i++) { sujets.push({ id: `s${String(i).padStart(2, '0')}`, locator: { dim: OW, pos: [i * 0.7, 64, 0] }, expected: { id: 'minecraft:pig', targets: ['minecraft:pig'], data: {} } }); cibles.push({ dim: OW, facts: { id: 'minecraft:pig', pos: [i * 0.7 + 0.45, 64, 0], data: {} } }); }
  const m = match(sujets, cibles, 'direct', 'java');
  const dans = sujets.filter((s) => { const t = m.get(s.id); return t && Math.abs(t.facts.pos[0] - s.locator.pos[0]) <= 0.5; }).length;
  assert.equal(dans, n, 'avant : 48/49 (échanges deux à deux)'); assert.equal(m.approches, 0);
});

test('L06 (I) : passagers — identité non établie = inconnu ; identité établie et différente = écart', async () => {
  const { relationsAller } = await import('../../families/entity.mjs');
  const e = { sem: { Passengers: JSON.stringify([{ id: 'minecraft:zombie', UUID: [0, 0, 0, 1] }]) } };
  const rel = (apparie) => ({ hote: {}, montures: { direct: Object.assign(new Map([['7', ['minecraft:zombie']]]), { uids: new Map([['7', ['99']]]) }) }, ...(apparie ? { sujetParUuid: new Map([['00000000000000000000000000000001', { id: 'z' }]]), apparie: new Map([['z', { facts: { uuid: apparie } }]]) } : {}) });
  assert.equal(relationsAller('java', 'bedrock', e, { uuid: '7' }, rel(null))[0].inconnu, true, 'avant : conforme');
  assert.equal(relationsAller('java', 'bedrock', e, { uuid: '7' }, rel('99'))[0].ok, true, 'témoin : même entité');
  assert.equal(relationsAller('java', 'bedrock', e, { uuid: '7' }, rel('55'))[0].ok, false, 'autre entité de même type');
});

test('F01 (I) : porteurs de score — même nom, catégorie différente ≠ même porteur', async () => {
  const { resoudre } = await import('../../families/scoreboard.mjs');
  const s = [{ id: 'x', locator: { kind: 'score', objective: 'o', holder: 'Steve' }, expected: { holder: 'Steve', kind: 'fake', value: 3 }, aspects: { value: { direct: 'EQUAL', roundtrip: 'EQUAL' } } }];
  assert.equal(resoudre(s, [{ objective: 'o', holder: 'Steve', kind: 'player', value: 3 }], 'roundtrip', 'bedrock').de.size, 0, 'joueur Steve ≠ porteur fictif Steve (avant : associés)');
  assert.equal(resoudre(s, [{ objective: 'o', holder: 'Steve', kind: 'fake', value: 3 }], 'roundtrip', 'bedrock').de.get('x').sur, true, 'témoin');
  assert.equal(resoudre(s, [{ objective: 'o', holder: 'Steve', value: 3 }], 'direct', 'bedrock').de.get('x')?.sur, true, 'aller : porteur fictif ↔ nom Java');
  // UUID d'entité Java recopié en porteur fictif de même texte : ni conservation prouvée, ni ajout (contrôle réel J04 du 14/12)
  const u = '6e573b5d-1bbd-4efc-970c-e65ca10f73c2', e = [{ id: 'e', locator: { kind: 'score', objective: 'o', holder: u }, expected: { objective: 'o', holder: u, value: 7 }, aspects: { value: { direct: 'NE:entity-holder-identity-not-mappable', roundtrip: 'EQUAL' } } }];
  const l = [{ objective: 'o', holder: u, kind: 'fake', value: 7 }, { objective: 'o', holder: 'autre', kind: 'fake', value: 7 }], x = resoudre(e, l, 'direct', 'java');
  assert.equal(x.de.get('e').sur, false, 'jamais une conservation prouvée'); assert.ok(x.expliquees.has(l[0]), 'pas un ajout'); assert.ok(!x.expliquees.has(l[1]), 'un autre porteur fictif reste un ajout');
});

test('K08 (I) : correspondance de carte transmise au comparateur récursif (carte dans une boîte)', async () => {
  const { comparerDetail } = await import('../../lib/details-objet.mjs');
  const cartes = { src: new Map([['1', { scale: 0, x: 0, z: 0, dim: OW }]]), dst: new Map([['5', { scale: 0, x: 0, z: 0, dim: OW }], ['6', { scale: 0, x: 0, z: 0, dim: OW }]]), paires: new Map([['1', { cible: { id: '6' }, ecart: 0 }]]) };
  const boite = (id) => [{ id: 'minecraft:filled_map', count: 1, slot: 0, details: { 'minecraft:map_id': `carte:${id}` } }];
  assert.equal(comparerDetail('java', 'minecraft:container', boite('1'), [{ id: 'minecraft:filled_map', count: 1, slot: 0, details: { 'minecraft:map_id': 'carte:5' } }], cartes).ok, false, 'mal référencée : écart à toute profondeur');
  assert.equal(comparerDetail('java', 'minecraft:container', boite('1'), [{ id: 'minecraft:filled_map', count: 1, slot: 0, details: { 'minecraft:map_id': 'carte:6' } }], cartes).ok, true);
  const src = fs.readFileSync(path.join(TOOLS, 'families', 'item_stack.mjs'), 'utf8'); assert.match(src, /JSON\.stringify\(attDetails\)\.includes\('"carte:'\)/, 'tables chargées dès qu’une carte est référencée à toute profondeur');
});

// ═════════════════════════════ E — comptabilité et gravité ═════════════════════════════
test('H10 (E) : une unité réelle = une catégorie — pot de fleurs propre à l’édition : non jugé, pas jugé ET non jugé', async () => {
  const { evaluate } = await import('../../families/block_entity.mjs');
  const s = { locator: { dim: OW, ajouts: true }, expected: { chunks: ['0,0'] }, aspects: { added: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
  const v = (await evaluate(s, { sourceEdition: 'java', direct: view('bedrock', bedrock({ chunks: { '0,0,0': { 44: VERSION, 49: be({ id: 'FlowerPot', x: 1, y: 2, z: 3 }) } } })), roundtrip: null, _beSource: new Map() })).added.direct;
  assert.equal(v.evidence.judged + v.evidence.not_judged, 1, `dénominateur 1 (avant : 2) — ${JSON.stringify(v.evidence)}`);
});

test('L07 (E) : aucune propriété jugeable — le verdict non évalué garde son périmètre et ses motifs', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs');
  const v = crossData('block_entity', 'java', facts('java', { id: 'minecraft:barrel', Foo: 1, Bar: 2 }), facts('bedrock', { id: 'Barrel' }), ['minecraft:barrel']);
  assert.equal(st(v), 'NE', 'avant : null — aucun compte'); assert.equal(v.evidence.not_judged, 3, 'id, Foo, Bar'); assert.equal(v.evidence.judged, 0);
});

test('L01 (E) : nom d’une abeille en ruche changé — même gravité qu’un nom d’entité (pas « mineur »)', async () => {
  const { keyDetail } = await import('../../lib/key-detail.mjs');
  const ab = (nom, plus = []) => JSON.stringify([{ ActorIdentifier: 'minecraft:bee<>', TicksLeftToStay: 100, SaveData: { CustomName: nom, definitions: ['+minecraft:bee', ...plus] } }]);
  // R115-16 : le témoin comparait la même abeille à elle-même (aucune différence) ; la différence neutre est un groupe de trajet que le jeu repose (bee.json)
  assert.equal(keyDetail('Occupants', ab('Maya', ['+find_hive']), ab('Maya'), 'bedrock'), 'MINOR', 'témoin : seul un groupe reposé par le jeu diffère');
  assert.equal(keyDetail('Occupants', ab('Maya', ['+find_hive']), ab('Willy'), 'bedrock'), null, 'neutre ET grave : la gravité du nom reste');
  assert.equal(keyDetail('Occupants', ab('Maya'), ab('Willy'), 'bedrock'), null, 'avant : MINOR');
});

// ═════════════════════════════ G — commandes ; I — découverte ; F — conflits ═════════════════════════════
test('F07, K06, L03 (G) : commande Bedrock — forme source, règle de jeu propre à Bedrock, équivalence non établie', async () => {
  const { analyserCommande } = await import('../../lib/commandes.mjs');
  const e = (t) => analyserCommande('bedrock', t).etat;
  assert.equal(e('gamerule'), 'transposable', 'consultation');
  assert.equal(e('gamerule showcoordinates true'), 'incompatible', 'règle propre à Bedrock (avant : transposable)');
  assert.equal(e('gamerule dodaylightcycle false'), 'transposable', 'témoin : règle commune');
  assert.equal(e('time sett 5'), 'indetermine', 'mot fixe faux : forme source invalide (avant : transposable)');
  assert.equal(e('scoreboard players set @a'), 'indetermine', 'arguments obligatoires manquants (avant : transposable)');
  assert.equal(e('scoreboard players set @a o 5'), 'transposable', 'témoin');
  assert.equal(e('camerashake add @a 1 1'), 'incompatible');
  assert.equal(e('scoreboard players random @a o 1 5'), 'incompatible', 'sous-commande absente de Java');
});

test('L11 (I) : dimensions imbriquées — `alpha/region` et `alpha/beta/region` découvertes ensemble', async () => {
  const os = await import('node:os'); const { JavaWorld } = await import('../../lib/java/world.mjs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-l11-'));
  for (const p of ['dimensions/test/alpha/region', 'dimensions/test/alpha/beta/region']) fs.mkdirSync(path.join(d, p), { recursive: true });
  const ids = new JavaWorld(d).dimensions().map((x) => x.id);
  assert.ok(ids.includes('test:alpha') && ids.includes('test:alpha/beta'), `avant : beta masquée par la région du parent — ${ids}`);
  fs.rmSync(d, { recursive: true, force: true });
});

test('N04 (F) : doublons — permuter l’ordre de lecture des entités ne change ni l’appariement ni les écarts', async () => {
  const { match } = await import('../../families/entity.mjs');
  const s = [{ id: 'a', locator: { dim: OW, pos: [0, 64, 0] }, expected: { id: 'minecraft:pig', targets: ['minecraft:pig'], data: { Age: '0' } } }];
  const t = (age) => ({ dim: OW, facts: { id: 'minecraft:pig', pos: [0, 64, 0], data: { Age: age } } });
  // deux candidats à égalité parfaite (même place, une clé différente chacun) : seul l'ordre de lecture les départageait
  const res = permutations([t('5'), t('9')]).map((l) => match(s, l, 'roundtrip', 'java').get('a').facts.data.Age);
  assert.equal(new Set(res).size, 1, `même cible quel que soit l’ordre (${res})`);
  // deux vaches superposées, sans UUID gardé : l'attribut tiré au hasard revient en précision 32 bits, à côté d'un attribut par défaut réécrit —
  // chacune retrouve la SIENNE, quels que soient l'ordre et les UUID (contrôle réel J01 du 14/12 : 8 paires croisées, 16 fausses pertes majeures)
  const attr = (v, plus = []) => JSON.stringify([...plus, { base: 16, id: 'minecraft:follow_range', modifiers: [{ amount: v, id: 'minecraft:random_spawn_bonus', operation: 'add_multiplied_base' }] }]);
  for (const nom of [undefined, 'Marguerite']) {
    const V = [0.03167271406348247, 0.10106067339401321], d = (a) => ({ attributes: a }), n = nom ? { custom_name: nom } : {};
    const sv = V.map((v, i) => ({ id: `v${i}`, locator: { dim: OW, pos: [0, 64, 0] }, expected: { id: 'minecraft:cow', targets: ['minecraft:cow'], ...n, data: d(attr(v)), sem: d(attr(v)) } }));
    for (const [u0, u1] of [['1', '2'], ['2', '1']]) for (const l of permutations(V.map((v, i) => { const a = attr(Math.fround(v), [{ base: 10, id: 'minecraft:max_health' }]); return { dim: OW, n: i, facts: { id: 'minecraft:cow', ...n, uuid: [u0, u1][i], pos: [0, 64, 0], data: d(a), sem: d(a) } }; }))) {
      const m = match(sv, l, 'roundtrip', 'java'); assert.deepEqual([m.get('v0').n, m.get('v1').n], [0, 1], 'jamais croisées');
    }
  }
});
