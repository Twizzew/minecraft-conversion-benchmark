// Mission R115, lots 2 à 4 — CONTRATS d'identité (R115-05, 11, 12), de preuve et de couverture (R115-02, 03, 04, 07, 08) et de sémantique (R115-14, 15, 16).
// Attendus écrits d'après le rapport ; les chaînes réelles sont exercées : lecteurs, familles, validateur de couverture, comparabilité, tri par gravité.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { T, ARBRE_COMMANDES, bedrockWorld, javaWorld, view, run, bItem, jItem } from './helpers.mjs';
import { dossierTemporaire, OW, sectionJ, chunkJ, mondeJava, mondeBedrock, sousChunk, sujetsDe, vue, noter, court } from './mondes-r115.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
/** Classe donnée par le VRAI rapport d'impact (impact-report.mjs) à une perte de données d'entité, notation authentifiée sur disque. */
async function trier(evidence) {
  const dir = dossierTemporaire('mccb-impact-'), sha = (b) => crypto.createHash('sha256').update(b).digest('hex'), id = 'B01@1.0/entity/000001', fx = path.join(dir, 'fx.jsonl.gz'), ref = { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c', jar_sha256: 'j', classpath_sha256: 'p' };
  const texte = Buffer.from([{ world: 'B01@1.0', source_edition: 'bedrock', java_reference: ref }, { id, family: 'entity', locator: { dim: OW, pos: [0, 0, 0] }, expected: { id: 'minecraft:cow', data: {} }, aspects: { data: { direct: 'x', roundtrip: 'x' } } }].map((x) => JSON.stringify(x)).join('\n') + '\n'); fs.writeFileSync(fx, zlib.gzipSync(texte));
  const ne = { evaluated: false, status: null, reason: 'n' }, row = { id, family: 'entity', aspects: { data: { direct: ne, behavior: ne, roundtrip: { evaluated: true, status: 'PARTIAL', rule: 'x', evidence } } } }, res = zlib.gzipSync(JSON.stringify(row) + '\n'); fs.writeFileSync(path.join(dir, 'results.jsonl.gz'), res);
  const { recompter } = await import('../../lib/verif-notation.mjs'), { compteurs, couverture } = recompter([row]); const n = ({ not_evaluated, ...counts }) => ({ counts, not_evaluated });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ world: 'B01@1.0', converter: 'x', direct_run: 'a', roundtrip_run: 'b', families: 'toutes', results_file: { file: 'results.jsonl.gz', sha256: sha(res), subjects: 1 }, fixtures: { file: path.relative(REPO, fx).replace(/\\/g, '/'), file_sha256: sha(fs.readFileSync(fx)), content_sha256: sha(texte) }, grading: { mode: 'dev' }, editions_detectees: { direct: 'java', roundtrip: 'bedrock' },
    java_oracle: { authenticated: true, problems: [], reports: { blocks_json_sha256: 'b', registries_json_sha256: 'r', commands_json_sha256: 'c' }, game: { jar_sha256: 'j', classpath_sha256: 'p', library_problems: [], environnement: 'e' }, mondes_normalises: { direct: 'e' } }, couverture_interne: couverture, summary: Object.entries(compteurs).map(([k, c]) => { const [family, aspect, level] = k.split('|'); return { family, aspect, level, ...n(c) }; }) }));
  const p = spawnSync(process.execPath, [path.join(REPO, 'tools', 'results', 'impact-report.mjs'), dir, '--json', path.join(dir, 'i.json')], { encoding: 'utf8' }); assert.equal(p.status, 0, p.stderr); const l = JSON.parse(fs.readFileSync(path.join(dir, 'i.json'), 'utf8')).levels.roundtrip; return Object.keys(l).find((c) => l[c].count);
}
const permutations = (l) => (l.length <= 1 ? [l] : l.flatMap((x, i) => permutations([...l.slice(0, i), ...l.slice(i + 1)]).map((p) => [x, ...p])));
const unique = (l) => new Set(l.map((x) => JSON.stringify(x))).size;

