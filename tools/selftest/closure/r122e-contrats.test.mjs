// Mission R122e — erreurs DU BANC relevées par l'audit des pertes de WorldSwitch (19/12/2026, _work-banc-mutations/audit-ws/RAPPORT.md § 3.2), chacune
// prouvée au bytecode du jar 26.3, au serveur Java 26.3 jetable ou aux définitions / natifs Bedrock (_work-banc-mutations/audit-bench-corr/RAPPORT.md).
// Chaque test commence par la cause qu'il ferme (tools/selftest/fautes-r122e.mjs y réintroduit une faute par invariant) ; chaque test a un témoin : une
// vraie perte (valeur différente de celle que le jeu lit en l'absence de la clé, autre type, autre valeur) échoue toujours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ARBRE_COMMANDES } from './helpers.mjs';
import { dossierTemporaire, OW, sectionJ, chunkJ, mondeJava, sujetsDe, vue, noter } from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const RAPPORTS = ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

/** Notation SYNTHÉTIQUE authentifiable (registre, lignes, résumé recompté) puis VRAI tri (impact-report.mjs) — édition de la source au choix. */
async function trier(lignes, { monde = 'J02@2.0', edition = 'java' } = {}) {
  const dir = dossierTemporaire('mccb-r122e-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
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

test('R122e-B1 : eau d’un bloc Java lue sur l’état COMPLÉTÉ par les défauts — corail, éventail, cornichon de mer, conduit sans `Properties` = noyés ; coffre double sans `facing` = nord', { skip: RAPPORTS }, async () => {
  const { grille } = await imp('families/terrain.mjs');
  const monde = (palette) => ({ chunk: async () => ({}), sections: () => new Map([[0, { palette, idx: null }]]), chunkIllisible: () => false });
  const cellule = async (p) => { const s = (await grille('java', monde([p]), OW, 0, 0)).get(0); return [s.eau[0], s.etats[0]]; };
  for (const n of ['minecraft:tube_coral', 'minecraft:brain_coral_fan', 'minecraft:dead_horn_coral_wall_fan', 'minecraft:sea_pickle', 'minecraft:conduit']) {
    const [eau, etat] = await cellule({ name: n, props: {} });
    assert.equal(eau, 1, `${n} sans Properties : état par défaut noyé (serveur 26.3 : setblock ${n} → [waterlogged=true]) ; avant : lu sec`);
    assert.match(etat, /waterlogged=true/, `${n} : l’état et l’eau disent la même chose`);
  }
  assert.equal((await cellule({ name: 'minecraft:tube_coral', props: { waterlogged: 'false' } }))[0], 0, 'témoin : corail explicitement sec');
  assert.equal((await cellule({ name: 'minecraft:oak_stairs', props: {} }))[0], 0, 'témoin : escalier sans Properties = sec (défaut)');
  assert.equal((await cellule({ name: 'minecraft:stone', props: { waterlogged: 'true' } }))[0], 0, 'témoin : propriété inconnue du bloc ignorée (règle 102)');
  const { chestPair } = await imp('lib/chest-pairs.mjs');
  const blocs = { '0,64,0': { name: 'minecraft:chest', props: { type: 'right' } }, '-1,64,0': { name: 'minecraft:chest', props: { type: 'left' } } };
  const w = { blockAt: async (d, x, y, z) => blocs[`${x},${y},${z}`] ?? { name: 'minecraft:air', props: {} } };
  assert.deepEqual(await chestPair('java', w, OW, [0, 64, 0]), { half: 0, partner: [-1, 64, 0] }, 'coffre double sans `facing` : nord par défaut (avant : paire « ambiguë »)');
  blocs['-1,64,0'] = { name: 'minecraft:chest', props: { type: 'left', facing: 'south' } };
  assert.equal((await chestPair('java', w, OW, [0, 64, 0])).ambiguous, true, 'témoin : moitiés tournées différemment');
});

test('R122e-B2 : clé Java PERDUE dont la valeur source est le défaut lu en son absence (bytecode ET serveur 26.3), par type — TECHNIQUE ; sinon sa classe', async () => {
  const L = [
    donnees('entity', 'minecraft:wolf', { Sitting: '0b' }, { lost: ['Sitting'] }),
    donnees('entity', 'minecraft:wolf', { Sitting: '1b' }, { lost: ['Sitting'] }),
    donnees('entity', 'minecraft:donkey', { ChestedHorse: '0b' }, { lost: ['ChestedHorse'] }),
    donnees('entity', 'minecraft:cow', { AgeLocked: '0b', CanPickUpLoot: '0b', LeftHanded: '0b', InLove: '0', ForcedAge: '0' }, { lost: ['AgeLocked', 'CanPickUpLoot', 'LeftHanded', 'InLove', 'ForcedAge'] }),
    donnees('entity', 'minecraft:piglin', { CanPickUpLoot: '0b' }, { lost: ['CanPickUpLoot'] }),
    donnees('entity', 'minecraft:pillager', { CanPickUpLoot: '0b' }, { lost: ['CanPickUpLoot'] }),
    donnees('entity', 'minecraft:villager', { Inventory: '[]' }, { lost: ['Inventory'] }),
    donnees('entity', 'minecraft:allay', { Inventory: '[{"count":1,"id":"minecraft:stone"}]' }, { lost: ['Inventory'] }),
    donnees('entity', 'minecraft:chest_minecart', { FlippedRotation: '0b' }, { lost: ['FlippedRotation'] }),
  ];
  assert.deepEqual(await classes(L), ['TECHNICAL', 'MAJOR', 'TECHNICAL', 'TECHNICAL', 'MINOR', 'MINOR', 'TECHNICAL', 'MAJOR', 'TECHNICAL'],
    'Sitting 0 perdu : technique (témoin 1 : MAJEUR) ; ChestedHorse 0 ; clés au défaut d’une vache ; CanPickUpLoot 0 d’un piglin ou d’un pillard : relu VRAI au serveur → reste MINEUR ; Inventory [] ; témoin : inventaire non vide MAJEUR ; FlippedRotation 0');
  const { zeroProuve } = await imp('lib/zero-prouve.mjs');
  assert.equal(zeroProuve('java', 'CanPickUpLoot', 'minecraft:sulfur_cube'), false, 'cube de soufre : CanPickUpLoot relu vrai au serveur — exclu');
  // chaque clé ajoutée a sa preuve écrite (bytecode + serveur) : une clé de la table sans preuve est refusée
  const t = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'impact-classes.v1.json'), 'utf8')).zero_lost_proven.java;
  const preuve = fs.readFileSync(path.join(REPO, 'docs', 'reference', 'java-defauts-cles-26.3-r122e.txt'), 'utf8');
  for (const k of Object.keys(t)) if (!['powered', 'ignited', 'AbsorptionAmount', 'FallFlying', 'IsBaby'].includes(k)) assert.match(preuve, new RegExp(`^${k}$`, 'm'), `${k} : preuve écrite manquante`);
});

