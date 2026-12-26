// R115-03 — IDENTITÉ des unités réellement jugées par une assertion. Des compteurs égaux ne prouvent pas les mêmes unités (deux moitiés d'un chunk,
// chacune perdue par une sortie : 4 096 états jugés de part et d'autre, aucun en commun, « comparabilité établie »). Deux représentations EXACTES :
//   { u, n, x } : univers `u` de `n` unités, défini par la SOURCE seule (donc le même pour toutes les sorties d'un même registre), moins l'ensemble
//                 `x` des unités non jugées — absent quand toutes le sont. Unités entières (cellules) : plages compactes, ou bits compressés si c'est plus
//                 court ; unités nommées : liste. `x: null` = unités exclues non identifiées (aucune comparaison démontrable) ;
//   { u, j }    : liste des unités jugées (noms, répétitions comprises), quand l'univers dépend de la sortie.
// Aucune empreinte : l'égalité et l'intersection se calculent sur les ensembles eux-mêmes.
import zlib from 'node:zlib';

/** Plages [début, fin] (incluses) d'une suite d'entiers croissants. */
const plagesDe = (ids) => { const out = []; for (const i of ids) { const d = out[out.length - 1]; if (d && i === d[1] + 1) d[1] = i; else if (!d || i > d[1]) out.push([i, i]); } return out; };
/** Ensemble d'entiers (croissants) → texte exact : `r:` plages en base 36, delta ; `z:` bits compressés (base 64) dès que c'est plus court. */
export function encoder(ids) {
  const p = plagesDe(ids); if (!p.length) return null;
  let o = 0; const r = `r:${p.map(([a, b]) => { const t = `${(a - o).toString(36)}${b > a ? `-${(b - a).toString(36)}` : ''}`; o = b; return t; }).join('.')}`;
  if (r.length < 400) return r;
  const base = p[0][0] & ~7, bits = Buffer.alloc(((p[p.length - 1][1] - base) >> 3) + 1); for (const [a, b] of p) for (let i = a - base; i <= b - base; i++) bits[i >> 3] |= 1 << (i & 7);
  const z = `z:${base.toString(36)}:${zlib.deflateRawSync(bits, { level: 9 }).toString('base64')}`; return z.length < r.length ? z : r;
}
/** Inverse d'`encoder` : plages triées, disjointes. */
// R117 (R115-07) : lecture STRICTE — une plage qui recommence sur ou avant la fin de la précédente (unité répétée, chevauchement) n'est jamais comptée deux
// fois : l'ensemble est refusé (avant : `r:5.0` = deux fois l'unité 5, comptée 2). Élément mal formé, base illisible : refusé, jamais NaN.
export function decoder(t) {
  if (!t) return [];
  if (typeof t !== 'string') throw new Error('ensemble d’unités illisible (non textuel)');
  if (t.startsWith('r:')) {
    let o = 0, fin = -1;
    return t.slice(2).split('.').map((x, i) => {
      const m = /^([0-9a-z]+)(?:-([0-9a-z]+))?$/.exec(x); if (!m) throw new Error(`ensemble d’unités illisible (élément « ${x.slice(0, 12)} »)`);
      const a = o + parseInt(m[1], 36), b = a + (m[2] ? parseInt(m[2], 36) : 0); if (i && a <= fin) throw new Error('ensemble d’unités : unité répétée ou plages chevauchantes'); fin = b; o = b; return [a, b];
    });
  }
  const m = /^z:([0-9a-z]+):([A-Za-z0-9+/]*={0,2})$/.exec(t); if (!m) throw new Error('ensemble d’unités illisible'); const base = parseInt(m[1], 36); let bits; try { bits = zlib.inflateRawSync(Buffer.from(m[2], 'base64')); } catch { throw new Error('ensemble d’unités illisible (bits compressés)'); } const ids = [];
  for (let k = 0; k < bits.length; k++) if (bits[k]) for (let b = 0; b < 8; b++) if (bits[k] & (1 << b)) ids.push(base + k * 8 + b);
  return plagesDe(ids);
}
const taillePlages = (p) => p.reduce((n, [a, b]) => n + b - a + 1, 0);
/** Union de listes de plages. */
const union = (ls) => { const l = ls.flat().sort((a, b) => a[0] - b[0]), out = []; for (const [a, b] of l) { const d = out[out.length - 1]; if (d && a <= d[1] + 1) d[1] = Math.max(d[1], b); else out.push([a, b]); } return out; };

