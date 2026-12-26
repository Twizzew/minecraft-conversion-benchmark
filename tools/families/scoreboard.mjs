// Family "scoreboard": objectives, scores, display slots. docs/fixture-rules.md §3.6
import { cap, capPaire } from '../lib/preuve.mjs';
import { enregistrementUnique, etatInconnu } from '../lib/bedrock/world.mjs';
import { plain, textOf, texteDynamique, sansCodes } from '../lib/nbt.mjs';
import { r, notEvaluated, PASS, ADAPTED, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JAVA_SLOT_TO_BEDROCK = { list: 'list', sidebar: 'sidebar', below_name: 'belowname', belowName: 'belowname' };
const BEDROCK_SLOT_TO_JAVA = { list: 'list', sidebar: 'sidebar', belowname: 'below_name' };

import { affectation } from '../lib/appariement.mjs';
/** R115-05 : valeurs possibles d'une ligne — une ligne contradictoire (Bedrock) en a plusieurs ; aucune, la première comprise, n'est « la » valeur. */
const valeursDe = (x) => (x.contradictoires ? x.contradictoires : [x.value]);
const canon = (x) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

export async function javaScoreboard(w) {
  const t = w.donnee ? await w.donnee('scoreboard') : await w.savedData('scoreboard').then((x) => (x ? { etat: 'lu', ...x } : { etat: 'absent' }));
  if (t.etat === 'illisible') return { illisible: true, objectives: [], scores: [], slots: {} }; // (R115-01)
  if (t.etat !== 'lu') return null;
  const d = plain(t.tag).data || {};
  const declencheurs = new Set((d.Objectives || []).filter((o) => o.CriteriaName === 'trigger').map((o) => o.Name));
  return {
    // Java 26.x omits CriteriaName for a 'dummy' objective (its default value).
    objectives: (d.Objectives || []).map((o) => ({ name: o.Name, criteria: o.CriteriaName ?? 'dummy', display: textOf(o.DisplayName), render: o.RenderType, ...(texteDynamique(o.DisplayName) ? { display_dynamique: true } : {}) })),
    scores: (d.PlayerScores || []).map((s) => ({ objective: s.Objective, holder: s.Name, value: Number(s.Score ?? 0) })),
    slots: Object.fromEntries(Object.entries(d.DisplaySlots || {}).map(([k, v]) => [k.replace(/^slot_/, ''), v])),
    // Rapport F/G : données Java que personne ne lisait — équipes (aucun équivalent Bedrock), et réglages propres d'un score ou d'un objectif.
    teams: (d.Teams || []).map((t) => ({ name: t.Name, sem: canon({ ...t, Players: [...(t.Players || [])].sort() }) })),
    // (`Locked` n'a de sens que pour un objectif `trigger` : droit d'utiliser /trigger)
    extras: canon([...(d.PlayerScores || []).map((s) => (declencheurs.has(s.Objective) ? s : { ...s, Locked: 0 })).filter((s) => Number(s.Locked ?? 0) || s.display !== undefined || s.format !== undefined).map((s) => [s.Objective, s.Name, Number(s.Locked ?? 0), s.display ?? null, s.format ?? null]),
      ...(d.Objectives || []).filter((o) => Number(o.display_auto_update ?? 0) || o.format !== undefined).map((o) => [o.Name, Number(o.display_auto_update ?? 0), o.format ?? null])].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))),
  };
}

