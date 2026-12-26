// MCCB 2026-11 — comparatif final : pertes classées (même script, même table de gravité, version enregistrée dans chaque cellule) et
// temps de conversion (labo prod-like, même conteneur limité ; UMT : sous Windows), convertisseur par convertisseur.
//   node tools/results/comparer-2026-11.mjs <sortie.md>        (depuis 02-mccb/)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { scorerIdentity } from '../lib/fingerprint.mjs';
import { worldEntry } from '../lib/open.mjs';
import { readFixtures, fixtureFile, readJsonlGz } from '../lib/fixtures-io.mjs';
import { perimetreDuGel } from '../lib/perimetre.mjs';
import { verifierNotation, verifierRattachement } from '../lib/verif-notation.mjs';
import { unitesDe, comparabilite } from '../lib/couverture.mjs';
import { texteCellule, mondeVide, celluleNonPriseEnCharge, incoherencesNonPrisEnCharge } from '../lib/cellule-npc.mjs'; // (R122c-P0-1)
import { spawnSync } from 'node:child_process';
import os from 'node:os';
const OUTILS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sha256Fichier = (f) => { const h = crypto.createHash('sha256'); const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(1 << 20); try { let n; while ((n = fs.readSync(fd, b, 0, b.length, null)) > 0) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); } return h.digest('hex'); };
const memoSha = new Map(); const shaDe = (f) => { if (!memoSha.has(f)) memoSha.set(f, fs.existsSync(f) ? sha256Fichier(f) : null); return memoSha.get(f); };
// Contre-audit r114 (A01, A25) : références COURANTES de la chaîne de notation — script (empreinte calculée sur le disque), table de
// gravité (fichier lu par le tri). Une cellule notée ou triée avec d'autres est INVALIDE.
const SCRIPT_COURANT = scorerIdentity().fingerprint;
const TABLE_COURANTE = shaDe(path.join(OUTILS, '..', 'docs', 'reference', 'impact-classes.v1.json'));
const DIRECTIONS = { java: ['java_to_bedrock', 'bedrock_to_java'], bedrock: ['bedrock_to_java', 'java_to_bedrock'] };
const sens = (d) => (/^(j2b|java_to_bedrock|java)/i.test(String(d || '')) ? 'java_to_bedrock' : /^(b2j|bedrock_to_java|bedrock)/i.test(String(d || '')) ? 'bedrock_to_java' : null);

