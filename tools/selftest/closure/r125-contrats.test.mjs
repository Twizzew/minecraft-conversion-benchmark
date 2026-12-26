// Mission R125 — constats du RÉAUDIT de la notation R124 (21/12/2026, 05-rapports/REAUDIT-NOTATION-R124-2026-12-21.md) et décisions E-1, E-2, E-3, D-2 des
// audits précédents, prouvés au bytecode du jar 26.3 (docs/reference/java-persistance-26.3-r125.txt, java-preuves-r125-26.3.txt) ou par les définitions du
// serveur Bedrock officiel 1.26.70 (docs/reference/bedrock-despawn-1.26.70-r125.txt). Chaque test commence par la cause qu'il ferme
// (tools/selftest/fautes-r125.mjs y réintroduit une faute par invariant) ; chaque test a un témoin : une vraie perte échoue toujours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dossierTemporaire, OW } from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Notation SYNTHÉTIQUE authentifiable puis VRAI tri (impact-report.mjs) — même procédé que r124-contrats.test.mjs. */
async function trier(lignes, { monde = 'J02@2.0', edition = 'java' } = {}) {
  const dir = dossierTemporaire('mccb-r125-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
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
/** Une ligne au RETOUR : aspect `aspect` de la famille, statut et preuve donnés. */
const ligne = (family, aspect, expected, roundtrip, { monde = 'J02@2.0', locator = { dim: OW, pos: [0, 0, 0] } } = {}) => { const sid = `${monde}/${family}/${String(++rang).padStart(6, '0')}`;
  return { sujet: { id: sid, family, locator, expected, aspects: { [aspect]: { direct: 'x', roundtrip: 'x' } } },
    row: { id: sid, family, aspects: { [aspect]: { direct: NE_, behavior: NE_, roundtrip: { evaluated: true, ...roundtrip } } } } };
};
async function classes(lignes, opts) {
  const t = await trier(lignes, opts); assert.equal(t.code, 0, t.sortie);
  const par = new Map(); for (const [c, b] of Object.entries(t.json.levels.roundtrip)) for (const it of b.items) par.set(it.id, c);
  return lignes.map((l) => par.get(l.sujet.id) ?? 'aucune');
}
const ecarts = (v) => v?.evidence?.differing_keys || [];

test('R125-FN2 : persistance EFFECTIVE — animal Java jamais retiré écrit retirable en Bedrock = écart ; forme fidèle (Persistent 1) et sens B → J sans effet = conformes', async () => {
  const { crossData, persistanceJava, persistanceBedrock } = await imp('lib/cross-data.mjs');
  const J = (id, data = {}) => { const d = { id, ...data }; return { id, data: d, sem: d }; }, B = (id, data = {}) => { const d = { identifier: id, ...data }; return { id, data: d, sem: d }; };
  const jb = (id, src, out, bid = id) => ecarts(crossData('entity', 'java', J(id, src), B(bid, out), [id, bid], {})).filter((k) => k !== 'comportement'); // (R128-82) exemples sans groupes de naissance
  const bj = (id, src, out, jid = id) => ecarts(crossData('entity', 'bedrock', B(id, src), J(jid, out), [id, jid], {}));
  assert.deepEqual(jb('minecraft:sheep', { PersistenceRequired: '0' }, { Persistent: '0' }), ['PersistenceRequired'], 'FN-2 : WS J01 aller, 1 561 animaux (avant : PASS)');
  assert.deepEqual(jb('minecraft:sheep', { PersistenceRequired: '0' }, {}), ['PersistenceRequired'], 'FN-2 : UMT J01 aller, clé absente');
  assert.deepEqual(jb('minecraft:sheep', { PersistenceRequired: '0' }, { Persistent: '1' }), [], 'FP-21 : UMT écrit Persistent 1 (avant : MAJEUR)');
  assert.deepEqual(bj('minecraft:wolf', { Persistent: '1' }, { PersistenceRequired: '0' }), [], 'G-2 : loup apprivoisé je2be B02 (un animal Java n’est jamais retiré)');
  assert.deepEqual(bj('minecraft:sheep', {}, {}), [], 'mouton Bedrock apparu naturellement → mouton Java : aucun convertisseur ne peut le rendre retirable');
  assert.deepEqual(jb('minecraft:bee', { PersistenceRequired: '0' }, { Persistent: '0' }), [], 'abeille : aucun minecraft:despawn en Bedrock');
  assert.deepEqual(jb('minecraft:chicken', { PersistenceRequired: '0', IsChickenJockey: '1' }, { Persistent: '0' }), [], 'poule de jockey : retirable des deux côtés');
  assert.deepEqual(jb('minecraft:zombie', { PersistenceRequired: '1' }, { Persistent: '0' }), ['PersistenceRequired'], 'témoin : zombie persistant devenu retirable');
  assert.deepEqual(jb('minecraft:hoglin', { PersistenceRequired: '0' }, { Persistent: '1' }), ['PersistenceRequired'], 'témoin : hoglin retirable rendu persistant par drapeau');
  assert.deepEqual(bj('minecraft:sheep', { Persistent: '1' }, { PersistenceRequired: '0' }, 'minecraft:sheep'), [], 'mouton persistant Bedrock → mouton Java (jamais retiré)');
  assert.deepEqual(bj('minecraft:zombie', { Persistent: '1' }, { PersistenceRequired: '0' }), ['PersistenceRequired'], 'témoin : zombie persistant Bedrock devenu retirable en Java');
  assert.equal(persistanceJava({ id: 'minecraft:cat', PersistenceRequired: '0' }), 'non', 'chat sauvage : retiré (Cat.removeWhenFarAway)');
  assert.equal(persistanceJava({ id: 'minecraft:cat', PersistenceRequired: '0', Owner: [1, 2, 3, 4] }), 'etat', 'chat apprivoisé : jamais retiré');
  assert.equal(persistanceJava({ id: 'minecraft:salmon', CustomName: 'x' }), 'etat', 'poisson nommé (AbstractFish.removeWhenFarAway)');
  assert.equal(persistanceJava({ id: 'minecraft:pillager', RaidId: 3 }), 'etat', 'pillard dans un raid (Raider)');
  assert.equal(persistanceBedrock({ identifier: 'minecraft:vindicator', definitions: ['+minecraft:vindicator'] }), 'type', 'vindicateur Bedrock hors raid : aucun despawn actif');
  assert.equal(persistanceBedrock({ identifier: 'minecraft:vindicator', definitions: ['+minecraft:raid_despawn'] }), 'non', 'groupe raid_despawn actif');
  assert.equal(persistanceBedrock({ identifier: 'minecraft:pillager', definitions: ['+minecraft:raid_persistence'] }), 'etat', 'groupe raid_persistence actif');
  // (R125-FN2b, reconversion c40) passager Java : `Mob.requiresCustomPersistence` = isPassenger || isLeashed — jamais retiré
  const jbP = (src, out) => ecarts(crossData('entity', 'java', J('minecraft:zombie', src), B('minecraft:zombie', out), ['minecraft:zombie'], {}, [], { passagerJava: true })).filter((k) => k !== 'comportement');
  assert.deepEqual(jbP({ PersistenceRequired: '0' }, { Persistent: '1' }), [], 'FN-2b : zombie passager Java → Persistent 1 (WS c40 J02, avant : MAJEUR)');
  assert.deepEqual(jbP({ PersistenceRequired: '0' }, { Persistent: '0' }), ['PersistenceRequired'], 'FN-2b : passager Java écrit retirable = écart');
  assert.deepEqual(ecarts(crossData('entity', 'bedrock', B('minecraft:zombie', { Persistent: '0' }), J('minecraft:zombie', { PersistenceRequired: '0' }), ['minecraft:zombie'], {}, [], { passagerJava: true })), [],
    'FN-2b : zombie Bedrock retirable monté → passager Java, persistant par sa monture (inévitable sans le démonter)');
  assert.deepEqual(jb('minecraft:zombie', { PersistenceRequired: '0' }, { Persistent: '1' }), ['PersistenceRequired'], 'témoin : zombie NON passager rendu persistant par drapeau');
  assert.equal(ecarts(crossData('entity', 'java', J('minecraft:wandering_trader', { PersistenceRequired: '0' }), B('minecraft:wandering_trader', { Persistent: '0' }), ['minecraft:wandering_trader'], {})).includes('PersistenceRequired'), false, 'marchand ambulant : minuteur propre, non comparé');
});

test('R125-FP22 : coffre-fort — `state_updating_resumes_at` (heure + 20 ticks au plus, jar 26.3) ≡ absent ; `server_data` vide ≡ absent ; `rewarded_players` reste comparé', async () => {
  const { gameReadMap } = await imp('lib/nbt.mjs'); const { equivalencesEpreuveEtCoffre } = await imp('families/block_entity.mjs');
  const lu = (d) => { const m = gameReadMap(d, { root: 'java-block-entity' }); equivalencesEpreuveEtCoffre(m); return m; };
  assert.deepEqual(lu({ server_data: '{"state_updating_resumes_at":1183}' }), lu({ server_data: '{}' }), 'Chunker J03 retour (avant : MINEUR)');
  assert.deepEqual(lu({ server_data: '{"state_updating_resumes_at":1183}' }), lu({}), 'sortie sans server_data');
  assert.notDeepEqual(lu({ server_data: '{"state_updating_resumes_at":1183,"rewarded_players":[1,2]}' }), lu({ server_data: '{}' }), 'témoin : joueurs récompensés perdus');
});

test('R125-FP23 : bloc Bedrock rangé dans une donnée (pot de fleurs `PlantBlock`…) — `version` est une estampille de format ; autre nom ou autres états = écart', async () => {
  const { gameReadMap } = await imp('lib/nbt.mjs');
  const pot = (name, states, version) => gameReadMap({ PlantBlock: JSON.stringify({ name, states, version }), id: '"FlowerPot"' }, { root: 'bedrock-block-entity' });
  assert.deepEqual(pot('minecraft:cactus', { age: 0 }, 18168865), pot('minecraft:cactus', { age: 0 }, 18491392), 'Chunker / UMT B03 retour (avant : MINEUR)');
  assert.notDeepEqual(pot('minecraft:cactus', { age: 0 }, 1), pot('minecraft:deadbush', { age: 0 }, 1), 'témoin : autre plante');
  assert.notDeepEqual(pot('minecraft:cactus', { age: 0 }, 1), pot('minecraft:cactus', { age: 3 }, 1), 'témoin : autre état');
});

test('R125-FP24 / R125-T4 : enregistrement Bedrock absent au retour — liste vide seule : NON APPLICABLE ; non NBT ({}) : NON ÉVALUÉ comme présent ; donnée réelle : FAIL', async () => {
  const { verdictBrutAbsent, enregistrementVide } = await imp('families/donnees.mjs');
  assert.equal(verdictBrutAbsent({ sem: '{"data":{"LimboEntities":[]}}' }).status, 'NOT_APPLICABLE', 'FP-24 : Overworld vide (avant : MAJEUR)');
  assert.equal(verdictBrutAbsent({ sem: '{"AutonomousEntityList":[]}' }).status, 'NOT_APPLICABLE', 'FP-24 : AutonomousEntities vide');
  const t4 = verdictBrutAbsent({ sem: '{}' }); assert.equal(t4.evaluated, false, 'T-4 : LevelChunkMetaDataDictionary absent (avant : FAIL MAJEUR)'); assert.equal(t4.reason, 'record-not-nbt');
  assert.equal(verdictBrutAbsent({ sem: '{"AutonomousEntityList":[{"a":1}]}' }).status, 'FAIL', 'témoin : AutonomousEntities de B03 (un acteur)');
  assert.equal(verdictBrutAbsent({ sem: '{"daysSinceLastWTSpawn":"\\u0001i:0"}' }).status, 'FAIL', 'témoin : valeur réelle');
  assert.equal(enregistrementVide('{"a":{}}'), false, 'composé vide sans liste : pas « vide de listes »');
});

test('R125-FP25 : générateur d’épreuves sans configuration écrite — `spawn_data {entity:{}}` ≡ absent ; avec une configuration ou une créature : comparé', async () => {
  const { gameReadMap } = await imp('lib/nbt.mjs'); const { equivalencesEpreuveEtCoffre } = await imp('families/block_entity.mjs');
  const lu = (d) => { const m = gameReadMap(d, { root: 'java-block-entity' }); equivalencesEpreuveEtCoffre(m); return m; };
  assert.deepEqual(lu({ components: '{}', spawn_data: '{"entity":{}}' }), lu({ components: '{}' }), 'Chunker J01 retour (avant : MINEUR)');
  assert.notDeepEqual(lu({ normal_config: '"minecraft:trial_chamber/breeze/normal"', spawn_data: '{"entity":{}}' }), lu({ normal_config: '"minecraft:trial_chamber/breeze/normal"' }), 'témoin : configuration écrite');
  assert.notDeepEqual(lu({ spawn_data: '{"entity":{"id":"minecraft:zombie"}}' }), lu({}), 'témoin : créature à faire apparaître');
});

test('R125-T3 : panneau — texte, couleur, lueur, cire et nom jugés par leurs aspects, plus une seconde fois dans `data` ; les autres champs des faces restent jugés', async () => {
  const { gameReadMap } = await imp('lib/nbt.mjs'); const { sansChampsJugesAilleurs } = await imp('families/block_entity.mjs');
  const lu = (d, root, exp = { sign: {} }) => { const m = gameReadMap(d, { root }); sansChampsJugesAilleurs(m, exp); return m; };
  const j = (msg, filt = ['', '', '', '']) => ({ front_text: JSON.stringify({ messages: msg, color: 'black', has_glowing_text: 0, filtered_messages: filt }), is_waxed: '0' });
  assert.deepEqual(lu(j(['a', 'b', 'c', 'd']), 'java-block-entity'), lu(j(['a', '', '', '']), 'java-block-entity'), 'UMT J04 retour : lignes perdues comptées par sign_text seul (avant : + data MAJEUR)');
  assert.notDeepEqual(lu(j(['a', '', '', ''], ['x', '', '', '']), 'java-block-entity'), lu(j(['a', '', '', '']), 'java-block-entity'), 'témoin : texte filtré (sans aspect propre) perdu');
  const b = (txt, owner) => ({ FrontText: JSON.stringify({ Text: txt, SignTextColor: -16777216, IgnoreLighting: 0, TextOwner: owner, PersistFormatting: 1 }), IsWaxed: '0' });
  assert.deepEqual(lu(b('Hello world\n\n\n\n', ''), 'bedrock-block-entity'), lu(b('Hello world', ''), 'bedrock-block-entity'), 'B01 panneau suspendu : lignes vides de fin (jugées par sign_text)');
  assert.notDeepEqual(lu(b('x', 'proprio'), 'bedrock-block-entity'), lu(b('x', ''), 'bedrock-block-entity'), 'témoin : TextOwner (sans aspect propre)');
  assert.deepEqual(lu({ CustomName: '"a"' }, 'java-block-entity', { sign: {}, custom_name: 'a' }), lu({}, 'java-block-entity', { sign: {}, custom_name: 'a' }), 'nom jugé par custom_name');
  assert.notDeepEqual(lu({ CustomName: '"a"' }, 'java-block-entity'), lu({}, 'java-block-entity'), 'témoin : nom ajouté sans aspect custom_name');
});

test('R125-E1 : attribut Java — seule la perte du bonus aléatoire d’apparition (`minecraft:random_spawn_bonus`) est MINEURE ; tout autre modificateur ou une base changée garde la classe', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs');
  const bonus = { id: 'minecraft:random_spawn_bonus', amount: 0.0412, operation: 'add_multiplied_base' }, autre = { id: 'minecraft:baby', amount: 0.5, operation: 'add_multiplied_base' };
  const fr = (mods, base = 35) => JSON.stringify([{ id: 'minecraft:follow_range', base, modifiers: mods }]);
  assert.equal(keyDetail('attributes', fr([bonus]), fr([]), 'java', { entityId: 'minecraft:zombie' }), 'MINOR', 'UMT J01 retour (avant : MAJEUR)');
  assert.equal(keyDetail('attributes', fr([bonus]), JSON.stringify([]), 'java', { entityId: 'minecraft:zombie' }), 'MINOR', 'entrée entière absente, base de l’espèce');
  assert.equal(keyDetail('attributes', fr([bonus, autre]), fr([autre]), 'java', { entityId: 'minecraft:zombie' }), 'MINOR', 'les autres modificateurs sont intacts');
  assert.equal(keyDetail('attributes', fr([autre]), fr([]), 'java', { entityId: 'minecraft:zombie' }), null, 'témoin : autre modificateur perdu');
  assert.equal(keyDetail('attributes', fr([bonus]), fr([], 20), 'java', { entityId: 'minecraft:zombie' }), null, 'témoin : base changée');
});

test('R125-E2 : contenu d’une pile rangée — objet, nombre ou nombre de piles = contenu (CRITIQUE) ; une donnée interne d’une pile rangée = données internes', async () => {
  const { CONTENU_PILE: C } = await imp('lib/slots.mjs');
  assert.equal(C.test('components.minecraft:container.item.components.minecraft:custom_name'), false, 'nom d’une pile rangée (avant : contenu, CRITIQUE)');
  assert.equal(C.test('tag.Items.tag.Damage'), false, 'usure d’une pile rangée Bedrock');
  assert.equal(C.test('components.minecraft:container.slot'), false, 'pile déplacée dans la boîte');
  for (const p of ['components.minecraft:container.item.id', 'components.minecraft:container.item.count', 'components.minecraft:container[]', 'tag.Items[]', 'tag.Items.Count', 'tag.Items.Name', 'count', 'components.minecraft:bundle_contents[]'])
    assert.equal(C.test(p), true, `témoin : ${p}`);
  assert.equal(C.test('tag.ench.id'), false, 'R124-FP17 conservé');
});

test('R125-E3 : carte qu’aucun objet ne porte et qui n’est l’ancêtre d’aucune carte portée — inatteignable (NON APPLICABLE) ; portée, parente d’une portée, ou registre absent : jugée', async () => {
  const { carteInatteignable } = await imp('families/donnees.mjs');
  const cartes = [{ id: '10', scale: 0, parent: '11' }, { id: '11', scale: 1, parent: '12' }, { id: '12', scale: 2, parent: '-1' }, { id: '30', scale: 0, parent: null }, { id: '40', scale: 0, parent: null }];
  const joueur = (id) => ({ family: 'player', expected: { inventaire: [{ sem: `{"Name":"minecraft:filled_map","tag":{"map_uuid":${id}}}` }] } });
  const cmd = { family: 'block_entity', expected: { command: 'give @p filled_map[map_id=40]' } };
  const ctx = () => ({ _registre: [joueur('10'), cmd], _donneesCartes: cartes });
  assert.equal(carteInatteignable(ctx(), { id: '30' }), true, 'carte orpheline (avant : MAJEUR)');
  assert.equal(carteInatteignable(ctx(), { id: '10' }), false, 'témoin : carte tenue');
  assert.equal(carteInatteignable(ctx(), { id: '11' }), false, 'témoin : parente d’une carte tenue (zoom Bedrock : jugée)');
  assert.equal(carteInatteignable(ctx(), { id: '12' }), false, 'témoin : grand-parente d’une carte tenue');
  assert.equal(carteInatteignable(ctx(), { id: '40' }), false, 'témoin : carte donnée par une commande');
  assert.equal(carteInatteignable({ _donneesCartes: cartes }, { id: '30' }), false, 'témoin : registre absent — jugée');
});

test('R125-D2 : stade Bedrock choisi par GeyserMC (cultures `growth`, jigsaw vertical `rotation`) — autre valeur NON ÉVALUÉE (équivalence non mesurée) ; toute autre différence jugée', async () => {
  const { stadeNonMesure } = await imp('lib/etats-geyser.mjs');
  const v = (a, o) => ({ ok: false, attendu: a, observe: o });
  assert.equal(stadeNonMesure(v('minecraft:pitcher_crop{"growth":"7","upper_block_bit":"1"}', 'minecraft:pitcher_crop{"growth":"4","upper_block_bit":"1"}')), true, 'J01 aller, tous convertisseurs (avant : FAIL)');
  assert.equal(stadeNonMesure(v('minecraft:sweet_berry_bush{"growth":"3"}', 'minecraft:sweet_berry_bush{"growth":"7"}')), true);
  assert.equal(stadeNonMesure(v('minecraft:jigsaw{"facing_direction":"0","rotation":"3"}', 'minecraft:jigsaw{"facing_direction":"0","rotation":"1"}')), true, 'jigsaw tourné vers le bas');
  assert.equal(stadeNonMesure(v('minecraft:jigsaw{"facing_direction":"0","rotation":"3"}', 'minecraft:jigsaw{"facing_direction":"4","rotation":"2"}')), false, 'témoin : autre orientation (UMT)');
  assert.equal(stadeNonMesure(v('minecraft:jigsaw{"facing_direction":"2","rotation":"0"}', 'minecraft:jigsaw{"facing_direction":"2","rotation":"1"}')), false, 'témoin : jigsaw horizontal');
  assert.equal(stadeNonMesure(v('minecraft:pitcher_crop{"growth":"7","upper_block_bit":"1"}', 'minecraft:pitcher_crop{"growth":"7","upper_block_bit":"0"}')), false, 'témoin : autre moitié');
  assert.equal(stadeNonMesure(v('minecraft:wheat{"growth":"7"}', 'minecraft:wheat{"growth":"3"}')), false, 'témoin : blé (valeurs équivalentes connues)');
});

test('R125-P1 : nœud de laisse et tableau Bedrock — `Persistent` ajouté sans effet (acteurs sans minecraft:despawn) ; un animal garde la règle', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs');
  assert.equal(keyDetail('Persistent', undefined, '1', 'bedrock', { entityId: 'minecraft:leash_knot' }), 'TECHNICAL', 'B02 retour WS (avant : MAJEUR)');
  assert.equal(keyDetail('Persistent', undefined, '1', 'bedrock', { entityId: 'minecraft:painting' }), 'TECHNICAL');
  assert.notEqual(keyDetail('Persistent', undefined, '1', 'bedrock', { entityId: 'minecraft:sheep' }), 'TECHNICAL', 'témoin : mouton');
});

