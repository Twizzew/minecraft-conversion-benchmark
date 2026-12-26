// R117 (R115-06, R115-07, R115-17) — CONTRAT COMMUN des preuves de différences, pour les douze familles.
// Une notation publique montre des EXTRAITS (listes et valeurs bornées, pour la lisibilité des rapports). Le banc de mutations, lui, doit comparer
// l'ensemble EXHAUSTIF des différences élémentaires : avec `MCCB_PREUVE_EXHAUSTIVE=1` (posé par banc-mutations/banc.mjs, jamais par une notation
// publique), `cap` ne tronque plus rien, le terrain condense ses listes de cellules (millions de positions possibles) en une EMPREINTE canonique
// exhaustive, et chaque verdict de perte porte l'attestation `exhaustive: true` (lib/status.mjs). Un consommateur ne tient une preuve pour
// exhaustive que sur cette attestation ET sur l'absence d'échantillon non attesté (banc-mutations/justesse.mjs, `exhaustive`).
import crypto from 'node:crypto';

/** Mode banc : preuves exhaustives (variable d'environnement lue à chaque appel : un même processus de test peut basculer). */
export const modeExhaustif = () => process.env.MCCB_PREUVE_EXHAUSTIVE === '1';
/** Extrait d'une liste ou d'un texte de preuve : borné en notation publique, ENTIER en mode banc. */
export const cap = (x, n) => (x == null || typeof x.slice !== 'function' || modeExhaustif() ? x : x.slice(0, n));
/**
 * Audit A4 (16/12/2026) : extraits APPARIÉS d'un attendu et d'un observé textuels. Bornés séparément, deux textes qui ne diffèrent qu'après la
 * borne montraient « attendu = observé » sous un échec (471 échecs de livres écrits) : l'extrait commence alors 40 caractères avant le premier
 * caractère différent, préfixé de sa position `[…n]`. Entiers en mode banc. Renvoie [extrait de a, extrait de b].
 */
export function capPaire(a, b, n) {
  if (modeExhaustif() || typeof a !== 'string' || typeof b !== 'string' || a === b) return [cap(a, n), cap(b, n)];
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (i < n) return [cap(a, n), cap(b, n)];
  const d = i - 40; return [`[…${d}]${a.slice(d, d + n)}`, `[…${d}]${b.slice(d, d + n)}`];
}
/**
 * Collecteur d'éléments de différence en FLUX (terrain : positions croissantes, ordre canonique fixé par le parcours du chunk). Garde au plus `max`
 * exemples à montrer ; compte tout ; en mode banc, empreinte SHA-256 de TOUS les éléments. `attestation()` : `{ sample_complet: true }` quand
 * l'extrait est la liste entière, `{ sample_exhaustif: { n, h } }` en mode banc sinon, rien (extrait tronqué non attesté) en notation publique.
 */
export function collecteur(max) {
  const a = [], banc = modeExhaustif(); let n = 0; const h = banc ? crypto.createHash('sha256') : null;
  Object.defineProperty(a, 'add', { value: (t) => { n++; if (a.length < max) a.push(t); if (h) h.update(`${t}\n`); } });
  let fin = null; Object.defineProperty(a, 'attestation', { value: () => (n <= a.length ? { sample_complet: true } : h ? { sample_exhaustif: (fin ||= { n, h: h.digest('hex'), ordre: 'positions croissantes' }) } : {}) });
  return a;
}

