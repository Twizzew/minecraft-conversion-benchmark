// Banc de mutations — mesure de la JUSTESSE d'une détection (audit r114, C1). Module sans effet de bord : testé par
// selftest/closure/audit-r114-57.test.mjs.
import { unitesDe, nonJugesDe } from '../lib/couverture.mjs';
import { comparerUnites, decoder } from '../lib/unites.mjs';
import { manquesExhaustivite } from '../lib/preuve.mjs';
export const etat = (v) => (!v ? 'absent' : v.evaluated ? v.status : 'NE');
export const perte = (s) => s === 'FAIL' || s === 'PARTIAL';

// Audit r114 (C1) — le banc mesurait la RÉACTION du correcteur (« quelque chose a changé »), pas la JUSTESSE du verdict :
//  • un FAIL devenu PASS après une mutation destructrice comptait « détecté » ;
//  • un verdict déjà en perte dont seule la preuve changeait comptait « détecté » ;
//  • PARTIAL → FAIL n'était pas une détection ;
//  • un changement n'importe où (hors du sujet visé) suffisait.
// Chaque changement d'assertion est maintenant NOMMÉ (nature) et SITUÉ (sur la cible, global, hors cible) :
//   perte        conforme ou non évalué → FAIL / PARTIAL                                   → détection
//   aggravation  PARTIAL → FAIL, ou même verdict de perte avec PLUS d'écarts chiffrés        → détection
//   preuve       même verdict de perte, preuve différente sans écart de plus               → « preuve seule » (pas une détection)
//   amelioration FAIL / PARTIAL → conforme (ou FAIL → PARTIAL) : une mutation destructrice n'améliore rien → ANOMALIE
//   devenu-ne    évalué → non évalué                                                       → « non évaluée »
//   disparue     assertion présente au témoin, absente après                               → ANOMALIE
// Une détection compte si elle porte sur un sujet VISÉ (à 1,5 bloc ou dans le chunk de la cible) ou sur un sujet GLOBAL (sans
// position : par dimension ou par monde) ; une détection seulement ailleurs est « hors cible » (effet de bord), dite à part.
// Contre-audit r114 (A20) : l'ampleur ne se lit QUE sur des compteurs non tronqués — jamais sur la longueur des listes de preuve
// (échantillons tronqués : 1 puis 2 exemples de deux propriétés erronées donnaient 3 puis 4, une « détection » sans erreur de plus).
// Une liste sans son compteur rend l'ampleur INCONNUE (null) : la comparaison est alors « preuve seule », jamais une détection.
const NOMBRES = ['differing_count', 'ecarts_count', 'extra_count', 'wrong_count', 'added', 'chunks', 'chunks_en_plus', 'pixels_differents', 'perdus_ou_changes', 'en_plus', 'unites_ecartees', 'count', 'scores_en_plus_count', 'amputation', 'extension'];
const LISTE_DE = { differing_keys: 'differing_count', ecarts: 'ecarts_count', extra: 'extra_count', wrong: 'wrong_count', ajoutes: 'count', ajoutees: 'count', scores_en_plus: 'scores_en_plus_count' };
/** Compteurs EXHAUSTIFS d'écarts d'un verdict, chacun dans son unité ({ nom → nombre }), ou null si une liste n'a pas son compteur. */
export function compteurs(v) {
  const e = v?.evidence || {}, c = {};
  for (const k of NOMBRES) if (Number(e[k])) c[k] = Number(e[k]);
  if (typeof e.wrong === 'number' && e.wrong_count === undefined && e.wrong) c.wrong = e.wrong;
  for (const [liste, compteur] of Object.entries(LISTE_DE)) if (Array.isArray(e[liste]) && e[liste].length && e[compteur] === undefined) return null;
  // Mission 13/12 (L08) : `lost` / `changed` détaillent les clés que `differing_count` compte déjà (avant : leur seule présence rendait
  // l'ampleur inconnue — un four passé de 1 à 2 propriétés fausses n'était pas une aggravation).
  if (e.differing_count === undefined) for (const k of ['lost', 'changed']) if (Array.isArray(e[k]) && e[k].length) return null;
  if (typeof e.covered === 'number' && typeof e.of === 'number' && e.of > e.covered) c.non_couverts = e.of - e.covered;
  if (typeof e.matched === 'number' && typeof e.expected === 'number' && e.expected > e.matched) c.non_retrouves = e.expected - e.matched;
  return c;
}
export function ampleur(v) { const c = compteurs(v); return c && Object.values(c).reduce((a, b) => a + b, 0); }
/**
 * Sens d'un changement entre deux verdicts de perte : compteurs comparés UN À UN, dans leur unité (jamais une somme d'unités différentes) —
 * aucun ne baisse et un monte : aggravation ; l'inverse : amélioration ; sens contraires, égalité ou ampleur inconnue : « preuve » (non conclu).
 */
