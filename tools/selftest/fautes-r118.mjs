// Mission R118 — une réintroduction de faute par invariant des sept causes résiduelles du contre-audit R117b, jouée par fautes-r115.mjs dans une copie
// jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats, (paires supplémentaires)].
// Chaque faute doit faire échouer PAR ASSERTION un contrat de SA cause (r118-contrats.test.mjs).
const L = 'r118-contrats.test.mjs';
export const FAUTES_R118 = [
  // R115-06 — identité exacte des unités
  ['R115-06', 'nom non jugé découpé au premier espace ou deux-points', 'lib/couverture.mjs', 'if (Array.isArray(x)) x.forEach((y) => noms.add(String(y)));', 'if (Array.isArray(x)) x.forEach((y) => noms.add(String(y).split(/[ :]/)[0]));', L], // (R119) réancrée : noms non jugés lus par le contrat commun (lib/couverture.mjs, nonJugesDe), même invariant
  ['R115-06', 'suffixe #n retiré des différences', 'banc-mutations/justesse.mjs', 'const noms = new Set(), nom = (x) => noms.add(String(x));', "const noms = new Set(), nom = (x) => noms.add(String(x).replace(/#\\d+$/, ''));", L],
  ['R115-06', 'unité et ses parties tenues pour indépendantes', 'banc-mutations/justesse.mjs', "export const lies = (a, b) => a === b || [[a, b], [b, a]].some(", 'export const lies = (a, b) => a === b || [].some(', L],
  ['R115-06', 'perte créditée sans cible déclarée quand le témoin a des unités non jugées', 'banc-mutations/justesse.mjs', 'if (!Array.isArray(cibles) || !cibles.length) return null;', 'if (!Array.isArray(cibles) || !cibles.length) cibles = [...(nomsDifferences(va?.evidence || {}) || [])];', L],
  ['R115-06', 'cible non jugée ignorée', 'banc-mutations/justesse.mjs', 'if (c.some(touche) || [...d].some(touche)) return null;', 'if ([...d].some(touche)) return null;', L],
  // R115-17 — exhaustivité des preuves à la source
  ['R115-17', 'attestation d’exhaustivité apposée d’office en mode banc', 'lib/status.mjs', 'return m.length ? { ...e, exhaustive: false, exhaustive_manque: m } : { ...e, exhaustive: true };', 'return { ...e, exhaustive: true };', L],
  ['R115-17', 'attestation crue sur parole par le consommateur', 'banc-mutations/justesse.mjs', 'return !attestation || (e.exhaustive === true && !manquesExhaustivite(e, v.rule).length);', 'return !attestation || e.exhaustive === true;', L], // (R119) réancrée : la règle est passée (preuves résumées), même invariant
  ['R115-17', 'nombre non classé tenu pour du contexte', 'lib/preuve.mjs', 'if (!(ENUMERATIONS[k] || []).some((f) => ent(e[f], x))) m.push(k);', 'if (ENUMERATIONS[k] && !ENUMERATIONS[k].some((f) => ent(e[f], x))) m.push(k);', L],
  ['R115-17', 'pixels de carte non énumérés en mode banc', 'families/donnees.mjs', '...(d && modeExhaustif() ? { pixels: pixelsDifferents(srcEd, a, cands[j], same) } : {}),', '', L],
  ['R115-17', 'sections de dimension personnalisée non énumérées en mode banc', 'families/custom_dimension.mjs', "...(modeExhaustif() ? { sections_differentes: [...bad.map(", "...(false ? { sections_differentes: [...bad.map(", L],
  // R115-18 — obligations vérifiées jusqu'à l'agrégation
  ['R115-18', 'obligation non vérifiée sur les preuves énumérées', 'banc-mutations/campagne.mjs', 'if (ob && defautsObligation(r, ob).length) return false;', '', L],
  ['R115-18', 'jambe de l’obligation sans détection acceptée', 'banc-mutations/campagne.mjs', "for (const L of niveaux) if (!l.some((x) => cle(x)[2] === L)) pb.push(", 'for (const L of []) if (!l.some((x) => cle(x)[2] === L)) pb.push(', L], // (R119) réancrée : contrôle commun aux listes énumérées (détections et non-évaluations)
  ['R115-18', 'aspect hors de l’obligation accepté', 'banc-mutations/campagne.mjs', 'if (ob.aspects && !ob.aspects.includes(asp)) pb.push(', 'if (false) pb.push(', L],
  ['R115-18', 'sujet hors de la cible visée accepté', 'banc-mutations/campagne.mjs', "if (!ob.globale && !v.has(id)) pb.push(", 'if (false) pb.push(', L], // (R119) réancrée : prédicat commun horsObligation
  ['R115-18', 'motif de non-évaluation non confronté au motif déclaré', 'banc-mutations/campagne.mjs', "for (const x of l) if (!motifAdmis(ob, x?.raison)) pb.push(", 'for (const x of l) if (false) pb.push(', L], // (R119) réancrée : motif confronté par motifAdmis
  // R115-03 / R115-07 — validité conjointe
  ['R115-03', 'exclusions nommées contradictoires comparées', 'lib/unites.mjs', 'if (card && u.size > l[0].n) return incompatibles;', '', L],
  ['R115-07', 'plages d’exclusions contradictoires comparées', 'lib/unites.mjs', 'if (card && u > l[0].n) return incompatibles;', '', L],
  ['R115-07', 'nombre d’unités jugées négatif rendu', 'lib/unites.mjs', 'const j = (x) => (x >= 0 ? x : null);', 'const j = (x) => x;', L],
  // R116-01 — cohérence des attestations
  ['R116-01', 'compteurs d’identité négatifs acceptés', 'selftest/porte-r115.mjs', 'if (mal.length) { contraires.push(', 'if (false) { contraires.push(', L],
  ['R116-01', 'faute en double acceptée', 'selftest/porte-r115.mjs', 'if (dbl.length) contraires.push(`fautes réintroduites : faute en double', 'if (false) contraires.push(`fautes réintroduites : faute en double', L],
  ['R116-01', 'témoin sans test accepté', 'selftest/porte-r115.mjs', 'if (!(Number.isInteger(t.tests) && t.tests > 0)) contraires.push(', 'if (false) contraires.push(', L],
  ['R116-01', 'issues supprimées sous un compteur inchangé', 'selftest/porte-r115.mjs', 'if (x.executes !== l.length) contraires.push(', 'if (false) contraires.push(', L, 'else if (ref && JSON.stringify(l.map((y) => y.nom).sort()) !== JSON.stringify([...ref].sort())) contraires.push(', 'else if (false) contraires.push('],
  ['R116-01', 'test inexistant accepté sur son préfixe', 'selftest/porte-r115.mjs', 'for (const y of l) if (!noms.has(y.nom)) contraires.push(', 'for (const y of []) if (!noms.has(y.nom)) contraires.push(', L, 'else if (ref && JSON.stringify(l.map((y) => y.nom).sort()) !== JSON.stringify([...ref].sort())) contraires.push(', 'else if (false) contraires.push('],
  // C20 / A17 — raids.dat libre
  ['C20', 'exception des raids appliquée par nom de fichier', 'families/world.mjs', 'if (RAIDS_VANILLA.test(rel) && !(plain(d)?.raids || []).length) continue;', 'if (/(^|\\/)raids\\.dat$/.test(rel) && !(plain(d)?.raids || []).length) continue;', L],
  // R118-T01 — projection textuelle symétrique
  ['R118-T01', 'nom d’affichage d’objectif comparé brut à l’aller', 'families/scoreboard.mjs', "if (level === 'direct' && typeof o.display === 'string'", "if (false && typeof o.display === 'string'", L],
  ['R118-T01', 'composant livre écrit comparé brut à l’aller', 'families/item_stack.mjs', "const livre = comp === 'minecraft:written_book_content' && got", 'const livre = false && got', L],
  ['R118-T01', 'livre Bedrock des détails lu sans projection', 'lib/details-objet.mjs', "title: t.title === undefined ? undefined : sansCode(t.title), author: t.author, pages: t.pages.map((pg) => sansCode(pg.text ?? '')) });", "title: t.title, author: t.author, pages: t.pages.map((pg) => String(pg.text ?? '')) });", L],
];