test('R122e-B3 : drapeau de persistance AJOUTÉ sans effet — Java hors Mob (coussin, porte-armure), Bedrock sur un type sans minecraft:despawn ; ailleurs une perte', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs');
  const kd = (k, a, b, ed, id) => keyDetail(k, a, b, ed, { entityId: id });
  assert.equal(kd('PersistenceRequired', undefined, '1b', 'java', 'minecraft:cushion'), 'TECHNICAL', 'coussin : la clé n’est lue que par Mob (serveur : non gardée)');
  assert.equal(kd('PersistenceRequired', undefined, '1b', 'java', 'minecraft:armor_stand'), 'TECHNICAL', 'porte-armure : idem');
  assert.equal(kd('PersistenceRequired', undefined, '1b', 'java', 'minecraft:zombie'), null, 'témoin : zombie rendu persistant = perte (table)');
  assert.equal(kd('Persistent', undefined, '1', 'bedrock', 'minecraft:arrow'), 'TECHNICAL', 'flèche Bedrock : aucune disparition par définition');
  assert.equal(kd('Persistent', undefined, '1', 'bedrock', 'minecraft:cow'), null, 'témoin : vache Bedrock (minecraft:despawn) rendue persistante');
  assert.equal(kd('Persistent', undefined, '1', 'bedrock', 'minecraft:item'), null, 'témoin : objet au sol (sans définition, non prouvé) — reste compté');
});

