#!/usr/bin/env node
// MCCB 2026-11 — CE QUE LE JOUEUR PERD, PAR ORDRE DE GRAVITÉ.
// Les comptes par assertion (PASS / FAIL…) ne disent pas ce qui compte : 60 FAIL sur 1 200 peuvent
// être 60 graines de butin régénérées (sans effet) ou 60 villageois sans leurs échanges. Ce rapport
// relit les lignes d'une notation (results.jsonl.gz) et classe chaque FAIL / PARTIAL selon une table
// de gravité FIXÉE AVANT de lire une sortie (docs/reference/impact-classes.v1.json), puis liste les
// pertes une par une, avec le sujet (quoi, où) et la preuve, pour qu'on puisse vérifier dans le monde.
// La table ne change AUCUN verdict : elle ne fait que trier. Elle ne nomme aucun convertisseur.
//   node tools/results/impact-report.mjs <dossier de notation> [--md out.md] [--json out.json] [--max 40]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { verifierNotation } from '../lib/verif-notation.mjs';
import { elementsAbimes } from '../lib/elements.mjs';
import { zeroProuve } from '../lib/zero-prouve.mjs';
import { bedrockRegistry } from '../lib/registry.mjs';
import { celluleNonPriseEnCharge, incoherencesNonPrisEnCharge, texteNonPrisEnCharge } from '../lib/cellule-npc.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(process.argv[2]);
const MAX = +arg('max', 40);
const octetsTable = fs.readFileSync(path.join(HERE, '..', '..', 'docs', 'reference', 'impact-classes.v1.json')); // lus UNE fois : l'empreinte publiée est celle des octets utilisés
const table = JSON.parse(octetsTable.toString('utf8'));
const ORDER = table.classes.map((c) => c.id);
// Rapport F/G (F02) : données réellement lues, authentifiées AVANT le tri (empreintes calculées ici, compteurs recomptés) ; un écart
// arrête le tri (avant : les empreintes publiées étaient celles que le résumé déclarait).
const notation = verifierNotation(dir, { racine: path.join(HERE, '..', '..') });
const { summary, rows, fx } = notation;
if (notation.problemes.length) { console.error(`TRI REFUSÉ — notation non authentifiée (${dir}) :\n  ${notation.problemes.join('\n  ')}`); process.exit(2); }
const subj = new Map(fx.subjects.map((s) => [s.id, s]));
// R122c-P0-1 : verdict de CELLULE (format de la source non pris en charge, R122b) — lu, recopié dans le tri et dit à la place des comptes ;
// un résumé dont le verdict de cellule contredit ses compteurs est refusé (jamais une cellule « 0 · 0 · 0 »).
const NPC = celluleNonPriseEnCharge(summary);
{ const pb = incoherencesNonPrisEnCharge(summary); if (pb.length) { console.error(`TRI REFUSÉ — verdict de cellule incohérent (${dir}) :\n  ${pb.join('\n  ')}`); process.exit(2); } }

