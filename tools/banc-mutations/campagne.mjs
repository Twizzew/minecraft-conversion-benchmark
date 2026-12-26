// R115-18 — IDENTITÉ d'une campagne de mutations et validation de ses résultats. Module pur (aucun processus) : les attendues viennent du MANIFESTE,
// jamais des résultats ; un résultat n'entre que s'il porte l'identité de CETTE campagne ou s'il est repris d'une campagne explicitement compatible.
// Avant : deux processus en échec donnaient 0/0, zéro erreur, succès ; d'anciens fichiers de lots complétaient une campagne qui n'avait rien produit.
import crypto from 'node:crypto';
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
/** Empreinte de la DÉFINITION d'une mutation (données et code d'application). */
export const empreinteMutation = (m) => sha(JSON.stringify(Object.fromEntries(Object.entries(m).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, typeof v === 'function' || v instanceof RegExp ? String(v) : v ?? null]))));
/**
 * R117 (R115-18) — OBLIGATION ORIGINALE d'une mutation, structurée, tirée de sa définition AVANT exécution et figée dans le manifeste : résultat attendu, cible
 * (monde, sortie, jambe, jambes et aspects visés, familles), mécanismes admis (aggravation, non-évaluation et son motif, mutation globale, réparation). Un résultat
 * se juge contre ELLE — jamais contre l'`attendu` qu'il déclare lui-même (avant : une détection attendue redéfinie en « sans-écart » qualifiait la campagne).
 */
export const obligationDe = (m) => ({ id: m.id, attendu: m.attendu, monde: m.monde ?? null, conv: m.conv ?? null, jambe: m.jambe ?? null, niveaux: m.niveaux || [m.jambe === 'retour' ? 'roundtrip' : 'direct'], aspects: m.aspects || null, familles: m.familles || null, globale: !!m.globale, aggravation: !!m.aggravation, raison: m.raison ? String(m.raison) : null, sens: m.sens || null, proprietes: m.proprietes || null }); // (R118, R115-06) `proprietes` : unités que la mutation altère
/** Manifeste écrit AVANT toute exécution. `references` : empreintes du vérificateur, des registres… (tout ce dont dépend un verdict). */
export function manifeste({ mutations, toutes, references }) {
  const attendues = mutations.map((m) => ({ id: m.id, definition: empreinteMutation(m), obligation: obligationDe(m) })); const doubles = attendues.map((x) => x.id).filter((x, i, l) => l.indexOf(x) !== i);
  if (doubles.length) throw new Error(`mutations en double dans la définition du banc : ${doubles.join(', ')}`);
  return { schema: 'mccb.campagne/1', id: `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(4).toString('hex')}`, complete: attendues.length === toutes.length, attendues, references };
}
/**
 * Une campagne antérieure peut-elle fournir des résultats à celle-ci ? Mêmes références, et pour chaque mutation reprise, même définition, résultat unique et
 * sans erreur. Rend { resultats, problemes }.
 */
