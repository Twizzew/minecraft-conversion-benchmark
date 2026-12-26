// Mission R118 — clôture des sept causes résiduelles du contre-audit R117b (rapport MCCB-R118-rapport-optimise.md).
// Le dossier exécutable de l'auditeur R117b (95 fichiers : probes.mjs/json, producers.mjs/json, gate.mjs/json, passe2/*) N'A PAS été transmis : les cas
// ci-dessous sont RECONSTRUITS d'après les descriptions du rapport (A1, A2/A5, A3, P1/P2, P3/A4, G1, T01) — ce ne sont pas ses sondes, et aucun résultat
// n'est présenté comme leur rejeu. Attendus écrits par une règle indépendante du code (tables ci-dessous), passés par les vraies fonctions et, quand c'est
// dit, les vraies familles. Chaque test commence par la cause qu'il ferme (tools/selftest/fautes-r118.mjs y réintroduit une faute par invariant).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { T, run, view, javaWorld, bedrockWorld } from './helpers.mjs';
import * as W from './mondes-r115.mjs';
const imp = (p) => import(`../../${p}`);
const st = (v) => (!v ? 'absent' : v.evaluated ? v.status : 'NE');

// ═══════════════ R115-06 — identité exacte des propriétés ciblées (P0) ═══════════════
test('R115-06 / R118 (A2/A5 reconstruits, 12 combinaisons) : nom non jugé avec deux-points, espace ou suffixe #n — jamais découpé ; perte rattachée à la cible déclarée', async () => {
  const J = await imp('banc-mutations/justesse.mjs');
  const pass = (nj) => ({ evaluated: true, status: 'PASS', rule: 'r', evidence: { compared: 3, not_judged: nj.length, not_compared_count: nj.length, sans_regle_count: nj.length, not_compared: nj } });
  const perdu = (k) => ({ evaluated: true, status: 'PARTIAL', rule: 'r', evidence: { compared: 3, differing_keys: [k], differing_count: 1, changed: [k] } });
  // règle indépendante : créditée seulement si la cible est DÉCLARÉE, que la différence porte EXACTEMENT sur elle, et que la cible n'est ni l'unité non jugée ni une
  // partie / un tout de celle-ci (séparateurs de chemin # . / [ ; `key` et `key#1` : association incertaine → jamais créditée)
  const NOMS = { 'minecraft:custom_data': 'minecraft', 'has space': 'has', 'key#1': 'key' }; // nom → ce que l'ancien découpage en gardait
  let n = 0; const ecarts = [];
  for (const [nom, tronque] of Object.entries(NOMS)) for (const [diff, cibles] of [[nom, [nom]], [nom, null], ['Fuel', ['Fuel']], [tronque, [tronque]]]) {
    const partie = (a, b) => a.length > b.length && a.startsWith(b) && '#./['.includes(a[b.length]);
    n++; const attendu = cibles && cibles[0] === diff && diff !== nom && !partie(diff, nom) && !partie(nom, diff) ? true : null, obtenu = J.couverteAuTemoin(pass([nom]), perdu(diff), cibles);
    if (obtenu !== attendu) ecarts.push(`${nom} / diff ${diff} / cibles ${cibles}: attendu ${attendu}, obtenu ${obtenu}`);
  }
  assert.equal(n, 12); assert.deepEqual(ecarts, [], 'avant : 9/12 incorrectes');
  // parties d'une unité : liées ; emplacements différents : indépendants
  assert.equal(J.couverteAuTemoin(pass(['CookingTimes']), perdu('CookingTimes#1'), ['CookingTimes#1']), null, 'emplacement d’une liste non jugée');
  assert.equal(J.couverteAuTemoin(pass(['CookingTimes#1']), perdu('CookingTimes'), ['CookingTimes']), null, 'liste dont un emplacement est non jugé');
  assert.equal(J.couverteAuTemoin(pass(['CookingTimes#1']), perdu('CookingTimes#2'), ['CookingTimes#2']), true, 'autre emplacement jugé');
  assert.equal(J.couverteAuTemoin(pass(['a.b']), perdu('a'), ['a']), null); assert.equal(J.couverteAuTemoin(pass(['a']), perdu('a[0]'), ['a[0]']), null);
  assert.equal(J.couverteAuTemoin(pass(['minecraft:custom_data']), perdu('minecraft:custom_data_x'), ['minecraft:custom_data_x']), true, 'autre nom, même début : indépendant');
  // différence sur une unité indépendante, cible non jugée : jamais créditée
  assert.equal(J.couverteAuTemoin(pass(['minecraft:custom_data']), perdu('minecraft:damage'), ['minecraft:custom_data']), null, 'cible non jugée, autre unité changée');
  assert.equal(J.couverteAuTemoin(pass(['minecraft:custom_data']), perdu('minecraft:damage'), ['minecraft:lore']), null, 'différence hors de la cible déclarée');
  assert.equal(J.couverteAuTemoin(pass(['a#1']), perdu('a#2'), ['a']), null, 'cible déclarée en partie non jugée au témoin (emplacement 1), perte observée ailleurs : état initial de la cible non démontré');
  // vrais états initiaux conservés : toujours crédités (témoin entièrement jugé)
  assert.equal(J.couverteAuTemoin({ evaluated: true, status: 'PASS', rule: 'r', evidence: { compared: 3 } }, perdu('x')), true);
  // chaîne entière : comparer + obligation `proprietes`
  const cle = 's|data|roundtrip', juger = (pa, va, ob = {}) => J.comparer(new Map([[cle, pa]]), new Map([[cle, va]]), ['roundtrip'], new Set(['s']), new Set(['s']), null, null, ['roundtrip'], ob);
  const c0 = juger(pass(['minecraft:custom_data']), perdu('minecraft:custom_data')); assert.deepEqual([c0.detect.length, c0.indeterminees.length], [0, 1], 'avant : détection créditée');
  const c1 = juger(pass(['minecraft:custom_data']), perdu('minecraft:damage'), { proprietes: ['minecraft:damage'] }); assert.deepEqual([c1.detect.length, c1.indeterminees.length], [1, 0], 'cible déclarée, jugée et changée');
  const c2 = juger(pass(['minecraft:custom_data']), perdu('minecraft:damage')); assert.deepEqual([c2.detect.length, c2.indeterminees.length], [0, 1], 'cible non déclarée : association incertaine');
  const c3 = juger({ evaluated: true, status: 'PASS', rule: 'r', evidence: { compared: 3 } }, perdu('minecraft:damage')); assert.equal(c3.detect.length, 1, 'témoin entièrement jugé : crédité');
  const { obligationDe } = await imp('banc-mutations/campagne.mjs'); assert.deepEqual(obligationDe({ id: 'm', attendu: 'detectee', proprietes: ['a'] }).proprietes, ['a'], 'obligation : propriétés visées figées au manifeste');
});