const R = path.resolve('..');
// Racine des notations `04-notation-*` : MCCB-2026-11 par défaut ; MCCB_NOTATION_RACINE pour vérifier une répétition (09/11/2026).
const NR = process.env.MCCB_NOTATION_RACINE ? path.resolve(process.env.MCCB_NOTATION_RACINE) : R;
const REV = process.env.MCCB_REVISION || 'r114';
const COLONNES = [
  { nom: 'WorldSwitch avant correction (5e2e2d5)', notes: '04-notation-worldswitch-avant-table18', runs: '03-conversions-worldswitch', ws: true },
  { nom: 'WorldSwitch c25', notes: '04-notation-worldswitch-c25', runs: '03-conversions-worldswitch-c25', ws: true },
  { nom: 'WorldSwitch c26', notes: '04-notation-worldswitch-c26', runs: '03-conversions-worldswitch-c26', ws: true },
  // c27 (09/11/2026) : commandes J04 corrigées (faux joueurs « # » cités, clés de traduction, store success).
  { nom: 'WorldSwitch c27', notes: '04-notation-worldswitch-c27', runs: '03-conversions-worldswitch-c27', ws: true },
  // c28 (10/11/2026) : c27 + couleur de l'axolotl (Java 1 wild / 3 cyan ↔ Bedrock 1 cyan / 3 wild).
  { nom: 'WorldSwitch c28', notes: '04-notation-worldswitch-c28', runs: '03-conversions-worldswitch-c28', ws: true },
  // c29 (10/11/2026) : c28 + états de bloc Bedrock rendus au retour (âge du varech/des lianes, infiniburn, chaudron, purpur).
  { nom: 'WorldSwitch c29', notes: '04-notation-worldswitch-c29', runs: '03-conversions-worldswitch-c29', ws: true },
  // c30 (10/11/2026) : c29 + bébé hoglin (`Age`, pas `IsBaby`) + générateur de monstres (NBT d'entité rendu au retour).
  { nom: 'WorldSwitch c30', notes: '04-notation-worldswitch-c30', runs: '03-conversions-worldswitch-c30', ws: true },
  // c31 (10/11/2026) : c30 + états Java seuls (`\0JETATS`), zone de tick circulaire (carré, prouvé BDS 1.26.62.1), données Bedrock des créatures et des seaux, temps de guérison, identifiant du bonus d’apparition.
  { nom: 'WorldSwitch c31', notes: '04-notation-worldswitch-c31', runs: '03-conversions-worldswitch-c31', ws: true },
  // c32 (10/11/2026) : c31 + défauts Java 26.3 officiels, empreinte brute (champignon), générateur vide (prouvé BDS), verrou et block entities sans place Bedrock, composants d’objet (modèle, pot 26.3, baril), modificateurs d’effet (UUID du DataFixer).
  { nom: 'WorldSwitch c32', notes: '04-notation-worldswitch-c32', runs: '03-conversions-worldswitch-c32', ws: true },
  // c33 (10/11/2026) : c32 + abeilles d’un nid et auteur (xuid) d’un livre écrit rendus au retour.
  { nom: 'WorldSwitch c33', notes: '04-notation-worldswitch-c33', runs: '03-conversions-worldswitch-c33', ws: true },
  { nom: 'Chunker 1.21.0', notes: '04-notation-chunker-1.21.0', runs: '03-conversions-chunker-1.21.0' },
  { nom: 'je2be (core 8dfc4de)', notes: '04-notation-je2be-8dfc4de', runs: '03-conversions-je2be-8dfc4de' },
  // UMT : application Windows à fenêtres, payante, sans mode commande → convertie et chronométrée SOUS WINDOWS, pas au labo.
  { nom: 'UMT 1.5.10 (temps Windows)', notes: '04-notation-umt-1.5.10', runs: '03-conversions-umt-1.5.10', windows: true },
];
// Règle 178 : colonnes et mondes du gel authentifié de la révision, sinon liste complète.
const { colonnes: CONV, mondes: MONDES, gel: GEL } = perimetreDuGel(path.join(OUTILS, '..', 'reports', 'freeze', `FREEZE-${REV}.json`), COLONNES, ['J01', 'J02', 'J03', 'J04', 'J05', 'B01', 'B02', 'B03', 'R01']);
const lire = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const n = (x) => (x == null ? '—' : x.toLocaleString('fr-FR'));
// Révision 1.10 du registre (07/11/2026, étape 3) : R01 renoté pour TOUS les convertisseurs avec le
// registre dérivé (fixtures/derive-table110.mjs), dans `<notes>-table110/R01` ; utilisé dès qu'il existe.
// Table de gravité 1.10 (07/11/2026 : coffre double aux moitiés inversées = MINOR) : tri refait pour
// tous dans `<notes>-gravite110/<MONDE>` (retrier-gravite110.sh), prioritaire dès qu'il existe.
// Révision 1.11 (08/11/2026, lots 1 à 3 « détails » + table de gravité 1.11) : tous les mondes renotés
// dans `<notes>-r111/<MONDE>` (renoter-r111.sh).
// Révision 1.12 (audit du 09/11/2026 : erreurs de jugement corrigées, état et détails des échanges, table 1.12) :
// Révision 1.13 (rapport du 09/11/2026 : blocs A1-A3/B1, entités 1-10, entités en trop, table 1.13) : SEULE
// source lue (`<notes>-r113/<MONDE>`, renoter-r113.sh). Plus aucun repli silencieux sur une notation
// plus ancienne : une cellule absente reste vide et est signalée.
const notesDe = (c, m) => {
  for (const suf of [`-${REV}`]) {
    const f = path.join(NR, `${c.notes}${suf}`, m, 'pertes-par-gravite.json');
    if (fs.existsSync(f)) return f;
  }
  return null;
};
const nR111 = CONV.reduce((a, c) => a + MONDES.filter((m) => fs.existsSync(path.join(NR, `${c.notes}-${REV}`, m, 'pertes-par-gravite.json'))).length, 0);
const g110 = CONV.filter((c) => fs.existsSync(path.join(R, `${c.notes}-table110`, 'R01', 'pertes-par-gravite.json'))).length;
// Monde vide : aucun bloc contrôlé retrouvé à l'aller (ex. je2be Java → Bedrock, 0 chunk) — signalé.
const vide = (c, m) => {
  const f = notesDe(c, m); if (!f) return false;
  // (R122c-P0-1) une cellule NON PRISE EN CHARGE (sortie sans chunk) est vide aussi : son FAIL d'identité est devenu UNSUPPORTED
  return mondeVide(lire(path.join(path.dirname(f), 'summary.json')));
};
// Audit r114 (C2, C15, I19) — une cellule n'entre au comparatif que si TOUT ce qu'elle lit se tient :
//  • le tri par gravité a été fait sur CES résultats (empreinte des résultats dans le tri = celle du résumé) ;
//  • les sorties notées sont celles qui sont sur le disque aujourd'hui (empreintes du résumé = run.json des deux jambes) ;
//  • la notation est complète (toutes les familles) ;
// sinon la cellule est dite INVALIDE avec sa raison — jamais un ancien verdict présenté comme courant. L'ouverture de chaque
// sortie est affichée ; le registre, le script et la table de gravité doivent être les mêmes pour toute la ligne / le tableau.
const avertissements = []; // (F09) publiés sous le tableau
const coherence = { registres: {}, scripts: new Set(), tables: new Set(), modes: new Set() };
// Contre-audit r114 (A01) : avant, les empreintes DÉCLARÉES par le résumé et le tri étaient comparées entre elles ; deux JSON
// concordants suffisaient (T8 : cellule « 0 · 0 · 0 » sans résultats ni enregistrement de conversion). Ici chaque lien est
// RECALCULÉ sur les fichiers réels : résultats, sorties des deux jambes, enregistrements de conversion, registre, script, table ;
// tout fichier ou lien obligatoire absent rend la cellule INVALIDE.
// Rapport F/G (F02, V3) : le tri publié doit être CELUI que la table courante donne sur ces résultats — refait ici et comparé octet à octet
// (niveaux, compteurs, pertes) ; un tri retouché ou d'une autre cellule ne passe plus.
const triRefait = (dossier, j) => {
  const t = path.join(os.tmpdir(), `mccb-tri-${process.pid}.json`);
  try {
    const p = spawnSync(process.execPath, ['--max-old-space-size=12000', path.join(OUTILS, 'results', 'impact-report.mjs'), dossier, '--json', t], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (p.status !== 0) return (p.stderr || 'échec').trim().split('\n').slice(0, 3).join(' ').slice(0, 200);
    return JSON.stringify(lire(t)) === JSON.stringify(j) ? null : 'contenu différent du tri refait sur les mêmes résultats';
  } finally { fs.rmSync(t, { force: true }); }
};
const entreeDe = (w) => { try { return worldEntry(w); } catch { return null; } };
const registreCourant = (w) => { try { return fixtureFile(w); } catch { return null; } };
const memoControle = new Map();
const controle = (c, m) => { const k = `${c.notes}|${m}`; if (!memoControle.has(k)) memoControle.set(k, controler(c, m)); return memoControle.get(k); };
const controler = (c, m) => {
  const fj = notesDe(c, m); if (!fj) return null;
  const j = lire(fj), s = lire(path.join(path.dirname(fj), 'summary.json'));
  if (!j || !s) return ['résumé ou tri illisible'];
  const pb = [];
  const dossier = path.dirname(fj);
  // (V3) ce résumé est bien celui de CETTE cellule : monde, jambes, convertisseur des enregistrements de cette colonne, tri du même objet
  if (String(s.world || '').split('@')[0] !== m) pb.push(`résumé du monde ${s.world ?? '?'}, cellule ${m}`);
  for (const [k, v] of [['direct_run', `${m}_aller`], ['roundtrip_run', `${m}_retour`]]) if (s[k] && s[k] !== v) pb.push(`jambe ${s[k]} au lieu de ${v}`);
  for (const k of ['world', 'converter', 'direct_run', 'roundtrip_run']) if ((j[k] ?? null) !== (s[k] ?? null)) pb.push(`tri et résumé de deux notations différentes (${k})`);
  if (s.editions_detectees && entreeDe(s.world)) { const e = entreeDe(s.world).edition, autre = e === 'java' ? 'bedrock' : 'java'; if ((s.editions_detectees.direct && s.editions_detectees.direct !== autre) || (s.editions_detectees.roundtrip && s.editions_detectees.roundtrip !== e)) pb.push('édition détectée d’une sortie inattendue'); } else if (!s.editions_detectees) pb.push('notation sans édition détectée des sorties');
  // résultats : présents, empreinte réelle = celle du résumé = celle lue par le tri ; retour réellement noté
  const fr = path.join(dossier, s.results_file?.file || 'results.jsonl.gz');
  const shaR = shaDe(fr);
  if (!shaR) pb.push('résultats détaillés absents');
  else {
    // (F02) données lues authentifiées : empreintes réelles, registre, compteurs et couverture recomptés ligne par ligne
    const v = verifierNotation(dossier, { registre: registreCourant(s.world) }); pb.push(...v.problemes.filter((x) => !/^registre lu différent/.test(x)));
    // (Q03) sorties citées = sorties gelées de CE convertisseur (les autres références sont contrôlées par verifierNotation)
    for (const x of verifierRattachement(s, { convertisseur: c.runs.replace(/^03-conversions-/, '') })) if (!pb.includes(x)) pb.push(x);
    if (!v.problemes.length) { const t = triRefait(dossier, j); if (t) pb.push(`tri par gravité non authentifié (${t})`); }
  }
  if (!j.notation) pb.push('tri d’avant le 08/12/2026 (sans lien avec sa notation)');
  else {
    if (j.notation.results_sha256 !== s.results_file?.sha256 || (shaR && j.notation.results_sha256 !== shaR)) pb.push('tri par gravité périmé (autres résultats)');
    if (j.notation.familles !== 'toutes' || (s.families && s.families !== 'toutes')) pb.push('notation partielle (familles limitées)');
  }
  // script et table : ceux d'aujourd'hui (une cellule d'un ancien vérificateur n'est pas courante, même cohérente avec elle-même)
  if (!s.scorer?.fingerprint) pb.push('notation sans empreinte de script');
  else if (s.scorer.fingerprint !== SCRIPT_COURANT) pb.push('notée par un autre état du vérificateur que celui du disque');
  if (!j.table?.sha256) pb.push('tri sans empreinte de table de gravité');
  else if (j.table.sha256 !== TABLE_COURANTE) pb.push('triée avec une autre table de gravité que celle du disque');
  // registre : celui que le routage désigne aujourd'hui pour ce monde, empreinte réelle
  try {
    const fx = readFixtures(s.world);
    if (!s.fixtures?.file_sha256 || fx.file_sha256 !== s.fixtures.file_sha256) pb.push('registre différent du registre courant de ce monde');
  } catch (e) { pb.push(`registre courant illisible (${String(e.message).slice(0, 60)})`); }
  // enregistrements de conversion : présents ; sortie réelle = déclarée = notée ; chaîne complète et directions inverses
  let entree = null; try { entree = worldEntry(s.world); } catch { entree = null; }
  const runs = {};
  for (const [jambe, cle, id] of [['aller', 'direct_output_sha256', s.direct_run], ['retour', 'roundtrip_output_sha256', s.roundtrip_run]]) {
    if (!id) { pb.push(`jambe ${jambe} absente du résumé`); continue; }
    const fr2 = path.join(R, c.runs, id, 'run.json'); const run = lire(fr2);
    if (!run) { pb.push(`enregistrement de conversion ${jambe} absent (${id})`); continue; }
    runs[jambe] = run;
    if (JSON.stringify(run.converter ?? null) !== JSON.stringify(s.converter_build ?? null) && jambe === 'aller') pb.push('convertisseur du résumé ≠ convertisseur de l’enregistrement');
    if (JSON.stringify(run.options ?? null) !== JSON.stringify(s.options ?? null) && jambe === 'aller') pb.push('options du résumé ≠ options de l’enregistrement');
    if (!run.output?.sha256 || !s[cle] || run.output.sha256 !== s[cle]) pb.push(`sortie ${jambe} : empreinte déclarée ≠ empreinte notée`);
    const fo = run.output?.file ? path.join(R, c.runs, id, run.output.file) : null;
    const shaO = fo ? shaDe(fo) : null;
    if (!shaO) pb.push(`sortie ${jambe} absente du disque`);
    else if (shaO !== run.output.sha256) pb.push(`sortie ${jambe} modifiée (empreinte réelle différente)`);
  }
  if (runs.aller && entree?.asset?.sha256 && runs.aller.source?.sha256 !== entree.asset.sha256) pb.push('l’aller n’a pas converti la source canonique');
  if (runs.aller && runs.retour && runs.retour.source?.sha256 !== runs.aller.output?.sha256) pb.push('le retour n’a pas converti la sortie de l’aller');
  if (entree?.edition) {
    const [a, b] = DIRECTIONS[entree.edition] || [];
    if (runs.aller && sens(runs.aller.direction) !== a) pb.push(`direction de l’aller « ${runs.aller.direction ?? 'absente'} » ≠ ${a}`);
    if (runs.retour && sens(runs.retour.direction) !== b) pb.push(`direction du retour « ${runs.retour.direction ?? 'absente'} » ≠ ${b}`);
  }
  if (runs.aller && runs.retour && JSON.stringify(['name', 'version', 'commit'].map((k) => runs.aller.converter?.[k] ?? null)) !== JSON.stringify(['name', 'version', 'commit'].map((k) => runs.retour.converter?.[k] ?? null))) pb.push('aller et retour faits par deux versions différentes du convertisseur');
  // retour réellement noté (au moins une assertion évaluée au retour), pas seulement nommé
  if (s.lectures_impossibles) for (const k of ['direct', 'roundtrip']) if (s.lectures_impossibles[k]?.nombre) avertissements.push(`${c.nom} / ${m} / ${k === 'direct' ? 'aller' : 'retour'} : ${s.lectures_impossibles[k].nombre} donnée(s) présente(s) non décodée(s) par le vérificateur (non jugées) — ${s.lectures_impossibles[k].exemples?.[0] ?? ''}`);
  if (shaR && s.roundtrip_run) {
    let evalue = false;
    try { for (const o of readJsonlGz(fr)) { if (Object.values(o.aspects || {}).some((v) => v.roundtrip?.evaluated)) { evalue = true; break; } } } catch { pb.push('résultats illisibles'); }
    if (!evalue) pb.push('retour nommé mais aucune assertion évaluée au retour');
  }
  if (s.chaines_non_exactes?.documents) pb.push(`${s.chaines_non_exactes.documents} document(s) NBT aux chaînes non décodées exactement`);
  if (!s.roundtrip_run) pb.push('aller seul (pas de retour noté)');
  pb.push(...incoherencesNonPrisEnCharge(s, j)); // (R122c-P0-1) verdict de cellule cohérent avec ses compteurs et avec son tri
  (coherence.registres[m] ||= new Set()).add(s.fixtures?.file_sha256 || '?'); coherence.scripts.add(s.scorer?.fingerprint || '?'); coherence.tables.add(j.table?.version || '?'); coherence.modes.add(s.grading?.mode || '?');
  return pb;
};
const cellule = (c, m, cote) => {
  const j = lire(notesDe(c, m));
  if (!j) return 'non noté';
  const pb = controle(c, m);
  if (pb?.length) return `INVALIDE — ${pb.join(' ; ')}`;
  // MCCB 2026-12 (constat D-1) : poids réel (une entité en trop compte pour une) et assertions NON ÉVALUÉES de la cellule ; contre-audit r114 (A02) :
  // aspects aux unités non jugées signalés ; (A23) clés inconnues du jeu recensées à part. (R122c-P0-1) Rendu PARTAGÉ avec le tri (lib/cellule-npc.mjs) :
  // une cellule NON PRISE EN CHARGE s'affiche comme telle, avec son motif et ses preuves, jamais « 0 · 0 · 0 ».
  const s = lire(path.join(path.dirname(notesDe(c, m)), 'summary.json'));
  return texteCellule(j, s, cote, { ouverture: j.ouverture?.[cote], vide: vide(c, m), n });
};
// Contre-audit r114 (A02) : couverture FINE par famille.aspect (unités nommées) et PÉRIMÈTRE COMMUN effectivement évalué pour tous
// les convertisseurs d'un monde (assertions évaluées partout) et exclusions propres à chaque sortie.
const UNITES = [[/^terrain\.(blocks|added|states|water)\./, 'blocs'], [/^terrain\.biomes\./, 'cellules 4×4×4'], [/^terrain\.ticks\./, 'mises à jour programmées'], [/^structure\./, 'blocs'], [/\.trade_/, 'conditions d’offre'], [/\.(data|persistent)\./, 'propriétés'], [/\.details\./, 'détails d’objet']];
const uniteDe = (k) => (UNITES.find(([re]) => re.test(k)) || [null, 'unités'])[1];
/** assertion → unités internes jugées / non jugées (les verdicts évalués ; NE et NA exclus). */
const evaluesDe = (c, m, cote) => {
  const fj = notesDe(c, m); if (!fj) return null; const s = lire(path.join(path.dirname(fj), 'summary.json'));
  const fr = path.join(path.dirname(fj), s?.results_file?.file || 'results.jsonl.gz'); if (!fs.existsSync(fr)) return null;
  const out = new Map();
  for (const o of readJsonlGz(fr)) { for (const [a, v] of Object.entries(o.aspects || {})) if (v[cote]?.evaluated && v[cote].status !== 'NOT_APPLICABLE') { const u = unitesDe(v[cote]); out.set(`${o.id}|${a}`, { fam: `${o.family}.${a}`, j: u.juges, n: u.non ?? 0, u: v[cote].evidence?.unites ?? null }); } } // (R115-03) avec l'identité des unités
  return out;
};
// (F17, X01, R115-03) comparabilité des unités jugées : lib/couverture.mjs
function couvertureFine() {
  const md = ['# MCCB 2026-11 — couverture fine et périmètre commun', '', 'Unités par famille.aspect (jamais additionnées entre familles) : jugées / non jugées, sujets non évalués et non applicables. Cellules INVALIDES exclues.',
    'Le « périmètre commun » est une intersection d’ASSERTIONS (identifiant et aspect), pas d’unités : la colonne « comparaison » dit, par aspect, si LES MÊMES unités ont été jugées pour tous (ensembles comparés, pas leurs nombres) ; « INDÉTERMINÉE » ou « NON DÉMONTRÉE » = les pertes des colonnes ne sont pas directement comparables sur cet aspect.', ''];
  for (const m of MONDES) for (const cote of ['direct', 'roundtrip']) {
    // (R122c-P0-1) cellule NON PRISE EN CHARGE : hors du périmètre commun (aucune unité jugée)
    const valides = CONV.filter((c) => notesDe(c, m) && !(controle(c, m) || []).length && !celluleNonPriseEnCharge(lire(path.join(path.dirname(notesDe(c, m)), 'summary.json'))));
    if (!valides.length) continue;
    md.push(`## ${m} — ${cote === 'direct' ? 'aller' : 'retour'}`, '');
    const sets = valides.map((c) => [c, evaluesDe(c, m, cote)]).filter(([, x]) => x); let comp = {};
    if (sets.length > 1) {
      const tous = new Set(sets.flatMap(([, y]) => [...y.keys()]));
      const commun = [...sets[0][1].keys()].filter((k) => sets.every(([, x]) => x.has(k)));
      comp = comparabilite(sets.map(([, x]) => x));
      const ind = Object.entries(comp).filter(([, p]) => p.communes && !p.demontree);
      md.push(`Assertions évaluées pour tous : ${n(commun.length)} sur ${n(tous.size)} (intersection d’assertions, pas d’unités). Évaluées ailleurs, pas ici : ${sets.map(([c, x]) => `${c.nom} ${n([...tous].filter((k) => !x.has(k)).length)}`).join(' ; ')}. Aspects dont la comparabilité n’est pas démontrée : ${ind.length ? ind.map(([k]) => k).join(', ') : 'aucun'}.`, '');
    }
    md.push(`| famille.aspect (unité) | ${valides.map((c) => c.nom).join(' | ')} | comparaison |`, `|---|${valides.map(() => '---').join('|')}|---|`);
    const resumes = valides.map((c) => lire(path.join(path.dirname(notesDe(c, m)), 'summary.json'))?.couverture_interne || {});
    const cles = [...new Set(resumes.flatMap((x) => Object.keys(x).filter((k) => k.endsWith(`.${cote}`))))].sort();
    const excl = (v) => (v.proprietes_non_jugees ? ` · propriétés exclues ${Object.entries(v.proprietes_non_jugees).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, x]) => `${k} ${n(x)}`).join(', ')}` : '');
    for (const k of cles) md.push(`| ${k.slice(0, -cote.length - 1)} (${uniteDe(k)}) | ${resumes.map((x) => { const v = x[k]; return v ? `${n(v.juges)} / ${n(v.non_juges)}${v.incompatibles ? ` · sans porteur ${n(v.incompatibles)}` : ''}${v.sujets_appariement_approche ? ` · appariement approché ${n(v.sujets_appariement_approche)}` : ''}${v.sujets_non_evalues ? ` · NE ${n(v.sujets_non_evalues)}` : ''}${v.sujets_non_applicables ? ` · NA ${n(v.sujets_non_applicables)}` : ''}${excl(v)}` : '—'; }).join(' | ')} | ${comp[k.slice(0, -cote.length - 1)]?.etat ?? (sets.length > 1 ? 'non évaluée pour tous' : '—')} |`);
    md.push('');
  }
  return md.join('\n');
}
const temps = (c) => {
  const t = lire(path.join(R, c.runs, 'temps-et-ressources.json')) || [];
  return Object.fromEntries(t.map((r) => [r.leg, c.ws ? { s: r.conv_s, pic: r.conv_peak_mib, st: r.status } : { s: r.s, pic: r.peak, st: r.status, umt: r.umt }]));
};
const f1 = (x) => (x == null || Number.isNaN(x) ? '—' : x.toFixed(1).replace('.', ','));
const nG = CONV.reduce((a, c) => a + MONDES.filter((m) => fs.existsSync(path.join(R, `${c.notes}-gravite110`, m, 'pertes-par-gravite.json'))).length, 0);
const tous = CONV.length * MONDES.length;
const md = ['# MCCB 2026-11 — comparatif final', '',
  nR111 === tous
    ? 'Même script de notation (02-mccb, **révision ' + REV + '** : toutes les familles, aller et retour ; table de gravité vérifiée identique pour toutes les cellules, voir plus bas), mêmes sources, même liste d’objets contrôlés pour tous — dossiers 04-notation-<convertisseur>-' + REV + '/.'
    : nR111 ? `**Renotation ${REV} incomplète : ${nR111}/${tous}** — les cellules manquantes sont laissées vides ; le tableau n’est pas publiable.`
    : nG === tous ? 'Même script de notation (table de gravité 1.10), mêmes sources, même liste d’objets contrôlés pour tous — dossiers `04-notation-<convertisseur>-gravite110/`.'
    : `Tri par la table de gravité 1.10 en cours (${nG}/${tous}).`,
  'Cellule : **critiques · majeures · mineures** (transitoires et techniques dans les rapports par monde), puis, à l’aller, les pertes NORMALES (sans solution : aucun convertisseur ne peut les éviter ; jamais mêlées aux trois autres nombres), puis la part d’assertions NON ÉVALUÉES de la cellule (ce que le script ne sait pas juger : 0 · 0 · 0 ne dit rien de cette part). « ⚠ monde vide » : aucun bloc contrôlé retrouvé à l’aller.',
  GEL ? `Périmètre : celui du gel ${REV} (${CONV.length} convertisseurs, ${MONDES.length} mondes), empreinte ${GEL}.` : `Périmètre : aucun gel ${REV} authentifié — tableau non officiel.`,
  'Un monde n’est jamais additionné à un autre. Rapports détaillés : 04-notation-<convertisseur>-' + REV + '/<MONDE>/PERTES-PAR-GRAVITE.md.',
  'Les nombres sont des ÉLÉMENTS abîmés, classés par gravité : chaque bloc, état de bloc, cellule de biome, créature, bloc à contenu, pile ou réglage compte pour un (décision du 18/12/2026, règle 479) ; un chunk perdu compte donc tous ses blocs. Une structure compte pour une. Le nombre de verdicts est dans les rapports par monde.',
  !MONDES.includes('R01') ? 'R01 (monde privé) : hors du périmètre de cette révision.' : 'R01 : registre révisé (1.10 : piles Bedrock au `Block` ancien non jugées ; 1.11 : détails ; 1.12 : échanges ; 1.13 : conditions d’échange séparées, créatures en trop), le même pour toutes les colonnes.', ''];
md.splice(md.length - 1, 0, 'Hors des comptes : WorldSwitch garde en l’air les textes flottants Java grâce à un petit pack ajouté au monde (créatif ou triche). C’est un plus : aucun crédit pour lui, aucune erreur pour les convertisseurs qui n’ajoutent pas de pack (règle 366, `docs/converters/worldswitch.md`).');
for (const [cote, titre] of [['direct', 'Conversion directe (aller)'], ['roundtrip', 'Aller-retour']]) {
  md.push(`## ${titre}`, '', `| Monde | ${CONV.map((c) => c.nom).join(' | ')} |`, `|---|${CONV.map(() => '---').join('|')}|`);
  for (const m of MONDES) md.push(`| ${m} | ${CONV.map((c) => cellule(c, m, cote)).join(' | ')} |`);
  md.push('');
}
// Cohérence du tableau (audit r114, C2) : même registre par monde, même script, même table de gravité, même mode.
{
  const ecarts = [];
  for (const [m, set] of Object.entries(coherence.registres)) if (set.size > 1) ecarts.push(`registre différent selon les colonnes pour ${m}`);
  if (coherence.scripts.size > 1) ecarts.push(`${coherence.scripts.size} scripts de notation différents`);
  if (coherence.tables.size > 1) ecarts.push(`${coherence.tables.size} tables de gravité différentes (${[...coherence.tables].join(', ')})`);
  md.push(ecarts.length ? `**⚠ Tableau NON COMPARABLE : ${ecarts.join(' ; ')}.**` : `Cohérence vérifiée : un seul script de notation, une seule table de gravité (${[...coherence.tables].join('') || '—'}), le même registre par monde pour toutes les colonnes ; mode de notation : ${[...coherence.modes].join(', ') || '—'}${coherence.modes.has('dev') ? ' — **notation de développement, non publiable comme officielle**' : ''}.`, '');
}
if (avertissements.length) md.push('## Données non décodées', '', ...avertissements.map((x) => `- ${x}`), '');
md.push('**Comparaison entre colonnes** : les nombres portent sur les mêmes ASSERTIONS du registre, pas toujours sur les mêmes unités jugées ; les aspects dont la comparabilité n’est pas démontrée sont listés, par monde, dans le fichier de couverture.', '');
md.push('## Temps de conversion (secondes) et pic mémoire (Mio)', '',
  'Labo Linux prod-like, un conteneur neuf par conversion, 4 CPU, 5 632 Mio sans swap, sans réseau, pour tous.',
  'WorldSwitch : durée du job dans le service de conversion déjà démarré. Chunker et je2be : durée du processus',
  '(démarrage de Java compris pour Chunker). Pic : `memory.peak` du cgroup ; « — » = conversion trop courte pour un relevé.',
  '**UMT : temps mesurés sous Windows, PAS au labo Linux** (application Windows à fenêtres sans mode commande, pilotée à',
  'l’écran sur le PC de l’utilisateur, 16 cœurs, 31 Go, sans limite). « ≤ X s » = heure système avant le clic → après le message',
  'de fin vu à l’écran, majorant qui inclut le délai du pilotage ; entre parenthèses, le temps affiché par UMT (m:ss). Pic non mesuré.',
  'Les temps d’UMT ne sont donc pas comparables à la seconde près avec ceux des autres colonnes.', '',
  `| Conversion | ${CONV.map((c) => c.nom).join(' | ')} |`, `|---|${CONV.map(() => '--:').join('|')}|`);
const T = CONV.map(temps);
for (const m of MONDES) for (const sens of ['aller', 'retour']) {
  const leg = `${m}_${sens}`;
  md.push(`| ${leg} | ${T.map((t, i) => (!t[leg] ? '—' : CONV[i].windows
    ? `≤ ${f1(t[leg].s)} s (UMT ${t[leg].umt ?? '?'}) · —`
    : `${f1(t[leg].s)} s · ${t[leg].pic ? `${f1(t[leg].pic)} Mio` : '—'}`)).join(' | ')} |`);
}
md.push('');
// Contenu EN TROP au retour (même édition que la source) : compté par le lecteur indépendant
// (tools/results/compter-2026-11.mjs), types dont il y a plus d’exemplaires qu’à la source. Non noté :
// un ajout n’est pas forcément une faute (lit Java qui reçoit son bloc-entité, entité en attente gardée).
// Audit du 09/11/2026 : section RETIRÉE du comparatif publié. `comptes-tous.json` vient d'un ancien comptage
// (compter-2026-11.mjs) : pas de colonne c26, et un SOLDE par catégorie (10 vaches en trop et 10 cochons perdus
// donnent « 0 »). À refaire avec un comptage par type, sans solde, sur les sorties r112, avant de la republier.
const C = process.env.MCCB_CONTENU_EN_TROP === 'oui' ? lire(path.join(R, '05-rapports', 'verification-2026-11', 'comptes-tous.json')) : null;
if (!C) md.push('_Contenu en trop après l’aller-retour : non publié (comptage à refaire, voir l’audit du 09/11/2026)._', '');
if (C) {
  // même ordre que CONV ; c26 n'a pas (encore) de comptes : « — »
  const NOMS = ['WS avant', 'WS c25', 'WS c26', 'WS c27', 'WS c28', 'WS c29', 'WS c30', 'WS c31', 'WS c32', 'WS c33', 'Chunker', 'je2be', 'UMT'];
  md.push('## Contenu en trop après l’aller-retour (compté, non noté)', '',
    'Solde, par catégorie, des blocs-entités et entités du monde revenu par rapport à la source (lecteur indépendant) ; entre parenthèses, les types en hausse.',
    'Les entités en attente dans des chunks pas finis de générer sont comptées à la source.', '',
    `| Monde | ${CONV.map((c) => c.nom).join(' | ')} |`, `|---|${CONV.map(() => '---').join('|')}|`);
  for (const m of MONDES) {
    if (!C[m]) continue;
    md.push(`| ${m} | ${NOMS.map((k) => {
      const e = C[m].conv[k]?.ecarts_retour; if (!e) return '—';
      // solde par catégorie : un type renommé (boat → oak_boat, zombie_pigman → zombified_piglin) s'annule
      const solde = (o) => Object.values(o).reduce((a, v) => a + v, 0);
      const parts = [['blocs-entités', e.be], ['entités', e.ent]].map(([nom, o]) => {
        const s = solde(o); if (s <= 0) return null;
        const top = Object.entries(o).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k2, v]) => `${k2} ${v}`).join(', ');
        return `${nom} +${n(s)} (${top})`;
      }).filter(Boolean);
      return parts.length ? parts.join(' ; ') : '0';
    }).join(' | ')} |`);
  }
  md.push('');
}
fs.writeFileSync(process.argv[2], md.join('\n'));
fs.writeFileSync(process.argv[2].replace(/(\.md)?$/, '.couverture.md'), couvertureFine());
console.log(md.join('\n'));