export function bedrockScoreboard(w) {
  const e = enregistrementUnique(w, 'scoreboard'); // (F09 ; R116 N04 : plusieurs documents différents = contenu inconnu, jamais le premier)
  if (etatInconnu(e)) return { illisible: true, objectives: [], scores: [], slots: {} };
  if (e.etat !== 'lu') return null;
  const d = plain(e.doc);
  const ids = new Map();
  for (const e of d.Entries || []) ids.set(String(e.ScoreboardId), e);
  const holder = (id) => { const e = ids.get(String(id)); if (!e) return { kind: 'unknown', name: String(id) }; return e.IdentityType === 3 ? { kind: 'fake', name: e.FakePlayerName } : e.IdentityType === 1 ? { kind: 'player', name: String(e.PlayerId) } : { kind: 'entity', name: String(e.EntityID) }; };
  const scores = [];
  for (const o of d.Objectives || []) for (const s of o.Scores || []) { const h = holder(s.ScoreboardId); scores.push({ objective: o.Name, holder: h.name, kind: h.kind, value: Number(s.Score) }); }
  return {
    objectives: (d.Objectives || []).map((o) => ({ name: o.Name, criteria: o.Criteria, display: o.DisplayName })),
    scores,
    slots: Object.fromEntries((d.DisplayObjectives || []).map((x) => [x.Name, x.ObjectiveName])),
  };
}

/**
 * Rapport F/G (F07) — scores EFFECTIFS : une ligne par couple (objectif, porteur). Doublon Java : le jeu garde le DERNIER (mesuré,
 * docs/reference/java-preuves-fg-26.3.txt § 3). Doublon Bedrock de valeurs différentes : interprétation native non mesurée —
 * `contradictoires` garde toutes les valeurs, aucune n'est déclarée celle du jeu. Avant : `some(valeur)` trouvait 7 à côté de 999.
 */
export function effectifs(ed, scores) {
  const m = new Map(); let doublons = 0;
  for (const x of scores) {
    const k = JSON.stringify([x.objective, x.kind ?? null, String(x.holder)]), d = m.get(k);
    if (!d) { m.set(k, { ...x }); continue; }
    doublons++;
    if (ed === 'java') { m.set(k, { ...x, doublon: true }); continue; }
    if (d.value !== x.value || d.contradictoires) d.contradictoires = [...new Set([...(d.contradictoires || [d.value]), x.value])].sort((a, b) => a - b); // (ordre des lignes sans effet)
  }
  for (const x of m.values()) if (x.contradictoires) x.value = x.contradictoires[0];
  return { lignes: [...m.values()], doublons };
}
/**
 * Rapport F/G (F08) — UNE résolution des porteurs, partagée par la conservation et les ajouts. Par objectif : même nom ; puis, à
 * l'aller, les porteurs restants de la source avec les lignes de la sortie tenues par un JOUEUR ou une ENTITÉ (identité non
 * transposable) — au plus de paires, à valeur égale d'abord. Une ligne ainsi associée est INDÉTERMINÉE : ni conservation prouvée,
 * ni ajout certain. Rend { de : cle source → { ligne, sur }, expliquees : Set des lignes }.
 */