export function evolution(pa, va) {
  const a = compteurs(pa), b = compteurs(va); if (!a || !b) return 'preuve';
  let plus = 0, moins = 0; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (b[k] || 0) - (a[k] || 0); if (d > 0) plus++; else if (d < 0) moins++; }
  return plus && !moins ? 'aggravation' : moins && !plus ? 'amelioration' : 'preuve';
}
// Contre-audit r114 (A20) : la mutation est jugée sur la donnée et le niveau CIBLÉS — `aspectsVises` (facultatif) restreint la
// détection aux aspects que la mutation touche ; un changement sur un sujet GLOBAL n'est plus une détection de la propriété mutée
// (dit à part : `detectGlobal`). Détection, justesse et gravité restent trois mesures distinctes.
// Rapport F/G (G22) : `vises` = Set des sujets visés ; `'global'` = mutation volontairement globale (détection sur tout sujet, filtre
// d'aspect compris) ; `null` = cible LOCALE INTROUVABLE — aucune détection possible, les changements sont rendus comme effets collatéraux
// (avant : tout changement du monde comptait comme détection et le filtre d'aspect était sans effet).
const entreesAuPoint = (v, cible) => (Array.isArray(v?.evidence?.sample) ? v.evidence.sample : []).map(String).filter((t) => {
  const x = /^(-?\d+) (-?\d+) (-?\d+)\b/.exec(t); if (!x) return false; const p = x.slice(1).map(Number);
  return cible.sous_chunk ? p.every((n, i) => Math.floor(n / 16) === cible.sous_chunk[i]) : Math.hypot(...p.map((n, i) => n - cible.pos[i])) <= 1.5;
});
/** La preuve d'un sujet de CHUNK cite-t-elle la position mutée (à 1,5 bloc, ou dans le sous-chunk muté) ? */
export const preuveAuPoint = (v, cible) => entreesAuPoint(v, cible).length > 0;
/**
 * Mission 13/12 (Q04), R115-06 — une perte NOUVELLE a-t-elle lieu au point muté ? Réponse par différence entre témoin et mutant, position par position, et
 * seulement sur des preuves COMPLÈTES des deux côtés (toutes les erreurs du chunk citées : notation ciblée `--preuve-complete`, voir banc.mjs).
 *   true  : une position du point, juste au témoin, est en erreur chez le mutant ;
 *   false : aucune (erreur déjà là, même devenue autre ; erreur réparée ; erreur ailleurs) ;
 *   null  : une des deux preuves est un échantillon tronqué — INDÉTERMINÉ. Avant, une erreur citée au point après mutation, quand d'autres erreurs du point
 *           étaient citées avant, suffisait : une erreur préexistante devenue visible dans l'échantillon passait pour une détection.
 */
