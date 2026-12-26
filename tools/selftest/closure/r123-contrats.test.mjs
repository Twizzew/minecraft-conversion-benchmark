// Mission R123 — faux positifs du banc relevés par l'audit de la notation du 20/12/2026 (05-rapports/AUDIT-NOTATION-FAUX-POSITIFS-2026-12-20.md),
// chacun prouvé au bytecode du jar 26.3 (docs/reference/java-joueur-persistants-26.3-r123.txt, java-preuves-r123-26.3.txt), au serveur Bedrock officiel
// 1.26.70.3 (docs/reference/bedrock-commandblock-defauts-1.26.70-r123.txt) ou aux natifs Bedrock (R01, B03). Chaque test commence par la cause qu'il
// ferme (tools/selftest/fautes-r123.mjs y réintroduit une faute par invariant) ; chaque test a un témoin : une vraie perte échoue toujours.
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
  const dir = dossierTemporaire('mccb-r123-tri-'), fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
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

/** Faits d'une entité ou d'un bloc-entité tels que crossData les lit (`sem` : JSON par clé). */
const E = (id, data) => ({ id, data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])), sem: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)])) });
const differe = (v, k) => !!v?.evidence?.differing_keys?.includes(k) || (v?.status && v.status !== 'PASS' && JSON.stringify(v.evidence ?? {}).includes(`"${k}"`));

test('R123-FP1 : bannière sinistre posée — Bedrock `{Base:0, Type:1}` (forme native, 220 dans R01) ≡ bannière blanche aux 8 motifs du pillard, dans les deux sens', async () => {
  const { varianteDe } = await imp('families/block.mjs');
  const be = (o) => ({ blockEntityAt: () => T.c(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, T.i(v)]))) });
  const f = { name: 'minecraft:standing_banner', props: {} };
  assert.equal(varianteDe('bedrock', be({ Base: 0, Type: 1 }), OW, [0, 64, 0], f), 'banniere:white', 'Type 1 : fond blanc (avant : non jugée → bloc et état « perdus »)');
  assert.equal(varianteDe('bedrock', be({ Base: 0, Type: 0 }), OW, [0, 64, 0], f), 'banniere:black', 'témoin : bannière normale Base 0 = noire (ordre inversé)');
  const { crossData, MOTIFS_SINISTRES } = await imp('lib/cross-data.mjs');
  const ids = ['minecraft:banner', 'Banner'];
  const jav = (l) => ({ patterns: l.map((x) => { const [p, c] = x.split(':'); return { pattern: `minecraft:${p}`, color: c }; }) });
  assert.deepEqual(MOTIFS_SINISTRES, ['rhombus:cyan', 'stripe_bottom:light_gray', 'stripe_center:gray', 'border:light_gray', 'stripe_middle:black', 'half_horizontal:light_gray', 'circle:light_gray', 'border:black'], 'Raid.getOminousBannerInstance (jar 26.3), ordre du jeu ; fond blanc');
  assert.equal(differe(crossData('block_entity', 'bedrock', E('minecraft:banner', { Base: 0, Type: 1 }), E('minecraft:banner', jav(MOTIFS_SINISTRES)), ids, {}), 'patterns'), false, 'B → J : Type 1 → les 8 motifs du pillard');
  assert.equal(differe(crossData('block_entity', 'java', E('minecraft:banner', jav(MOTIFS_SINISTRES)), E('minecraft:banner', { Base: 0, Type: 1 }), ids, {}), 'patterns'), false, 'J → B : 8 motifs du pillard → Type 1 (avant : 8 motifs perdus)');
  assert.equal(differe(crossData('block_entity', 'java', E('minecraft:banner', jav(MOTIFS_SINISTRES.slice(1))), E('minecraft:banner', { Base: 0, Type: 1 }), ids, {}), 'patterns'), true, 'témoin : bannière de 7 motifs devenue sinistre');
  assert.equal(differe(crossData('block_entity', 'bedrock', E('minecraft:banner', { Base: 0, Type: 1 }), E('minecraft:banner', {}), ids, {}), 'patterns'), true, 'témoin : bannière sinistre devenue unie');
});

