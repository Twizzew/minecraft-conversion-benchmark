// Mission R124 — faux positifs du banc relevés par le RÉAUDIT de la notation R123 (20/12/2026, 05-rapports/REAUDIT-NOTATION-R123-2026-12-20.md),
// prouvés au bytecode du jar 26.3 (docs/reference/java-preuves-r124-26.3.txt) ou par les sorties lues. Chaque test commence par la cause qu'il ferme
// (tools/selftest/fautes-r124.mjs y réintroduit une faute par invariant) ; chaque test a un témoin : une vraie perte échoue toujours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, run, view, javaWorld, writeJavaPlayer, status } from './helpers.mjs';
import { dossierTemporaire, OW } from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
/** Notation SYNTHÉTIQUE authentifiable (registre, lignes, résumé recompté) puis VRAI tri (impact-report.mjs) — édition de la source au choix. */
async function trier(lignes, { monde = 'J02@2.0', edition = 'java' } = {}) {
  const dir = dossierTemporaire('mccb-r124-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
  const texte = Buffer.from([{ world: monde, source_edition: edition, java_reference: ref }, ...lignes.map((l) => l.sujet)].map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(fx, zlib.gzipSync(texte));
  const rows = lignes.map((l) => l.row), res = zlib.gzipSync(rows.map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(path.join(dir, 'results.jsonl.gz'), res);
  const { recompter } = await imp('lib/verif-notation.mjs'), { compteurs, couverture } = recompter(rows); const n = ({ not_evaluated, ...counts }) => ({ counts, not_evaluated });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ world: monde, converter: 'x', direct_run: 'a', roundtrip_run: 'b', families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(res), subjects: rows.length }, fixtures: { file: path.relative(REPO, fx).replace(/\\/g, '/'), file_sha256: sha(fs.readFileSync(fx)), content_sha256: sha(texte) }, grading: { mode: 'dev' }, editions_detectees: { direct: edition === 'java' ? 'bedrock' : 'java', roundtrip: edition },
    java_oracle: { authenticated: true, problems: [], reports: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c' }, game: { jar_sha256: 'j', classpath_sha256: 'p', library_problems: [], environnement: 'e' }, mondes_normalises: edition === 'java' ? { roundtrip: 'e' } : { direct: 'e' } }, couverture_interne: couverture,
    summary: Object.entries(compteurs).map(([k, c]) => { const [family, aspect, level] = k.split('|'); return { family, aspect, level, ...n(c) }; }) }));
  const p = spawnSync(process.execPath, [path.join(REPO, 'tools', 'results', 'impact-report.mjs'), dir, '--json', path.join(dir, 'i.json')], { encoding: 'utf8' });
  return { code: p.status, sortie: `${p.stdout}${p.stderr}`, json: p.status === 0 ? JSON.parse(fs.readFileSync(path.join(dir, 'i.json'), 'utf8')) : null };
}
const NE_ = { evaluated: false, status: null, reason: 'n' };
let rang = 0;
/** Une ligne `data` d'entité (ou de bloc-entité) au RETOUR : clés perdues / changées, données de la source. */
const donnees = (family, id, data, { lost = [], changed = [], added = [], monde = 'J02@2.0' } = {}) => { const sid = `${monde}/${family}/${String(++rang).padStart(6, '0')}`;
  return { sujet: { id: sid, family, locator: { dim: OW, pos: [0, 0, 0] }, expected: { id, data }, aspects: { data: { direct: 'x', roundtrip: 'x' } } },
    row: { id: sid, family, aspects: { data: { direct: NE_, behavior: NE_, roundtrip: { evaluated: true, status: 'PARTIAL', rule: `${family}.data.roundtrip`, evidence: { lost, changed, added, differing_keys: [...lost, ...changed, ...added] } } } } } };
};
/** Classe donnée par le VRAI tri à chacune des lignes (dans l'ordre). */
async function classes(lignes, opts) {
  const t = await trier(lignes, opts); assert.equal(t.code, 0, t.sortie);
  const par = new Map(); for (const [c, b] of Object.entries(t.json.levels.roundtrip)) for (const it of b.items) par.set(it.id, c);
  return lignes.map((l) => par.get(l.sujet.id) ?? 'aucune');
}

const NE = (v) => status(v);