/** (F01) catégorie d'un porteur : Java — `entity` (UUID) ou `nom` (joueur ou porteur fictif : indiscernables par le texte) ; Bedrock — `player`, `entity`, `fake`, `inconnu`. */
export const categoriePorteur = (ed, x) => (ed === 'java' ? (UUID_RE.test(String(x.holder)) ? 'entity' : 'nom') : x.kind === 'player' || x.kind === 'entity' ? x.kind : x.kind === 'unknown' ? 'inconnu' : 'fake');
export function resoudre(sujets, lignes, level, edS) {
  edS ||= sujets.some((s) => s.locator?.kind === 'score' && s.expected?.kind !== undefined) ? 'bedrock' : 'java'; // (une ligne Bedrock a toujours une catégorie)
  const de = new Map(), expliquees = new Set();
  const parObj = new Map(); for (const s of sujets) if (s.locator.kind === 'score') (parObj.get(s.locator.objective) || parObj.set(s.locator.objective, []).get(s.locator.objective)).push(s);
  for (const [o, src] of parObj) {
    const l = lignes.filter((x) => x.objective === o); const reste = [];
    // Mission 13/12 (F01) : même NOM et même CATÉGORIE de porteur — joueur, entité (UUID / identifiant d'acteur), porteur fictif ; jamais un
    // porteur fictif « Steve » pour le joueur Steve, ni une entité pour un nom. À l'aller, seul un nom (Java hors UUID) ↔ porteur fictif
    // Bedrock se transpose par le texte ; les identités de joueur et d'entité restent non transposables (passe suivante, indéterminée).
    const edT = level === 'direct' ? (edS === 'java' ? 'bedrock' : 'java') : edS;
    const compatible = (s, y) => { const a = categoriePorteur(edS, s.expected || {}), b = categoriePorteur(edT, y); return edS === edT ? a === b && a !== 'inconnu' : (a === 'nom' && b === 'fake') || (a === 'fake' && b === 'nom'); };
    for (const s of src) { const x = l.find((y) => String(y.holder) === String(s.locator.holder) && !expliquees.has(y) && compatible(s, y)); if (x) { expliquees.add(x); de.set(s.id, { ligne: x, sur: true }); } else reste.push(s); }
    if (level !== 'direct' || !reste.length) continue;
    // valeur égale d'abord (porteurs transposables avant les autres), puis n'importe laquelle : optimal ici (classes de valeurs
    // disjointes) et linéaire, même pour des milliers de scores d'entités.
    const ne = (s) => String(s.aspects?.value?.direct || '').startsWith('NE:');
    const prendre = (s, y) => { expliquees.add(y); de.set(s.id, { ligne: y, sur: false }); };
    // même TEXTE mais catégorie différente (UUID d'entité Java recopié en porteur fictif : J04, 89 scores) : la ligne vient de ce score,
    // sans preuve qu'elle suive le même porteur — indéterminée, jamais un ajout.
    const aApparier = []; for (const s of reste) { const y = l.find((z) => !expliquees.has(z) && String(z.holder) === String(s.locator.holder)); if (y) prendre(s, y); else aApparier.push(s); }
    const toutes = l.filter((y) => !expliquees.has(y) && y.kind !== 'fake'), libres = toutes.filter((y) => !y.contradictoires), floues = toutes.filter((y) => y.contradictoires);
    const parValeur = new Map(); for (const y of libres) (parValeur.get(y.value) || parValeur.set(y.value, []).get(y.value)).push(y);
    const suite = [];
    for (const s of [...aApparier].sort((a, b) => Number(ne(a)) - Number(ne(b)))) { const y = parValeur.get(s.expected.value)?.shift(); if (y) prendre(s, y); else suite.push(s); }
    // lignes contradictoires : au plus de paires dont UNE des valeurs est celle de la source, puis le reste
    const mf = affectation(suite.length, floues.length, (a, b) => (valeursDe(floues[b]).includes(suite[a].expected.value) ? 0 : null)); for (const [a, b] of mf) prendre(suite[a], floues[b]);
    const restants = toutes.filter((y) => !expliquees.has(y)); for (const s of suite.filter((_, a) => !mf.has(a))) { const y = restants.shift(); if (!y) break; prendre(s, y); }
  }
  return { de, expliquees };
}

const sb = (ed, w) => (ed === 'java' ? javaScoreboard(w) : bedrockScoreboard(w));