// ═══════════════ R115-17 — exhaustivité des preuves à la source (P0) ═══════════════
const RAPPORTS = (await import('./helpers.mjs')).ARBRE_COMMANDES ? false : 'rapports Java 26.3 absents (MCCB_JAVA_REPORTS)';
test('R115-17 / R118 (P1/P2 reconstruits) : le mode banc n’atteste jamais un compteur seul ; pixels et sections énumérés, déplacés ou changés distingués, réordonnés neutres', { skip: RAPPORTS }, async () => {
  const P = await imp('lib/preuve.mjs'), J = await imp('banc-mutations/justesse.mjs'), S = await imp('lib/status.mjs'), D = await imp('families/donnees.mjs');
  const avant = process.env.MCCB_PREUVE_EXHAUSTIVE; process.env.MCCB_PREUVE_EXHAUSTIVE = '1';
  try {
    // attestation : compteur seul refusé, non classé refusé, énumération entière acceptée
    assert.deepEqual(S.r('PARTIAL', 'x', { pixels_differents: 1, sur: 16384 }).evidence.exhaustive, false, 'avant : exhaustive: true');
    assert.deepEqual(S.r('PARTIAL', 'x', { differing_sections: 2, sections: 4 }).evidence.exhaustive_manque, ['differing_sections']);
    assert.deepEqual(S.r('PARTIAL', 'x', { compteur_inconnu: 3 }).evidence.exhaustive_manque, ['compteur_inconnu'], 'nombre non classé : jamais attesté');
    assert.equal(S.r('PARTIAL', 'x', { differing_keys: ['a', 'b'], differing_count: 2 }).evidence.exhaustive, false, '(R119) noms sans valeurs : jamais attestés');
    assert.equal(S.r('PARTIAL', 'x', { differing_keys: ['a', 'b'], differing_count: 2, sample: { a: [0, 1], b: [0, 2] }, sample_complet: true }).evidence.exhaustive, true, 'noms avec leurs valeurs : attestés');
    assert.equal(S.r('PARTIAL', 'x', { differing_keys: ['a'], differing_count: 2 }).evidence.exhaustive, false, 'liste plus courte que son compteur');
    assert.equal(J.exhaustive({ evaluated: true, status: 'PARTIAL', rule: 'x', evidence: { pixels_differents: 1, sur: 16384, exhaustive: true } }, { attestation: true }), false, 'attestation affirmée sans énumération : refusée par le consommateur');
    // cartes : vraie règle (carteVerdict) — un pixel faux, déplacé, ou d'une autre couleur au même pixel = trois preuves distinctes
    const img = (f) => { const b = Buffer.alloc(16384, 4); f(b); return b; }, carte = (colors) => ({ id: 1, scale: 0, x: 0, z: 0, dim: 'minecraft:overworld', colors, props: null });
    const src = carte(img(() => {})), v = (b) => D.carteVerdict(src, D.apparierCartes('java', [src], [carte(b)], true).get('1'), false, false, true);
    const p5a = v(img((b) => { b[5] = 8; })), p6a = v(img((b) => { b[6] = 8; })), p5b = v(img((b) => { b[5] = 12; })), p5a2 = v(img((b) => { b[5] = 8; }));
    for (const x of [p5a, p6a, p5b]) { assert.equal(x.status, 'PARTIAL'); assert.equal(x.evidence.pixels_differents, 1); assert.equal(x.evidence.exhaustive, true, JSON.stringify(x.evidence)); }
    const neutre = (a, b) => J.neutralite(new Map([['m|image|roundtrip', a]]), new Map([['m|image|roundtrip', b]]), ['roundtrip'], () => false, { attestation: true });
    assert.notDeepEqual(neutre(p5a, p6a), [], 'pixel déplacé (avant : neutre)'); assert.notDeepEqual(neutre(p5a, p5b), [], 'autre couleur au même pixel (avant : neutre)');
    assert.deepEqual(neutre(p5a, p5a2), [], 'même différence : neutre');
    // compteur seul au témoin et au mutant égaux : neutralité NON démontrée (avant : neutre)
    const seul = { evaluated: true, status: 'PARTIAL', rule: 'x', evidence: { pixels_differents: 1, sur: 16384, exhaustive: true } };
    assert.notDeepEqual(neutre(seul, seul), []);
    // sections de dimension personnalisée (vraie famille, vraies régions Anvil) : remplacée, déplacée, réordonnée
    const DIM = 'audit:alpha', ch = (secs) => W.chunkJ(secs.map(([y, b]) => W.sectionJ(y, () => b)));
    const src2 = await W.mondeJava({ chunks: { [DIM]: { '0,0': ch([[0, 'minecraft:stone'], [1, 'minecraft:dirt'], [2, 'minecraft:stone']]) } } }), sub = await W.sujetsDe('custom_dimension', 'java', src2);
    const juger = async (secs) => { const t = await W.mondeJava({ chunks: { [DIM]: { '0,0': ch(secs) } } }); return (await W.noter('custom_dimension', sub, { source: { edition: 'java', world: src2 }, retour: await W.vue('java', t), plus: { _cdSourceWorld: src2 } })).find((x) => x.s.locator.chunk).res.blocks.roundtrip; };
    const remplacee = await juger([[0, 'minecraft:gold_block'], [1, 'minecraft:dirt'], [2, 'minecraft:stone']]), autre = await juger([[0, 'minecraft:stone'], [1, 'minecraft:dirt'], [2, 'minecraft:gold_block']]), autreBloc = await juger([[0, 'minecraft:iron_block'], [1, 'minecraft:dirt'], [2, 'minecraft:stone']]);
    for (const x of [remplacee, autre, autreBloc]) { assert.equal(x.status, 'PARTIAL'); assert.equal(x.evidence.differing_sections, 1); assert.equal(x.evidence.exhaustive, true, JSON.stringify(x.evidence)); }
    const neutreS = (a, b) => J.neutralite(new Map([['c|blocks|roundtrip', a]]), new Map([['c|blocks|roundtrip', b]]), ['roundtrip'], () => false, { attestation: true });
    assert.notDeepEqual(neutreS(remplacee, autre), [], 'section changée ailleurs (avant : neutre)'); assert.notDeepEqual(neutreS(remplacee, autreBloc), [], 'même section, autre contenu (avant : neutre)');
    const deux = await juger([[0, 'minecraft:gold_block'], [1, 'minecraft:dirt'], [2, 'minecraft:gold_block']]), inverse = { ...deux, evidence: { ...deux.evidence, sections_differentes: [...deux.evidence.sections_differentes].reverse() } };
    assert.equal(deux.evidence.sections_differentes.length, 2); assert.deepEqual(neutreS(deux, inverse), [], 'mêmes différences réordonnées : neutres');
    // notation publique : aucune énumération de sections ; depuis R128-50, le nombre de cellules et un extrait (audit n° 6 : section accusée sans dire laquelle de ses cellules)
    delete process.env.MCCB_PREUVE_EXHAUSTIVE; const pub = await juger([[0, 'minecraft:gold_block'], [1, 'minecraft:dirt'], [2, 'minecraft:stone']]); assert.deepEqual(Object.keys(pub.evidence).sort(), ['cellules_differentes', 'differing_sections', 'sample', 'sections']); assert.equal(pub.evidence.cellules_differentes, 4096); assert.equal(pub.evidence.sample.length, 5);
  } finally { if (avant === undefined) delete process.env.MCCB_PREUVE_EXHAUSTIVE; else process.env.MCCB_PREUVE_EXHAUSTIVE = avant; }
});

