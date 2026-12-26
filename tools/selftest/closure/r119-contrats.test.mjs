// Mission R119 — garanties communes encore ouvertes après le contre-audit R118 (MCCB_R118_contre_audit, sondes `nouvelles.mjs` et `gate-complement.mjs`).
// Les cas marqués « sonde » reprennent les ENTRÉES EXACTES des sondes originales de l'auditeur (mêmes mondes, mêmes valeurs, mêmes obligations) ; les autres
// sont des cas ANALOGUES (autres producteurs, autres représentations, autres catégories d'obligations), chacun avec un témoin positif et un témoin négatif.
// Chaque test commence par la cause qu'il ferme (tools/selftest/fautes-r119.mjs y réintroduit une faute par invariant).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { T } from './helpers.mjs';
import * as W from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const RAPPORTS = (await import('./helpers.mjs')).ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
const banc = async (f) => { const avant = process.env.MCCB_PREUVE_EXHAUSTIVE; process.env.MCCB_PREUVE_EXHAUSTIVE = '1'; try { return await f(); } finally { if (avant === undefined) delete process.env.MCCB_PREUVE_EXHAUSTIVE; else process.env.MCCB_PREUVE_EXHAUSTIVE = avant; } };

// ═══════════════ R115-17 — exhaustivité effective : valeurs des différences, pas seulement leurs noms (P0) ═══════════════
test('R115-17 / R119 (sondes R115-17-map-banner-values, player-persistent-values, player-stats-values) : deux pertes de même nom et de valeurs différentes ne sont jamais neutres ; la même perte inchangée l’est', { skip: RAPPORTS }, async () => banc(async () => {
  const J = await imp('banc-mutations/justesse.mjs'), D = await imp('families/donnees.mjs');
  const neutre = (a, b, k) => J.neutralite(new Map([[k, a]]), new Map([[k, b]]), ['roundtrip'], () => false, { attestation: true });
  // sonde : carte Java, pixels identiques, bannière source en x = 0, sorties x = 1 et x = 2
  const f = 'data/minecraft/maps/5.dat', carte = (x) => ({ DataVersion: T.i(4790), data: T.c({ scale: T.b(0), xCenter: T.i(0), zCenter: T.i(0), dimension: T.str(W.OW), colors: { type: 'byteArray', value: Array(16384).fill(20) }, banners: T.lc([T.c({ pos: { type: 'intArray', value: [x, 64, 0] }, color: T.str('red') })]) }) });
  const src = await W.mondeJava({ dat: { [f]: carte(0) } }), s = (await W.sujetsDe('donnees', 'java', src)).find((x) => x.expected.kind === 'carte');
  const vc = async (x) => { const dst = await W.mondeJava({ dat: { [f]: carte(x) } }), rt = await W.vue('java', dst); rt._donnees = { maps: await D.cartesCompletes('java', dst) }; return (await D.evaluate(s, { sourceEdition: 'java', direct: await W.vue('none', null), roundtrip: rt, _donneesSource: { world: src }, _donneesCartes: await D.cartesCompletes('java', src) })).record.roundtrip; };
  const c1 = await vc(1), c2 = await vc(2), c1b = await vc(1);
  assert.deepEqual([c1.status, c1.evidence.exhaustive, !!c1.evidence.valeurs], ['PARTIAL', true, true], 'perte de bannière attestée avec ses valeurs');
  assert.ok(neutre(c1, c2, 's|record|roundtrip').length, 'avant : bannière en x = 1 et x = 2 tenues pour la même perte (neutralité)');
  assert.deepEqual(neutre(c1, c1b, 's|record|roundtrip'), [], 'témoin positif : même perte, même preuve → neutre');
  // sonde : joueur, Score source 0, sorties 1 et 2
  const fp = 'players/data/00000000-0000-0000-0000-000000000001.dat', joueur = (x) => ({ DataVersion: T.i(4790), Score: T.i(x), Pos: { type: 'list', value: { type: 'double', value: [0, 64, 0] } }, Dimension: T.str(W.OW), playerGameType: T.i(0) });
  const srcJ = await W.mondeJava({ dat: { [fp]: joueur(0) } }), subJ = await W.sujetsDe('player', 'java', srcJ);
  const vp = async (x) => (await W.noter('player', subJ, { source: { edition: 'java', world: srcJ }, retour: await W.vue('java', await W.mondeJava({ dat: { [fp]: joueur(x) } })) })).find((z) => z.res.persistent)?.res.persistent.roundtrip;
  const p1 = await vp(1), p2 = await vp(2), p1b = await vp(1);
  assert.ok(neutre(p1, p2, 's|persistent|roundtrip').length, 'avant : Score 1 et Score 2 même preuve `differing_keys: ["Score"]`');
  assert.deepEqual(neutre(p1, p1b, 's|persistent|roundtrip'), [], 'témoin positif');
  // sonde : statistiques (compteur de sauts 0 → 1 / 2) — preuve résumée « N entrée(s), contenu différent »
  const uuid = '00000000-0000-0000-0000-000000000001', fs2 = `players/stats/${uuid}.json`, monde = (x) => W.mondeJava({ dat: { [`players/data/${uuid}.dat`]: { DataVersion: T.i(4790), Pos: { type: 'list', value: { type: 'double', value: [0, 64, 0] } }, Dimension: T.str(W.OW), playerGameType: T.i(0) }, [fs2]: Buffer.from(JSON.stringify({ stats: { 'minecraft:custom': { 'minecraft:jump': x } }, DataVersion: 4790 })) } });
  const srcS = await monde(0), subS = await W.sujetsDe('player', 'java', srcS);
  const vs = async (x) => (await W.noter('player', subS, { source: { edition: 'java', world: srcS }, retour: await W.vue('java', await monde(x)) })).find((z) => z.res.stats)?.res.stats.roundtrip;
  const s1 = await vs(1), s2 = await vs(2), s1b = await vs(1);
  assert.ok(neutre(s1, s2, 's|stats|roundtrip').length, 'avant : deux contenus différents, même résumé');
  assert.deepEqual(neutre(s1, s1b, 's|stats|roundtrip'), [], 'témoin positif');
}));