test('R125-P3 / R125-P6 : cible d’attaque en cours (`TargetID`) et compte à rebours du marchand ambulant — TRANSITOIRES (vrai tri) ; une autre clé ou une autre chance gardent leur classe', async () => {
  const { verdictMarchand } = await imp('families/world.mjs');
  const m = verdictMarchand('{"spawn_delay":21600}', '{"spawn_chance":25,"spawn_delay":24000}'); assert.equal(m?.status, 'PARTIAL'); assert.equal(m?.evidence?.transient_only, true, 'J01/J04/J05 retour WS (avant : MINEUR)');
  assert.equal(verdictMarchand('{"spawn_chance":50,"spawn_delay":1}', '{"spawn_chance":25,"spawn_delay":1}'), null, 'témoin : chance d’apparition changée (règle générale)');
  assert.equal(verdictMarchand('{"spawn_delay":5}', '{"spawn_chance":25,"spawn_delay":5}')?.status, 'PASS', 'chance absente = 25');
  const ent = (lost) => ligne('entity', 'data', { id: 'minecraft:piglin', data: { TargetID: '7', Invulnerable: '1' } }, { status: 'PARTIAL', rule: 'entity.data.roundtrip', evidence: { lost, changed: [], added: [], differing_keys: lost } }, { monde: 'B03@1.0' });
  const monde = (ev) => ligne('world', 'value', { value: '{"spawn_delay":21600}' }, { status: 'PARTIAL', rule: 'world.java_only.roundtrip', evidence: ev }, { locator: { key: 'java_only:wandering_trader' } });
  const [a, b, c, d] = await classes([ent(['TargetID']), ent(['Invulnerable']), monde(m.evidence), monde({ observed: '{"spawn_chance":50}' })], { monde: 'B03@1.0', edition: 'bedrock' });
  assert.equal(a, 'TRANSIENT', 'P-3 : TargetID (avant : MINEUR)'); assert.equal(b, 'MAJOR', 'témoin : Invulnerable');
  assert.equal(c, 'TRANSIENT', 'P-6 : compte à rebours seul'); assert.equal(d, 'MINOR', 'témoin : autre donnée du marchand');
});

