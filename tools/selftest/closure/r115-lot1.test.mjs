// Mission R115, lot 1 (R115-01, R115-13) — CONTRAT d'observation : présent, absent prouvé, illisible. Variantes injectées dans les octets des vrais
// fichiers (région, .dat, base Bedrock), lues par les vrais lecteurs, jugées par les vraies familles. Résultats attendus écrits d'après le contrat :
//   absent prouvé là où la source a du contenu → perte (FAIL) ; illisible → jamais PASS d'absence, jamais FAIL fictif (NE) ; perte ou ajout
//   prouvés AILLEURS → conservés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T } from './helpers.mjs';
import { OW, NETHER, ILLISIBLE, sectionJ, chunkJ, mondeJava, mondeBedrock, sujetsDe, vue, noter, court } from './mondes-r115.mjs';

const pierre = () => 'minecraft:stone', air = () => 'minecraft:air';
const plein = () => chunkJ([sectionJ(0, pierre)]);
const un = (l, f) => l.find(({ s }) => f(s));

test('R115-01 terrain : chunk lu / absent / illisible / en-tête tronqué, au retour ; ajout et perte indépendants conservés', async () => {
  const deux = () => ({ [OW]: { '0,0': plein(), '1,0': plein() } });
  const source = await mondeJava({ chunks: deux() }); const sujets = await sujetsDe('terrain', 'java', source);
  const cas = {
    identique: [{ chunks: deux() }, { blocks: 'PASS', states: 'PASS', biomes: 'PASS', generation: 'PASS' }],
    absent: [{ chunks: { [OW]: { '1,0': plein() } } }, { blocks: 'FAIL', states: 'FAIL', biomes: 'FAIL', generation: 'FAIL' }],
    illisible: [{ chunks: deux(), abimer: [[OW, 'region', '0,0']] }, { blocks: 'NE', added: 'NE', states: 'NE', water: 'NE', biomes: 'NE', generation: 'NE', ticks: 'NE' }],
    'en-tête tronqué (aucune entrée)': [{ chunks: deux(), tronquer: [[OW, 'region', '0,0', 2]] }, { blocks: 'NE', generation: 'NE' }],
  };
  for (const [nom, [o, att]] of Object.entries(cas)) {
    const r = un(await noter('terrain', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava(o)) }), (s) => s.locator.chunk?.join() === '0,0').res;
    for (const [a, v] of Object.entries(att)) assert.equal(court(r[a].roundtrip), v, `${nom} / ${a} : ${JSON.stringify(r[a].roundtrip)}`);
  }
  // en-tête coupé après l'entrée 0 : le chunk 0,0 est annoncé (données hors du fichier), le chunk 1,0 n'a plus d'entrée — illisibles, jamais absents
  const t = await mondeJava({ chunks: deux(), tronquer: [[OW, 'region', '0,0', 4]] });
  assert.deepEqual([await t.etatChunk(OW, 0, 0), await t.etatChunk(OW, 1, 0)], ['illisible', 'illisible']);
  const vide = await mondeJava({ chunks: deux(), tronquer: [[OW, 'region', '0,0', 0]] });
  assert.equal(await vide.etatChunk(OW, 0, 0), 'absent', 'fichier vide : région sans chunk');
  const r2 = await noter('terrain', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': plein(), '1,0': chunkJ([sectionJ(0, air)]) } }, abimer: [[OW, 'region', '0,0']] })) });
  assert.equal(court(un(r2, (s) => s.locator.chunk?.join() === '1,0').res.blocks.roundtrip), 'FAIL', 'perte indépendante gardée');
  const plus = async (abimer) => un(await noter('terrain', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { ...deux()[OW], '5,5': plein() } }, abimer })) }), (s) => s.locator.hors_source && s.locator.dim === OW).res.hors_source.roundtrip;
  assert.equal(court(await plus([])), 'FAIL'); assert.equal(court(await plus([[OW, 'region', '5,5']])), 'NE');
});