const positionDe = (t) => /^(-?\d+ -?\d+ -?\d+)\b/.exec(t)?.[1];
/**
 * R116 (lot E, T06) — l'état AVANT mutation des unités visées est-il établi ? Unités de cellules (terrain) : identifiant = (sy + 64) × 4096 + indice dans
 * la section (families/terrain.mjs) ; une unité visée dans l'ensemble des EXCLUES, ou des exclusions non identifiées, = état inconnu. Sans identité des
 * unités : seul un témoin évalué SANS aucune unité non jugée établit l'état. « Aucune erreur constatée » n'est pas « correct » (avant : section non décodée
 * au témoin, chunk supprimé au mutant → détection ciblée créditée).
 */
const idsZone = (cible) => {
  const ids = [], id = (x, y, z) => (Math.floor(y / 16) + 64) * 4096 + (((y & 15) << 8) | ((z & 15) << 4) | (x & 15));
  if (cible.sous_chunk) { const [sx, sy, sz] = cible.sous_chunk; for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) ids.push(id(sx * 16 + x, sy * 16 + y, sz * 16 + z)); return ids; }
  const [px, py, pz] = cible.pos.map(Math.round); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) if (Math.hypot(dx, dy, dz) <= 1.5) ids.push(id(px + dx, py + dy, pz + dz)); return ids;
};
export function etatAvantInconnu(pa, cible) {
  if (!pa) return true; const e = pa.evidence || {}, u = e.unites;
  if (u && /^cellules/.test(String(u.u)) && cible && (cible.sous_chunk || cible.pos)) {
    if (u.x === null) return true; if (!u.x) return false;
    let ex; try { ex = Array.isArray(u.x) ? u.x.map((v) => [Number(v), Number(v)]) : decoder(u.x); } catch { return true; } // R117b (F04 rejoué) : exclusions illisibles = état initial inconnu, jamais une exception
    return idsZone(cible).some((i) => ex.some(([a, b]) => i >= a && i <= b));
  }
  return !pa.evaluated || Number(e.not_judged || 0) > 0 || Number(e.not_compared_count || 0) > 0;
}
export function changementAuPoint(pa, va, cible) {
  const absent = (v) => v?.evidence?.observed === 'chunk-missing';
  if (absent(pa)) return false; if (tronque(pa)) return null;
  if (etatAvantInconnu(pa, cible)) return null; // (R116, T06) unité visée non jugée au témoin : aucune détection, jamais une preuve
  // chunk entier perdu : perte NOUVELLE au point seulement si le point lui-même était juste au témoin (preuve complète : ses erreurs sont toutes connues).
  // R117 (R115-06) : avant, une erreur déjà présente à la cellule mutée était créditée dès que le chunk disparaissait.
  if (absent(va)) return pointJusteAuTemoin(pa, cible);
  if (tronque(va)) return null;
  const a = new Set(entreesAuPoint(pa, cible).map(positionDe)); return entreesAuPoint(va, cible).some((t) => !a.has(positionDe(t)));
}
/** R117b — réponse de `situe` à partir de `changementAuPoint` : seule 'nouvelle' prouve une perte nouvelle au point ; `true` seul = « sur la cible ». */
export const auPoint = (x) => (x === true ? 'nouvelle' : x);
/** R117 — la cellule EXACTE visée (ou, pour un sous-chunk, au moins une de ses cellules) est-elle juste dans une preuve complète du témoin ? */
function pointJusteAuTemoin(pa, cible) {
  const fausses = new Set(entreesAuPoint(pa, cible).map(positionDe));
  if (cible.sous_chunk) return fausses.size < 4096;
  return !fausses.has(cible.pos.map(Math.round).join(' '));
}
export const tronque = (v) => { const e = v?.evidence || {}, l = Array.isArray(e.sample) ? e.sample.length : 0; const n = [e.wrong, e.added].filter((x) => typeof x === 'number'); return perte(etat(v)) && e.sample_complet !== true && (n.length ? Math.max(...n) > l : true); };