test('R125-G1 : pack ajouté dont les commandes ne touchent que des entités désignées par un filtre NBT — aucune entité de la sortie ne le porte : ajout secondaire (MINEUR) ; sinon il change le jeu', async () => {
  const { ciblesDuPack, lireFiltreSnbt, porteFiltre, packsAjoutes } = await imp('families/world.mjs');
  const pack = [['init.mcfunction', 'scoreboard objectives add ws_pet_claim dummy\nscoreboard players add #t ws_pet_claim 0\n'], ['tick.mcfunction', 'scoreboard players add #t ws_pet_claim 1\nexecute if score #t ws_pet_claim matches 40.. run function converter_pet_owner:claim_pets\n'],
    ['claim_pets.mcfunction', 'scoreboard players set #t ws_pet_claim 0\nexecute as @a at @s run data modify entity @e[type=wolf,nbt={Owner:[I;0,0,0,1]},distance=..16,limit=1,sort=nearest] Owner set from entity @s UUID\n']];
  assert.deepEqual(ciblesDuPack(pack), ['{Owner:[I;0,0,0,1]}'], 'pack des sorties WorldSwitch (B01–B03 aller, J01–J05 retour)');
  for (const autre of ['give @p minecraft:diamond', 'data modify entity @e[type=cow] Health set value 1', 'scoreboard players set @a ws_pet_claim 1', 'execute as @e run kill @s', 'setblock 0 0 0 minecraft:stone'])
    assert.equal(ciblesDuPack([...pack, ['x.mcfunction', autre]]), null, `témoin : ${autre}`);
  const f = lireFiltreSnbt('{Owner:[I;0,0,0,1]}');
  assert.equal(porteFiltre({ id: 'minecraft:wolf', Owner: [0, 0, 0, 1] }, f), true); assert.equal(porteFiltre({ id: 'minecraft:wolf', Owner: [9, 0, 0, 1] }, f), false); assert.equal(porteFiltre({ id: 'minecraft:wolf' }, f), false);
  const b = (n) => ({ p: { effet: 'execute-cible', cibles: ['{Owner:[I;0,0,0,1]}'], cibles_touchees: n } });
  assert.equal(packsAjoutes(['p'], b(0), 'x').evidence.minor_only, true, 'aucune entité désignée (avant : MAJEUR)');
  assert.notEqual(packsAjoutes(['p'], b(2), 'x').evidence.minor_only, true, 'témoin : le pack réattribue deux animaux');
  assert.notEqual(packsAjoutes(['p'], b(null), 'x').evidence.minor_only, true, 'témoin : entités illisibles — effet non prouvé');
  assert.notEqual(packsAjoutes(['p'], { p: { effet: 'execute' } }, 'x').evidence.minor_only, true, 'témoin : pack à fonctions quelconques');
});