export async function enumerate(ctx) {
  const ed = ctx.source.edition;
  const s = (await sb(ed, ctx.source.world)) || { objectives: [], scores: [], slots: {} };
  const out = [];
  if (s.illisible) return [{ family: 'scoreboard', locator: { kind: 'additions' }, expected: { objectives: [], scores: 0, illisible: true }, aspects: { value: { direct: 'NE:source-scoreboard-unreadable', roundtrip: 'NE:source-scoreboard-unreadable' } } }];
  // Audit r114 (I7) : ce que la sortie AJOUTE (objectif ou score que la source n'a pas) — un sujet par monde, même sans
  // scoreboard à la source (avant : aucun sujet, donc aucun ajout jugé).
  out.push({ family: 'scoreboard', locator: { kind: 'additions' }, expected: { objectives: s.objectives.map((o) => o.name), scores: s.scores.length }, aspects: { value: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } });
  for (const o of s.objectives) {
    const dummy = ed === 'java' ? o.criteria === 'dummy' : o.criteria === 'dummy';
    out.push({ family: 'scoreboard', locator: { kind: 'objective', name: o.name }, expected: o,
      aspects: { presence: { direct: dummy ? 'EQUAL' : 'NA:criteria-without-counterpart', roundtrip: 'EQUAL' }, display_name: { direct: !dummy ? 'NA:criteria-without-counterpart' : o.display_dynamique ? 'NA:dynamic-text-without-bedrock-carrier' : 'TEXT_EQUAL', roundtrip: 'EQUAL' } } });
  }
  const crit = Object.fromEntries(s.objectives.map((o) => [o.name, o.criteria]));
  for (const x of effectifs(ed, s.scores).lignes) {
    const entity = ed === 'java' ? UUID_RE.test(x.holder) : x.kind === 'entity';
    const player = ed === 'bedrock' && x.kind === 'player';
    const direct = crit[x.objective] !== 'dummy' ? 'NA:criteria-without-counterpart' : entity ? 'NE:entity-holder-identity-not-mappable' : player ? 'NE:player-holder-identity-not-mappable' : 'EQUAL';
    out.push({ family: 'scoreboard', locator: { kind: 'score', objective: x.objective, holder: x.holder }, expected: x, aspects: { value: x.contradictoires ? { direct: 'NE:contradictory-duplicate-scores-in-source', roundtrip: 'NE:contradictory-duplicate-scores-in-source' } : { direct, roundtrip: 'EQUAL' } } });
  }
  for (const [slot, obj] of Object.entries(s.slots)) {
    const map = ed === 'java' ? JAVA_SLOT_TO_BEDROCK[slot] : BEDROCK_SLOT_TO_JAVA[slot];
    out.push({ family: 'scoreboard', locator: { kind: 'display_slot', slot }, expected: { slot, objective: obj, target_slot: map ?? null },
      aspects: { value: { direct: map ? 'EQUAL' : 'NA:display-slot-without-counterpart', roundtrip: 'EQUAL' } } });
  }
  for (const t of s.teams || []) out.push({ family: 'scoreboard', locator: { kind: 'team', name: t.name }, expected: t, aspects: { value: { direct: 'NA:teams-without-bedrock-counterpart', roundtrip: 'EQUAL' } } });
  // Mission 13/12 (F04) : sujet écrit même quand la source n'a AUCUN réglage propre (valeurs natives implicites retirées par `extras`) —
  // un format de score AJOUTÉ par la sortie se voit au retour.
  if (s.extras !== undefined) out.push({ family: 'scoreboard', locator: { kind: 'extras' }, expected: { sem: s.extras }, aspects: { value: { direct: 'NA:score-format-without-bedrock-counterpart', roundtrip: 'EQUAL' } } });
  return out;
}

export async function prepare(ctx, subjects = []) {
  ctx._scoreSujets = subjects;
  // (R127-21) entités de la source qui ont un équivalent : leur score doit suivre (un score resté d'une entité disparue n'est pas une perte)
  ctx._porteursVivants = new Set((ctx._registre || []).filter((s) => s.family === 'entity' && s.aspects?.identity?.direct === 'EQUIV').map((s) => cleUuid(s.expected?.uuid)).filter(Boolean));
  for (const level of ['direct', 'roundtrip']) {
    const v = ctx[level];
    if (v?.world) { v._scoreboard = await sb(v.edition, v.world); if (v._scoreboard && !v._scoreboard.illisible) { const e = effectifs(v.edition, v._scoreboard.scores); v._scoreboard.scores = e.lignes; v._scoreboard.doublons = e.doublons; v._scoreboard.resolution = resoudre(subjects, e.lignes, level, ctx.sourceEdition); } }
  }
}

const cleUuid = (x) => (x === undefined || x === null ? '' : String(x).toLowerCase().replace(/-/g, ''));
/**
 * R127-21 (22/12/2026) — score porté par une ENTITÉ, à l'aller. L'identité ne se transpose pas : laquelle des lignes de la sortie est la sienne n'est pas
 * prouvé (non évalué). Mais aucun tableau, ou aucune ligne d'entité de cet objectif qui puisse être la sienne avec cette valeur = score PERDU, avec
 * certitude (avant : non évalué même quand la sortie n'avait plus aucun score). Un porteur fictif qui n'a que le TEXTE de l'UUID n'est pas l'entité.
 */
