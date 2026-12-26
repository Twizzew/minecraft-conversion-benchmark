// Mission R119 — une réintroduction de faute par invariant des garanties communes rouvertes par le contre-audit R118, jouée par fautes-r115.mjs dans une
// copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats, (paires supplémentaires)].
// Chaque faute est une SUBSTITUTION UNIQUE (aucune faute composée) et doit faire échouer PAR ASSERTION un contrat de SA cause (r119-contrats.test.mjs).
// Gardes redondantes non injectées (leur retrait est rattrapé par un autre contrôle, dit dans le rapport) : `u.x === null` (nonJugesDe), « cible non énumérée ».
const L = 'r119-contrats.test.mjs';
export const FAUTES_R119 = [
  // R115-17 — valeurs des différences
  ['R115-17', 'noms de différences attestés sans leurs valeurs', 'lib/preuve.mjs', 'if (!objet && !valeursOk(e.valeurs, noms)) m.push(', 'if (false) m.push(', L],
  ['R115-17', 'cardinalité de l’échantillon non vérifiée', 'lib/preuve.mjs', '(e.sample_complet === true && e.sample.length >= x)', '(e.sample_complet === true)', L],
  ['R115-17', 'preuve résumée attestée sans valeurs', 'lib/preuve.mjs', 'if (REGLES_RESUMEES.test(String(regle)) && ', 'if (false && ', L],
  ['R115-17', 'empreinte des valeurs dépendante de l’ordre', 'lib/preuve.mjs', 'for (const t of l.sort()) h.update', 'for (const t of l) h.update', L],
  ['R115-17', 'valeurs des données persistantes du joueur omises', 'families/player.mjs', ', ...valeursDe(diff.map((k) => [k, k in a ? [a[k]] : [], k in b ? [b[k]] : []])) });', ' });', L],
  ['R115-17', 'valeurs des propriétés de carte omises', 'families/donnees.mjs', "{ differing_keys: props, image: 'identique', ...np, ...vp })", "{ differing_keys: props, image: 'identique', ...np })", L],
  ['R115-17', 'valeurs des statistiques omises', 'families/player.mjs', ', ...valeursDe([[aspect, e[aspect]?.sha1 ?? null, g ? g.sha1 ?? null : null]]) });', ' });', L],
  ['R115-17', 'valeurs des packs de données omises', 'families/world.mjs', ', ...valeursDe([...manquants.map((n) => [n, a[n], null]), ...modifies.map((n) => [n, a[n], b[n]]), ...ajoutes.map((n) => [n, null, b[n]])]) });', ' });', L],
  // R115-06 — couverture initiale, représentation commune
  ['R115-06', 'alias de couverture ignorés (non_juges, unproven_in_target)', 'lib/couverture.mjs', "for (const k of NON) { const x = e[k]; if (typeof x === 'number') tailles.push(x);", "for (const k of ['not_judged', 'not_compared_count']) { const x = e[k]; if (typeof x === 'number') tailles.push(x);", L],
  ['R115-06', 'exclusions nommées unites.x ignorées', 'lib/couverture.mjs', 'if (Array.isArray(u.x)) { tailles.push(new Set(u.x.map(String)).size); u.x.forEach', 'if (Array.isArray(u.x)) { u.x.forEach', L],
  ['R115-06', 'couverture incohérente acceptée', 'lib/couverture.mjs', 'const e = res?.evidence || {}; if (incoherences(res).length) return null;', 'const e = res?.evidence || {};', L],
  ['R115-06', 'couverture du témoin relue localement (deux compteurs)', 'banc-mutations/justesse.mjs', '  if (cv.n === 0) return true;', '  if (!Number(e.not_judged || 0) && !Number(e.not_compared_count || 0)) return true;', L],
  // R115-18 — obligations uniformes, producteur et consommateur, compteurs
  ['R115-18', 'aspect hors de l’obligation accepté', 'banc-mutations/campagne.mjs', 'if (ob.aspects && !ob.aspects.includes(asp)) pb.push(`${cle} : aspect', 'if (false) pb.push(`${cle} : aspect', L],
  ['R115-18', 'famille hors de l’obligation acceptée', 'banc-mutations/campagne.mjs', "if (ob.familles && !ob.familles.includes(id.split('/')[1])) pb.push(`${cle} : famille", "if (false) pb.push(`${cle} : famille", L],
  ['R115-18', 'métadonnée absente de la ligne ignorée', 'banc-mutations/campagne.mjs', 'r[k] === undefined || r[k] === null ? pb.push(`${k} absent de la ligne (obligation ${ob[k]})`) :', 'r[k] === undefined || r[k] === null ? false :', L],
  ['R115-18', 'assertion énumérée en double acceptée', 'banc-mutations/campagne.mjs', 'if (new Set(k).size !== k.length) pb.push(`${quoi} en double`);', '', L],
  ['R115-18', 'sujet d’un autre monde accepté', 'banc-mutations/campagne.mjs', "for (const id of cibles) if (ob.monde && id.includes('@') && id.split('@')[0] !== ob.monde) pb.push(", 'for (const id of cibles) if (false) pb.push(', L],
  ['R115-18', 'producteur : non-évaluations filtrées par le sujet seul', 'banc-mutations/banc.mjs', 'surCible = (k) => vises instanceof Set && !horsObligation(k, ob, vises).length', "surCible = (k) => vises instanceof Set && vises.has(k.split('|')[0])", L],
  ['R115-18', 'compteurs du producteur passés en commentaire', 'banc-mutations/banc.mjs', 'r.cibles_visees = [...vises].sort(); r.hors_cible = c.horsCible.length;', 'r.cibles_visees = [...vises].sort(); // r.hors_cible = c.horsCible.length;', L],
  // R116-01 — complétude contre une référence indépendante
  ['R116-01', 'témoin non confronté aux tests de la suite', 'selftest/porte-r115.mjs', '      if (lieux) {\n        const plan', '      if (false) {\n        const plan', L],
  ['R116-01', 'relevé des fichiers absent accepté', 'selftest/porte-r115.mjs', "if (p.lieux == null) manques.push('suite complète : fichier de chaque test non relevé (suite-lieux.jsonl)');", 'if (p.lieux == null) void 0;', L],
  ['R116-01', 'empreinte du relevé des fichiers non vérifiée', 'selftest/porte-r115.mjs', 'else if (s.lieux_sha256 !== sha(p.lieux)) contraires.push(', 'else if (false) contraires.push(', L],
  ['R116-01', 'relevé des fichiers non confronté à la sortie brute', 'selftest/porte-r115.mjs', 'JSON.stringify(L.map(cle).sort()) !== JSON.stringify(l.map(cle).sort())', 'false', L],
  ['R116-01', 'fichier du témoin hors du plan accepté', 'selftest/porte-r115.mjs', 'for (const F of Object.keys(parF)) if (!plan.includes(F)) contraires.push(', 'for (const F of Object.keys(parF)) if (false) contraires.push(', L],
];