// ── R125c (21/12/2026) : réaudit R125 (F-1, décision MAJEUR) et audit indépendant (05-rapports/AUDIT-AGENT-R125-2026-12-21.md, D-1, D-2). Table 1.30.
test('R125-F1 : composant AJOUTÉ à une pile au retour — classe du composant lui-même (vrai tri) ; potion_contents reste CRITIQUE ; liste tronquée = identité', async () => {
  const pile = (ajoutes) => ligne('item_stack', 'identity', { id: 'minecraft:stick', count: 1, components: {} }, { status: 'FAIL', rule: 'item_stack.identity.roundtrip.added-data', evidence: { ajoutes } });
  const perdue = ligne('item_stack', 'identity', { id: 'minecraft:stick', count: 1 }, { status: 'FAIL', rule: 'item_stack.identity.roundtrip', evidence: { observed: 'stack missing' } });
  const [a, b, c, d, e, f] = await classes([pile(['minecraft:consumable']), pile(['minecraft:suspicious_stew_effects']), pile(['minecraft:potion_contents']), pile(['minecraft:consumable', 'minecraft:enchantments']), pile(Array.from({ length: 12 }, (_, i) => `minecraft:x${i}`)), perdue]);
  assert.equal(a, 'MAJOR', 'bâton qui gagne consumable (avant : CRITIQUE)'); assert.equal(b, 'MAJOR', 'ragoût qui gagne ses effets (avant : CRITIQUE)');
  assert.equal(c, 'CRITICAL', 'témoin : potion_contents ajouté = classe du composant (CRITIQUE)'); assert.equal(d, 'CRITICAL', 'pire des classes ajoutées');
  assert.equal(e, 'CRITICAL', 'témoin : liste tronquée → règle de l’identité'); assert.equal(f, 'CRITICAL', 'témoin : pile perdue');
});

