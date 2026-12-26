// Contre-audit r114 du 08/12/2026 (05-rapports/SUIVI-CORRECTIONS.md, références A01–A38) — pour chaque mécanisme corrigé : le cas
// qui échouait (témoin CORROMPU ou fautif, reconstruit d'après le rapport) et un témoin CONFORME préservé. Tout passe par le code
// réel du correcteur ; rien ne dépend d'un convertisseur.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, jItem, bItem, javaWorld, bedrockWorld, view, run, evalSubjects, status, useSyntheticJavaReports } from './helpers.mjs';

useSyntheticJavaReports(['minecraft:diamond', 'minecraft:emerald', 'minecraft:paper', 'minecraft:iron_sword', 'minecraft:shulker_box', 'minecraft:bundle']);
const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = path.resolve(TOOLS, '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const { prismarine } = await import('../../lib/nbt.mjs');
const nbtLE = (o) => prismarine.writeUncompressed({ type: 'compound', name: '', value: o }, 'little');
const paletteLE = (name) => nbtLE({ name: T.str(name), states: T.c({}), version: T.i(1) });

// ── A03, A36 : sous-chunks Bedrock ────────────────────────────────────────────────────────────
test('A03 : sous-chunk malformé jamais lu comme valide ni comme de l’air ; témoin bien formé décodé', async () => {
  const { decodeSubChunk } = await import('../../lib/bedrock/world.mjs');
  const c08 = decodeSubChunk(Buffer.from([0x08]));
  assert.equal(c08.unsupported, true); assert.match(c08.corrompu, /couches absent/, '`08` : nombre de couches absent');
  const rt = decodeSubChunk(Buffer.from([0x08, 0x01, 0x01]));
  assert.equal(rt.unsupported, true); assert.ok(rt.nonProuve && !rt.corrompu, '`08 01 01` : forme runtime, non prouvée (avant : représentation sans couche, lue comme de l’air)');
  const vide = decodeSubChunk(Buffer.from([0x08, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00]));
  assert.match(vide.corrompu, /palette de 0/, '`08 01 00 00000000` : palette vide');
  assert.match(decodeSubChunk(Buffer.from([0x08, 0x00])).corrompu, /aucune couche/);
  const b7 = decodeSubChunk(Buffer.from([0x08, 0x01, 7 << 1, 0, 0]));
  assert.match(b7.corrompu, /bits par cellule/); assert.ok(b7.plantage_mesure, '7 bits : plantage du serveur officiel (mesuré)');
  // Mesures natives (09/12/2026, BDS 1.26.66.1) : nom non textuel = bloc inconnu pour ses SEULES cellules ; indice hors palette = air
  // pour ses SEULES cellules ; le reste du sous-chunk est gardé par le jeu, donc jugé.
  const { lireCellule } = await import('../../lib/bedrock/world.mjs');
  const deuxEntrees = (idx, p1) => { const b = Buffer.alloc(3 + 512 + 4); b[0] = 8; b[1] = 1; b[2] = 1 << 1; for (let i = 0; i < 4096; i++) if (idx(i)) b.writeUInt32LE((b.readUInt32LE(3 + Math.floor(i / 32) * 4) | (1 << (i % 32))) >>> 0, 3 + Math.floor(i / 32) * 4); return [b, p1]; };
  const [bn, _] = deuxEntrees((i) => i === 5, null); bn.writeInt32LE(2, 3 + 512);
  const nomNum = decodeSubChunk(Buffer.concat([bn, paletteLE('minecraft:stone'), nbtLE({ name: T.i(5), states: T.c({}) })]));
  assert.equal(nomNum.unsupported, undefined); assert.equal(nomNum.entrees_sans_nom, 1);
  assert.equal(lireCellule(nomNum, 5).name, '?', 'cellule à l’entrée sans nom : bloc inconnu, jamais le bloc attendu');
  assert.equal(lireCellule(nomNum, 6).name, 'minecraft:stone', 'autres cellules : gardées par le jeu, lues');
  const [bh] = deuxEntrees((i) => i === 9, null); bh.writeInt32LE(1, 3 + 512);
  const hors = decodeSubChunk(Buffer.concat([bh, paletteLE('minecraft:stone')]));
  assert.equal(hors.unsupported, undefined); assert.equal(hors.cellules_hors_palette, 1);
  assert.equal(lireCellule(hors, 9).name, 'minecraft:air'); assert.equal(lireCellule(hors, 9).indiceHorsPalette, true, 'indice hors palette : air (lu ainsi par le jeu), marqué');
  assert.equal(lireCellule(hors, 10).name, 'minecraft:stone');
  // témoins : valeur unique (taille de palette écrite, et forme R01 sans taille), deux couches
  const ok = decodeSubChunk(Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), paletteLE('minecraft:stone')]));
  assert.equal(ok.unsupported, undefined); assert.equal(ok.layers[0].palette[0].name, 'minecraft:stone');
  const r01 = decodeSubChunk(Buffer.concat([Buffer.from([0x08, 0x01, 0x00]), paletteLE('minecraft:dirt')]));
  assert.equal(r01.layers[0].palette[0].name, 'minecraft:dirt');
});
test('A36 : lecture canonique d’une cellule — air en couche 0 et eau en couche 1 = eau partout (marquée)', async () => {
  const { lireCellule } = await import('../../lib/bedrock/world.mjs');
  const L = (n) => ({ palette: [{ name: n, states: {} }], idx: null });
  const b = lireCellule({ layers: [L('minecraft:air'), L('minecraft:water')] }, 0);
  assert.equal(b.name, 'minecraft:water'); assert.equal(b.couche1_sous_air, true, 'avant : blockAt rendait de l’air, le terrain de l’eau');
  const t = lireCellule({ layers: [L('minecraft:stone_stairs'), L('minecraft:water')] }, 0);
  assert.equal(t.name, 'minecraft:stone_stairs'); assert.equal(t.layer1.name, 'minecraft:water', 'témoin : bloc noyé');
  assert.equal(lireCellule({ layers: [L('minecraft:air')] }, 0).name, 'minecraft:air');
});

