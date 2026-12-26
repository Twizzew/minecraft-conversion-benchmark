// Contre-audit r114 (A04, A05, A08, A30, A37) — APPARIEMENT OPTIMAL partagé par les familles.
// Avant, chaque famille appariait « au plus proche d'abord » (glouton) : une paire choisie tôt pouvait priver un autre sujet de
// son unique correspondance admissible (joueur déclaré perdu, offre comparée à la mauvaise, papier ordinaire pris par le papier
// nommé…). Ici : affectation qui maximise d'abord le NOMBRE de paires admissibles, puis minimise le coût total ; à coût égal,
// l'ordre des indices décide (résultat reproductible, indépendant de l'ordre de lecture des cibles quand les coûts diffèrent).
// Méthode hongroise (Kuhn–Munkres, O(n³)) sur une matrice carrée complétée ; une paire interdite (coût null / Infinity) n'est
// jamais retenue. Pour les grands ensembles, l'appelant découpe en groupes (même nom, même conteneur, même cellule).


/**
 * @param {number} n  nombre de sujets (lignes)
 * @param {number} m  nombre de cibles (colonnes)
 * @param {(i:number,j:number)=>number|null} cout  coût ≥ 0 de la paire, ou null si elle est interdite
 * @returns {Map<number, number>} sujet → cible, paires admissibles seulement
 */
export function affectation(n, m, cout) {
  if (!n || !m) return new Map();
  const N = Math.max(n, m);
  // Coût effectif : une paire admissible vaut toujours moins qu'une paire « vide » (ligne ou colonne fictive) : le nombre de paires
  // admissibles est maximisé en premier. GRAND > somme de tous les coûts admissibles.
  let somme = 0; const c = Array.from({ length: n }, () => new Array(m));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const v = cout(i, j); const ok = v !== null && v !== undefined && Number.isFinite(v); c[i][j] = ok ? Math.max(0, v) : null; if (ok) somme += Math.max(0, v); }
  // INTERDIT > GRAND : une ligne réelle préfère rester sans cible plutôt que prendre une paire interdite (valeurs bornées pour
  // garder la précision des potentiels).
  const GRAND = somme + 1, INTERDIT = GRAND * (N + 1);
  const a = (i, j) => (i < n && j < m && c[i][j] !== null ? c[i][j] : i < n && j < m ? INTERDIT : GRAND);
  // Hongrois (potentiels u, v ; 1-indexé)
  const u = new Float64Array(N + 1), v = new Float64Array(N + 1), p = new Int32Array(N + 1), way = new Int32Array(N + 1);
  for (let i = 1; i <= N; i++) {
    p[0] = i; let j0 = 0; const minv = new Float64Array(N + 1).fill(Infinity); const used = new Uint8Array(N + 1);
    do {
      used[j0] = 1; const i0 = p[j0]; let delta = Infinity, j1 = 0;
      for (let j = 1; j <= N; j++) if (!used[j]) {
        const cur = a(i0 - 1, j - 1) - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= N; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Map();
  for (let j = 1; j <= N; j++) { const i = p[j] - 1, jj = j - 1; if (i >= 0 && i < n && jj < m && c[i][jj] !== null) out.set(i, jj); }
  return out;
}

/** Appariement maximal (cardinalité seule, sans coût) : l'affectation avec coût nul pour toute paire admissible. */
export const appariementMaximal = (n, m, admissible) => affectation(n, m, (i, j) => (admissible(i, j) ? 0 : null));

/**
 * R115-05 — affectation INVARIANTE par permutation : les deux listes sont rangées dans un ordre canonique (leur contenu) avant l'affectation exacte.
 * À coût total égal, le résultat ne dépend donc plus de l'ordre de lecture, pour TOUS les aspects lus ensuite sur cette même correspondance.
 * Rend Map indice de A → indice de B (indices d'origine), triée par indice de A.
 */
export function affectationCanonique(A, B, cleA, cleB, cout) {
  const ordre = (l, cle) => l.map((x, i) => [String(cle(x, i)), i]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((x) => x[1]);
  const ia = ordre(A, cleA), ib = ordre(B, cleB); const m = affectation(A.length, B.length, (p, q) => cout(ia[p], ib[q]));
  return new Map([...m].map(([p, q]) => [ia[p], ib[q]]).sort((a, b) => a[0] - b[0]));
}