test('R122e-B4 : villageois — persistant par l’espèce dans les deux éditions (Java removeWhenFarAway faux ; Bedrock minecraft:persistent), drapeau non jugé ; autres créatures jugées', async () => {
  const { crossData } = await imp('lib/cross-data.mjs');
  const E = (id, data) => ({ id, data, sem: data });
  const v = crossData('entity', 'java', E('minecraft:villager', { PersistenceRequired: '0' }), E('minecraft:villager_v2', { Persistent: '1' }), ['minecraft:villager', 'minecraft:villager_v2'], {});
  assert.ok(!(v?.evidence?.differing_keys || []).includes('PersistenceRequired'), 'villageois J → B : 0 → 1 sans effet (avant : MAJEUR)');
  const z = crossData('entity', 'java', E('minecraft:zombie', { PersistenceRequired: '0' }), E('minecraft:zombie', { Persistent: '1', definitions: '["+minecraft:zombie_adult"]' }), ['minecraft:zombie', 'minecraft:zombie'], {});
  assert.deepEqual(z?.evidence?.differing_keys, ['PersistenceRequired'], 'témoin : zombie rendu persistant');
});

test('R122e-B5 : couleur de panneau Bedrock = couleur de TEINTURE (diffuse, jar 26.3 ; natifs R01), plus la couleur de texte Java', async () => {
  const { teinteDeArgb } = await imp('families/block_entity.mjs');
  assert.deepEqual([0xffb02e26, 0xff80c71f, 0xff835432, 0xfffed83d].map((v) => teinteDeArgb(v)), ['red', 'lime', 'brown', 'yellow'], 'les 4 couleurs natives R01 (avant : rouge lu « brown »)');
  assert.equal(teinteDeArgb(0xff000000), 'black', 'défaut natif'); assert.equal(teinteDeArgb(-5231066), 'red', 'valeur signée écrite par les convertisseurs (0xFFB02E26)');
  assert.equal(teinteDeArgb(0xff3c44aa), 'blue', 'témoin : un panneau bleu reste bleu (≠ rouge attendu → FAIL)');
});

test('R122e-B6 : `count` d’une pile Java absent ≡ 1 à toute profondeur (boîte de Shulker du joueur) ; 2 ≠ 1 reste un écart', async () => {
  const { itemDiff } = await imp('lib/slots.mjs');
  const boite = (n) => JSON.stringify({ id: 'minecraft:brown_shulker_box', count: 1, components: { 'minecraft:container': [{ slot: 0, item: { id: 'minecraft:stone', ...(n === undefined ? {} : { count: n }) } }] } });
  assert.deepEqual(itemDiff(boite(undefined), boite(1)), [], 'objet à 1 sans `count` ↔ `count:1` (avant : différence de CONTENU, joueur CRITIQUE)');
  assert.deepEqual(itemDiff(JSON.stringify({ id: 'minecraft:stone' }), JSON.stringify({ id: 'minecraft:stone', count: 1 })), [], 'à la racine aussi');
  assert.deepEqual(itemDiff(boite(undefined), boite(2)), ['components.minecraft:container[0].item.count'], 'témoin : 1 → 2');
  assert.deepEqual(itemDiff(JSON.stringify({ id: 'minecraft:paper', components: { 'minecraft:custom_data': { count: 1 } } }), JSON.stringify({ id: 'minecraft:paper', components: { 'minecraft:custom_data': {} } })), ['components.minecraft:custom_data.count'], 'témoin : données libres, pas une pile');
});

test('R122e-B7 : passagers comparés clé par clé (UUID technique, défauts prouvés, minuteries −1 du ConversionTracker) ; un vrai écart de passager reste compté', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs');
  const zombie = (plus = {}) => ({ id: 'minecraft:zombie', UUID: [1, 2, 3, 4], CanBreakDoors: 0, CanPickUpLoot: 0, LeftHanded: 0, InWaterTime: -1, DrownedConversionTime: -1, IsBaby: 1, attributes: [{ id: 'minecraft:movement_speed', base: 0.23000000417232513 }], ...plus });
  const src = JSON.stringify([zombie()]);
  const sortie = JSON.stringify([{ id: 'minecraft:zombie', UUID: [9, 9, 9, 9], IsBaby: 1, HandItems: [{}, {}], ArmorItems: [{}, {}, {}, {}], attributes: [{ id: 'minecraft:max_health', base: 20 }, { id: 'minecraft:movement_speed', base: 0.23000000417232513 }] }]);
  assert.equal(keyDetail('Passengers', src, sortie, 'java', { entityId: 'minecraft:pig' }), 'TECHNICAL', 'J02 : zombie cavalier, seules des clés au défaut, UUID, listes 1.20.4 vides (avant : MAJEUR en bloc)');
  assert.equal(keyDetail('Passengers', JSON.stringify([zombie({ CustomName: 'A' })]), JSON.stringify([zombie({ CustomName: 'B', UUID: [9] })]), 'java', { entityId: 'minecraft:pig' }), null, 'témoin : nom du cavalier changé');
  assert.equal(keyDetail('InWaterTime', '-1', undefined, 'java', { entityId: 'minecraft:zombie' }), 'TECHNICAL', 'premier niveau aussi');
  assert.equal(keyDetail('InWaterTime', '120', undefined, 'java', { entityId: 'minecraft:zombie' }), null, 'témoin : noyade en cours perdue');
});