test('R115-01 source illisible : le chunk reste dans l’univers (sujet non jugé) et la sortie n’y fait pas d’ajout certain', async () => {
  const deux = () => ({ [OW]: { '0,0': plein(), '1,0': plein() } });
  const source = await mondeJava({ chunks: deux(), abimer: [[OW, 'region', '0,0']] }); const sujets = await sujetsDe('terrain', 'java', source);
  const s0 = sujets.find((s) => s.locator.chunk?.join() === '0,0'); assert.equal(s0?.aspects.blocks.roundtrip, 'NE:source-chunk-unreadable', 'avant : sujet disparu du registre');
  const r = await noter('terrain', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ chunks: deux() })) });
  assert.equal(court(un(r, (s) => s.id === s0.id).res.blocks.roundtrip), 'NE'); assert.equal(court(un(r, (s) => s.locator.hors_source && s.locator.dim === OW).res.hors_source.roundtrip), 'NE', 'ni ajout certain, ni « rien en plus »');
});

const joueurJ = (o = {}) => ({ Pos: T.ld([0, 64, 0]), Dimension: T.str(OW), playerGameType: T.i(0), Inventory: T.lc([]), ...o });
const U = (n) => `00000000-0000-0000-0000-00000000000${n}`, P = (n) => `playerdata/${U(n)}.dat`;
test('R115-01 joueurs : enregistrement illisible ≠ joueur absent, dans les deux sens ; ajout indépendant gardé', async () => {
  const loin = () => joueurJ({ Pos: T.ld([50, 64, 0]) });
  const source = await mondeJava({ dat: { [P(1)]: joueurJ(), [P(2)]: loin() } }); const sujets = await sujetsDe('player', 'java', source);
  const juger = async (dat) => { const r = await noter('player', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ dat })) }); return { p2: un(r, (s) => s.locator.key === U(2)).res.position.roundtrip, plus: un(r, (s) => s.locator.ajouts).res.added_players.roundtrip }; };
  const a = await juger({ [P(1)]: joueurJ(), [P(2)]: ILLISIBLE }); assert.deepEqual([court(a.p2), court(a.plus)], ['NE', 'PASS'], 'avant : la notation s’arrêtait');
  assert.equal(court((await juger({ [P(1)]: joueurJ() })).p2), 'FAIL', 'absent prouvé = perte');
  assert.equal(court((await juger({ [P(1)]: joueurJ(), [P(2)]: loin(), [P(3)]: ILLISIBLE })).plus), 'NE');
  const d = await juger({ [P(1)]: joueurJ(), [P(2)]: loin(), [P(3)]: ILLISIBLE, [P(4)]: joueurJ() }); assert.equal(court(d.plus), 'FAIL', 'l’ajout lisible reste prouvé'); assert.equal(d.plus.evidence.not_judged, 1);
  const suj2 = await sujetsDe('player', 'java', await mondeJava({ dat: { [P(1)]: joueurJ(), [P(2)]: ILLISIBLE } }));
  assert.match(suj2.find((s) => s.locator.key === U(2)).aspects.position.roundtrip, /^NE:/);
});

const carte = (c, o = {}) => ({ data: T.c({ scale: T.b(0), xCenter: T.i(0), zCenter: T.i(0), dimension: T.str(OW), colors: { type: 'byteArray', value: Array(16384).fill(c) }, ...o }), DataVersion: T.i(4790) });
test('R115-01 cartes : fichier illisible de la sortie ou de la source', async () => {
  const fam = await import('../../families/donnees.mjs'); const M = 'data/minecraft/maps/';
  const juger = async (srcMonde, suj, dat) => {
    const ctx = { sourceEdition: 'java', worldId: null, direct: await vue('none', null), roundtrip: await vue('java', await mondeJava({ dat })) };
    await fam.prepare(ctx, suj.filter((s) => !/^map/.test(s.locator.key))); ctx._donneesSujets = suj; ctx._donneesSource = fam.sourceRequise(suj) ? { edition: 'java', world: srcMonde } : null;
    const out = {}; for (const s of suj) out[s.locator.key] = court((await fam.evaluate(s, ctx)).record.roundtrip); return out;
  };
  const source = await mondeJava({ dat: { [`${M}0.dat`]: carte(20) } }); const sujets = await sujetsDe('donnees', 'java', source);
  const ok = await juger(source, sujets, { [`${M}0.dat`]: carte(20) }); assert.deepEqual([ok['map:0'], ok.__ajouts__], ['PASS', 'PASS']);
  assert.equal((await juger(source, sujets, {}))['map:0'], 'FAIL');
  const ill = await juger(source, sujets, { [`${M}0.dat`]: ILLISIBLE }); assert.deepEqual([ill['map:0'], ill.__ajouts__], ['NE', 'NE']);
  const s2 = await mondeJava({ dat: { [`${M}0.dat`]: ILLISIBLE } }); const suj2 = await sujetsDe('donnees', 'java', s2); assert.match(suj2.find((s) => s.locator.key === 'map:0').aspects.record.roundtrip, /^NE:/);
  assert.equal((await juger(s2, suj2, { [`${M}0.dat`]: carte(20) })).__ajouts__, 'NE'); assert.equal((await juger(s2, suj2, { [`${M}0.dat`]: carte(20), [`${M}1.dat`]: carte(21) })).__ajouts__, 'FAIL', 'une illisible n’explique qu’une carte');
});