/** Preuve d'unités d'un verdict. `exclues` : itérable d'entiers croissants, liste de noms, ou undefined (toutes jugées). */
export function unites(u, n, exclues) {
  if (exclues === null) return { u, n, x: null };
  const l = exclues ? [...exclues] : []; if (!l.length) return { u, n };
  return { u, n, x: typeof l[0] === 'number' ? encoder(l) : l.map(String).sort() };
}
export const unitesNommees = (u, jugees) => ({ u, j: jugees.map(String).sort() });
/** Nombre d'unités jugées, ou null quand la preuve ne le dit pas. */
export function nombreJuge(e) { if (!e) return null; if (Array.isArray(e.j)) return e.j.length; if (e.x === null || typeof e.n !== 'number') return null; const j = (x) => (x >= 0 ? x : null); /* (R118) exclusions plus nombreuses que l'univers : nombre inconnu, jamais négatif */ if (Array.isArray(e.x)) return j(e.n - new Set(e.x.map(String)).size); try { return j(e.n - taillePlages(decoder(e.x))); } catch { return null; } } // R117b (F04/V06 rejoués) : ensemble illisible = nombre inconnu, jamais une exception (le défaut est dit par `defautsUnites`)
/**
 * R116 (lot C, R115-07) — défauts de REPRÉSENTATION d'une preuve d'unités (liste vide = bien formée) : deux formes mêlées (`j` avec `n`/`x`), univers non
 * entier, unités nommées en double (jugées ou exclues : un même nom ne désigne pas deux unités), texte d'ensemble illisible.
 */
// R117 (R115-07) : et univers IDENTIFIÉ (nom non vide), champs connus seulement, exclusions bien typées et jamais plus nombreuses que l'univers (avant : 3 jugées
// + 8 exclues pour un univers de 4 acceptées par la comparaison), unités nommées en texte ou nombre.
const CHAMPS_UNITES = new Set(['u', 'n', 'x', 'j']);
export function defautsUnites(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['preuve d’unités absente ou non structurée'];
  const pb = [], dbl = (l) => l.length !== new Set(l.map(String)).size, nom = (y) => typeof y === 'string' || (typeof y === 'number' && Number.isFinite(y));
  if (typeof e.u !== 'string' || !e.u.trim()) pb.push('univers d’unités sans identifiant');
  const autres = Object.keys(e).filter((k) => !CHAMPS_UNITES.has(k)); if (autres.length) pb.push(`unités : champ(s) inconnu(s) ${autres.join(', ')}`);
  if ('j' in e) { if (!Array.isArray(e.j) || !e.j.every(nom)) { pb.push('unités jugées : liste de noms attendue'); return pb; } if ('n' in e || 'x' in e) pb.push('unités : forme nommée (j) mêlée à un univers (n, x)'); if (dbl(e.j)) pb.push('unités jugées nommées en double'); return pb; }
  if (e.n !== null && !(Number.isInteger(e.n) && e.n >= 0)) pb.push(`univers d’unités non entier (${e.n})`);
  let nx = null;
  if (Array.isArray(e.x)) { if (!e.x.every(nom)) pb.push('unités exclues : noms attendus'); else if (dbl(e.x)) pb.push('unités exclues nommées en double'); else nx = e.x.length; }
  else if (typeof e.x === 'string') { try { nx = taillePlages(decoder(e.x)); } catch (x) { pb.push(String(x.message)); } }
  else if (e.x !== undefined && e.x !== null) pb.push('unités exclues : ni liste, ni ensemble encodé, ni null');
  if (nx !== null && Number.isInteger(e.n) && nx > e.n) pb.push(`plus d’unités exclues (${nx}) que l’univers n’en compte (${e.n})`);
  return pb;
}
/** R117 (R115-07) — représentation des unités : 'nommees' (j), 'noms' (x liste), 'entiers' (x encodé), null (aucune exclusion, compatible avec toutes). */
const formeDe = (e) => (Array.isArray(e.j) ? 'nommees' : Array.isArray(e.x) ? 'noms' : typeof e.x === 'string' ? 'entiers' : null);

