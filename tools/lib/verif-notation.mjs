// Rapport F01–G23 (F02, V3) — AUTHENTIFICATION d'une notation à partir des octets réellement lus.
// Avant : le tri par gravité lisait résultats et registre, puis recopiait leurs empreintes depuis le résumé ; le comparatif comparait
// ces déclarations entre elles. Ici : empreintes calculées sur les données traitées, compteurs du résumé recomptés ligne par ligne,
// sujets du registre et lignes de résultats en correspondance exacte. Partagé par impact-report.mjs et comparer-2026-11.mjs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { parseJsonlBuffer, readFixtures } from './fixtures-io.mjs';
import { STATUSES, LEVELS } from './status.mjs';
import { noterCouverture, incoherences } from './couverture.mjs';
import { freezeFixtureRefs, OFFICIAL_FREEZES } from './freeze-ref.mjs';
import { outputRegistry } from './output-registry.mjs';
import { REPO_ROOT } from './archive.mjs';
import { ecartsIdentite, CHAMPS_RAPPORTS } from './java-oracle.mjs';
import { worldEntry } from './open.mjs';

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
/** Compteurs famille|aspect|niveau recomptés depuis les lignes (même définition que oracles/evaluate.mjs). */
export function recompter(rows) {
  const n = {}, couverture = {};
  const bump = (f, a, l, v) => { const c = (n[`${f}|${a}|${l}`] ||= { ...Object.fromEntries(STATUSES.map((x) => [x, 0])), not_evaluated: 0 }); if (v.evaluated) c[v.status]++; else c.not_evaluated++; };
  for (const r of rows) for (const [a, lv] of Object.entries(r.aspects || {})) for (const l of ['direct', 'behavior', 'roundtrip']) if (lv[l]) { bump(r.family, a, l, lv[l]); if (l !== 'behavior') noterCouverture(couverture, r.family, a, l, lv[l]); }
  return { compteurs: n, couverture };
}
/**
 * Mission 13/12 (Q01) — ENSEMBLE EXACT des assertions attendues : pour chaque sujet du registre, ses aspects (et eux seuls), chacun aux trois
 * niveaux, avec un verdict bien formé. Avant, seuls les sujets étaient comparés : une assertion retirée d'une ligne, agrégats recalculés,
 * passait (Chunker B01 : 23 → 22 pertes majeures). Le registre décide ; aucune liste d'aspects n'est déduite des résultats.
 */
export function assertionsAttendues(rows, subjects) {
  const n = {}, ex = {}; const noter = (k, t) => { n[k] = (n[k] || 0) + 1; (ex[k] ||= []).length < 2 && ex[k].push(t); };
  const parId = new Map(subjects.map((s) => [s.id, s]));
  for (const x of rows) {
    const s = parId.get(x.id); if (!s) continue; // (sujet inconnu : compté par la correspondance des sujets)
    if (x.family !== s.family) noter('famille différente du registre', x.id);
    const att = Object.keys(s.aspects || {}), vus = Object.keys(x.aspects || {});
    for (const a of att) if (!vus.includes(a)) noter('assertion(s) attendue(s) absente(s)', `${x.id}|${a}`);
    for (const a of vus) {
      if (!att.includes(a)) { noter('aspect(s) inconnu(s) du registre', `${x.id}|${a}`); continue; }
      const lv = x.aspects[a] || {};
      for (const l of Object.keys(lv)) if (!LEVELS.includes(l)) noter('niveau(x) inconnu(s)', `${x.id}|${a}|${l}`);
      for (const l of LEVELS) {
        const v = lv[l]; const cle = `${x.id}|${a}|${l}`;
        if (!v) { noter('niveau(x) absent(s)', cle); continue; }
        if (v.evaluated === true ? !STATUSES.includes(v.status) || !v.rule : v.evaluated !== false || (v.status !== null && v.status !== undefined) || !v.reason) noter('verdict(s) mal formé(s)', cle);
        const pb = incoherences(v); if (pb.length) noter('preuve(s) de couverture incohérente(s)', `${cle} : ${pb[0]}`); // (Q02)
      }
    }
  }
  return Object.entries(n).map(([k, c]) => `${c} ${k} (${ex[k].join(' ; ')})`);
}

/**
 * R115-10 — l'oracle Java OBSERVÉ par la notation (ce qui a été lu et exécuté) : complet, conforme à ses références, et le même que celui qui a normalisé les
 * mondes notés. Le drapeau `authenticated` et les valeurs attendues ne prouvent rien de ce qui a tourné.
 */