test('R115-17 / R119 (contrat transversal) : noms sans valeurs, résumés, échantillons incomplets ou de cardinalité fausse — jamais attestés ; valeurs complètes attestées, ordre indifférent', async () => banc(async () => {
  const P = await imp('lib/preuve.mjs'), S = await imp('lib/status.mjs'), J = await imp('banc-mutations/justesse.mjs');
  const att = (e, regle = 'x') => S.r('PARTIAL', regle, e).evidence.exhaustive;
  // sonde R115-17-sample-compteur-incoherent : un seul écart montré pour deux comptés
  assert.equal(att({ wrong: 2, sample: ['0 0 0 wrong'], sample_complet: true }), false, 'avant : attesté (cardinalité non vérifiée)');
  assert.equal(att({ wrong: 2, sample: ['0 0 0 a', '1 0 0 b'], sample_complet: true }), true, 'échantillon entier : attesté');
  assert.equal(att({ wrong: 3, sample: ['0 0 0 a'], sample_exhaustif: { n: 2, h: 'a'.repeat(64) } }), false, 'empreinte de moins d’éléments que le compteur');
  // chaque liste de NOMS dont la valeur cible n'est pas impliquée par le nom
  for (const k of ['differing_keys', 'changed', 'added', 'proprietes_differentes', 'packs_modifies', 'packs_ajoutes', 'ajoutes']) {
    assert.equal(att({ [k]: ['a', 'b'] }), false, `${k} sans valeurs : attesté`);
    assert.equal(att({ [k]: ['a', 'b'], ...P.valeursDe([['a', 0, 1], ['b', 0, 2]]) }), true, `${k} avec valeurs`);
    assert.equal(att({ [k]: ['a', 'b'], ...P.valeursDe([['a', 0, 1]]) }), false, `${k} : empreinte d'une seule valeur pour deux noms`);
  }
  assert.equal(att({ differing_keys: ['a'], differing_count: 1, valeurs: { n: 1, h: 'x' } }), false, 'empreinte mal formée');
  assert.equal(att({ lost: ['a'], perdues: ['b'] }), true, 'clés perdues : décrites par leur nom (valeur cible : absente)');
  // résumés : attestés seulement avec les valeurs
  assert.equal(att({ observed: '1 entrée(s), contenu différent', attendu: '1 entrée(s)' }, 'player.stats.roundtrip'), false, 'résumé sans valeurs');
  assert.equal(att({ observed: '1 entrée(s), contenu différent', attendu: '1 entrée(s)', ...P.valeursDe([['stats', 'a', 'b']]) }, 'player.stats.roundtrip'), true);
  assert.equal(att({ observed: 'reserved by another villager' }, 'donnees.village_poi.roundtrip.other-owner'), false);
  // empreinte : ordre indifférent, valeur discriminante, typée (entiers longs, tableaux typés), et nulle en notation publique
  const h = (l) => P.valeursDe(l).valeurs.h;
  assert.equal(h([['a', 0, 1], ['b', 0, 2]]), h([['b', 0, 2], ['a', 0, 1]]), 'mêmes différences réordonnées : même empreinte');
  assert.notEqual(h([['a', 0, 1]]), h([['a', 0, 2]]), 'autre valeur observée');
  assert.notEqual(h([['a', 0, 1]]), h([['b', 0, 1]]), 'autre emplacement');
  assert.notEqual(h([['a', 0, 1n]]), h([['a', 0, 2n]]), 'entiers longs');
  assert.notEqual(h([['a', 0, new Int32Array([1, 2])]]), h([['a', 0, new Int32Array([1, 3])]]), 'tableaux typés');
  const cyc = {}; cyc.moi = cyc; assert.deepEqual(P.valeursDe([['a', 0, cyc]]), {}, 'valeur non sérialisable : aucune empreinte (jamais attestée)');
  delete process.env.MCCB_PREUVE_EXHAUSTIVE; assert.deepEqual(P.valeursDe([['a', 0, 1]]), {}, 'notation publique : preuve inchangée'); process.env.MCCB_PREUVE_EXHAUSTIVE = '1';
  // consommateur : l'attestation se rejuge (règle comprise)
  assert.equal(J.exhaustive({ evaluated: true, status: 'FAIL', rule: 'player.stats.roundtrip', evidence: { observed: 'x', exhaustive: true } }, { attestation: true }), false, 'résumé attesté d’office : refusé par le consommateur');
  assert.equal(J.exhaustive({ evaluated: true, status: 'PARTIAL', rule: 'x', evidence: { differing_keys: ['a'], differing_count: 1, exhaustive: true } }, { attestation: true }), false, 'noms attestés d’office : refusés');
}));