test('R122e-B8 : vitesse du lama et du lama de marchand fixée par l’espèce dans chaque édition (Java 0,175 ; Bedrock 0,25) ; une vitesse personnalisée perdue reste un écart', async () => {
  const { crossData } = await imp('lib/cross-data.mjs');
  const E = (id, data) => ({ id, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])), sem: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])) });
  const B = (v) => E('minecraft:trader_llama', { definitions: ['+minecraft:llama_adult', '+minecraft:llama_wandering_trader'], Attributes: [{ Name: 'minecraft:movement', Base: v, Current: v }] });
  const ids = ['minecraft:trader_llama', 'minecraft:trader_llama'];
  assert.equal(crossData('entity', 'bedrock', B(0.25), E('minecraft:trader_llama', {}), ids, {})?.status, 'PASS', 'B01 : 0,25 → attribut absent en Java (= 0,175 de l’espèce)');
  assert.equal(crossData('entity', 'bedrock', B(0.25), E('minecraft:trader_llama', { attributes: [{ id: 'minecraft:movement_speed', base: 0.17499999701976776 }] }), ids, {})?.status, 'PASS', '0,25 ↔ 0,175 écrit');
  assert.notEqual(crossData('entity', 'bedrock', B(0.3), E('minecraft:trader_llama', {}), ids, {})?.status, 'PASS', 'témoin : vitesse personnalisée 0,3 perdue');
  const Jv = (v) => E('minecraft:trader_llama', { attributes: [{ id: 'minecraft:movement_speed', base: v }] });
  assert.notEqual(crossData('entity', 'bedrock', B(0.25), Jv(0.25), ids, {})?.status, 'PASS', 'copie brute 0,25 → 0,25 vers Java : lama plus rapide que son espèce');
  assert.notEqual(crossData('entity', 'java', Jv(0.17499999701976776), B(0.17499999701976776), ids, {})?.status, 'PASS', 'copie brute 0,175 → 0,175 vers Bedrock : lama plus lent que son espèce');
  assert.equal(crossData('entity', 'java', Jv(0.17499999701976776), B(0.25), ids, {})?.status, 'PASS', 'J → B : espèce ↔ espèce');
  assert.equal(crossData('entity', 'bedrock', B(0.3), Jv(0.3), ids, {})?.status, 'PASS', 'vitesse personnalisée gardée telle quelle');
  // (B8 ter) la SOURCE décide selon le sens : une vitesse personnalisée égale à la vitesse d'espèce de l'AUTRE édition est recopiée telle quelle
  assert.equal(crossData('entity', 'java', Jv(0.25), B(0.25), ids, {})?.status, 'PASS', 'Java personnalisé 0,25 → Bedrock 0,25 : copie fidèle');
  assert.notEqual(crossData('entity', 'java', Jv(0.25), B(0.17499999701976776), ids, {})?.status, 'PASS', 'Java personnalisé 0,25 → Bedrock 0,175 : perte');
  assert.equal(crossData('entity', 'bedrock', B(0.17499999701976776), Jv(0.17499999701976776), ids, {})?.status, 'PASS', 'Bedrock personnalisé 0,175 → Java 0,175 : copie fidèle');
  assert.notEqual(crossData('entity', 'bedrock', B(0.17499999701976776), Jv(0.25), ids, {})?.status, 'PASS', 'Bedrock personnalisé 0,175 → Java 0,25 : perte');
  const jb = crossData('entity', 'java', E('minecraft:llama', {}), E('minecraft:llama', {}), ['minecraft:llama', 'minecraft:llama'], {});
  assert.ok(!(jb?.evidence?.differing_keys || []).includes('attributes'), 'J → B : source Java sans attribut (vitesse de l’espèce) — rien d’inventé, non jugé comme avant');
  const h = (v) => E('minecraft:horse', { Attributes: [{ Name: 'minecraft:movement', Base: v, Current: v }] });
  assert.notEqual(crossData('entity', 'bedrock', h(0.25), E('minecraft:horse', {}), ['minecraft:horse', 'minecraft:horse'], {})?.status, 'PASS', 'témoin : cheval (vitesse tirée au hasard) inchangé');
});