// ═══════════════ R115-18 — obligations d'une mutation vérifiées jusqu'à l'agrégation (P0) ═══════════════
test('R115-18 / R118 (A3 reconstruits) : une seule jambe, autre aspect, autre cible — refusés à la production, la reprise et l’agrégation ; ligne conforme acceptée', async () => {
  const C = await imp('banc-mutations/campagne.mjs');
  const m = { id: 'M1', attendu: 'detectee', monde: 'J01', conv: '03-conversions-x', jambe: 'retour', niveaux: ['direct', 'roundtrip'], aspects: ['inventory'], familles: ['entity'] };
  const man = C.manifeste({ mutations: [m], toutes: [m], references: { verificateur: 'v' } }), ob = man.attendues[0].obligation;
  const S = 'J01@2.0/entity/000001', d = (asp, L, id = S, nature = 'perte', lieu = 'cible') => ({ cle: `${id}|${asp}|${L}`, nature, lieu });
  const ligne = (detectees, plus = {}) => ({ id: 'M1', attendu: 'detectee', obtenu: 'detectee', monde: 'J01', conv: 'x', jambe: 'retour', detections: detectees.length, detectees, cibles_visees: [S], campagne: man.id, definition: C.empreinteMutation(m), verificateur: 'v', ...plus });
  const bonne = ligne([d('inventory', 'direct'), d('inventory', 'roundtrip')]);
  assert.deepEqual(C.defautsObligation(bonne, ob), []); assert.equal(C.conformiteDe(bonne, ob), true);
  const cas = { 'aller seul': ligne([d('inventory', 'direct')]), 'retour seul': ligne([d('inventory', 'roundtrip')]), 'aspect health au lieu d’inventory': ligne([d('health', 'direct'), d('health', 'roundtrip')]), 'autre cible': ligne([d('inventory', 'direct', 'J01@2.0/entity/000002'), d('inventory', 'roundtrip', 'J01@2.0/entity/000002')]),
    'détections non énumérées': ligne([], { detections: 2, detectees: undefined }), 'liste ≠ compteur': ligne([d('inventory', 'direct'), d('inventory', 'roundtrip')], { detections: 3 }), 'aggravation non admise': ligne([d('inventory', 'direct', S, 'aggravation'), d('inventory', 'roundtrip')]),
    'lieu hors cible': ligne([d('inventory', 'direct', S, 'perte', 'hors-cible'), d('inventory', 'roundtrip')]), 'autre monde': ligne([d('inventory', 'direct'), d('inventory', 'roundtrip')], { monde: 'J02' }), 'autre famille': (() => { const x = 'J01@2.0/player/1'; return ligne([d('inventory', 'direct', x), d('inventory', 'roundtrip', x)], { cibles_visees: [x] }); })() };
  for (const [nom, l] of Object.entries(cas)) {
    assert.equal(C.conformiteDe(l, ob), false, `${nom} : production (avant : conforme)`);
    const ag = C.reunir(man, [{ ids: ['M1'], code: 0, resultats: [{ ...l, conforme: true }] }]); assert.equal(ag.bilan.qualifiee, false, `${nom} : agrégation (avant : qualifiée)`);
    const rep = C.reprendre(man, man, [{ ...l, conforme: true }], ['M1']); assert.equal(rep.resultats.length, 0, `${nom} : reprise`);
  }
  const ag = C.reunir(man, [{ ids: ['M1'], code: 0, resultats: [{ ...bonne, conforme: true }] }]); assert.deepEqual([ag.bilan.qualifiee, ag.problemes], [true, []], 'ligne conforme : qualifiée');
  // non-évaluation : chaque non-évaluation énumérée, au motif déclaré ; neutralité attestée
  const mn = { id: 'N1', attendu: 'non-evaluee', monde: 'J01', conv: 'x', jambe: 'aller', raison: /target-chunk-unreadable/ }, obn = C.obligationDe(mn);
  const ln = (raison, plus = {}) => ({ id: 'N1', attendu: 'non-evaluee', obtenu: 'non-evaluee', monde: 'J01', conv: 'x', jambe: 'aller', detections: 0, devenus_ne: 1, cibles_visees: [S], ne_visees: [{ cle: `${S}|blocks|direct`, raison }], neutralite: { violations: 0, attestation: true }, ...plus });
  assert.equal(C.conformiteDe(ln('target-chunk-unreadable'), obn), true);
  assert.equal(C.conformiteDe(ln('other-reason'), obn), false, 'motif NE autre que déclaré');
  assert.equal(C.conformiteDe(ln('target-chunk-unreadable', { ne_visees: [] }), obn), false, 'non-évaluations non énumérées');
  assert.equal(C.conformiteDe(ln('target-chunk-unreadable', { neutralite: { violations: 0 } }), obn), false, 'neutralité sans attestation d’exhaustivité');
  const ms = { id: 'S1', attendu: 'sans-ecart', monde: 'J01', conv: 'x', jambe: 'aller' }, obs = C.obligationDe(ms), ls = (n) => ({ id: 'S1', attendu: 'sans-ecart', obtenu: 'sans-ecart', monde: 'J01', conv: 'x', jambe: 'aller', detections: 0, detectees: [], neutralite: n });
  assert.deepEqual([C.conformiteDe(ls({ violations: 0, attestation: true }), obs), C.conformiteDe(ls({ violations: 0 }), obs)], [true, false]);
});