test('R115-17 / R119 (producteurs analogues) : cartes (propriétés), packs de données — valeurs différentes = preuves différentes ; mêmes valeurs = même preuve', async () => banc(async () => {
  const D = await imp('families/donnees.mjs'), Wd = await imp('families/world.mjs');
  const props = (suivi) => ({ verrouillee: 0, suivi, suivi_illimite: 0 });
  const verdict = (suivi, bann) => D.carteVerdict({ props: props(1), bannieres: [] }, { cible: { props: props(suivi), bannieres: bann }, ecart: 0 }, false, true, true);
  const a = verdict(0, []), b = verdict(1, [{ pos: [1, 64, 0] }]), c = verdict(1, [{ pos: [2, 64, 0] }]);
  assert.equal(a.evidence.exhaustive, true, 'propriété changée : attestée avec sa valeur');
  assert.notEqual(JSON.stringify(b.evidence.valeurs), JSON.stringify(c.evidence.valeurs), 'bannière déplacée : autre preuve');
  assert.deepEqual(verdict(1, [{ pos: [1, 64, 0] }]).evidence, b.evidence, 'mêmes valeurs : même preuve');
  const pack = (sha) => JSON.stringify({ p: { sha1: sha } });
  const m1 = Wd.packsRetour(pack('a'), pack('b')), m2 = Wd.packsRetour(pack('a'), pack('c'));
  assert.deepEqual([m1.evidence.packs_modifies, m1.evidence.exhaustive], [['p'], true]);
  assert.notEqual(m1.evidence.valeurs.h, m2.evidence.valeurs.h, 'pack modifié autrement : autre preuve (avant : `packs_modifies: ["p"]` des deux côtés)');
}));