// ── A28, A11 : terrain ─────────────────────────────────────────────────────────────────────────
const mondeB = (chunks) => {
  // chunks : Map "dim,cx,cz" → Map(tag → Buffer)
  const ids = [...chunks.keys()].map((k) => k.split(',').map(Number));
  return {
    chunkIds: () => ids.map(([dim, cx, cz]) => ({ dim, cx, cz })),
    chunkTags: (d, cx, cz) => chunks.get(`${d},${cx},${cz}`) || null,
    subchunk: (d, cx, cz, sy) => { const b = chunks.get(`${d},${cx},${cz}`)?.get(`47:${sy}`); return b ? (decode)(b) : null; },
    blockAt: () => null,
  };
};
const { decodeSubChunk: decode } = await import('../../lib/bedrock/world.mjs');
const pierre = Buffer.concat([Buffer.from([0x08, 0x01, 0x00, 1, 0, 0, 0]), paletteLE('minecraft:stone')]);
test('A28 : sous-chunk source non décodé gardé au registre (jamais un chunk « vide ») ; chunk ajouté illisible jamais vide', async () => {
  const terrain = await import('../../families/terrain.mjs');
  const src = mondeB(new Map([['0,0,0', new Map([['44', Buffer.from([40])], ['47:0', Buffer.from([7])]])]]));
  const subs = await terrain.enumerate({ source: { edition: 'bedrock', world: src } });
  const s = subs.find((x) => x.locator.chunk);
  assert.equal(s.expected.sous_chunks_illisibles, 1); assert.match(s.aspects.blocks.roundtrip, /^NE:source-subchunk-format-not-decoded/, 'avant : non_air 0, aucun aspect de conservation');
  // chunk de la SORTIE que la source n'a pas : corrompu → non évalué ; à blocs → échec ; rien → conforme
  const hors = subs.find((x) => x.locator.hors_source && x.locator.dim === 'minecraft:overworld');
  const juge = async (cible) => (await terrain.evaluate(hors, { _terrainSource: { edition: 'bedrock', world: src }, direct: view('bedrock', cible), roundtrip: null })).hors_source.direct;
  const corrompu = await juge(mondeB(new Map([['0,0,0', new Map([['44', Buffer.from([40])], ['47:0', Buffer.from([7])]])], ['0,5,5', new Map([['44', Buffer.from([40])], ['47:0', Buffer.from([0x08])]])]])));
  assert.equal(corrompu.evaluated, false); assert.equal(corrompu.reason, 'extra-target-chunk-unreadable', 'avant : hors_source PASS');
  assert.equal((await juge(mondeB(new Map([['0,5,5', new Map([['44', Buffer.from([40])], ['47:0', pierre]])]])))).status, 'FAIL');
  assert.equal((await juge(mondeB(new Map([['0,0,0', new Map([['44', Buffer.from([40])]])]])))).status, 'PASS');
});
test('A11 : mises à jour programmées — lecture échouée ≠ liste, état Bedrock compris, aspect même sans mise à jour à la source', async () => {
  const { ticksProgrammes, enumerate } = await import('../../families/terrain.mjs');
  const casse = ticksProgrammes('bedrock', { tags: new Map([['51', Buffer.from([0x0a, 0xff, 0xff])]]) });
  assert.equal(casse.illisible, true); assert.equal(casse.length, 0, 'avant : ["illisible"], égal à toute autre lecture échouée');
  const doc = prismarine.writeUncompressed({ type: 'compound', name: '', value: { currentTick: T.i(0), tickList: T.lc([T.c({ blockState: T.c({ name: T.str('minecraft:repeater'), states: T.c({ repeater_delay: T.i(2) }) }), time: { type: 'long', value: [0, 4] }, x: T.i(1), y: T.i(2), z: T.i(3) })]) } }, 'little');
  assert.deepEqual(ticksProgrammes('bedrock', { tags: new Map([['51', doc]]) }), ['bloc|minecraft:repeater{"repeater_delay":2}|1,2,3|4']);
  const src = mondeB(new Map([['0,0,0', new Map([['44', Buffer.from([40])], ['47:0', pierre]])]]));
  const s = (await enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk);
  assert.equal(s.aspects.ticks?.roundtrip, 'EQUAL_ALL', 'chunk fini sans mise à jour : les AJOUTS sont jugés');
});
test('A24 : biome Bedrock hors palette = inconnu (jamais le biome 0) ; Data3D tronqué sans recopie', async () => {
  const { biomes } = await import('../../families/terrain.mjs');
  const pile = (bits, idx, pal) => { const per = Math.floor(32 / bits), mots = Math.ceil(4096 / per); const b = Buffer.alloc(1 + mots * 4 + 4 + pal.length * 4); b[0] = bits << 1; for (let i = 0; i < 4096; i++) { const o = 1 + Math.floor(i / per) * 4; b.writeUInt32LE((b.readUInt32LE(o) | (idx(i) << ((i % per) * bits))) >>> 0, o); } b.writeInt32LE(pal.length, 1 + mots * 4); pal.forEach((v, k) => b.writeInt32LE(v, 1 + mots * 4 + 4 + k * 4)); return b; };
  const d3 = (p) => ({ tags: new Map([['43', Buffer.concat([Buffer.alloc(512), p])]]) });
  const faux = biomes('bedrock', d3(pile(1, (i) => (i === 0 ? 1 : 0), [7])), 'minecraft:the_end');
  assert.equal(faux.brut.get(0)[0], faux.inconnu, 'indice 1 d’une palette d’un biome : inconnu (avant : 0 = océan)');
  assert.ok(faux.invalides.size);
  const bon = biomes('bedrock', d3(pile(1, () => 0, [7])), 'minecraft:the_end');
  assert.equal(bon.brut.get(0)[5], 7); assert.equal(bon.invalides, undefined);
  const tronque = biomes('bedrock', d3(pile(1, () => 0, [7]).subarray(0, 40)), 'minecraft:the_end');
  assert.ok(tronque.invalides.has('Data3D')); assert.equal(tronque.size, 0, 'pile tronquée : rien de recopié');
});

// ── A34 : chaînes NBT non exactes (repli de lecture RÉEL : prismarine) ─────────────────────────
test('A34 : chaîne Modified UTF-8 relue par le repli — signal consommé, jamais une preuve d’égalité', async () => {
  const { parseNbt, chainesNonExactes, MARQUE_NON_EXACTE, plain } = await import('../../lib/nbt.mjs');
  const doc = (octets) => Buffer.concat([Buffer.from([0x0a, 0, 0, 0x08, 0, 1, 0x61, 0, octets.length]), Buffer.from(octets), Buffer.from([0])]);
  const emoji = [0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x80]; // U+1F600 en Modified UTF-8 (paire de substituts)
  const avant = chainesNonExactes().documents;
  process.env.MCCB_NBT_PRISMARINE = '1';
  try {
    const a = plain(await parseNbt(doc(emoji))).a, b = plain(await parseNbt(doc([0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x81])))?.a;
    assert.ok(a.includes(MARQUE_NON_EXACTE)); assert.notEqual(a, b, 'deux chaînes différentes, mêmes caractères de remplacement : plus égales');
    assert.equal(chainesNonExactes().documents, avant + 2);
    assert.equal(plain(await parseNbt(doc([0x41, 0x42]))).a, 'AB', 'témoin ASCII : intact, non compté');
    assert.equal(chainesNonExactes().documents, avant + 2);
  } finally { delete process.env.MCCB_NBT_PRISMARINE; }
  assert.equal(plain(await parseNbt(doc(emoji))).a, '\u{1F600}', 'lecteur exact (chemin normal) : décodé juste');
  assert.match(fs.readFileSync(path.join(TOOLS, 'fixtures', 'build-fixtures.mjs'), 'utf8'), /chainesNonExactes\(\)\.documents\) throw/);
});

