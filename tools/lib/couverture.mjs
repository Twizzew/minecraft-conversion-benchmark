// Contre-audit r114 (A02) — COUVERTURE INTERNE des verdicts agrégés, par famille.aspect.niveau (lue par oracles/evaluate.mjs et
// publiée par le comparatif). Avant, seules `compared`/`judged` et `not_compared_count`/`not_judged` étaient lues : `compares:10,
// not_judged:90` devenait 0 jugé / 90 non jugés, `unproven_in_target` et `non_juges` étaient perdus ; les sujets non évalués et
// non applicables n'avaient aucun dénominateur. Les unités restent propres à chaque famille.aspect (jamais additionnées entre
// familles : blocs, propriétés, cellules, conditions d'offre…).
// Rapport F/G (F16) : les unités INTERNES comptent quel que soit le statut global — un verdict « non évalué » qui porte `judged: 90,
// not_judged: 10` a bien jugé 90 unités (avant : 0 / 0). (G12) `proprietes_non_jugees` : propriétés de bloc exclues de la comparaison
// (recalculées par le jeu, orientation non établie), par nom — publiées à part, jamais mêlées aux cellules.
// R115-07 : trois parts sans recouvrement — jugées, non jugées, INCOMPATIBLES (sans porteur dans l'autre édition) — et les sujets dont
// l'appariement est approché (plus de 250 entités liées) ; R115-03 : identité exacte des unités jugées (lib/unites.mjs).
import { nombreJuge, comparerUnites, defautsUnites } from './unites.mjs';
const JUGES = ['judged', 'compared', 'compares'], NON = ['not_judged', 'not_compared_count', 'non_juges', 'unproven_in_target'];
const ECARTS = ['wrong', 'wrong_count', 'ecarts_count', 'differing_count'];
const nombre = (e, cles) => { for (const k of cles) { const x = e[k]; if (typeof x === 'number' && Number.isFinite(x)) return x; if (Array.isArray(x)) return x.length; } return undefined; };
/**
 * Unités d'une preuve : { juges, non, incompatibles } (null = la preuve n'a pas d'unité de ce genre). UNE lecture pour tous : résumé, recomptage,
 * comparatif (mission 13/12, Q02 / X01 : avant, trois copies de cette règle).
 */
export const unitesDe = (res) => { const e = res?.evidence || {}; return { juges: nombre(e, JUGES) ?? null, non: nombre(e, NON) ?? null, incompatibles: typeof e.sans_porteur_count === 'number' ? e.sans_porteur_count : null }; };
const FAVORABLE = new Set(['PASS', 'ADAPTED']);
/**
 * R119 (R115-06) — UNITÉS NON JUGÉES d'un verdict, toutes représentations valides lues ENSEMBLE (même contrat que la couverture publiée) : compteurs
 * `not_judged`, `not_compared_count`, `non_juges` (nombre ou liste), `unproven_in_target` ; exclusions de l'identité des unités (`unites.x` : noms, ou cellules
 * dont le nombre se déduit de l'univers). Rend `{ n, noms }` : n = la plus grande de ces mesures, noms = les unités non jugées NOMMÉES par la preuve ; `null`
 * quand la couverture n'est pas démontrable (preuve incohérente, exclusions non identifiées `x: null`, ensemble illisible). Avant (banc), seuls `not_judged`
 * et `not_compared_count` étaient lus : `non_juges: 1` ou `unites.x: ['p']` passaient pour une couverture complète.
 */