test('R122e-INV : porte-armure invisible — drapeau Java `Invisible` 1 ⇄ effet Bedrock d’invisibilité permanent sans particules (seul moyen Bedrock) : équivalents, dans les deux sens', async () => {
  const { crossData } = await imp('lib/cross-data.mjs');
  const E = (id, data) => ({ id, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])), sem: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])) });
  const ids = ['minecraft:armor_stand', 'minecraft:armor_stand'];
  const effB = (particules, duree = -1) => ({ ActiveEffects: [{ Id: 14, Amplifier: 0, Duration: duree, Ambient: 0, ShowParticles: particules }] });
  const st = (r) => r?.evidence?.differing_keys?.includes('active_effects') ? 'ECART' : 'OK';
  assert.equal(st(crossData('entity', 'java', E('minecraft:armor_stand', { Invisible: 1, active_effects: [] }), E('minecraft:armor_stand', effB(0)), ids, {})), 'OK', 'J → B : Invisible 1 → effet permanent sans particules');
  assert.equal(st(crossData('entity', 'bedrock', E('minecraft:armor_stand', effB(0)), E('minecraft:armor_stand', { Invisible: 1 }), ids, {})), 'OK', 'B → J : effet permanent → Invisible 1');
  assert.equal(st(crossData('entity', 'java', E('minecraft:armor_stand', { active_effects: [] }), E('minecraft:armor_stand', effB(0)), ids, {})), 'ECART', 'témoin : source visible, invisibilité ajoutée');
  assert.equal(st(crossData('entity', 'java', E('minecraft:armor_stand', { Invisible: 1, active_effects: [] }), E('minecraft:armor_stand', effB(0, 600)), ids, {})), 'ECART', 'témoin : effet limité dans le temps, pas l’équivalent du drapeau');
  assert.equal(st(crossData('entity', 'bedrock', E('minecraft:armor_stand', effB(0)), E('minecraft:armor_stand', {}), ids, {})), 'ECART', 'témoin : invisibilité perdue au retour Java');
});

test('R122e-B9 : constante d’un composant permanent de la définition Bedrock (lama de marchand : StrengthMax 5) reposée par le jeu ; MarkVariant perdu reste un écart (BDS : réenregistré 0)', async () => {
  const { keyDetail } = await imp('lib/key-detail.mjs');
  const kd = (k, a, b, id = 'minecraft:trader_llama') => keyDetail(k, a, b, 'bedrock', { entityId: id });
  assert.equal(kd('StrengthMax', '5', undefined), 'TECHNICAL', 'StrengthMax 5 perdu (groupes strength_1..5 : max 5)');
  assert.equal(kd('StrengthMax', '5', '3'), null, 'témoin : valeur changée');
  assert.equal(kd('MarkVariant', '1', undefined), null, 'MarkVariant 1 PERDU : le BDS réenregistre 0 (vérificateur indépendant) — écart compté');
  assert.equal(kd('StrengthMax', '5', undefined, 'minecraft:horse'), null, 'témoin : cheval (pas de constante)');
});