// ═══════════════ R115-03 / R115-07 — validité conjointe de la couverture (P1) ═══════════════
test('R115-03 / R115-07 / R118 (A1 reconstruits) : preuves valides seules, contradictoires ensemble — jamais un nombre négatif ; intersections valides intactes', async () => {
  const U = await imp('lib/unites.mjs'), C = await imp('lib/couverture.mjs');
  // règle indépendante : univers de n unités ; l'union des exclusions de toutes les sorties ne peut dépasser n
  let impossibles = 0, valides = 0; const ecarts = [];
  for (let n = 1; n <= 4; n++) for (let k = 2; k <= 3; k++) for (let e = 1; e <= n; e++) {
    // nommées : chaque sortie exclut e noms, décalés de façon que l'union varie
    for (const dec of [0, 1, e]) {
      const l = Array.from({ length: k }, (_, i) => ({ u: 'c', n, x: Array.from({ length: e }, (_, j) => `u${i * dec + j}`) })), union = new Set(l.flatMap((x) => x.x)).size;
      const c = U.comparerUnites(l); if (union > n) { impossibles++; if (c.etat !== 'incompatibles' || c.communes !== null) ecarts.push(`nommées n=${n} k=${k} e=${e} dec=${dec}: ${JSON.stringify(c)}`); } else { valides++; if (c.communes !== n - union || c.communes < 0) ecarts.push(`valide nommées n=${n}: ${JSON.stringify(c)}`); }
      // plages d'identifiants SPATIAUX (bien au-delà de n) : même règle, jamais comparés au cardinal
      const base = 300000, lp = l.map((x) => ({ u: 'c', n, x: U.encoder(x.x.map((y) => base + Number(y.slice(1))).sort((a, b) => a - b)) })), cp = U.comparerUnites(lp);
      if (union > n ? cp.etat !== 'incompatibles' : cp.communes !== n - union) ecarts.push(`plages n=${n} k=${k} e=${e} dec=${dec}: ${JSON.stringify(cp)}`);
    }
  }
  assert.deepEqual(ecarts, []); assert.deepEqual([impossibles, valides], [25, 35], 'configurations générées (nommées et plages spatiales, paires et triples)');
  assert.deepEqual(U.comparerUnites([{ u: 'c', n: 1, x: ['a'] }, { u: 'c', n: 1, x: ['b'] }]).etat, 'incompatibles', 'cas du rapport (avant : -1 sur 1)');
  assert.equal(U.comparerUnites([{ u: 'c', n: 1, x: ['a'] }, { u: 'c', n: 1, x: 'r:5' }]).etat, 'univers-differents', 'formes mêlées : non comparables');
  assert.equal(U.nombreJuge({ u: 'c', n: 1, x: ['a', 'b'] }), null, 'exclusions > univers : nombre inconnu, jamais négatif');
  assert.equal(U.nombreJuge({ u: 'c', n: 300, x: U.encoder([400000, 400001]) }), 298, 'identifiants spatiaux > cardinal : valides');
  // consommateur : comparabilité INDÉTERMINÉE, aucune unité commune négative
  const set = (x) => new Map([['a|x|direct', { fam: 'f.x.direct', j: 0, n: 1, u: { u: 'c', n: 1, x } }]]), p = C.comparabilite([set(['a']), set(['b'])])['f.x.direct'];
  assert.equal(p.demontree, false); assert.match(p.etat, /INDÉTERMINÉE.*contradictoires/); assert.ok(p.unitesCommunes >= 0);
  const q = C.comparabilite([set(['a']), set(['a'])])['f.x.direct']; assert.equal(q.demontree, true, 'mêmes exclusions : établie');
});