/**
 * R118 (R115-17) — ce qu'exige l'attestation d'exhaustivité d'un verdict de perte. Le mode banc DEMANDE des preuves exhaustives, il ne les certifie pas :
 * avant, `r()` apposait `exhaustive: true` à toute perte, y compris quand le producteur ne rendait qu'un COMPTEUR (carte : `pixels_differents: 1` pour un
 * pixel faux, déplacé ou d'une autre couleur ; sections de dimension personnalisée remplacées ou déplacées) — neutralité conclue à tort.
 * Chaque nombre d'une preuve de perte est classé : CONTEXTE (dénominateur, unités jugées, valeur observée unique) ou COMPTEUR DE DIFFÉRENCES, qui n'est
 * exhaustif qu'accompagné de l'ÉNUMÉRATION de ces différences (identité, position, valeurs) : liste entière, ou empreinte `{ n, h }` de la liste entière.
 * Un nombre NON CLASSÉ (producteur nouveau ou oublié) n'est jamais attesté : l'absence de preuve ne vaut pas neutralité.
 */
const CONTEXTE = new Set(['judged', 'not_judged', 'compared', 'compares', 'not_compared_count', 'sans_regle_count', 'ajouts_non_etablis_count', 'sans_porteur_count', 'sans_porteur_bedrock', 'sans_porteur_java',
  'sur', 'sections', 'of', 'attendus', 'offres', 'expected', 'matched', 'source', 'cible', 'commun', 'observed', 'attendu', 'expected_slot', 'found_in_slot', 'ticks', 'forced', 'associations_ambigues', 'differs_count']);
const ENUMERATIONS = { differing_count: ['differing_keys'], wrong_count: ['wrong'], extra_count: ['extra'], ecarts_count: ['ecarts'], scores_en_plus_count: ['scores_en_plus'], count: ['ajouts', 'ajoutees', 'joueurs'],
  pixels_differents: ['pixels'], differing_sections: ['sections_differentes'], sections_ajoutees: ['sections_differentes'], etats_differents: ['exemples_etats'], blocs: ['liste'], unites_ecartees: ['exemples'] };
/** Compteurs dont les différences sont les éléments de l'échantillon (`sample`) : exhaustifs si l'échantillon est attesté entier ou empreinté. */
const PAR_ECHANTILLON = new Set(['wrong', 'cellules_differentes', 'perdus_ou_changes', 'en_plus', 'chunks', 'dont_blocs_non_gardes']);
/** Nombres déduits d'une énumération déjà exigée par un autre compteur (artefacts : piles en double de chaque bloc listé). */
const DERIVES = { piles_en_double: 'blocs' };
/**
 * R119 (R115-17) — une ÉNUMÉRATION DE NOMS ne décrit pas une différence : `differing_keys: ["Score"]` est la même preuve pour Score 0 → 1 et 0 → 2, `["bannieres"]`
 * pour une bannière déplacée en x = 1 ou x = 2. Ces listes nomment des propriétés dont la valeur CIBLE n'est pas impliquée par le nom (au contraire d'une clé
 * perdue : absente). Elles ne sont attestées que si chaque différence nommée porte ses valeurs : échantillon OBJET (nom → [attendu, observé]) attesté entier et
 * au moins aussi long que les différences, ou empreinte `valeurs` (`valeursDe`) d'au moins autant de tuples (identité, attendu, observé).
 */