const NOMS_NON_JUGES = ['non_juges', 'unproven_in_target', 'not_compared', 'ajouts_non_etablis', 'cles_inconnues_du_jeu', 'proprietes_non_jugees'];
export function nonJugesDe(res) {
  const e = res?.evidence || {}; if (incoherences(res).length) return null;
  const tailles = [], noms = new Set(), u = e.unites;
  for (const k of NON) { const x = e[k]; if (typeof x === 'number') tailles.push(x); else if (Array.isArray(x)) tailles.push(new Set(x.map(String)).size); }
  if (u && typeof u === 'object' && !Array.isArray(u.j)) {
    if (u.x === null) return null;
    if (Array.isArray(u.x)) { tailles.push(new Set(u.x.map(String)).size); u.x.forEach((y) => noms.add(String(y))); }
    else if (u.x !== undefined) { const j = nombreJuge(u); if (j === null || typeof u.n !== 'number') return null; tailles.push(u.n - j); }
  }
  for (const k of NOMS_NON_JUGES) { const x = e[k]; if (Array.isArray(x)) x.forEach((y) => noms.add(String(y))); else if (k === 'proprietes_non_jugees' && x && typeof x === 'object') Object.keys(x).forEach((y) => noms.add(y)); }
  return { n: Math.max(0, ...tailles), noms };
}
/**
 * Mission 13/12 (Q02) — une preuve de couverture INCOHÉRENTE ne se publie pas. Rend la liste des défauts d'un verdict : compteur qui n'est
 * pas un entier positif ou nul, deux noms du même compteur en désaccord, plus d'écarts que d'unités jugées. R115-07 : et le verdict lui-même —
 * favorable avec des écarts comptés, favorable sans AUCUNE unité jugée alors que des unités ne le sont pas, part supérieure au tout, identité des
 * unités (lib/unites.mjs) en désaccord avec leur nombre. Les unités de familles différentes ne sont jamais rapprochées.
 */
