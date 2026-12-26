// Mission R122c — contre-audit n° 6 de la notation (19/12/2026), corrections appliquées avec l'accord de l'utilisateur. Chaque test commence par la
// cause qu'il ferme (tools/selftest/fautes-r122c.mjs y réintroduit une faute par invariant) ; chaque test a un témoin. Rapport et sondes :
// _work-banc-mutations/audit-agent-6/ (RAPPORT.md, transitoires.mjs, sonde-be-etat.mjs, classes-approx.mjs).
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
  const dir = dossierTemporaire('mccb-r122c-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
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

test('R122c-P0-1 : tri par gravité — une cellule NON PRISE EN CHARGE est dite telle (motif, preuves), jamais « 0 · 0 · 0 »', async () => {
  const t = await trier([ligne('B01@1.0/block/000001', 'block', 'identity', U, U)], { cellule: NPC });
  assert.equal(t.code, 0, t.sortie);
  assert.deepEqual(t.json.cellule, NPC, 'le tri recopie le verdict de cellule (avant : absent, la cellule se lisait parfaite)');
  assert.match(t.sortie, /NON PRISE EN CHARGE \(source-format-not-supported\)/, 'ligne de console');
  assert.doesNotMatch(t.sortie, /CRITICAL 0 · MAJOR 0/, 'aucun compteur à 0 présenté comme résultat');
  assert.match(t.md, /NON PRISE EN CHARGE/, 'rapport par monde');
  const incoherent = await trier([ligne('B01@1.0/block/000001', 'block', 'identity', U, U)]);
  assert.equal(incoherent.code, 2, 'assertions UNSUPPORTED sans verdict de cellule : tri refusé');
  const temoin = await trier([ligne('B01@1.0/block/000001', 'block', 'identity', { evaluated: true, status: 'FAIL', rule: 'r', evidence: {} }, NE_)]);
  assert.equal(temoin.code, 0, temoin.sortie); assert.equal(temoin.json.cellule, undefined, 'témoin : cellule ordinaire'); assert.equal(classeDe(temoin.json, 'direct'), 'MAJOR');
});

test('R122c-P0-1 : comparatif — case « NON PRISE EN CHARGE » à la place des compteurs, hors part non évaluée ; « monde vide » juste ; rendu partagé avec le tri', async () => {
  const C = await imp('lib/cellule-npc.mjs');
  const s = { cellule: NPC, summary: [{ family: 'block', aspect: 'identity', level: 'direct', counts: { PASS: 0, FAIL: 0, UNSUPPORTED: 5 }, not_evaluated: 1 }] };
  const j = { cellule: NPC, levels: { direct: { CRITICAL: { count: 0 }, MAJOR: { count: 0 }, MINOR: { count: 0 } } } };
  const txt = C.texteCellule(j, s, 'direct', { vide: C.mondeVide(s) });
  assert.match(txt, /^NON PRISE EN CHARGE \(source-format-not-supported\)/); assert.match(txt, /0 chunks converted/); assert.match(txt, /6 région/);
  assert.doesNotMatch(txt, /0 · 0 · 0/, 'avant : « 0 · 0 · 0 (non évalué 17 %) » — je2be J01–J05 lus comme parfaits');
  assert.equal(C.mondeVide(s), true, 'sortie aller sans chunk : monde vide (avant : faux, l’identité était UNSUPPORTED et non FAIL)');
  assert.deepEqual(C.incoherencesNonPrisEnCharge(s, j), [], 'tri et résumé concordants');
  assert.ok(C.incoherencesNonPrisEnCharge(s, { levels: {} }).length, 'tri sans verdict de cellule : cellule invalide');
  const ord = { summary: [{ family: 'block', aspect: 'identity', level: 'direct', counts: { PASS: 3, FAIL: 1 }, not_evaluated: 0 }] };
  assert.match(C.texteCellule({ levels: { direct: { CRITICAL: { count: 0 }, MAJOR: { count: 1 }, MINOR: { count: 0 } } } }, ord, 'direct', { vide: C.mondeVide(ord) }), /^0 · 1 · 0 \(non évalué 0 %/, 'témoin : cellule ordinaire');
  assert.equal(C.mondeVide({ summary: [{ family: 'block', aspect: 'identity', level: 'direct', counts: { PASS: 0, FAIL: 4 } }] }), true, 'témoin : monde vide ordinaire');
  // le comparatif DÉLÈGUE sa case au rendu partagé (il ne recompose plus les compteurs lui-même) et contrôle la cohérence tri / résumé
  const src = fs.readFileSync(path.join(REPO, 'tools', 'results', 'comparer-2026-11.mjs'), 'utf8');
  const corps = src.slice(src.indexOf('const cellule = (c, m, cote) => {'), src.indexOf('// Contre-audit r114 (A02) : couverture FINE'));
  assert.match(corps, /return texteCellule\(j, s, cote,/, 'case du comparatif = texteCellule');
  assert.doesNotMatch(corps, /p\('CRITICAL'\)/, 'aucun compteur recomposé hors du rendu partagé');
  assert.match(src, /pb\.push\(\.\.\.incoherencesNonPrisEnCharge\(s, j\)\)/, 'cohérence du verdict de cellule contrôlée');
  assert.match(src, /mondeVide\(lire\(/, 'alerte « monde vide » par la définition partagée');
});

test('R122c-P1-1 : dimension de datapack — un chunk perdu pèse ce que pèse un chunk de l’Overworld (MAJEUR), biomes et génération compris', async () => {
  const F = { evaluated: true, status: 'FAIL', rule: 'r', evidence: { observed: 'chunk-missing' } };
  for (const a of ['blocks', 'biomes', 'generation']) {
    const t = await trier([ligne('B01@1.0/custom_dimension/000001', 'custom_dimension', a, NE_, F)]); assert.equal(t.code, 0, t.sortie);
    assert.equal(classeDe(t.json, 'roundtrip'), 'MAJOR', `custom_dimension.${a} (avant : ${a === 'blocks' ? 'CRITIQUE par chunk' : 'MINEUR par défaut'})`);
    const te = await trier([ligne('B01@1.0/terrain/000001', 'terrain', a, NE_, F)]); assert.equal(classeDe(te.json, 'roundtrip'), 'MAJOR', `témoin : terrain.${a}`);
  }
  const ti = await trier([ligne('B01@1.0/custom_dimension/000001', 'custom_dimension', 'ticks', NE_, F)]); assert.equal(classeDe(ti.json, 'roundtrip'), 'MINOR', 'témoin : ticks au défaut MINEUR, comme terrain.ticks');
});

test('R122c-AOF : clé `allow_op_features` ajoutée par le convertisseur de données Java — TECHNIQUE (sans effet en jeu), comme le dit KNOWN_LIMITATIONS', async () => {
  const P = (keys) => ({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { differing_keys: keys, added: keys, lost: [], changed: [] } });
  const t = await trier([ligne('B01@1.0/block_entity/000001', 'block_entity', 'data', NE_, P(['allow_op_features']))]); assert.equal(t.code, 0, t.sortie);
  assert.equal(classeDe(t.json, 'roundtrip'), 'TECHNICAL', 'avant : MINEUR (J04 : 472 pour WorldSwitch, 472 pour Chunker)');
  // (R122e-B10 : `LastExecution`, témoin d'origine, est devenu TECHNIQUE — prouvé au jar 26.3 ; témoin remplacé par une clé sans règle)
  const w = await trier([ligne('B01@1.0/block_entity/000001', 'block_entity', 'data', NE_, P(['allow_op_features', 'SuccessCount']))]);
  assert.equal(classeDe(w.json, 'roundtrip'), 'MINOR', 'témoin : une autre clé garde sa classe');
});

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

test('R122c-P2T : états remis au repos par un tick programmé (jar 26.3) — paratonnerre, cible, pupitre, hurleur sculk, fabricateur, capteur sculk, sable suspect : dérivés au retour Java, sans référence à l’aller', { skip: RAPPORTS }, async () => {
  const preuve = path.join(REPO, 'docs', 'reference', 'java-ticks-transitoires-26.3-r122c.txt');
  assert.ok(fs.existsSync(preuve), 'preuve javap dans docs/reference');
  const rt = async (a, b) => ne((await bloc('java', a, undefined, b)).state.roundtrip);
  const cas = [
    [{ name: 'minecraft:lightning_rod', props: { facing: 'up', powered: 'true', waterlogged: 'false' } }, 'powered', 'false', 'LightningRodBlock'],
    [{ name: 'minecraft:waxed_exposed_lightning_rod', props: { facing: 'up', powered: 'true', waterlogged: 'false' } }, 'powered', 'false', 'LightningRodBlock (cuivre)'],
    [{ name: 'minecraft:target', props: { power: '7' } }, 'power', '0', 'TargetBlock'],
    [{ name: 'minecraft:lectern', props: { facing: 'north', has_book: 'true', powered: 'true' } }, 'powered', 'false', 'LecternBlock'],
    [{ name: 'minecraft:sculk_shrieker', props: { can_summon: 'false', shrieking: 'true', waterlogged: 'false' } }, 'shrieking', 'false', 'SculkShriekerBlock'],
    [{ name: 'minecraft:crafter', props: { crafting: 'true', orientation: 'north_up', triggered: 'false' } }, 'crafting', 'false', 'CrafterBlock'],
    [{ name: 'minecraft:sculk_sensor', props: { power: '9', sculk_sensor_phase: 'inactive', waterlogged: 'false' } }, 'power', '0', 'SculkSensorBlock.deactivate'],
    [{ name: 'minecraft:suspicious_sand', props: { dusted: '2' } }, 'dusted', '0', 'BrushableBlock'],
  ];
  for (const [src, k, v, classe] of cas) assert.equal(await rt(src, { ...src, props: { ...src.props, [k]: v } }), 'ADAPTED', `${classe} : ${src.name} ${k} (avant : FAIL)`);
  assert.equal(await rt(cas[3][0], { ...cas[3][0], props: { ...cas[3][0].props, has_book: 'false', powered: 'false' } }), 'FAIL', 'témoin : livre du pupitre perdu');
  assert.equal(await rt({ name: 'minecraft:redstone_wire', props: { east: 'none', north: 'none', power: '7', south: 'none', west: 'none' } }, { name: 'minecraft:redstone_wire', props: { east: 'none', north: 'none', power: '0', south: 'none', west: 'none' } }), 'FAIL', 'témoin : poudre de redstone (ni remise ni recalcul ; R122d-A3 : le capteur de lumière, recalculé toutes les 20 ticks, ne sert plus de témoin)');
  const rep = (p) => ({ name: 'minecraft:repeater', props: { delay: '1', facing: 'north', locked: 'false', powered: p } });
  assert.equal(await rt(rep('true'), rep('false')), 'FAIL', 'témoin : répéteur (DiodeBlock recalcule d’après le voisin ; R122b-C1)');
  const { etatDirect } = await imp('lib/etats-geyser.mjs');
  assert.equal(ok(etatDirect('java', cas[4][0], { name: 'minecraft:sculk_shrieker', states: { active: 0, can_summon: 0 } })), 'PASS', 'aller J → B : `active` du hurleur non jugé (transitoire)');
  assert.equal(ok(etatDirect('java', cas[4][0], { name: 'minecraft:sculk_shrieker', states: { active: 1, can_summon: 1 } })), 'FAIL', 'témoin : can_summon jugé');
  assert.equal(ok(etatDirect('bedrock', { name: 'minecraft:crafter', states: { crafting: 1, orientation: 'north_up', triggered_bit: 0 } }, { name: 'minecraft:crafter', props: { crafting: 'false', orientation: 'north_up', triggered: 'false' } })), 'PASS', 'aller B → J : `crafting` non jugé');
});

test('R122c-P2W : bloc noyé perdu de Bedrock vers Java — son eau compte (FAIL), comme de Java vers Bedrock ; bloc gardé non noyable : NOT_APPLICABLE', { skip: RAPPORTS }, async () => {
  const asp = { waterlog: { direct: 'WATERLOGGED', roundtrip: 'EQUAL' } };
  const src = { name: 'minecraft:stone_slab', states: { 'minecraft:vertical_half': 'bottom' }, layer1: 'minecraft:water', targets: ['minecraft:stone_slab'] };
  assert.equal(ne((await bloc('bedrock', src, { name: 'minecraft:air', props: {} }, undefined, asp)).waterlog.direct), 'FAIL', 'bloc perdu : eau perdue (avant : NOT_APPLICABLE)');
  assert.equal(ne((await bloc('bedrock', src, { name: 'minecraft:stone_slab', props: { type: 'bottom', waterlogged: 'true' } }, undefined, asp)).waterlog.direct), 'PASS', 'témoin : gardé noyé');
  const pierre = { name: 'minecraft:stone', states: {}, layer1: 'minecraft:water', targets: ['minecraft:stone'] };
  assert.equal(ne((await bloc('bedrock', pierre, { name: 'minecraft:stone', props: {} }, undefined, asp)).waterlog.direct), 'NOT_APPLICABLE', 'témoin : gardé, Java ne sait pas le noyer');
  const j = { name: 'minecraft:stone_stairs', props: { facing: 'east', half: 'bottom', shape: 'straight', waterlogged: 'true' } };
  assert.equal(ne((await bloc('java', j, { name: 'minecraft:air', states: {}, layer1: null }, undefined, asp)).waterlog.direct), 'FAIL', 'témoin : sens J → B (inchangé)');
});

test('R122c-P2X : objet au sol perdu — ses détails comptent (comptage multiple) ; progression d’XP omise par Bedrock = 0, comme le niveau', async () => {
  const { evaluate } = await imp('families/entity.mjs');
  const livre = JSON.stringify({ id: 'minecraft:written_book', count: 1, components: { 'minecraft:written_book_content': { title: { raw: 'Journal' }, author: 'MCCB', pages: [{ raw: 'un' }] } } });
  const sol = async (item) => { const s = { id: 'T@1.0/entity/000001', locator: { dim: OW, pos: [0, 64, 0] }, expected: { id: 'minecraft:item', sem: { Item: item }, data: {} }, aspects: { item_details: { direct: 'DETAIL', roundtrip: 'NE:x' } } };
    return ne((await evaluate(s, { sourceEdition: 'java', direct: { world: {} }, roundtrip: null, _entityMatch: { direct: new Map() } })).item_details.direct); };
  assert.equal(await sol(livre), 'FAIL', 'livre au sol perdu : détails perdus (avant : NOT_EVALUATED entity-not-found-judged-by-identity)');
  assert.equal(await sol(JSON.stringify({ id: 'minecraft:stone', count: 3 })), 'NE:entity-not-found-judged-by-identity', 'témoin : objet sans détail');
  // joueur : progression non écrite par la sortie Bedrock
  const jp = (xpp) => T.c({ Pos: T.ld([0, 64, 0]), Dimension: T.str('minecraft:overworld'), playerGameType: T.i(0), Inventory: T.lc([]), XpLevel: T.i(30), XpP: T.f(xpp) });
  const bp = (extra = {}) => T.c({ Pos: T.lf([0, 65.62, 0]), DimensionId: T.i(0), PlayerGameMode: T.i(0), Inventory: T.lc([]), EnderChestInventory: T.lc([]), Armor: T.lc([bEmpty(), bEmpty(), bEmpty(), bEmpty()]), Offhand: T.lc([bEmpty()]), PlayerLevel: T.i(30), ...extra });
  const un = async (xpp, t) => (await run('player', { source: javaWorld({ playerFiles: [writeJavaPlayer(jp(xpp))], level: T.c({}) }), sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ named: { '~local_player': t }, level: T.c({ GameType: T.i(0) }) })) }))[0].res.xp_progress.direct;
  assert.equal(ne(await un(0.9, bp())), 'FAIL', 'progression 0,9 non écrite : perdue (avant : NOT_EVALUATED target-stores-no-value)');
  assert.equal(ne(await un(0, bp())), 'PASS', 'témoin : progression nulle, omise');
  assert.equal(ne(await un(0.9, bp({ PlayerLevelProgress: T.f(0.9) }))), 'PASS', 'témoin : écrite');
});

// ── biomes ─────────────────────────────────────────────────────────────────────────────────────
test('R122c-B3 : retour Java — `the_void` (aucun biome Bedrock 1.26.70) non jugé, motif « sans porteur Bedrock » ; sous-biomes de l’End jugés par groupe (`the_end`)', async () => {
  const reg = (await imp('lib/registry.mjs')).bedrockRegistry(); void reg;
  const biomesB = fs.readFileSync(path.join(REPO, 'tools', 'node_modules', '@minecraft', 'vanilla-data', 'lib', 'mojang-biome.d.ts'), 'utf8');
  assert.doesNotMatch(biomesB, /void/i, 'registre Bedrock 1.26.70 : aucun biome vide');
  // toutes les sections de la colonne (-4 à 19) portent le biome : un chunk de J02 / J04 (monde vide)
  const ch = (bio) => chunkJ(Array.from({ length: 24 }, (_, k) => sectionJ(k - 4, () => (k === 4 ? 'minecraft:stone' : 'minecraft:air'), bio)));
  const jug = async (bs, bt) => { const src = await mondeJava({ chunks: { [OW]: { '0,0': ch(bs) } } }); const sujets = await sujetsDe('terrain', 'java', src);
    return (await noter('terrain', sujets, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': ch(bt) } } })) })).find(({ s }) => s.locator.chunk?.join() === '0,0').res.biomes.roundtrip; };
  const v = await jug('minecraft:the_void', 'minecraft:plains');
  assert.equal(ne(v), 'NE:biome-without-bedrock-carrier', 'avant : FAIL (J04 15 540, J02 7 433 par convertisseur, WorldSwitch compris)');
  assert.equal(v.evidence?.not_judged, 24 * 64, 'cellules comptées non jugées');
  assert.equal(ne(await jug('minecraft:end_highlands', 'minecraft:the_end')), 'PASS', 'groupe `the_end` porté par Bedrock');
  assert.ok(['FAIL', 'PARTIAL'].includes(ne(await jug('minecraft:end_highlands', 'minecraft:plains'))), 'témoin : groupe perdu');
  assert.ok(['FAIL', 'PARTIAL'].includes(ne(await jug('minecraft:desert', 'minecraft:plains'))), 'témoin : biome porté, jugé exactement');
});

test('R122c-B4 : retour d’une source Bedrock — biomes jugés à la résolution Java (cellule 4×4×4) : toute valeur de la cellule source est admise', async () => {
  const nbtLE = (value) => prismarine.writeUncompressed({ type: 'compound', name: '', value }, 'little');
  const palLE = (name) => nbtLE({ name: T.str(name), states: T.c({}), version: T.i(18168865) });
  const uni = (name) => Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), palLE(name)]);
  const pile = (f, pal) => { const b = Buffer.alloc(1 + 4096 / 16 * 4); b[0] = 2 << 1; for (let i = 0; i < 4096; i++) { const o = 1 + Math.floor(i / 16) * 4; b.writeUInt32LE((b.readUInt32LE(o) | (f(i) << ((i % 16) * 2))) >>> 0, o); } const p = Buffer.alloc(4 + pal.length * 4); p.writeInt32LE(pal.length, 0); pal.forEach((x, k) => p.writeInt32LE(x, 4 + k * 4)); return Buffer.concat([b, p]); };
  const d3 = (p) => Buffer.concat([Buffer.alloc(512), p]);
  const monde = (chunks) => { const m = new Map(Object.entries(chunks).map(([k, o]) => [k, new Map([['44', Buffer.from([40])], ...Object.entries(o)])])); const ids = [...m.keys()].map((k) => k.split(',').map(Number));
    return { chunkIds: () => ids.map(([dim, cx, cz]) => ({ dim, cx, cz })), chunkTags: (d, x, z) => m.get(`${d},${x},${z}`) || null, subchunk: (d, x, z, y) => { const b = m.get(`${d},${x},${z}`)?.get(`47:${y}`); return b ? decodeSubChunk(b) : null; }, blockAt: () => null }; };
  const jug = async (src, cible) => { const t = await imp('families/terrain.mjs'); const s = (await t.enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk); return (await t.evaluate(s, { _terrainSource: { edition: 'bedrock', world: src }, direct: null, roundtrip: view('bedrock', cible) })).biomes.roundtrip; };
  const sol = (p) => monde({ '0,0,0': { '47:0': uni('minecraft:stone'), 43: d3(p) } });
  // source : dans la cellule 0 (x,z,y < 4), le bloc 0 est en biome 188, les autres en 35 ; ailleurs 35
  const src = sol(pile((i) => (i === 0 ? 1 : 0), [35, 188]));
  assert.equal(ne(await jug(src, sol(pile(() => 0, [35])))), 'PASS', 'cellule rendue uniforme 35 (Java ne porte qu’une valeur) — avant : FAIL (B03 : 71 chunks pour Chunker, UMT, je2be)');
  assert.equal(ne(await jug(src, sol(pile((i) => (i < 64 && (i & 15) < 4 && ((i >> 4) & 15) < 4 ? 1 : 0), [35, 188])))), 'PASS', 'cellule rendue uniforme 188 (autre valeur de la cellule)');
  assert.ok(['FAIL', 'PARTIAL'].includes(ne(await jug(src, sol(pile(() => 0, [7]))))), 'témoin : biome absent de la cellule source');
  assert.ok(['FAIL', 'PARTIAL'].includes(ne(await jug(sol(pile(() => 0, [35])), sol(pile((i) => (i === 0 ? 1 : 0), [35, 7]))))), 'témoin : cellule source uniforme, jugée exactement');
});

// ── preuves du serveur Bedrock officiel 1.26.66.1 ─────────────────────────────────────────────────
test('R122c-B10 : retour Bedrock — clés que le serveur GARDE au chargement (murs, portillon, bouton, fil, observateur, paratonnerre, plaque, comparateur) jugées ; clés recalculées (poudre, entonnoir…) dérivées', async () => {
  const preuve = path.join(REPO, 'docs', 'reference', 'bedrock-recalcul-chargement-1.26.66-r122c.txt');
  assert.ok(fs.existsSync(preuve) && /GARDÉS au chargement/.test(fs.readFileSync(preuve, 'utf8')), 'preuve du serveur Bedrock dans docs/reference');
  const G = await imp('lib/etats-geyser.mjs');
  for (const [b, k] of [['minecraft:cobblestone_wall', 'wall_connection_type_north'], ['minecraft:mossy_stone_brick_wall', 'wall_post_bit'], ['minecraft:fence_gate', 'in_wall_bit'], ['minecraft:powered_comparator', 'output_lit_bit']])
    assert.equal(G.cleBDeriveeAuRetour(b, k), false, `${b} ${k} : gardé au chargement, jugé`);
  // (R122c-A1) gardés au chargement mais TRANSITOIRES (décision de l'utilisateur, symétrique) : dérivés
  for (const [b, k] of [['minecraft:stone_button', 'button_pressed_bit'], ['minecraft:trip_wire', 'powered_bit'], ['minecraft:observer', 'powered_bit'], ['minecraft:waxed_exposed_lightning_rod', 'powered_bit'], ['minecraft:light_weighted_pressure_plate', 'redstone_signal']])
    assert.equal(G.cleBDeriveeAuRetour(b, k), true, `${b} ${k} : transitoire, dérivé`);
  for (const [b, k] of [['minecraft:redstone_wire', 'redstone_signal'], ['minecraft:hopper', 'toggle_bit'], ['minecraft:dispenser', 'triggered_bit'], ['minecraft:golden_rail', 'rail_data_bit'], ['minecraft:daylight_detector', 'redstone_signal'], ['minecraft:oak_stairs', 'minecraft:corner'], ['minecraft:oak_fence', 'minecraft:connection_north']])
    assert.equal(G.cleBDeriveeAuRetour(b, k), true, `témoin : ${b} ${k} recalculé ou non mesuré, dérivé`);
  const rt = async (st, retour, nom = 'minecraft:cobblestone_wall') => ne((await bloc('bedrock', { name: nom, states: st }, undefined, { name: nom, states: retour })).state.roundtrip);
  const mur = (n) => ({ wall_connection_type_north: n, wall_connection_type_east: 'none', wall_connection_type_south: 'none', wall_connection_type_west: 'none', wall_post_bit: 0 });
  assert.equal(await rt(mur('tall'), mur('none')), 'FAIL', 'mur : connexion perdue au retour Bedrock (avant : ADAPTED)');
  assert.equal(await rt({ button_pressed_bit: 1, facing_direction: 1 }, { button_pressed_bit: 0, facing_direction: 1 }, 'minecraft:stone_button'), 'ADAPTED', 'bouton : transitoire (R122c-A1, symétrique)');
  assert.equal(await rt({ 'minecraft:cardinal_direction': 'north', output_subtract_bit: 0, output_lit_bit: 1 }, { 'minecraft:cardinal_direction': 'north', output_subtract_bit: 0, output_lit_bit: 0 }, 'minecraft:powered_comparator'), 'FAIL', 'comparateur : sortie éteinte');
  assert.equal(await rt({ facing_direction: 0, toggle_bit: 1 }, { facing_direction: 0, toggle_bit: 0 }, 'minecraft:hopper'), 'ADAPTED', 'témoin : entonnoir, recalculé au chargement');
  // terrain : même règle (lecture des états Bedrock)
  const nbtLE = (value) => prismarine.writeUncompressed({ type: 'compound', name: '', value }, 'little');
  const palLE = (name, states) => nbtLE({ name: T.str(name), states: T.c(Object.fromEntries(Object.entries(states).map(([k, v]) => [k, typeof v === 'number' ? T.i(v) : T.str(v)]))), version: T.i(18168865) });
  const uni = (name, states) => Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), palLE(name, states)]);
  const monde = (chunks) => { const m = new Map(Object.entries(chunks).map(([k, o]) => [k, new Map([['44', Buffer.from([40])], ...Object.entries(o)])])); const ids = [...m.keys()].map((k) => k.split(',').map(Number));
    return { chunkIds: () => ids.map(([dim, cx, cz]) => ({ dim, cx, cz })), chunkTags: (d, x, z) => m.get(`${d},${x},${z}`) || null, subchunk: (d, x, z, y) => { const b = m.get(`${d},${x},${z}`)?.get(`47:${y}`); return b ? decodeSubChunk(b) : null; }, blockAt: () => null }; };
  const t = await imp('families/terrain.mjs');
  const jug = async (a, b) => { const src = monde({ '0,0,0': { '47:0': a } }); const s = (await t.enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk); return ne((await t.evaluate(s, { _terrainSource: { edition: 'bedrock', world: src }, direct: null, roundtrip: view('bedrock', monde({ '0,0,0': { '47:0': b } })) })).states.roundtrip); };
  assert.ok(['FAIL', 'PARTIAL'].includes(await jug(uni('minecraft:cobblestone_wall', mur('tall')), uni('minecraft:cobblestone_wall', mur('none')))), 'terrain : murs changés au retour Bedrock (avant : PASS)');
  assert.equal(await jug(uni('minecraft:hopper', { facing_direction: 0, toggle_bit: 1 }), uni('minecraft:hopper', { facing_direction: 0, toggle_bit: 0 })), 'PASS', 'témoin terrain : entonnoir');
});