// ═══════════════ Lot 2 — correspondances ═══════════════
const TABLE = (paires, src = ['1', '2'], dst = ['7', '8']) => { const z = { scale: 0, x: 0, z: 0, dim: OW }; return { src: new Map(src.map((k) => [k, { ...z, img: k }])), dst: new Map(dst.map((k) => [k, { ...z }])), paires: new Map(Object.entries(paires).map(([a, b]) => [a, { cible: { id: b }, ecart: 0 }])) }; };
test('R115-05 offres : permutation et cartes renumérotées sans effet ; échange réellement modifié vu', async () => {
  const { verdictEchanges } = await import('../../families/entity.mjs');
  const o = (n) => ({ buy: { id: 'minecraft:emerald', count: 5 }, sell: { id: 'minecraft:filled_map', count: 1, components: { 'minecraft:map_id': n } }, maxUses: 4 });
  const monde = (l) => ({ sem: { Offers: JSON.stringify({ Recipes: l }) } }), cartes = { ...TABLE({ 1: '8', 2: '7' }) };
  const juger = (l, t = cartes) => verdictEchanges('trade_details', 'java', monde([o(1), o(2)]), { sem: { Offers: JSON.stringify({ Recipes: l }) } }, 'direct', t);
  const ob = (u) => ({ buyA: { Name: 'minecraft:emerald', Count: 5 }, sell: { Name: 'minecraft:filled_map', Count: 1, tag: { map_uuid: u } }, maxUses: 4 });
  const vs = permutations([ob(7), ob(8)]).map((l) => juger(l)); assert.equal(unique(vs.map((v) => [v.status, v.evidence?.ecarts_count ?? 0, v.evidence?.judged])), 1, JSON.stringify(vs)); assert.equal(vs[0].status, 'PASS', JSON.stringify(vs[0]));
  const faux = permutations([ob(7), ob(7)]).map((l) => juger(l)); for (const v of faux) assert.equal(v.evidence.ecarts_count, 1, 'deux offres pointées vers la même carte : UN écart, toujours');
  assert.equal(juger([ob(8)]).evidence.ecarts_count ?? 0, 0, 'offre perdue : jugée par `trades`, pas ici');
});
test('R115-05 : objets échangés dans un sac, dans tous les ordres ; contradictions de score sans effet d’ordre', async () => {
  const { comparerDetail } = await import('../../lib/details-objet.mjs'), { effectifs } = await import('../../families/scoreboard.mjs'), { affectationCanonique } = await import('../../lib/appariement.mjs');
  const pile = (n) => ({ id: 'minecraft:filled_map', count: 1, details: { 'minecraft:map_id': `carte:${n}` } }), cartes = TABLE({ 1: '8', 2: '7' });
  assert.deepEqual(permutations([pile(7), pile(8)]).map((g) => comparerDetail('java', 'minecraft:bundle_contents', [pile(1), pile(2)], g, cartes).ok), [true, true]);
  assert.deepEqual(permutations([pile(7), pile(7)]).map((g) => comparerDetail('java', 'minecraft:bundle_contents', [pile(1), pile(2)], g, cartes).ok), [false, false], 'deux cartes distinctes → une seule');
  const l = [3, 9, 3, 5].map((v) => ({ objective: 'o', holder: 'h', kind: 'fake', value: v })); assert.equal(unique(permutations(l).map((x) => effectifs('bedrock', x).lignes)), 1);
  // à coûts égaux, la paire ne dépend pas de l'ordre de lecture
  const A = ['a', 'b', 'c'], B = ['x', 'y', 'z']; assert.equal(unique(permutations(A).flatMap((a) => permutations(B).map((b) => [...affectationCanonique(a, b, String, String, () => 1)].map(([i, j]) => a[i] + b[j]).sort()))), 1);
});
test('R115-05 (L02) : 250 entités liées = affectation exacte ; 251 = approximation VISIBLE jusqu’aux compteurs', async () => {
  const { match } = await import('../../families/entity.mjs'), { noterCouverture } = await import('../../lib/couverture.mjs');
  const groupe = (n) => { const s = [], t = []; for (let i = 0; i < n; i++) { s.push({ id: `s${i}`, locator: { dim: OW, pos: [i * 0.7, 64, 0] }, expected: { id: 'minecraft:pig', targets: ['minecraft:pig'], data: {} } }); t.push({ dim: OW, facts: { id: 'minecraft:pig', pos: [i * 0.7 + 0.1, 64, 0], data: {} } }); } return match(s, t, 'direct', 'java'); };
  assert.equal(groupe(250).approches, 0); const m = groupe(251); assert.ok(m.approches > 0); assert.ok(m.approchees?.size > 0, 'les sujets concernés sont nommés');
  const c = {}; noterCouverture(c, 'entity', 'position', 'direct', { evaluated: true, status: 'PASS', evidence: { appariement_approche: true } }); assert.equal(c['entity.position.direct'].sujets_appariement_approche, 1);
});
const joueurJ = (o = {}) => ({ Pos: T.ld([0, 64, 0]), Dimension: T.str(OW), playerGameType: T.i(0), Inventory: T.lc([]), ...o });
const U = (n) => `00000000-0000-0000-0000-00000000000${n}`, P = (n) => `playerdata/${U(n)}.dat`;
test('R115-11 joueurs : deux joueurs de la source ne gagnent pas le même joueur de la sortie — verdicts et nombre d’appariés', async () => {
  const { apparierJoueurs } = await import('../../families/player.mjs');
  const s = (k, host, pos) => ({ locator: { key: k, host }, expected: { dim: OW, pos, inventory: [], ender: [], armor: [] } }), p = (k, host, pos) => ({ key: k, host, dim: OW, pos, inventory: [], ender: [], armor: [] });
  for (const level of ['direct', 'roundtrip']) for (const sujets of permutations([s('a', true, [0, 64, 0]), s('b', false, [0, 64, 0])])) {
    const d = { _players: [p('~local_player', true, [0, 64, 0])] }; apparierJoueurs(d, sujets, level, 'java'); assert.equal(d._joueursApparies.size, 1, `${level} : un seul joueur apparié`); assert.ok(d._joueursApparies.has('a'), 'l’hôte de la source, quel que soit l’ordre');
  }
  // retour : le joueur « b » revient comme hôte (même identifiant, preuve) ; l'hôte « a » de la source, disparu, ne le prend pas aussi
  const d = { _players: [p('b', true, [0, 64, 0])] }; apparierJoueurs(d, [s('a', true, [0, 64, 0]), s('b', false, [0, 64, 0])], 'roundtrip', 'bedrock'); assert.deepEqual([...d._joueursApparies.keys()], ['b']);
  // chaîne réelle : deux joueurs Java superposés → un seul joueur gardé au retour
  const source = await mondeJava({ dat: { [P(1)]: joueurJ(), [P(2)]: joueurJ() } }), sujets = await sujetsDe('player', 'java', source);
  const r = await noter('player', sujets, { source: { edition: 'java', world: source }, retour: await vue('java', await mondeJava({ dat: { [P(1)]: joueurJ() } })) });
  assert.deepEqual(r.filter((x) => !x.s.locator.ajouts).map((x) => court(x.res.position.roundtrip)).sort(), ['FAIL', 'PASS']);
});
test('R115-11 cartes : deux cartes distinctes → une seule n’est pas conforme ; la même carte citée plusieurs fois l’est', async () => {
  const { ecartCarte } = await import('../../lib/cartes.mjs');
  const t = TABLE({ 1: '7', 2: '8' }); t.paires.get('2').equivalentes = ['7', '8']; t.paires.get('1').equivalentes = ['7', '8'];
  assert.equal(ecartCarte(t, 'carte:1', 'carte:7'), null); assert.equal(ecartCarte(t, 'carte:1', 'carte:7'), null, 'témoin : référence répétée');
  assert.equal(ecartCarte(t, 'carte:2', 'carte:7')?.nonJuge, 'ambiguous-map-association', 'images jumelles : jamais « conforme » pour les deux (avant : null)');
  assert.match(String(ecartCarte(TABLE({ 1: '7', 2: '8' }), 'carte:2', 'carte:7')), /autre carte/, 'images distinctes : écart');
  // les mêmes tables servent à tous les inventaires : une référence juste dans l'un n'excuse pas une référence fausse dans l'autre
  const { verdictDetailsTenus } = await import('../../lib/details-objet.mjs'); const a = (n, slot) => ({ slot, id: 'minecraft:filled_map', count: 1, semx: JSON.stringify({ id: 'minecraft:filled_map', count: 1, components: { 'minecraft:map_id': n } }) }), g = (u, slot) => ({ slot, id: 'minecraft:filled_map', count: 1, semantic: JSON.stringify({ Name: 'minecraft:filled_map', Count: 1, tag: { map_uuid: u } }) });
  const c = TABLE({ 1: '7', 2: '8' }); assert.equal(verdictDetailsTenus('java', [a(1, 0), a(1, 1)], [g(7, 0), g(7, 1)], { cartes: c }).ecarts.length, 0); assert.equal(verdictDetailsTenus('java', [a(1, 0), a(2, 1)], [g(7, 0), g(7, 1)], { cartes: c }).ecarts.length, 1);
});
test('R115-12 : réapparition — ancrage ↔ ancrage, position ↔ position ; ce que la sortie ne stocke pas est dit', async () => {
  const { reapparition } = await import('../../families/player.mjs'); const st = (e, t, same, ed) => { const v = reapparition(e, t, same, ed, same ? 'roundtrip' : 'direct'); return v.evaluated ? `${v.status}${v.evidence?.minor_only ? ':mineur' : ''}` : 'NE'; };
  const L = [10, 64, 10], A = [11, 64, 10], M = [50, 64, 50];
  // aller B→J : la source a un lit (L) et une position effective voisine (A)
  const cas = { 'ancrage gardé': [{ spawn: A, spawn_block: L }, { spawn: L, spawn_block: null }, 'PASS'], 'ancrage déplacé': [{ spawn: A, spawn_block: L }, { spawn: null, spawn_block: M }, 'FAIL'], 'rien gardé': [{ spawn: A, spawn_block: L }, {}, 'FAIL'], 'position seule gardée, ancrage perdu': [{ spawn: A, spawn_block: L }, { spawn: A }, 'PARTIAL'], 'loin des deux': [{ spawn: A, spawn_block: L }, { spawn: M }, 'FAIL'],
    'sans ancrage, position gardée': [{ spawn: A }, { spawn: A }, 'PASS'], 'sans ancrage, position perdue': [{ spawn: A }, {}, 'FAIL'], 'position devenue ancrage : effet selon le bloc': [{ spawn: A }, { spawn_block: A }, 'NE'] };
  for (const [nom, [e, t, att]] of Object.entries(cas)) assert.equal(st(e, t, false, 'java'), att, nom);
  // retour Bedrock : chaque information seule
  const R = { identique: [{ spawn: A, spawn_block: L }, 'PASS'], 'position effective seule modifiée': [{ spawn: L, spawn_block: L }, 'FAIL:mineur'], 'ancrage seul modifié': [{ spawn: A, spawn_block: M }, 'FAIL'], 'ancrage perdu': [{ spawn: A }, 'FAIL'] };
  for (const [nom, [t, att]] of Object.entries(R)) assert.equal(st({ spawn: A, spawn_block: L }, t, true, 'bedrock'), att, `retour : ${nom}`);
  assert.equal(st({ spawn: A }, { spawn: A }, true, 'bedrock'), 'PASS', 'point natif sans ancrage'); assert.equal(st({ spawn: A }, { spawn: A, spawn_block: L }, true, 'bedrock'), 'FAIL', 'ancrage ajouté');
});

