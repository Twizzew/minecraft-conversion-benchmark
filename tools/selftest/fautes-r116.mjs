// Mission R116 — une réintroduction SIGNIFICATIVE de faute par invariant corrigé (lots A à F), jouée par fautes-r115.mjs dans une copie jetable.
// Même format : [cause, ce qui est réintroduit, fichier (sous tools/), code actuel, code fautif, fichier de contrats, (paires supplémentaires)].
const L116 = 'r116-contrats.test.mjs', LP = 'r115-porte.test.mjs';
export const FAUTES_R116 = [
  // A — lecture → observation → registre
  ['R115-01', 'déclarations de dimensions illisibles lues comme vides (U01)', 'families/custom_dimension.mjs', 'const certains = dS.illisible ? [] : plus', 'const certains = plus', L116],
  ['R115-01', 'indices de biomes manquants complétés (U03)', 'lib/java/world.mjs', 'if (b.data.value.length !== attendu) return { vals: inconnu(),', 'if (false) return { vals: inconnu(),', L116, "if (!b.data) return { vals: inconnu(), invalide: 'palette de biomes multiple sans indices (refusée par le jeu)' };", 'if (!b.data) return { vals: Array(64).fill(pal[0]) };'],
  ['R115-01', 'chunk illisible d’une dimension personnalisée hors de l’univers (U04)', 'families/custom_dimension.mjs', "for (const c of w.chunksIllisibles?.(d.id) || []) { const NE = { direct: 'NE:source-chunk-unreadable'", "for (const c of []) { const NE = { direct: 'NE:source-chunk-unreadable'", L116],
  ['R115-01', 'dossier de dimension profond omis (U02)', 'lib/java/world.mjs', 'if (prof < 64) marche(', 'if (prof < 8) marche(', L116],
  ['R115-01', 'premier de plusieurs documents contradictoires pris (N04/U14)', 'lib/bedrock/world.mjs', 'if (docs.some((d) => JSON.stringify(d) !== premier)) {', 'if (false) {', L116],
  ['R115-01', 'deux piles au même emplacement source satisfaites par une seule (N04/U07)', 'families/item_stack.mjs', 'else if (parCase.get(slot) > 1) for', 'else if (false) for', L116],
  ['R115-01', 'ancienne disposition des joueurs lue comme active (N04/U08)', 'lib/java/world.mjs', 'return ancien.map((a) => ({ ...a, ambigu: true }));', 'return ancien;', L116],
  // B — valeur typée → normalisation → différences
  ['R115-16', 'composé vide de données libres retiré de la projection (K01/U16)', 'lib/nbt.mjs', "garde = ek === 'libre' || ek === 'vides' || VIDES_FONCTIONNELS.has(k)", 'garde = VIDES_FONCTIONNELS.has(k)', L116], // (R117 : réancrée, même invariant)
  ['R115-16', 'tableau typé confondu avec une liste dans les données libres (U16)', 'lib/nbt.mjs', "? [TABLEAU[type], plain(t)] : plain(t);", "? semNode({ type: 'list', value: { type: { B: 'byte', I: 'int', L: 'long' }[TABLEAU[type]], value: t.value } }, etat) : plain(t);", L116], // (R117 : réancrée — le tableau devient la liste de ses éléments typés, la confusion même)
  ['R115-16', 'projections égales déclarées techniques (U05/U13)', 'lib/slots.mjs', "const d = fid !== undefined ? (fid ? fid : ['forme-fidele-differente']) : d0;", "const d = fid !== undefined ? ['Slot:unordered'] : d0;", L116],
  ['R115-16', 'formes fidèles égales déclarées différentes (vraies cellules, J05 000108)', 'lib/slots.mjs', 'if (fid && !fid.length) { matched++; used.add(i); continue; }', '', L116],
  ['R115-16', 'forme fidèle de l’équipement d’entité ignorée (rangée sous sem)', 'lib/slots.mjs', '(e.sem != null && (got[i].item.snbt ?? got[i].item.sem) != null ? cheminsFideles(e.sem, got[i].item.snbt ?? got[i].item.sem,', '(e.sem != null && got[i].item.snbt != null ? cheminsFideles(e.sem, got[i].item.snbt,', L116],
  ['R115-16', 'défaut hide_tooltip inconnu de la lecture fidèle (table 1.8)', 'lib/nbt.mjs', "  if (parentCtx === 'java-item-components' && key === 'minecraft:tooltip_display') return 'java-tooltip-display';", '', L116],
  ['R115-16', 'classe de clé tirée de projections égales (C21)', 'lib/key-detail.mjs', 'for (const k of keys) { if (projEgale(k)) continue;', 'for (const k of keys) {', L116],
  ['R115-16', 'dérogation du hoglin appliquée à toute espèce (T17)', 'lib/key-detail.mjs', "const hoglin = entityId === 'minecraft:hoglin' && n ===", 'const hoglin = n ===', L116],
  ['R115-08', 'ajout à l’effet non établi filtré par item_stack (T12)', 'families/item_stack.mjs', 'const nj = incertainsAller.length ? { judged: 1, not_judged: incertainsAller.length, ajouts_non_etablis: incertainsAller } : {};', 'const nj = {};', L116],
  ['R115-08', 'données sauvegardées projetées sans leurs vides (U18)', 'families/world.mjs', "const v = libre ? semanticLibre(d) : semantic(d, 'data');", 'const v = semantic(d);', L116], // (R117 : réancrée)
  ['R115-08', 'fichier vanilla vide enregistré comme sujet (fausse perte, vrais mondes)', 'families/world.mjs', "v !== '[]' && !fichierVanillaVide(k, v))", "v !== '[]')", L116],
  ['R115-08', 'enregistrement Bedrock brut projeté sans ses vides (chemin analogue)', 'families/donnees.mjs', "semanticLibre(docs?.[0] ?? { type: 'compound', value: {} })", "semantic(docs?.[0] ?? { type: 'compound', value: {} })", L116], // (R117 : réancrée)
  // C — identité des unités → preuve → agrégation
  ['R115-03', 'unités d’abeilles nommées par la règle seule (T05)', 'lib/cross-data.mjs', 'const u = (p) => `bees[${rang.get(i)}].${p}`;', "const u = () => 'bees';", L116],
  ['R115-03', 'cardinal inventé sur un univers inconnu (T18)', 'lib/unites.mjs', "const card = typeof l[0].n === 'number';", 'const card = true;', L116],
  ['R115-03', 'assertions hors intersection comptées selon l’ordre (T02)', 'lib/couverture.mjs', 'for (const [k, x] of union) if (!sets.every((s) => s.has(k))) de(x.fam).hors++;', 'for (const [k, x] of sets[0]) if (!sets.every((s) => s.has(k))) de(x.fam).hors++;', L116],
  ['R115-07', 'compteur non numérique accepté (T03)', 'lib/couverture.mjs', 'if (Array.isArray(x) && LISTES_ADMISES.has(k)) continue; pb.push(', 'continue; pb.push(', L116],
  ['R115-07', 'perte sans écart compté acceptée (U09)', 'lib/couverture.mjs', 'pb.push(`verdict ${res.status} sans aucun écart compté`);', 'void 0;', L116],
  // (R117) quatre fautes RÉANCRÉES sur le code réécrit, même invariant réintroduit (R115-07#4, R115-07#5, R115-18#4, R116-01#4)
  ['R115-07', 'exclusions nommées en double acceptées (T03)', 'lib/unites.mjs', "else if (dbl(e.x)) pb.push('unités exclues nommées en double'); else nx = e.x.length;", 'else nx = e.x.length;', L116],
  ['R115-07', 'voie historique sans validateur commun (Q01/U10)', 'results/table-v13.mjs', 'if (courante) { const v = verifierNotation(', 'if (false) { const v = verifierNotation(', L116],
  // D — syntaxe → équivalence
  ['R115-14', 'valeur d’option de sélecteur ignorée (T13)', 'lib/arguments-commandes.mjs', 'if (r === false) return false; if (r === null) doute = true;', 'if (r === null) doute = true;', L116],
  // E — métrologie, campagne
  ['R115-06', 'état d’avant inconnu accepté au point visé (T06)', 'banc-mutations/justesse.mjs', 'if (etatAvantInconnu(pa, cible)) return null;', '', L116],
  ['R115-17', 'différences élémentaires non comparées (T08)', 'banc-mutations/justesse.mjs', 'if (JSON.stringify(ea[q] ?? null) !== JSON.stringify(eb[q] ?? null)) noter(', 'if (false) noter(', L116, "if (out.length === n0) noter('différences élémentaires changées (forme canonique", "if (false) noter('différences élémentaires changées (forme canonique"], // (R117 : réancrée — la forme canonique double ce contrôle)
  ['R115-17', 'écarts déplacés acceptés (T07)', 'banc-mutations/justesse.mjs', "else if (JSON.stringify([...(ea.sample || [])].map(String).sort()) !== JSON.stringify([...(eb.sample || [])].map(String).sort())) noter('écarts déplacés ou changés');", '', L116, "if (out.length === n0) noter('différences élémentaires changées (forme canonique", "if (false) noter('différences élémentaires changées (forme canonique"], // (R117 : réancrée)
  ['R115-18', 'conformité déclarée crue sur parole (T09)', 'banc-mutations/campagne.mjs', 'if (r.conforme !== conformiteDe(r, ob)) pb.push(', 'if (false) pb.push(', L116],
  ['R115-18', 'code de sortie d’un lot non confronté à ses lignes (T09)', 'banc-mutations/campagne.mjs', 'if (l.code === 1 && !nc) problemes.push(', 'if (false) problemes.push(', L116],
  ['R115-18', 'campagne sans exécuteur ni témoins dans sa référence (T14)', 'banc-mutations/banc-parallele.mjs', ": 'banc.mjs', executeur, temoins };", ": 'banc.mjs' };", L116],
  // F — attestation, porte, publication
  ['R115-10', 'édition attendue lue dans la cellule (T11)', 'lib/verif-notation.mjs', 'if (vu !== ed) pb.push(', 'if (false) pb.push(', L116],
  ['R115-10', 'normalisation Java contrôlée sur l’édition déclarée (T11)', 'lib/verif-notation.mjs', "if (ed === 'java' && o.mondes_normalises?.[k] !== o.game.environnement)", "if (summary.editions_detectees?.[k] === 'java' && o.mondes_normalises?.[k] !== o.game.environnement)", L116],
  ['R116-01', 'obligation non réussie acceptée (T10)', 'selftest/porte-r115.mjs', "if (att === 'réussi' && t.etat !== 'réussi') contraires.push(", 'if (false) contraires.push(', LP],
  ['R116-01', 'compteurs de la suite non confrontés à sa liste (T10)', 'selftest/porte-r115.mjs', "if (s.tests !== l.length || s.reussis !== n('réussi') || s.echecs !== n('échec') || s.sautes !== n('sauté')) contraires.push(", 'if (false) contraires.push(', LP],
  ['R116-01', 'identité tout NE acceptée (T10)', 'selftest/porte-r115.mjs', 'if (!(i.statuts?.PASS > 0)) contraires.push(', 'if (false) contraires.push(', LP],
  ['R116-01', 'faute vue sans échec d’assertion acceptée (T10)', 'selftest/porte-r115.mjs', 'else if (!j.vue || !j.discriminant) contraires.push(', 'else if (!j.vue) contraires.push(', LP],
  ['R116-01', 'environnement hors de la fermeture de la suite (U17)', 'selftest/porte-r115.mjs', 'l.push(`env MCCB_NBT_PRISMARINE=${process.env.MCCB_NBT_PRISMARINE ?? \'\'}`);', '', LP],
];