test('R124-FP12 : générateur Java — SpawnPotentials vide ≡ une entrée égale à SpawnData (BaseSpawner.load / delay) ; sinon écart (vraie notation)', async () => {
  const { potentielsEquivalents } = await imp('families/block_entity.mjs');
  const sd = JSON.stringify(['c', { entity: ['c', { id: ['s', 'minecraft:spider'] }] }]);
  const un = (id, w = '1') => JSON.stringify(['l', [['c', { data: ['c', { entity: ['c', { id: ['s', id] }] }], weight: ['n', w] }]]]);
  assert.equal(potentielsEquivalents({ SpawnData: sd, SpawnPotentials: '["l",[]]' }, { SpawnData: sd, SpawnPotentials: un('minecraft:spider') }), true, 'Chunker / UMT J01 retour (avant : MINEUR)');
  assert.equal(potentielsEquivalents({ SpawnData: sd }, { SpawnData: sd, SpawnPotentials: un('minecraft:spider', '7') }), true, 'liste absente (WeightedList.of(SpawnData)), poids quelconque');
  assert.equal(potentielsEquivalents({ SpawnData: sd, SpawnPotentials: '["l",[]]' }, { SpawnData: sd, SpawnPotentials: un('minecraft:zombie') }), false, 'témoin : autre créature');
  const deux = JSON.stringify(['l', [JSON.parse(un('minecraft:spider'))[1][0], JSON.parse(un('minecraft:zombie'))[1][0]]]);
  assert.equal(potentielsEquivalents({ SpawnData: sd, SpawnPotentials: '["l",[]]' }, { SpawnData: sd, SpawnPotentials: deux }), false, 'témoin : deux entrées');
  const gen = (pot) => T.c({ id: T.str('minecraft:mob_spawner'), x: T.i(1), y: T.i(2), z: T.i(3), SpawnData: T.c({ entity: T.c({ id: T.str('minecraft:spider') }) }), SpawnPotentials: pot, Delay: T.s(20) });
  const pot = (id) => T.lc([T.c({ data: T.c({ entity: T.c({ id: T.str(id) }) }), weight: T.i(1) })]);
  const rt = async (ret) => NE((await run('block_entity', { source: javaWorld({ blockEntities: [gen(T.lc([]))] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [ret] })) }))[0].res.data.roundtrip);
  assert.equal(await rt(gen(pot('minecraft:spider'))), 'PASS', 'vraie notation du retour');
  assert.notEqual(await rt(gen(pot('minecraft:zombie'))), 'PASS', 'témoin : générateur changé');
});

test('R124-FP13 : `Dimension` d’une entité non joueur — TECHNIQUE (aucune entité non joueur ne la lit) ; une autre clé ajoutée garde sa classe (vrai tri)', async () => {
  const c = await classes([donnees('entity', 'minecraft:zombie', { id: '"minecraft:zombie"' }, { added: ['Dimension'] }), donnees('entity', 'minecraft:zombie', { id: '"minecraft:zombie"' }, { added: ['PersistenceRequired'] })]);
  assert.deepEqual(c, ['TECHNICAL', 'MAJOR'], 'UMT J01–J05 retour (avant : 447 MINEURS)');
});

test('R124-FP14 : entité suspendue — `TileX/Y/Z` ajoutés TECHNIQUES, `NoGravity` jamais lu (cadre, tableau…) ; ailleurs `NoGravity` reste comparé (vraie notation)', async () => {
  const c = await classes([donnees('entity', 'minecraft:item_frame', { id: '"minecraft:item_frame"' }, { added: ['TileX', 'TileY', 'TileZ'] }), donnees('entity', 'minecraft:item_frame', { id: '"minecraft:item_frame"' }, { changed: ['block_pos'] })]);
  assert.deepEqual(c, ['TECHNICAL', 'MINOR'], 'WS J02 retour (avant : MINEUR) ; témoin : block_pos changé');
  const { cleNonLue } = await imp('families/entity.mjs');
  assert.equal(cleNonLue('java', 'minecraft:glow_item_frame', 'NoGravity'), true);
  assert.equal(cleNonLue('java', 'minecraft:zombie', 'NoGravity'), false, 'témoin : une créature tombe');
  const ent = (id, extra) => T.c({ id: T.str(id), Pos: T.ld([1, 2, 3]), UUID: T.ia([1, 2, 3, 4]), ...extra });
  const rt = async (a, b) => NE((await run('entity', { source: javaWorld({ entities: [a] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ entities: [b] })) }))[0].res.data.roundtrip);
  assert.equal(await rt(ent('minecraft:item_frame', { NoGravity: T.b(1), block_pos: T.ia([1, 2, 3]) }), ent('minecraft:item_frame', { block_pos: T.ia([1, 2, 3]) })), 'PASS', 'cadre : NoGravity perdu sans effet');
  assert.notEqual(await rt(ent('minecraft:armor_stand', { NoGravity: T.b(1) }), ent('minecraft:armor_stand', {})), 'PASS', 'témoin : porte-armure qui tombe');
});