export function verifierOracleObserve(summary, attendu, source, { exiges = CHAMPS_RAPPORTS } = {}) {
  const o = summary.java_oracle; if (!o?.game || !o?.reports) return ['oracle Java observé absent du résumé']; const pb = ecartsIdentite(o, attendu, source, exiges);
  if (o.game.library_problems?.length !== 0) pb.push(`bibliothèques Java non conformes (${o.game.library_problems?.[0] ?? 'contrôle absent'})`);
  if (!o.game.environnement) pb.push('environnement Java de la notation absent');
  // R116 (lot F, T11/P1-13) : les éditions ATTENDUES viennent du manifeste des mondes et de la jambe (aller : l'autre édition ; retour : celle de la
  // source), jamais de la seule déclaration de la cellule — avant, retirer `editions_detectees` (ou déclarer deux jambes Bedrock) désactivait le contrôle
  // de la normalisation Java. Chaque jambe Java exige la preuve que CET environnement a normalisé le monde noté.
  let src = null; try { src = worldEntry(summary.world).edition; } catch { pb.push(`monde ${summary.world} absent du manifeste : éditions attendues non établies`); }
  if (src) for (const [k, ed] of [['direct', src === 'java' ? 'bedrock' : 'java'], ...(summary.roundtrip_run ? [['roundtrip', src]] : [])]) {
    const vu = summary.editions_detectees?.[k]; if (vu !== ed) pb.push(`édition ${k} observée ${vu ?? 'non déclarée'}, attendue ${ed} (manifeste des mondes)`);
    if (ed === 'java' && o.mondes_normalises?.[k] !== o.game.environnement) pb.push(`monde ${k} normalisé par un autre environnement Java (${String(o.mondes_normalises?.[k] ?? 'non enregistré').slice(0, 12)})`);
  }
  return pb;
}

/**
 * Mission 13/12 (Q03) — RATTACHEMENT d'une notation à son gel. Une cellule « officielle » cite le gel, le registre attendu, le jeu Java et les
 * registres de sorties : chaque citation est relue sur le disque et authentifiée (empreintes publiées), puis confrontée à ce qui a été noté.
 * Avant, le comparatif ne lisait que `grading.mode` : références de gel, de sorties et de jeu pouvaient être remplacées sans effet.
 * `convertisseur` : identifiant de la colonne dans le gel (ses sorties figées doivent être celles de CE convertisseur).
 */
export function verifierRattachement(summary, { convertisseur = null } = {}) {
  const g = summary.grading, pb = [];
  if (!g || !['dev', 'official'].includes(g.mode)) return [`mode de notation absent ou inconnu (${g?.mode ?? 'absent'})`];
  if (g.mode === 'dev') { const l = ['freeze', 'fixtures_content_expected', 'java_game_expected', 'outputs'].filter((k) => g[k] !== undefined); return l.length ? [`notation de développement qui cite des références officielles (${l.join(', ')})`] : []; }
  const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const liste = (x) => (Array.isArray(x) && x.length && x.every((y) => y?.file && y?.sha256) ? x : null);
  let refs = null, gel = null;
  if (!liste(g.freeze)) pb.push('gel non cité');
  else try {
    refs = freezeFixtureRefs(g.freeze.map((x) => x.file)); if (!eq(refs.files, g.freeze)) pb.push('gel cité ≠ gel authentifié du disque');
    const principal = refs.files.find((x) => OFFICIAL_FREEZES[x.sha256]); gel = principal && JSON.parse(fs.readFileSync(path.join(REPO_ROOT, principal.file), 'utf8'));
  } catch (e) { pb.push(`gel non authentifié (${String(e.message).slice(0, 90)})`); }
  if (refs) {
    const att = refs.fixtures.get(summary.world);
    if (!att) pb.push(`monde ${summary.world} absent du gel`);
    else if (g.fixtures_content_expected !== att || summary.fixtures?.content_sha256 !== att) pb.push('registre attendu ou noté ≠ registre du gel');
    if (!refs.javaGame) pb.push('gel sans référence du jeu Java'); else if (!eq(g.java_game_expected, refs.javaGame)) pb.push('jeu Java attendu ≠ jeu Java du gel');
    // (R115-10) l'identité OBSERVÉE est confrontée au gel lui-même, plus seulement les valeurs attendues entre elles
    if (refs.javaGame) pb.push(...verifierOracleObserve(summary, { ...refs.javaGame, ...(refs.javaReports || {}) }, 'le gel', { exiges: ['jar_sha256', ...(refs.javaReports ? CHAMPS_RAPPORTS : [])] }));
    const fichiers = gel?.verificateur?.fichiers;
    if (fichiers) { const f = Object.keys(fichiers).filter((k) => summary.scorer?.files?.[k] !== fichiers[k]); if (f.length) pb.push(`vérificateur différent de celui du gel (${f.length} fichier(s) : ${f.slice(0, 2).join(', ')})`); }
    if (gel?.regles?.fingerprint && summary.ruleset?.fingerprint !== gel.regles.fingerprint) pb.push('règles différentes de celles du gel');
  }
  if (!liste(g.outputs)) pb.push('registre de sorties non cité');
  else try {
    const reg = outputRegistry(g.outputs.map((x) => x.file)); if (!eq(reg.files, g.outputs)) pb.push('registre de sorties cité ≠ registre authentifié du disque');
    for (const [run, sortie] of [[summary.direct_run, summary.direct_output_sha256], [summary.roundtrip_run, summary.roundtrip_output_sha256]]) if (!run || !sortie || reg.outputs.get(run) !== sortie) pb.push(`sortie ${run ?? 'absente'} différente du registre de sorties`);
  } catch (e) { pb.push(`registre de sorties non authentifié (${String(e.message).slice(0, 90)})`); }
  if (convertisseur && gel?.sorties) { const l = gel.sorties[convertisseur] || []; for (const [run, sortie] of [[summary.direct_run, summary.direct_output_sha256], [summary.roundtrip_run, summary.roundtrip_output_sha256]]) if (l.find((x) => x.run === run)?.sha256 !== sortie) pb.push(`sortie ${run} ≠ sortie gelée de ${convertisseur}`); }
  if (summary.java_oracle?.authenticated !== true || summary.java_oracle?.problems?.length) pb.push('oracle Java non authentifié');
  if (summary.families !== 'toutes' || !summary.roundtrip_run) pb.push('notation officielle incomplète (familles ou retour)');
  return pb;
}