/**
 * R117 (contrat A, R115-06/07/17) — DIFFÉRENCES ÉLÉMENTAIRES d'un verdict : identité stable (sujet|aspect|jambe = la clé), statut, gravité, unités, et l'ENSEMBLE
 * des différences (propriété nommée par son unité, valeurs attendue et observée, classe). Deux formes canoniques égales = mêmes différences, permutations
 * comprises (les listes de différences sont des ENSEMBLES ; les valeurs gardent leur ordre). L'extrait d'un échantillon empreinté est remplacé par son
 * empreinte exhaustive. Une égalité ne vaut que si les deux preuves sont EXHAUSTIVES (`exhaustive`).
 */
const ENSEMBLES = new Set(['sample', 'differing_keys', 'strict_differing_keys', 'lost', 'changed', 'added', 'ecarts', 'wrong', 'extra', 'ajouts', 'ajoutees', 'joueurs', 'scores_en_plus', 'objectifs_en_plus', 'liste', 'compteurs_du_jeu', 'non_juges_exemples', 'effet_non_mesure', 'exemples_etats', 'not_compared', 'unproven_in_target', 'cles_inconnues_du_jeu', 'sections_differentes']);
// prose explicative (aucune différence, aucune unité) : hors de la forme canonique — « seule la prose change » reste neutre
const PROSE = new Set(['note', 'portee']);
const trie = (x) => (Array.isArray(x) ? x.map(trie) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, trie(x[k])])) : x);
export function canonique(v) {
  if (!v) return 'absent';
  const e = v.evidence || {}, ev = {};
  for (const k of Object.keys(e).sort()) { if ((k === 'sample' && e.sample_exhaustif) || PROSE.has(k)) continue; const x = e[k]; ev[k] = ENSEMBLES.has(k) && Array.isArray(x) ? x.map((y) => JSON.stringify(trie(y))).sort() : trie(x); }
  return JSON.stringify([v.evaluated === true, v.status ?? null, v.rule ?? null, v.reason ?? null, ev]);
}
// listes de différences et leur compteur EXHAUSTIF : une liste plus courte que son compteur est un extrait
const LISTE_COMPTEE = { differing_keys: 'differing_count', ecarts: 'ecarts_count', wrong: 'wrong_count', extra: 'extra_count', ajouts: 'count', ajoutees: 'count', joueurs: 'count', scores_en_plus: 'scores_en_plus_count', not_compared: 'not_compared_count' };
/**
 * R117 — la preuve d'un verdict de PERTE est-elle exhaustive ? Échantillon attesté entier (`sample_complet`) ou empreinté (`sample_exhaustif`), aucune liste
 * plus courte que son compteur ; `attestation` (banc) : et attestation du mode banc (`exhaustive: true`, lib/status.mjs) — les extraits de valeurs bornés
 * d'une notation publique ne se voient pas autrement. Un verdict sans perte n'a pas de différence à énumérer.
 */
export function exhaustive(v, { attestation = false } = {}) {
  if (!perte(etat(v))) return true;
  const e = v.evidence || {};
  if ('sample' in e && e.sample_complet !== true && !e.sample_exhaustif) return false;
  for (const [l, c] of Object.entries(LISTE_COMPTEE)) if (Array.isArray(e[l]) && typeof e[c] === 'number' && e[l].length < e[c]) return false;
  // R118 (R115-17) : l'attestation ne se croit pas sur parole — chaque compteur de différences doit être énuméré (lib/preuve.mjs)
  return !attestation || (e.exhaustive === true && !manquesExhaustivite(e, v.rule).length); // (R119) et la règle : preuves résumées
}