function scoreEntitePerdu(subject, s, ctx) {
  if (!ctx?._porteursVivants?.has(cleUuid(subject.locator.holder)) || s?.illisible) return null;
  if (!s) return r(FAIL, 'scoreboard.score.direct', { observed: 'no scoreboard' });
  s.resolution ||= resoudre(ctx._scoreSujets || [], s.scores, 'direct', ctx.sourceEdition);
  const x = s.resolution.de.get(subject.id)?.ligne;
  if (!x) return r(FAIL, 'scoreboard.score.direct', { observed: 'absent' });
  if (x.kind === 'fake') return r(FAIL, 'scoreboard.score.direct', { observed: 'porteur fictif portant le texte de l’UUID', valeur: x.value });
  return valeursDe(x).includes(subject.expected.value) ? null : r(FAIL, 'scoreboard.score.direct', { observed: 'absent', ligne_d_entite_possible: x.value });
}

/** R128-58 (7e audit) — score d'un JOUEUR Bedrock à l'aller : la ligne qui serait la sienne n'est pas prouvable, mais sans tableau, sans l'objectif, ou sans aucune ligne de cet objectif portant sa valeur, il est perdu avec certitude. */
function scoreJoueurPerdu(subject, s) {
  if (s?.illisible) return null;
  if (!s) return r(FAIL, 'scoreboard.score.direct', { observed: 'no scoreboard' });
  if (!s.objectives.some((o) => o.name === subject.locator.objective)) return r(FAIL, 'scoreboard.score.direct', { observed: 'objective absent' });
  return s.scores.some((x) => x.objective === subject.locator.objective && valeursDe(x).includes(subject.expected.value)) ? null : r(FAIL, 'scoreboard.score.direct', { observed: 'absent' });
}

