// R122c-P0-1 (contre-audit n° 6 du 19/12/2026) — CELLULE NON PRISE EN CHARGE dans le tri par gravité et le comparatif.
// R122b met chaque assertion d'une cellule dont le convertisseur ne lit pas le format de la source à UNSUPPORTED (verdict de cellule,
// `summary.cellule`). Le tri ne classe que FAIL / PARTIAL et le comparatif n'affichait que ses compteurs : une telle cellule se lisait
// « 0 · 0 · 0 », c'est-à-dire PARFAITE (je2be J01–J05). Ici, une seule définition, partagée par le tri (tools/results/impact-report.mjs)
// et le comparatif (tools/results/comparer-2026-11.mjs) : la cellule est dite NON PRISE EN CHARGE, avec son motif et ses trois preuves,
// à la place des compteurs ; elle n'entre ni dans la part non évaluée ni dans le périmètre commun.

/** Verdict de cellule UNSUPPORTED d'un résumé (summary.json) ou d'un tri (pertes-par-gravite.json) ; sinon null. */
export function celluleNonPriseEnCharge(doc) {
  const c = doc?.cellule;
  return c && c.verdict === 'UNSUPPORTED' ? { verdict: 'UNSUPPORTED', motif: c.motif ?? null, preuves: c.preuves ?? null } : null;
}

/** Nombre d'assertions UNSUPPORTED d'un niveau (« direct », « roundtrip ») d'un résumé. */
export function assertionsNonPrisesEnCharge(summary, niveau) {
  return (summary?.summary || []).filter((x) => !niveau || x.level === niveau).reduce((n, x) => n + (x.counts?.UNSUPPORTED || 0), 0);
}

/**
 * Incohérences entre le verdict de cellule et les compteurs : une cellule UNSUPPORTED sans assertion UNSUPPORTED, ou des assertions
 * UNSUPPORTED sans verdict de cellule (rien d'autre ne produit ce statut), ou un tri qui ne dit pas la même chose que son résumé.
 */
export function incoherencesNonPrisEnCharge(summary, tri) {
  const pb = []; const s = celluleNonPriseEnCharge(summary), n = assertionsNonPrisesEnCharge(summary);
  if (s && !n) pb.push('cellule UNSUPPORTED sans aucune assertion UNSUPPORTED');
  if (!s && n) pb.push(`${n} assertion(s) UNSUPPORTED sans verdict de cellule`);
  if (s && !s.motif) pb.push('cellule UNSUPPORTED sans motif');
  if (s && !s.preuves) pb.push('cellule UNSUPPORTED sans preuves');
  if (tri !== undefined) { const t = celluleNonPriseEnCharge(tri); if (JSON.stringify(t) !== JSON.stringify(s)) pb.push('tri et résumé : verdict de cellule différent'); }
  return pb;
}

/** Texte de la case : « NON PRISE EN CHARGE (motif) — preuves : … ». Jamais des compteurs. */
export function texteNonPrisEnCharge(npc) {
  const p = npc?.preuves || {};
  const morceaux = [];
  if (p.journal) morceaux.push(`journal « ${p.journal} »`);
  if (p.sortie_chunks !== undefined) morceaux.push(`sortie aller : ${p.sortie_chunks} chunk`);
  if (p.source_regions_sous_dimensions !== undefined) morceaux.push(`source : ${p.source_regions_sous_dimensions} région(s) sous dimensions/, ${p.source_regions_racine ?? '?'} à la racine (${p.format || 'format Java 26.x'})`);
  return `NON PRISE EN CHARGE (${npc?.motif || 'motif absent'})${morceaux.length ? ` — preuves : ${morceaux.join(' ; ')}` : ''}`;
}

/**
 * Case du comparatif pour une cellule valide (contrôles déjà passés). `j` = tri par gravité, `s` = résumé de la notation, `cote` = direct |
 * roundtrip, `opts` = { vide, ouverture }. Cellule NON PRISE EN CHARGE : texte ci-dessus, AVANT tout compteur et tout pourcentage.
 */
export function texteCellule(j, s, cote, opts = {}) {
  const npc = celluleNonPriseEnCharge(s) || celluleNonPriseEnCharge(j);
  // R122d-A6 (audit n° 7) : l'alerte « monde vide » est AFFICHÉE aussi pour une cellule non prise en charge (KNOWN_LIMITATIONS § 1.14 le dit ; avant : non rendue)
  if (npc) return `${texteNonPrisEnCharge(npc)}${opts.vide ? ' ⚠ monde vide' : ''}`;
  const ouv = opts.ouverture;
  if (ouv && /^NE S/.test(ouv.etat)) return `⚠ LA SORTIE NE S’OUVRE PAS${ouv.erreur ? ` (${String(ouv.erreur).slice(0, 80)})` : ''}`;
  const L = j?.levels?.[cote] || {}; const nf = opts.n || ((x) => (x == null ? '—' : x.toLocaleString('fr-FR')));
  // (audit 3, P2) pièce « jugée avec sa structure » (R121, P0-1) : son verdict est celui de la structure — ni évaluée à part ni non évaluée
  let ne = 0, ev = 0; for (const x of s?.summary || []) if (x.level === cote) { ne += x.not_evaluated - (x.reasons?.['structure-judged-as-a-whole'] || 0); ev += Object.values(x.counts).reduce((a, b) => a + b, 0); }
  const p = (k) => nf(L[k]?.elements?.total ?? L[k]?.poids ?? L[k]?.count ?? 0);
  const partiel = Object.entries(s?.couverture_interne || {}).filter(([k, v]) => k.endsWith(`.${cote}`) && v.non_juges > 0).length;
  const inconnues = Object.entries(s?.cles_inconnues_du_jeu || {}).filter(([k]) => k.endsWith(`.${cote}`)).reduce((a, [, v]) => a + v.sujets, 0);
  return `${p('CRITICAL')} · ${p('MAJOR')} · ${p('MINOR')}${L.NORMAL ? ` + ${p('NORMAL')} sans solution` : ''} (non évalué ${Math.round(100 * ne / Math.max(1, ne + ev))} % des assertions${partiel ? ` ; unités non jugées dans ${partiel} aspect(s)` : ''}${inconnues ? ` ; ${inconnues} sujet(s) aux clés inconnues du jeu, recensés à part` : ''})${opts.vide ? ' ⚠ monde vide' : ''}${ouv?.unites_illisibles ? ` ⚠ ${ouv.unites_illisibles} unité(s) illisible(s) écartée(s)` : ''}`;
}

/**
 * Monde VIDE à l'aller (aucun bloc contrôlé retrouvé) — alerte du comparatif. Une cellule NON PRISE EN CHARGE a déjà sa propre case
 * (sortie sans chunk dans les preuves) : l'alerte est vraie pour elle aussi, mais n'est jamais le seul signal.
 */
export function mondeVide(s) {
  if (celluleNonPriseEnCharge(s)) return s.cellule.preuves?.sortie_chunks === 0;
  const b = s?.summary?.find((x) => x.family === 'block' && x.aspect === 'identity' && x.level === 'direct');
  return !!b && b.counts.PASS === 0 && b.counts.FAIL > 0;
}