const re = (s) => new RegExp(s);
// Table v1.4 : un champ de CONTENU qui diffère (nombre, objet, contenu d'un conteneur) n'est jamais une
// « donnée interne » — la règle v1.2 ne descend pas une telle pile.
import { CONTENU_PILE as CONTENU } from '../lib/slots.mjs';
const ZERO = /^(-?0(\.0+)?[bslfdBSLFD]?|""|\[\]|\{\}|false)$/;
// Pile vide dans la forme des preuves (`["c",{"Count":["n","0"],"Name":["s",""],…}]`) : 0 objet.
function pileVide(brut) {
  let t; try { t = JSON.parse(String(brut)); } catch { return false; }
  // Deux formes : preuve `["c",{…}]` ou valeur sémantique du sujet `{"Count":0,"Name":""…}`.
  const o = Array.isArray(t) ? (t[0] === 'c' ? t[1] : null) : t;
  if (!o || typeof o !== 'object') return false;
  const val = (x) => (Array.isArray(x) ? x[1] : x);
  const nom = val(o.Name ?? o.id), nb = val(o.Count ?? o.count);
  return (nom === '' || nom === 'minecraft:air') && (nb === undefined || Number(nb) === 0);
}
// `Block` d'une pile Bedrock (SNBT) portant un état que le bloc actuel n'a plus.
function blocAncienSnbt(snbt) {
  const t = String(snbt ?? ''); const n = /"?Block"?:\{"?name"?:"([^"]+)"/.exec(t); const st = /"?states"?:\{([^}]*)\}/.exec(t);
  if (!n || !st) return false;
  const reg = bedrockRegistry(); if (!reg.blocks.has(n[1])) return false;
  const cles = reg.blockStateKeys.get(n[1]) || [];
  return st[1].split(',').map((x) => x.split(':')[0].replace(/"/g, '').trim()).filter(Boolean).some((k) => !cles.includes(k));
}
const aspectRules = table.aspects.map((r) => ({ ...r, re: re(r.match) }));
// Table 1.18 (audit r114, C19) : clés dont la valeur lue par le jeu quand elles MANQUENT n'est pas nulle (preuves dans la table).
// Par ÉDITION de la source (les défauts ne sont pas les mêmes : `Color` absent vaut 0 en Bedrock — mesuré — et 16 pour un
// shulker Java) ; `java_par_entite` : exception propre à un type d'entité.
const EDITION_SOURCE = fx.header?.source_edition || (String(summary.world).startsWith('J') ? 'java' : 'bedrock');
const ZS = table.zero_lost_except?.[EDITION_SOURCE];
const ZERO_SAUF = ZS ? re(ZS) : null;
const ZERO_SAUF_ENTITE = EDITION_SOURCE === 'java' ? Object.fromEntries(Object.entries(table.zero_lost_except?.java_par_entite || {}).map(([id, m]) => [id, re(m)])) : {};
const GRAINE_BUTIN = /^(LootTableSeed|loot_table_seed)$/;
// Rapport F/G (F20) : même exigence des DEUX côtés — une valeur nulle perdue n'est « technique » que pour une clé dont le jeu lit
// l'absence comme nulle, preuve à l'appui. Java 26.3 : clé → types concernés (`*` : toute entité vivante), lus au bytecode du jeu.
const prouve = (k, id) => zeroProuve(EDITION_SOURCE, k, id);
// Table 1.30 (R125-D2) : `ids` — la règle ne vaut que pour ces types de sujet (Fuse de la TNT, pas du creeper).
const keyRules = table.data_keys.map((r) => ({ ...r, re: re(r.match), idsRe: r.ids ? re(r.ids) : null }));
const regleCle = (k, id) => keyRules.find((x) => x.re.test(k) && (!x.idsRe || x.idsRe.test(String(id ?? ''))));
const panneauVide = (p) => Array.isArray(p?.front) && Array.isArray(p?.back) && !p.dynamique && [...p.front, ...p.back].every((l) => typeof l === 'string' && !l.trim());
/** Gravity of one non-passing verdict: by family.aspect, and for `data` by the keys that differ. */
function classify(family, aspect, v, s, level = 'direct') {
  // Table 1.32 (R127, décision de l'utilisateur 22/12/2026) : perte qu'aucun convertisseur ne peut éviter (lib/sans-solution.mjs) — NORMALE, quelle que soit la donnée.
  if (table.no_solution_class && v.evidence?.sans_solution === true) return { cls: table.no_solution_class, why: 'aucun équivalent dans l’autre édition' };
  // world.value : la clé de monde décide (graine, apparition, règle de jeu…).
  const fa = family === 'world' && aspect === 'value' ? `world.value:${s?.locator?.key || ''}` : `${family}.${aspect}`;
  // Table 1.10 : pile de coffre double retrouvée (même objet) à l'emplacement miroir de l'autre
  // moitié — les deux moitiés sont montrées dans l'autre ordre (règle 49) : rien n'est perdu.
  if (table.double_chest_swap_is_minor && family === 'item_stack' && v.evidence?.cause === 'double-chest-halves-shown-in-other-order') {
    return { cls: 'MINOR', why: 'moitiés du coffre double montrées dans l’autre ordre (objet décalé, pas perdu)' };
  }
  if (/\.data$/.test(fa)) {
    const keys = [...(v.evidence?.lost || []), ...(v.evidence?.changed || []), ...(v.evidence?.added || []), ...(v.evidence?.differing_keys || [])];
    let best = null;
    const lost = new Set(v.evidence?.lost || []);
    for (const k of new Set(keys)) {
      const r = regleCle(k, s?.expected?.id);
      // Valeur source nulle perdue : le jeu relit l'absence comme cette valeur (table v1.1).
      // Audit r114 (C19) : seulement pour les clés dont l'absence se lit vraiment comme la valeur nulle — pas pour celles que
      // la table excepte (défaut du jeu non nul : la valeur 0 perdue change le comportement ; elles suivent leur propre règle).
      // Contre-audit r114 (A23) : source Bedrock — seulement pour les clés MESURÉES sur le serveur officiel (table 1.20,
      // `zero_lost_proven.bedrock`) ; une autre clé n'est plus déclassée d'office (sa classe ordinaire reste).
      const zero = table.zero_lost_is_technical && lost.has(k) && ZERO.test(String(s?.expected?.data?.[k] ?? '')) && !(ZERO_SAUF && ZERO_SAUF.test(k)) && !(ZERO_SAUF_ENTITE[s?.expected?.id]?.test(k))
        && prouve(k, s?.expected?.id);
      // Table v1.4 : détail de la clé, prouvé par la preuve (lib/key-detail.mjs) — ne fait que DESCENDRE.
      const kd = table.technical_only_is_technical ? v.evidence?.key_detail?.[k] : null;
      // Table v1.5 : doublon ancien d'une clé moderne revenue intacte, même valeur à la source.
      const moderne = table.legacy_duplicate_keys?.[k];
      const doublon = moderne && lost.has(k) && !keys.includes(moderne) && s?.expected?.data?.[k] !== undefined
        && String(s.expected.data[k]) === String(s.expected.data[moderne]);
      const efface = (table.added_ignored_keys || []).includes(k) && (v.evidence?.added || []).includes(k);
      // Table 1.9 : clé perdue dont la valeur source est une PILE VIDE (Count 0, nom vide ou air) —
      // ex. `item` des 950 pots décorés vides de R01 : rien n'est retiré du monde.
      const vide = table.empty_item_lost_is_technical && lost.has(k) && pileVide(s?.expected?.sem?.[k] ?? s?.expected?.data?.[k]);
      // Table 1.11 : objet au sol (`Item`) dont la source Bedrock porte un `Block` ancien (état disparu,
      // ex. `sand` + sand_type=red) — règle 40 étendue : le jeu le met à jour en le lisant ; revenu sous son
      // nom actuel, ce n'est pas une perte. Classé TECHNICAL (aucune autre différence n'est retirée).
      // Audit r114 (C22) : seulement si la pile REVENUE est bien cet objet mis à jour (même nombre, nom actuel cohérent avec
      // l'ancien nom et son état — preuve `legacy_item.plausible`, calculée à la notation). Avant : dès que la source portait un
      // `Block` ancien, quoi qu'il revienne (64 sables rouges devenus 1 terre étaient « techniques »).
      const ancien = table.legacy_item_block_is_technical && family === 'entity' && k === 'Item' && blocAncienSnbt(s?.expected?.data?.Item) && v.evidence?.legacy_item?.plausible === true;
      // Audit r114 (I34) : graine de butin FIXÉE (≠ 0) perdue ou changée — le contenu qu'elle déterminait n'est plus le même.
      // Contre-audit r114 (A23) : classe par NIVEAU — à l'aller la graine n'a pas de sens équivalent (générateurs aléatoires et tables
      // différents : distribution équivalente au mieux) ; au retour, la restitution déterministe est attendue.
      const classeGraine = typeof table.fixed_loot_seed_class === 'object' && table.fixed_loot_seed_class ? table.fixed_loot_seed_class[level] : table.fixed_loot_seed_class;
      const graine = classeGraine && GRAINE_BUTIN.test(k) && !ZERO.test(String(s?.expected?.data?.[k] ?? '0')) ? classeGraine : null;
      // Table 1.14 : `Variant` d'un bloc en chute = identifiant réseau du bloc, dérivé de `FallingBlock` (jugé à part).
      const chute = table.falling_block_variant_is_technical && family === 'entity' && k === 'Variant'
        && s?.expected?.id === 'minecraft:falling_block';
      // R122d-A6 (audit n° 7, jar 26.3 SignBlockEntity) : `allow_op_features` autorise les événements de clic du panneau (run_command en GAMEMASTER,
      // show_dialog, custom) — TECHNIQUE seulement si le panneau source n'en porte aucun ; sinon classe d'une perte de commande.
      const clicOp = k === 'allow_op_features' && table.allow_op_features_click_class && /click_?event/i.test(JSON.stringify(s?.expected ?? {})) ? table.allow_op_features_click_class : null;
      const c = graine || clicOp || (zero || doublon || efface || vide || ancien || chute ? 'TECHNICAL' : kd || (r ? r.class : table.data_default));
      if (!best || ORDER.indexOf(c) < ORDER.indexOf(best.c)) best = { c, k };
    }
    return { cls: best ? best.c : table.data_default, why: best ? `clé ${best.k}` : 'données' };
  }
  // Table 1.19 (audit r114, I8) : commande que le jeu cible refuse de lire — bloc et texte gardés, commande inerte.
  if (table.command_refused_class && v.rule === 'block_entity.command.refused-by-target-game') {
    return { cls: table.command_loss_class || table.command_refused_class, why: 'commande gardée mais que le jeu refuse de lire (bloc inerte, texte conservé)' };
  }
  // Table 1.20 (contre-audit r114, A18) : perte FONCTIONNELLE d'une commande = MAJEUR par défaut, supprimée ou refusée (mêmes
  // critères) ; la conservation du texte est dite dans la preuve (possibilité de réparation), pas dans la classe.
  if (table.command_loss_class && family === 'block_entity' && aspect === 'command') {
    return { cls: table.command_loss_class, why: `commande perdue pour le jeu (${v.rule})` };
  }
  // Table 1.40 (R128-91) : panneau sans aucun texte, perdu avec son bloc-entité — rien à lire n'a disparu : classe du bloc perdu (déjà dit par `presence`).
  if (table.blank_sign_lost_class && fa === 'block_entity.sign_text' && v.evidence?.observed === 'no block entity' && panneauVide(s?.expected?.sign)) return { cls: table.blank_sign_lost_class, why: 'panneau sans texte, perdu avec son bloc' };
  // Table 1.38 (R128-63) : pousse des plantes ou feu arrêtés dans un seul des deux mondes — le terrain change (ou ne change plus) sous les yeux du joueur.
  if (table.stopped_rule_class && v.rule === 'world.gamerule.stopped') return { cls: table.stopped_rule_class, why: 'règle arrêtée d’un côté, active de l’autre' };
  // Table 1.33 (R127-14) : lit, poste ou cloche réservé par un villageois — le jeu réattribue (Java 26.3 : VillagerGoalPackages, AcquirePoi).
  if (table.village_poi_class && fa === 'donnees.record' && String(v.rule).startsWith('donnees.village_poi.')) return { cls: table.village_poi_class, why: 'réservation d’un villageois : le jeu la réattribue' };
  // Table 1.33 (R127-15) : toutes les offres de la source sont gardées et accessibles ; seules des offres EN PLUS — comme un objet ajouté dans un conteneur.
  if (table.extra_offers_only_class && fa === 'entity.trades' && v.evidence?.extra_accessible_offers > 0 && v.evidence.matching_offers === v.evidence.expected_offers) return { cls: table.extra_offers_only_class, why: 'offres en plus, aucune perdue' };
  // Table v1.4 : seules des différences TECHNIQUES (champ sans effet en jeu, nommé dans la preuve :
  // `differs` des piles, `stale_discount_offers` des échanges) — comptées, classées TECHNICAL.
  if (table.technical_only_is_technical && v.evidence?.technical_only === true) {
    return { cls: 'TECHNICAL', why: 'seuls des champs sans effet en jeu diffèrent (voir la preuve)' };
  }
  // Table 1.29 (R125-P6) : seul un compte à rebours diffère, nommé dans la preuve — TRANSITOIRE.
  if (table.transient_only_is_transient && v.evidence?.transient_only === true) {
    return { cls: 'TRANSIENT', why: v.evidence.note || 'seul un compte à rebours diffère (voir la preuve)' };
  }
  // Table 1.6 : différence visible mais secondaire, nommée dans la preuve.
  if (table.technical_only_is_technical && v.evidence?.minor_only === true) {
    return { cls: 'MINOR', why: v.evidence.note || 'différence secondaire (voir la preuve)' };
  }
  // Table v1.2 : inventaire où CHAQUE pile en défaut est le même objet au même emplacement (seules
  // ses données internes diffèrent) et rien n'est en trop : MAJEUR, pas CRITIQUE (à vérifier en jeu).
  // Audit r114 (I32) : la décision ne lit plus la preuve TRONQUÉE (12 piles, 8 champs par pile). Notation r114 :
  // `internal_only`, calculé sur la liste complète ; notation plus ancienne : la preuve n'est crue que si elle est entière.
  const wrong = v.evidence?.wrong;
  const tronquee = Array.isArray(wrong) && (wrong.length >= 12 || wrong.some((w) => (w.differs || []).length >= 8));
  const interne = v.evidence?.internal_only !== undefined ? v.evidence.internal_only === true
    : Array.isArray(wrong) && wrong.length > 0 && !tronquee && !v.evidence?.extra?.length && wrong.every((w) => w.observed && w.observed === w.id && !(w.differs || []).some((p) => CONTENU.test(p)));
  if (table.same_item_wrong_is_major && interne && /\.(inventory|ender_chest|armor|equipment)$/.test(fa)) {
    return { cls: 'MAJOR', why: 'même objet au même emplacement, seules ses données internes diffèrent' };
  }
  // Table 1.30 (R125-F1, décision MAJEUR du 21/12) : composant AJOUTÉ à une pile au retour = classe du composant lui-même, comme s'il était
  // perdu (avant : CRITIQUE d'office par l'identité — bâton qui gagne `consumable`). Pire des classes ajoutées ; liste tronquée → règle de l'identité.
  const ajoutes = v.evidence?.ajoutes;
  if (table.added_component_takes_component_class && fa === 'item_stack.identity' && v.rule === 'item_stack.identity.roundtrip.added-data'
    && Array.isArray(ajoutes) && ajoutes.length && ajoutes.length < 12) {
    let pire = null;
    for (const k of ajoutes) {
      const ra = aspectRules.find((x) => x.re.test(k === 'tag' ? 'item_stack.tag' : `item_stack.component:${k}`));
      const c = ra ? ra.class : table.aspect_default;
      if (!pire || ORDER.indexOf(c) < ORDER.indexOf(pire.c)) pire = { c, k, label: ra?.label };
    }
    return { cls: pire.c, why: `composant ajouté au retour (${pire.k}) : ${pire.label || 'classe du composant'}` };
  }
  const r = aspectRules.find((x) => x.re.test(fa));
  return { cls: r ? r.class : table.aspect_default, why: r ? r.label : fa };
}
const where = (s) => {
  if (!s) return '';
  const l = s.locator || {};
  const pos = l.pos ? l.pos.map((x) => (Number.isInteger(x) ? x : Math.round(x * 10) / 10)).join(' ') : '';
  return [l.dim ? l.dim.replace('minecraft:', '') : '', pos, l.key || '', l.objective || ''].filter(Boolean).join(' ');
};
const what = (s) => {
  if (!s) return '?';
  const e = s.expected || {};
  const name = e.custom_name ? ` « ${String(e.custom_name).slice(0, 40)} »` : '';
  return `${s.family} ${e.id || e.name || e.key || e.objective || e.rule || ''}${name}`.trim();
};
const brief = (v) => {
  const e = v.evidence;
  if (!e) return v.rule || '';
  // Audit A4 : chaque texte est borné SÉPARÉMENT (avant : tout le JSON à 260 caractères — l'attendu d'un long observé n'apparaissait jamais)
  const t = JSON.stringify(e, (k, x) => (typeof x === 'string' && x.length > 120 ? `${x.slice(0, 120)}…` : x));
  return t.length > 400 ? `${t.slice(0, 400)}…` : t;
};

// Audit r114 (C15) : état d'OUVERTURE de chaque sortie, dit en clair (le contrôle d'ouverture d'une sortie Java est au niveau
// « comportement », que ce tri ne parcourt pas : un monde qui ne s'ouvre pas ne doit pas se lire comme une simple somme de pertes).
const ouvertureDe = (cote) => {
  const o = summary.target_opens || {}; const ok = cote === 'direct' ? o.direct : o.roundtrip; const n = cote === 'direct' ? o.direct_normalize : o.roundtrip_normalize;
  if (cote === 'roundtrip' && !summary.roundtrip_run) return { etat: 'sans-retour' };
  return { etat: ok === false ? 'NE S’OUVRE PAS' : (n?.errors?.length ? 'ouvert, unités illisibles écartées' : 'ouvert'), ...(n?.error ? { erreur: String(n.error).slice(0, 200) } : {}), ...(n?.errors?.length ? { unites_illisibles: n.errors.length } : {}), portee: n ? 'Java : migration de fichiers + DataFixer de Mojang (pas un chargement en jeu)' : 'Bedrock : lecture de la base par le lecteur MCCB (aucun chargement en jeu)' };
};
// Audit r114 (C2) : ce tri est lié à la notation qu'il a lue (empreinte des résultats, script, registre, sorties) — le
// comparatif refuse un tri qui ne correspond plus au résumé de sa cellule.
// R115-07 : ce que le tri ne classe PAS est dit avec lui — aspects à unités non jugées ou sans porteur, sujets dont l'appariement est approché (couverture
// recomptée et authentifiée avec la notation). Unités de natures différentes : jamais additionnées.
const couvertureDe = (cote) => { const l = Object.entries(summary.couverture_interne || {}).filter(([k]) => k.endsWith(`.${cote}`)); const garde = (f) => Object.fromEntries(l.filter(([, v]) => f(v)).map(([k, v]) => [k.slice(0, -cote.length - 1), f(v)]));
  return { non_juges: garde((v) => v.non_juges), sans_porteur: garde((v) => v.incompatibles), appariement_approche: garde((v) => v.sujets_appariement_approche) }; };
const out = { world: summary.world, converter: summary.converter, direct_run: summary.direct_run, roundtrip_run: summary.roundtrip_run,
  // contre-audit r114 (A25) : empreinte de la table de gravité lue (le comparatif la compare au fichier courant)
  table: { file: 'docs/reference/impact-classes.v1.json', version: table.version, sha256: crypto.createHash('sha256').update(octetsTable).digest('hex') },
  notation: { authentifiee: true, ...notation.empreintes, scorer: summary.scorer?.fingerprint ?? null, direct_output_sha256: summary.direct_output_sha256 ?? null, roundtrip_output_sha256: summary.roundtrip_output_sha256 ?? null, grading: summary.grading?.mode ?? null, familles: summary.families ?? 'toutes' },
  ouverture: { direct: ouvertureDe('direct'), roundtrip: ouvertureDe('roundtrip') }, couverture: { direct: couvertureDe('direct'), roundtrip: couvertureDe('roundtrip') },
  ...(NPC ? { cellule: NPC } : {}), levels: {} }; // (R122c-P0-1)
for (const level of ['direct', 'roundtrip']) {
  const byClass = Object.fromEntries(ORDER.map((c) => [c, { count: 0, poids: 0, fail: 0, partial: 0, by_aspect: {}, items: [] }]));
  for (const r of rows) {
    for (const [aspect, lv] of Object.entries(r.aspects)) {
      const v = lv[level];
      if (!v?.evaluated || !['FAIL', 'PARTIAL'].includes(v.status)) continue;
      const s = subj.get(r.id);
      const { cls, why } = classify(r.family, aspect, v, s, level);
      const b = byClass[cls];
      b.count++; if (v.status === 'FAIL') b.fail++; else b.partial++;
      // MCCB 2026-12 (A-5) : `poids` = ce que perd le joueur — une entité en trop compte pour une, pas une par dimension.
      b.poids += r.family === 'entity_extra' && Number(v.evidence?.extra_count) > 0 ? Number(v.evidence.extra_count) : r.family === 'block_entity' && aspect === 'added' && Number(v.evidence?.count) > 0 ? Number(v.evidence.count) : 1;
      const key = `${r.family}.${aspect}`;
      b.by_aspect[key] = (b.by_aspect[key] || 0) + 1;
      b.items.push({ id: r.id, status: v.status, aspect: key, why, what: what(s), where: where(s), evidence: brief(v) });
    }
  }
  // (R128-93) éléments abîmés : chaque bloc, état, créature… compte pour un, un chunk perdu n'est pas « une » perte
  const el = elementsAbimes(rows, level, (id) => subj.get(id), (r, a, v, s) => classify(r.family, a, v, s, level).cls, ORDER);
  for (const c of ORDER) byClass[c].elements = el[c];
  out.levels[level] = byClass;
}
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(out, null, 1) + '\n');