/**
 * R115-17 — NEUTRALITÉ d'une mutation sans effet en jeu : le contrôle doit rendre le même verdict ET rester aussi clairvoyant. Rend la liste des violations
 * (vide = neutre) sur toutes les assertions des jambes notées : assertion disparue ou apparue, statut changé (PASS devenu NOT_APPLICABLE, UNSUPPORTED ou non
 * évalué compris), gravité déclarée changée, ampleur changée, unités jugées en moins ou autres (PASS → PASS avec 10 puis 1 unités). `attendu(cle, avant,
 * après)` : seules non-évaluations prévues par la mutation, une par une. Avant : « invisible », « preuve seule » et « non évaluée » valaient neutralité.
 */
// R117 (R115-17) : la décision porte sur les formes CANONIQUES (jamais l'égalité d'une sérialisation : avant, deux échantillons tronqués identiques
// court-circuitaient tout contrôle, l.109) ; égales mais non exhaustives = neutralité NON DÉMONTRÉE ; différentes = violation, toujours nommée.
// `attestation` : exiger l'attestation du mode banc (banc.mjs).
export function neutralite(avant, apres, niveaux, attendu = () => false, { attestation = false } = {}) {
  const out = [];
  for (const k of new Set([...avant.keys(), ...apres.keys()])) {
    if (!niveaux.includes(k.split('|')[2])) continue; const pa = avant.get(k), va = apres.get(k); const noter = (quoi) => out.push({ cle: k, quoi });
    if (canonique(pa) === canonique(va)) { if (!exhaustive(pa, { attestation }) || !exhaustive(va, { attestation })) noter('preuve non exhaustive : égalité des différences non démontrée'); continue; }
    if (attendu(k, pa, va)) continue; const n0 = out.length;
    const a = etat(pa), b = etat(va); if (a !== b) { noter(`${a} → ${b}${b === 'NE' ? ` (${va?.reason})` : ''}`); continue; }
    if (a === 'NE' && pa.reason !== va.reason) { noter(`motif ${pa.reason} → ${va.reason}`); continue; }
    for (const q of ['minor_only', 'technical_only']) if (!!pa?.evidence?.[q] !== !!va?.evidence?.[q]) noter(`gravité : ${q} ${!!pa?.evidence?.[q]} → ${!!va?.evidence?.[q]}`);
    const u = unitesDe(pa), v = unitesDe(va); for (const q of ['juges', 'non', 'incompatibles']) if ((u[q] ?? 0) !== (v[q] ?? 0)) noter(`unités ${q} : ${u[q] ?? 0} → ${v[q] ?? 0}`);
    const ua = pa?.evidence?.unites, ub = va?.evidence?.unites; if ((ua || ub) && comparerUnites([ua, ub]).etat !== 'identiques' && JSON.stringify(ua) !== JSON.stringify(ub)) noter('unités jugées : ensembles différents');
    if (perte(a) && JSON.stringify(compteurs(pa)) !== JSON.stringify(compteurs(va))) noter('ampleur de la perte changée');
    // R116 (lot E, T07/T08) : mêmes compteurs ne suffisent pas — les différences ÉLÉMENTAIRES (clés, pertes, ajouts, classes de gravité par clé, positions
    // des écarts) doivent être les mêmes ; une preuve d'écarts tronquée ne permet pas de le démontrer (neutralité indéterminée, donc refusée)
    if (perte(a)) {
      const ea = pa?.evidence || {}, eb = va?.evidence || {};
      for (const q of ['differing_keys', 'lost', 'changed', 'added', 'ecarts', 'key_detail', 'differs']) if (JSON.stringify(ea[q] ?? null) !== JSON.stringify(eb[q] ?? null)) noter(`différences élémentaires changées (${q})`);
      if (Array.isArray(ea.sample) || Array.isArray(eb.sample)) {
        if (tronque(pa) || tronque(va)) noter('écarts échantillonnés : neutralité non démontrable');
        else if (JSON.stringify([...(ea.sample || [])].map(String).sort()) !== JSON.stringify([...(eb.sample || [])].map(String).sort())) noter('écarts déplacés ou changés');
      }
      if (!exhaustive(pa, { attestation }) || !exhaustive(va, { attestation })) noter('preuve non exhaustive : différences non comparables');
    }
    if (out.length === n0) noter('différences élémentaires changées (forme canonique : propriété, valeur ou classe)');
  }
  return out;
}
// `situe(id, verdict après, verdict avant)` (facultatif) : true / 'nouvelle' = perte nouvelle PROUVÉE à l'unité visée (changementAuPoint) ; 'cible' = sujet visé
// sans localisation plus fine (R117) ; faux = le sujet visé change, mais ailleurs qu'au point muté → hors cible ;
// null = la preuve ne permet pas de le dire → « cible-indeterminee », jamais une détection.
// R115-09 : `niveauxVises` — jambe(s) que la mutation touche. Un changement sur une autre jambe est dit à part (`autreJambe`), jamais une détection : avant,
// une mutation du retour était créditée d'une dégradation de l'aller.
/**
 * R117 (R115-06) — TRANSITION démontrée. Une perte nouvelle exige que l'unité perdue ait été JUGÉE CONSERVÉE au témoin : statut sain (PASS, ADAPTED) — jamais
 * non évalué, absent, non applicable ou non supporté (avant : 4 × 48 transitions créditées) — et, si le témoin a des unités non jugées, la preuve que la
 * différence observée n'en touche aucune (noms des deux côtés, listes complètes). Cellules de terrain : jugées au point par `situe` (etatAvantInconnu).
 * true : couverte ; null : inconnu (détection indéterminée, jamais créditée).
 */