test('R122c-B9 : coraux — un corail Bedrock vivant reste vivant sans eau dans sa case (serveur officiel) : l’eau ajoutée à un corail Java non noyé reste un écart', async () => {
  const preuve = fs.readFileSync(path.join(REPO, 'docs', 'reference', 'bedrock-recalcul-chargement-1.26.66-r122c.txt'), 'utf8');
  assert.match(preuve, /AUCUN corail ne meurt/, 'mesure BDS 1.26.66.1 (ticks aléatoires à 4096, témoin herbe)');
  const src = fs.readFileSync(path.join(REPO, 'tools', 'families', 'terrain.mjs'), 'utf8');
  const ligne = src.split('\n').find((l) => l.startsWith('const EAU_IMPLICITE_JAVA'));
  assert.ok(ligne && !/coral|sea_pickle/.test(ligne), 'aucun corail tenu pour toujours noyé (l’eau ajoutée n’est pas excusée)');
  assert.match(ligne, /minecraft:kelp/, 'témoin : varech toujours dans l’eau');
});

test('R122c-A1 : aller J → B — clés que le jeu Bedrock GARDE au chargement (murs, `in_wall_bit`, `output_lit_bit` du comparateur) jugées, valeur de la table ; transitoires non jugés', { skip: RAPPORTS }, async () => {
  const { etatDirect, cleBJugee } = await imp('lib/etats-geyser.mjs');
  const mur = { name: 'minecraft:cobblestone_wall', props: { east: 'none', north: 'low', south: 'none', up: 'false', waterlogged: 'false', west: 'none' } };
  assert.equal(ok(etatDirect('java', mur, { name: 'minecraft:cobblestone_wall', states: { wall_connection_type_north: 'none', wall_post_bit: 0 } })), 'FAIL', 'mur : connexion perdue (avant : non jugée ; UMT J01 : 8 848)');
  assert.equal(ok(etatDirect('java', mur, { name: 'minecraft:cobblestone_wall', states: { wall_connection_type_north: 'short', wall_post_bit: 0 } })), 'PASS', 'témoin : valeur de la table');
  const gate = { name: 'minecraft:oak_fence_gate', props: { facing: 'north', in_wall: 'true', open: 'false', powered: 'false' } };
  assert.equal(ok(etatDirect('java', gate, { name: 'minecraft:fence_gate', states: { 'minecraft:cardinal_direction': 'north', in_wall_bit: 0, open_bit: 0 } })), 'FAIL', 'portillon : in_wall perdu');
  const cmp = { name: 'minecraft:comparator', props: { facing: 'north', mode: 'compare', powered: 'true' } };
  assert.equal(ok(etatDirect('java', cmp, { name: 'minecraft:powered_comparator', states: { 'minecraft:cardinal_direction': 'north', output_subtract_bit: 0, output_lit_bit: 0 } })), 'FAIL', 'comparateur : sortie éteinte');
  assert.equal(ok(etatDirect('java', { name: 'minecraft:stone_button', props: { face: 'wall', facing: 'north', powered: 'true' } }, { name: 'minecraft:stone_button', states: { facing_direction: 2, button_pressed_bit: 0 } })), 'PASS', 'témoin : bouton transitoire, non jugé');
  assert.equal(ok(etatDirect('java', { name: 'minecraft:observer', props: { facing: 'north', powered: 'true' } }, { name: 'minecraft:observer', states: { 'minecraft:facing_direction': 'north', powered_bit: 0 } })), 'PASS', 'témoin : observateur transitoire');
  assert.equal(cleBJugee('minecraft:light_weighted_pressure_plate', 'redstone_signal'), false, 'témoin : plaque transitoire');
  assert.equal(cleBJugee('minecraft:hopper', 'toggle_bit'), false, 'témoin : entonnoir recalculé au chargement');
});