// ── A04, A05, A06, A29 : appariements et relations ──────────────────────────────────────────────
const S = (id, x, t, nom) => ({ id, locator: { dim: 'd', pos: [x, 0, 0] }, expected: { id: t, targets: [t], custom_name: nom } });
const Tg = (x, t, nom) => ({ dim: 'd', facts: { id: t, pos: [x, 0, 0], data: {}, custom_name: nom } });
test('A04 : homonymes — affectation qui respecte les deux tolérances ; identité unique verrouillée', async () => {
  const { match } = await import('../../families/entity.mjs');
  // gloutonne : B–T1 (0,25) d'abord, puis A–T2 (1,0) hors tolérance ; optimale : A–T1 (0,35), B–T2 (0,4)
  const m = match([S('A', 0, 'cow', 'Bob'), S('B', 0.6, 'cow', 'Bob')], [Tg(0.35, 'cow', 'Bob'), Tg(1.0, 'cow', 'Bob')], 'direct', 'java');
  assert.equal(m.get('A').facts.pos[0], 0.35); assert.equal(m.get('B').facts.pos[0], 1.0);
  const u = match([S('A', 0, 'cow', 'Max')], [Tg(10, 'cow', 'Max'), Tg(0.1, 'cow')], 'direct', 'java');
  assert.equal(u.get('A').facts.pos[0], 10, 'témoin : nom unique des deux côtés = identité, même loin');
  const perte = match([S('A', 0, 'cow', 'Bob'), S('B', 0.6, 'cow', 'Bob')], [Tg(0.35, 'cow', 'Bob')], 'direct', 'java');
  assert.equal(perte.size, 1, 'une vraie perte reste une perte');
});
test('A05 : joueurs — appariement complet quand il existe (T3)', async () => {
  const { prepare } = await import('../../families/player.mjs');
  const sj = (key, x) => ({ locator: { key, host: false }, expected: { pos: [x, 64, 0], dim: 'minecraft:overworld' } });
  const cible = (key, x) => ({ key, host: false, pos: [x, 64, 0], dim: 'minecraft:overworld' });
  const ctx = { direct: { _players: [cible('C', -0.1), cible('D', 0.5)] }, roundtrip: null };
  await prepare(ctx, [sj('A', 0), sj('B', -0.55)]);
  assert.equal(ctx.direct._joueursApparies.get('A').key, 'D'); assert.equal(ctx.direct._joueursApparies.get('B').key, 'C', 'avant : A–C, B sans cible');
});
test('A06 : passagers au retour comparés par identité et rôle, pas par type', async () => {
  const { liensRetour } = await import('../../families/entity.mjs');
  const m = (uids, types) => { const x = new Map(Object.entries(types)); x.uids = new Map(Object.entries(uids)); return x; };
  const ctx = (ug) => ({ sourceEdition: 'bedrock', _relations: { montures: { source: m({ H: ['P1', 'P2'] }, { H: ['minecraft:pig', 'minecraft:pig'] }), roundtrip: m({ H2: ug }, { H2: ['minecraft:pig', 'minecraft:pig'] }) }, sujetParUuid: new Map([['P1', { id: 's1' }], ['P2', { id: 's2' }]]) }, _entityMatch: { roundtrip: new Map([['s1', { facts: { uuid: 'Q1' } }], ['s2', { facts: { uuid: 'Q2' } }]]) } });
  assert.equal(liensRetour({ uuid: 'H' }, { uuid: 'H2' }, ctx(['Q2', 'Q1'])).liensDiff, true, 'même type, passagers échangés (avant : identiques)');
  assert.equal(liensRetour({ uuid: 'H' }, { uuid: 'H2' }, ctx(['Q1', 'Q2'])).liensDiff, false, 'témoin');
  const c2 = ctx(['Q1', 'Q2']); c2._relations.sujetParUuid = new Map();
  assert.equal(liensRetour({ uuid: 'H' }, { uuid: 'H2' }, c2).liensNonEtablis, 2, 'identité non établie : jamais une preuve par le type');
});
test('A29 : flèche revenue immobile et tournée = écart ; créature : mouvement dit non jugé', async () => {
  const { mouvementRetour } = await import('../../families/entity.mjs');
  const fl = { id: 'minecraft:arrow', motion: [1, 0, 0], rotation: [90, 0] };
  const v = mouvementRetour(fl, { motion: [0, 0, 0], rotation: [0, 0] });
  assert.ok(v.motion && v.rotation, 'T17 (avant : data.roundtrip PASS)');
  assert.deepEqual(mouvementRetour(fl, { motion: [1, 0, 0], rotation: [90, 0] }), { motion: false, rotation: false, nonJuge: null });
  assert.match(mouvementRetour({ id: 'minecraft:cow', motion: [0.1, 0, 0] }, { motion: [0, 0, 0] }).nonJuge, /non jugé/);
});
test('A29 (suite) : état physique d’une créature jugé par classes — feu, noyade, dégâts de chute, portail ; valeurs volatiles sans effet ignorées', async () => {
  const { physiqueEntite } = await import('../../lib/facts.mjs');
  const { physiqueRetour } = await import('../../families/entity.mjs');
  assert.equal(physiqueEntite(-1, 300, 0, 0), undefined, 'créature au repos : rien à garder');
  assert.equal(physiqueEntite(-20, 280, 2.5, 0), undefined, 'air entamé sans noyade, chute sans dégât : classes par défaut (pas de faux écart)');
  const brule = { physique: physiqueEntite(160, 300, 0, 0) }, chute = { physique: physiqueEntite(0, 300, 10.2, 0) };
  assert.deepEqual(physiqueRetour(brule, {}), ['Fire'], 'créature en feu revenue éteinte : écart (avant : clé volatile, jamais jugée)');
  assert.deepEqual(physiqueRetour(chute, { physique: physiqueEntite(0, 300, 4, 0) }), ['FallDistance'], '8 dégâts en attente → 1 : écart');
  assert.deepEqual(physiqueRetour({}, { physique: physiqueEntite(0, -5, 0, 300) }), ['Air', 'PortalCooldown'], 'ajouts comptés aussi');
  assert.deepEqual(physiqueRetour(brule, { physique: physiqueEntite(40, 300, 0, 0) }), [], 'témoin : toujours en feu');
});
test('A23 (décision 09/12) : clé absente des chaînes du jeu — recensée à part, ni écart ni équivalence', async () => {
  const be = await import('../../families/block_entity.mjs');
  const { clesPrivees } = await import('../../lib/cles-du-jeu.mjs');
  const inconnue = 'MccbCleQuiNExistePasDansLeJeu0912';
  assert.deepEqual(clesPrivees('bedrock', {}, { [inconnue]: '1' }), [inconnue], 'précondition : clé absente des chaînes du jeu');
  const exp = { data: { id: '"Chest"' }, sem: {} };
  const seule = be.roundtripAspect('data', exp, { facts: { data: { id: '"Chest"', [inconnue]: '1' }, sem: {} } }, 'bedrock');
  assert.equal(seule.evaluated, false, 'seule différence : NON ÉVALUÉ (avant : PASS, équivalence déduite d’une absence de nom)');
  assert.equal(seule.reason, 'unknown-game-key-effect-not-proven'); assert.deepEqual(seule.evidence.cles_inconnues_du_jeu, [inconnue]);
  const avec = be.roundtripAspect('data', { data: { id: '"Chest"', Lock: '"a"' }, sem: {} }, { facts: { data: { id: '"Chest"', [inconnue]: '1' }, sem: {} } }, 'bedrock');
  assert.equal(avec.status, 'PARTIAL'); assert.equal(avec.evidence.differing_keys.includes(inconnue), false, 'jamais comptée comme écart');
  assert.deepEqual(avec.evidence.cles_inconnues_du_jeu, [inconnue], 'recensée à part');
  assert.equal(be.roundtripAspect('data', exp, { facts: { data: { id: '"Chest"' }, sem: {} } }, 'bedrock').status, 'PASS', 'témoin');
});