const SAINS = new Set(['PASS', 'ADAPTED']);
const complete = (l, n) => Array.isArray(l) && (typeof n !== 'number' || l.length >= n);
// R118 (R115-06) : IDENTITÉ EXACTE des unités — un nom n'est jamais découpé au premier espace ou deux-points, ni privé de son suffixe `#n` (avant :
// `minecraft:custom_data` non jugé devenait `minecraft`, `has space` devenait `has`, `key#1` devenait `key` d'un seul côté : la différence passait pour
// indépendante et la perte était créditée). Une unité et ses parties (`CookingTimes` / `CookingTimes#1`, `a` / `a.b`, `a/b`, `a[0]`) sont LIÉES : toute
// différence liée à une unité non jugée, ou dont le lien est incertain, laisse la couverture inconnue.
// R119 (R115-06) : la couverture du témoin vient du contrat COMMUN (lib/couverture.mjs, `nonJugesDe`) — toutes les représentations, jamais une lecture locale
function nomsNonJuges(pa) {
  const e = pa?.evidence || {}, c = nonJugesDe(pa); if (!c) return null;
  if (Array.isArray(e.not_compared) && !complete(e.not_compared, e.sans_regle_count)) return null;
  if (Array.isArray(e.ajouts_non_etablis) && !complete(e.ajouts_non_etablis, e.ajouts_non_etablis_count)) return null;
  return c.noms.size >= c.n ? c.noms : null;
}
function nomsDifferences(e) {
  const noms = new Set(), nom = (x) => noms.add(String(x));
  if (Array.isArray(e.differing_keys)) { if (!complete(e.differing_keys, e.differing_count)) return null; e.differing_keys.forEach(nom); }
  for (const k of ['lost', 'changed']) if (Array.isArray(e[k])) e[k].forEach(nom);
  if (e.sample && typeof e.sample === 'object' && !Array.isArray(e.sample)) { if (e.sample_complet !== true && !e.exhaustive) return null; Object.keys(e.sample).forEach(nom); }
  if (Array.isArray(e.ecarts)) { if (!complete(e.ecarts, e.ecarts_count)) return null; for (const x of e.ecarts) { if (!x?.detail) return null; nom(x.detail); } } // (R118) écart sans identité : association impossible
  return noms.size ? noms : null;
}
/** R118 (R115-06) — deux identités d'unités se recouvrent-elles ? Égales, ou l'une est une partie de l'autre (séparateurs de chemin `#`, `.`, `/`, `[`). */
export const lies = (a, b) => a === b || [[a, b], [b, a]].some(([x, y]) => x.length > y.length && x.startsWith(y) && '#./['.includes(x[y.length]));
/**
 * R118 (R115-06) — la perte observée chez le mutant est-elle rattachée à une unité JUGÉE au témoin ? `cibles` : unités que la mutation altère (obligation
 * `proprietes`). true : couverte ; null : inconnu (jamais crédité).
 *   témoin sans unité non jugée : couverte (la cible, quelle qu'elle soit, a été jugée) ;
 *   sinon, sans cibles déclarées : INCONNU — une unité indépendante peut être jugeable sans que la cible le soit (avant : créditée dès que la
 *     différence évitait les noms non jugés) ;
 *   avec cibles : chaque cible jugée au témoin (liée à aucune unité non jugée), et la différence observée touche une cible et aucune unité non jugée.
 */