test('R125-A1 (audit D-1) : variante sonore (`sound_variant` ↔ propriété Bedrock minecraft:sound_variant) et âge bloqué (`AgeLocked` ↔ `GrowthPaused`) jugés à l’aller', async () => {
  const { crossData } = await imp('lib/cross-data.mjs');
  const J = (id, data = {}) => { const d = { id, ...data }; return { id, data: d, sem: d }; }, B = (id, data = {}) => { const d = { identifier: id, ...data }; return { id, data: d, sem: d }; };
  const SUJETS = new Set(['sound_variant', 'AgeLocked']); // (la persistance et les autres règles sont jugées ailleurs)
  const jb = (id, src, out) => ecarts(crossData('entity', 'java', J(id, src), B(id, out), [id], {})).filter((k) => SUJETS.has(k));
  const bj = (id, src, out) => ecarts(crossData('entity', 'bedrock', B(id, src), J(id, out), [id], {})).filter((k) => SUJETS.has(k));
  const P = (v) => ({ properties: { 'minecraft:sound_variant': v } });
  assert.deepEqual(jb('minecraft:pig', { sound_variant: 'minecraft:big' }, P('big')), [], 'WS J01 : cochon big → big');
  assert.deepEqual(jb('minecraft:wolf', { sound_variant: 'minecraft:angry' }, P('mad')), [], 'loup angry ↔ mad');
  assert.deepEqual(jb('minecraft:chicken', { sound_variant: 'minecraft:classic' }, {}), [], 'classic ↔ propriété absente (défaut « default »)');
  assert.ok(jb('minecraft:pig', { sound_variant: 'minecraft:big' }, {}).includes('sound_variant'), 'UMT J01 : variante perdue (avant : non jugée à l’aller)');
  assert.ok(jb('minecraft:cat', { sound_variant: 'minecraft:royal' }, P('default')).includes('sound_variant'), 'témoin : autre variante');
  assert.deepEqual(bj('minecraft:cow', P('moody'), { sound_variant: 'minecraft:moody' }), [], 'sens B → J');
  assert.ok(!jb('minecraft:zombie', { sound_variant: 'minecraft:big' }, {}).includes('sound_variant'), 'espèce sans variante sonore Bedrock : non jugée');
  assert.deepEqual(jb('minecraft:sheep', { Age: 0, AgeLocked: 1 }, { Age: 0, GrowthPaused: 1 }).filter((k) => k === 'AgeLocked'), [], 'âge bloqué conservé');
  assert.ok(jb('minecraft:sheep', { Age: -24000, AgeLocked: 1 }, { Age: -24000 }).includes('AgeLocked'), 'âge bloqué perdu (avant : non jugé à l’aller)');
  assert.ok(!jb('minecraft:sheep', { Age: 0 }, { Age: 0 }).includes('AgeLocked'), 'témoin : absent des deux côtés');
});