function judge(subject, aspect, code, s, level, ctx) {
  if (code === 'NE:player-holder-identity-not-mappable') { const p = scoreJoueurPerdu(subject, s); if (p) return p; }
  if (code === 'NE:entity-holder-identity-not-mappable') { const p = scoreEntitePerdu(subject, s, ctx); if (p) return p; }
  if (code.startsWith('NE:')) return notEvaluated(code.slice(3));
  if (code.startsWith('NA:')) return r(NOT_APPLICABLE, `scoreboard.${code.slice(3)}`);
  if (s?.illisible) return notEvaluated('target-scoreboard-unreadable'); // (F09) ni absence, ni perte certaine
  if (subject.locator.kind === 'additions') {
    if (!s) return r(PASS, `scoreboard.additions.${level}`);
    s.resolution ||= resoudre(ctx?._scoreSujets || [], s.scores, level, ctx?.sourceEdition);
    const sujets = ctx?._scoreSujets || [];
    const objets = new Set(subject.expected.objectives || []);
    const enPlusObj = s.objectives.map((o) => o.name).filter((n) => !objets.has(n));
    // Contre-audit r114 (A22) : scores AJOUTÉS par IDENTITÉ de porteur (avant : par nombre de lignes — remplacer un porteur par un
    // autre gardait le compte). Par objectif de la source : toute ligne (objectif, porteur) que la source n'a pas est un ajout,
    // sauf, à l'aller, les porteurs (joueur, entité) de la sortie qui peuvent tenir la place d'un porteur source à identité non
    // transposable (AMBIGUS, comptés à part, jamais conformes ni fautifs). Emplacements d'affichage ajoutés comptés aussi.
    // (F08) : mêmes associations que la conservation ; une ligne associée à un porteur d'identité indéterminée n'est pas un ajout.
    const enPlusScores = s.scores.filter((x) => objets.has(x.objective) && !s.resolution.expliquees.has(x)).map((x) => `${x.objective}:${x.holder}`);
    const ambigus = [...s.resolution.de.values()].filter((x) => !x.sur).length;
    const contradictoires = s.scores.filter((x) => x.contradictoires).map((x) => `${x.objective}:${x.holder}=${x.contradictoires.join('|')}`);
    const equipes = level === 'roundtrip' && s.teams ? (() => { const src = new Set(sujets.filter((x) => x.locator.kind === 'team').map((x) => x.locator.name)); return s.teams.map((t) => t.name).filter((n) => !src.has(n)); })() : [];
    const slotsSrc = new Set(sujets.filter((x) => x.locator.kind === 'display_slot').map((x) => (level === 'direct' ? x.expected.target_slot : x.expected.slot)));
    const enPlusSlots = Object.keys(s.slots || {}).filter((k) => s.slots[k] && !slotsSrc.has(k));
    const ev = { objectifs_en_plus: cap(enPlusObj, 12), scores_en_plus: cap(enPlusScores, 12), scores_en_plus_count: enPlusScores.length, ...(enPlusSlots.length ? { affichages_en_plus: enPlusSlots } : {}), ...(equipes.length ? { equipes_en_plus: equipes } : {}), ...(ambigus ? { porteurs_joueurs_ambigus: ambigus } : {}), ...(ambigus + contradictoires.length ? { not_judged: ambigus + contradictoires.length } : {}), ...(contradictoires.length ? { doublons_contradictoires: cap(contradictoires, 12) } : {}) };
    // (R127-25) seuls des objectifs propres à la sortie, ni affichés, ni remplis à la place d'un score de la source : rien du monde ne change en jeu → MINEUR, comme un pack ajouté sans effet
    if (enPlusObj.length && !enPlusScores.length && !enPlusSlots.length && !equipes.length) return r(FAIL, `scoreboard.additions.${level}`, { ...ev, minor_only: true, note: 'objectif ajouté, jamais affiché ; tous les scores de la source inchangés' });
    if (enPlusObj.length || enPlusScores.length || enPlusSlots.length || equipes.length) return r(FAIL, `scoreboard.additions.${level}`, ev);
    // (F07) lignes contradictoires pour un même porteur : ni un ajout prouvé ni une absence d'ajout prouvée
    if (contradictoires.length) return notEvaluated('contradictory-duplicate-scores', { doublons_contradictoires: cap(contradictoires, 12), not_judged: ambigus + contradictoires.length });
    return r(PASS, `scoreboard.additions.${level}`, { ...(ambigus ? { porteurs_joueurs_ambigus: ambigus, not_judged: ambigus } : {}), ...(s.doublons ? { doublons: s.doublons } : {}) });
  }
  // (F04) aucun réglage propre à la source : un tableau absent n'en perd ni n'en ajoute aucun (objectifs et scores perdus : leurs propres sujets)
  if (!s && subject.locator.kind === 'extras' && subject.expected.sem === '[]') return r(PASS, `scoreboard.extras.${level}`, { observed: 'no scoreboard' });
  if (!s) return r(FAIL, `scoreboard.${subject.locator.kind}.${level}`, { observed: 'no scoreboard' });
  s.resolution ||= resoudre(ctx?._scoreSujets || [], s.scores, level, ctx?.sourceEdition);
  const e = subject.expected;
  const L = subject.locator;
  if (L.kind === 'objective') {
    const o = s.objectives.find((x) => x.name === L.name);
    if (!o) return r(FAIL, `scoreboard.objective.${aspect}.${level}`, { observed: 'absent' });
    if (aspect === 'presence') {
      // Audit r114 (I7) : le CRITÈRE fait partie de l'objectif — un compteur automatique (morts, statistique…) devenu `dummy`
      // garde nom et valeurs mais ne compte plus rien. Retour : même critère (et même rendu Java) ; aller (objectif `dummy`
      // seulement, les autres sont sans équivalent) : toujours `dummy`.
      const crit = (x) => String(x ?? 'dummy');
      if (crit(o.criteria) !== crit(e.criteria)) return r(FAIL, `scoreboard.objective.presence.${level}.criteria`, { attendu: crit(e.criteria), observed: crit(o.criteria) });
      if (level === 'roundtrip' && e.render !== undefined && o.render !== undefined && String(o.render) !== String(e.render)) return r(FAIL, 'scoreboard.objective.presence.roundtrip.render', { attendu: e.render, observed: o.render });
      return r(PASS, `scoreboard.objective.presence.${level}`);
    }
    // R118 (R118-T01) : à l'aller, nom d'affichage comparé par la projection textuelle commune — Java est lu par `textOf` (codes `§x` retirés), Bedrock tel
    // quel : `§aBonjour` contre `Bonjour` était un FAIL ici et une ADAPTATION au pupitre. Même texte une fois projeté = ADAPTED ; le retour reste exact.
    if (o.display === e.display) return r(PASS, `scoreboard.objective.display_name.${level}`);
    if (level === 'direct' && typeof o.display === 'string' && typeof e.display === 'string' && sansCodes(o.display) === sansCodes(e.display)) return r(ADAPTED, 'scoreboard.objective.display_name.direct.formatting-codes', { observed: o.display, attendu: e.display });
    return r(FAIL, `scoreboard.objective.display_name.${level}`, { observed: o.display ?? null });
  }
  if (L.kind === 'team') {
    const t = (s.teams || []).find((x) => x.name === L.name);
    return !t ? r(FAIL, 'scoreboard.team.roundtrip', { observed: 'absent' }) : t.sem === e.sem ? r(PASS, 'scoreboard.team.roundtrip') : r(PARTIAL, 'scoreboard.team.roundtrip', ((o, x) => ({ observed: o, attendu: x }))(...capPaire(t.sem, e.sem, 300)));
  }
  if (L.kind === 'extras') return s.extras === e.sem ? r(PASS, 'scoreboard.extras.roundtrip') : r(PARTIAL, 'scoreboard.extras.roundtrip', ((o, x) => ({ observed: o, attendu: x }))(...capPaire(String(s.extras), e.sem, 300)));
  if (L.kind === 'score') {
    const p = s.resolution.de.get(subject.id);
    if (!p) return r(FAIL, `scoreboard.score.${level}`, { observed: 'absent' });
    const x = p.ligne;
    // a Java name may legitimately become a Bedrock PLAYER entry (not a fake player): the identity of that player cannot be
    // checked, so no verdict (même association que pour les ajouts : F08). Valeur différente : perdu OU changé — écart dans les deux cas.
    if (!p.sur) return valeursDe(x).includes(e.value) ? notEvaluated('holder-mapped-to-player-identity') : r(FAIL, `scoreboard.score.${level}`, { observed: 'absent', ligne_de_joueur_possible: x.value });
    if (x.contradictoires) return x.contradictoires.includes(e.value) ? notEvaluated('contradictory-duplicate-scores', { observed: x.contradictoires }) : r(FAIL, `scoreboard.score.${level}`, { observed: x.contradictoires });
    return x.value === e.value ? r(PASS, `scoreboard.score.${level}`, x.doublon ? { note: 'doublon : dernière ligne, celle que le jeu garde' } : {}) : r(FAIL, `scoreboard.score.${level}`, { observed: [x.value] });
  }
  const slot = level === 'direct' ? e.target_slot : e.slot;
  const got = s.slots[slot];
  return got === e.objective ? r(PASS, `scoreboard.display_slot.${level}`) : r(FAIL, `scoreboard.display_slot.${level}`, { observed: got ?? 'empty' });
}

export async function evaluate(subject, ctx) {
  const res = {};
  for (const [aspect, spec] of Object.entries(subject.aspects)) {
    const d = ctx.direct, rt = ctx.roundtrip;
    res[aspect] = {
      direct: !d.world ? r(FAIL, 'scoreboard.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN }) : judge(subject, aspect, spec.direct, d._scoreboard, 'direct', ctx),
      roundtrip: !rt ? notEvaluated(REASON.NO_ROUNDTRIP) : !rt.world ? r(FAIL, 'scoreboard.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN }) : judge(subject, aspect, spec.roundtrip, rt._scoreboard, 'roundtrip', ctx),
    };
  }
  return res;
}