test('R115-01 portails Bedrock : liaisons de la source illisibles — liaison de la sortie ni ajoutée, ni « rien en plus »', async () => {
  const fam = await import('../../families/donnees.mjs');
  const portails = { data: T.c({ PortalRecords: T.lc([T.c({ DimId: T.i(0), Span: T.b(2), TpX: T.i(1), TpY: T.i(64), TpZ: T.i(1), Xa: T.b(1), Za: T.b(0) })]) }) };
  const juger = async (srcP) => {
    const suj = await sujetsDe('donnees', 'bedrock', mondeBedrock({ nommes: srcP ? { portals: srcP } : {} }));
    const ctx = { sourceEdition: 'bedrock', worldId: null, direct: await vue('none', null), roundtrip: await vue('bedrock', mondeBedrock({ nommes: { portals: portails } })) };
    await fam.prepare(ctx, suj); return court((await fam.evaluate(suj.find((s) => s.expected.kind === 'ajouts'), ctx)).record.roundtrip);
  };
  assert.equal(await juger(portails), 'PASS'); assert.equal(await juger(null), 'FAIL', 'source lue, sans liaison'); assert.equal(await juger(ILLISIBLE), 'NE');
});

test('R115-01 réservations de villageois : mémoires d’un chunk d’entités illisible — « personne ne s’en souvient » n’est pas prouvé', async () => {
  const { prepare, evaluate } = await import('../../families/donnees.mjs');
  const villageois = (lit) => ({ type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: T.ia([0, 0]), Entities: T.lc([T.c({ id: T.str('minecraft:villager'), Pos: T.ld([1, 64, 1]), UUID: T.ia([1, 2, 3, 4]), ...(lit ? { Brain: T.c({ memories: T.c({ 'minecraft:home': T.c({ value: T.c({ pos: T.ia([5, 64, 5]), dimension: T.str(OW) }) }) }) }) } : {}) })]) } });
  const suj = { id: 'v', family: 'donnees', locator: { key: 'VILLAGE_x_POI:5,64,5' }, expected: { kind: 'village_poi', dim: OW, pos: [5, 64, 5], type_poi: 0, villageois: '9' }, aspects: { record: { direct: 'JAVA_VILLAGER_MEMORY', roundtrip: 'SAME_VILLAGE_POI' }, relation: { direct: 'SAME_OWNER', roundtrip: 'SAME_OWNER' } } };
  const juger = async (lit, abimer = []) => { const ctx = { sourceEdition: 'bedrock', direct: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': plein() } }, entites: { [OW]: { '0,0': villageois(lit) } }, abimer })), roundtrip: null }; await prepare(ctx, [suj]); return court((await evaluate(suj, ctx)).record.direct); };
  assert.equal(await juger(true), 'PASS'); assert.equal(await juger(false), 'FAIL', 'lu, sans mémoire : perte'); assert.equal(await juger(true, [[OW, 'entities', '0,0']]), 'NE');
});

test('R115-01 structures Java : chunk du début illisible, statut illisible, source illisible — périmètre gardé', async () => {
  const REFS = T.c({ 'minecraft:fortress': { type: 'longArray', value: [[0, 0]] } });
  const debut = T.c({ 'minecraft:fortress': T.c({ id: T.str('minecraft:fortress'), ChunkX: T.i(0), ChunkZ: T.i(0), Children: T.lc([T.c({ BB: T.ia([0, 60, 0, 31, 64, 15]), id: T.str('minecraft:nebcr') })]) }) });
  const C = (o) => chunkJ([sectionJ(3, pierre)], { structures: T.c(o) });
  const monde = (abimer = []) => mondeJava({ chunks: { [NETHER]: { '0,0': C({ starts: debut, References: REFS }), '1,0': C({ References: REFS }) } }, abimer });
  const ZERO = [[NETHER, 'region', '0,0']];
  const source = await monde(); const sujets = await sujetsDe('structure', 'java', source); const pieces = sujets.filter((s) => s.locator.kind === 'java_piece'); assert.equal(pieces.length, 2, 'une pièce, deux chunks');
  const juger = async (m) => { const r = await noter('structure', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', m) }); return pieces.map((p) => court(un(r, (s) => s.id === p.id).res.spawn_zone.roundtrip)); };
  // (R120-P0-1) un verdict par structure, porté par sa première pièce ; l'autre est « jugée avec la structure » (non évaluée, renvoi au porteur)
  assert.deepEqual(await juger(await monde()), ['PASS', 'NE']);
  assert.deepEqual(await juger(await monde(ZERO)), ['NE', 'NE'], 'le chunk 1,0 référence un début illisible : ses pièces sont inconnues (avant : FAIL)');
  assert.deepEqual(await juger(await mondeJava({ chunks: { [NETHER]: { '0,0': C({}), '1,0': C({}) } } })), ['FAIL', 'NE'], 'lus, sans structure : perte (une fois pour la structure)');
  const ajout = async (src, m) => { const suj = await sujetsDe('structure', 'java', src); const r = await noter('structure', suj, { source: { edition: 'java', world: src }, retour: await vue('java', m) }); return court(un(r, (s) => s.locator.kind === 'structures_ajoutees' && s.locator.dim === NETHER).res.added_structures.roundtrip); };
  assert.equal(await ajout(source, await monde()), 'PASS'); assert.equal(await ajout(await monde(ZERO), await monde()), 'NE', 'début de la source illisible : le début de la sortie n’est pas un ajout certain');
  const proto = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([], { Status: T.str('minecraft:biomes') }) } } }); const sp = await sujetsDe('structure', 'java', proto); const f = sp.find((s) => s.locator.kind === 'frontier');
  const frontiere = async (o) => court(un(await noter('structure', sp, { source: { edition: 'java', world: proto }, retour: await vue('java', await mondeJava(o)) }), (s) => s.id === f.id).res.generation_frontier.roundtrip);
  assert.equal(await frontiere({}), 'PASS'); assert.equal(await frontiere({ chunks: { [OW]: { '0,0': plein() } } }), 'FAIL'); assert.equal(await frontiere({ chunks: { [OW]: { '0,0': plein() } }, abimer: [[OW, 'region', '0,0']] }), 'NE', 'avant : PASS (« laissé à générer »)');
});