export function reprendre(nouvelle, ancienne, resultats, ids) {
  const problemes = [];
  if (!ancienne?.id || ancienne.schema !== nouvelle.schema) return { resultats: [], problemes: ['reprise : manifeste de la campagne antérieure absent ou illisible'] };
  if (JSON.stringify(ancienne.references) !== JSON.stringify(nouvelle.references)) problemes.push('reprise : références différentes (vérificateur, registres ou données)');
  const avant = new Map(ancienne.attendues.map((x) => [x.id, x.definition])), ici = new Map(nouvelle.attendues.map((x) => [x.id, x.definition])), pris = [];
  const obA = new Map(ancienne.attendues.map((x) => [x.id, JSON.stringify(x.obligation ?? null)])), obN = new Map(nouvelle.attendues.map((x) => [x.id, JSON.stringify(x.obligation ?? null)]));
  for (const id of ids) {
    const l = (resultats || []).filter((r) => r.id === id);
    if (avant.get(id) !== ici.get(id)) problemes.push(`reprise : ${id} — définition différente ou absente de la campagne antérieure`);
    else if (obA.get(id) !== obN.get(id) || obN.get(id) === 'null') problemes.push(`reprise : ${id} — obligation différente ou absente de la campagne antérieure`); // (R117)
    else if (l.length !== 1) problemes.push(`reprise : ${id} — ${l.length} résultat(s) dans la campagne antérieure`);
    else if (!valide(l[0]) || l[0].obtenu === 'erreur') problemes.push(`reprise : ${id} — résultat antérieur en erreur ou mal formé`);
    else if (defautsLigne(l[0], ancienne, ancienne.id).length) problemes.push(...defautsLigne(l[0], ancienne, ancienne.id).map((x) => `reprise : ${x}`)); // (R116, T09) chaque ligne reprise authentifiée
    else if (defautsLigne(l[0], nouvelle, ancienne.id).length) problemes.push(...defautsLigne(l[0], nouvelle, ancienne.id).map((x) => `reprise : ${x}`)); // (R117) et contre l'obligation de la NOUVELLE campagne
    else pris.push({ ...l[0], repris_de: ancienne.id });
  }
  return { resultats: problemes.length ? [] : pris, problemes };
}
const valide = (r) => !!r && typeof r.id === 'string' && typeof r.obtenu === 'string' && typeof r.attendu === 'string' && typeof r.conforme === 'boolean';
/**
 * R116 (lot E, T09), R117 (R115-18) — conformité RECALCULÉE à partir de l'OBLIGATION ORIGINALE (`ob`, du manifeste) et des PREUVES chiffrées de la ligne, jamais
 * lue dans le booléen ni dans l'`attendu` déclaré par la ligne : même règle pour l'exécution (banc.mjs), la reprise et l'agrégation.
 *   detectee / faux-echec : au moins une détection sur la cible, sur chaque jambe déclarée, aucune anomalie ;
 *   sans-ecart            : aucune détection, neutralité démontrée (violations 0, preuve de neutralité présente) ;
 *   non-evaluee           : au moins une assertion visée devenue non évaluée, aucune détection, neutralité démontrée ailleurs ;
 *   cible-introuvable     : aucune détection.
 * Sans `ob` (ligne isolée), l'attendu déclaré sert d'obligation : les agrégateurs passent toujours celle du manifeste.
 */
const n0 = (x) => (Number.isInteger(x) && x >= 0 ? x : null);
const conv = (x) => String(x ?? '').replace(/^03-conversions-/, '');
const regexDe = (t) => { const m = /^\/(.*)\/([a-z]*)$/s.exec(String(t)); try { return m ? new RegExp(m[1], m[2]) : null; } catch { return null; } };
/**
 * R118 (R115-18) — l'obligation ORIGINALE est-elle couverte par les preuves ÉNUMÉRÉES de la ligne ? Avant, `detectee` avec det > 0 suffisait : une seule jambe
 * d'une mutation directe + retour, une détection sur l'aspect `health` d'une mutation `inventory`, ou sur un autre sujet, qualifiaient la mutation.
 *   identité : monde, conversion et jambe de la ligne = ceux de l'obligation ;
 *   detectee / faux-echec : `detectees` = TOUTES les détections (autant que `detections`), chacune sur un sujet que la ligne déclare visé (`cibles_visees`,
 *     ou un sujet global d'une mutation globale), d'une jambe, d'un aspect et d'une famille de l'obligation, par un mécanisme admis (perte ; aggravation si
 *     l'obligation l'admet) ; chaque jambe de l'obligation a sa détection ;
 *   non-evaluee : `ne_visees` = toutes les non-évaluations de la cible (autant que `devenus_ne`), d'une jambe de l'obligation, au motif déclaré ;
 *   sans-ecart / non-evaluee : neutralité calculée sur preuves attestées exhaustives (`neutralite.attestation`), aucune violation ;
 *   toute obligation : les listes cohérentes avec leurs compteurs. Rend la liste des défauts (vide = obligation couverte).
 */