// ── A14, A30, A31 : échanges ───────────────────────────────────────────────────────────────────
const offreJ = (maxUses) => ({ buy: { id: 'minecraft:emerald', count: 1 }, sell: { id: 'minecraft:paper', count: 3 }, maxUses });
const offreB = (maxUses, tier) => ({ buyA: { Name: 'minecraft:emerald', Count: 1 }, sell: { Name: 'minecraft:paper', Count: 3 }, ...(maxUses === undefined ? {} : { maxUses }), traderExp: 1, rewardExp: 1, uses: 0, ...(tier === undefined ? {} : { tier }) });
const semO = (l) => ({ Offers: JSON.stringify({ Recipes: l }) });
test('A30 : offres permutées appariées sur leurs propriétés ; A31 : condition inconnue visible ; A14 : offre verrouillée dite', async () => {
  const { paireOffres, verdictEchanges } = await import('../../families/entity.mjs');
  const { pairs } = paireOffres('java', [offreJ(4), offreJ(12)], [offreB(12), offreB(4)]);
  assert.deepEqual(pairs.map((p) => [p.o.maxUses, p.x.maxUses]), [[4, 4], [12, 12]], 'T18 (avant : appariées en croix, 2 faux écarts de stock)');
  const v = verdictEchanges('trade_max_uses', 'java', { sem: semO([offreJ(4), offreJ(12)]) }, { sem: semO([offreB(4), offreB(undefined)]) }, 'direct');
  assert.equal(v.status, 'PASS'); assert.equal(v.evidence.not_judged, 1); assert.equal(v.evidence.complete, false, 'T19 : l’inconnue ne disparaît plus derrière un PASS');
  const verr = paireOffres('java', [offreJ(4)], [offreB(4, 3)], undefined, 0);
  assert.equal(verr.pairs[0].verrouillee, true, 'offre retrouvée mais verrouillée (niveau 3 > TradeTier 0)');
});

// ── A08, A09, A32, A37, A38 : objets ───────────────────────────────────────────────────────────
const P = [10, 64, 10], Q = [11, 64, 10];
const bchest = (pos, items, pair = {}) => T.c({ id: T.str('Chest'), x: T.i(pos[0]), y: T.i(pos[1]), z: T.i(pos[2]), Items: T.lc(items), ...pair });
const pairTo = (pos, lead) => ({ pairx: T.i(pos[0]), pairz: T.i(pos[2]), ...(lead === undefined ? {} : { pairlead: T.b(lead) }) });
test('A08 : coffre double — une décision de permutation par coffre, quantité jugée sur la pile jugée', async () => {
  const src = bedrockWorld({ blockEntities: [bchest(P, [bItem('minecraft:diamond', 1, 0)], pairTo(Q, 1)), bchest(Q, [bItem('minecraft:diamond', 2, 0)])] });
  const sortie = (a, b) => view('bedrock', bedrockWorld({ blockEntities: [bchest(P, a, pairTo(Q, 1)), bchest(Q, b)] }));
  const atP = (rows) => rows.find((x) => x.subject.locator.pos.join() === P.join()).res;
  const inverse = atP(await run('item_stack', { source: src, sourceEdition: 'bedrock', roundtrip: sortie([bItem('minecraft:diamond', 2, 0)], [bItem('minecraft:diamond', 1, 0)]) }));
  assert.equal(inverse.count.roundtrip.evidence.cause, 'double-chest-halves-shown-in-other-order', 'vraie inversion des moitiés : classée comme telle');
  const melange = atP(await run('item_stack', { source: src, sourceEdition: 'bedrock', roundtrip: sortie([bItem('minecraft:diamond', 2, 0)], [bItem('minecraft:emerald', 1, 0)]) }));
  assert.equal(melange.count.roundtrip.status, 'FAIL'); assert.equal(melange.count.roundtrip.evidence?.cause, undefined, 'mélange : jamais excusé par l’inversion');
  const temoin = atP(await run('item_stack', { source: src, sourceEdition: 'bedrock', roundtrip: sortie([bItem('minecraft:diamond', 1, 0)], [bItem('minecraft:diamond', 2, 0)]) }));
  assert.equal(temoin.count.roundtrip.status, 'PASS');
  assert.doesNotMatch(fs.readFileSync(path.join(TOOLS, 'families', 'item_stack.mjs'), 'utf8'), /mir: mir\.item/, 'plus de pile jumelle choisie pile par pile');
});
test('A09 : composant ajouté vide mais significatif (incassable) vu au retour ; vide neutre ignoré', async () => {
  const jchest = (items) => T.c({ id: T.str('minecraft:barrel'), x: T.i(1), y: T.i(64), z: T.i(1), Items: T.lc(items) });
  const epee = (c) => T.c({ Slot: T.b(0), id: T.str('minecraft:iron_sword'), count: T.i(1), ...(c ? { components: T.c(c) } : {}) });
  const src = javaWorld({ blockEntities: [jchest([epee()])] });
  const juge = async (c) => (await run('item_stack', { source: src, sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jchest([epee(c)])] })) }))[0].res.identity.roundtrip;
  const inc = await juge({ 'minecraft:unbreakable': T.c({}) });
  assert.equal(inc.status, 'FAIL'); assert.deepEqual(inc.evidence.ajoutes, ['minecraft:unbreakable'], 'avant : `{}` ajouté ignoré');
  assert.equal((await juge({ 'minecraft:enchantments': T.c({}) })).status, 'PASS', 'témoin : table d’enchantements vide = aucun enchantement');
});
test('A32 : cadre vide rempli = écart, vide resté vide = conforme ; enchantement ajouté à l’objet du cadre vu', async () => {
  const { cadreVerdict } = await import('../../families/entity.mjs');
  assert.equal(cadreVerdict('java', null, { item: 'minecraft:diamond', count: 1, rotation: 0 }, 'r').status, 'FAIL', 'T20 (avant : non évalué)');
  assert.equal(cadreVerdict('java', null, null, 'r').status, 'PASS');
  const a = { item: 'minecraft:iron_sword', count: 1, rotation: 0 };
  const v = cadreVerdict('java', a, { ...a, details: { 'minecraft:enchantments': ['sharpness:5'] } }, 'r');
  assert.equal(v.status, 'PARTIAL'); assert.equal(v.evidence.ecarts[0].ajoute, true, 'T28 (avant : PASS)');
  assert.equal(cadreVerdict('java', a, { ...a }, 'r').status, 'PASS', 'témoin');
});
test('A37 : contenu rangé — symétrique (détail gagné vu) et association exclusive maximale (permutation légitime admise)', async () => {
  const { comparerDetail } = await import('../../lib/details-objet.mjs');
  const epee = (d) => ({ id: 'minecraft:iron_sword', count: 1, slot: 0, ...(d ? { details: d } : {}) });
  assert.equal(comparerDetail('java', 'minecraft:container', [epee()], [epee({ 'minecraft:enchantments': ['sharpness:5'] })]).ok, false, 'T26 (avant : acceptée)');
  assert.equal(comparerDetail('java', 'minecraft:container', [epee()], [epee()]).ok, true);
  const pap = (nom) => ({ id: 'minecraft:paper', count: 1, ...(nom ? { details: { 'minecraft:custom_name': nom } } : {}) });
  assert.equal(comparerDetail('java', 'minecraft:bundle_contents', [pap(), pap('Note')], [pap('Note'), pap()]).ok, true, 'T27 (avant : false, appariement glouton)');
  assert.equal(comparerDetail('java', 'minecraft:bundle_contents', [pap(), pap('Note')], [pap('Note'), pap('Note')]).ok, false, 'vrai changement : refusé');
});
test('A38 : prédicat sans porteur natif absent = non jugé (plus sanctionné), présent = non jugé aussi', async () => {
  const { comparerDetail } = await import('../../lib/details-objet.mjs');
  const att = { sans_porteur: 'condition state sans porteur Bedrock', blocs: ['minecraft:stone'] };
  const absent = comparerDetail('java', 'minecraft:can_place_on', att, undefined);
  assert.equal(absent.ok, true); assert.ok(absent.nonJuge, 'T25 (avant : { ok:false })');
  assert.ok(comparerDetail('java', 'minecraft:can_place_on', att, ['minecraft:stone']).nonJuge);
  assert.equal(comparerDetail('java', 'minecraft:can_place_on', ['minecraft:stone'], undefined).ok, false, 'témoin : prédicat représentable absent = perte');
});
test('A10 : modernisation ancienne — même nom après un état distinctif refusé ; variante de base admise ; inconnue = null', async () => {
  const { modernisationPlausible: m } = await import('../../families/entity.mjs');
  const A = (n, st, c = 64) => ({ Name: `minecraft:${n}`, Count: c, Block: { name: `minecraft:${n}`, states: st } });
  assert.equal(m(A('sand', { sand_type: 'red' }), { Name: 'minecraft:sand', Count: 64 }), false, 'T4 (avant : plausible)');
  assert.equal(m(A('sand', { sand_type: 'normal' }), { Name: 'minecraft:sand', Count: 64 }), true);
  assert.equal(m(A('sand', { sand_type: 'red' }), { Name: 'minecraft:red_sand', Count: 64 }), true);
});

