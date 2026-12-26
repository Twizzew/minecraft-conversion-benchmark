// Mission R116 — CONTRATS entre composants (six lots du rapport), sur les vraies chaînes : lecteurs → familles → preuves → validateur → agrégation.
// Attendus écrits d'après le rapport R116 et les sondes originales (T01–T19, U01–U18 : MCCB_R115_contre_audit_consolide.zip), indépendamment du code.
// Chaque test commence par l'identifiant de la cause qu'il ferme (tools/selftest/fautes-r116.mjs y réintroduit une faute par invariant).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, run, view, javaWorld, bedrockWorld } from './helpers.mjs';
import * as W from './mondes-r115.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const imp = (p) => import(`../../${p}`);
const permutations = (l) => (l.length <= 1 ? [l] : l.flatMap((x, i) => permutations([...l.slice(0, i), ...l.slice(i + 1)]).map((p) => [x, ...p])));
const ne = (v) => (v?.evaluated ? v.status : 'NE');

// ═══════════════ A — lecture → observation → registre (R115-01, N04) ═══════════════
const DIM = 'audit:alpha', DAT = 'data/minecraft/world_gen_settings.dat';
const decl = { data: T.c({ dimensions: T.c({ [DIM]: T.c({ type: T.str('minecraft:overworld'), generator: T.c({ type: T.str('minecraft:noise'), settings: T.str('minecraft:overworld') }) }) }) }) };
test('R115-01 / R116 A (U01) : déclarations de dimensions — source ou sortie illisible = inconnu, jamais vide ; témoins lisibles inchangés', async () => {
  const ill = await W.mondeJava({ dat: { [DAT]: W.ILLISIBLE } }), dec = await W.mondeJava({ dat: { [DAT]: decl } }), rien = await W.mondeJava();
  const juger = async (s, t) => { const sub = await W.sujetsDe('custom_dimension', 'java', s); return (await W.noter('custom_dimension', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', t), plus: { _cdSourceWorld: s } })).find((x) => x.s.locator.dimensions_ajoutees).res.dimensions_ajoutees.roundtrip; };
  const srcIll = await juger(ill, dec); assert.equal(ne(srcIll), 'NE', 'source illisible : avant FAIL (ajout « certain »)'); assert.deepEqual(srcIll.evidence.dimensions_non_jugees, [DIM]);
  assert.equal(ne(await juger(rien, ill)), 'NE', 'sortie illisible : avant PASS (« rien d’ajouté »)');
  assert.equal(ne(await juger(rien, dec)), 'FAIL', 'témoin : ajout prouvé'); assert.equal(ne(await juger(dec, dec)), 'PASS', 'témoin : identique');
  // ajout prouvé SUR DISQUE malgré des déclarations de sortie illisibles : reste certain
  const disque = await W.mondeJava({ dat: { [DAT]: W.ILLISIBLE }, chunks: { 'audit:beta': { '0,0': W.chunkJ([W.sectionJ(0, () => 'minecraft:stone')]) } } });
  assert.equal(ne(await juger(rien, disque)), 'FAIL', 'perte/ajout indépendant prouvé : jamais neutralisé par une inconnue locale');
});
test('R115-01 / R116 A (U03) : biomes Java — indices absents ou de mauvaise longueur = refusés, jamais « plains » ; palette unique et longueur juste lues', async () => {
  const { biomes } = await imp('families/terrain.mjs'); const pal = ['minecraft:plains', 'minecraft:desert', 'minecraft:forest'];
  const fait = (palette, longueur) => { const s = W.sectionJ(0, () => 'minecraft:stone'); s.value.biomes = T.c({ palette: T.ls(palette), ...(longueur === null ? {} : { data: { type: 'longArray', value: Array.from({ length: longueur }, () => [0, 0]) } }) }); return W.chunkJ([s]); };
  for (const [palette, longueur, inval] of [[pal, null, true], [pal, 0, true], [pal, 1, true], [pal, 2, false], [pal, 3, true], [['minecraft:desert'], null, false], [['minecraft:desert'], 5, false]]) {
    const b = biomes('java', { tag: fait(palette, longueur) }, W.OW); assert.equal(!!b.invalides?.size, inval, `${palette.length} biome(s), ${longueur} longs`);
    if (inval) assert.ok(b.get(0).every((v) => v === undefined), 'cellules inconnues'); else assert.ok(b.get(0).every((v) => v !== undefined));
  }
  // chaîne de la dimension personnalisée : section refusée = non jugée (avant : PASS)
  const src = await W.mondeJava({ chunks: { [DIM]: { '0,0': fait(pal, 2) } } }), sub = await W.sujetsDe('custom_dimension', 'java', src);
  for (const [l, att] of [[null, 'NE'], [1, 'NE'], [3, 'NE'], [2, 'PASS']]) { const t = await W.mondeJava({ chunks: { [DIM]: { '0,0': fait(pal, l) } } }); const r = (await W.noter('custom_dimension', sub, { source: { edition: 'java', world: src }, retour: await W.vue('java', t), plus: { _cdSourceWorld: src } })).find((x) => x.s.locator.chunk); assert.equal(ne(r.res.biomes.roundtrip), att, `longueur ${l}`); }
});
test('R115-01 / R116 A (U04, U02) : chunk illisible d’une dimension personnalisée = sujet non jugé ; dimension profonde découverte, au-delà de la borne : dite', async () => {
  const src = await W.mondeJava({ chunks: { [DIM]: { '0,0': W.chunkJ([W.sectionJ(0, () => 'minecraft:stone')]) } }, abimer: [[DIM, 'region', '0,0']] });
  const sub = await W.sujetsDe('custom_dimension', 'java', src), s = sub.find((x) => x.locator.chunk); assert.ok(s, 'avant : aucun sujet, le chunk disparaissait de l’univers'); assert.equal(s.aspects.blocks.roundtrip, 'NE:source-chunk-unreadable');
  const r = (await W.noter('custom_dimension', sub, { source: { edition: 'java', world: src }, retour: await W.vue('java', await W.mondeJava({ chunks: { [DIM]: { '0,0': W.chunkJ([W.sectionJ(0, () => 'minecraft:stone')]) } } })), plus: { _cdSourceWorld: src } }));
  assert.equal(ne(r.find((x) => x.s.locator.chunk).res.blocks.roundtrip), 'NE'); assert.equal(ne(r.find((x) => x.s.locator.hors_source).res.hors_source.roundtrip), 'PASS', 'chunk présent (illisible) à la source : celui de la sortie n’est pas hors source ; son contenu est non jugé par son sujet');
  const prof = 'audit:' + Array.from({ length: 11 }, (_, i) => `d${i}`).join('/'), w = await W.mondeJava({ chunks: { [prof]: { '0,0': W.chunkJ([W.sectionJ(0, () => 'minecraft:stone')]) } } });
  assert.ok(w.dimensions().some((d) => d.id === prof), 'avant : coupée à 8 niveaux, données disparues');
});
test('R115-01 / R116 A (N04/U14, U12) : enregistrement Bedrock à un document — documents différents = ambigu (contenu inconnu) ; identiques = un ; flux lu en entier', async () => {
  const { players } = await imp('families/player.mjs'), { enregistrementUnique } = await imp('lib/bedrock/world.mjs');
  const doc = (x) => W.nbtLE({ Pos: T.lf([x, 65, 0]), DimensionId: T.i(0), Inventory: T.lc([]) });
  for (const seq of permutations([1, 9])) { const w = W.mondeBedrock({ nommes: { '~local_player': Buffer.concat(seq.map(doc)) } }); assert.equal(w.namedNbt('~local_player').length, 2, 'U12 : le lecteur découpe le flux'); const p = (await players('bedrock', w))[0]; assert.equal(p.illisible, true, `ordre ${seq} : avant, le premier document décidait`); assert.equal(p.motif, 'ambiguous'); }
  const w2 = W.mondeBedrock({ nommes: { '~local_player': Buffer.concat([doc(3), doc(3)]) } }); assert.deepEqual((await players('bedrock', w2))[0].pos?.[0], 3, 'doublons identiques : un seul joueur lu');
  assert.equal(enregistrementUnique(W.mondeBedrock({ nommes: { scoreboard: Buffer.concat([W.nbtLE({ x: T.i(1) }), W.ILLISIBLE]) } }), 'scoreboard').etat, 'illisible', 'U12 : suffixe indécodable');
  const sb = (await imp('families/scoreboard.mjs')).bedrockScoreboard(W.mondeBedrock({ nommes: { scoreboard: Buffer.concat([W.nbtLE({ Objectives: T.lc([]) }), W.nbtLE({ Objectives: T.lc([T.c({ Name: T.str('o') })]) })]) } }));
  assert.equal(sb.illisible, true, 'même contrat pour le tableau de scores');
});
test('R115-01 / R116 A (N04/U07, U08) : un emplacement porte une pile ; disposition des joueurs ambiguë ; une seule identité cible ne sert jamais deux porteurs', async () => {
  const bi = (slot, n = 1) => T.c({ Name: T.str('minecraft:paper'), Count: T.b(n), Damage: T.s(0), Slot: T.b(slot) }), ji = (slot, n = 1) => T.c({ id: T.str('minecraft:paper'), count: T.i(n), Slot: T.b(slot) });
  const bb = (items) => T.c({ id: T.str('Barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc(items) }), jb = (items) => T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc(items) });
  for (const items of permutations([bi(0), bi(0, 2)])) { const r = await run('item_stack', { source: bedrockWorld({ blockEntities: [bb(items)] }), sourceEdition: 'bedrock', direct: view('java', javaWorld({ blockEntities: [jb([ji(0)])] })) }); assert.deepEqual(r.map((x) => ne(x.res.identity.direct)), ['NE', 'NE'], 'avant : deux PASS pour une pile'); }
  const r2 = await run('item_stack', { source: bedrockWorld({ blockEntities: [bb([bi(0), bi(1)])] }), sourceEdition: 'bedrock', direct: view('java', javaWorld({ blockEntities: [jb([ji(0), ji(1)])] })) }); assert.deepEqual(r2.map((x) => ne(x.res.identity.direct)), ['PASS', 'PASS'], 'témoin : deux emplacements');
  const r3 = await run('item_stack', { source: bedrockWorld({ blockEntities: [bb([bi(0)])] }), sourceEdition: 'bedrock', direct: view('java', javaWorld({ blockEntities: [jb([ji(0), ji(0, 5)])] })) }); assert.equal(r3[0].res.identity.direct.reason, 'target-slot-holds-several-stacks', 'piles contradictoires au même emplacement de la sortie');
  const a = await W.mondeJava({ dat: { 'players/data/.keep': Buffer.from(''), 'playerdata/00000000-0000-0000-0000-000000000001.dat': { Inventory: T.lc([]) } } });
  assert.deepEqual(a.playerFiles().map((x) => !!x.ambigu), [true], 'avant : l’ancienne disposition lue comme active'); const p = (await (await imp('families/player.mjs')).players('java', a))[0]; assert.equal(p.illisible, true);
  const b = await W.mondeJava({ dat: { 'playerdata/00000000-0000-0000-0000-000000000001.dat': { Inventory: T.lc([]) } } }); assert.deepEqual(b.playerFiles().map((x) => !!x.ambigu), [false], 'témoin : disposition ancienne seule');
});

// ═══════════════ B — valeur typée → normalisation → différences (K01/C21, R115-08, R115-16) ═══════════════
test('R115-16 / R116 B (U16) : données libres — vide, absent, liste, composé, tableau typé : 4 variantes × 3 profondeurs distinguées ; égalités légitimes gardées', async () => {
  const F = await imp('lib/facts.mjs'), { itemDiff } = await imp('lib/slots.mjs'), { semantic } = await imp('lib/nbt.mjs');
  const ji = (comp) => T.c({ id: T.str('minecraft:paper'), count: T.i(1), Slot: T.b(0), components: T.c(comp) });
  for (const [label, x, y] of [['compose-vide/absent', T.c({}), undefined], ['liste-vide/absente', T.lc([]), undefined], ['compose/liste', T.c({}), T.lc([])], ['intArray/liste', { type: 'intArray', value: [1, 2] }, { type: 'list', value: { type: 'int', value: [1, 2] } }]]) for (const depth of [1, 3, 6]) {
    const wrap = (v) => { let o = v === undefined ? T.c({}) : T.c({ quest: v }); for (let i = 1; i < depth; i++) o = T.c({ nested: o }); return ji({ 'minecraft:custom_data': o }); };
    const a = F.javaItem(wrap(x)), b = F.javaItem(wrap(y)); assert.notEqual(a.semantic, b.semantic, `${label} profondeur ${depth} : avant, projections égales`); assert.ok(itemDiff(a.semantic, b.semantic)?.length, `${label} ${depth}`);
  }
  // égalités légitimes : largeur numérique, texte {text} hors données libres, vides hors données libres (projection de recherche)
  assert.equal(semantic(T.c({ a: T.b(1) })), semantic(T.c({ a: T.i(1) }))); assert.equal(semantic(T.c({ CustomName: T.c({ text: T.str('x') }) })), semantic(T.c({ CustomName: T.str('x') })));
  assert.equal(semantic(T.c({ 'minecraft:custom_data': T.c({ q: T.c({ text: T.str('x') }) }) })) === semantic(T.c({ 'minecraft:custom_data': T.c({ q: T.str('x') }) })), false, 'C21 : jamais de réduction de texte dans des données libres');
  assert.equal(F.javaItem(ji({ 'minecraft:unbreakable': T.c({}) })).semantic.includes('unbreakable'), true, 'K01 : vide fonctionnel gardé');
});
test('R115-16 / R116 B (U05, U13) : même papier dans un coffre, un inventaire de joueur, un équipement — la différence est NOMMÉE et jamais technique', async () => {
  const ji = (comp = {}, slot = 0) => T.c({ id: T.str('minecraft:paper'), count: T.i(1), Slot: T.b(slot), ...(Object.keys(comp).length ? { components: T.c(comp) } : {}) }), q = { 'minecraft:custom_data': T.c({ quest: T.c({}) }) };
  const jb = (items) => T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc(items) });
  const c = await run('item_stack', { source: javaWorld({ blockEntities: [jb([ji(q)])] }), sourceEdition: 'java', roundtrip: view('java', javaWorld({ blockEntities: [jb([ji()])] })) }); assert.equal(ne(c[0].res['component:minecraft:custom_data'].roundtrip), 'FAIL');
  const lvl = (item) => ({ Player: T.c({ Pos: T.ld([0, 64, 0]), Dimension: T.str('minecraft:overworld'), playerGameType: T.i(0), Inventory: T.lc([item]) }) });
  const a = await W.mondeJava({ level: lvl(ji(q)) }), b = await W.mondeJava({ level: lvl(ji()) }), sub = await W.sujetsDe('player', 'java', a);
  const inv = (await W.noter('player', sub, { source: { edition: 'java', world: a }, retour: await W.vue('java', b) })).find((x) => x.res.inventory).res.inventory.roundtrip;
  assert.equal(inv.status, 'FAIL'); assert.notEqual(inv.evidence.technical_only, true, 'avant : technique (semx:equal)'); assert.deepEqual(inv.evidence.wrong[0].differs, ['components.minecraft:custom_data.quest']); assert.equal(inv.evidence.wrong[0].technical, undefined);
  const { compareByPosition } = await imp('lib/slots.mjs'); const r = compareByPosition([{ id: 'x', slot: 0, sem: '{"a":{}}', semx: '{}' }], [{ slot: 0, item: { id: 'x', snbt: '{}', semantic: '{}' } }], (e) => e.slot, () => false, { diff: () => [], exact: true });
  assert.deepEqual(r.wrong[0].differs, ['a'], 'projection égale, forme fidèle différente : chemin fidèle nommé'); assert.equal(r.wrong[0].technical, undefined);
  // Vraies cellules (WorldSwitch J05, bannière du vindicateur 000108) : la sortie écrit en clair la valeur par défaut hide_tooltip:0b — même pile pour le jeu.
  const src = '{"components":{"minecraft:tooltip_display":{"hidden_components":["minecraft:banner_patterns"]}},"count":1,"id":"minecraft:white_banner"}';
  const cib = '{"components":{"minecraft:tooltip_display":{"hidden_components":["minecraft:banner_patterns"],"hide_tooltip":0b}},"count":1,"id":"minecraft:white_banner"}';
  const eg = compareByPosition([{ id: 'minecraft:white_banner', slot: 'head', sem: src, semx: src }], [{ slot: 'head', item: { id: 'minecraft:white_banner', snbt: cib, semantic: cib } }], (e) => e.slot, () => false, { diff: () => [], exact: true, racineFidele: 'java-item' });
  assert.deepEqual([eg.wrong.length, eg.matched], [0, 1], 'formes fidèles égales (défaut écrit en clair) : même pile, jamais une différence');
  const ent = compareByPosition([{ id: 'minecraft:white_banner', slot: 'head', sem: src, semx: src }], [{ slot: 'head', item: { id: 'minecraft:white_banner', sem: cib, semx: cib } }], (e) => e.slot, () => false, { diff: () => [], exact: true, racineFidele: 'java-item' });
  assert.deepEqual([ent.wrong.length, ent.matched], [0, 1], 'équipement d’entité (forme fidèle rangée sous sem) : même verdict');
});
test('R115-16 / R116 B (C21, T17) : gravité par clé — projections égales n’accordent rien ; dérogation du hoglin limitée à son espèce et à sa direction', async () => {
  const { keyDetails, keyDetail } = await imp('lib/key-detail.mjs');
  const e = { identifier: JSON.stringify('minecraft:pig'), Items: JSON.stringify([]) }, g = { identifier: JSON.stringify('minecraft:pig'), Items: JSON.stringify([]) };
  assert.equal(keyDetails(['Items'], e, g, 'bedrock', { fideles: { e: { Items: '["l",[]]' }, g: { Items: '["l",[["c",{}]]]' } } }).key_detail?.Items, undefined, 'avant : TECHNICAL tiré de projections égales');
  assert.equal(keyDetails(['Items'], { ...e, Items: undefined }, g, 'bedrock', { fideles: { e: {}, g: { Items: '["l",[]]' } } }).key_detail?.Items, 'TECHNICAL', 'témoin : règle de liste vide établie, projections différentes');
  const A = JSON.stringify([{ Name: 'minecraft:knockback_resistance', Base: 0, Current: 0 }]), B = JSON.stringify([{ Name: 'minecraft:knockback_resistance', Base: 0.6, Current: 0.6 }]);
  assert.deepEqual(['minecraft:pig', 'minecraft:hoglin'].map((id) => [keyDetail('Attributes', A, B, 'bedrock', { entityId: id }), keyDetail('Attributes', B, A, 'bedrock', { entityId: id })]), [[null, null], ['MINOR', null]]);
});
test('R115-08 / R116 B (T12, U06, U18) : ajouts à l’effet non établi déclarés ; stockage de données restitué tel quel au retour', async () => {
  const jItem = T.c({ Slot: T.b(0), id: T.str('minecraft:paper'), count: T.i(1), components: T.c({ 'minecraft:custom_data': T.c({ marker: T.i(7) }) }) }), bItem = T.c({ Slot: T.b(0), Name: T.str('minecraft:paper'), Count: T.b(1), Damage: T.s(0) });
  const got = await run('item_stack', { source: bedrockWorld({ blockEntities: [T.c({ id: T.str('Barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc([bItem]) })] }), sourceEdition: 'bedrock', direct: view('java', javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc([jItem]) })] })) });
  const id = got[0].res.identity.direct; assert.equal(id.status, 'PASS'); assert.deepEqual([id.evidence?.not_judged, id.evidence?.ajouts_non_etablis], [1, ['mccb:sans_regle']], 'avant : PASS sans rien dire de l’ajout');
  const D = await imp('lib/details-objet.mjs'), F = await imp('lib/facts.mjs'); const q = F.javaItem(T.c({ id: T.str('minecraft:paper'), count: T.i(1), Slot: T.b(0), components: T.c({ 'minecraft:custom_data': T.c({ quest: T.c({}) }) }) })), b = F.bedrockItem(bItem);
  assert.ok(D.ecartsDetails('java', JSON.parse(q.semantic), JSON.parse(b.semantic)).incompatibles.length, 'U06 : composé libre vide = donnée sans porteur déclarée (R128-15 ; avant : rien)');
  const f = 'data/audit/command_storage.dat', mk = (anchor, quest) => ({ data: T.c({ contents: T.c({ test: T.c({ ...(anchor ? { anchor: T.i(1) } : {}), ...(quest ? { quest: T.c({}) } : {}) }) }) }) });
  const jugeR = async (s, t) => { const sub = await W.sujetsDe('world', 'java', s); return (await W.noter('world', sub, { source: { edition: 'java', world: s }, retour: await W.vue('java', t) })).filter((x) => /saved|donnees_sauvegardees/.test(x.s.locator.key)).map((x) => [x.s.locator.key.replace(/^java_only:saved:/, ''), ne(x.res.value.roundtrip)]); };
  const plein = await W.mondeJava({ dat: { [f]: mk(true, true) } }), ampute = await W.mondeJava({ dat: { [f]: mk(true, false) } }), seul = await W.mondeJava({ dat: { [f]: mk(false, true) } }), vide = await W.mondeJava();
  assert.deepEqual(await jugeR(plein, ampute), [[f, 'FAIL'], ['donnees_sauvegardees_ajoutees', 'PASS']], 'U18 : avant PASS');
  assert.deepEqual(await jugeR(seul, vide), [[f, 'FAIL'], ['donnees_sauvegardees_ajoutees', 'PASS']], 'U18 : avant, aucun sujet');
  assert.deepEqual(await jugeR(vide, seul), [['donnees_sauvegardees_ajoutees', 'FAIL']], 'U18 : ajout inverse (avant PASS)'); assert.deepEqual(await jugeR(plein, plein), [[f, 'PASS'], ['donnees_sauvegardees_ajoutees', 'PASS']], 'témoin');
});

test('R115-08 / R116 B (vrais mondes) : fichier vanilla connu réduit à des conteneurs vides = état recréé par le jeu, pas un sujet ; un élément = un sujet', async () => {
  // Constaté sur les 8 registres reconstruits : scheduled_events {events:[]} et stopwatches {stopwatches:{}} devenaient des sujets, puis des FAIL au retour
  // chez trois convertisseurs qui n'écrivent pas ces fichiers vides — de fausses pertes : le jeu les recrée vides.
  const cles = async (dat) => (await W.sujetsDe('world', 'java', await W.mondeJava({ dat }))).map((s) => s.locator.key).filter((k) => /scheduled_events|stopwatches/.test(k));
  assert.deepEqual(await cles({ 'data/minecraft/scheduled_events.dat': { data: T.c({ events: T.lc([]) }) }, 'data/minecraft/stopwatches.dat': { data: T.c({ stopwatches: T.c({}) }) } }), [], 'fichiers vides : aucun sujet');
  assert.deepEqual(await cles({ 'data/minecraft/stopwatches.dat': { data: T.c({ stopwatches: T.c({ 'x:y': T.c({ ticks: T.i(5) }) }) }) } }), ['java_only:stopwatches'], 'témoin : un chronomètre = un sujet');
});

test('R115-08 / R116 B (chemin analogue) : enregistrement Bedrock sans règle restitué tel quel au retour — un composé vide perdu n’est pas une égalité', async () => {
  const s = W.mondeBedrock({ nommes: { AutreRecord: { a: T.i(1), q: T.c({}) } } }), juge = async (t) => { const sub = await W.sujetsDe('donnees', 'bedrock', s); return ne((await W.noter('donnees', sub, { source: { edition: 'bedrock', world: s }, retour: await W.vue('bedrock', t) })).find((x) => x.s.locator.key === 'AutreRecord').res.record.roundtrip); };
  assert.equal(await juge(W.mondeBedrock({ nommes: { AutreRecord: { a: T.i(1) } } })), 'PARTIAL', 'avant : PASS'); assert.equal(await juge(W.mondeBedrock({ nommes: { AutreRecord: { a: T.i(1), q: T.c({}) } } })), 'PASS', 'témoin');
});

// ═══════════════ C — identité des unités → preuve → agrégation (R115-03, R115-07, Q01) ═══════════════
test('R115-03 / R116 C (T05) : ruche A/B — une seule unité commune (le nombre), pas quatre ; unités nommées par l’abeille SOURCE', async () => {
  const { crossData } = await imp('lib/cross-data.mjs'), C = await imp('lib/couverture.mjs');
  const jHive = (bees) => ({ id: 'minecraft:beehive', data: { id: '"minecraft:beehive"', bees: JSON.stringify(bees.map(([t, n, nom]) => ({ min_ticks_in_hive: 600, ticks_in_hive: 600 - t, entity_data: { HasNectar: n, CustomName: nom } }))) }, sem: {} });
  jHive.sem = null; const fj = (bees) => { const x = jHive(bees); x.sem = x.data; return x; };
  const bHive = (bees) => { const occ = JSON.stringify(bees.map(([t, n, nom]) => ({ ActorIdentifier: 'minecraft:bee<>', TicksLeftToStay: t, SaveData: { HasNectar: n, CustomName: nom } }))); return { id: 'Beehive', data: { id: '"Beehive"', Occupants: occ }, sem: { id: '"Beehive"', Occupants: occ } }; };
  const a = [100, 1, 'A'], b = [200, 0, 'B'], s = fj([a, b]); const A = crossData('block_entity', 'java', s, bHive([a]), ['minecraft:beehive']), B = crossData('block_entity', 'java', s, bHive([b]), ['minecraft:beehive']);
  const jA = A.evidence.unites.j, jB = B.evidence.unites.j; assert.equal(new Set(jA).size, jA.length, 'aucune unité en double'); assert.deepEqual(jA.filter((x) => jB.includes(x)), ['bees:nombre']);
  const sc = (v) => new Map([['h|data|direct', { fam: 'block_entity.data', j: C.unitesDe(v).juges, n: C.unitesDe(v).non, u: v.evidence.unites }]]);
  for (const [x, y] of [[A, B], [B, A]]) { const c = C.comparabilite([sc(x), sc(y)])['block_entity.data']; assert.equal(c.demontree, false, 'avant : établie, 4 unités communes'); assert.equal(c.unitesCommunes, 1); }
  assert.equal(C.comparabilite([sc(A), sc(A)])['block_entity.data'].demontree, true, 'témoin : même sortie');
});
test('R115-03 / R116 C (T18, T02, T01, T04) : univers inconnu sans cardinal inventé ; hors intersection compté une fois ; intersections exactes inchangées', async () => {
  const U = await imp('lib/unites.mjs'), C = await imp('lib/couverture.mjs');
  const a = U.unites('cell', null, ['a']), b = U.unites('cell', null, ['b']);
  assert.deepEqual(U.comparerUnites([a, a]), { etat: 'identiques', communes: null, total: null }, 'avant : communes -1'); assert.deepEqual(U.comparerUnites([a, b]), { etat: 'differentes', communes: null, total: null });
  const c0 = C.comparabilite([new Map([['k', { fam: 'f', j: 1, n: 0, u: a }]]), new Map([['k', { fam: 'f', j: 1, n: 0, u: a }]])]).f; assert.equal(c0.demontree, true); assert.equal(c0.unitesCommunes, 0, 'aucun cardinal additionné'); assert.equal(c0.cardinalInconnu, 1);
  const x = { fam: 'terrain.states', j: 1, n: 0, u: U.unites('cell', 1) }, A = new Map([['a', x]]), B = new Map([['a', x], ['b', x]]);
  const hors = permutations([A, B, B]).map((p) => C.comparabilite(p)['terrain.states'].hors); assert.deepEqual([...new Set(hors)], [1], 'avant : 2 ou 1 selon l’ordre');
  let div = 0; for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const X = [0, 1, 2, 3, 4, 5].filter((k) => i & (1 << k)), Y = [0, 1, 2, 3, 4, 5].filter((k) => j & (1 << k)), g = U.comparerUnites([U.unites('u', 6, X), U.unites('u', 6, Y)]); if (g.communes !== 6 - new Set([...X, ...Y]).size || (g.etat === 'identiques') !== (i === j)) div++; }
  assert.equal(div, 0, 'T04 : 4 096 couples');
});
test('R115-07 / R116 C (T03, U09) : preuves de couverture — chaînes, négatifs, alias contraires, doublons, formes mêlées, perte sans écart refusés ; formes légitimes acceptées', async () => {
  const C = await imp('lib/couverture.mjs'), U = await imp('lib/unites.mjs'); const V = (status, evidence) => ({ evaluated: true, status, rule: 'r', evidence });
  for (const [nom, v] of Object.entries({ 'chaîne': V('PARTIAL', { judged: '12', not_judged: '3' }), 'négatif': V('PARTIAL', { judged: 10, non_juges: -2 }), 'alias contraires': V('PARTIAL', { compares: 10, non_juges: 2, not_judged: 0 }), 'écart en chaîne': V('PARTIAL', { judged: 5, wrong: '8' }), 'PASS sans unité, sans porteur': V('PASS', { judged: 0, sans_porteur_count: 1 }), 'FAIL sans écart': V('FAIL', { judged: 10, wrong_count: 0 }), 'PASS avec écarts listés': V('PASS', { judged: 1, wrong: [{ pos: 0 }] }), 'exclusions en double': V('PARTIAL', { judged: 1, wrong: 1, unites: U.unites('c', 2, ['a', 'a']) }), 'formes mêlées': V('PARTIAL', { judged: 1, wrong: 1, unites: { u: 'x', n: 1, j: ['a'] } }) })) assert.ok(C.incoherences(v).length, nom);
  for (const v of [V('PASS', { compares: 1, not_judged: 2, non_juges: [{ detail: 'a' }] }), V('PASS', { judged: 0 }), V('FAIL', { observed: 'chunk-missing' }), V('FAIL', { judged: 2, wrong: 1, sample: ['x'] }), V('NOT_APPLICABLE', { sans_porteur_count: 2 }), V('PARTIAL', { judged: 2, wrong: 1, unites: U.unites('c', 3, [9]) })]) assert.deepEqual(C.incoherences(v), [], JSON.stringify(v.evidence));
  assert.equal(U.comparerUnites([U.unites('c', 2, ['a', 'a']), U.unites('c', 2, ['a', 'a'])]).etat, 'non-identifiees', 'avant : 0 jugée mais 1 commune');
});
test('R115-07 / R116 C (Q01/U10) : voie historique — une notation courante amputée d’assertions est refusée même recomptée ; la notation complète passe le validateur', async () => {
  const V = await imp('lib/verif-notation.mjs'); const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-r116-table-')), d = 'probe_B01@1.0_b2j', fx = path.join(base, 'fx.jsonl.gz');
  const ids = ['B01@1.0/world/000001', 'B01@1.0/world/000002'], sujets = ids.map((id, k) => ({ id, family: 'world', locator: { key: `k${k}` }, expected: { value: String(k) }, aspects: { value: { direct: 'x', roundtrip: 'x' } } }));
  const texte = Buffer.from([{ world: 'B01@1.0', source_edition: 'bedrock', java_reference: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' } }, ...sujets].map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(fx, zlib.gzipSync(texte));
  const ligne = (id) => ({ id, family: 'world', aspects: { value: { direct: { evaluated: true, status: 'PASS', rule: 'x' }, behavior: { evaluated: false, status: null, reason: 'n' }, roundtrip: { evaluated: true, status: 'PASS', rule: 'x' } } } });
  const cellule = (garde) => { const dest = path.join(base, `c${garde}`, 'local', d); fs.mkdirSync(dest, { recursive: true }); const rows = ids.slice(0, garde).map(ligne), data = zlib.gzipSync(rows.map((x) => JSON.stringify(x)).join('\n') + '\n'), rc = V.recompter(rows);
    fs.writeFileSync(path.join(dest, 'results.jsonl.gz'), data); fs.writeFileSync(path.join(dest, 'summary.json'), JSON.stringify({ world: 'B01@1.0', converter: 'local', direct_run: d, roundtrip_run: `${d}2b`, families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(data), subjects: rows.length }, fixtures: { file: path.relative(REPO, fx).replace(/\\/g, '/'), file_sha256: sha(fs.readFileSync(fx)), content_sha256: sha(texte) }, grading: { mode: 'dev' }, editions_detectees: { direct: 'java', roundtrip: 'bedrock' }, java_oracle: { authenticated: true, problems: [], reports: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c' }, game: { jar_sha256: 'j', classpath_sha256: 'p', library_problems: [], environnement: 'e' }, mondes_normalises: { direct: 'e' } }, couverture_interne: rc.couverture, summary: Object.entries(rc.compteurs).map(([k, v]) => { const [family, aspect, level] = k.split('|'); const { not_evaluated, ...counts } = v; return { family, aspect, level, counts, not_evaluated }; }) }));
    return { dir: dest, racine: path.join(base, `c${garde}`) }; };
  const plein = cellule(2), ampute = cellule(1); assert.deepEqual(V.verifierNotation(plein.dir, { racine: REPO }).problemes, [], 'témoin complet'); assert.ok(V.verifierNotation(ampute.dir, { racine: REPO }).problemes.some((p) => /1 sujet\(s\) du registre sans résultat/.test(p)));
  const table = (c) => spawnSync(process.execPath, [path.join(REPO, 'tools', 'results', 'table-v13.mjs'), '--dev', '--dir', c.racine, '--worlds', 'B01@1.0', '--builds', 'Witness=local/probe_'], { cwd: REPO, encoding: 'utf8' });
  const ta = table(ampute); assert.equal(ta.status, 1); assert.match(ta.stderr, /notation courante refusée par le validateur commun — 1 sujet\(s\) du registre sans résultat/, 'avant : code 0, toutes les colonnes d’intégrité vraies');
  assert.doesNotMatch(table(plein).stderr, /notation courante refusée/, 'témoin : le validateur commun ne refuse pas la cellule complète');
  fs.rmSync(base, { recursive: true, force: true });
});

// ═══════════════ D — syntaxe → équivalence (R115-14) ═══════════════
test('R115-14 / R116 D (T13, T16) : valeurs d’options de sélecteur — types et bornes Java, types Bedrock ; invalide jamais transposable, jusqu’au verdict', async () => {
  const { analyserCommande } = await imp('lib/commandes.mjs'); const e = (ed, t) => analyserCommande(ed, t);
  for (const [ed, t] of [['java', 'scoreboard players set @a[limit=banana] o 5'], ['java', 'scoreboard players set @a[limit=0] o 5'], ['java', 'scoreboard players set @a[x=banana] o 5'], ['java', 'kill @a[distance=banana]'], ['java', 'kill @a[distance=-1]'], ['java', 'kill @a[scores={o=x}]'], ['bedrock', 'scoreboard players set @a[c=banana] o 5'], ['bedrock', 'kill @a[r=banana]'], ['bedrock', 'kill @a[rm=banana]']]) { assert.equal(e(ed, t).syntaxe, 'invalide', `${ed} ${t}`); assert.notEqual(e(ed, t).etat, 'transposable'); }
  for (const [ed, t] of [['java', 'kill @a[limit=1]'], ['java', 'kill @a[distance=..5]'], ['java', 'kill @a[scores={o=1..}]'], ['java', 'kill @a[tag=!y]'], ['bedrock', 'kill @a[c=1]'], ['bedrock', 'kill @a[r=5,x=~,y=~1]'], ['bedrock', 'kill @e[type=!pig]']]) assert.equal(e(ed, t).etat, 'transposable', `${ed} ${t}`);
  const cmd = async (text) => { const bb = bedrockWorld({ blockEntities: [T.c({ id: T.str('CommandBlock'), x: T.i(0), y: T.i(64), z: T.i(0), Command: T.str(text), auto: T.b(0), TrackOutput: T.b(1), Version: T.i(38) })] }), jj = javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:command_block'), x: T.i(0), y: T.i(64), z: T.i(0), Command: T.str(''), auto: T.b(0), TrackOutput: T.b(1) })] }); return (await run('block_entity', { source: bb, sourceEdition: 'bedrock', direct: view('java', jj) })).find((x) => x.subject.aspects.command).res.command.direct; };
  assert.equal(ne(await cmd('scoreboard players set @a[c=1] o 5')), 'FAIL', 'témoin : commande valide effacée'); assert.equal(ne(await cmd('scoreboard players set @a[c=banana] o 5')), 'NE', 'T16 : avant FAIL « équivalent officiel »');
});

// ═══════════════ E — métrologie et campagnes (R115-06, R115-17, R115-18) ═══════════════
test('R115-06 / R116 E (T06) : point visé non jugé au témoin = jamais une détection ; témoin connu au point = détection gardée', async () => {
  const J = await imp('banc-mutations/justesse.mjs'), U = await imp('lib/unites.mjs'); const cible = { pos: [0, 16, 0], sous_chunk: [0, 1, 0] };
  const inconnuS1 = { evaluated: false, status: null, reason: 'target-subchunk-format-not-decoded-by-reader', evidence: { judged: 4096, not_judged: 4096, unites: U.unites('cellules-source', 8192, Array.from({ length: 4096 }, (_, i) => 65 * 4096 + i)) } };
  const connu = { evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 8192, wrong: 0, unites: U.unites('cellules-source', 8192) } }, perdu = { evaluated: true, status: 'FAIL', rule: 'r', evidence: { observed: 'chunk-missing', judged: 8192, unites: U.unites('cellules-source', 8192) } };
  assert.equal(J.changementAuPoint(inconnuS1, perdu, cible), null, 'avant : true'); assert.equal(J.changementAuPoint(connu, perdu, cible), true, 'témoin');
  assert.equal(J.changementAuPoint(inconnuS1, perdu, { sous_chunk: [0, 0, 0] }), true, 'section 0 jugée au témoin');
  assert.equal(J.changementAuPoint({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 10, not_judged: 3 } }, perdu, { pos: [1, 2, 3] }), null, 'sans identité d’unités, une inconnue au témoin empêche toute conclusion');
  const t = 's|blocks|roundtrip', d = J.comparer(new Map([[t, inconnuS1]]), new Map([[t, perdu]]), ['roundtrip'], new Set(['s']), new Set(['s']), new Set(['blocks']), (id, v, p) => J.auPoint(J.changementAuPoint(p, v, cible)), ['roundtrip']);
  assert.deepEqual([d.detect.length, d.indeterminees.length], [0, 1]);
});
test('R115-17 / R116 E (T07, T08) : neutralité — écart déplacé, gravité par clé changée, preuve tronquée refusés ; même écart au même endroit accepté', async () => {
  const J = await imp('banc-mutations/justesse.mjs'); const P = (e) => ({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: e }), M = (v) => new Map([['s|x|direct', v]]);
  const ici = P({ judged: 10, wrong: 1, sample: ['0 64 0 stone -> dirt'], sample_complet: true }), la = P({ judged: 10, wrong: 1, sample: ['9 64 0 stone -> dirt'], sample_complet: true });
  assert.ok(J.neutralite(M(ici), M(la), ['direct']).length, 'T07 : avant []'); assert.deepEqual(J.neutralite(M(ici), M(P({ ...ici.evidence })), ['direct']), [], 'même écart, même endroit');
  assert.ok(J.neutralite(M(P({ judged: 3, differing_count: 2, differing_keys: ['attributes', 'Tags'], key_detail: { attributes: 'MINOR' } })), M(P({ judged: 3, differing_count: 2, differing_keys: ['attributes', 'Tags'], key_detail: {} })), ['direct']).length, 'T08 : avant []');
  assert.ok(J.neutralite(M(P({ judged: 10, wrong: 7, sample: ['1 1 1 a'] })), M(P({ judged: 10, wrong: 7, sample: ['2 2 2 a'] })), ['direct']).length, 'preuve tronquée : neutralité non démontrable');
});
test('R115-18 / R116 E (T09, T14) : reprise et lots — chaque ligne authentifiée, conformité recalculée, code de sortie confronté ; référence liant exécuteur et témoins', async () => {
  const B = await imp('banc-mutations/campagne.mjs'); const m = { id: 'a', attendu: 'detectee', appliquer: () => 1 }, refs = { verificateur: 'v' };
  const old = B.manifeste({ mutations: [m], toutes: [m], references: refs }), now = B.manifeste({ mutations: [m], toutes: [m], references: refs });
  const ligne = (o = {}) => ({ id: 'a', attendu: 'detectee', obtenu: 'detectee', detections: 1, detectees: [{ cle: 's|x|direct', nature: 'perte', lieu: 'cible' }], cibles_visees: ['s'], conforme: true, campagne: old.id, definition: B.empreinteMutation(m), verificateur: 'v', ...o }); // (R117) une détection se prouve par son compteur ; (R118, R115-18) et par sa liste énumérée
  assert.deepEqual(B.reprendre(now, old, [ligne()], ['a']).problemes, [], 'témoin : reprise valide');
  for (const [nom, o] of Object.entries({ 'autre campagne': { campagne: 'x' }, 'autre définition': { definition: 'x' }, 'autre vérificateur': { verificateur: 'w' }, 'contradictoire': { obtenu: 'invisible' } })) assert.ok(B.reprendre(now, old, [ligne(o)], ['a']).problemes.length, `reprise ${nom} (T09 : avant acceptée)`);
  const lot = (code, o) => B.reunir(now, [{ ids: ['a'], code, signal: null, resultats: [ligne({ campagne: now.id, ...o })] }]);
  assert.equal(lot(0, {}).bilan.qualifiee, true); assert.equal(lot(1, {}).bilan.execution, false, 'code 1 sans non-conformité'); assert.equal(lot(1, { obtenu: 'invisible', conforme: true }).bilan.qualifiee, false, 'T09 : avant qualifiée');
  assert.equal(lot(1, { obtenu: 'invisible', conforme: false }).bilan.execution, true, 'code 1 légitime : exécuté, non conforme'); assert.equal(lot(0, { obtenu: 'invisible', conforme: false }).bilan.execution, false, 'code 0 avec non-conformité');
  const src = fs.readFileSync(path.join(REPO, 'tools', 'banc-mutations', 'banc-parallele.mjs'), 'utf8'); assert.match(src, /executeur, temoins \}/, 'T14 : la référence de campagne lie exécuteur et sorties témoins');
});

// ═══════════════ F — attestation → porte (R115-10) ═══════════════
test('R115-10 / R116 F (T11, P1-13 adaptée) : éditions attendues tirées du manifeste des mondes ; jambe Java sans preuve de normalisation refusée', { skip: fs.existsSync(path.join(REPO, 'reports', 'freeze', 'FREEZE-r114.json')) ? false : 'gel r114 absent' }, async () => {
  const V = await imp('lib/verif-notation.mjs'); const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, f))).digest('hex');
  const file = 'reports/freeze/FREEZE-r114.json', of = 'reports/freeze/OUTPUTS-r114-chunker-1.21.0.sha256';
  const g = JSON.parse(fs.readFileSync(path.join(REPO, file))), fx = g.fixtures.find((x) => x.world === 'B01@1.0'), h = (id) => g.sorties['chunker-1.21.0'].find((x) => x.run === id).sha256;
  const base = { world: fx.world, direct_run: 'B01_aller', roundtrip_run: 'B01_retour', direct_output_sha256: h('B01_aller'), roundtrip_output_sha256: h('B01_retour'), families: 'toutes', fixtures: { content_sha256: fx.content_sha256 }, scorer: { files: g.verificateur.fichiers }, ruleset: { fingerprint: g.regles.fingerprint }, grading: { mode: 'official', freeze: [{ file, sha256: sha(file) }], fixtures_content_expected: fx.content_sha256, java_game_expected: g.references.java_game, outputs: [{ file: of, sha256: sha(of) }] }, editions_detectees: { direct: 'java', roundtrip: 'bedrock' } };
  const nominal = { authenticated: true, problems: [], game: { ...g.references.java_game, library_problems: [], environnement: 'env' }, reports: g.references.java_reports, mondes_normalises: { direct: 'env' } };
  const ch = (o, x = {}) => V.verifierRattachement({ ...base, ...x, java_oracle: o }, { convertisseur: 'chunker-1.21.0' });
  assert.deepEqual(ch(nominal), [], 'témoin complet accepté');
  assert.ok(ch({ ...nominal, mondes_normalises: {} }, { editions_detectees: undefined }).some((p) => /édition direct observée non déclarée, attendue java/.test(p)), 'avant : accepté');
  assert.ok(ch({ ...nominal, mondes_normalises: {} }, { editions_detectees: { direct: 'bedrock', roundtrip: 'bedrock' } }).some((p) => /monde direct normalisé par un autre environnement/.test(p)), 'avant : accepté');
  assert.ok(ch({ ...nominal, mondes_normalises: {} }, { editions_detectees: { direct: 'bedrock', roundtrip: 'bedrock' } }).some((p) => /édition direct observée bedrock, attendue java/.test(p)));
  assert.ok(ch({ authenticated: true, problems: [] }).length, 'P1-13 : oracle observé absent'); assert.ok(ch({ ...nominal, game: { ...nominal.game, jar_sha256: 'x' } }).length, 'P1-13 : jar contraire');
});