// ═══════════════ Lot 3 — preuves et couverture ═══════════════
const facts = (ed, o) => ({ id: o.id, sem: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])), data: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])) });
test('R115-02 : effets d’une créature — différence et inconnue indépendantes, seules ou ensemble, jusqu’aux compteurs', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs'), { incoherences, unitesDe } = await import('../../lib/couverture.mjs');
  const eff = (id) => ({ id, amplifier: 1, duration: 600 }), b = (Id) => ({ Id, Amplifier: 1, Duration: 600 }); const juger = (s, t) => { const v = crossData('entity', 'java', facts('java', { id: 'minecraft:zombie', active_effects: s }), facts('bedrock', { id: 'minecraft:zombie', definitions: ['+minecraft:zombie_adult'], ActiveEffects: t }), ['minecraft:zombie']); assert.deepEqual(incoherences(v), []); return [court(v), unitesDe(v).non, v.evidence?.differing_count ?? 0]; };
  const base = juger([eff('minecraft:speed')], [b(1)]); assert.equal(base[0], 'PASS');
  const inconnue = juger([eff('minecraft:speed')], [b(1), b(999)]); assert.deepEqual(inconnue, ['PASS', base[1] + 1, 0], 'effet de la sortie au numéro inconnu, seul : compté non jugé');
  const diff = juger([eff('minecraft:speed'), eff('minecraft:strength')], [b(1)]); assert.equal(diff[2], 1, 'différence seule'); assert.equal(diff[1], base[1]);
  const deux = juger([eff('minecraft:speed'), eff('minecraft:strength')], [b(1), b(999)]); assert.deepEqual([deux[2], deux[1]], [1, base[1] + 1], 'les deux : aucune ne masque l’autre');
});
test('R115-03 (X01) : terrain → notation → comparabilité — demi-chunks disjoints, identiques, superposés, univers différents', async () => {
  const { unitesDe, comparabilite, incoherences } = await import('../../lib/couverture.mjs'); const pierre = () => 'minecraft:stone', NON = Buffer.from([3]); // format de sous-chunk non décodé : volume non jugé
  const source = await mondeJava({ chunks: { [OW]: { '0,0': chunkJ([0, 1, 2].map((y) => sectionJ(y, pierre))) } } }); const sujets = await sujetsDe('terrain', 'java', source);
  const sortie = async (lus) => { const w = mondeBedrock({ chunks: { '0,0,0': Object.fromEntries([0, 1, 2].map((y) => [`47:${y}`, lus.includes(y) ? sousChunk(y, pierre) : NON])) } });
    const x = (await noter('terrain', sujets, { source: { edition: 'java', world: source }, direct: await vue('bedrock', w) })).find((y) => y.s.locator.chunk); for (const a of Object.values(x.res)) assert.deepEqual(incoherences(a.direct), []);
    const v = JSON.parse(JSON.stringify(x.res.blocks.direct)), u = unitesDe(v); return new Map([['t|blocks|direct', { fam: 'terrain.blocks', j: u.juges, n: u.non, u: v.evidence?.unites }]]); };
  const c = async (a, b) => comparabilite([await sortie(a), await sortie(b)])['terrain.blocks'];
  const id = await c([0, 1], [0, 1]); assert.equal(id.demontree, true); assert.match(id.etat, /^établie/); assert.equal(id.unitesCommunes, 8192);
  const dis = await c([0], [1]); assert.equal(dis.demontree, false); assert.equal(dis.disjointes, 1, 'mêmes cardinalités, ensembles disjoints — avant : « établie »'); assert.equal(dis.unitesCommunes, 0); assert.match(dis.etat, /AUCUNE unité commune/);
  const part = await c([0, 1], [1, 2]); assert.deepEqual([part.demontree, part.unitesCommunes], [false, 4096]);
  const { unites } = await import('../../lib/unites.mjs'); const e = (u, n, x) => new Map([['a|b|direct', { fam: 'f', j: 1, n: 0, u: unites(u, n, x) }]]);
  assert.match(comparabilite([e('x', 10, [1]), e('x', 12, [1])]).f.etat, /INDÉTERMINÉE/, 'univers différents'); assert.match(comparabilite([e('x', 10, null), e('x', 10, null)]).f.etat, /NON DÉMONTRÉE/);
});
test('R115-03 : identité exacte — mémoire, taille et temps sur un chunk entier troué au hasard', async () => {
  const { unites, comparerUnites, nombreJuge } = await import('../../lib/unites.mjs'); const N = 98304; let g = 7; const alea = () => (g = (g * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const x = Array.from({ length: N }, (_, i) => i).filter(() => alea() < 0.3), t0 = performance.now(); const a = unites('cellules', N, x), b = unites('cellules', N, x.slice(1)); const r = comparerUnites([a, b]), ms = performance.now() - t0;
  assert.equal(nombreJuge(a), N - x.length); assert.equal(r.etat, 'differentes'); assert.equal(r.communes, N - x.length, 'une seule cellule d’écart est vue'); assert.ok(JSON.stringify(a).length < 20000, `pire cas : ${JSON.stringify(a).length} octets`); assert.ok(ms < 1500, `${ms} ms`);
  assert.ok(JSON.stringify(unites('cellules', N, Array.from({ length: 4096 }, (_, i) => i + 8192))).length < 80, 'cas courant (sous-chunk entier) : quelques octets');
});
test('R115-04 : objets imbriqués — différence, inconnue et incompatibilité conservées à chaque profondeur et dans chaque porteur', async () => {
  const { ecartsDetails } = await import('../../lib/details-objet.mjs'), { cadreVerdict, verdictEchanges } = await import('../../families/entity.mjs'), { unitesDe, incoherences } = await import('../../lib/couverture.mjs');
  const dif = { id: 'minecraft:iron_sword', count: 1, components: { 'minecraft:custom_name': 'A' } }, inc = { id: 'minecraft:potion', count: 1, components: { 'minecraft:potion_contents': { potion: 'minecraft:water', custom_effects: [{ id: 'minecraft:speed' }] } } }, non = { id: 'minecraft:stone_pickaxe', count: 1, components: { 'minecraft:can_break': { predicates: [{ blocks: '#minecraft:logs' }] } } };
  const gB = [{ Name: 'minecraft:iron_sword', Count: 1, Damage: 0, tag: { display: { Name: 'Z' } } }, { Name: 'minecraft:potion', Count: 1, Damage: 0 }, { Name: 'minecraft:stone_pickaxe', Count: 1, Damage: 0, tag: { CanDestroy: ['minecraft:oak_log'] } }];
  const sacJ = (l) => ({ id: 'minecraft:bundle', count: 1, components: { 'minecraft:bundle_contents': l } }), sacB = (l) => ({ Name: 'minecraft:bundle', Count: 1, Damage: 0, tag: { storage_item_component_content: l } });
  const envelopper = (j, b, n) => { for (let i = 0; i < n; i++) { j = [sacJ(j)]; b = [sacB(b)]; } return [j, b]; };
  for (const profondeur of [1, 2, 3]) for (const ordre of permutations([0, 1, 2])) {
    const [[j], [b]] = envelopper([dif, inc, non], ordre.map((i) => gB[i]), profondeur); const r = ecartsDetails('java', j, b);
    assert.deepEqual([r.ecarts.length > 0, r.incompatibles.length, r.nonJuges.length], [true, 1, 1], `profondeur ${profondeur}, ordre ${ordre} — avant : la première différence effaçait les autres (${JSON.stringify(r).slice(0, 300)})`);
  }
  // quantité fausse ET inconnues : les deux
  const q = ecartsDetails('java', sacJ([{ ...non, count: 2 }]), sacB([gB[2]])); assert.deepEqual([q.ecarts.length, q.nonJuges.length], [1, 1]);
  const compte = (v) => { assert.deepEqual(incoherences(v), [], JSON.stringify(v)); const u = unitesDe(v); return [v.status, u.non, u.incompatibles]; };
  const cadre = cadreVerdict('java', { item: 'minecraft:bundle', count: 1, rotation: 0, details: (await import('../../lib/details-objet.mjs')).detailsDe('java', sacJ([dif, inc, non])) }, { item: 'minecraft:bundle', count: 1, rotation: 0, details: (await import('../../lib/details-objet.mjs')).detailsDe('bedrock', sacB(gB)) }, 'x'); assert.deepEqual(compte(cadre).slice(1), [1, 1], 'cadre'); assert.notEqual(cadre.status, 'PASS');
  const ech = verdictEchanges('trade_details', 'java', { sem: { Offers: JSON.stringify({ Recipes: [{ buy: { id: 'minecraft:emerald', count: 1 }, sell: sacJ([dif, inc, non]) }] }) } }, { sem: { Offers: JSON.stringify({ Recipes: [{ buyA: { Name: 'minecraft:emerald', Count: 1 }, sell: sacB(gB) }] }) } }, 'direct'); assert.deepEqual(compte(ech), ['FAIL', 1, 1], 'offre');
  const { verdictDetailsTenus, verdictDetails } = await import('../../lib/details-objet.mjs'); const tenu = verdictDetails([verdictDetailsTenus('java', [{ slot: 0, id: 'minecraft:bundle', count: 1, semx: JSON.stringify(sacJ([dif, inc, non])) }], [{ slot: 0, id: 'minecraft:bundle', count: 1, semantic: JSON.stringify(sacB(gB)) }])], 'x'); assert.deepEqual(compte(tenu), ['FAIL', 1, 1], 'joueur et créature');
});
test('R115-07 : le validateur refuse les couvertures incohérentes, dans tous les alias', async () => {
  const { incoherences } = await import('../../lib/couverture.mjs'), { unites } = await import('../../lib/unites.mjs'); const V = (status, evidence) => ({ evaluated: true, status, rule: 'x', evidence });
  for (const [nom, v] of Object.entries({ 'PASS avec 5 écarts': V('PASS', { judged: 10, wrong: 5 }), 'PASS sans unité jugée, 3 non jugées': V('PASS', { judged: 0, not_judged: 3 }), 'écarts > jugées (alias compares)': V('PARTIAL', { compares: 2, ecarts_count: 3 }), 'négatif': V('PARTIAL', { judged: 3, not_judged: -1 }), 'non entier': V('FAIL', { judged: 1.5 }), 'alias en désaccord': V('FAIL', { judged: 3, compared: 4 }), 'part > tout': V('FAIL', { covered: 5, of: 4 }), 'identité ≠ nombre': V('PARTIAL', { judged: 9, unites: unites('c', 10, [1, 2]) }) })) assert.ok(incoherences(v).length, nom);
  for (const v of [V('PASS', { judged: 10, wrong: 0 }), V('FAIL', { judged: 1, wrong: 1 }), V('PARTIAL', { judged: 8, wrong: 2, unites: unites('c', 10, [1, 2]) }), V('NOT_APPLICABLE', { sans_porteur_count: 2 })]) assert.deepEqual(incoherences(v), []);
});
test('R115-08 : propriété ajoutée — inconnue comptée, native constante neutre, fonctionnelle en écart, combinée à une perte certaine', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs'), { unitesDe } = await import('../../lib/couverture.mjs');
  const S = (o = {}) => facts('bedrock', { id: 'BrewingStand', CookTime: 5, ...o }), G = (o = {}) => facts('java', { id: 'minecraft:brewing_stand', BrewTime: 5, ...o }); const juger = (s, t) => { const v = crossData('block_entity', 'bedrock', s, t, ['BrewingStand', 'minecraft:brewing_stand']); return [v.evaluated ? v.status : 'NE', unitesDe(v).non || 0, v.evidence?.ajouts_non_etablis || []]; };
  const base = juger(S(), G()); assert.equal(base[0], 'PASS', JSON.stringify(base));
  const plus = juger(S(), G({ ProprieteInconnue: 1 })); assert.deepEqual([plus[0], plus[1] - base[1], plus[2]], ['PASS', 1, ['ProprieteInconnue']], 'avant : 0 non jugée');
  const deux = juger(S(), G({ BrewTime: 9, ProprieteInconnue: 1 })); assert.equal(deux[0], 'FAIL'); assert.equal(deux[1] - base[1], 1, 'perte certaine ET inconnue');
  assert.deepEqual(juger(S(), G({ ProprieteVide: {} }))[2], [], 'composé vide : rien d’ajouté');
});
test('R115-08 : ajouts inconnus dans la chaîne réelle — donnée sauvegardée, table de butin, clé d’un cavalier', async () => {
  // B→J : la sortie Java porte un fichier de données que la source n'avait pas → ni « rien d'ajouté », ni perte
  const src = mondeBedrock({ chunks: { '0,0,0': { '47:0': sousChunk(0, () => 'minecraft:stone') } }, nommes: { scoreboard: {} } }), suj = await sujetsDe('donnees', 'bedrock', src), dv = { DataVersion: T.i(4790) };
  const ajouts = async (dat) => (await noter('donnees', suj, { source: { edition: 'bedrock', world: src }, direct: await vue('java', await mondeJava({ dat })) })).find((x) => x.s.locator.key === '__ajouts__')?.res.record.direct;
  assert.equal(court(await ajouts({})), 'PASS'); const v = await ajouts({ 'data/inconnu_mod.dat': { data: T.c({ a: T.i(1) }), ...dv } }); assert.equal(court(v), 'NE', JSON.stringify(v)); assert.equal(v.evidence.not_judged, 1);
  // J→J : le même ajout au retour est vu par la famille `world`
  const j = await mondeJava({}), sj = await sujetsDe('world', 'java', j); const w = (await noter('world', sj, { source: { edition: 'java', world: j }, retour: await vue('java', await mondeJava({ dat: { 'data/inconnu_mod.dat': { data: T.c({ a: T.i(1) }), ...dv } } })) })).find((x) => x.s.locator.key === 'donnees_sauvegardees_ajoutees').res; assert.notEqual(court(Object.values(w)[0].roundtrip), 'PASS');
  const { crossData } = await import('../../lib/cross-data.mjs'); const cf = (o) => crossData('block_entity', 'java', facts('java', { id: 'minecraft:chest' }), facts('bedrock', { id: 'Chest', ...o }), ['minecraft:chest']);
  assert.deepEqual([court(cf({ LootTable: 'loot_tables/chests/simple_dungeon.json' })), cf({ LootTable: 'loot_tables/chests/simple_dungeon.json' }).evidence.differing_keys], ['FAIL', ['LootTable']], 'coffre ordinaire devenu coffre à butin');
  // cavalier : clé inconnue du jeu ajoutée au retour — recensée non jugée, jamais « identique » ni « technique » d'office
  const ent = (plus) => T.c({ id: T.str('minecraft:pig'), Pos: T.ld([8.5, 64, 8.5]), UUID: T.ia([0, 0, 0, 1]), Passengers: T.lc([T.c({ id: T.str('minecraft:zombie'), Pos: T.ld([8.5, 65, 8.5]), UUID: T.ia([0, 0, 0, 2]), ...plus })]) });
  const m = (plus) => mondeJava({ chunks: { [OW]: { '0,0': chunkJ([sectionJ(0, () => 'minecraft:stone')]) } }, entites: { [OW]: { '0,0': { type: 'compound', name: '', value: { DataVersion: T.i(4790), Position: T.ia([0, 0]), Entities: T.lc([ent(plus)]) } } } } });
  const e0 = await m({}), se = await sujetsDe('entity', 'java', e0); const rt = async (plus) => (await noter('entity', se, { source: { edition: 'java', world: e0 }, retour: await vue('java', await m(plus)) })).find((x) => x.s.expected.id === 'minecraft:pig').res.data.roundtrip;
  assert.equal(court(await rt({})), 'PASS'); const inc = await rt({ MccbCleInconnue: T.b(1) }); assert.equal(court(inc), 'NE', JSON.stringify(inc)); assert.match(JSON.stringify(inc), /Passengers\[0\]\.MccbCleInconnue/);
  assert.equal(court(await rt({ MccbCleInconnue: T.b(1), Silent: T.b(1) })), 'PARTIAL', 'avec un écart certain : les deux');
});

// ═══════════════ Lot 4 — sémantique ═══════════════
test('R115-14 : commandes invalides jamais transposables ; voisines valides et indécidables tenues à part', { skip: !ARBRE_COMMANDES }, async () => {
  const { analyserCommande } = await import('../../lib/commandes.mjs'); const e = (ed, t) => analyserCommande(ed, t).etat;
  const invalides = { java: ['setblock ~ ~ ~ minecraft:stone nimportequoi', 'tp @s 1 2', 'scoreboard players set @a o 3000000000', 'give @p minecraft:stone 0', 'gamemode nimporte @s', 'kill @zzz', 'execute as @a run', 'weather clear 1 2'], bedrock: ['tp @s 1 2', 'time set', 'scoreboard players set @a o abc', 'scoreboard players set @a o 3000000000', 'gamemode nimporte @s', 'kill @zzz', 'execute as @a run'] };
  const valides = { java: ['setblock ~ ~ ~ minecraft:stone', 'setblock ~ ~ ~ minecraft:stone replace', 'time set 5', 'time set noon', 'tp @s 1 2 3', 'scoreboard players set @a o 2147483647', 'give @p minecraft:stone 1', 'gamemode creative @s', 'kill @e[type=minecraft:pig]'], bedrock: ['tp @s 1 2 3', 'tp @s ~~~', 'time set 5', 'scoreboard players set @a o -2147483648', 'gamemode creative @s', 'kill @e[type=pig]'] };
  for (const [ed, l] of Object.entries(invalides)) for (const t of l) { assert.notEqual(e(ed, t), 'transposable', `${ed} : ${t}`); assert.equal(analyserCommande(ed, t).syntaxe, 'invalide', `${ed} : ${t} — dite invalide, pas seulement « non vérifiée »`); }
  assert.equal(e('java', 'time set abc'), 'indetermine', 'repère horaire inconnu : forme admise par la grammaire 26.3, existence non établie');
  for (const [ed, l] of Object.entries(valides)) for (const t of l) assert.equal(e(ed, t), 'transposable', `${ed} : ${t}`);
  // verdict final : une commande source invalide n'a pas d'équivalent à exiger — ni perte, ni conformité
  const { directAspect } = await import('../../families/block_entity.mjs'); const v = (t, g) => directAspect('command', 'CMD_UNCLASSIFIED', { command: { text: t } }, { facts: { command: { text: g }, command_version: 40 } }, { edition: 'bedrock' });
  for (const g of ['', 'setblock ~ ~ ~ stone nimportequoi']) assert.equal(court(v('setblock ~ ~ ~ minecraft:stone nimportequoi', g)), 'NE', `source invalide, sortie « ${g} »`); assert.equal(court(v('time set 5', '')), 'FAIL', 'témoin : commande valide effacée');
});
test('R115-15 : bloc porté par l’enderman — formes réelles des deux éditions, absent, juste, faux, illisible, état', async () => {
  const { crossData } = await import('../../lib/cross-data.mjs'); const J = (c) => facts('java', { id: 'minecraft:enderman', ...(c === undefined ? {} : { carriedBlockState: c }) }), B = (o) => facts('bedrock', { id: 'minecraft:enderman', ...o });
  const v = (edS, s, t) => { const x = crossData('entity', edS, s, t, ['minecraft:enderman']); if (!x) return 'rien'; const faux = (x.evidence?.differing_keys || []).includes('carriedBlockState'), inc = (x.evidence?.unproven_in_target || []).some((k) => /^carriedBlockState/.test(k)); return faux ? 'écart' : inc ? 'inconnu' : x.evaluated ? 'conforme' : 'NE'; };
  const herbe = { name: 'minecraft:grass_block', states: {}, version: 1 }, terre = { name: 'minecraft:dirt', states: {} }, main = (b) => ({ Mainhand: [{ Name: b.name, Count: 1, Block: b }] });
  for (const [nom, s] of Object.entries({ 'chaîne (J02, 26.x)': 'minecraft:grass_block', 'sans espace de noms': 'grass_block', 'composé { Name }': { Name: 'minecraft:grass_block', Properties: { snowy: 'false' } }, 'composé { id }': { id: 'minecraft:grass_block', properties: { snowy: 'false' } } })) {
    assert.equal(v('java', J(s), B({ carriedBlock: herbe })), 'conforme', `${nom} → carriedBlock (UMT J02, avant : écart)`); assert.equal(v('java', J(s), B(main(herbe))), 'conforme', `${nom} → main`);
    assert.equal(v('java', J(s), B({ carriedBlock: terre })), 'écart', `${nom} → autre bloc`); assert.equal(v('java', J(s), B({})), 'écart', `${nom} → rien`); assert.equal(v('bedrock', B({ carriedBlock: herbe }), J(s)), 'conforme', `B→J ${nom}`);
  }
  assert.equal(v('java', J(undefined), B({ carriedBlock: herbe })), 'écart', 'bloc ajouté'); assert.equal(v('java', J([1, 2]), B({ carriedBlock: herbe })), 'inconnu', 'encodage non reconnu : jamais deviné'); assert.equal(v('java', J('minecraft:grass_block'), B({ carriedBlock: { name: '' }, ...main(herbe) })), 'conforme', 'ancien champ vide, main remplie');
  assert.notEqual(v('java', J({ Name: 'minecraft:oak_log', Properties: { axis: 'x' } }), B({ carriedBlock: { name: 'minecraft:oak_log', states: { pillar_axis: 'y' } } })), 'conforme', 'bon bloc, mauvais état');
  // retour Java : UMT écrit `"minecraft:air"` pour un enderman qui ne porte rien (J02, entity/000329) — le jeu lit l'air comme « aucun bloc » (bytecode 26.3)
  const { keyDetail } = await import('../../lib/key-detail.mjs'), kd = (a, b) => keyDetail('carriedBlockState', a === undefined ? undefined : JSON.stringify(a), b === undefined ? undefined : JSON.stringify(b), 'java');
  assert.equal(kd(undefined, 'minecraft:air'), 'TECHNICAL', 'avant : écart'); assert.equal(kd('minecraft:grass_block', { Name: 'minecraft:grass_block' }), 'TECHNICAL', 'même bloc, autre forme');
  assert.equal(kd('minecraft:grass_block', 'minecraft:dirt'), null); assert.equal(kd(undefined, 'minecraft:dirt'), null, 'bloc ajouté'); assert.equal(kd('minecraft:grass_block', undefined), null, 'bloc perdu'); assert.equal(kd(undefined, [1]), null, 'encodage inconnu');
});
test('R115-16 : gravité — une dérogation n’excuse que SA différence, dans tous les ordres, jusqu’au tri', async () => {
  const { keyDetails } = await import('../../lib/key-detail.mjs'); const sem = (id, l) => ({ identifier: JSON.stringify(id), Attributes: JSON.stringify(l) }), classe = (a, b) => keyDetails(['Attributes'], sem('minecraft:cow', a), sem('minecraft:cow', b), 'bedrock').key_detail?.Attributes ?? 'TABLE';
  const bonus = [{ Name: 'RandomSpawnBonus', Amount: 0.03, Operation: 1 }], portee = (o = {}) => ({ Name: 'minecraft:follow_range', Base: 16, Current: 16.5, Max: 2048, Modifiers: bonus, ...o }), sante = (c = 10, o = {}) => ({ Name: 'minecraft:health', Base: 10, Current: c, Max: 10, ...o });
  const neutre = portee({ Current: 16, Modifiers: [] }), tous = (a, b) => [...new Set(permutations(a).flatMap((x) => permutations(b).map((y) => classe(x, y))))];
  assert.deepEqual(tous([portee(), sante()], [neutre, sante()]), ['MINOR'], 'bonus d’apparition perdu seul'); assert.deepEqual(tous([portee(), sante()], [portee(), sante(1)]), ['TABLE'], 'santé 10 → 1 seule');
  assert.deepEqual(tous([portee(), sante()], [neutre, sante(1)]), ['TABLE'], 'les deux : la perte grave reste — avant : MINOR'); assert.deepEqual(tous([portee(), sante()], [neutre, sante(10, { Max: 4 })]), ['TABLE'], 'santé maximale réduite');
  assert.equal(classe([portee({ Modifiers: [...bonus, { Name: 'epee', Amount: 4 }] })], [neutre]), 'TABLE', 'autre modificateur perdu avec le bonus'); assert.equal(classe([portee()], [portee()]), 'TECHNICAL');
  // abeille en ruche : groupe reposé par le jeu (neutre), nom, santé
  const ab = (o, g = ['+minecraft:bee']) => JSON.stringify([{ ActorIdentifier: 'minecraft:bee<>', TicksLeftToStay: 100, SaveData: { CustomName: 'Maya', definitions: g, ...o } }]), { keyDetail } = await import('../../lib/key-detail.mjs'), G = ['+minecraft:bee', '+find_hive'];
  assert.deepEqual([keyDetail('Occupants', ab({}, G), ab({}), 'bedrock'), keyDetail('Occupants', ab({}, G), ab({ CustomName: 'Willy' }), 'bedrock'), keyDetail('Occupants', ab({}), ab({ CustomName: 'Willy' }), 'bedrock')], ['MINOR', null, null]);
  // rapport d'impact réel : deux clés en écart — la dérogation de l'une n'abaisse pas l'autre
  const Cl = (a, b, plus = {}) => ({ differing_keys: ['Attributes', ...Object.keys(plus)], differing_count: 1 + Object.keys(plus).length, ...keyDetails(['Attributes'], sem('minecraft:cow', a), sem('minecraft:cow', b), 'bedrock') });
  assert.equal(await trier(Cl([portee(), sante()], [neutre, sante()])), 'MINOR'); assert.equal(await trier(Cl([portee(), sante()], [neutre, sante(1)])), 'MAJOR', 'avant : MINOR dans le rapport publié');
  assert.equal(await trier(Cl([portee(), sante()], [neutre, sante()], { CustomName: 1 })), 'MAJOR', 'dérogation et perte grave d’une autre clé');
});
test('R115-16 : attributs Java — valeur par défaut de l’espèce neutre, valeur personnalisée perdue grave, format ancien non lu par le jeu', async () => {
  const { keyDetails } = await import('../../lib/key-detail.mjs'); const D = JSON.parse(fs.readFileSync(path.join(REPO, 'docs', 'reference', 'java-attributs-defaut-26.3.v1.json'), 'utf8')).especes['minecraft:pig'];
  const sem = (l, k = 'attributes') => ({ id: JSON.stringify('minecraft:pig'), [k]: JSON.stringify(l) }), V = D['minecraft:movement_speed'] ?? D['movement_speed'], cl = (a, b) => keyDetails(['attributes'], sem(a), b, 'java').key_detail?.attributes ?? 'TABLE'; assert.ok(V > 0);
  assert.equal(cl([{ id: 'minecraft:movement_speed', base: V }], sem([])), 'TECHNICAL'); assert.equal(cl([{ id: 'minecraft:movement_speed', base: V * 2 }], sem([])), 'TABLE', 'avant : MINOR');
  assert.equal(cl([{ id: 'minecraft:movement_speed', base: V * 2 }], sem([{ Name: 'generic.movement_speed', Base: V * 2 }], 'Attributes')), 'TABLE', '`Attributes` n’est pas lu par 26.3 (LivingEntity.readAdditionalSaveData) — avant : conservé');
});
test('R115-16 : coffre double en miroir — la dérogation ne couvre que le décalage, pas un composant changé', async () => {
  const P = [10, 64, 10], Q = [11, 64, 10], coffre = (p, items, plus = {}) => T.c({ id: T.str('Chest'), x: T.i(p[0]), y: T.i(p[1]), z: T.i(p[2]), Items: T.lc(items), ...plus }), epee = (nom) => T.c({ Slot: T.b(0), Count: T.b(1), Damage: T.s(0), Name: T.str('minecraft:iron_sword'), tag: T.c({ display: T.c({ Name: T.str(nom) }) }) });
  const src = bedrockWorld({ blockEntities: [coffre(P, [epee('A')], { pairx: T.i(Q[0]), pairz: T.i(Q[2]), pairlead: T.b(1) }), coffre(Q, [bItem('minecraft:diamond', 2, 0)])] });
  const cj = (p, items) => T.c({ id: T.str('minecraft:chest'), x: T.i(p[0]), y: T.i(p[1]), z: T.i(p[2]), Items: T.lc(items) }), ej = (nom) => T.c({ Slot: T.b(0), id: T.str('minecraft:iron_sword'), count: T.i(1), components: T.c({ 'minecraft:custom_name': T.str(nom) }) });
  // coffre Java orienté au nord : la moitié `left` (P) est montrée SECONDE ; mêmes positions, mêmes contenus → moitiés montrées dans l'autre ordre
  const bloc = (type) => ({ name: 'minecraft:chest', props: { type, facing: 'north', waterlogged: 'false' } }), CAUSE = 'double-chest-halves-shown-in-other-order';
  const juger = async (nom) => { const x = (await run('item_stack', { source: src, sourceEdition: 'bedrock', direct: view('java', javaWorld({ blockEntities: [cj(P, [ej(nom)]), cj(Q, [jItem('minecraft:diamond', 2, 0)])], blocks: { [P.join()]: bloc('left'), [Q.join()]: bloc('right') } })) })).find((y) => y.subject.locator.pos.join() === P.join()).res; return [x.identity.direct, x['component:minecraft:custom_name'].direct]; };
  const [idA, nomA] = await juger('A'), [idZ, nomZ] = await juger('Z');
  assert.equal(idA.evidence?.cause, CAUSE); assert.equal(nomA.evidence?.cause, CAUSE, 'même nom : décalage seul'); assert.equal(idZ.evidence?.cause, CAUSE, 'l’objet, lui, n’est que décalé');
  assert.equal(nomZ.status, 'FAIL'); assert.equal(nomZ.evidence?.cause, undefined, 'nom changé sur la pile miroir : perte ordinaire — avant : excusée comme un décalage'); assert.equal(nomZ.evidence.observed, 'Z');
});