// ── A13, A33 : données persistantes ───────────────────────────────────────────────────────────
test('A13 : aucune tolérance générique — compteur à trois nombres exact ; position de village à ±1', async () => {
  const { memeEnregistrement } = await import('../../families/donnees.mjs');
  assert.equal(memeEnregistrement({ arbitrary: [5, 10, 20] }, { arbitrary: [6, 11, 21] }), false, 'T9 (avant : équivalents)');
  assert.equal(memeEnregistrement({ last_saved_pos: [5, 10, 20] }, { last_saved_pos: [6, 10, 20] }, true), true, 'témoin : position de village');
  assert.equal(memeEnregistrement({ l: [{ a: 1 }, { a: 2 }] }, { l: [{ a: 2 }, { a: 1 }] }), false, 'liste hors village : ordre gardé');
  assert.equal(memeEnregistrement({ Dwellers: [{ a: 1 }, { a: 2 }] }, { Dwellers: [{ a: 2 }, { a: 1 }] }, true), true, 'habitants : sans ordre');
  assert.equal(memeEnregistrement({ v: 1 }, { v: '1' }), false, 'types gardés');
});
test('A33 : réservation au retour — autre dimension ou autre étage = écart ; type inconnu non jugé', async () => {
  const { evaluate } = await import('../../families/donnees.mjs');
  const sujet = { locator: { key: 'k' }, expected: { kind: 'village_poi', dim: 'minecraft:overworld', pos: [0, 64, 0], type_poi: 0, villageois: 'U' }, aspects: { record: { direct: 'NE:x', roundtrip: 'SAME_VILLAGE_POI' } } };
  const juge = async (p) => (await evaluate(sujet, { direct: { world: null }, roundtrip: { world: {}, _donnees: { villagePoi: [p] } } })).record.roundtrip;
  assert.equal((await juge({ pos: [0, 66, 0], dim: 'minecraft:the_nether', type: 0, villageois: 'U' })).status, 'FAIL', 'T21 (avant : PASS)');
  assert.equal((await juge({ pos: [0, 66, 0], dim: 'minecraft:overworld', type: 0, villageois: 'U' })).status, 'FAIL', '2 blocs plus haut, tolérance 0');
  assert.equal((await juge({ pos: [0, 64, 0], dim: 'minecraft:overworld', type: null, villageois: 'U' })).reason, 'target-poi-type-unknown');
  assert.equal((await juge({ pos: [0, 64, 0], dim: 'minecraft:overworld', type: 0, villageois: 'U' })).status, 'PASS', 'témoin');
});

// ── A12, A16, A17, A35, A15 : monde ────────────────────────────────────────────────────────────
test('A12 : simulation — 2 chunks forcés, 10 actifs = 8 évitables ; au-delà de 10 zones, ajout inévitable admis et borné', async () => {
  const { simulationAjoutee, ajoutMinimalEstime } = await import('../../families/world.mjs');
  const z = (min, max) => ({ dim: 'minecraft:overworld', min, max });
  const t7 = simulationAjoutee({ forced: { 'minecraft:overworld': [[0, 0], [4, 1]] } }, { ticking: [z([0, 0], [79, 31])] }, 'direct');
  assert.equal(t7.status, 'FAIL'); assert.equal(t7.evidence.chunks_en_plus, 8, 'T7 (avant : PASS)');
  const douze = Array.from({ length: 12 }, (_, i) => [i * 2, 0]);
  assert.ok(ajoutMinimalEstime(douze) >= 1, '12 chunks séparés : 10 zones au plus, un ajout est inévitable');
  assert.equal(ajoutMinimalEstime(douze.slice(0, 10)), 0);
  assert.equal(simulationAjoutee({ forced: { 'minecraft:overworld': [[0, 0]] } }, { ticking: [z([0, 0], [15, 15])] }, 'direct').status, 'PASS', 'témoin');
});
test('A16 : pack ajouté jugé par son effet ; collision dossier / archive gardée', async () => {
  const { effetPack, packsRetour, empreintesPacks } = await import('../../families/world.mjs');
  assert.equal(effetPack(['pack.mcmeta', 'data/minecraft/tags/function/tick.json']), 'execute');
  assert.equal(effetPack(['pack.mcmeta', 'data/minecraft/recipe/x.json']), 'surcharge-vanilla');
  assert.equal(effetPack(['pack.mcmeta', 'data/moi/function/f.mcfunction']), 'contenu-propre');
  const b = (effet) => JSON.stringify({ p: { sha1: 'x', effet } });
  assert.equal(packsRetour('{}', b('execute')).evidence.minor_only, undefined, 'pack qui s’exécute : pas mineur d’office');
  assert.equal(packsRetour('{}', b('contenu-propre')).evidence.minor_only, true, 'pack sans effet démontré : secondaire');
  assert.equal(packsRetour('{}', '{}').status, 'PASS');
  const r = tmp('mccb-packs-'); const d = path.join(r, 'datapacks'); fs.mkdirSync(path.join(d, 'foo'), { recursive: true }); fs.writeFileSync(path.join(d, 'foo', 'pack.mcmeta'), '{}');
  const AdmZip = (await import('node:module')).createRequire(import.meta.url)('adm-zip'); const z = new AdmZip(); z.addFile('pack.mcmeta', Buffer.from('{"x":1}')); z.writeZip(path.join(d, 'foo.zip'));
  assert.deepEqual(Object.keys(empreintesPacks(r)).sort(), ['foo', 'foo.zip'], 'avant : l’un écrasait l’autre');
});
test('A17 : fichier de même nom dans un autre espace de noms inventorié ; lectures échouées jamais égales', async () => {
  const { autresDonneesSauvegardees, evaluate } = await import('../../families/world.mjs');
  const { JavaWorld } = await import('../../lib/java/world.mjs');
  const r = tmp('mccb-saved-'); const dat = prismarine.writeUncompressed({ type: 'compound', name: '', value: { data: T.c({ v: T.i(1) }) } }, 'big');
  for (const rel of ['data/autre_mod/scoreboard.dat', 'data/minecraft/scoreboard.dat']) { fs.mkdirSync(path.dirname(path.join(r, rel)), { recursive: true }); fs.writeFileSync(path.join(r, rel), zlib.gzipSync(dat)); }
  const out = await autresDonneesSauvegardees(new JavaWorld(r));
  assert.ok(out['data/autre_mod/scoreboard.dat'], 'avant : exclu sur le seul nom'); assert.equal(out['data/minecraft/scoreboard.dat'], undefined, 'témoin : couvert par la famille scoreboard');
  const sujet = { locator: { key: 'java_only:saved:data/x.dat' }, expected: { value: 'illisible' }, aspects: { value: { direct: 'NA:java-only-world-data', roundtrip: 'EQUAL' } } };
  const v = await evaluate(sujet, { direct: { world: {} }, roundtrip: { world: {}, edition: 'java', _worldFacts: { java_only: { 'saved:data/x.dat': 'illisible' } } } });
  assert.equal(v.value.roundtrip.evaluated, false, 'avant : « illisible » === « illisible » → PASS');
});
test('A35 : spawn du monde — hauteur et dimension jugées ; surface cherchée par Bedrock non jugée', async () => {
  const { evaluate } = await import('../../families/world.mjs');
  const juge = async (exp, vu, srcEd = 'java') => (await evaluate({ locator: { key: 'spawn' }, expected: { value: exp }, aspects: { value: { direct: 'MAP:spawn', roundtrip: 'EQUAL' } } }, { sourceEdition: srcEd, direct: { world: {}, _worldFacts: { spawn: vu } }, roundtrip: null })).value.direct;
  const ow = 'minecraft:overworld';
  assert.equal((await juge({ pos: [0, 64, 0], dim: ow }, { pos: [0, 180, 0], dim: ow })).status, 'FAIL', 'T23 (avant : PASS)');
  assert.equal((await juge({ pos: [0, 64, 0], dim: ow }, { pos: [0, 32767, 0], dim: ow })).evaluated, false);
  assert.equal((await juge({ pos: [0, 64, 0], dim: 'minecraft:the_nether' }, { pos: [0, 64, 0], dim: ow })).status, 'NOT_APPLICABLE', 'Bedrock : spawn du monde dans l’Overworld seulement');
  assert.equal((await juge({ pos: [0, 64, 0], dim: ow }, { pos: [0, 64, 0], dim: ow })).status, 'PASS', 'témoin');
});
test('A15 : dimension à chemin imbriqué et dimension sans région inventoriées', async () => {
  const { JavaWorld } = await import('../../lib/java/world.mjs');
  const r = tmp('mccb-dims-');
  fs.mkdirSync(path.join(r, 'dimensions', 'mod', 'a', 'b', 'region'), { recursive: true });
  fs.mkdirSync(path.join(r, 'dimensions', 'mod', 'c', 'data'), { recursive: true });
  const ids = new JavaWorld(r).dimensions().map((d) => d.id);
  assert.ok(ids.includes('mod:a/b'), 'avant : un seul niveau lu'); assert.ok(ids.includes('mod:c'), 'avant : dimension à données seules omise');
});