export function couverteAuTemoin(pa, va, cibles = null) {
  const e = pa?.evidence || {}, cv = nonJugesDe(pa); if (!cv) return null; // (R119, R115-06) couverture incohérente ou non identifiée : inconnue
  if (cv.n === 0) return true;
  if (typeof e.unites?.x === 'string' || /^cellules/.test(String(e.unites?.u ?? ''))) return true; // (cellules : `situe`)
  if (!Array.isArray(cibles) || !cibles.length) return null;
  const nj = nomsNonJuges(pa), d = nomsDifferences(va?.evidence || {}); if (!nj || !d) return null;
  const c = cibles.map(String), touche = (x) => [...nj].some((y) => lies(x, y));
  if (c.some(touche) || [...d].some(touche)) return null;
  return [...d].some((x) => c.some((y) => lies(x, y))) ? true : null;
}
// R117 (R115-06) : `obligation` = ce que l'obligation ORIGINALE de la mutation admet — `aggravation: true` pour créditer l'aggravation d'une perte préexistante
// (sinon dite à part, « aggravation-non-admise », jamais une détection). Une perte prouvée de l'unité visée (`situe` → 'nouvelle') est une perte, pas une aggravation.
export function comparer(avant, apres, niveaux, vises0, positionnes, aspectsVises = null, situe = null, niveauxVises = null, obligation = {}) {
  const global = vises0 === 'global', vises = global ? null : vises0, introuvable = !global && !vises0;
  const lignes = [];
  const surCible = (id, v, pa, k) => { const x = v && situe ? situe(id, v, pa, k) : true; return x === null ? 'cible-indeterminee' : x ? 'cible' : 'hors-cible'; };
  const lieu = (id, v, pa, k) => (vises?.has(id) ? surCible(id, v, pa, k) : positionnes?.has(id) ? 'hors-cible' : 'global');
  for (const [k, va] of apres) {
    const [id, , L] = k.split('|'); if (!niveaux.includes(L)) continue;
    const pa = avant.get(k); const a = etat(pa), b = etat(va);
    if (a === b && pa?.reason === va.reason && JSON.stringify(pa?.evidence ?? null) === JSON.stringify(va.evidence ?? null)) continue;
    let nature;
    if (perte(b) && !perte(a)) nature = SAINS.has(a) && couverteAuTemoin(pa, va, obligation.proprietes) === true ? 'perte' : 'perte-sans-etat-initial';
    else if (perte(a) && perte(b) && vises?.has(id) && situe?.(id, va, pa, k) === 'nouvelle') nature = 'perte'; // (R115-06) unité visée juste au témoin, fausse au mutant (`auPoint(changementAuPoint(…))` = 'nouvelle') : perte NOUVELLE prouvée au point. R117b (matrice F02 de l'auditeur rejouée) : un `true` nu dit seulement « sur la cible », jamais une preuve (avant : PARTIAL→FAIL et FAIL→PARTIAL crédités)
    else if (a === 'PARTIAL' && b === 'FAIL') nature = 'aggravation';
    else if (perte(a) && a === b && !!pa?.evidence?.minor_only !== !!va.evidence?.minor_only) nature = pa?.evidence?.minor_only ? 'aggravation' : 'amelioration'; // 13/12/2026 : perte MINEURE devenue une vraie perte (ou l'inverse) — la gravité publiée change
    else if (perte(a) && a === b) nature = evolution(pa, va); // (G21) moins d'écarts après une mutation destructrice : à expliquer, pas une simple « preuve »
    else if (perte(a) && (b === 'PASS' || b === 'ADAPTED' || (a === 'FAIL' && b === 'PARTIAL'))) nature = 'amelioration';
    else if (b === 'NE' && a !== 'NE') nature = 'devenu-ne';
    else nature = 'autre';
    if (nature === 'aggravation' && !obligation.aggravation) nature = 'aggravation-non-admise';
    const [, asp] = k.split('|');
    lignes.push({ cle: k, avant: a, apres: b, nature, lieu: niveauxVises && !niveauxVises.includes(L) ? 'autre-jambe' : introuvable ? 'sans-cible' : vises ? ((l) => (aspectsVises && !aspectsVises.has(asp) && /^cible/.test(l) ? 'cible-autre-aspect' : l))(lieu(id, va, pa, k)) : aspectsVises && !aspectsVises.has(asp) ? 'cible-autre-aspect' : 'global', preuve: JSON.stringify(va.evidence ?? va.reason ?? '').slice(0, 220), ...(b === 'NE' && a === 'NE' ? { raison: `${pa?.reason} → ${va.reason}` } : {}) });
  }
  for (const [k, pa] of avant) { const [id, , L] = k.split('|'); if (niveaux.includes(L) && !apres.has(k)) lignes.push({ cle: k, avant: etat(pa), apres: 'absent', nature: 'disparue', lieu: niveauxVises && !niveauxVises.includes(L) ? 'autre-jambe' : introuvable ? 'sans-cible' : vises ? lieu(id) : 'global', preuve: '' }); }
  const de = (n, l) => lignes.filter((x) => n.includes(x.nature) && (!l || l.includes(x.lieu)));
  const CHANGEMENTS = ['perte', 'aggravation', 'aggravation-non-admise', 'perte-sans-etat-initial']; // (R117) effets HORS de la cible : dits à part, quelle que soit leur nature
  // R117 : perte sans état initial démontré sur la cible (ou sur un sujet global d'une mutation globale) = détection INDÉTERMINÉE ; aggravation que l'obligation
  // n'admet pas = autre mécanisme, dit à part
  const surLaCible = vises ? ['cible', 'cible-indeterminee'] : ['global'];
  // (localisation inconnue au point : indéterminée quelle que soit la nature du changement)
  return { lignes, sansEtatInitial: de(['perte-sans-etat-initial']), autreMecanisme: de(['aggravation-non-admise'], vises ? ['cible'] : ['global']), detect: de(['perte', 'aggravation'], vises ? ['cible'] : ['global']), detectGlobal: vises ? de(CHANGEMENTS, ['global']) : [], collaterales: de(CHANGEMENTS, ['cible-autre-aspect']), horsCible: de(CHANGEMENTS, ['hors-cible', 'sans-cible']), indeterminees: [...de(['perte', 'aggravation', 'aggravation-non-admise'], ['cible-indeterminee']), ...de(['perte-sans-etat-initial'], surLaCible)], introuvable, autreJambe: lignes.filter((x) => x.lieu === 'autre-jambe'), preuves: de(['preuve']), ameliorations: de(['amelioration', 'disparue']), ne: de(['devenu-ne']), autres: de(['autre']) };
}