// ═══════════════ R116-01 — cohérence et complétude des attestations (P1) ═══════════════
test('R116-01 / R118 (G1 reconstruits) : six attestations contradictoires refusées par la porte ; cas nominal prêt', async () => {
  const { juger } = await imp('selftest/porte-r115.mjs'); const crypto = await import('node:crypto');
  const F = 'f.test.mjs', NOMS = ['R115-01 : a', 'R115-03 : c'], liste = NOMS.map((nom) => ({ nom, etat: 'réussi' }));
  const tap = liste.map((t, i) => `ok ${i + 1} - ${t.nom}`).join('\n') + '\n';
  const issues = (rouge) => NOMS.map((nom) => ({ nom, etat: nom === rouge ? 'échec' : 'réussi', assertion: nom === rouge }));
  const faute = (id, cause, rouge) => ({ id, cause, contrat: F, definition: id, vue: true, discriminant: true, executes: 2, contrats_rouges: [rouge], tests: issues(rouge) });
  const lieux = liste.map((t) => JSON.stringify({ nom: t.nom, fichier: F, etat: t.etat })).join('\n') + '\n'; // (R119) fichier de chaque test, relevé par la suite
  const nominal = () => ({ code: 'c', verificateur: 'v', regles: 'r', contrats: { [F]: '1' }, obligationsHash: 'o', planFautes: 'pf', causes: ['R115-01', 'R115-03'], p0: new Set(['R115-03']), java: [], mondes: ['B01@1.0'], attendues: ['x/B01'], tap, lieux,
    obligations: { tests: { 'R115-01 : a': 'réussi', 'R115-03 : c': 'réussi' }, fautes: ['R115-01#1', 'R115-03#1'] },
    suite: { code: 'c', verificateur: 'v', regles: 'r', obligations: 'o', code_inchange: true, sortie: 0, tests: 2, reussis: 2, echecs: 0, sautes: 0, liste, tap_sha256: crypto.createHash('sha256').update(tap).digest('hex'), lieux_sha256: crypto.createHash('sha256').update(lieux).digest('hex') },
    fautes: { verificateur: 'v', contrats: { [F]: '1' }, plan: 'pf', temoin: { complet: true, tests: 2, sautes: [], par_fichier: { [F]: NOMS } }, fautes: [faute('R115-01#1', 'R115-01', 'R115-01 : a'), faute('R115-03#1', 'R115-03', 'R115-03 : c')] },
    suivi: { causes: [{ id: 'R115-01', statut: 'RÉSOLU', gravite: 'P1' }, { id: 'R115-03', statut: 'RÉSOLU', gravite: 'P0' }] },
    registres: { 'B01@1.0': { contenu: 'k' } }, identites: { 'B01@1.0': { verificateur: 'v', registre: 'k', ecarts: 0, attendues: 7, statuts: { PASS: 5, NE: 2 }, non_evalues: { motif: 2 } } }, cellules: { 'x/B01': { verificateur: 'v', regles: 'r', mode: 'dev', convertisseur: 'x', problemes: [] } } });
  assert.deepEqual([juger(nominal()).code, juger(nominal()).manques, juger(nominal()).contraires], [0, [], []], 'nominal');
  const cas = {
    'NE négatif compensant un PASS excédentaire': (p) => { p.identites['B01@1.0'].statuts = { PASS: 8, NE: -1 }; p.identites['B01@1.0'].non_evalues = { motif: -1 }; },
    'PARTIAL négatif compensant un FAIL': (p) => { p.identites['B01@1.0'].statuts = { PASS: 5, NE: 2, FAIL: 1, PARTIAL: -1 }; },
    'faute dupliquée aux résultats contradictoires': (p) => { p.fautes.fautes.push({ ...faute('R115-01#1', 'R115-01', 'R115-03 : c'), vue: false, discriminant: false, tests: issues(null), contrats_rouges: [] }); },
    'témoin complet sans test': (p) => { p.fautes.temoin = { complet: true, tests: 0, sautes: [] }; },
    'issues supprimées, compteur inchangé': (p) => { p.fautes.fautes[0].tests = p.fautes.fautes[0].tests.slice(0, 1); },
    'test inexistant portant le bon préfixe': (p) => { const f = p.fautes.fautes[0]; f.tests = [...f.tests.filter((x) => x.etat !== 'échec'), { nom: 'R115-01 : inventé', etat: 'échec', assertion: true }]; f.contrats_rouges = ['R115-01 : inventé']; },
  };
  for (const [nom, alterer] of Object.entries(cas)) { const p = nominal(); alterer(p); const r = juger(p); assert.notEqual(r.code, 0, `${nom} : avant, prête`); assert.ok(r.contraires.length, `${nom} : preuve contraire nommée — ${JSON.stringify(r.manques)}`); }
  // témoin sans liste par fichier : rattachement non vérifiable = manque
  const p = nominal(); delete p.fautes.temoin.par_fichier; assert.equal(juger(p).code, 1);
});