test('R123-FP2 : bloc de commande Bedrock — `CustomName` absent ≡ "" (BDS 1.26.70.3 : réécrit "") ; `conditionalMode` ajouté = clé que le jeu efface (TECHNIQUE)', async () => {
  const { gameReadMap } = await imp('lib/nbt.mjs');
  assert.equal('CustomName' in gameReadMap({ CustomName: '""', Command: '"say a"' }, { root: 'bedrock-block-entity' }), false, 'nom vide = absent');
  assert.equal(gameReadMap({ CustomName: '"Porte"' }, { root: 'bedrock-block-entity' }).CustomName !== undefined, true, 'témoin : un vrai nom reste une valeur');
  assert.equal('CustomName' in gameReadMap({ CustomName: '""' }, { root: 'bedrock-entity' }), true, 'témoin : défaut limité aux blocs-entités');
  const L = [
    donnees('block_entity', 'minecraft:command_block', { Command: '"say a"' }, { added: ['conditionalMode'], monde: 'B03@1.0' }),
    donnees('block_entity', 'minecraft:command_block', { Command: '"say a"' }, { changed: ['Command'], monde: 'B03@1.0' }),
  ];
  assert.deepEqual(await classes(L, { monde: 'B03@1.0', edition: 'bedrock' }), ['TECHNICAL', 'MAJOR'], 'conditionalMode ajouté : effacé par le jeu au réenregistrement (mesuré) ; témoin : commande changée MAJEUR');
});

test('R123-FP3 : persistants du joueur Java lus avec les défauts du jeu 26.3 — capacités, foodTickTimer, traqueur du gardien, attributs du joueur, Fire ≤ 0 ; sinon comparés', async () => {
  const { persistantsLus } = await imp('families/player.mjs');
  const J = (o) => persistantsLus('java', Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])));
  const src = { abilities: { flySpeed: 0.05000000074505806, flying: 0, instabuild: 1, invulnerable: 1, mayBuild: 1, mayfly: 1, walkSpeed: 0.10000000149011612 }, foodTickTimer: 0, warden_spawn_tracker: { cooldown_ticks: 0, ticks_since_last_warning: 4660, warning_level: 0 },
    attributes: [{ base: 1, id: 'minecraft:attack_damage' }, { base: 0.10000000149011612, id: 'minecraft:movement_speed' }, { base: 60000000, id: 'minecraft:waypoint_transmit_range' }, { base: 4.5, id: 'minecraft:block_interaction_range' }], Fire: -20, Air: 300 };
  const ret = { abilities: { flying: 0, flySpeed: 0.05000000074505806, instabuild: 1, invulnerable: 1, mayfly: 1, walkSpeed: 0.10000000149011612 }, Fire: -1, Air: 300 };
  assert.deepEqual(J(src), J(ret), 'J05 : clés absentes à leur défaut (avant : 3 MAJEURS WorldSwitch J03–J05)');
  assert.notDeepEqual(J({ ...src, abilities: { ...src.abilities, mayBuild: 0 } }), J(ret), 'témoin : mode aventure (mayBuild faux) perdu');
  assert.notDeepEqual(J({ ...src, warden_spawn_tracker: { warning_level: 2, ticks_since_last_warning: 10, cooldown_ticks: 0 } }), J(ret), 'témoin : niveau d’alerte du gardien perdu');
  assert.notDeepEqual(J({ ...src, attributes: [{ base: 8, id: 'minecraft:max_health' }] }), J(ret), 'témoin : vie maximale personnalisée perdue');
  assert.notDeepEqual(J({ ...src, attributes: [{ base: 1, id: 'minecraft:attack_damage', modifiers: [{ id: 'x', amount: 2, operation: 'add_value' }] }] }), J(ret), 'témoin : modificateur perdu');
  assert.notDeepEqual(J({ ...src, Fire: 40 }), J(ret), 'témoin : joueur en feu');
  assert.notDeepEqual(J({ ...src, foodTickTimer: 50 }), J(ret), 'témoin : minuteur de faim en cours');
});

