// Mission R117 — une réintroduction de faute par invariant des contrats communs (A différences et couverture, B obligations et attestations, C fidélité NBT,
// D commandes), jouée par fautes-r115.mjs dans une copie jetable. Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif,
// fichier de contrats, (paires supplémentaires)]. Chaque faute doit faire échouer PAR ASSERTION un contrat de SA cause (r117-contrats.test.mjs).
const L117 = 'r117-contrats.test.mjs';
const L117b = 'r117b-sondes-auditeur.test.mjs'; // R117b : sondes originales du contre-audit R116, rejouées
export const FAUTES_R117 = [
  // A1 — R115-06 : transition démontrée
  ['R115-06', 'perte créditée sans état initial démontré (non évalué, absent, non supporté, non applicable)', 'banc-mutations/justesse.mjs', "nature = SAINS.has(a) && couverteAuTemoin(pa, va, obligation.proprietes) === true ? 'perte'", "nature = couverteAuTemoin(pa, va, obligation.proprietes) === true ? 'perte'", L117], // (R118 : réancrée — 3e argument `proprietes`)
  ['R115-06', 'couverture effective du témoin ignorée', 'banc-mutations/justesse.mjs', "const nj = nomsNonJuges(pa), d = nomsDifferences(va?.evidence || {}); if (!nj || !d) return null;", 'return true;', L117], // (R119) réancrée : `nomsNonJuges` lit le verdict (contrat commun), même invariant
  ['R115-06', 'aggravation créditée sans que l’obligation l’admette', 'banc-mutations/justesse.mjs', "if (nature === 'aggravation' && !obligation.aggravation) nature = 'aggravation-non-admise';", '', L117],
  ['R115-06', 'erreur préexistante au point créditée quand le chunk disparaît', 'banc-mutations/justesse.mjs', 'if (absent(va)) return pointJusteAuTemoin(pa, cible);', 'if (absent(va)) return true;', L117],
  // A2 — R115-17 : neutralité sur les différences élémentaires exhaustives
  ['R115-17', 'égalité de deux extraits sans contrôle d’exhaustivité (l.109)', 'banc-mutations/justesse.mjs', "{ if (!exhaustive(pa, { attestation }) || !exhaustive(va, { attestation })) noter('preuve non exhaustive : égalité des différences non démontrée'); continue; }", '{ continue; }', L117],
  ['R115-17', 'différence de forme canonique non signalée', 'banc-mutations/justesse.mjs', "if (out.length === n0) noter('différences élémentaires changées (forme canonique : propriété, valeur ou classe)');", '', L117],
  ['R115-17', 'différence nommée par son rang au lieu de son unité (producteur)', 'lib/cross-data.mjs', 'map((c) => [noms[checks.indexOf(c)], [c.sv, c.tv ?? null]])', 'map((c, i) => [`${c.k}#${i}`, [c.sv, c.tv ?? null]])', L117],
  ['R115-17', 'extrait tronqué attesté entier', 'lib/preuve.mjs', 'n <= a.length ? { sample_complet: true }', 'true ? { sample_complet: true }', L117],
  ['R115-17', 'troncature maintenue en mode banc', 'lib/preuve.mjs', "typeof x.slice !== 'function' || modeExhaustif() ? x", "typeof x.slice !== 'function' ? x", L117],
  ['R115-17', 'empreinte exhaustive des cellules du terrain absente', 'lib/preuve.mjs', 'if (h) h.update(`${t}\\n`);', '', L117],
  // A3 — R115-07 : ensembles d'unités
  ['R115-07', 'unité répétée d’un ensemble encodé comptée deux fois', 'lib/unites.mjs', "if (i && a <= fin) throw new Error('ensemble d’unités : unité répétée ou plages chevauchantes');", '', L117],
  ['R115-07', 'univers sans identifiant accepté', 'lib/unites.mjs', "if (typeof e.u !== 'string' || !e.u.trim()) pb.push('univers d’unités sans identifiant');", '', L117],
  ['R115-07', 'plus d’exclusions que l’univers', 'lib/unites.mjs', 'if (nx !== null && Number.isInteger(e.n) && nx > e.n) pb.push(', 'if (false) pb.push(', L117],
  ['R115-07', 'encodages incompatibles comparés', 'lib/unites.mjs', "if (formes.size > 1) return { etat: 'univers-differents', communes: null, total: null, motif: 'representations-incompatibles' };", '', L117],
  // B1 — R115-18 : obligations et preuves de campagne
  ['R115-18', 'obligation redéfinie par le résultat', 'banc-mutations/campagne.mjs', 'else if (r.attendu !== ob.attendu) pb.push(', 'else if (false) pb.push(', L117, 'if (ob && r.attendu !== ob.attendu) return false;', '', "const att = ob ? ob.attendu : r.attendu;", 'const att = r.attendu;', 'if (ob && defautsObligation(r, ob).length) return false;', ''], // (R118 : réancrée — les preuves énumérées de l'obligation doublent ce contrôle)
  ['R115-18', 'détection déclarée sans détection comptée', 'banc-mutations/campagne.mjs', "return r.obtenu === 'detectee' && det > 0;", "return r.obtenu === 'detectee';", L117, 'if (ob && defautsObligation(r, ob).length) return false;', ''], // (R118 : réancrée)
  ['R115-18', 'neutralité sans preuve de neutralité', 'banc-mutations/campagne.mjs', "if (att === 'sans-ecart') return r.obtenu === 'sans-ecart' && !!neutre && det === 0;", "if (att === 'sans-ecart') return r.obtenu === 'sans-ecart';", L117, 'if (ob && defautsObligation(r, ob).length) return false;', ''], // (R118 : réancrée)
  ['R115-18', 'ligne reprise admise sans revalidation', 'banc-mutations/campagne.mjs', "for (const r of repris) { const d = !r?.repris_de || r.campagne !== r.repris_de ? [`${r?.id} : reprise sans provenance d'origine`] : defautsLigne(r, man, r.repris_de); if (d.length) { problemes.push(...d.map((x) => `reprise : ${x}`)); continue; } admettre(r, 'reprise'); }", "for (const r of repris) admettre(r, 'reprise');", L117],
  ['R115-18', 'obligation changée entre campagnes reprise', 'banc-mutations/campagne.mjs', "else if (obA.get(id) !== obN.get(id) || obN.get(id) === 'null') problemes.push(", 'else if (false) problemes.push(', L117],
  // B2 — R116-01 : porte de fin sur preuves brutes
  ['R116-01', 'fautes jugées sur leur résumé, pas sur leurs issues brutes', 'selftest/porte-r115.mjs', 'const j = jugerFaute(x.cause, x.tests);', 'const j = { vue: x.vue, discriminant: x.discriminant };', L117],
  ['R116-01', 'liste des tests non relue dans la sortie brute', 'selftest/porte-r115.mjs', "else if (JSON.stringify(lireTap(p.tap)) !== JSON.stringify(s.liste)) contraires.push(", 'else if (false) contraires.push(', L117],
  ['R116-01', 'nombre attendu de l’identité lu dans la preuve', 'selftest/porte-r115.mjs', 'if (p.attenduesRegistre?.[w] !== undefined && i.attendues !== p.attenduesRegistre[w]) contraires.push(', 'if (false) contraires.push(', L117],
  ['R116-01', 'cause résolue malgré un contrat admis en saut', 'selftest/porte-r115.mjs', 'if (sautes.length) manques.push(', 'if (false) manques.push(', L117],
  ['R116-01', 'définition de faute non confrontée au plan', 'selftest/porte-r115.mjs', 'if (p.definitionsFautes && x.definition !== p.definitionsFautes[id]) contraires.push(', 'if (false) contraires.push(', L117],
  // B2 — Q01 : voie historique
  ['Q01', 'voie historique choisie par omission de métadonnées', 'results/table-v13.mjs', 'else if (!historique) bad(', 'else if (false) bad(', L117],
  ['Q01', 'lignes au format courant ignorées pour choisir le validateur', 'results/table-v13.mjs', '|| lignesCourantes;', ';', L117],
  // C — K01/C21 : fidélité NBT
  ['K01', 'scalaires libres sans type dans la projection', 'lib/nbt.mjs', 'if (etat === \'libre\' && TYPE_SCALAIRE[type]) return `${MARQUE_LIBRE}${TYPE_SCALAIRE[type]}:${type === \'long\' ? longToString(value) : nombreExact(value)}`;', '', L117],
  ['K01', 'scalaires libres sans type dans la forme fidèle', 'lib/nbt.mjs', "if (n.k === 'n' && etat === 'libre') return [`n${n.t}`, n.z ? '-0' : n.v];", '', L117],
  ['K01', 'zéro négatif écrit comme zéro', 'lib/nbt.mjs', "case 'double': return `${Object.is(value, -0) ? '-0.0' : value}d`;", "case 'double': return `${value}d`;", L117],
  ['K01', 'identifiant d’acteur de village apparié sous sa forme typée (retour des vraies données)', 'families/donnees.mjs', 'o[k] = jeton(scalaireClassique(v));', 'o[k] = jeton(v);', L117],
  // D — R115-14 : applicabilité des options de sélecteur Java
  ['R115-14', 'applicabilité des options Java ignorée', 'lib/arguments-commandes.mjs', "if (ed === 'java' && !applicablesJava(t[1], options)) return false; // (R117)", '', L117],
  ['R115-14', 'option non répétable répétée', 'lib/arguments-commandes.mjs', 'if (UNE_FOIS_JAVA.has(k) && vus.has(k)) return false;', '', L117],
  ['R115-14', 'type avec un sélecteur limité aux joueurs', 'lib/arguments-commandes.mjs', "if (k === 'type' && (['a', 'p', 'r'].includes(sel) || positifs.has('type'))) return false;", '', L117],
  // R117b — sondes originales de l'auditeur rejouées (05-rapports/R117/rejeu-auditeur) : une faute par garantie ajoutée
  ['R115-06', 'R117b : « sur la cible » (true) pris pour une perte nouvelle prouvée (matrice F02 de l’auditeur)', 'banc-mutations/justesse.mjs', "situe?.(id, va, pa, k) === 'nouvelle') nature = 'perte';", "[true, 'nouvelle'].includes(situe?.(id, va, pa, k))) nature = 'perte';", L117b],
  ['R115-17', 'R117b : chemin fidèle non injectif (F03 de l’auditeur)', 'lib/nbt.mjs', '? k : JSON.stringify(k));', '? k : k);', L117b],
  ['R115-07', 'R117b : ensemble illisible → exception (F04, V06 de l’auditeur)', 'lib/unites.mjs', 'try { return j(e.n - taillePlages(decoder(e.x))); } catch { return null; }', 'return j(e.n - taillePlages(decoder(e.x)));', L117b], // (R118 : réancrée — garde du nombre négatif)
  ['R115-07', 'R117b : exclusions illisibles du témoin → exception du banc', 'banc-mutations/justesse.mjs', '} catch { return true; } // R117b (F04 rejoué)', '} catch (x) { throw x; } // R117b (F04 rejoué)', L117b],
  ['K01', 'R117b : preuve d’objet lue hors du contexte du verdict (items.mjs de l’auditeur)', 'families/item_stack.mjs', "capPaire(gameRead(gotC, { cle: comp, root: RANGES[comp] ?? null }) ?? 'absent', gameRead(expC, { cle: comp, root: RANGES[comp] ?? null }) || '', 300)", "capPaire(gameRead(gotC) ?? 'absent', gameRead(expC) || '', 300)", L117b], // (R120) cible suivie après A4 (extraits appariés) : même faute, même contrat
  ['R115-14', 'R117b : option sans « = » lue comme valeur vide (V07, V11 de l’auditeur)', 'lib/commandes.mjs', 'j < 0 ? null : kv.slice(j + 1).trim()', "j < 0 ? '' : kv.slice(j + 1).trim()", L117b],
  ['R115-14', 'R117b : option sans « = » non refusée en Java', 'lib/arguments-commandes.mjs', "if (v === null) { if (ed === 'java') return false; doute = true; continue; }", 'if (v === null) { doute = true; continue; }', L117b],
];