// ── A07, A27 : structures ──────────────────────────────────────────────────────────────────────
test('A07 : extension mesurée à part de l’amputation (T5) ; A27 : aucune tolérance sur une coupure de chunk', async () => {
  const { amputationExtension } = await import('../../lib/structures.mjs');
  const ae = amputationExtension([[0, 0, 0, 9, 9, 9]], [[0, 0, 0, 159, 9, 15]]);
  assert.equal(ae.amputation, 0); assert.equal(ae.extension, 25600 - 1000, 'T5 : 24 600 blocs ajoutés (avant : non comptés)');
  // rapport F/G (F21) : plus aucun volume retiré d'avance — la tolérance d'un bloc, non mesurée, n'excuse ni n'accuse
  const { couvertureToleree } = await import('../../families/structure.mjs');
  const coupe = [16, 0, 16, 31, 9, 31];
  assert.equal(couvertureToleree([{ bb: coupe, zones: [coupe] }], 'x').evidence.judged, 2560, 'section 16×16 entière contrôlée (avant A27 : 14×14)');
});
test('A07 (aller, 09/12) : structure entièrement ajoutée par la sortie Bedrock comptée ; structure sans donnée Bedrock native non jugée', async () => {
  const { evaluate } = await import('../../families/structure.mjs');
  const z39 = (zs) => { const b = Buffer.alloc(4 + 25 * zs.length); b.writeInt32LE(zs.length, 0); zs.forEach(([type, bb], i) => { bb.forEach((v, k) => b.writeInt32LE(v, 4 + 25 * i + 4 * k)); b[4 + 25 * i + 24] = type; }); return b; };
  const sortie = (zones) => ({ edition: 'bedrock', world: mondeB(new Map(zones.map(([cx, type]) => [`0,${cx},0`, new Map([['57', z39([[type, [cx * 16, 0, 0, cx * 16 + 9, 9, 9]]])]])]))) });
  const sujet = { family: 'structure', locator: { kind: 'structures_ajoutees', dim: 'minecraft:overworld' }, expected: { starts: ['0,0|minecraft:swamp_hut'], attendus_bedrock: ['0,0|0x39|2', '0,0|0x77|minecraft:swamp_hut'] }, aspects: { added_structures: { direct: 'BEDROCK_ZONES_VS_JAVA_REFS', roundtrip: 'NONE_ADDED' } } };
  const juge = async (z) => (await evaluate(sujet, { direct: sortie(z), roundtrip: null })).added_structures.direct;
  const plus = await juge([[0, 2], [5, 3]]);
  assert.equal(plus.status, 'FAIL'); assert.deepEqual(plus.evidence.ajoutees, ['5,0|0x39|3'], 'monument ajouté à l’aller (avant : NE « inventaire non automatisé »)');
  assert.equal((await juge([[0, 2]])).status, 'PASS', 'témoin : la cabane de la source seule');
  const inconnue = await juge([[0, 2], [7, 9]]);
  assert.equal(inconnue.status, 'PASS'); assert.equal(inconnue.evidence.not_judged, 1, 'type sans structure Java native de référence : non jugé, compté');
  const ancien = { ...sujet, expected: { starts: sujet.expected.starts }, aspects: { added_structures: { direct: 'NE:cross-edition-structure-inventory-not-automated', roundtrip: 'NONE_ADDED' } } };
  assert.equal((await evaluate(ancien, { direct: sortie([[5, 3]]), roundtrip: null })).added_structures.direct.evaluated, false, 'registre antérieur : non évalué');
});
test('A07 (retour, contrôle d’identité 09/12) : zone de la source dont le chunk central n’a pas de terrain jamais comptée « ajoutée »', async () => {
  const { evaluate } = await import('../../families/structure.mjs');
  const z39 = (type, cx) => { const b = Buffer.alloc(29); b.writeInt32LE(1, 0); [cx * 16, 0, 0, cx * 16 + 9, 9, 9].forEach((v, k) => b.writeInt32LE(v, 4 + 4 * k)); b[28] = type; return b; };
  const retour = { edition: 'bedrock', world: mondeB(new Map([['0,0,0', new Map([['57', z39(2, 0)]])], ['0,3,0', new Map([['57', z39(1, 3)]])]])) };
  const sujet = { family: 'structure', locator: { kind: 'structures_ajoutees', dim: 'minecraft:overworld' }, expected: { zones: ['0,0|0x39|2'], zones_completes: ['0,0|0x39|2', '3,0|0x39|1'] }, aspects: { added_structures: { direct: 'JAVA_STARTS_VS_BEDROCK_ZONES', roundtrip: 'NONE_ADDED' } } };
  assert.equal((await evaluate(sujet, { direct: null, roundtrip: retour })).added_structures.roundtrip.status, 'PASS', 'source contre elle-même (avant : FAIL, zone 3,0 « ajoutée »)');
  const sansC = { ...sujet, expected: { zones: ['0,0|0x39|2'], zones_completes: ['0,0|0x39|2'] } };
  assert.equal((await evaluate(sansC, { direct: null, roundtrip: retour })).added_structures.roundtrip.status, 'FAIL', 'témoin : zone réellement ajoutée');
});