// ═══════════════ R115-06 — couverture initiale : une représentation commune (P0) ═══════════════
test('R115-06 / R119 (sondes R115-06-coverage-representation, R115-06-alias-validateur) : toute représentation valide d’une unité non jugée laisse la perte indéterminée', async () => {
  const J = await imp('banc-mutations/justesse.mjs'), C = await imp('lib/couverture.mjs');
  const b = { evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { differing_keys: ['p'], differing_count: 1 } }, k = 's|data|roundtrip';
  // sonde : propriété p exclue de la couverture du témoin (judged 1 sur 2), cinq représentations
  for (const [champ, v] of [['not_judged', 1], ['not_compared_count', 1], ['non_juges', 1], ['non_juges', ['p']], ['unproven_in_target', ['p']]]) {
    const a = { evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 1, [champ]: v, unites: { u: 'prop', n: 2, x: ['p'] } } };
    assert.deepEqual(C.incoherences(a), [], `${champ} : représentation valide`);
    assert.equal(J.couverteAuTemoin(a, b), null, `${champ} : avant, couverte`);
    assert.equal(J.couverteAuTemoin(a, b, ['p']), null, `${champ} : la cible déclarée est l'unité exclue`);
    const K = J.comparer(new Map([[k, a]]), new Map([[k, b]]), ['roundtrip'], new Set(['s']), new Set(['s']), new Set(['data']), () => 'cible', ['roundtrip']);
    assert.deepEqual([K.detect.length, K.indeterminees.length], [0, 1], `${champ} : avant, perte créditée`);
  }
  // exclusions nommées seules (`unites.x`), sans compteur
  const xSeul = { evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 1, unites: { u: 'prop', n: 2, x: ['p'] } } };
  assert.equal(J.couverteAuTemoin(xSeul, b, ['p']), null, 'exclusion nommée seule');
  // témoins positifs : la cible est l'unité JUGÉE (q), l'exclue est p
  const q = { evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { differing_keys: ['q'], differing_count: 1 } };
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 1, non_juges: ['p'], unites: { u: 'prop', n: 2, x: ['p'] } } }, q, ['q']), true, 'cible jugée, exclusion ailleurs : créditée');
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { compared: 3 } }, q), true, 'témoin entièrement jugé : créditée');
  // couverture non démontrable : exclusions non identifiées, compteurs contradictoires, noms moins nombreux que le compte
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 1, unites: { u: 'prop', n: 2, x: null } } }, q, ['q']), null, 'x: null');
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 2, not_judged: 1, non_juges: 2 } }, q, ['q']), null, 'compteurs en désaccord');
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 2, non_juges: 2, unproven_in_target: ['p'] } }, q, ['q']), null, 'deux non jugées, une seule nommée');
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { judged: 0, non_juges: ['p'] } }, q, ['q']), null, 'témoin favorable sans unité jugée : preuve incohérente');
  // contrat commun : n = la plus grande mesure, noms de toutes les listes
  assert.deepEqual(C.nonJugesDe({ evaluated: true, status: 'PASS', evidence: { judged: 1, non_juges: ['a'], unproven_in_target: ['b'], unites: { u: 'prop', n: 3, x: ['a', 'b'] } } }), { n: 2, noms: new Set(['a', 'b']) });
});