const label = Object.fromEntries(table.classes.map((c) => [c.id, c]));
const md = [`# ${summary.world} — pertes classées par gravité (${summary.converter}, ${summary.direct_run}${summary.roundtrip_run ? ` + ${summary.roundtrip_run}` : ''})`, '',
  `Table de gravité : \`docs/reference/impact-classes.v1.json\` v${table.version} (elle trie, elle ne change aucun verdict ; révisée au fil du banc, après lecture de sorties : chaque révision et les sorties vues sont dans son \`changelog\`).`, ''];
if (NPC) md.push(`**${texteNonPrisEnCharge(NPC)}.** Aucune assertion de cette cellule n’est un FAIL ni un PASS : les comptes ci-dessous (vides) ne disent PAS que rien n’est perdu.`, ''); // (R122c-P0-1)
for (const level of ['direct', 'roundtrip']) {
  md.push(`## ${level === 'direct' ? 'Conversion directe' : 'Aller-retour'}`, '', `Ouverture de la sortie : **${out.ouverture[level].etat}**${out.ouverture[level].erreur ? ` — ${out.ouverture[level].erreur}` : ''} (${out.ouverture[level].portee || ''}).`, '', '| Gravité | Éléments abîmés | Verdicts (FAIL + PARTIAL) | dont FAIL | Aspects |', '|---|--:|--:|--:|---|');
  for (const c of ORDER) {
    const b = out.levels[level][c];
    md.push(`| **${label[c].label}** | ${b.elements.total}${b.elements.ampleur_inconnue ? ` (dont ${b.elements.ampleur_inconnue} d’ampleur inconnue, comptés 1)` : ''} | ${b.count} | ${b.fail} | ${Object.entries(b.by_aspect).sort((a, z) => z[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') || '—'} |`);
  }
  { const c = out.couverture[level], t = (o) => Object.entries(o).sort((a, z) => z[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} ${n}`).join(', ');
    md.push('', `Unités NON JUGÉES, par aspect (jamais additionnées) : ${t(c.non_juges) || 'aucune'}.${Object.keys(c.sans_porteur).length ? ` Sans porteur dans l'autre édition : ${t(c.sans_porteur)}.` : ''}${Object.keys(c.appariement_approche).length ? ` ⚠ Appariement APPROCHÉ (plus de 250 entités liées) : ${t(c.appariement_approche)} sujet(s).` : ''}`); }
  md.push('');
  for (const c of ORDER) {
    const b = out.levels[level][c];
    if (!b.items.length || c === ORDER[ORDER.length - 1]) continue;
    md.push(`### ${label[c].label} — ${b.count} (${level})`, '', label[c].meaning, '', '| Statut | Sujet | Où | Aspect | Pourquoi ce classement | Preuve |', '|---|---|---|---|---|---|');
    for (const it of b.items.slice(0, MAX)) md.push(`| ${it.status} | ${it.what.replace(/\|/g, '/')} | ${it.where} | ${it.aspect} | ${it.why} | \`${it.evidence.replace(/\|/g, '/').replace(/`/g, "'")}\` |`);
    if (b.items.length > MAX) md.push(`| … | ${b.items.length - MAX} autres (liste complète dans le JSON) | | | | |`);
    md.push('');
  }
}
if (arg('md')) fs.writeFileSync(arg('md'), md.join('\n') + '\n');
for (const level of ['direct', 'roundtrip']) console.log(`${summary.world} ${level}: ${NPC ? texteNonPrisEnCharge(NPC) : ORDER.map((c) => `${c} ${out.levels[level][c].count}`).join(' · ')}`); // (R122c-P0-1)