// ── A22 : scoreboards ──────────────────────────────────────────────────────────────────────────
test('A22 : porteur remplacé = ajout, même nombre de lignes ; affichage ajouté compté', async () => {
  const { evaluate } = await import('../../families/scoreboard.mjs');
  const add = { locator: { kind: 'additions' }, expected: { objectives: ['o'], scores: 1 }, aspects: { value: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } };
  const sc = { locator: { kind: 'score', objective: 'o', holder: 'Alice' }, expected: { objective: 'o', holder: 'Alice', value: 1 }, aspects: { value: { direct: 'EQUAL', roundtrip: 'EQUAL' } } };
  const juge = async (s) => (await evaluate(add, { _scoreSujets: [add, sc], direct: { world: null }, roundtrip: { world: {}, _scoreboard: s } })).value.roundtrip;
  const v = await juge({ objectives: [{ name: 'o', criteria: 'dummy' }], scores: [{ objective: 'o', holder: 'Bob', value: 1 }], slots: {} });
  assert.equal(v.status, 'FAIL'); assert.deepEqual(v.evidence.scores_en_plus, ['o:Bob'], 'avant : même nombre de lignes → PASS');
  assert.deepEqual((await juge({ objectives: [{ name: 'o', criteria: 'dummy' }], scores: [{ objective: 'o', holder: 'Alice', value: 1 }], slots: { sidebar: 'o' } })).evidence.affichages_en_plus, ['sidebar']);
  assert.equal((await juge({ objectives: [{ name: 'o', criteria: 'dummy' }], scores: [{ objective: 'o', holder: 'Alice', value: 1 }], slots: {} })).status, 'PASS', 'témoin');
});