// ═══════════════ R115-18 — obligations uniformes, compteurs du producteur (P0 + régression P1) ═══════════════
test('R115-18 / R119 (sonde R115-18-NE-obligation) : non-évaluation d’un autre aspect, d’une autre famille ou d’un autre sujet — refusée à la production, l’agrégation et la reprise', async () => {
  const C = await imp('banc-mutations/campagne.mjs');
  const id = 'J02@2.0/entity/000001', other = 'J02@2.0/player/000009', m = { id: 'n', attendu: 'non-evaluee', monde: 'J02', conv: 'x', jambe: 'retour', familles: ['entity'], aspects: ['data'], raison: /unknown/ };
  const man = C.manifeste({ mutations: [m], toutes: [m], references: { verificateur: 'v' } }), ob = man.attendues[0].obligation;
  const base = { id: 'n', attendu: 'non-evaluee', obtenu: 'non-evaluee', conforme: true, monde: 'J02', conv: 'x', jambe: 'retour', campagne: man.id, definition: man.attendues[0].definition, verificateur: 'v', detections: 0, detectees: [], cibles_visees: [id], devenus_ne: 1, neutralite: { violations: 0, attestation: true } };
  const ligne = (i, a, plus = {}) => ({ ...base, ne_visees: [{ cle: `${i}|${a}|roundtrip`, raison: 'unknown' }], ...plus });
  const juge = (r) => [C.defautsObligation(r, ob).length === 0, C.reunir(man, [{ ids: ['n'], code: 0, resultats: [r] }]).bilan.qualifiee, C.reprendre(man, man, [r], ['n']).resultats.length];
  assert.deepEqual(juge(ligne(id, 'data')), [true, true, 1], 'nominal');
  for (const [nom, r] of Object.entries({ 'autre aspect': ligne(id, 'health'), 'autre famille': ligne(other, 'data'), 'autre sujet': ligne('J02@2.0/entity/000002', 'data') })) assert.deepEqual(juge(r), [false, false, 0], `${nom} : avant, qualifiée et reprise`);
  // cas analogues : métadonnée absente, cible non énumérée ou d'un autre monde, doublon, cardinalité, motif, jambe
  const cas = { 'monde absent de la ligne': ligne(id, 'data', { monde: undefined }), 'jambe absente': ligne(id, 'data', { jambe: undefined }), 'cible non énumérée': ligne(id, 'data', { cibles_visees: undefined }),
    'cible d’un autre monde': ligne('J01@2.0/entity/000001', 'data', { cibles_visees: ['J01@2.0/entity/000001'] }), 'non-évaluation en double': { ...base, devenus_ne: 2, ne_visees: [{ cle: `${id}|data|roundtrip`, raison: 'unknown' }, { cle: `${id}|data|roundtrip`, raison: 'unknown' }] },
    'non-évaluation de plus que la liste': ligne(id, 'data', { devenus_ne: 2 }), 'autre famille parmi les cibles': ligne(other, 'data', { cibles_visees: [id, other] }), 'cible d’un autre monde déclarée en plus': ligne(id, 'data', { cibles_visees: [id, 'J01@2.0/entity/000001'] }), 'autre motif': { ...base, ne_visees: [{ cle: `${id}|data|roundtrip`, raison: 'other' }] }, 'autre jambe': ligne(id, 'data', { ne_visees: [{ cle: `${id}|data|direct`, raison: 'unknown' }] }) };
  for (const [nom, r] of Object.entries(cas)) assert.deepEqual(juge(r), [false, false, 0], nom);
  // obligation de non-évaluation sur deux jambes : chacune doit être couverte
  const m2 = { ...m, id: 'n2', niveaux: ['direct', 'roundtrip'] }, man2 = C.manifeste({ mutations: [m2], toutes: [m2], references: { verificateur: 'v' } }), ob2 = man2.attendues[0].obligation;
  const l2 = (cles) => ({ ...base, id: 'n2', devenus_ne: cles.length, ne_visees: cles.map((L) => ({ cle: `${id}|data|${L}`, raison: 'unknown' })) });
  assert.deepEqual(C.defautsObligation(l2(['direct', 'roundtrip']), ob2), [], 'deux jambes couvertes');
  assert.ok(C.defautsObligation(l2(['roundtrip']), ob2).length, 'une jambe sur deux');
  // mutation GLOBALE légitime : aucune cible, tout sujet du monde
  const mg = { id: 'g', attendu: 'non-evaluee', monde: 'J02', conv: 'x', jambe: 'retour', globale: true }, obg = C.obligationDe(mg);
  assert.deepEqual(C.defautsObligation({ ...base, id: 'g', cibles_visees: undefined, ne_visees: [{ cle: 'J02@2.0/block/000007|state|roundtrip', raison: 'x' }] }, obg), [], 'mutation globale préservée');
  // le PRODUCTEUR (banc.mjs) filtre avec le MÊME prédicat
  const src = fs.readFileSync(new URL('../../banc-mutations/banc.mjs', import.meta.url), 'utf8');
  assert.match(src, /surCible = \(k\) => vises instanceof Set && !horsObligation\(k, ob, vises\)\.length/, 'producteur : prédicat commun');
  assert.deepEqual(C.horsObligation(`${id}|health|roundtrip`, ob, new Set([id])), [`${id}|health|roundtrip : aspect health hors de l'obligation`]);
});

test('R115-18 / R119 (détections, mêmes exigences) : doublon, cible non énumérée, autre monde, métadonnée absente — refusés ; détection nominale acceptée', async () => {
  const C = await imp('banc-mutations/campagne.mjs');
  const S = 'J01@2.0/entity/000001', m = { id: 'M', attendu: 'detectee', monde: 'J01', conv: 'x', jambe: 'aller', familles: ['entity'] }, ob = C.obligationDe(m);
  const d = (id = S) => ({ cle: `${id}|data|direct`, nature: 'perte', lieu: 'cible' });
  const l = (plus = {}) => ({ id: 'M', attendu: 'detectee', obtenu: 'detectee', monde: 'J01', conv: 'x', jambe: 'aller', detections: 1, detectees: [d()], cibles_visees: [S], ...plus });
  assert.deepEqual(C.defautsObligation(l(), ob), []);
  for (const [nom, r] of Object.entries({ 'détection en double': l({ detections: 2, detectees: [d(), d()] }), 'cible non énumérée': l({ cibles_visees: undefined }), 'cible d’un autre monde': l({ detectees: [d('J02@2.0/entity/000001')], cibles_visees: ['J02@2.0/entity/000001'] }), 'monde absent': l({ monde: undefined }), 'conversion absente': l({ conv: undefined }) }))
    assert.ok(C.defautsObligation(r, ob).length, nom);
});