// R116 (lot C, T03) : compteurs dont la valeur DOIT être un entier ≥ 0 (un tableau n'y est admis que pour les listes d'exemples ou d'écarts nommées ci-dessous)
const COMPTEURS = [...JUGES, 'not_judged', 'not_compared_count', 'sans_porteur_count', 'wrong_count', 'ecarts_count', 'differing_count', 'extra_count']; // (champs polysémiques — expected, count, added… — exclus : sans schéma, pas de règle globale)
const LISTES_ADMISES = new Set(['wrong', 'non_juges']);
// Preuve qui ne porte QUE des compteurs (aucune autre trace d'écart) : un verdict de perte y exige un écart compté (U09)
const SEULEMENT_COMPTEURS = new Set([...JUGES, 'not_judged', 'not_compared_count', 'non_juges', 'wrong', 'wrong_count', 'ecarts_count', 'differing_count', 'unites', 'sample', 'sample_complet']);
export function incoherences(res) {
  const e = res?.evidence || {}, pb = [];
  for (const k of [...COMPTEURS, 'wrong', 'non_juges']) { const x = e[k]; if (x === undefined || x === null) continue; if (typeof x === 'number') continue; if (Array.isArray(x) && LISTES_ADMISES.has(k)) continue; pb.push(`${k} n'est pas un compteur (${JSON.stringify(x).slice(0, 30)})`); }
  if (typeof e.non_juges === 'number' && !(Number.isInteger(e.non_juges) && e.non_juges >= 0)) pb.push(`non_juges = ${e.non_juges}`);
  for (const k of [...JUGES, 'not_judged', 'not_compared_count', 'sans_porteur_count', 'covered', 'of', 'matched', 'expected', ...ECARTS]) { const x = e[k]; if (typeof x === 'number' && !(Number.isInteger(x) && x >= 0)) pb.push(`${k} = ${x}`); }
  for (const l of [JUGES, ['not_judged', 'not_compared_count', 'non_juges']]) { const v = [...new Set(l.map((k) => e[k]).filter((x) => typeof x === 'number'))]; if (v.length > 1) pb.push(`${l.join(' / ')} en désaccord (${v.join(', ')})`); }
  const j = nombre(e, JUGES), non = nombre(e, NON); if (j !== undefined) for (const k of ECARTS) if (typeof e[k] === 'number' && e[k] > j) pb.push(`${k} ${e[k]} > ${j} unité(s) jugée(s)`);
  for (const [k, n] of Object.entries(e.proprietes_non_jugees && !Array.isArray(e.proprietes_non_jugees) ? e.proprietes_non_jugees : {})) if (!(Number.isInteger(n) && n >= 0)) pb.push(`proprietes_non_jugees.${k} = ${n}`);
  for (const [a, b] of [['covered', 'of'], ['matched', 'expected']]) if (typeof e[a] === 'number' && typeof e[b] === 'number' && e[a] > e[b]) pb.push(`${a} ${e[a]} > ${b} ${e[b]}`);
  if (res?.evaluated && FAVORABLE.has(res.status)) {
    for (const k of ECARTS) if ((typeof e[k] === 'number' && e[k] > 0) || (Array.isArray(e[k]) && e[k].length)) pb.push(`verdict ${res.status} avec ${k} = ${Array.isArray(e[k]) ? `[${e[k].length}]` : e[k]}`);
    if (j === 0 && non > 0) pb.push(`verdict ${res.status} sans aucune unité jugée (${non} non jugée(s))`);
    if (j === 0 && Number(e.sans_porteur_count) > 0) pb.push(`verdict ${res.status} sans aucune unité jugée (${e.sans_porteur_count} sans porteur) : non applicable, pas conforme`); // (U09)
  }
  // (U09) perte sans aucune trace d'écart : preuve faite uniquement de compteurs, tous les écarts comptés à zéro, aucun exemple
  if (res?.evaluated && (res.status === 'FAIL' || res.status === 'PARTIAL') && Object.keys(e).length && Object.keys(e).every((k) => SEULEMENT_COMPTEURS.has(k)) && ECARTS.some((k) => k in e) && ECARTS.every((k) => !(k in e) || (Array.isArray(e[k]) ? !e[k].length : Number(e[k]) === 0)) && !(Array.isArray(e.sample) && e.sample.length)) pb.push(`verdict ${res.status} sans aucun écart compté`);
  if (e.unites) { pb.push(...defautsUnites(e.unites)); let n = null; try { n = nombreJuge(e.unites); } catch (x) { pb.push(String(x.message)); } if (n !== null && n < 0) pb.push('plus d’unités exclues que l’univers n’en compte'); if (n !== null && j !== undefined && n !== j) pb.push(`${n} unité(s) identifiée(s) pour ${j} jugée(s)`); }
  return pb;
}
export function noterCouverture(couverture, fam, aspect, level, res) {
  if (!res) return;
  const c = (couverture[`${fam}.${aspect}.${level}`] ||= { juges: 0, non_juges: 0, sujets: 0, sujets_non_evalues: 0, sujets_non_applicables: 0 });
  const e = res.evidence || {}, u = unitesDe(res);
  c.juges += u.juges || 0; c.non_juges += u.non || 0;
  if (u.incompatibles) c.incompatibles = (c.incompatibles || 0) + u.incompatibles;
  if (e.appariement_approche) c.sujets_appariement_approche = (c.sujets_appariement_approche || 0) + 1;
  for (const [k, n] of Object.entries(e.proprietes_non_jugees || {})) if (typeof n === 'number') { c.proprietes_non_jugees ||= {}; c.proprietes_non_jugees[k] = (c.proprietes_non_jugees[k] || 0) + n; }
  if (!res.evaluated) c.sujets_non_evalues++;
  else if (res.status === 'NOT_APPLICABLE') c.sujets_non_applicables++;
  else c.sujets++;
}

/**
 * Rapport F/G (F17), mission 13/12 (X01), R115-03 — les pertes de plusieurs sorties sont-elles comparables, aspect par aspect ? `sets` : une Map par
 * sortie, assertion → { fam, j, n, u } (unités jugées, non jugées, identité). L'intersection d'ASSERTIONS ne suffit pas, ni l'égalité des nombres :
 *   établie            : chaque assertion commune a jugé LES MÊMES unités (ensembles comparés), ou n'a pas d'unité interne ;
 *   INDÉTERMINÉE       : ensembles jugés différents (recouvrement publié, « aucune unité commune » dit), ou univers différents ;
 *   NON DÉMONTRÉE      : des unités sont comptées mais pas identifiées.
 * Les résultats de chaque sortie ne sont pas recalculés sur l'intersection : ils restent bruts, aucun score n'en est tiré.
 */
