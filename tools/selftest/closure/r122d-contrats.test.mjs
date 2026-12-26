// Mission R122d — audit indépendant n° 7 de la notation (19/12/2026), corrections validées par l'utilisateur. Chaque test commence par la cause qu'il
// ferme (tools/selftest/fautes-r122d.mjs y réintroduit une faute par invariant) ; chaque test a un témoin. Rapport et sondes : _work-banc-mutations/audit-agent-7/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, ARBRE_COMMANDES, javaWorld, bedrockWorld, view, run, bEmpty, writeJavaPlayer } from './helpers.mjs';
import { dossierTemporaire, OW, sectionJ, chunkJ, mondeJava, sujetsDe, vue, noter, court } from './mondes-r115.mjs';
import { prismarine } from '../../lib/nbt.mjs';
import { decodeSubChunk } from '../../lib/bedrock/world.mjs';
const imp = (p) => import(`../../${p}`);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const ne = (x) => (x?.evaluated ? x.status : `NE:${x?.reason}`);
const ok = (v) => (v === null ? 'NE' : v.ok ? 'PASS' : 'FAIL');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Notation SYNTHÉTIQUE authentifiable (registre, lignes, résumé recompté) puis VRAI tri (impact-report.mjs) ; renvoie { code, json, sortie }. */
async function trier(lignes, { cellule = null, monde = 'B01@1.0' } = {}) {
  const dir = dossierTemporaire('mccb-r122d-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
  const texte = Buffer.from([{ world: monde, source_edition: 'bedrock', java_reference: ref }, ...lignes.map((l) => l.sujet)].map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(fx, zlib.gzipSync(texte));
  const rows = lignes.map((l) => l.row), res = zlib.gzipSync(rows.map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(path.join(dir, 'results.jsonl.gz'), res);
  const { recompter } = await imp('lib/verif-notation.mjs'), { compteurs, couverture } = recompter(rows); const n = ({ not_evaluated, ...counts }) => ({ counts, not_evaluated });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ world: monde, converter: 'x', direct_run: 'a', roundtrip_run: 'b', families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(res), subjects: rows.length }, fixtures: { file: path.relative(REPO, fx).replace(/\\/g, '/'), file_sha256: sha(fs.readFileSync(fx)), content_sha256: sha(texte) }, grading: { mode: 'dev' }, editions_detectees: { direct: 'java', roundtrip: 'bedrock' },
    java_oracle: { authenticated: true, problems: [], reports: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c' }, game: { jar_sha256: 'j', classpath_sha256: 'p', library_problems: [], environnement: 'e' }, mondes_normalises: { direct: 'e' } }, couverture_interne: couverture,
    ...(cellule ? { cellule } : {}), summary: Object.entries(compteurs).map(([k, c]) => { const [family, aspect, level] = k.split('|'); return { family, aspect, level, ...n(c) }; }) }));
  const p = spawnSync(process.execPath, [path.join(REPO, 'tools', 'results', 'impact-report.mjs'), dir, '--json', path.join(dir, 'i.json'), '--md', path.join(dir, 'i.md')], { encoding: 'utf8' });
  return { code: p.status, sortie: `${p.stdout}${p.stderr}`, json: p.status === 0 ? JSON.parse(fs.readFileSync(path.join(dir, 'i.json'), 'utf8')) : null, md: p.status === 0 ? fs.readFileSync(path.join(dir, 'i.md'), 'utf8') : '', summary: JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8')) };
}
const NE_ = { evaluated: false, status: null, reason: 'n' };
const ligne = (id, family, aspect, direct, roundtrip, sujet = {}) => ({ sujet: { id, family, locator: { dim: OW, pos: [0, 0, 0] }, expected: {}, aspects: { [aspect]: { direct: 'x', roundtrip: 'x' } }, ...sujet }, row: { id, family, aspects: { [aspect]: { direct, behavior: NE_, roundtrip } } } });
const U = { evaluated: true, status: 'UNSUPPORTED', rule: 'cell.source-format-not-supported', evidence: {} };
const NPC = { verdict: 'UNSUPPORTED', motif: 'source-format-not-supported', preuves: { journal: '0 chunks converted', sortie_chunks: 0, source_regions_sous_dimensions: 6, source_regions_racine: 0, format: 'Java 26.x dimensions/<espace>/<dimension>/region' } };
const classeDe = (j, niveau) => { const l = j.levels[niveau]; return Object.keys(l).filter((c) => l[c].count).join(','); };

// ── bloc : helper commun aux contrats R122b ─────────────────────────────────────────────────────
const sujetBloc = (attendu, aspects) => ({ id: 'b', family: 'block', locator: { dim: OW, pos: [0, 64, 0] },
  expected: { ...attendu, targets: attendu.targets || [attendu.name] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, ...(aspects || { state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' } }) } });
async function bloc(src, attendu, direct, retour, aspects) {
  const { evaluate } = await imp('families/block.mjs');
  const autre = src === 'java' ? 'bedrock' : 'java';
  const lire = (ed, b) => (ed === 'java' ? { blockAt: async () => b } : { blockAt: () => b });
  const ctx = { sourceEdition: src, direct: direct === undefined ? { edition: autre, world: null } : { edition: autre, world: lire(autre, direct) },
    roundtrip: retour === undefined ? null : { edition: src, world: lire(src, retour) } };
  return evaluate(sujetBloc(attendu, aspects), ctx);
}

const etatDe = (v) => (v === null ? 'NE' : v.ok ? 'PASS' : 'FAIL');

test('R122d-A0 : livre écrit — le seul drapeau `resolved`, sans page résoluble, est TECHNIQUE (le jeu le régénère) ; une vraie différence reste CRITIQUE', async () => {
  const { livreSeulResolved } = await imp('families/item_stack.mjs');
  const L = (o) => JSON.stringify(['c', { author: ['s', 'MCCB'], pages: ['l', [['c', { raw: ['s', o.page ?? 'Jour 1'] }]]], ...(o.resolved ? { resolved: ['n', '1'] } : {}), title: ['c', { raw: ['s', o.titre ?? 'Carnet'] }] }]);
  assert.equal(livreSeulResolved(L({}), L({ resolved: true })), true, 'Chunker J04 : 470 livres identiques sauf `resolved` (avant : CRITIQUES)');
  assert.equal(livreSeulResolved(L({ titre: 'Autre' }), L({ resolved: true })), false, 'témoin : titre changé');
  assert.equal(livreSeulResolved(L({ page: '"Jour 1"' }), L({ resolved: true })), false, 'témoin : page réécrite (UMT J04 : guillemets) reste CRITIQUE');
  const resoluble = JSON.stringify(['c', { pages: ['l', [['c', { raw: ['c', { selector: ['s', '@p'] }] }]]], resolved: ['n', '1'] }]);
  assert.equal(livreSeulResolved(resoluble.replace(',"resolved":["n","1"]', ''), resoluble), false, 'témoin : page résoluble (sélecteur) — le drapeau change ce qu’on lit');
  const fam = fs.readFileSync(path.join(REPO, 'tools', 'families', 'item_stack.mjs'), 'utf8');
  assert.match(fam, /livreSeulResolved\(gameRead\(gotC, \{ cle: comp \}\), gameRead\(expC, \{ cle: comp \}\)\) \? r\(FAIL, 'item_stack\.component\.roundtrip\.resolved-only', \{ technical_only: true/, 'retour : écart compté, preuve technical_only');
  const P = (te) => ({ evaluated: true, status: 'FAIL', rule: 'item_stack.component.roundtrip.resolved-only', evidence: { ...(te ? { technical_only: true } : {}), observed: 'x' } });
  const t = await trier([ligne('B01@1.0/item_stack/000001', 'item_stack', 'component:minecraft:written_book_content', NE_, P(true))]); assert.equal(t.code, 0, t.sortie);
  assert.equal(classeDe(t.json, 'roundtrip'), 'TECHNICAL', 'tri : TECHNIQUE');
  const w = await trier([ligne('B01@1.0/item_stack/000001', 'item_stack', 'component:minecraft:written_book_content', NE_, P(false))]); assert.equal(classeDe(w.json, 'roundtrip'), 'CRITICAL', 'témoin : livre changé, CRITIQUE');
});

test('R122d-ETAT : comptage multiple (décision de l’utilisateur) — l’état d’un bloc perdu ou remplacé compte AUSSI à l’aller, dans les deux sens', async () => {
  const esc = { name: 'minecraft:stone_stairs', props: { facing: 'east', half: 'bottom', shape: 'straight', waterlogged: 'false' } };
  const perdu = await bloc('java', esc, { name: 'minecraft:air', states: {}, layer1: null }, { name: 'minecraft:air', props: {} });
  assert.deepEqual([ne(perdu.identity.direct), ne(perdu.state.direct), ne(perdu.state.roundtrip)], ['FAIL', 'FAIL', 'FAIL'], 'J → B : bloc perdu, état perdu (avant : NE state-not-in-neutral-table)');
  const rempl = await bloc('java', esc, { name: 'minecraft:stone', states: {} });
  assert.equal(ne(rempl.state.direct), 'FAIL', 'J → B : remplacé par un autre bloc');
  const b = { name: 'minecraft:stone_stairs', states: { upside_down_bit: 0, weirdo_direction: 0 } };
  const bj = await bloc('bedrock', b, { name: 'minecraft:air', props: {} }, { name: 'minecraft:air', states: {} });
  assert.deepEqual([ne(bj.state.direct), ne(bj.state.roundtrip)], ['FAIL', 'FAIL'], 'B → J : même règle, aller et retour');
  const garde = await bloc('bedrock', b, { name: 'minecraft:stone_stairs', props: { facing: 'east', half: 'bottom', shape: 'straight', waterlogged: 'false' } });
  assert.notEqual(ne(garde.state.direct), 'FAIL', 'témoin : bloc gardé, état jugé par la table');
});

test('R122d-ETAT : terrain — une cellule de bloc perdue ou remplacée compte dans `blocks` ET dans `states`, aux deux niveaux ; transitoire et tête ↔ corps exceptés', async () => {
  const ch = (f) => chunkJ([sectionJ(0, f)]);
  const jug = async (fs_, ft) => { const src = await mondeJava({ chunks: { [OW]: { '0,0': ch(fs_) } } }); const sujets = await sujetsDe('terrain', 'java', src);
    return (await noter('terrain', sujets, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': ch(ft) } } })) })).find(({ s }) => s.locator.chunk?.join() === '0,0').res; };
  const pierre = (i) => (i < 16 ? 'minecraft:stone' : 'minecraft:air');
  const perdu = await jug(pierre, (i) => (i < 8 ? 'minecraft:stone' : 'minecraft:air'));
  assert.deepEqual([ne(perdu.blocks.roundtrip), ne(perdu.states.roundtrip)], ['PARTIAL', 'PARTIAL'], 'retour : 8 pierres perdues — blocs ET états (avant : états PASS, cellules perdues hors du compte)');
  assert.equal(perdu.states.roundtrip.evidence?.wrong, 8, 'un état perdu par bloc perdu');
  const remplace = await jug(pierre, (i) => (i < 16 ? 'minecraft:dirt' : 'minecraft:air'));
  assert.deepEqual([ne(remplace.blocks.roundtrip), ne(remplace.states.roundtrip)], ['FAIL', 'FAIL'], 'retour : blocs remplacés');
  const btn = (p) => (i) => (i === 0 ? `minecraft:stone_button[face=floor,facing=north,powered=${p}]` : i < 16 ? 'minecraft:stone' : 'minecraft:air');
  assert.equal(ne((await jug(btn('true'), btn('false'))).states.roundtrip), 'PASS', 'témoin : bouton relâché (transitoire)');
  const kelp = (n) => (i) => (i === 0 ? n : i < 16 ? 'minecraft:stone' : 'minecraft:air');
  assert.equal(ne((await jug(kelp('minecraft:kelp_plant'), kelp('minecraft:kelp[age=3]'))).states.roundtrip), 'PASS', 'témoin : tête ↔ corps');
  assert.equal(ne((await jug(pierre, pierre)).states.roundtrip), 'PASS', 'témoin : identique');
});

test('R122d-A1 : aller B → J — murs, `in_wall` et sortie du comparateur jugés côté Java par l’image de la table (symétrique de J → B)', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const BW = (o) => ({ name: 'minecraft:cobblestone_wall', states: { wall_connection_type_north: 'none', wall_connection_type_south: 'none', wall_connection_type_east: 'none', wall_connection_type_west: 'none', wall_post_bit: 1, ...o } });
  const JW = (o) => ({ name: 'minecraft:cobblestone_wall', props: { north: 'none', south: 'none', east: 'none', west: 'none', up: 'true', waterlogged: 'false', ...o } });
  assert.equal(etatDe(etatDirect('bedrock', BW({ wall_connection_type_north: 'tall' }), JW({}))), 'FAIL', 'mur : connexion perdue (avant : non jugée)');
  assert.equal(etatDe(etatDirect('bedrock', BW({ wall_connection_type_north: 'tall' }), JW({ north: 'tall' }))), 'PASS', 'témoin : image de la table');
  assert.equal(etatDe(etatDirect('bedrock', BW({ wall_post_bit: 0, wall_connection_type_east: 'short', wall_connection_type_west: 'short' }), JW({ east: 'low', west: 'low' }))), 'FAIL', 'mur : poteau ajouté');
  const G = (b, j) => etatDe(etatDirect('bedrock', { name: 'minecraft:fence_gate', states: { 'minecraft:cardinal_direction': 'north', in_wall_bit: b, open_bit: 0 } }, { name: 'minecraft:oak_fence_gate', props: { facing: 'north', in_wall: j, open: 'false', powered: 'false' } }));
  assert.deepEqual([G(1, 'false'), G(1, 'true')], ['FAIL', 'PASS'], 'portillon in_wall');
  const C = (n, lit, p) => etatDe(etatDirect('bedrock', { name: `minecraft:${n}_comparator`, states: { 'minecraft:cardinal_direction': 'north', output_lit_bit: lit, output_subtract_bit: 0 } }, { name: 'minecraft:comparator', props: { facing: 'north', mode: 'compare', powered: p } }));
  assert.deepEqual([C('powered', 1, 'false'), C('powered', 1, 'true')], ['FAIL', 'PASS'], 'comparateur : sortie allumée');
  const R = (p) => etatDe(etatDirect('bedrock', { name: 'minecraft:powered_repeater', states: { 'minecraft:cardinal_direction': 'north', repeater_delay: 0 } }, { name: 'minecraft:repeater', props: { delay: '1', facing: 'north', locked: 'false', powered: p } }));
  assert.equal(R('false'), 'PASS', 'témoin : répéteur, signal porté par le nom (non mesuré côté Bedrock), inchangé');
});

test('R122d-A2 : aller J → B, comparateur — une erreur de nom ET de bit échoue (avant : passait), une erreur de nom seule reste non jugée', { skip: RAPPORTS }, async () => {
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  const cmp = { name: 'minecraft:comparator', props: { facing: 'north', mode: 'compare', powered: 'true' } };
  const B = (n, lit) => etatDe(etatDirect('java', cmp, { name: `minecraft:${n}_comparator`, states: { 'minecraft:cardinal_direction': 'north', output_subtract_bit: 0, output_lit_bit: lit } }));
  assert.equal(B('unpowered', 0), 'FAIL', 'nom ET bit faux (avant : PASS)');
  assert.equal(B('powered', 0), 'FAIL', 'bit seul faux (R122c-A1)');
  assert.equal(B('unpowered', 1), 'PASS', 'nom seul (R122b-P2D : signal porté par le nom, non mesuré)');
  assert.equal(B('powered', 1), 'PASS', 'témoin : exact');
});

test('R122d-A3 : états transitoires — catalyseur sculk `bloom`, tonneau `open`, capteur de lumière `power` (jar 26.3) dérivés au retour Java, non jugés à l’aller ; côté Bedrock `bloom`, `open_bit` du tonneau', { skip: RAPPORTS }, async () => {
  const preuve = fs.readFileSync(path.join(REPO, 'docs', 'reference', 'java-ticks-transitoires-26.3-r122d.txt'), 'utf8');
  assert.match(preuve, /SculkCatalystBlock/); assert.match(preuve, /BarrelBlock/); assert.match(preuve, /DaylightDetectorBlock/);
  const rt = async (a, b) => ne((await bloc('java', a, undefined, b)).state.roundtrip);
  assert.equal(await rt({ name: 'minecraft:sculk_catalyst', props: { bloom: 'true' } }, { name: 'minecraft:sculk_catalyst', props: { bloom: 'false' } }), 'ADAPTED', 'catalyseur');
  assert.equal(await rt({ name: 'minecraft:barrel', props: { facing: 'north', open: 'true' } }, { name: 'minecraft:barrel', props: { facing: 'north', open: 'false' } }), 'ADAPTED', 'tonneau');
  assert.equal(await rt({ name: 'minecraft:daylight_detector', props: { inverted: 'false', power: '7' } }, { name: 'minecraft:daylight_detector', props: { inverted: 'false', power: '0' } }), 'ADAPTED', 'capteur de lumière (recalculé toutes les 20 ticks)');
  assert.equal(await rt({ name: 'minecraft:barrel', props: { facing: 'north', open: 'true' } }, { name: 'minecraft:barrel', props: { facing: 'south', open: 'true' } }), 'FAIL', 'témoin : orientation du tonneau');
  const G = await imp('lib/etats-geyser.mjs');
  assert.equal(etatDe(G.etatDirect('java', { name: 'minecraft:barrel', props: { facing: 'north', open: 'true' } }, { name: 'minecraft:barrel', states: { facing_direction: 2, open_bit: 0 } })), 'PASS', 'aller J → B : open_bit du tonneau non jugé');
  assert.equal(etatDe(G.etatDirect('java', { name: 'minecraft:oak_trapdoor', props: { facing: 'north', half: 'bottom', open: 'true', powered: 'false', waterlogged: 'false' } }, { name: 'minecraft:trapdoor', states: { direction: 3, upside_down_bit: 0, open_bit: 0 } })), 'FAIL', 'témoin : open_bit de la trappe toujours jugé');
  assert.equal(G.cleBDeriveeAuRetour('minecraft:barrel', 'open_bit'), true, 'retour Bedrock : tonneau dérivé');
  assert.equal(G.cleBDeriveeAuRetour('minecraft:wooden_door', 'open_bit'), false, 'témoin : porte jugée');
  assert.equal(G.cleBDeriveeAuRetour('minecraft:sculk_catalyst', 'bloom'), true, 'retour Bedrock : catalyseur dérivé');
});

test('R122d-A4 : dimension de datapack — mêmes exceptions que le terrain au retour Java (états transitoires, tête ↔ corps)', async () => {
  const cd = await imp('families/custom_dimension.mjs');
  assert.equal(cd.memeEtatAuRetour('minecraft:stone_button[face=wall,facing=north,powered=true]', 'minecraft:stone_button[face=wall,facing=north,powered=false]'), true, 'bouton relâché : transitoire (avant : section en écart)');
  assert.equal(cd.memeEtatAuRetour('minecraft:kelp_plant', 'minecraft:kelp[age=3]'), true, 'tête ↔ corps');
  assert.equal(cd.memeEtatAuRetour('minecraft:cave_vines_plant[berries=true]', 'minecraft:cave_vines[age=3,berries=false]'), false, 'témoin : baies perdues');
  assert.equal(cd.memeEtatAuRetour('minecraft:cobblestone_wall[east=none,north=tall,south=none,up=true,waterlogged=false,west=none]', 'minecraft:cobblestone_wall[east=none,north=none,south=none,up=true,waterlogged=false,west=none]'), false, 'témoin : mur (voisinage jugé)');
  const sa = Array(4096).fill('minecraft:air'); sa[5] = 'minecraft:stone_button[face=wall,facing=north,powered=true]';
  const sb = [...sa]; sb[5] = 'minecraft:stone_button[face=wall,facing=north,powered=false]';
  assert.equal(cd.memeSectionAuRetour(sa, sb), true); sb[6] = 'minecraft:stone'; assert.equal(cd.memeSectionAuRetour(sa, sb), false, 'témoin : bloc ajouté');
  const fam = fs.readFileSync(path.join(REPO, 'tools', 'families', 'custom_dimension.mjs'), 'utf8');
  assert.match(fam, /if \(bad\.length && ctx\._cdSourceWorld\) \{/, 'évaluation : sections réexaminées cellule par cellule');
  assert.match(fam, /bad = bad\.filter\(\(y\) => \{ const a = srcC\.get\(Number\(y\)\); return !\(a && a\.hash === exp\[y\] && memeSectionAuRetour\(/, 'empreinte de la source vérifiée contre le registre');
});

test('R122d-A5 : `entity.item_details` (objet au sol) MAJEUR, comme `entity.details`', async () => {
  const F = { evaluated: true, status: 'FAIL', rule: 'r', evidence: { observed: 'no matching entity' } };
  const t = await trier([ligne('B01@1.0/entity/000001', 'entity', 'item_details', F, NE_)]); assert.equal(t.code, 0, t.sortie);
  assert.equal(classeDe(t.json, 'direct'), 'MAJOR', 'avant : MINEUR par défaut');
  const w = await trier([ligne('B01@1.0/entity/000001', 'entity', 'details', F, NE_)]); assert.equal(classeDe(w.json, 'direct'), 'MAJOR', 'témoin');
});

test('R122d-A6 : `allow_op_features` TECHNIQUE seulement sans événement de clic ; alerte « monde vide » affichée ; documents conformes au code', async () => {
  const P = { evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { differing_keys: ['allow_op_features'], added: ['allow_op_features'], lost: [], changed: [] } };
  const clic = { expected: { id: 'minecraft:sign', data: { front_text: '{"messages":[{"text":"x","click_event":{"action":"run_command","command":"/say x"}}]}' } } };
  const a = await trier([ligne('B01@1.0/block_entity/000001', 'block_entity', 'data', NE_, P, clic)]); assert.equal(a.code, 0, a.sortie);
  assert.equal(classeDe(a.json, 'roundtrip'), 'MAJOR', 'panneau à clic : le drapeau rend la commande exécutable (jar 26.3 SignBlockEntity) — avant : TECHNIQUE');
  const b = await trier([ligne('B01@1.0/block_entity/000001', 'block_entity', 'data', NE_, P, { expected: { id: 'minecraft:sign', data: { front_text: '{"messages":["x"]}' } } })]);
  assert.equal(classeDe(b.json, 'roundtrip'), 'TECHNICAL', 'témoin : sans clic (J04 : 472 panneaux)');
  const C = await imp('lib/cellule-npc.mjs');
  const s = { cellule: NPC, summary: [{ family: 'block', aspect: 'identity', level: 'direct', counts: { UNSUPPORTED: 5 }, not_evaluated: 0 }] };
  assert.match(C.texteCellule({ cellule: NPC, levels: {} }, s, 'direct', { vide: C.mondeVide(s) }), /^NON PRISE EN CHARGE .*⚠ monde vide$/, 'alerte affichée (KNOWN_LIMITATIONS § 1.14)');
  assert.doesNotMatch(C.texteCellule({ cellule: NPC, levels: {} }, s, 'direct', {}), /monde vide/, 'témoin : sans alerte demandée');
});

// Documents à la racine du dépôt (absents de la copie jetable du banc de fautes : test hors contrats, sauté là-bas)
const DOCS = path.join(REPO, 'METHODOLOGY.md');
test('Documents (R122d-A6) : METHODOLOGY et KNOWN_LIMITATIONS conformes au code', { skip: fs.existsSync(DOCS) ? false : 'documents racine absents (copie jetable)' }, async () => {
  const met = fs.readFileSync(DOCS, 'utf8'), kl = fs.readFileSync(path.join(REPO, 'KNOWN_LIMITATIONS.md'), 'utf8');
  assert.doesNotMatch(met, /Exactly four rules/, 'METHODOLOGY : plus « quatre règles » (le code en a huit)');
  assert.match(met, /Exactly eight rules/); assert.match(met, /\(8\) a floating text/, "huitième règle ADAPTED : texte flottant porté par un pack (R127-9)");
  assert.doesNotMatch(kl, /command translations are NOT_EVALUATED/, 'KNOWN_LIMITATIONS § 1.2 à jour');
  assert.doesNotMatch(kl, /state of a block REPLACED by another block at the forward step \(no state reference/, 'exclusion retirée (R122d-ETAT)');
});