test('R115-18 / R119 (sonde R115-18-compteurs-producteur) : la ligne du banc qui assemble le résultat remplit les CINQ compteurs avec les vraies observations', () => {
  const src = fs.readFileSync(new URL('../../banc-mutations/banc.mjs', import.meta.url), 'utf8'), ligne = src.split('\n').find((l) => l.includes('r.detections = c.detect.length; r.detectees'));
  assert.ok(ligne, 'ligne d’assemblage');
  const r = {}, c = { detect: [{ cle: 's|data|direct', nature: 'perte', lieu: 'cible' }], horsCible: [1], preuves: [1, 2], ameliorations: [1, 2, 3], ne: [1, 2, 3, 4], autres: [1, 2, 3, 4, 5] };
  vm.runInNewContext(ligne, { r, c, vises: new Set(['s']), Set });
  assert.deepEqual([r.hors_cible, r.preuves_seules, r.ameliorations, r.devenus_ne, r.autres], [1, 2, 3, 4, 5], 'avant : les cinq compteurs dans un commentaire, absents');
  assert.deepEqual([r.detections, [...r.cibles_visees]], [1, ['s']]); // (tableau d'un autre contexte : recopié)
  // aucune affectation de compteur cachée derrière un commentaire, nulle part dans le banc
  for (const x of src.split('\n')) { const i = x.indexOf('//'); if (i >= 0 && !/https?:\/\//.test(x)) assert.doesNotMatch(x.slice(i), /\br\.[a-z_]+ = /, `affectation en commentaire : ${x.trim().slice(0, 80)}`); }
});

// ═══════════════ R116-01 — complétude des attestations contre une référence indépendante (P1) ═══════════════
test('R116-01 / R119 (sonde gate-complement, witness_issue_omitted) : un test retiré à la fois du témoin et des issues de toutes ses fautes est une preuve contraire', async () => {
  const { juger } = await imp('selftest/porte-r115.mjs'); const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
  const F = 'f.test.mjs', NOMS = ['R115-01 : a', 'R115-01 : b', 'R115-03 : c'], liste = [...NOMS.map((nom) => ({ nom, etat: 'réussi' })), { nom: 'z', etat: 'sauté', motif: 'source absente' }];
  const tap = liste.map((t, i) => (t.etat === 'sauté' ? `ok ${i + 1} - ${t.nom} # SKIP ${t.motif}` : `ok ${i + 1} - ${t.nom}`)).join('\n') + '\n';
  const lieux = liste.map((t) => JSON.stringify({ nom: t.nom, fichier: t.nom === 'z' ? 'autre.test.mjs' : F, etat: t.etat })).join('\n') + '\n';
  const issues = (rouge, noms = NOMS) => noms.map((nom) => ({ nom, etat: nom === rouge ? 'échec' : 'réussi', assertion: nom === rouge }));
  const faute = (id, cause, rouge) => ({ id, cause, contrat: F, definition: id, vue: true, discriminant: true, executes: 3, contrats_rouges: [rouge], tests: issues(rouge) });
  const nominal = () => ({ code: 'c', verificateur: 'v', regles: 'r', contrats: { [F]: '1' }, obligationsHash: 'o', planFautes: 'pf', causes: ['R115-01', 'R115-03'], p0: new Set(['R115-03']), java: [], mondes: ['B01@1.0'], attendues: ['x/B01'], tap, lieux,
    obligations: { tests: { 'R115-01 : a': 'réussi', 'R115-01 : b': 'réussi', 'R115-03 : c': 'réussi', z: { saut: 'source absente' } }, fautes: ['R115-01#1', 'R115-03#1'] },
    suite: { code: 'c', verificateur: 'v', regles: 'r', obligations: 'o', code_inchange: true, sortie: 0, tests: 4, reussis: 3, echecs: 0, sautes: 1, liste, tap_sha256: sha(tap), lieux_sha256: sha(lieux) },
    fautes: { verificateur: 'v', contrats: { [F]: '1' }, plan: 'pf', temoin: { complet: true, tests: 3, sautes: [], par_fichier: { [F]: NOMS } }, fautes: [faute('R115-01#1', 'R115-01', 'R115-01 : a'), faute('R115-03#1', 'R115-03', 'R115-03 : c')] },
    suivi: { causes: [{ id: 'R115-01', statut: 'RÉSOLU', gravite: 'P1' }, { id: 'R115-03', statut: 'RÉSOLU', gravite: 'P0' }] },
    registres: { 'B01@1.0': { contenu: 'k' } }, identites: { 'B01@1.0': { verificateur: 'v', registre: 'k', ecarts: 0, attendues: 7, statuts: { PASS: 5, NE: 2 }, non_evalues: { motif: 2 } } }, cellules: { 'x/B01': { verificateur: 'v', regles: 'r', mode: 'dev', convertisseur: 'x', problemes: [] } } });
  assert.deepEqual([juger(nominal()).code, juger(nominal()).manques, juger(nominal()).contraires], [0, [], []], 'nominal, avec un saut légitime hors contrats');
  // sonde : retrait COORDONNÉ du test « b » (jamais rouge) — témoin, issues de toutes les fautes du fichier, compteurs ajustés
  const retrait = (p) => { const n = 'R115-01 : b'; p.fautes.temoin.par_fichier[F] = p.fautes.temoin.par_fichier[F].filter((x) => x !== n); p.fautes.temoin.tests--; for (const x of p.fautes.fautes) { x.tests = x.tests.filter((t) => t.nom !== n); x.executes = x.tests.length; } };
  const cas = {
    'retrait coordonné du témoin et des issues': [2, retrait],
    'relevé des fichiers absent': [1, (p) => { p.lieux = null; }],
    'relevé des fichiers altéré (empreinte)': [2, (p) => { p.lieux = p.lieux.replace(F, 'g.test.mjs'); }],
    'relevé des fichiers contraire à la sortie brute': [2, (p) => { p.lieux = p.lieux.replace('R115-01 : b', 'R115-01 : x'); p.suite.lieux_sha256 = sha(p.lieux); }],
    'fichier du témoin hors du plan': [2, (p) => { p.fautes.temoin.par_fichier['h.test.mjs'] = []; }],
    'relevé des fichiers incomplet (test hors contrats omis)': [2, (p) => { p.lieux = p.lieux.split('\n').filter((x) => !x.includes('"z"')).join('\n'); p.suite.lieux_sha256 = sha(p.lieux); }],
    'fichier de contrats du plan absent du témoin': [2, (p) => { delete p.fautes.temoin.par_fichier[F]; p.fautes.temoin.par_fichier['autre'] = NOMS; for (const x of p.fautes.fautes) x.contrat = 'autre'; }],
  };
  for (const [nom, [code, f]] of Object.entries(cas)) { const p = nominal(); f(p); const r = juger(p); assert.equal(r.code, code, `${nom} : ${JSON.stringify([r.manques, r.contraires]).slice(0, 300)}`); if (code === 2) assert.ok(r.contraires.length, nom); }
  // le rapporteur de la suite relève le fichier des tests de premier niveau seulement
  const { default: lieuxRep } = await imp('selftest/lieux-reporter.mjs'); const ev = async function* () { yield { type: 'test:pass', data: { name: 'R115-01 : a', nesting: 0, file: '/x/r119-contrats.test.mjs' } }; yield { type: 'test:pass', data: { name: 'sous-test', nesting: 1, file: '/x/f.test.mjs' } }; yield { type: 'test:pass', data: { name: 'z', nesting: 0, file: '/x/g.test.mjs', skip: 'motif' } }; yield { type: 'test:fail', data: { name: 'y', nesting: 0, file: '/x/g.test.mjs' } }; };
  const out = []; for await (const l of lieuxRep(ev())) out.push(JSON.parse(l));
  assert.deepEqual(out, [{ nom: 'R115-01 : a', fichier: 'r119-contrats.test.mjs', etat: 'réussi' }, { nom: 'z', fichier: 'g.test.mjs', etat: 'sauté' }, { nom: 'y', fichier: 'g.test.mjs', etat: 'échec' }]);
});