test('R125-A2 (audit D-2) : Fuel, Fuse, ExplosionRadius — TRANSITOIRES selon le TYPE (TNT, wagonnet à fourneau), plus d’office (vrai tri)', async () => {
  const ent = (id, lost, family = 'entity') => ligne(family, 'data', { id, data: Object.fromEntries(lost.map((k) => [k, '20'])) }, { status: 'FAIL', rule: `${family}.data.roundtrip`, evidence: { lost, changed: [], added: [], differing_keys: lost } });
  const [a, b, c, d, e, f] = await classes([ent('minecraft:brewing_stand', ['Fuel'], 'block_entity'), ent('minecraft:creeper', ['ExplosionRadius']), ent('minecraft:creeper', ['Fuse']), ent('minecraft:tnt', ['fuse']), ent('minecraft:furnace_minecart', ['Fuel']), ent('minecraft:fireball', ['explosion_power'])]);
  assert.equal(a, 'MINOR', 'charges de l’alambic (avant : TRANSITOIRE)'); assert.equal(b, 'MAJOR', 'rayon d’explosion du creeper (avant : TRANSITOIRE)');
  assert.equal(c, 'MAJOR', 'durée de mèche du creeper (avant : TRANSITOIRE)'); assert.equal(f, 'MAJOR', 'puissance de la boule de feu (avant : TRANSITOIRE)');
  assert.equal(d, 'TRANSIENT', 'témoin : mèche de la TNT allumée'); assert.equal(e, 'TRANSIENT', 'témoin : carburant du wagonnet à fourneau');
});