/**
 * Lit et authentifie le dossier d'une notation. Rend { summary, rows, fx, empreintes, problemes } ; `problemes` vide = tout se tient.
 * `registre` : chemin du registre à exiger (sinon celui que le résumé nomme).
 */
export function verifierNotation(dossier, { racine, registre = null } = {}) {
  const problemes = []; const summary = JSON.parse(fs.readFileSync(path.join(dossier, 'summary.json'), 'utf8'));
  const fichier = path.join(dossier, summary.results_file?.file || 'results.jsonl.gz');
  if (!fs.existsSync(fichier)) return { summary, rows: [], fx: null, empreintes: {}, problemes: ['résultats détaillés absents'] };
  const octets = fs.readFileSync(fichier); const shaR = sha(octets);
  if (shaR !== summary.results_file?.sha256) problemes.push('résultats modifiés depuis la notation (empreinte réelle différente)');
  let rows = []; try { rows = parseJsonlBuffer(zlib.gunzipSync(octets)); } catch (e) { problemes.push(`résultats illisibles (${String(e.message).slice(0, 60)})`); }
  if (summary.results_file?.subjects !== rows.length) problemes.push(`${rows.length} lignes de résultats pour ${summary.results_file?.subjects} annoncées`);
  let fx = null;
  try {
    fx = readFixtures(summary.world, { file: registre || (summary.fixtures?.file && racine ? path.join(racine, summary.fixtures.file) : null) });
    if (fx.file_sha256 !== summary.fixtures?.file_sha256 || fx.content_sha256 !== summary.fixtures?.content_sha256) problemes.push('registre lu différent de celui de la notation');
    if (fx.header?.world !== summary.world) problemes.push(`registre du monde ${fx.header?.world}, notation du monde ${summary.world}`);
    // correspondance exacte : chaque sujet noté une fois, aucun autre (notation complète)
    if (!summary.families || summary.families === 'toutes') {
      const ids = new Set(rows.map((r) => r.id));
      if (ids.size !== rows.length) problemes.push('sujets en double dans les résultats');
      const manquants = fx.subjects.filter((s) => !ids.has(s.id)).length; const inconnus = ids.size - (fx.subjects.length - manquants);
      if (manquants || inconnus) problemes.push(`${manquants} sujet(s) du registre sans résultat, ${inconnus} résultat(s) hors du registre`);
    }
  } catch (e) { problemes.push(`registre illisible (${String(e.message).slice(0, 80)})`); }
  if (fx) { problemes.push(...assertionsAttendues(rows, fx.subjects)); problemes.push(...verifierOracleObserve(summary, fx.header?.java_reference, 'le registre').filter((x) => !problemes.includes(x))); }
  problemes.push(...verifierRattachement(summary));
  const { compteurs, couverture } = recompter(rows);
  const declares = Object.fromEntries((summary.summary || []).map((x) => [`${x.family}|${x.aspect}|${x.level}`, x]));
  const faux = [...new Set([...Object.keys(compteurs), ...Object.keys(declares)])].filter((k) => { const a = compteurs[k], d = declares[k]; return !a || !d || a.not_evaluated !== d.not_evaluated || STATUSES.some((s) => a[s] !== (d.counts?.[s] ?? 0)); });
  if (faux.length) problemes.push(`compteurs du résumé ≠ résultats détaillés (${faux.length} : ${faux.slice(0, 3).join(', ')})`);
  // (Q02) couverture obligatoire, et tous ses compteurs recomptés (avant : facultative, jugés / non jugés seuls)
  if (!summary.couverture_interne) problemes.push('résumé sans couverture interne');
  else { const tri = (x) => JSON.stringify(x && Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v && typeof v === 'object' ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)) : v]))); const k = [...new Set([...Object.keys(couverture), ...Object.keys(summary.couverture_interne)])].filter((x) => tri(couverture[x]) !== tri(summary.couverture_interne[x])); if (k.length) problemes.push(`couverture du résumé ≠ résultats détaillés (${k.length} : ${k.slice(0, 3).join(', ')})`); }
  return { summary, rows, fx, empreintes: { results_sha256: shaR, fixtures_sha256: fx?.file_sha256 ?? null, fixtures_content_sha256: fx?.content_sha256 ?? null }, problemes };
}