// ═══════════════ C20 / A17 — fichiers personnalisés raids.dat (P1 conditionnel) ═══════════════
test('C20 / A17 / R118 (P3/A4 reconstruits) : un raids.dat LIBRE entre au registre ; les raids vanilla inactifs restent écartés, actifs gardés', async () => {
  const { autresDonneesSauvegardees } = await imp('families/world.mjs');
  const raids = (l) => ({ data: T.c({ raids: T.lc(l), nextAvailableID: T.i(1), tick: T.i(5) }), DataVersion: T.i(4790) }), libre = { data: T.c({ quest: T.i(42) }), DataVersion: T.i(4790) };
  const w = await W.mondeJava({ dat: { 'data/audit/raids.dat': libre, 'data/audit/unknown.dat': libre, 'data/raids.dat': raids([]), 'dimensions/minecraft/the_nether/data/minecraft/raids.dat': raids([]), 'dimensions/minecraft/the_end/data/minecraft/raids.dat': raids([T.c({ id: T.i(1) })]) } });
  const k = Object.keys(await autresDonneesSauvegardees(w)).sort();
  assert.ok(k.includes('data/audit/raids.dat'), `avant : ignoré — ${k}`); assert.ok(k.includes('data/audit/unknown.dat'), 'témoin');
  assert.ok(!k.includes('data/raids.dat') && !k.includes('dimension minecraft:the_nether/minecraft/raids.dat'), 'raids vanilla sans raid : écartés');
  assert.ok(k.includes('dimension minecraft:the_end/minecraft/raids.dat'), 'raids vanilla actifs : gardés');
  // disparition au retour : détectée par la famille
  const sub = (await W.sujetsDe('world', 'java', w)).filter((s) => /audit\/raids\.dat/.test(JSON.stringify(s.locator)));
  assert.ok(sub.length >= 1, 'sujet au registre');
  const sans = await W.mondeJava({ dat: { 'data/audit/unknown.dat': libre } }), res = await W.noter('world', sub, { source: { edition: 'java', world: w }, retour: await W.vue('java', sans) });
  assert.ok(res.some((x) => Object.values(x.res).some((a) => ['FAIL', 'PARTIAL'].includes(st(a.roundtrip)))), `disparition jugée perte : ${JSON.stringify(res.map((x) => Object.fromEntries(Object.entries(x.res).map(([a, v]) => [a, st(v.roundtrip)]))))}`);
});