test('R123-FP3 : famille player, aspect persistent au retour — clés absentes à leur défaut = conforme (vraie notation) ; minuteur de faim en cours perdu = écart', async () => {
  const jp = (extra) => T.c({ Pos: T.ld([0, 64, 0]), Dimension: T.str('minecraft:overworld'), playerGameType: T.i(1), Inventory: T.lc([]), ...extra });
  const capacites = (mayBuild = true) => T.c({ flying: T.b(0), mayfly: T.b(1), instabuild: T.b(1), invulnerable: T.b(1), walkSpeed: T.f(0.1), flySpeed: T.f(0.05), ...(mayBuild ? { mayBuild: T.b(1) } : {}) });
  const src = jp({ abilities: capacites(), foodTickTimer: T.i(0), Fire: T.s(-20), Air: T.s(300) });
  const un = async (ret) => status((await run('player', { source: javaWorld({ playerFiles: [writeJavaPlayer(src)], level: T.c({}) }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ playerFiles: [writeJavaPlayer(ret)], level: T.c({}) })) }))[0].res.persistent.roundtrip);
  assert.equal(await un(jp({ abilities: capacites(false), Fire: T.s(-1), Air: T.s(300) })), 'PASS', 'J05 WorldSwitch (avant : PARTIAL MAJEUR)');
  assert.notEqual(await un(jp({ abilities: capacites(false), foodTickTimer: T.i(40), Fire: T.s(-1), Air: T.s(300) })), 'PASS', 'témoin : minuteur de faim changé');
});

test('R123-FP11 : persistants du joueur Bedrock — PlayerUIItems vide et SelectedContainerId 0 ≡ absents ; sinon comparés', async () => {
  const { persistantsLus } = await imp('families/player.mjs');
  const B = (o) => persistantsLus('bedrock', Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])));
  assert.deepEqual(B({ PlayerUIItems: [], SelectedContainerId: 0, Air: 300 }), B({ Air: 300 }));
  assert.notDeepEqual(B({ PlayerUIItems: [{ Name: 'minecraft:stone', Count: 1 }], Air: 300 }), B({ Air: 300 }), 'témoin : objet de l’interface perdu');
  assert.notDeepEqual(B({ SelectedContainerId: 119, Air: 300 }), B({ Air: 300 }), 'témoin : autre conteneur choisi');
});

/** Enregistrement 0x77 à UNE structure : boîtes [clé, bb] puis, si `queue`, la queue A/B avec le drapeau d'englobante de chaque boîte. */
function rec77(nom, boites, queue = true) {
  const parts = [], i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(b); };
  i32(1); i32(1); i32(0); const n = Buffer.alloc(2); n.writeUInt16LE(nom.length); parts.push(n, Buffer.from(nom, 'latin1')); i32(boites.length);
  for (const [k, bb] of boites) { i32(k); for (const v of bb) i32(v); }
  if (queue) { i32(boites.length); for (const [k, , enc] of boites) { i32(k); i32(0); i32(enc ? 1 : 0); } i32(0); }
  return Buffer.concat(parts);
}
const monde77 = (chunks) => ({ chunkIds: () => Object.keys(chunks).map((k) => { const [cx, cz] = k.split(',').map(Number); return { dim: 0, cx, cz }; }), chunkTags: (d, cx, cz) => new Map([['47:0', Buffer.alloc(1)], ['119', chunks[`${cx},${cz}`]]]) });

test('R123-FP4 : structure 0x77 — l’englobante est désignée par le DRAPEAU de la queue ; une pièce seule dans sa grappe n’est plus effacée ; repli géométrique sans queue', async () => {
  const { bedrockStructureZones, decodeStructureRecord } = await imp('lib/structures.mjs');
  const piece = [-471, -34, 816, -465, -15, 817];
  assert.deepEqual(decodeStructureRecord(rec77('minecraft:trial_chambers', [[1, piece, false]]))[0].enclosing, [false], 'queue lue : pièce non englobante');
  const zones = (ch) => bedrockStructureZones(monde77(ch)).zones.map((z) => z.bb.join(','));
  assert.deepEqual(zones({ '-30,51': rec77('minecraft:trial_chambers', [[1, piece, false]]) }), [piece.join(',')], 'WS J03 : pièce seule gardée (avant : effacée, 2 CRITIQUES)');
  const pyr = [1200, 64, -736, 1204, 78, -721];
  assert.deepEqual(zones({ '75,-46': rec77('minecraft:desert_pyramid', [[2, pyr, false], [3, pyr, true]]) }), [pyr.join(',')], 'natif B03 : pièce et englobante identiques — seule l’englobante est retirée (avant : les deux)');
  assert.deepEqual(zones({ '-30,51': rec77('minecraft:trial_chambers', [[1, piece, false]], false) }), [piece.join(',')], 'sans queue, une boîte seule dans sa grappe n’est pas reconnaissable comme englobante : gardée');
  const grand = [0, 60, 0, 15, 70, 15], petit = [2, 60, 2, 5, 65, 5];
  assert.deepEqual(zones({ '0,0': rec77('minecraft:fortress', [[4, grand, false], [5, petit, false]], false) }), [petit.join(',')], 'témoin : sans queue, la boîte égale à l’union de la grappe reste retirée (repli géométrique)');
  assert.deepEqual(zones({ '0,0': rec77('minecraft:fortress', [[4, grand, true], [5, petit, false]]) }), [petit.join(',')], 'témoin : englobante marquée retirée');
});