test('R124-FP15 : source de biomes de l’End avec une `seed` ignorée par le codec — définition standard ; un autre type reste personnalisé', async () => {
  const { estStandard } = await imp('families/world.mjs');
  const end = (b) => estStandard('minecraft:the_end', { type: 'minecraft:noise', settings: 'minecraft:end', biome_source: b }, 'minecraft:the_end');
  assert.equal(end({ seed: '-768386703799258189', type: 'minecraft:the_end' }), true, 'Chunker J01–J05 retour (avant : MAJEUR)');
  assert.equal(end({ type: 'minecraft:the_end' }), true);
  assert.equal(end({ type: 'minecraft:fixed', biome: 'minecraft:plains' }), false, 'témoin : autre source de biomes');
  assert.equal(estStandard('minecraft:overworld', { type: 'minecraft:noise', settings: 'minecraft:overworld', biome_source: { preset: 'minecraft:overworld', type: 'minecraft:multi_noise', extra: 1 } }, 'minecraft:overworld'), false, 'témoin : seule la source de l’End est relue sans ses champs');
});

test('R124-FP16 : carte parente Bedrock (échelle ≥ 1) qu’aucun objet ne référence — sans porteur Java ; tenue par un objet ou d’échelle 0 : jugée', async () => {
  const { carteParenteSansPorteur } = await imp('families/donnees.mjs');
  const cartes = [{ id: '10', scale: 0, parent: '11' }, { id: '11', scale: 1, parent: '12' }, { id: '12', scale: 2, parent: '-1' }, { id: '20', scale: 1, parent: null }, { id: '30', scale: 0, parent: '31' }, { id: '31', scale: 0, parent: null }];
  const ctx = (registre) => ({ _registre: registre, _donneesCartes: cartes });
  const joueur = (id) => ({ family: 'player', expected: { inventaire: [{ sem: `{"Name":"minecraft:filled_map","tag":{"map_uuid":${id}}}` }] } });
  const c0 = ctx([joueur('10')]);
  assert.equal(carteParenteSansPorteur(c0, { id: '11', scale: 1 }), true, 'B02 : 64 parentes (avant : MAJEUR je2be / UMT)');
  assert.equal(carteParenteSansPorteur(c0, { id: '12', scale: 2 }), true);
  assert.equal(carteParenteSansPorteur(c0, { id: '10', scale: 0 }), false, 'témoin : carte d’échelle 0');
  assert.equal(carteParenteSansPorteur(c0, { id: '31', scale: 0 }), false, 'témoin : carte d’échelle 0 désignée comme parente — jugée');
  assert.equal(carteParenteSansPorteur(c0, { id: '20', scale: 1 }), false, 'témoin : carte d’échelle 1 qui n’est la parente de personne');
  assert.equal(carteParenteSansPorteur(ctx([joueur('10'), joueur('11')]), { id: '11', scale: 1 }), false, 'témoin : parente tenue par un objet');
  assert.equal(carteParenteSansPorteur({ _donneesCartes: cartes }, { id: '11', scale: 1 }), false, 'témoin : registre absent — jugée');
});

test('R124-FP17 : enchantements Bedrock `ench` — ensemble de paires id/niveau (ordre libre) ; `ench[i].id` n’est pas un contenu de pile', async () => {
  const { itemDiff, CONTENU_PILE } = await imp('lib/slots.mjs'); const { cheminsFideles } = await imp('lib/nbt.mjs');
  const P = (e) => JSON.stringify({ Name: 'minecraft:netherite_sword', Count: 1, tag: { ench: e } });
  const a = [{ id: 14, lvl: 3 }, { id: 17, lvl: 1 }, { id: 10, lvl: 2 }], b = [{ id: 10, lvl: 2 }, { id: 14, lvl: 3 }, { id: 17, lvl: 1 }];
  assert.deepEqual(itemDiff(P(a), P(b)), [], 'épée B02 Chunker / je2be (avant : CRITIQUE)');
  assert.deepEqual(cheminsFideles(P(a), P(b), { root: 'bedrock-item' }), [], 'forme fidèle : même règle');
  assert.ok(itemDiff(P(a), P([{ id: 10, lvl: 2 }, { id: 14, lvl: 2 }, { id: 17, lvl: 1 }])).length > 0, 'témoin : niveau changé');
  assert.ok(cheminsFideles(P(a), P([{ id: 10, lvl: 2 }, { id: 14, lvl: 3 }])).length > 0, 'témoin : enchantement perdu');
  assert.equal(CONTENU_PILE.test('tag.ench.id'), false); assert.equal(CONTENU_PILE.test('tag.Items.id'), true, 'témoin : objet rangé'); assert.equal(CONTENU_PILE.test('Count'), true);
  // hors d'un contexte d'objet reconnu (gameRead ne trie que là, R128-18) : la forme fidèle garde sa propre règle
  const { cheminsFideles: cf } = await import('../../lib/nbt.mjs'), en = (...l) => `{"tag":{"ench":[${l.map((n) => `{"id":${n}s,"lvl":1s}`).join(',')}]}}`; assert.deepEqual(cf(en(9, 17), en(17, 9)), []); assert.ok(cf(en(9, 17), en(9, 18)).length);
});