test('R115-02 structures : zone sur deux chunks — un enregistrement illisible n’efface pas la perte prouvée dans l’autre', async () => {
  const { couvertureExacte, couvertureToleree } = await import('../../families/structure.mjs'); const A = [0, 0, 0, 15, 9, 15], B = [16, 0, 0, 31, 9, 15];
  const m = (za, zb, ia = false, ib = false) => [{ bb: A, zones: za, inconnu: ia }, { bb: B, zones: zb, inconnu: ib }];
  for (const [f, ed] of [[couvertureExacte, 'bedrock'], [couvertureToleree, 'java']]) {
    assert.equal(f(m([A], [B]), 'r', ed).status, 'PASS'); assert.equal(court(f(m([A], [], false, true), 'r', ed)), 'NE'); assert.equal(f(m([], [], false, true), 'r', ed).status, 'FAIL', 'perte certaine du chunk lu');
    const v = f(m([], [], false, true), 'r', ed).evidence; assert.deepEqual([v.perdus, v.not_judged, v.judged], [2560, 2560, 2560]);
  }
});

test('R115-01 / R115-02 réglages du monde : fichier illisible = inconnu ; simulation — ajout certain de l’Overworld malgré le Nether illisible', async () => {
  const tickets = (l) => ({ data: T.c({ tickets: T.lc(l.map(([x, z]) => T.c({ type: T.str('minecraft:forced'), chunk_pos: T.ia([x, z]), level: T.i(31) }))) }), DataVersion: T.i(4790) });
  const meteo = { data: T.c({ raining: T.b(1), thundering: T.b(0) }), DataVersion: T.i(4790) };
  const D = 'data/minecraft/'; const source = await mondeJava({ dat: { [`${D}weather.dat`]: meteo, [`${D}chunk_tickets.dat`]: tickets([[3, 3]]) } }); const sujets = await sujetsDe('world', 'java', source);
  const juger = async (dat) => Object.fromEntries((await noter('world', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ dat })) })).filter(({ s }) => s.aspects.value).map(({ s, res }) => [`${s.locator.key}${s.locator.dim ? `@${s.locator.dim}` : ''}`, court(res.value.roundtrip)]));
  const ill = await juger({ [`${D}weather.dat`]: ILLISIBLE, [`${D}chunk_tickets.dat`]: ILLISIBLE, [`${D}game_rules.dat`]: ILLISIBLE });
  const regle = Object.keys(ill).find((k) => k.startsWith('gamerule:')); assert.deepEqual([ill.raining, ill[`forced_chunks@${OW}`], ill.simulation_ajoutee, ill[regle]], ['NE', 'NE', 'NE', 'NE']);
  assert.equal((await juger({}))[`forced_chunks@${OW}`], 'FAIL', 'absent prouvé');
  const suj2 = await sujetsDe('world', 'java', await mondeJava({ dat: { [`${D}weather.dat`]: ILLISIBLE } })); assert.match(suj2.find((s) => s.locator.key === 'raining').aspects.value.direct, /^NE:/, 'le réglage illisible de la source reste un sujet');
  const { simulationAjoutee } = await import('../../families/world.mjs'); const src = { forced: { [OW]: [[0, 0]] }, forced_illisibles: [NETHER] };
  const v = simulationAjoutee(src, { forced: { [OW]: [[0, 0], [9, 9]], [NETHER]: [[4, 4]] } }, 'roundtrip');
  assert.equal(v.status, 'FAIL', 'avant : non évalué, ajout certain masqué'); assert.deepEqual([v.evidence.chunks_en_plus, v.evidence.chunks_en_plus_non_certains], [1, 1]); assert.ok(v.evidence.not_judged >= 2);
  assert.equal(court(simulationAjoutee(src, { forced: { [OW]: [[0, 0]], [NETHER]: [[4, 4]] } }, 'roundtrip')), 'NE');
});