export function comparabilite(sets) {
  const parFam = {}; if (sets.length < 2) return parFam;
  const de = (fam) => (parFam[fam] ||= { communes: 0, hors: 0, entieres: 0, identiques: 0, differentes: 0, disjointes: 0, univers: 0, inegales: 0, nonIdentifiees: 0, unitesCommunes: 0, unitesTotal: 0 });
  // R116 (lot C, T02) : assertions hors intersection comptées UNE fois sur l'union de toutes les sorties (avant : selon l'ordre des sorties, 2 ou 1)
  const union = new Map(); for (const s of sets) for (const [k, x] of s) if (!union.has(k)) union.set(k, x);
  for (const [k, x] of union) if (!sets.every((s) => s.has(k))) de(x.fam).hors++;
  for (const [k, x] of sets[0]) {
    const p = de(x.fam); if (!sets.every((s) => s.has(k))) continue;
    const l = sets.map((s) => s.get(k)); p.communes++;
    if (l.every((y) => y.j === null && !y.n && !y.u)) { p.entieres++; continue; }
    const c = comparerUnites(l.map((y) => y.u));
    if (c.etat === 'non-identifiees') { if (l.some((y) => y.j !== l[0].j || y.n !== l[0].n)) p.inegales++; else p.nonIdentifiees++; continue; } if (c.etat === 'univers-differents') { p.univers++; continue; } if (c.etat === 'incompatibles') { p.incompatibles = (p.incompatibles || 0) + 1; continue; } // (R118, R115-03/07) preuves contradictoires ensemble : non comparables
    // (T18) univers de taille inconnue : identité des ensembles démontrable, cardinal NON — jamais additionné
    if (c.communes === null) { p.cardinalInconnu = (p.cardinalInconnu || 0) + 1; if (c.etat === 'identiques') p.identiques++; else p.differentes++; continue; }
    p.unitesCommunes += c.communes; p.unitesTotal += c.total; if (c.etat === 'identiques') p.identiques++; else { p.differentes++; if (!c.communes) p.disjointes++; }
  }
  for (const p of Object.values(parFam)) {
    const raisons = [...(p.inegales ? [`${p.inegales} assertion(s) commune(s) sur ${p.communes} aux nombres d’unités jugées différents`] : []), ...(p.differentes ? [`${p.differentes} assertion(s) commune(s) sur ${p.communes} aux unités jugées différentes${p.disjointes ? `, dont ${p.disjointes} sans AUCUNE unité commune` : ''} ; unités jugées par tous : ${p.unitesCommunes} sur ${p.unitesTotal}`] : []), ...(p.univers ? [`${p.univers} assertion(s) à univers d’unités différents`] : []), ...(p.incompatibles ? [`${p.incompatibles} assertion(s) aux exclusions contradictoires entre sorties (plus d’unités exclues que l’univers n’en compte)`] : [])];
    p.demontree = !!p.communes && !raisons.length && !p.nonIdentifiees;
    p.etat = !p.communes ? 'aucune assertion commune' : raisons.length ? `INDÉTERMINÉE (${raisons.join(' ; ')})` : p.nonIdentifiees ? `NON DÉMONTRÉE (${p.nonIdentifiees} assertion(s) commune(s) sur ${p.communes} : unités comptées, non identifiées)` : p.identiques ? `établie (mêmes unités jugées, identifiées${p.cardinalInconnu ? `; ${p.cardinalInconnu} assertion(s) à univers de taille inconnue : identité démontrée, nombre d’unités non` : ''})` : 'assertions entières';
  }
  return parFam;
}