/**
 * R119 (R115-18) — UN prédicat d'appartenance d'une assertion (`sujet|aspect|jambe`) à l'obligation, pour TOUTES les catégories (détection, non-évaluation) et
 * pour le producteur (banc.mjs) comme pour le consommateur (exécution, reprise, agrégation) : sujet visé (sauf mutation globale), monde, famille, aspect,
 * jambe. Rend la liste des écarts (vide = l'assertion relève de l'obligation). Avant, une non-évaluation n'était contrôlée que par sa jambe et son motif : un
 * autre aspect (`health` pour `data`), une autre famille ou un autre sujet qualifiaient la mutation.
 */
export function horsObligation(cle, ob, vises) {
  const [id, asp, L] = String(cle ?? '').split('|'); if (!id || !asp || !L) return [`${cle} : assertion sans identité`];
  const pb = [], v = vises instanceof Set ? vises : new Set(Array.isArray(vises) ? vises.map(String) : []);
  if (!ob.globale && !v.has(id)) pb.push(`${cle} : sujet hors de la cible visée`);
  if (ob.monde && id.includes('@') && id.split('@')[0] !== ob.monde) pb.push(`${cle} : sujet d'un autre monde`);
  if (!(ob.niveaux || []).includes(L)) pb.push(`${cle} : jambe ${L} hors de l'obligation`);
  if (ob.aspects && !ob.aspects.includes(asp)) pb.push(`${cle} : aspect ${asp} hors de l'obligation`);
  if (ob.familles && !ob.familles.includes(id.split('/')[1])) pb.push(`${cle} : famille hors de l'obligation`);
  return pb;
}
/** R119 (R115-18) — le motif d'une non-évaluation est-il celui que l'obligation déclare ? (aucun motif déclaré : tout motif) */
export const motifAdmis = (ob, raison) => { if (!ob.raison) return true; const re = regexDe(ob.raison); return !!re && re.test(String(raison)); };
export function defautsObligation(r, ob) {
  const pb = []; if (!ob) return pb;
  // (R119) métadonnée nécessaire ABSENTE de la ligne = défaut (avant : contrôle sauté)
  for (const [k, f] of [['monde', (x) => x ?? null], ['conv', conv], ['jambe', (x) => x ?? null]]) if (ob[k] != null && (r[k] === undefined || r[k] === null ? pb.push(`${k} absent de la ligne (obligation ${ob[k]})`) : f(r[k]) !== f(ob[k]))) pb.push(`${k} de la ligne (${r[k]}) ≠ obligation (${ob[k]})`);
  const niveaux = ob.niveaux || [], cle = (x) => String(x?.cle ?? '').split('|'), det = n0(r.detections ?? 0);
  const cibles = Array.isArray(r.cibles_visees) ? r.cibles_visees.map(String) : null, vises = new Set(cibles || []);
  const cible = ob.attendu === 'detectee' || ob.attendu === 'faux-echec' || ob.attendu === 'non-evaluee';
  if (cible && !ob.globale) {
    if (!cibles) pb.push('cible visée non énumérée (cibles_visees)');
    else { if (new Set(cibles).size !== cibles.length) pb.push('cible visée énumérée deux fois'); for (const id of cibles) if (ob.monde && id.includes('@') && id.split('@')[0] !== ob.monde) pb.push(`cible ${id} d'un autre monde`); }
  }
  // (R119) chaque liste ÉNUMÉRÉE : uniques, chacune dans l'obligation (même prédicat), et chaque jambe de l'obligation couverte
  const liste = (l, quoi) => { const k = l.map((x) => String(x?.cle)); if (new Set(k).size !== k.length) pb.push(`${quoi} en double`); for (const x of l) pb.push(...horsObligation(x?.cle, ob, vises)); for (const L of niveaux) if (!l.some((x) => cle(x)[2] === L)) pb.push(`jambe ${L} de l'obligation sans ${quoi}`); };
  if (ob.attendu === 'detectee' || ob.attendu === 'faux-echec') {
    const d = r.detectees;
    if (!Array.isArray(d) || d.length !== det) { pb.push(`détections non énumérées (${Array.isArray(d) ? d.length : 'aucune liste'} pour ${det})`); return pb; }
    const natures = ob.aggravation ? ['perte', 'aggravation'] : ['perte'];
    for (const x of d) {
      if (x.lieu !== (ob.globale ? 'global' : 'cible')) pb.push(`${x.cle} : lieu ${x.lieu}`);
      if (!natures.includes(x.nature)) pb.push(`${x.cle} : mécanisme ${x.nature} non admis`);
    }
    liste(d, 'détection');
  } else if (Array.isArray(r.detectees) && r.detectees.length !== det) pb.push('détections : liste ≠ compteur');
  if (ob.attendu === 'non-evaluee') {
    const l = r.ne_visees;
    // (R119) TOUTES les non-évaluations nouvelles de la ligne relèvent de l'obligation : liste = compteur (`devenus_ne`, toutes jambes et tous sujets)
    if (!Array.isArray(l) || l.length !== n0(r.devenus_ne)) pb.push(`non-évaluations de la cible non énumérées (${Array.isArray(l) ? l.length : 'aucune liste'} pour ${r.devenus_ne})`);
    else { liste(l, 'non-évaluation'); for (const x of l) if (!motifAdmis(ob, x?.raison)) pb.push(`${x.cle} : motif ${x.raison} ≠ motif déclaré`); }
  }
  if ((ob.attendu === 'sans-ecart' || ob.attendu === 'non-evaluee') && r.neutralite?.attestation !== true) pb.push('neutralité sans attestation d’exhaustivité');
  return pb;
}
export function conformiteDe(r, ob = null) {
  const att = ob ? ob.attendu : r.attendu;
  if (ob && r.attendu !== ob.attendu) return false;
  if (r.obtenu === 'erreur' || r.anomalie) return false;
  const det = n0(r.detections ?? 0), neutre = r.neutralite && n0(r.neutralite.violations) === 0;
  if (det === null) return false;
  if (ob && defautsObligation(r, ob).length) return false; // (R118, R115-18) obligation vérifiée sur les preuves énumérées
  if (att === 'sans-ecart') return r.obtenu === 'sans-ecart' && !!neutre && det === 0;
  if (att === 'non-evaluee') return r.obtenu === 'non-evaluee' && !!neutre && det === 0 && (n0(r.devenus_ne) ?? 0) > 0;
  if (att === 'detectee' || att === 'faux-echec') return r.obtenu === 'detectee' && det > 0;
  if (att === 'cible-introuvable') return r.obtenu === 'cible-introuvable' && det === 0;
  return false; // obligation inconnue : jamais conforme
}
/** Défauts d'une ligne de résultat au regard du manifeste qui l'attend (identité de campagne, définition, vérificateur, cohérence). */
function defautsLigne(r, man, campagne) {
  const def = new Map(man.attendues.map((x) => [x.id, x.definition])), obl = new Map(man.attendues.map((x) => [x.id, x.obligation])), pb = [], ob = obl.get(r.id);
  // (R117) l'obligation vient du manifeste ; la ligne ne peut ni la redéfinir ni s'en passer
  if (!ob) pb.push(`${r.id} : aucune obligation structurée dans le manifeste`);
  else if (r.attendu !== ob.attendu) pb.push(`${r.id} : obligation redéfinie par le résultat (${r.attendu} au lieu de ${ob.attendu})`);
  if (r.campagne !== campagne) pb.push(`${r.id} : résultat d'une autre campagne (${r.campagne ?? 'sans identité'})`);
  if (r.definition !== def.get(r.id)) pb.push(`${r.id} : résultat d'une autre définition de la mutation`);
  if (man.references?.verificateur && r.verificateur !== man.references.verificateur) pb.push(`${r.id} : noté par un autre vérificateur (${String(r.verificateur ?? 'inconnu').slice(0, 12)})`);
  if (r.conforme !== conformiteDe(r, ob)) pb.push(`${r.id} : conformité déclarée (${r.conforme}) contraire à l'obligation et aux preuves de la ligne`);
  return pb;
}
/**
 * Réunit les lots. `lots` : [{ ids, code, signal, resultats | null }] ; `repris` : résultats admis par `reprendre`. Rend { resultats, problemes, bilan } :
 * `bilan.execution` (toutes les attendues ont UN résultat valide de cette campagne, aucun processus en échec) et `bilan.qualifiee` (campagne complète,
 * exécutée, toutes conformes). Le dénominateur est celui du manifeste.
 */