test('R122e-B10 : états temporaires ou d’affichage — HasTicked, wasOnGround, EatingHaystack, speed_multiplier TRANSITOIRES ; LastExecution, total_brew_time, total_fuel TECHNIQUES ; TNT même état', async () => {
  const L = [
    donnees('entity', 'minecraft:chest_minecart', { HasTicked: '1b' }, { lost: ['HasTicked'] }),
    donnees('entity', 'minecraft:slime', { wasOnGround: '1b' }, { lost: ['wasOnGround'] }),
    donnees('entity', 'minecraft:horse', { EatingHaystack: '1b' }, { lost: ['EatingHaystack'] }),
    donnees('block_entity', 'minecraft:smoker', { speed_multiplier: '2f' }, { changed: ['speed_multiplier'] }),
    donnees('block_entity', 'minecraft:command_block', { LastExecution: '14389L' }, { lost: ['LastExecution'] }),
    donnees('block_entity', 'minecraft:brewing_stand', { total_brew_time: '0', total_fuel: '0' }, { changed: ['total_brew_time', 'total_fuel'] }),
    donnees('block_entity', 'minecraft:command_block', { Command: '"say a"' }, { changed: ['Command'] }),
  ];
  assert.deepEqual(await classes(L), ['TRANSIENT', 'TRANSIENT', 'TRANSIENT', 'TRANSIENT', 'TECHNICAL', 'TECHNICAL', 'MAJOR'], 'témoin : commande changée MAJEUR');
  const { keyDetail } = await imp('lib/key-detail.mjs');
  assert.equal(keyDetail('block_state', '"minecraft:tnt"', '{"Name":"minecraft:tnt"}', 'java', { entityId: 'minecraft:tnt' }), 'TECHNICAL', 'J05 : TNT, chaîne ↔ composé (serveur : tous deux relus "minecraft:tnt")');
  assert.equal(keyDetail('block_state', '"minecraft:tnt"', '{"Name":"minecraft:stone"}', 'java', { entityId: 'minecraft:tnt' }), null, 'témoin : autre bloc');
});

test('R122e-B12 : attributs reposés par le jeu Java d’après l’état (cube de magma : armure 3 × (Size + 1) ; lapin tueur : armure 8) ; une autre valeur reste un écart', async () => {
  const { keyDetails } = await imp('lib/key-detail.mjs');
  const J = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)]));
  const kd = (e, g) => keyDetails(['attributes'], J(e), J(g), 'java').key_detail?.attributes ?? null;
  const magma = (armure, size = 0) => ({ id: 'minecraft:magma_cube', Size: size, attributes: [{ id: 'minecraft:max_health', base: 1 }, ...(armure === undefined ? [] : [{ id: 'minecraft:armor', base: armure }])] });
  assert.equal(kd(magma(3), magma(undefined)), 'TECHNICAL', 'J02 : cube de magma Size 0, armure 3 perdue → reposée 3');
  assert.equal(kd(magma(9, 2), magma(undefined, 2)), 'TECHNICAL', 'Size 2 → 9 (serveur 26.3)');
  assert.equal(kd(magma(7), magma(undefined)), null, 'témoin : armure 7 (≠ 3) perdue');
  const lapin = (armure, type = 99) => ({ id: 'minecraft:rabbit', RabbitType: type, attributes: [{ id: 'minecraft:attack_damage', base: 3 }, ...(armure === undefined ? [] : [{ id: 'minecraft:armor', base: armure }])] });
  assert.equal(kd(lapin(8), lapin(undefined)), 'TECHNICAL', 'J02 : lapin tueur, armure 8 perdue → reposée 8');
  assert.equal(kd(lapin(8, 1), lapin(undefined, 1)), null, 'témoin : lapin ordinaire avec armure 8 perdue');
});