test('R124-FP18 : `can_break` / `can_place_on` — prédicat seul ≡ liste d’un prédicat (compactListCodec) ; d’autres blocs = écart', async () => {
  const { itemDiff } = await imp('lib/slots.mjs'); const { cheminsFideles } = await imp('lib/nbt.mjs');
  const C = (k, v) => JSON.stringify({ id: 'minecraft:iron_pickaxe', count: 1, components: { [`minecraft:${k}`]: v } });
  for (const k of ['can_break', 'can_place_on']) {
    assert.deepEqual(itemDiff(C(k, { blocks: 'minecraft:stone' }), C(k, [{ blocks: 'minecraft:stone' }])), [], `${k} (WS J01 retour, avant : CRITIQUE)`);
    assert.deepEqual(cheminsFideles(C(k, { blocks: 'minecraft:stone' }), C(k, [{ blocks: 'minecraft:stone' }]), { root: 'java-item' }), [], 'forme fidèle');
    assert.ok(itemDiff(C(k, { blocks: 'minecraft:stone' }), C(k, [{ blocks: 'minecraft:dirt' }])).length > 0, 'témoin : autres blocs');
  }
  // rejeu WS J01 retour : `can_break` réglé, la forme fidèle prenait le relais — ruche imbriquée 10−3 → 7−0 (même temps restant, R123-FP10)
  const R = (m, t) => JSON.stringify({ id: 'minecraft:beehive', count: 1, components: { 'minecraft:bees': [{ entity_data: { id: 'minecraft:bee' }, min_ticks_in_hive: m, ticks_in_hive: t }] } });
  assert.deepEqual(cheminsFideles(R(10, 3), R(7, 0), { root: 'java-item' }), [], 'forme fidèle : abeille, même temps restant (WS J01 retour, avant : CRITIQUE)');
  assert.ok(cheminsFideles(R(10, 3), R(5, 0), { root: 'java-item' }).length > 0, 'témoin : temps restant changé');
});

test('R124-FP19 : effets actifs du joueur — amplifier 0, ambient faux, show_particles vrai = défauts du codec ; durée, niveau ou icône différents = écart (vraie notation)', async () => {
  const { persistantsLus } = await imp('families/player.mjs');
  const L = (l) => persistantsLus('java', { active_effects: JSON.stringify(l) }).active_effects;
  assert.equal(L([{ duration: 82, id: 'minecraft:night_vision', show_icon: 1 }]), L([{ ambient: 0, amplifier: 0, duration: 82, id: 'minecraft:night_vision', show_icon: 1, show_particles: 1 }]), 'WS J02 retour (avant : MAJEUR)');
  assert.notEqual(L([{ duration: 82, id: 'minecraft:night_vision' }]), L([{ duration: 82, id: 'minecraft:night_vision', amplifier: 1 }]), 'témoin : niveau');
  assert.notEqual(L([{ duration: 82, id: 'minecraft:night_vision', show_particles: 0 }]), L([{ duration: 82, id: 'minecraft:night_vision' }]), 'témoin : particules masquées perdues');
  const jp = (eff) => T.c({ Pos: T.ld([0, 64, 0]), Dimension: T.str('minecraft:overworld'), playerGameType: T.i(1), Inventory: T.lc([]), active_effects: T.lc([T.c(eff)]) });
  const base = { id: T.str('minecraft:water_breathing'), duration: T.i(200), show_icon: T.b(1), show_particles: T.b(0) };
  const un = async (ret) => status((await run('player', { source: javaWorld({ playerFiles: [writeJavaPlayer(jp(base))], level: T.c({}) }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ playerFiles: [writeJavaPlayer(jp(ret))], level: T.c({}) })) }))[0].res.persistent.roundtrip);
  assert.equal(await un({ ...base, ambient: T.b(0), amplifier: T.b(0) }), 'PASS', 'WS J01 retour');
  assert.notEqual(await un({ ...base, duration: T.i(100) }), 'PASS', 'témoin : durée');
});

test('R124-FP20 : `conditionMet` d’un bloc de commande — TRANSITOIRE (recalculé avant l’exécution suivante) ; SuccessCount reste MINEUR (vrai tri)', async () => {
  const c = await classes([donnees('block_entity', 'minecraft:command_block', { id: '"minecraft:command_block"' }, { changed: ['conditionMet'] }), donnees('block_entity', 'minecraft:command_block', { id: '"minecraft:command_block"' }, { changed: ['SuccessCount'] })]);
  assert.deepEqual(c, ['TRANSIENT', 'MINOR'], 'UMT J04 retour (avant : 55 MINEURS)');
});