test('R123-FP5 : `item_name` Java (sans custom_name) transposé en nom Bedrock — pas un détail AJOUTÉ ; un autre nom reste ajouté', async () => {
  const { detailsDe, detailsAjoutes, nomObjetJava } = await imp('lib/details-objet.mjs');
  const j = { id: 'minecraft:stick', count: 1, components: { 'minecraft:item_name': { color: 'aqua', text: 'MCCB item name' } } };
  const b = (nom) => ({ Name: 'minecraft:stick', Count: 1, Damage: 0, tag: { display: { Name: nom } } });
  assert.equal(nomObjetJava(j), 'MCCB item name');
  assert.deepEqual(detailsAjoutes(detailsDe('java', j), detailsDe('bedrock', b('§bMCCB item name')), nomObjetJava(j)), [], 'J01 item_stack/000291 (avant : CRITIQUE « détail ajouté »)');
  assert.deepEqual(detailsAjoutes(detailsDe('java', j), detailsDe('bedrock', b('Autre nom')), nomObjetJava(j)), ['minecraft:custom_name'], 'témoin : nom différent ajouté');
  const sans = { id: 'minecraft:stick', count: 1, components: {} };
  assert.deepEqual(detailsAjoutes(detailsDe('java', sans), detailsDe('bedrock', b('MCCB item name')), nomObjetJava(sans)), ['minecraft:custom_name'], 'témoin : aucun nom à la source');
  assert.equal(nomObjetJava({ id: 'minecraft:stick', components: { 'minecraft:item_name': 'a', 'minecraft:custom_name': 'b' } }), undefined, 'témoin : un custom_name source est jugé comme tel');
});

test('R123-FP6 : enderman — la main Bedrock qui porte le bloc de `carriedBlockState` n’est pas un équipement ajouté ; un autre objet l’est', async () => {
  const { ajoutsAller } = await imp('families/entity.mjs');
  const e = { id: 'minecraft:enderman', sem: { carriedBlockState: '"minecraft:grass_block"' }, equipment: [] };
  assert.deepEqual(ajoutsAller(e, { equipment: [{ slot: 'mainhand', item: { id: 'minecraft:grass_block' } }] }), [], 'J02 entity/000330 (avant : MAJEUR)');
  assert.equal(ajoutsAller(e, { equipment: [{ slot: 'mainhand', item: { id: 'minecraft:stone' } }] }).length, 1, 'témoin : autre objet en main');
  assert.equal(ajoutsAller({ ...e, id: 'minecraft:zombie' }, { equipment: [{ slot: 'mainhand', item: { id: 'minecraft:grass_block' } }] }).length, 1, 'témoin : pas un enderman');
  assert.equal(ajoutsAller(e, { equipment: [{ slot: 'head', item: { id: 'minecraft:grass_block' } }] }).length, 1, 'témoin : autre emplacement');
});