// ═══════════════ R118-T01 — projection textuelle symétrique (P1 conditionnel) ═══════════════
test('R118-T01 (passe2 textes/livres reconstruits) : codes §x projetés des deux côtés à l’aller — scoreboard, livres (composant, détails tenus) ; retour exact ; vrai changement = FAIL', { skip: RAPPORTS }, async () => {
  // scoreboard : nom d'affichage d'un objectif
  const jSb = (display) => ({ ...javaWorld({}), savedData: async (n) => (n === 'scoreboard' ? { tag: T.c({ data: T.c({ Objectives: T.lc([T.c({ Name: T.str('o'), DisplayName: T.str(display) })]), PlayerScores: T.lc([]) }) }) } : null) });
  const bSb = (display) => bedrockWorld({ named: { scoreboard: T.c({ Entries: T.lc([]), Objectives: T.lc([T.c({ Name: T.str('o'), Criteria: T.str('dummy'), DisplayName: T.str(display), Scores: T.lc([]) })]), DisplayObjectives: T.lc([]) }) } });
  const nom = (l) => l.find((x) => x.subject.locator.kind === 'objective').res.display_name;
  const jb = async (a, b) => st(nom(await run('scoreboard', { source: jSb(a), sourceEdition: 'java', direct: view('bedrock', bSb(b)) })).direct);
  const bj = async (a, b) => st(nom(await run('scoreboard', { source: bSb(a), sourceEdition: 'bedrock', direct: view('java', jSb(b)) })).direct);
  assert.equal(await jb('Bonjour', '§aBonjour'), 'ADAPTED', 'J→B (avant : FAIL)'); assert.equal(await bj('§aBonjour', 'Bonjour'), 'ADAPTED', 'B→J (avant : FAIL)');
  assert.equal(await jb('Bonjour', 'Bonjour'), 'PASS'); assert.equal(await bj('§a§lBonjour', 'Bonjour'), 'ADAPTED', 'codes multiples'); assert.equal(await bj('§a', ''), 'ADAPTED', 'chaîne vide');
  assert.equal(await jb('Bonjour', '§aSalut'), 'FAIL', 'vrai changement'); assert.equal(await bj('§aBonjour', 'Salut'), 'FAIL');
  const rt = (await run('scoreboard', { source: bSb('§aBonjour'), sourceEdition: 'bedrock', roundtrip: view('bedrock', bSb('Bonjour')) })); assert.equal(st(nom(rt).roundtrip), 'FAIL', 'retour : exact (code perdu)');
  // livres tenus / au sol (détails, vraie famille entity) : les deux sens
  const { evaluate } = await imp('families/entity.mjs');
  const livreJ = (titre, pages, auteur = 'MCCB') => JSON.stringify({ id: 'minecraft:written_book', count: 1, components: { 'minecraft:written_book_content': { title: { raw: titre }, author: auteur, pages: pages.map((p) => ({ raw: p })) } } });
  const livreB = (titre, pages, auteur = 'MCCB') => JSON.stringify({ Name: 'minecraft:written_book', Count: 1, Damage: 0, tag: { title: titre, author: auteur, pages: pages.map((p) => ({ text: p })) } });
  const sol = async (srcEd, src, obs) => { const s = { id: 'T@1.0/entity/000001', locator: { dim: 'minecraft:overworld', pos: [0, 64, 0] }, expected: { id: 'minecraft:item', sem: { Item: src }, data: {} }, aspects: { item_details: { direct: 'DETAIL', roundtrip: 'NE:x' } } }; return st((await evaluate(s, { sourceEdition: srcEd, direct: { world: {} }, roundtrip: null, _entityMatch: { direct: new Map([[s.id, { facts: { id: 'minecraft:item', sem: { Item: obs } } }]]) } })).item_details.direct); };
  assert.equal(await sol('java', livreJ('Titre', ['Bonjour']), livreB('§aTitre', ['§aBonjour'])), 'PASS', 'J→B détails (avant : FAIL)');
  assert.equal(await sol('bedrock', livreB('§aTitre', ['§aBonjour', '§l§cDeux']), livreJ('Titre', ['Bonjour', 'Deux'])), 'PASS', 'B→J détails (avant : FAIL)');
  assert.equal(await sol('java', livreJ('Titre', ['Bonjour']), livreB('Titre', ['§aSalut'])), 'FAIL', 'page changée');
  assert.equal(await sol('java', livreJ('Titre', ['Bonjour']), livreB('§aAutre', ['Bonjour'])), 'FAIL', 'titre changé');
  assert.equal(await sol('java', livreJ('Titre', ['Bonjour'], 'Alice'), livreB('Titre', ['Bonjour'], '§aAlice')), 'FAIL', 'auteur : jamais projeté');
  // livre écrit en composant d'objet rangé (vraie famille item_stack) : J→B
  const jBook = (pages, titre = 'Titre') => T.c({ id: T.str('minecraft:written_book'), count: T.i(1), Slot: T.b(0), components: T.c({ 'minecraft:written_book_content': T.c({ title: T.c({ raw: T.str(titre) }), author: T.str('MCCB'), pages: T.lc(pages.map((p) => T.c({ raw: T.str(p) }))) }) }) });
  const bBook = (pages, titre = 'Titre') => T.c({ Count: T.b(1), Damage: T.s(0), Name: T.str('minecraft:written_book'), Slot: T.b(0), WasPickedUp: T.b(0), tag: T.c({ title: T.str(titre), author: T.str('MCCB'), pages: T.lc(pages.map((p) => T.c({ text: T.str(p) }))) }) });
  const src = javaWorld({ blockEntities: [T.c({ id: T.str('minecraft:barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc([jBook(['Bonjour'])]) })], blocks: { '0,64,0': { name: 'minecraft:barrel', props: {} } } });
  const comp = async (pages, titre) => { const c = await run('item_stack', { source: src, sourceEdition: 'java', direct: view('bedrock', bedrockWorld({ blockEntities: [T.c({ id: T.str('Barrel'), x: T.i(0), y: T.i(64), z: T.i(0), Items: T.lc([bBook(pages, titre)]) })] })) }); return st(c[0].res['component:minecraft:written_book_content'].direct); };
  assert.equal(await comp(['Bonjour']), 'PASS'); assert.equal(await comp(['§aBonjour'], '§bTitre'), 'ADAPTED', 'composant J→B (avant : FAIL)'); assert.equal(await comp(['§aSalut']), 'FAIL', 'page changée');
  // pupitre (contre-témoin) : inchangé
  const S = await imp('lib/nbt.mjs'); assert.equal(S.sansCodes('§a§lBonjour'), 'Bonjour'); assert.deepEqual(S.livreProjete({ title: '§aT', author: '§bA', pages: ['§cP'] }), { title: 'T', author: '§bA', pages: ['P'] });
});