test('R115-01 entités : sortie illisible à portée d’appariement, source illisible au même endroit', async () => {
  const E = (l) => ({ type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: T.ia([0, 0]), Entities: T.lc(l.map(([x, n]) => T.c({ id: T.str('minecraft:cow'), Pos: T.ld([x, 64, 1]), UUID: T.ia([0, 0, 0, n]), Health: T.f(10) }))) } });
  const M = (entites, abimer = []) => mondeJava({ chunks: { [OW]: { '0,0': plein(), '1,0': plein() } }, entites: { [OW]: entites }, abimer });
  const { match, evaluate } = await import('../../families/entity.mjs'); const ex = await import('../../families/entity_extra.mjs');
  const source = await M({ '0,0': E([[15.9, 1]]) }); const suj = await sujetsDe('entity', 'java', source), extra = await sujetsDe('entity_extra', 'java', source);
  const juger = async (m, s = suj, x = extra) => { const v = await vue('java', m); const ctx = { sourceEdition: 'java', direct: await vue('none', null), roundtrip: v, _entitySubjects: s, _entityMatch: { roundtrip: match(s, await v.entitiesIndex(), 'roundtrip', 'java') } };
    return [s.length ? court((await evaluate(s[0], ctx)).identity.roundtrip) : null, court((await ex.evaluate(x.find((y) => y.locator.dim === OW), ctx)).extra.roundtrip)]; };
  assert.deepEqual(await juger(await M({ '0,0': E([[15.9, 1]]) })), ['PASS', 'PASS']); assert.deepEqual(await juger(await M({})), ['FAIL', 'PASS']);
  assert.deepEqual(await juger(await M({ '1,0': E([[16.1, 1]]) }, [[OW, 'entities', '1,0']])), ['NE', 'NE'], 'passée dans le chunk voisin, illisible (avant : FAIL)');
  const x2 = await sujetsDe('entity_extra', 'java', await M({ '0,0': E([[1, 1]]) }, [[OW, 'entities', '0,0']]));
  assert.equal((await juger(await M({ '0,0': E([[1, 1]]) }), [], x2))[1], 'NE', 'entité à l’endroit illisible de la source : pas un ajout certain');
  assert.equal((await juger(await M({ '0,0': E([[1, 1]]), '1,0': E([[24, 2]]) }), [], x2))[1], 'FAIL', 'ajout ailleurs gardé');
});