test('R122e-F : `distance` d’une feuille Java = valeur DÉRIVÉE — juste si égale à la source ou à la distance que le jeu recalcule (troncs, chemin de feuilles, rayon 6) ; familles bloc et terrain, retour et aller B → J', { skip: RAPPORTS }, async () => {
  const { distanceRecalculee } = await imp('lib/feuilles.mjs');
  const carte = (m) => (x, y, z) => (x < -8 || x > 8 ? undefined : m[`${x},${y},${z}`] ?? 'minecraft:air');
  const arbre = { '0,0,0': 'minecraft:oak_log', '1,0,0': 'minecraft:oak_leaves', '2,0,0': 'minecraft:oak_leaves' };
  assert.equal(await distanceRecalculee(carte(arbre), 2, 0, 0), 2, 'deux feuilles du tronc');
  assert.equal(await distanceRecalculee(carte({ '0,0,0': 'minecraft:oak_leaves' }), 0, 0, 0), 7, 'feuille isolée : 7');
  assert.equal(await distanceRecalculee(carte({ '8,0,0': 'minecraft:oak_leaves' }), 8, 0, 0), null, 'voisin illisible : indéterminable');
  // famille bloc, retour Java (le monde de retour est lu bloc par bloc)
  const { evaluate } = await imp('families/block.mjs');
  const F = (d) => `minecraft:oak_leaves[distance=${d},persistent=false,waterlogged=false]`;
  const jw = (m) => ({ blockAt: async (dim, x, y, z) => { const n = m[`${x},${y},${z}`]; if (!n) return { name: 'minecraft:air', props: {} }; const [, nom, pr] = /^([^[]+)(?:\[(.*)\])?$/.exec(n); return { name: nom, props: Object.fromEntries((pr ? pr.split(',') : []).map((kv) => kv.split('='))) }; } });
  const sujet = (props) => ({ id: 'b', family: 'block', locator: { dim: OW, pos: [2, 64, 0] }, expected: { name: 'minecraft:oak_leaves', props, targets: ['minecraft:oak_leaves'] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' } } });
  const retour = async (dSrc, dOut, tronc = true) => (await evaluate(sujet({ distance: String(dSrc), persistent: 'false', waterlogged: 'false' }), { sourceEdition: 'java', direct: { edition: 'bedrock', world: null }, roundtrip: { edition: 'java', world: jw({ ...(tronc ? { '0,64,0': 'minecraft:oak_log[axis=y]' } : {}), '1,64,0': F(1), '2,64,0': F(dOut) }) } })).state.roundtrip.status;
  assert.equal(await retour(2, 7), 'FAIL', 'tronc à 2 : feuille rendue à 7 — elle pourrit (WorldSwitch J01, audit A4)');
  assert.equal(await retour(5, 2), 'PASS', 'source à distance périmée (5), sortie = distance recalculée 2 (J01 : ticks en retard, Java 26.4)');
  assert.equal(await retour(2, 2), 'PASS', 'témoin : identique');
  assert.equal(await retour(2, 7, false), null, '(R128-74) sans tronc : 7 seulement si une mise à jour attend sur la feuille — non lue ici, jugée par le terrain');
  assert.equal(await retour(2, 4), 'PASS', '(R127-10) de 1 à 6 aucune feuille ne pourrit : même effet en jeu ; seule la valeur 7 compte');
  // famille terrain, retour Java (chunk entier)
  const ch = (cellules) => chunkJ([sectionJ(0, (i) => cellules[i] ?? 'minecraft:air')]);
  const jug = async (cs, ct) => { const src = await mondeJava({ chunks: { [OW]: { '0,0': ch(cs) } } }); const sujets = await sujetsDe('terrain', 'java', src);
    return (await noter('terrain', sujets, { source: { edition: 'java', world: src }, retour: await vue('java', await mondeJava({ chunks: { [OW]: { '0,0': ch(ct) } } })) })).find(({ s }) => s.locator.chunk?.join() === '0,0').res.states.roundtrip.status; };
  const T = (d2) => ({ [256 + 85]: 'minecraft:oak_log[axis=y]', [256 + 86]: F(1), [256 + 87]: F(d2) }); // (x 5–7, y 1, z 5 : loin des bords du chunk)
  assert.equal(await jug(T(2), T(7)), 'PARTIAL', 'terrain : feuille à 7 près du tronc');
  assert.equal(await jug(T(5), T(2)), 'PASS', 'terrain : source périmée, sortie recalculée');
  assert.equal(await jug(T(2), T(2)), 'PASS', 'témoin : identique');
  // aller B → J, famille bloc : la feuille Java de sortie doit porter la distance que le jeu recalcule
  const aller = async (d) => (await evaluate({ id: 'b', family: 'block', locator: { dim: OW, pos: [2, 64, 0] }, expected: { name: 'minecraft:oak_leaves', states: { persistent_bit: 0, update_bit: 0 }, targets: ['minecraft:oak_leaves'] }, aspects: { identity: { direct: 'EQUIV', roundtrip: 'EQUAL' }, state: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_OR_DERIVED' } } },
    { sourceEdition: 'bedrock', direct: { edition: 'java', world: jw({ '1,64,0': 'minecraft:oak_log[axis=y]', '2,64,0': F(d) }) }, roundtrip: null })).state.direct;
  assert.equal((await aller(7)).rule, 'block.state.direct.leaf-distance', 'aller B → J : feuille à 7 contre un tronc (avant : non jugée)');
  assert.equal((await aller(1)).status, 'PASS', 'témoin : distance juste');
});