const NOMS_A_VALEURS = ['differing_keys', 'changed', 'added', 'proprietes_differentes', 'packs_modifies', 'packs_ajoutes', 'ajoutes'];
/** R119 (R115-17) — règles dont la preuve de perte est un RÉSUMÉ (« N entrée(s), contenu différent », « autre propriétaire ») : attestées seulement avec `valeurs`. */
const REGLES_RESUMEES = /^(player\.(stats|advancements)\.|donnees\.village_poi\.[a-z]+\.other-owner$)/;
const valeursOk = (v, n) => !!v && typeof v === 'object' && Number.isInteger(v.n) && v.n >= Math.max(1, n) && typeof v.h === 'string' && /^[0-9a-f]{64}$/.test(v.h);
/** Compteurs d'une preuve de perte sans énumération exhaustive (liste vide = attestable). `regle` : règle du verdict (résumés, R119). */
export function manquesExhaustivite(e, regle = '') {
  const m = [], ent = (v, n) => (Array.isArray(v) ? v.length >= n : !!v && typeof v === 'object' && v.n === n && typeof v.h === 'string');
  for (const [k, x] of Object.entries(e || {})) {
    if (typeof x !== 'number' || CONTEXTE.has(k) || x === 0) continue;
    // R119 (R115-17) : la CARDINALITÉ de l'échantillon est vérifiée (avant : `wrong: 2, sample: [un seul écart], sample_complet: true` était attesté)
    if (PAR_ECHANTILLON.has(k)) { if (!(Array.isArray(e.sample) && ((e.sample_complet === true && e.sample.length >= x) || (e.sample_exhaustif && typeof e.sample_exhaustif.h === 'string' && Number.isInteger(e.sample_exhaustif.n) && e.sample_exhaustif.n >= x)))) m.push(k); continue; }
    if (DERIVES[k]) { const base = DERIVES[k]; if (typeof e[base] !== 'number' || !ENUMERATIONS[base].some((f) => ent(e[f], e[base]))) m.push(k); continue; }
    if (!(ENUMERATIONS[k] || []).some((f) => ent(e[f], x))) m.push(k);
  }
  if (!e) return m;
  if (e.valeurs !== undefined && !valeursOk(e.valeurs, 1)) m.push('valeurs');
  const noms = Math.max(0, ...NOMS_A_VALEURS.map((k) => (Array.isArray(e[k]) ? e[k].length : 0)), ...(e.differing_keys !== undefined && typeof e.differing_count === 'number' ? [e.differing_count] : []));
  if (noms > 0) {
    const objet = e.sample && typeof e.sample === 'object' && !Array.isArray(e.sample) && e.sample_complet === true && Object.keys(e.sample).length >= noms;
    if (!objet && !valeursOk(e.valeurs, noms)) m.push(`valeurs de ${NOMS_A_VALEURS.filter((k) => Array.isArray(e[k]) && e[k].length).join(', ') || 'differing_keys'}`);
  }
  if (REGLES_RESUMEES.test(String(regle)) && !valeursOk(e.valeurs, 1) && !m.includes('valeurs')) m.push('valeurs (preuve résumée)');
  return m;
}
/** Sérialisation CANONIQUE d'une valeur de jeu : clés triées, entiers longs, tableaux typés ; `null` si impossible (structure cyclique…). */
export function canon(x) {
  try { return JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : ArrayBuffer.isView(v) && !(v instanceof DataView) ? Array.from(v, (y) => (typeof y === 'bigint' ? `${y}n` : y)) : v instanceof Map ? Object.fromEntries([...v].map(([a, b]) => [String(a), b])) : v instanceof Set ? [...v] : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((y) => [y, v[y]])) : v)) ?? 'undefined'; } catch { return null; }
}
/**
 * R119 (R115-17) — empreinte des VALEURS des différences, en mode banc seulement (la notation publique n'est pas alourdie) : `tuples` = [identité, attendu,
 * observé] (ensemble : l'ordre est indifférent), `n` = nombre de différences couvertes. Témoin et mutant partagent la source : des empreintes égales = les
 * mêmes valeurs observées pour les mêmes différences. Valeur non sérialisable : aucune empreinte (jamais d'attestation sur une preuve incomplète).
 */
export function valeursDe(tuples, n = tuples.length) {
  if (!modeExhaustif() || !tuples.length) return {};
  const l = tuples.map(canon); if (l.some((x) => x === null)) return {};
  const h = crypto.createHash('sha256'); for (const t of l.sort()) h.update(`${t}\n`); return { valeurs: { n, h: h.digest('hex') } };
}
/** Empreinte exhaustive d'une liste de différences élémentaires déjà dans un ordre CANONIQUE (positions croissantes) : `{ n, h }`. */
export function empreinteListe(l) { const h = crypto.createHash('sha256'); for (const t of l) h.update(`${t}\n`); return { n: l.length, h: h.digest('hex') }; }