test('R123-FP7 : têtard — âge Bedrock = âge Java − 24 000 (Tadpole : −24000, ageable 1200 s) et bébé Bedrock permanent', async () => {
  const { crossData } = await imp('lib/cross-data.mjs');
  const ids = ['minecraft:tadpole', 'minecraft:tadpole'];
  const v = crossData('entity', 'java', E('minecraft:tadpole', { id: 'minecraft:tadpole', Age: 8145, Health: 6 }), E('minecraft:tadpole', { id: 'minecraft:tadpole', Age: -15855, IsBaby: 1, Health: 6 }), ids, {});
  assert.equal(differe(v, 'Age') || differe(v, 'IsBaby'), false, 'J02 entity/000501 (avant : MAJEUR IsBaby)');
  assert.equal(differe(crossData('entity', 'bedrock', E('minecraft:tadpole', { id: 'minecraft:tadpole', Age: -15855, IsBaby: 1, Health: 6 }), E('minecraft:tadpole', { id: 'minecraft:tadpole', Age: 8145, Health: 6 }), ids, {}), 'Age'), false, 'B → J');
  assert.equal(differe(crossData('entity', 'java', E('minecraft:tadpole', { id: 'minecraft:tadpole', Age: 8145, Health: 6 }), E('minecraft:tadpole', { id: 'minecraft:tadpole', Age: -1000, IsBaby: 1, Health: 6 }), ids, {}), 'Age'), true, 'témoin : âge faux');
  assert.equal(differe(crossData('entity', 'java', E('minecraft:cow', { id: 'minecraft:cow', Age: 0, Health: 10 }), E('minecraft:cow', { IsBaby: 1, Health: 10 }), ['minecraft:cow', 'minecraft:cow'], {}), 'IsBaby'), true, 'témoin : vache adulte devenue bébé');
});

test('R123-FP8 : orbe d’expérience fusionnée — `Value` × `Count` Java ≡ valeur Bedrock', async () => {
  const { crossData } = await imp('lib/cross-data.mjs');
  const ids = ['minecraft:experience_orb', 'minecraft:xp_orb'];
  assert.equal(differe(crossData('entity', 'java', E('minecraft:experience_orb', { Value: 37, Count: 3, Age: 10 }), E('minecraft:xp_orb', { 'experience value': 111, Age: 10 }), ids, {}), 'Value'), false, 'J02 entity/000333 : 37 × 3 = 111');
  assert.equal(differe(crossData('entity', 'java', E('minecraft:experience_orb', { Value: 37, Count: 3, Age: 10 }), E('minecraft:xp_orb', { 'experience value': 37, Age: 10 }), ids, {}), 'Value'), true, 'témoin : deux orbes perdues');
  assert.equal(differe(crossData('entity', 'java', E('minecraft:experience_orb', { Value: 37, Age: 10 }), E('minecraft:xp_orb', { 'experience value': 37, Age: 10 }), ids, {}), 'Value'), false, 'Count absent = 1');
});

/** Monde Java minimal pour les raids : `raids.dat` de l'Overworld. */
const mondeRaids = (raids) => ({ dimensions: () => [{ id: OW }], donnee: async (n) => (n !== 'raids' ? { etat: 'absent' } : { etat: 'lu', tag: T.c({ data: T.c({ raids: T.lc(raids.map(([id, c]) => T.c({ id: T.i(id), center: { type: 'intArray', value: c } }))) }) }) }) });

test('R123-FP9 : `RaidId` — référence au raid apparié (même dimension, centre proche, unique), pas une valeur', async () => {
  const { apparierRaids, raidApparie } = await imp('families/entity.mjs');
  const m = await apparierRaids(mondeRaids([[2, [49, -60, 24]]]), mondeRaids([[1, [50, -60, 24]]]));
  assert.deepEqual([...m], [[2, 1]], 'J05 : raid 2 renuméroté 1 (centre à un bloc, jugé à part par world.value)');
  assert.equal(raidApparie({ _raids: m }, '2', '1'), true);
  assert.equal(raidApparie({ _raids: m }, '2', '3'), false, 'témoin : autre raid');
  assert.equal(raidApparie({ _raids: m }, '2', undefined), false, 'témoin : référence perdue');
  assert.deepEqual([...(await apparierRaids(mondeRaids([[2, [0, 64, 0]]]), mondeRaids([[1, [4, 64, 0]], [3, [-4, 64, 0]]])))], [], 'témoin : deux raids candidats — non apparié');
  assert.deepEqual([...(await apparierRaids(mondeRaids([[2, [0, 64, 0]]]), mondeRaids([[1, [100, 64, 0]]])))], [], 'témoin : raid éloigné — non apparié');
});