export function reunir(man, lots, repris = []) {
  const problemes = [], vus = new Map(), attendues = new Set(man.attendues.map((x) => x.id)), def = new Map(man.attendues.map((x) => [x.id, x.definition])), obl = new Map(man.attendues.map((x) => [x.id, x.obligation]));
  const admettre = (r, d) => { if (vus.has(r.id)) { problemes.push(`${r.id} : résultat en double`); return; } if (!attendues.has(r.id)) { problemes.push(`${r.id} : résultat d'une mutation non attendue`); return; } void d; vus.set(r.id, r); };
  lots.forEach((l, i) => {
    if (l.signal || ![0, 1].includes(l.code)) problemes.push(`lot ${i} : processus en échec (${l.signal ? `interrompu, ${l.signal}` : `code ${l.code}`})`); // 1 = exécuté, des mutations non conformes
    if (!Array.isArray(l.resultats)) { problemes.push(`lot ${i} : résultats absents ou illisibles`); return; }
    // (R116, T09) code de sortie cohérent avec les lignes : 1 exige au moins une non-conformité, 0 n'en admet aucune
    if (!l.signal && [0, 1].includes(l.code)) { const nc = l.resultats.filter((r) => valide(r) && !conformiteDe(r, obl.get(r.id))).length; if (l.code === 1 && !nc) problemes.push(`lot ${i} : code 1 alors que toutes ses lignes sont conformes`); if (l.code === 0 && nc) problemes.push(`lot ${i} : code 0 avec ${nc} ligne(s) non conforme(s)`); }
    for (const r of l.resultats) {
      if (!valide(r)) { problemes.push(`lot ${i} : résultat mal formé (${String(r?.id)})`); continue; }
      { const d = defautsLigne(r, man, man.id); if (d.length) { problemes.push(...d); continue; } } // (R116, T09) identité, vérificateur, conformité recalculée
      if (!l.ids.includes(r.id)) { problemes.push(`${r.id} : rendu par le lot ${i}, qui ne devait pas l'exécuter`); continue; }
      admettre(r, i);
    }
  });
  // (R117) une ligne reprise passe le MÊME validateur, contre l'obligation de CETTE campagne, et garde sa provenance (campagne d'origine = `repris_de`)
  for (const r of repris) { const d = !r?.repris_de || r.campagne !== r.repris_de ? [`${r?.id} : reprise sans provenance d'origine`] : defautsLigne(r, man, r.repris_de); if (d.length) { problemes.push(...d.map((x) => `reprise : ${x}`)); continue; } admettre(r, 'reprise'); }
  const manquantes = [...attendues].filter((x) => !vus.has(x)); if (manquantes.length) problemes.push(`${manquantes.length} mutation(s) attendue(s) sans résultat : ${manquantes.slice(0, 12).join(', ')}`);
  const ordre = man.attendues.map((x) => x.id), resultats = [...vus.values()].sort((a, b) => ordre.indexOf(a.id) - ordre.indexOf(b.id));
  const erreurs = resultats.filter((r) => r.obtenu === 'erreur').length, nonConformes = resultats.filter((r) => !conformiteDe(r, obl.get(r.id))).map((r) => r.id);
  const execution = !problemes.length && !erreurs;
  return { resultats, problemes, bilan: { campagne: man.id, attendues: attendues.size, obtenues: resultats.length, reprises: repris.length, conformes: resultats.length - nonConformes.length, non_conformes: nonConformes, erreurs, portee: man.complete ? 'complète' : 'ciblée', execution, qualifiee: execution && man.complete && !nonConformes.length } };
}
/** Code de sortie : 0 exécutée et conforme ; 1 exécutée, des mutations non conformes ; 3 non qualifiable (échec, manque, doublon, résultat périmé). */
export const codeDe = (b) => (!b.execution ? 3 : b.non_conformes.length ? 1 : 0);