// ── A18 : commandes ────────────────────────────────────────────────────────────────────────────
test('A18.1 : transposable / incompatible / indéterminé — pas sur le seul nom racine', async () => {
  const { transposabilite } = await import('../../families/block_entity.mjs');
  assert.equal(transposabilite('java', 'summon villager ~ ~ ~ {Offers:{Recipes:[]}}'), 'indetermine', 'avant : « summon existe » = transposable');
  assert.equal(transposabilite('java', 'say hi'), 'transposable');
  assert.equal(transposabilite('java', 'tp @e[tag=a,limit=1] 1 2 3'), 'transposable');
  assert.equal(transposabilite('java', 'kill @e[nbt={NoAI:1b}]'), 'indetermine');
  assert.equal(transposabilite('java', 'execute on passengers run kill @s'), 'incompatible');
  assert.equal(transposabilite('java', 'data get block 1 2 3'), 'incompatible');
  assert.equal(transposabilite('java', 'tellraw @a {"text":"x","color":"red"}'), 'indetermine');
  assert.equal(transposabilite('java', 'tellraw @a {"text":"x"}'), 'transposable');
  assert.equal(transposabilite('java', 'setblock 1 2 3 minecraft:oak_stairs[facing=east]'), 'indetermine');
});
test('A18.1 (preuves BDS 09/12, 14 commandes WorldSwitch c33 / J04) : sous-commandes et arguments sans équivalent Bedrock en une commande', async () => {
  const { transposabilite } = await import('../../families/block_entity.mjs');
  // chacune était classée « transposable » (racine seule) ; forme Bedrock REFUSÉE par le serveur officiel 1.26.66.1
  assert.equal(transposabilite('java', 'scoreboard players enable @p j04425'), 'incompatible', 'pas d’objectif trigger en Bedrock');
  assert.equal(transposabilite('java', 'effect give @e[tag=t,limit=1] minecraft:glowing 5 0 true'), 'incompatible', 'pas de lueur en Bedrock');
  assert.equal(transposabilite('java', 'clear @p minecraft:written_book 6400'), 'incompatible', 'written_book hors des objets des commandes Bedrock');
  assert.equal(transposabilite('java', 'experience set @p 7 levels'), 'indetermine', '`xp` Bedrock ajoute seulement');
  assert.equal(transposabilite('java', 'item fill block 44 64 1151 container.* with minecraft:bread 2'), 'indetermine', 'replaceitem : un emplacement par commande');
  assert.equal(transposabilite('java', 'place feature minecraft:oak 522 64 934'), 'indetermine', 'noms des éléments générés non établis');
  // témoins : forme Bedrock ACCEPTÉE et exécutée (coffre relu : 7 piles du butin de donjon)
  assert.equal(transposabilite('java', 'loot insert 98 64 938 loot minecraft:chests/simple_dungeon'), 'transposable');
  assert.equal(transposabilite('java', 'effect give @e[tag=t,limit=1] minecraft:speed 5 0 true'), 'transposable');
  assert.equal(transposabilite('java', 'experience add @p 7 levels'), 'transposable');
  assert.equal(transposabilite('java', 'clear @p minecraft:writable_book 6400'), 'transposable');
});
test('A18.3 : texte libre gardé tel quel (say, execute … run say, tell <cible>) ; syntaxe réduite ailleurs', async () => {
  const { normCmd } = await import('../../families/block_entity.mjs');
  assert.notEqual(normCmd('say A  B'), normCmd('say A B'), 'avant : même clé');
  assert.equal(normCmd('execute  as @a  run say  x  y'), 'execute as @a run say  x  y');
  assert.equal(normCmd('tell  @p  a   b'), 'tell @p  a   b', 'un blanc sépare la cible, les suivants appartiennent au message');
  assert.equal(normCmd('  /tp  @a   1 2 3 '), 'tp @a 1 2 3', 'témoin');
});
test('A18.4 : instrument — réponse vide sans succès jamais « acceptée », même seule ; témoins contrôlés partout', async () => {
  const src = fs.readFileSync(path.join(TOOLS, 'reference', 'lire-commandes-bedrock.mjs'), 'utf8');
  assert.doesNotMatch(src, /Number\(p\.SuccessCount\) > 0 \|\| seule/);
  assert.doesNotMatch(src, /const faux = seule \? \[\]/);
  const table = zlib.gunzipSync(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'commandes-lues-bedrock-1.26.66.1.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean).map(JSON.parse);
  assert.equal(table.filter((e) => e.lu === 'accepte' && e.sortie === '' && !(e.succes > 0)).length, 0, 'mesure : aucun des 7 955 textes n’était classé « accepté » sur un silence');
});

// ── A20 : banc de mutations ────────────────────────────────────────────────────────────────────
test('A20 : longueur de preuve ≠ meilleure détection ; changement global ≠ détection de la cible', async () => {
  const { comparer, ampleur } = await import('../../banc-mutations/justesse.mjs');
  const V = (s, ev) => ({ evaluated: true, status: s, evidence: ev });
  const un = (a, b, cle = 's1|x|direct', asp = null) => comparer(new Map([[cle, a]]), new Map([[cle, b]]), ['direct'], new Set(['s1']), new Set(['s1', 's2']), asp);
  assert.equal(un(V('FAIL', { differing_count: 2, differing_keys: ['a'] }), V('FAIL', { differing_count: 2, differing_keys: ['a', 'b'] })).detect.length, 0, 'T6 : 2 erreurs de part et d’autre, 1 puis 2 exemples');
  assert.equal(ampleur(V('FAIL', { ecarts: [1, 2] })), null, 'liste sans compteur : ampleur inconnue');
  const g = un(V('PASS'), V('FAIL'), 'g|x|direct');
  assert.equal(g.detect.length, 0); assert.equal(g.detectGlobal.length, 1, 'sujet global : dit à part');
  assert.equal(un(V('PASS'), V('FAIL'), 's1|autre|direct', new Set(['x'])).collaterales.length, 1, 'autre aspect de la cible : collatéral');
  assert.equal(un(V('PASS'), V('FAIL')).detect.length, 1, 'témoin');
});

// ── A02 : couverture ───────────────────────────────────────────────────────────────────────────
test('A02 : couverture — toutes les conventions, sujets non évalués et non applicables comptés', async () => {
  const { noterCouverture } = await import('../../lib/couverture.mjs');
  const c = {};
  noterCouverture(c, 'entity', 'trade_max_uses', 'direct', { evaluated: true, status: 'PASS', evidence: { compares: 10, not_judged: 90 } });
  noterCouverture(c, 'entity', 'trade_max_uses', 'direct', { evaluated: true, status: 'PASS', evidence: { compares: 1, unproven_in_target: ['maxUses'] } });
  noterCouverture(c, 'entity', 'trade_max_uses', 'direct', { evaluated: false, reason: 'x' });
  noterCouverture(c, 'entity', 'trade_max_uses', 'direct', { evaluated: true, status: 'NOT_APPLICABLE' });
  assert.deepEqual(c['entity.trade_max_uses.direct'], { juges: 11, non_juges: 91, sujets: 2, sujets_non_evalues: 1, sujets_non_applicables: 1 }, 'T12 (avant : 0 jugé, 90 non jugés)');
});

// ── A01, A25 : intégrité de publication (le comparatif RÉEL, sur des données synthétiques) ─────
test('A01 : deux JSON concordants sans résultats ni enregistrements = cellule INVALIDE (T8) ; A25 : comparatif dans l’empreinte', async () => {
  const racine = tmp('mccb-cmp-');
  const cell = path.join(racine, '04-notation-chunker-1.21.0-r114', 'B01'); fs.mkdirSync(cell, { recursive: true });
  fs.writeFileSync(path.join(cell, 'summary.json'), JSON.stringify({ world: 'B01@1.0', direct_run: 'B01_aller', roundtrip_run: 'B01_retour', results_file: { file: 'results.jsonl.gz', sha256: 'a' }, summary: [], families: 'toutes' }));
  fs.writeFileSync(path.join(cell, 'pertes-par-gravite.json'), JSON.stringify({ notation: { results_sha256: 'a', familles: 'toutes' }, table: { version: '1.20' }, levels: { direct: {}, roundtrip: {} } }));
  const out = path.join(racine, 'comparatif.md');
  const r = spawnSync(process.execPath, [path.join(TOOLS, 'results', 'comparer-2026-11.mjs'), out], { cwd: path.join(TOOLS, '..'), env: { ...process.env, MCCB_NOTATION_RACINE: racine }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const ligne = fs.readFileSync(out, 'utf8').split('\n').find((l) => l.startsWith('| B01 |'));
  assert.match(ligne, /INVALIDE — .*résultats détaillés absents/); assert.match(ligne, /triée? .*table|tri sans empreinte de table/);
  assert.ok(fs.existsSync(out.replace(/\.md$/, '.couverture.md')), 'couverture fine publiée à part');
  const { scorerIdentity } = await import('../../lib/fingerprint.mjs');
  assert.ok(JSON.stringify(scorerIdentity()).includes('comparer-2026-11.mjs') || fs.readFileSync(path.join(TOOLS, 'lib', 'fingerprint.mjs'), 'utf8').includes("'tools/results/comparer-2026-11.mjs'"));
  void crypto;
});

// ── Ajustements tirés du contrôle sur sorties réelles (09/12/2026) ─────────────────────────────
test('A03 (contrôle je2be B01) : entrée de palette au nom vide sans effet tant qu’inutilisée ; utilisée = nom « » (ni air, ni source)', async () => {
  const { decodeSubChunk } = await import('../../lib/bedrock/world.mjs');
  const deux = (idx) => { const b = Buffer.alloc(3 + 512 + 4); b[0] = 8; b[1] = 1; b[2] = 1 << 1; for (let i = 0; i < 4096; i++) if (idx(i)) b.writeUInt32LE((b.readUInt32LE(3 + Math.floor(i / 32) * 4) | (1 << (i % 32))) >>> 0, 3 + Math.floor(i / 32) * 4); b.writeInt32LE(2, 3 + 512); return Buffer.concat([b, paletteLE('minecraft:air'), paletteLE('')]); };
  assert.equal(decodeSubChunk(deux(() => false)).unsupported, undefined, 'entrée vide jamais utilisée : sous-chunk lisible');
  const utilise = decodeSubChunk(deux((i) => i === 7));
  assert.equal(utilise.unsupported, undefined); assert.equal(utilise.layers[0].palette[1].name, '', 'cellule au nom vide : lue « », jamais de l’air ni un bloc de la source');
});
test('A11 (contrôle B03, mesure native) : état seul différent d’une mise à jour Bedrock = exécutée pour le bloc MESURÉ (enclume), non jugé ailleurs (F22) ; perte réelle comptée', async () => {
  const terrain = await import('../../families/terrain.mjs');
  let bloc = 'minecraft:anvil';
  const tick = (etat) => prismarine.writeUncompressed({ type: 'compound', name: '', value: { currentTick: T.i(0), tickList: T.lc(etat === null ? [] : [T.c({ blockState: T.c({ name: T.str(bloc), states: T.c({ liquid_depth: T.i(etat) }) }), time: { type: 'long', value: [0, 10] }, x: T.i(1), y: T.i(2), z: T.i(3) })]) } }, 'little');
  const monde = (etat) => mondeB(new Map([['0,0,0', new Map([['44', Buffer.from([40])], ['47:0', pierre], ['51', tick(etat)]])]]));
  const src = monde(2);
  const s = (await terrain.enumerate({ source: { edition: 'bedrock', world: src } })).find((x) => x.locator.chunk);
  const juge = async (cible) => (await terrain.evaluate(s, { _terrainSource: { edition: 'bedrock', world: src }, direct: null, roundtrip: view('bedrock', cible) })).ticks.roundtrip;
  const etat = await juge(monde(0));
  assert.equal(etat.status, 'PASS'); assert.equal(etat.evidence.etats_differents, 1); assert.ok(etat.evidence.mesure_etat);
  // rapport F/G (F22) : l'enclume ne démontre rien pour un fluide — non jugé (ce test affirmait PASS sur de la lave)
  bloc = 'minecraft:lava'; assert.equal((await juge(monde(0))).evaluated, true, 'autre bloc : perdue'); bloc = 'minecraft:anvil';
  assert.equal((await juge(monde(null))).status, 'FAIL', 'mise à jour perdue : échec');
  assert.equal((await juge(monde(2))).status, 'PASS', 'témoin');
});
test('A15 (contrôle J05) : registre antérieur (générateur seul) comparé sans faux écart de format', async () => {
  const { generateurRetour } = await import('../../families/world.mjs');
  const gen = { settings: { layers: [] }, type: 'minecraft:flat' };
  const trie = (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x);
  const ancien = { type: 'flat', couches: [], brut: JSON.stringify(gen, trie) };
  const cible = { type: 'flat', couches: [], brut: JSON.stringify({ generator: gen, type_dimension: 'minecraft:overworld' }, trie) };
  assert.equal(generateurRetour('java', ancien, cible).status, 'PASS');
  const autre = { type: 'flat', couches: [], brut: JSON.stringify({ generator: { ...gen, type: 'minecraft:noise' }, type_dimension: 'minecraft:overworld' }, trie) };
  assert.equal(generateurRetour('java', ancien, autre).status, 'FAIL', 'générateur différent : toujours un écart');
  const nouveau = { type: 'flat', couches: [], brut: JSON.stringify({ generator: gen, type_dimension: 'minecraft:overworld' }, trie) };
  assert.equal(generateurRetour('java', nouveau, { type: 'flat', couches: [], brut: JSON.stringify({ generator: gen, type_dimension: 'mod:haute' }, trie) }).status, 'FAIL', 'type de dimension changé : écart (registre 09/12)');
});
