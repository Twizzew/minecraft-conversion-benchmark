// R128-93 (décision de l'utilisateur du 18/12/2026, redite le 25/12) : « si un chunk entier est perdu, chaque bloc, état de bloc, mob compte pour une erreur ».
// Nombre d'ÉLÉMENTS abîmés derrière les verdicts d'une notation : une case dont le bloc est faux, une case dont l'état est faux, une cellule de biome, une mise à
// jour perdue, puis une créature, un bloc-entité, une pile, un réglage… Les verdicts ne changent pas ; seule l'ampleur est comptée.
//  - terrain et dimension de datapack : le nombre écrit dans la preuve ;
//  - autres familles : UN par sujet (une créature perdue n'est pas comptée une fois par propriété), à sa gravité la plus haute ;
//  - famille `block` : cases déjà vues par le terrain du même chunk — comptées seulement si le terrain n'y a rien relevé ;
//  - structure : une par structure (décision du 17/12/2026).
const NOMS = { 'terrain.blocks': 'blocs', 'terrain.added': 'blocs', 'terrain.states': 'états de bloc', 'terrain.water': 'eau', 'terrain.biomes': 'cellules de biome', 'terrain.ticks': 'mises à jour', 'terrain.generation': 'chunks (génération)', 'terrain.hors_source': 'chunks ajoutés',
  'custom_dimension.blocks': 'blocs', 'custom_dimension.biomes': 'cellules de biome', 'custom_dimension.ticks': 'mises à jour', 'custom_dimension.generation': 'chunks (génération)', 'custom_dimension.hors_source': 'chunks ajoutés' };
const nb = (...l) => l.map((x) => (x === undefined || x === null ? NaN : Number(x))).find((x) => Number.isFinite(x) && x >= 0);
const enEcart = (v) => v?.evaluated && (v.status === 'FAIL' || v.status === 'PARTIAL');
/** Éléments d'un verdict de terrain en écart. `null` : ampleur inconnue de la preuve (compté 1). */
export function ampleur(aspect, v, classe) {
  const e = v.evidence || {};
  if (classe === 'NORMAL' && e.sans_solution === true) return nb(e.sans_porteur_count) ?? null;
  if (aspect === 'added') return nb(e.added) ?? null;
  if (aspect === 'hors_source') return nb(e.chunks, e.added) ?? null;
  if (aspect === 'ticks') return e.perdus_ou_changes === undefined ? null : Number(e.perdus_ou_changes) + Number(e.en_plus || 0);
  return nb(e.wrong, e.cellules_differentes) ?? null;
}
const chunkDe = (l) => { const [a, b] = l?.chunk || (l?.pos ? [Math.floor(l.pos[0] / 16), Math.floor(l.pos[2] / 16)] : []); return `${l?.dim}|${a},${b}`; };
/**
 * @param rows lignes de résultats ; @param sujet (id) => sujet du registre ; @param classer (ligne, aspect, verdict, sujet) => classe ; @param ordre classes, de la plus grave à la moins grave
 * @returns { [classe]: { total, detail: { nom: n }, ampleur_inconnue } }
 */
export function elementsAbimes(rows, niveau, sujet, classer, ordre) {
  const out = Object.fromEntries(ordre.map((c) => [c, { total: 0, detail: {}, ampleur_inconnue: 0 }])), vus = new Set(), blocs = [];
  const plus = (c, nom, n) => { if (!n) return; out[c].total += n; out[c].detail[nom] = (out[c].detail[nom] || 0) + n; };
  for (const r of rows) {
    const s = sujet(r.id), l = []; for (const [a, lv] of Object.entries(r.aspects)) if (enEcart(lv[niveau])) l.push([a, lv[niveau], classer(r, a, lv[niveau], s)]);
    if (!l.length) continue;
    if (r.family === 'terrain' || r.family === 'custom_dimension') {
      for (const [a, v, c] of l) {
        // chunk absent : ses blocs, états et biomes sont comptés ; l'étape de génération n'est pas un élément de plus
        if (a === 'generation' && v.evidence?.observed === 'chunk-missing' && l.length > 1) continue;
        const n = ampleur(a, v, c); if (n === null && a !== 'generation') out[c].ampleur_inconnue++; plus(c, NOMS[`${r.family}.${a}`] || `${r.family}.${a}`, n ?? 1);
        if (['blocks', 'states', 'water'].includes(a)) vus.add(`${chunkDe(s?.locator)}|${a}`);
      }
    } else if (r.family === 'block') blocs.push([s, l]);
    else {
      const [, v, c] = l.reduce((x, y) => (ordre.indexOf(y[2]) < ordre.indexOf(x[2]) ? y : x)), e = v.evidence || {};
      plus(c, r.family, r.family === 'entity_extra' ? nb(e.extra_count) || 1 : r.family === 'block_entity' && l.some(([a]) => a === 'added') ? nb(e.count) || 1 : 1);
    }
  }
  for (const [s, l] of blocs) {
    const k = chunkDe(s?.locator), parts = { blocs: null, 'états de bloc': null }, vu = (...a) => a.some((x) => vus.has(`${k}|${x}`));
    for (const [a, , c] of l) {
      const nom = a === 'identity' || a === 'variant' ? 'blocs' : 'états de bloc'; if (nom === 'blocs' ? vu('blocks') : vu('states', 'water', ...(String(s?.locator?.dim).startsWith('minecraft:') ? [] : ['blocks']))) continue;
      if (parts[nom] === null || ordre.indexOf(c) < ordre.indexOf(parts[nom])) parts[nom] = c;
    }
    for (const [nom, c] of Object.entries(parts)) if (c) plus(c, nom, 1);
  }
  return out;
}