const compte = (l) => { const m = new Map(); for (const x of l) m.set(x, (m.get(x) || 0) + 1); return m; };
/**
 * Compare les ensembles jugés de la MÊME assertion par plusieurs sorties : { etat: 'identiques' | 'differentes' | 'univers-differents' | 'non-identifiees',
 * communes, total }. `communes` = unités jugées par toutes (null si non calculable) ; `total` = univers, ou union des unités jugées.
 */
export function comparerUnites(l) {
  // R116 (lot C) : une preuve mal formée (doublons, formes mêlées) n'identifie rien — avant, `['a','a']` comptait 0 jugée et 1 commune
  if (l.some((e) => !e || e.x === null || defautsUnites(e).length)) return { etat: 'non-identifiees', communes: null, total: null };
  if (l.some((e) => e.u !== l[0].u || Array.isArray(e.j) !== Array.isArray(l[0].j) || (e.j === undefined && e.n !== l[0].n))) return { etat: 'univers-differents', communes: null, total: null };
  // R117 (R115-07) : exclusions nommées d'un côté, entières encodées de l'autre — deux identités d'unités incompatibles : NON COMPARABLES (avant : exception)
  const formes = new Set(l.map(formeDe).filter(Boolean)); if (formes.size > 1) return { etat: 'univers-differents', communes: null, total: null, motif: 'representations-incompatibles' };
  if (l[0].j) {
    const ms = l.map((e) => compte(e.j)), noms = new Set(ms.flatMap((m) => [...m.keys()])); let communes = 0, total = 0;
    for (const k of noms) { const v = ms.map((m) => m.get(k) || 0); communes += Math.min(...v); total += Math.max(...v); }
    return { etat: communes === total ? 'identiques' : 'differentes', communes, total };
  }
  // R116 (lot C, T18) : univers de taille INCONNUE (n null : sections illisibles) — l'égalité des ensembles exclus peut se démontrer, pas un cardinal :
  // jamais `n − |exclues|` (avant : communes -1, -2)
  const card = typeof l[0].n === 'number';
  // R118 (R115-03/07) : VALIDITÉ CONJOINTE — chaque preuve peut être valide seule (exclusions ≤ univers) et les preuves contradictoires ensemble : univers de 1,
  // `a` exclue d'un côté, `b` de l'autre = 2 unités distinctes dans un univers de 1. Plus d'unités exclues au total que l'univers n'en compte = univers
  // INCOMPATIBLES, non comparables (avant : -1 unité commune sur 1, que le consommateur aurait pu borner à zéro). Aucune hypothèse sur les identifiants
  // (spatiaux : jamais comparés au cardinal), seulement sur leur nombre.
  const incompatibles = { etat: 'incompatibles', communes: null, total: null, motif: 'exclusions-contradictoires' };
  if (l.some((e) => Array.isArray(e.x))) { const x = l.map((e) => new Set((e.x || []).map(String))), u = new Set(x.flatMap((s) => [...s])); if (card && u.size > l[0].n) return incompatibles; return { etat: x.every((s) => s.size === u.size) ? 'identiques' : 'differentes', communes: card ? l[0].n - u.size : null, total: card ? l[0].n : null }; }
  const p = l.map((e) => decoder(e.x)), u = taillePlages(union(p)); if (card && u > l[0].n) return incompatibles; return { etat: p.every((q) => taillePlages(q) === u) ? 'identiques' : 'differentes', communes: card ? l[0].n - u : null, total: card ? l[0].n : null };
}