test('R123-FP10 : abeilles d’une ruche — même temps restant max(0, min − ticks) = mêmes abeilles (BeeData.tick) ; sinon écart', async () => {
  const { abeillesEquivalentes } = await imp('families/item_stack.mjs');
  const t = (m, k, id = 'minecraft:bee') => JSON.stringify(['l', [['c', { entity_data: ['c', { id: ['s', id] }], min_ticks_in_hive: ['n', String(m)], ticks_in_hive: ['n', String(k)] }]]]);
  assert.equal(abeillesEquivalentes(t(10, 3), t(7, 0)), true, 'J01 retour, ruche 1014 304 1432 (avant : MAJEUR)');
  assert.equal(abeillesEquivalentes(t(10, 3), t(600, 0)), false, 'témoin : l’abeille resterait 600 ticks');
  assert.equal(abeillesEquivalentes(t(10, 3), t(7, 0, 'minecraft:pig')), false, 'témoin : autre créature');
  const { itemDiff } = await imp('lib/slots.mjs');
  const pile = (m, k) => JSON.stringify({ id: 'minecraft:beehive', components: { 'minecraft:bees': [{ entity_data: { id: 'minecraft:bee' }, min_ticks_in_hive: m, ticks_in_hive: k }] } });
  assert.deepEqual(itemDiff(pile(10, 3), pile(7, 0)), [], 'inventaire du joueur : même règle');
  assert.equal(itemDiff(pile(10, 3), pile(600, 0)).length > 0, true, 'témoin');
});
test('R123-T1 : structure sans donnée Bedrock native — preuve de couverture cohérente (le motif est un texte à part, non_juges reste un compteur) ; tri WS J01 refusé avant', async () => {
  const { evaluate } = await imp('families/structure.mjs'); const { incoherences } = await imp('lib/couverture.mjs');
  const z39 = (zs) => { const b = Buffer.alloc(4 + 25 * zs.length); b.writeInt32LE(zs.length, 0); zs.forEach(([type, bb], i) => { bb.forEach((v, k) => b.writeInt32LE(v, 4 + 25 * i + 4 * k)); b[4 + 25 * i + 24] = type; }); return b; };
  const zones = [[0, 2], [7, 9]], chunks = new Map(zones.map(([cx, type]) => [`0,${cx},0`, new Map([['57', z39([[type, [cx * 16, 0, 0, cx * 16 + 9, 9, 9]]])]])]));
  const ids = [...chunks.keys()].map((k) => k.split(',').map(Number));
  const world = { chunkIds: () => ids.map(([dim, cx, cz]) => ({ dim, cx, cz })), chunkTags: (d, cx, cz) => chunks.get(`${d},${cx},${cz}`) || null, subchunk: () => null, blockAt: () => null };
  const sujet = { family: 'structure', locator: { kind: 'structures_ajoutees', dim: 'minecraft:overworld' }, expected: { starts: ['0,0|minecraft:swamp_hut'], attendus_bedrock: ['0,0|0x39|2', '0,0|0x77|minecraft:swamp_hut'] }, aspects: { added_structures: { direct: 'BEDROCK_ZONES_VS_JAVA_REFS', roundtrip: 'NONE_ADDED' } } };
  const v = (await evaluate(sujet, { direct: { edition: 'bedrock', world }, roundtrip: null })).added_structures.direct;
  assert.equal(v.evidence.not_judged, 1, 'type sans structure Java native : non jugé, compté');
  assert.deepEqual(incoherences(v), [], 'preuve authentifiable par le tri (avant : « non_juges n’est pas un compteur »)');
  assert.ok(incoherences({ ...v, evidence: { ...v.evidence, non_juges: 'texte' } }).length > 0, 'témoin : un texte sous non_juges reste refusé');
});
test('R123-T2 : une faute n’est vue que par un contrat de SA cause — R123-FP1 ne se lit pas dans « R123-FP10 … » ; noms R123 reconnus comme contrats', async () => {
  const { deCause, NOM_CONTRAT } = await import('../fautes-r115.mjs');
  assert.equal(deCause('R123-FP1', 'R123-FP1 : bannière'), true);
  assert.equal(deCause('R123-FP1', 'R123-FP10 : abeilles'), false, 'avant : vrai (préfixe)');
  assert.equal(deCause('R122e-B1', 'R122e-B12 : attributs'), false, 'avant : vrai (préfixe)');
  assert.equal(deCause('R123-FP1', 'R120-A1 / R123-FP1 : x'), true, 'forme « / cause »');
  assert.equal(deCause('R123-FP1', 'R120-A1 / R123-FP11 : x'), false);
  assert.equal(NOM_CONTRAT.test('R123-FP4 : zones'), true, 'avant : faux — les 28 fautes R123 n’exécutaient aucun contrat');
});