test('R115-01 scores et mémoire de villageois : donnée illisible ≠ absence', async () => {
  const S = 'data/minecraft/scoreboard.dat', sb = { data: T.c({ Objectives: T.lc([T.c({ Name: T.str('o'), DisplayName: T.str('o') })]), PlayerScores: T.lc([]) }), DataVersion: T.i(4790) };
  const source = await mondeJava({ dat: { [S]: sb } }); const suj = await sujetsDe('scoreboard', 'java', source);
  const juger = async (dat) => court(un(await noter('scoreboard', suj, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ dat })) }), (s) => s.locator.kind === 'objective').res.presence.roundtrip);
  assert.equal(await juger({ [S]: sb }), 'PASS'); assert.equal(await juger({}), 'FAIL'); assert.equal(await juger({ [S]: ILLISIBLE }), 'NE', 'avant : la notation s’arrêtait');
  const { memoireAjoutee } = await import('../../families/entity.mjs'); const g = { brain: JSON.stringify({ 'minecraft:home': {} }) }, reserves = (n) => ({ villageoisSource: Object.assign(new Set(), { illisibles: n }) });
  assert.equal(memoireAjoutee('bedrock', { uuid: '1' }, g, reserves(0))[0].ok, false); assert.equal(memoireAjoutee('bedrock', { uuid: '1' }, g, reserves(1))[0].inconnu, true);
});

// ── R115-13 ──────────────────────────────────────────────────────────────────────────────────────
test('R115-13 stockage de commandes : dossier global = dossier de l’Overworld (ancienne disposition) compté une fois ; dispositions distinctes gardées', async () => {
  const { autresDonneesSauvegardees } = await import('../../families/world.mjs'); const st = (v) => ({ data: T.c({ contents: T.c({ a: T.i(v) }) }), DataVersion: T.i(4790) });
  const ancien = await mondeJava({ chunks: { [OW]: { '0,0': plein() } }, dat: { 'data/command_storage_foo.dat': st(1) } });
  assert.deepEqual(Object.keys(await autresDonneesSauvegardees(ancien)), ['data/command_storage_foo.dat'], 'avant : deux entrées pour un fichier');
  const moderne = await mondeJava({ dat: { 'data/foo/command_storage.dat': st(1), 'dimensions/minecraft/overworld/data/foo/command_storage.dat': st(1), 'dimensions/minecraft/the_nether/data/foo/x.dat': st(2) } });
  assert.deepEqual(Object.keys(await autresDonneesSauvegardees(moderne)).sort(), ['data/foo/command_storage.dat', 'dimension minecraft:overworld/foo/command_storage.dat', 'dimension minecraft:the_nether/foo/x.dat'], 'deux fichiers distincts, même contenu : tous deux gardés');
});
test('R115-13 cartes : même identifiant dans deux dispositions — alias, collision contradictoire, ordre, registre = table des références', async () => {
  const { cartesDe } = await import('../../lib/cartes.mjs'); const { cartesCompletes } = await import('../../families/donnees.mjs');
  const etatDe = async (dat) => { const w = await mondeJava({ dat }); const t = await cartesDe('java', w); return { reg: (await sujetsDe('donnees', 'java', w)).filter((s) => /^map:/.test(s.locator.key)).map((s) => `${s.locator.key}:${s.expected.kind}`), vues: [[...t.keys()], (await cartesCompletes('java', w)).map((m) => m.id), [...(t.illisibles || [])]] }; };
  const m = 'data/minecraft/maps/5.dat', a = 'data/map_5.dat';
  for (const [nom, dat, connue] of [['moderne seule', { [m]: carte(20) }, true], ['ancienne seule', { [a]: carte(20) }, true], ['alias identiques', { [a]: carte(20), [m]: carte(20) }, true], ['contradictoires', { [a]: carte(20), [m]: carte(30) }, false], ['contradictoires, contenus permutés', { [a]: carte(30), [m]: carte(20) }, false]]) {
    const r = await etatDe(dat); assert.deepEqual(r.reg, [`map:5:${connue ? 'carte' : 'illisible'}`], nom); assert.deepEqual(r.vues, connue ? [['5'], ['5'], []] : [[], [], ['5']], `${nom} : registre, appariement et table des références voient la même chose`);
  }
  assert.deepEqual((await etatDe({ [m]: carte(20), 'data/map_6.dat': carte(20) })).reg, ['map:5:carte', 'map:6:carte'], 'deux identifiants, même image : deux cartes distinctes');
});
