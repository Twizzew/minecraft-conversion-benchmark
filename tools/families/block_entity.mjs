// Family "block_entity": data attached to a block (signs, command blocks, lecterns…).
// Container ITEMS are not here: every stack is its own subject (family item_stack).
// docs/fixture-rules.md §3.2
import { cap } from '../lib/preuve.mjs';
import { javaBlockEntity, bedrockBlockEntity } from '../lib/facts.mjs';
import { crossData } from '../lib/cross-data.mjs';
import { equivalents } from '../lib/identity.mjs';
import { DIM_NAME } from './block.mjs';
import { r, notEvaluated, PASS, ADAPTED, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { bedrockRegistry } from '../lib/registry.mjs';
import { gameReadMap, snbt } from '../lib/nbt.mjs';
import { retirerDefautsRelus } from '../lib/defauts-relus.mjs';
import { categorieJava } from '../lib/statut-chunk.mjs';
import { DIM_NUM } from './block.mjs';
import { keyDetails } from '../lib/key-detail.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chestPair, coffreDouble } from '../lib/chest-pairs.mjs';
import { clesPrivees } from '../lib/cles-du-jeu.mjs';
import { affectation } from '../lib/appariement.mjs';
import { lectureBedrock } from '../lib/commandes-lues.mjs';
import { unites } from '../lib/unites.mjs';
import { mondeSource, openSource } from '../lib/open.mjs';
import { recreeParLeJeu } from '../lib/bloc-recree.mjs';
import { reglePortee, ecartPorte } from '../lib/etat-porte.mjs'; // (R128-61)
import { donneesPerdues, principalTransposable, fonctionAppelee, fonctionsDesPacks } from '../lib/pertes-commande.mjs';
import { fonctionBedrock, contenuFonction } from '../lib/fonctions-bedrock.mjs';
import { jugerModele, memeLieu, recuperables } from '../lib/modele-commande.mjs';
import { normCmd, analyserCommande, transposabilite, commandeAEquivalent } from '../lib/commandes.mjs';
export { normCmd, transposabilite, commandeAEquivalent };

// J04, révision 1.13 (09/11/2026) : les 400 cas déclarés sont jugés par une table de décisions revue à la
// main, sortie par sortie, avec preuves serveur Bedrock (tools/reference/j04-commandes-decisions.v1.json).
// Sortie absente de la table : non jugée et signalée (jamais devinée).
let _j04 = null;
const decisionsJ04 = () => (_j04 ||= JSON.parse(fs.readFileSync(fileURLToPath(new URL('../reference/j04-commandes-decisions.v1.json', import.meta.url)), 'utf8')).cas);
/**
 * R127-18 : commande à données remplacée par un modèle rangé dans le monde (`structure load`). null = pas un modèle (ou modèle non jugé).
 * `contexteRevu` : la sortie a le même début (`execute …`) qu'une traduction déjà revue à la main.
 */
const memeDebut = (src, avant) => /^execute in (minecraft:)?(overworld|the_nether|the_end) run /.test(src) && avant === `execute in ${/^execute in (?:minecraft:)?(\S+)/.exec(src)[1].replace('the_nether', 'nether')}`; // seule la dimension est nommée
function commandeParModele(src, got, dObs, world, lu, contexteRevu = (x) => memeDebut(src, x), plus = {}, sansEquivalent = (x) => analyserCommande('java', x).etat === 'incompatible') {
  if (!world) return null;
  const j = jugerModele(world, src, got); if (!j || j.etat === 'non-juge') return null;
  const ev = { ...plus, observed: got, modele: j.nom };
  if (j.etat === 'illisible') return notEvaluated('command-template-unreadable', ev);
  if (lu?.lu === 'refuse') return null; // refus du jeu : jugé par la règle ordinaire
  if (j.etat === 'absent') return r(FAIL, 'block_entity.command.template-absent', ev);
  // rien d'équivalent dans l'autre édition : un modèle de remplacement est la même perte qu'une commande vidée
  if (j.objet && sansEquivalent(src)) return plus.case ? r(NOT_APPLICABLE, 'block_entity.command.j04-no-adaptation-possible', { ...ev, motif: j.objet }) : notEvaluated('command-removed-no-equivalent-in-target-edition', { ...ev, motif: j.objet });
  if (j.objet) return r(FAIL, 'block_entity.command.template-without-content', { ...ev, motif: j.objet });
  if (j.mal_places.length) return r(PARTIAL, 'block_entity.command.template-content-misplaced', { ...ev, mal_places: cap(j.mal_places, 6), donnees_perdues: j.perdues });
  if (j.perdues.length) return r(PARTIAL, 'block_entity.command.data-lost', { ...ev, donnees_perdues: cap(j.perdues, 12), donnees_recuperables: recuperables(src, j.perdues), count: j.perdues.length });
  if (j.inconnues.length) return notEvaluated('command-template-data-not-checked', { ...ev, donnees_non_verifiees: j.inconnues });
  if (lu?.lu !== 'accepte') return notEvaluated('command-template-complete-without-game-reading', ev);
  if (!memeLieu(src, j) || (j.avant_source.length && !contexteRevu(j.avant_sortie.join(' ')))) return notEvaluated('command-template-complete-context-needs-review', ev);
  // (R127-23) texte flottant porté par un pack : un plus décrit dans la documentation, sans crédit dans les comptes (R127-9)
  if (/(^|\brun )summon (minecraft:)?text_display\b/.test(src)) return r(NOT_APPLICABLE, 'block_entity.command.floating-text-carried-by-pack', ev);
  return r(PASS, 'block_entity.command.template-holds-all-data', { ...ev, lu_par_le_jeu: 'accepte', judged: 1, not_judged: 1 }); // effet en jeu : non mesuré
}
function commandeJ04(cas, dObs, world) {
  const t = decisionsJ04()[cas];
  if (!t) return notEvaluated('j04-case-not-in-decision-table', { case: cas });
  const sortie = !dObs ? 'no block entity' : !dObs.facts.command ? 'not a command block' : normCmd(dObs.facts.command.text);
  let d = t.sorties[sortie];
  // (R127-20) appel d'une fonction d'un pack : c'est son contenu qui a été revu, pas son nom
  const fn = dObs?.facts.command && sortie !== normCmd(t.java) ? fonctionBedrock(sortie) : null, corps = fn && world ? contenuFonction(world, fn) : null;
  if (corps?.absente) return t.adaptation_existe ? r(FAIL, 'block_entity.command.function-absent', { case: cas, observed: sortie, fonction: corps.absente }) : r(NOT_APPLICABLE, 'block_entity.command.j04-no-adaptation-possible', { case: cas, observed: sortie, motif: `fonction absente : ${corps.absente}` });
  if (fn && d && d.contenu !== corps?.empreinte) d = null;
  // Audit r114 (I8) : la sortie est aussi LUE PAR LE JEU (vrai bloc de commande du serveur officiel, avec la clé `Version` du bloc
  // écrit — lib/commandes-lues.mjs). Une commande que le jeu refuse de lire ne peut pas être l'adaptation attendue : quand une
  // adaptation existe, c'est une perte, même pour une sortie jamais revue ou revue « OK » sur son seul texte.
  const lu = dObs?.facts.command?.text ? lectureBedrock(dObs.facts.command_version, dObs.facts.command.text) : null;
  if (lu?.lu === 'refuse' && t.adaptation_existe && (!d || d.verdict === 'OK' || d.verdict === 'PARTIEL')) return r(FAIL, 'block_entity.command.refused-by-target-game', { case: cas, observed: sortie, version_du_bloc: dObs.facts.command_version, reponse_du_jeu: lu.sortie, ou: lu.ou, revue: d ? d.verdict : 'non revue' });
  if (!d && dObs?.facts.command) {
    const debuts = new Set(Object.keys(t.sorties).filter((x) => t.sorties[x].bds !== 'SYNTAXE_REFUSEE' && x.includes(' run ')).map((x) => x.slice(0, x.lastIndexOf(' run '))));
    const m = commandeParModele(normCmd(t.java), sortie, dObs, world, lu, (x) => debuts.has(x) || memeDebut(normCmd(t.java), x), { case: cas }, () => !t.adaptation_existe); if (m) return m;
  }
  if (!d) return notEvaluated('j04-output-not-reviewed', { case: cas, observed: sortie, ...(corps ? { contenu: corps.empreinte } : {}), ...(lu ? { lu_par_le_jeu: lu.lu } : {}) });
  // Rapport F/G (F15) : « aucune adaptation possible, rien de cassé » n'est ni une erreur (décision du 09/11/2026) ni une conformité
  // démontrée : incompatibilité entre éditions (avant : PASS) — bloc vidé ou commande recopiée
  // que le jeu refuse : même cas, même verdict pour tous les convertisseurs.
  if (d.verdict === 'OK' && !t.adaptation_existe) return r(NOT_APPLICABLE, 'block_entity.command.j04-no-adaptation-possible', { case: cas, observed: sortie, motif: d.motif });
  // Contre-audit r114 (A18.2) : une décision manuelle FAVORABLE ne vaut que pour une commande que le jeu a LUE avec la grammaire de
  // ce bloc (clé `Version`) — sans lecture disponible pour ce couple texte / version, le jugement n'est que conditionnel : non évalué
  // (avant : PASS maintenu, alors qu'un refus connu l'aurait annulé). Une décision défavorable (texte faux) reste un échec.
  const commande = !!dObs?.facts.command?.text;
  if ((d.verdict === 'OK' || d.verdict === 'ADAPTE' || d.verdict === 'PARTIEL') && commande && lu?.lu !== 'accepte') return notEvaluated('j04-reviewed-ok-without-game-reading-for-this-block-version', { case: cas, observed: sortie, version_du_bloc: dObs.facts.command_version ?? null, lecture: lu ? lu.lu : 'absente de la table', revue: d.verdict });
  // Ce qu'un PASS affirme ici est borné : le texte écrit est lu par le jeu et sa traduction a été revue à la main ; son EFFET n'a pas
  // été mesuré (compté non jugé dans la couverture). Même exigence pour toutes les sorties et tous les convertisseurs.
  const niveaux = { validite_cible: 'lue par le serveur Bedrock officiel', equivalence: 'revue à la main (table J04)', effet: 'non mesuré' };
  // R120-P1-1 : traduction revue qui PERD une partie de l'effet attendu (effet principal atteint) = PARTIEL → PARTIAL (jamais OK).
  if (d.verdict === 'PARTIEL') return r(PARTIAL, 'block_entity.command.j04-reviewed-partial', { case: cas, observed: sortie, donnees_recuperables: recuperables(normCmd(t.java), d.donnees_perdues ?? donneesPerdues(normCmd(t.java), sortie)), motif: d.motif, adaptation_exists: true, lu_par_le_jeu: 'accepte', niveaux });
  // (R127-20) ADAPTE : effet obtenu et mesuré en jeu alors qu'aucune commande Bedrock seule ne le donne (fonction d'un pack, score) : réussi pour qui
  // le fait, perte NORMALE (jamais majeure) pour qui ne le fait pas — même principe que les textes flottants (R127-9).
  return d.verdict === 'OK' || d.verdict === 'ADAPTE' ? r(PASS, 'block_entity.command.j04-reviewed', { case: cas, observed: sortie, motif: d.motif, adaptation_exists: t.adaptation_existe, lu_par_le_jeu: 'accepte', niveaux, judged: 1, not_judged: 1 })
    : r(FAIL, 'block_entity.command.j04-reviewed', { case: cas, observed: sortie, motif: d.motif, adaptation_exists: t.adaptation_existe });
}

// Block entities that exist in one edition only: the other edition keeps the same
// information in a block state or an entity (judged by the block / entity families).
const NO_COUNTERPART = {
  java: new Set(['minecraft:test_block', 'minecraft:test_instance_block']),
  // Bed / SporeBlossom: Java 26.3 has no such block-entity type (Mojang registry report)
  // and native Java worlds with beds store none — the bed colour is the block id.
  bedrock: new Set(['FlowerPot', 'Music', 'Cauldron', 'ItemFrame', 'GlowItemFrame', 'PistonArm', 'Lodestone', 'NetherReactor', 'ChemistryTable', 'ChalkboardBlock', 'Bed', 'SporeBlossom']),
};

// ── MCCB 2026-12 (audit du 05/12/2026) ───────────────────────────────────────────────────────────
// A-21 : TYPE du bloc-entité à l'aller (un coffre devenu tonneau passait). Correspondance des types Java ↔ Bedrock ;
// un type absent de la table n'est pas jugé sur son type (seulement sa présence, comme avant).
const TYPE_J2B = {
  'minecraft:banner': ['Banner'], 'minecraft:barrel': ['Barrel'], 'minecraft:beacon': ['Beacon'], 'minecraft:beehive': ['Beehive', 'BeeNest'],
  'minecraft:bell': ['Bell'], 'minecraft:blast_furnace': ['BlastFurnace'], 'minecraft:brewing_stand': ['BrewingStand'], 'minecraft:brushable_block': ['BrushableBlock'],
  'minecraft:calibrated_sculk_sensor': ['CalibratedSculkSensor'], 'minecraft:campfire': ['Campfire', 'SoulCampfire'], 'minecraft:chest': ['Chest'], 'minecraft:trapped_chest': ['Chest'],
  'minecraft:chiseled_bookshelf': ['ChiseledBookshelf'], 'minecraft:command_block': ['CommandBlock'], 'minecraft:comparator': ['Comparator'], 'minecraft:conduit': ['Conduit'],
  'minecraft:crafter': ['Crafter'], 'minecraft:creaking_heart': ['CreakingHeart'], 'minecraft:daylight_detector': ['DaylightDetector'], 'minecraft:decorated_pot': ['DecoratedPot'],
  'minecraft:dispenser': ['Dispenser'], 'minecraft:dropper': ['Dropper'], 'minecraft:enchanting_table': ['EnchantTable'], 'minecraft:end_gateway': ['EndGateway'],
  'minecraft:end_portal': ['EndPortal'], 'minecraft:ender_chest': ['EnderChest'], 'minecraft:furnace': ['Furnace'], 'minecraft:hanging_sign': ['HangingSign'], 'minecraft:hopper': ['Hopper'],
  'minecraft:jigsaw': ['JigsawBlock'], 'minecraft:jukebox': ['Jukebox'], 'minecraft:lectern': ['Lectern'], 'minecraft:mob_spawner': ['MobSpawner'], 'minecraft:sculk_catalyst': ['SculkCatalyst'],
  'minecraft:sculk_sensor': ['SculkSensor'], 'minecraft:sculk_shrieker': ['SculkShrieker'], 'minecraft:shelf': ['Shelf'], 'minecraft:shulker_box': ['ShulkerBox'], 'minecraft:sign': ['Sign'],
  'minecraft:skull': ['Skull'], 'minecraft:smoker': ['Smoker'], 'minecraft:structure_block': ['StructureBlock'], 'minecraft:trial_spawner': ['TrialSpawner'], 'minecraft:vault': ['Vault'],
};
const TYPE_B2J = {};
for (const [j, bs] of Object.entries(TYPE_J2B)) for (const b of bs) (TYPE_B2J[b] ||= []).push(j);
const typesCibles = (srcEd, id) => (srcEd === 'java' ? TYPE_J2B[id] : TYPE_B2J[id]) || null;

// A-4 : conteneurs dont le contenu est jugé — un objet AJOUTÉ (ou dupliqué) dans un conteneur n'était compté nulle part.
const CONTENEUR = /^(minecraft:(chest|trapped_chest|barrel|shulker_box|hopper|dispenser|dropper|furnace|blast_furnace|smoker|brewing_stand|crafter|chiseled_bookshelf|shelf|campfire|soul_campfire)|Chest|Barrel|ShulkerBox|Hopper|Dispenser|Dropper|Furnace|BlastFurnace|Smoker|BrewingStand|Crafter|ChiseledBookshelf|Shelf|Campfire|SoulCampfire)$/;

// A-19 : couleur du texte d'un panneau à l'aller. Java : nom de teinture ; Bedrock : ARGB. Bedrock est ramené à la
// teinture la plus proche (couleurs DIFFUSES des teintures, DyeColor du jar 26.3 — R122e-B5) ; noir 0xFF000000 = défaut.
// R122e-B5 : Bedrock range dans `SignTextColor` la couleur de TEINTURE (couleur diffuse de DyeColor, jar 26.3 : rouge 0xB02E26, citron vert 0x80C71F,
// brun 0x835432, jaune 0xFED83D…), pas la couleur de texte Java (rouge 0xFF0000) : panneaux natifs R01, 1 012 couleurs relues, toutes égales à
// 0xFF000000 (défaut, noir) ou à une couleur diffuse exacte (B02E26 ×4, 80C71F, 835432 ×3, FED83D ×2), aucune à une couleur de texte. Avant : palette
// des couleurs de TEXTE, un panneau rouge natif était lu « brun » (4 FAIL par convertisseur sur J01).
const TEINTE_BEDROCK = [['white', 0xf9fffe], ['orange', 0xf9801d], ['magenta', 0xc74ebd], ['light_blue', 0x3ab3da], ['yellow', 0xfed83d], ['lime', 0x80c71f], ['pink', 0xf38baa], ['gray', 0x474f52],
  ['light_gray', 0x9d9d97], ['cyan', 0x169c9c], ['purple', 0x8932b8], ['blue', 0x3c44aa], ['brown', 0x835432], ['green', 0x5e7c16], ['red', 0xb02e26], ['black', 0x1d1d21], ['black', 0x000000]];
export function teinteDeArgb(v) {
  if (v === undefined || v === null) return 'black';
  const n = Number(v) >>> 0; const rr = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
  let best = null, bd = Infinity;
  for (const [nom, c] of TEINTE_BEDROCK) { const d = (rr - ((c >> 16) & 255)) ** 2 + (gg - ((c >> 8) & 255)) ** 2 + (bb - (c & 255)) ** 2; if (d < bd) { bd = d; best = nom; } }
  return best;
}

// A-18, A18, F14, F15 : analyse des commandes (forme normale, transposabilité) → lib/commandes.mjs.
const trimLines = (a) => { const x = [...(a || [])].map((s) => String(s ?? '')); while (x.length && x[x.length - 1] === '') x.pop(); return x; };

/** All block entities of a world as [{ dim, pos, facts }]. */
export async function allBlockEntities(edition, world) {
  const out = [];
  if (edition === 'java') {
    for (const d of world.dimensions()) {
      for await (const { tag } of (world.chunksStream || world.chunks).call(world, d.id)) for (const [, be] of world.blockEntities(tag)) { const f = javaBlockEntity(be); out.push({ dim: d.id, pos: f.pos, facts: f }); }
    }
  } else {
    for (const { dim, cx, cz } of world.chunkIds()) {
      const m = world.blockEntities(dim, cx, cz);
      for (const [k, be] of m) { const f = bedrockBlockEntity(be); const l = m.doublons?.get(k); out.push({ dim: DIM_NAME[dim] || `dim${dim}`, pos: f.pos, facts: f, ...(l && new Set(l.map((x) => snbt(x))).size > 1 ? { contradictoire: true } : {}) }); } // (G08)
    }
  }
  return out.sort((a, b) => a.dim.localeCompare(b.dim) || a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0] || a.pos[2] - b.pos[2]);
}

/** J04: the classification each station declares in its own book (source world content). */
function j04Declarations(bes) {
  const cases = [];
  for (const be of bes) {
    for (const it of be.facts.items || []) {
      const wb = it.item.written_book;
      if (!wb) continue;
      const pages = wb.pages;
      // J04 R41 (MCCB 2026-11) : un guide en français précède la page « Case: » ; on la cherche partout.
      const cid = pages.map((p) => (p || '').match(/Case: (CMD-J-\d+)/)?.[1]).find(Boolean);
      const cmd = (pages.find((p) => /^Java command:/.test(p)) || '').replace(/^Java command:\s*/, '');
      const cls = (pages.find((p) => /^Classification:/.test(p)) || '').replace(/^Classification:\s*/, '').trim();
      if (cid && cmd && cls) cases.push({ case: cid, command: normCmd(cmd), classification: cls, barrel: be.pos });
    }
  }
  const byCmd = new Map();
  for (const c of cases) (byCmd.get(c.command) || byCmd.set(c.command, []).get(c.command)).push(c);
  return byCmd;
}

export async function enumerate(ctx) {
  const { source, worldId } = ctx;
  const ed = source.edition;
  const bes = await allBlockEntities(ed, source.world);
  const decl = worldId.startsWith('J04@') ? j04Declarations(bes) : null;
  const subjects = [];
  for (const be of bes) {
    const f = be.facts;
    const aspects = {};
    const na = NO_COUNTERPART[ed].has(f.id);
    aspects.presence = { direct: na ? 'NA:no-counterpart-block-entity' : 'PRESENT', roundtrip: 'EQUAL' };
    // an empty name ("" is Bedrock's stored default) is no name
    // A kind with no block entity in the other edition (item frames become entities, flower
    // pots a block state…): its name moves to another family — not automated in v1.1.
    // Audit r114 (I29) : texte porté par un composant DYNAMIQUE Java (score, sélecteur, traduction à arguments…) — Bedrock
    // range ces textes en clair : pas de porteur, comparaison à l'aller NON APPLICABLE (avant : comparé au texte visible seul).
    if (f.custom_name || f.custom_name_dynamique) aspects.custom_name = { direct: na ? 'NE:content-moves-to-another-family-not-automated' : f.custom_name_dynamique ? 'NA:dynamic-text-without-bedrock-carrier' : 'TEXT_EQUAL', roundtrip: 'EQUAL' };
    if (f.sign) {
      // (K07) une face dynamique ne neutralise plus l'autre : NA seulement si les deux le sont (registre antérieur : `dynamique` sans détail = les deux)
      aspects.sign_text = { direct: f.sign.dynamique && (f.sign.faces_dynamiques || ['front', 'back']).length === 2 ? 'NA:dynamic-text-without-bedrock-carrier' : 'TEXT_EQUAL', roundtrip: 'EQUAL' };
      aspects.sign_flags = { direct: 'EQUAL', roundtrip: 'EQUAL' };
      aspects.sign_color = { direct: 'NEAREST_DYE', roundtrip: 'EQUAL' };
    }
    let declared = null;
    if (f.command) {
      if (decl && f.command.text) {
        const c = decl.get(normCmd(f.command.text));
        if (c) {
          const near = c.slice().sort((a, b) => Math.hypot(a.barrel[0] - f.pos[0], a.barrel[2] - f.pos[2]) - Math.hypot(b.barrel[0] - f.pos[0], b.barrel[2] - f.pos[2]))[0];
          declared = { case: near.case, classification: near.classification, role: 'test', source: 'station book' };
        }
      }
      const cls = declared?.classification;
      const direct = !f.command.text ? 'CMD_EMPTY' : cls === 'NO_EQUIVALENT' ? 'NA:declared-no-equivalent'
        : cls === 'ROUND_TRIP_ONLY' ? 'NA:declared-round-trip-only' : cls === 'DIRECT' ? 'CMD_DIRECT' : cls === 'ADAPTABLE' ? 'CMD_ADAPTABLE' : 'CMD_UNCLASSIFIED';
      aspects.command = { direct, roundtrip: 'EQUAL' };
      aspects.command_flags = { direct: 'EQUAL', roundtrip: 'EQUAL' };
    }
    if (f.lectern_book) aspects.lectern_book = { direct: f.lectern_book.text?.dynamique && (f.lectern_book.text.champs_dynamiques || ['pages']).includes('pages') ? 'NA:dynamic-text-without-bedrock-carrier' : 'TEXT_EQUAL', roundtrip: 'EQUAL' }; // (K07) pages seulement
    if (f.record) aspects.record = { direct: 'EQUIV', roundtrip: 'EQUAL' };
    aspects.data = { direct: `NE:${REASON.NO_RULE}`, roundtrip: 'EQUAL_DATA' };
    // A-4 : objets ajoutés. Coffre double : jugé une fois, sur la moitié la plus basse (x, puis z) des deux.
    let paire = null;
    if (CONTENEUR.test(f.id || '')) {
      paire = /chest$|^Chest$/i.test(f.id) ? await chestPair(ed, source.world, be.dim, be.pos) : null;
      const autre = paire?.partner;
      const meneur = !autre || autre[0] > f.pos[0] || (autre[0] === f.pos[0] && autre[2] > f.pos[2]);
      if (meneur) aspects.extra_items = { direct: na ? 'NA:no-counterpart-block-entity' : 'NONE_ADDED', roundtrip: 'NONE_ADDED' };
    }
    const expected = { id: f.id, custom_name: f.custom_name, sign: f.sign, command: f.command, lectern_book: f.lectern_book && { id: f.lectern_book.id, written_book: f.lectern_book.written_book, writable_book: f.lectern_book.writable_book },
      record: f.record && { id: f.record.id, targets: equivalents('item', ed, f.record.id).targets }, data: withoutItems(f.data), sem: nonEmpty(withoutItems(f.sem)),
      ...(aspects.extra_items ? { items: (f.items || []).map((x) => ({ id: x.item.id, count: x.item.count })), ...(paire?.partner ? { paire: paire.partner } : {}) } : {}) };
    if (expected.items && paire?.partner) { const pb = bes.find((x) => x.dim === be.dim && x.pos.join(',') === paire.partner.join(',')); for (const x of pb?.facts.items || []) expected.items.push({ id: x.item.id, count: x.item.count }); }
    if (be.contradictoire) for (const k of Object.keys(aspects)) aspects[k] = { direct: 'NE:source-duplicate-block-entities', roundtrip: 'NE:source-duplicate-block-entities' }; // (G08)
    subjects.push({ family: 'block_entity', locator: { dim: be.dim, pos: be.pos }, ...(declared ? { declared } : {}), expected, aspects });
  }
  // Rapport F/G (G09) : blocs-entités AJOUTÉS — un sujet par dimension, même sans aucun bloc-entité à la source (avant : un bloc-entité
  // orphelin ou dupliqué sur un terrain identique n'était vu nulle part). Seuls les chunks au contenu définitif de la source comptent :
  // ailleurs le jeu cible génère (terrain.hors_source).
  for (const [dim, chunks] of await chunksDefinitifs(ed, source.world)) subjects.push({ family: 'block_entity', locator: { dim, ajouts: true }, expected: { chunks, ...(chunks.illisibles?.length ? { chunks_illisibles: chunks.illisibles } : {}) }, aspects: { added: { direct: VANILLA.has(dim) ? 'NONE_ADDED' : 'NA:bedrock-has-no-custom-dimension', roundtrip: 'NONE_ADDED' } } });
  return subjects;
}
const VANILLA = new Set(['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end']);
/** dimension → chunks au contenu définitif (« cx,cz »), les trois dimensions du jeu toujours présentes. */
async function chunksDefinitifs(ed, world) {
  const out = new Map([...VANILLA].map((d) => [d, []]));
  if (ed === 'java') {
    for (const d of world.dimensions()) { const l = []; out.set(d.id, l); if (!world.chunksStream) continue; for await (const { cx, cz, tag } of world.chunksStream(d.id)) { const { categorie } = await categorieJava(world, d.id, cx, cz, tag); if (categorie === 'fini' || categorie === 'definitif') l.push(`${cx},${cz}`); } l.illisibles = (world.chunksIllisibles?.(d.id) || []).map((c) => `${c.cx},${c.cz}`).sort(); }
  } else for (const { dim, cx, cz } of world.chunkIds()) { const t = world.chunkTags?.(dim, cx, cz); if (!t || ![...t.keys()].some((k) => k.startsWith('47:'))) continue; const n = DIM_NAME[dim] || `dim${dim}`; (out.get(n) || out.set(n, []).get(n)).push(`${cx},${cz}`); }
  for (const l of out.values()) l.sort();
  return out;
}
/** Blocs-entités d'une sortie, position et type seulement (aucun fait gardé en mémoire). */
async function* positionsBE(view, dim) {
  const w = view.world;
  if (view.edition === 'java') {
    if (w.dimension && !w.dimension(dim)) return;
    for await (const { cx, cz, tag } of (w.chunksStream || w.chunks).call(w, dim)) for (const [k, be] of w.blockEntities(tag)) yield { c: `${cx},${cz}`, k, id: String(be.value.id?.value ?? '?') };
    for (const { cx, cz } of w.chunksIllisibles?.(dim) || []) yield { c: `${cx},${cz}`, illisible: true }; // (H09) chunk non décodé : contenu inconnu
    return;
  }
  const n = DIM_NUM[dim]; if (n === undefined) return;
  for (const { cx, cz } of w.chunkIds(n)) { const m = w.blockEntities(n, cx, cz); if (m.illisible) yield { c: `${cx},${cz}`, illisible: true }; for (const [k, be] of m) yield { c: `${cx},${cz}`, k, id: String(be.value.id?.value ?? '?') }; }
}
/**
 * (G09) À l'aller : un bloc-entité dont le type existe dans les DEUX éditions, là où la source n'en a pas, est un ajout ; un type propre à
 * l'édition cible (pot, lit, bloc musical, cadre… : la source range la même chose dans l'état du bloc ou une entité) est une écriture
 * légitime, recensée, jugée par les familles block et entity. Au retour : même partage, dans la même édition.
 */
async function ajoutes(subject, ctx, view, same) {
  const dim = subject.locator.dim, src = ctx._beSource?.get(dim) || new Set(), chunks = new Set(subject.expected.chunks);
  // (règle 84) copie de secours prouvée d'un joueur : déjà comptée, une fois, par `world.artefacts`
  const art = (await (await import('../lib/artefacts.mjs')).artefactsRecuperation(ctx, same ? 'roundtrip' : 'direct')).positions; let secours = 0;
  const cibleEd = view.edition; const plus = [], propres = {}; let vus = 0, illisibles = 0, srcInconnus = 0;
  // (R115-01) chunks de la source Java non décodés : inscrits au registre (`chunks_illisibles`) — leurs blocs-entités sont inconnus
  const srcIll = new Set([...(ctx._beSourceIllisibles?.get(dim) || []), ...(subject.expected.chunks_illisibles || [])]);
  for await (const { c, k, id, illisible } of positionsBE(view, dim)) {
    if (!chunks.has(c) && !srcIll.has(c)) continue;
    if (illisible) { illisibles++; continue; } // (H09) liste de blocs-entités de la sortie non décodée : ni vide, ni ajout
    vus++;
    if (src.has(k)) continue;
    if (srcIll.has(c)) { srcInconnus++; continue; } // (H09) liste de la SOURCE non décodée à cet endroit : ajout non prouvé
    if (art.has(`${dim}|${k}`)) { secours++; continue; }
    if (NO_COUNTERPART[cibleEd].has(id) || !typesCibles(cibleEd, id)) { propres[id] = (propres[id] || 0) + 1; continue; }
    plus.push(`${id}@${k}`);
  }
  const np = Object.keys(propres).length ? { not_judged: Object.values(propres).reduce((a, b) => a + b, 0), types_propres_ou_sans_table: propres } : {};
  if (secours) np.copie_de_secours_comptee_dans_world = secours;
  // Mission 13/12 (H10) : UNE unité par bloc-entité vu — jugé (attendu, ajout certain) ou non jugé (type propre, source inconnue) ; un chunk
  // illisible compte pour une unité non jugée (son nombre de blocs-entités est inconnu).
  const nonJ = srcInconnus + illisibles + (np.not_judged || 0);
  if (nonJ) Object.assign(np, { not_judged: nonJ, ...(illisibles ? { chunks_illisibles: illisibles } : {}), ...(srcInconnus ? { source_illisible_au_meme_endroit: srcInconnus } : {}) });
  const juges = vus - srcInconnus - Object.values(propres).reduce((a, b) => a + b, 0);
  const regle = `block_entity.added.${same ? 'roundtrip' : 'direct'}`;
  return plus.length ? r(FAIL, regle, { count: plus.length, ajouts: cap(plus, 12), judged: juges, ...np }) : illisibles || srcInconnus ? notEvaluated('block-entity-list-unreadable', { judged: juges, ...np }) : r(PASS, regle, { judged: juges, ...np });
}
export async function prepare(ctx, subjects = []) {
  ctx._beSource = new Map();
  for (const s of subjects) if (!s.locator.ajouts && s.locator.pos) (ctx._beSource.get(s.locator.dim) || ctx._beSource.set(s.locator.dim, new Set()).get(s.locator.dim)).add(s.locator.pos.join(','));
  // Mission 13/12 (H09) : chunks de la source dont la liste de blocs-entités n'est pas décodée (la source est relue : le registre ne les a pas)
  ctx._beSourceIllisibles = new Map();
  // (source Java : normalisée par le code du jeu, chunks lus par les familles ; un parcours complet coûtait la mémoire d'un second monde — J02
  //  Chunker hors mémoire au contrôle du 14/12 : seule une source Bedrock, indexée en mémoire, est relue ici, et la source déjà ouverte sert)
  if (ctx.worldId && ctx.sourceEdition === 'bedrock' && subjects.some((s) => s.locator.ajouts) && (ctx.direct?.world || ctx.roundtrip?.world)) {
    const src = ctx._terrainSource || await openSource(ctx.worldId);
    for (const s of subjects) if (s.locator.ajouts) { const set = new Set(); for await (const x of positionsBE({ edition: src.edition, world: src.world }, s.locator.dim)) if (x.illisible) set.add(x.c); ctx._beSourceIllisibles.set(s.locator.dim, set); }
  }
}

const withoutItems = (data) => Object.fromEntries(Object.entries(data || {}).filter(([k]) => k !== 'Items'));
// `sem` stays in the fixture for continuity; no verdict reads it since rule 54 (data are compared as
// the game reads the TYPED values, lib/nbt.mjs gameRead).
const nonEmpty = (sem) => Object.fromEntries(Object.entries(sem || {}).filter(([, v]) => v !== '{}' && v !== '[]'));

function signFlags(s) { return s ? { front_glowing: s.front_glowing, back_glowing: s.back_glowing, waxed: s.waxed } : null; }

export function directAspect(aspect, spec, exp, obs, d, opts) {
  // Règle 59 (MCCB 2026-11) : `data` À L'ALLER est jugé par la table inter-éditions (lib/cross-data.mjs).
  if (aspect === 'data' && obs && (!spec.startsWith('NE:') || spec === `NE:${REASON.NO_RULE}`)) { // (N03) source ambiguë : jamais jugée
    // Mission 13/12 (K09) : nom personnalisé AJOUTÉ (la source n'en a pas, ou un nom vide = pas de nom) — jugé dans `data`, toujours présent
    const nomAjoute = (exp.custom_name === undefined || exp.custom_name === '') && !exp.custom_name_dynamique && obs.facts.custom_name !== undefined && obs.facts.custom_name !== '' ? [{ k: 'CustomName', sv: 'aucun', tv: obs.facts.custom_name, ok: false }] : [];
    const v = crossData('block_entity', d.edition === 'java' ? 'bedrock' : 'java', exp, obs.facts, [exp.id], undefined, [...nomAjoute, ...(opts?.porte ? [opts.porte] : [])], opts);
    if (v) return v;
  }
  if (spec.startsWith('NE:')) return notEvaluated(spec.slice(3));
  if (spec.startsWith('NA:')) return r(NOT_APPLICABLE, `block_entity.${aspect}.${spec.slice(3)}`, obs ? { observed: obs.facts.command?.text ?? obs.facts.id } : {});
  if (aspect === 'presence') {
    if (!obs) return r(FAIL, 'block_entity.presence', { observed: 'no block entity' });
    const types = typesCibles(d.edition === 'java' ? 'bedrock' : 'java', exp.id);
    return !types || types.includes(obs.facts.id) ? r(PASS, 'block_entity.presence', types ? {} : { type_not_judged: obs.facts.id, judged: 1, not_judged: 1 }) // (G10) présence démontrée, type inconnu COMPTÉ
      : r(FAIL, 'block_entity.presence.wrong-type', { attendu: types, observed: obs.facts.id });
  }
  if (!obs) return r(FAIL, `block_entity.${aspect}`, { observed: 'no block entity' });
  const o = obs.facts;
  switch (aspect) {
    case 'custom_name': return o.custom_name === exp.custom_name ? r(PASS, 'block_entity.custom_name.text') : r(FAIL, 'block_entity.custom_name.text', { observed: o.custom_name ?? null });
    case 'sign_text': {
      if (!o.sign) return r(FAIL, 'block_entity.sign_text', { observed: 'not a sign' });
      // (K07) face dynamique sans porteur Bedrock : non jugée, l'autre face l'est
      const dynF = new Set(exp.sign.faces_dynamiques || []), np = dynF.size ? { judged: 2 - dynF.size, not_judged: dynF.size, faces_dynamiques: [...dynF] } : {};
      const face = (k) => dynF.has(k) || JSON.stringify(trimLines(o.sign[k])) === JSON.stringify(trimLines(exp.sign[k]));
      const ok = face('front') && face('back');
      if (ok) return r(PASS, 'block_entity.sign_text.lines', np);
      // Bedrock wraps sign text itself; Java shows 4 fixed lines. The same words, only
      // broken into lines differently, is the adaptation the edition difference imposes.
      // MCCB 2026-11 (R01) : les codes de mise en forme Bedrock `§x` deviennent en Java une
      // couleur du composant de texte, que le lecteur Java ne rend pas dans le texte brut.
      const words = (lines) => (lines || []).join(' ').replace(/§./g, '').replace(/\s+/g, ' ').trim();
      if (['front', 'back'].every((k) => dynF.has(k) || words(o.sign[k]) === words(exp.sign[k]))) return r(ADAPTED, 'block_entity.sign_text.rewrapped', { observed: { front: o.sign.front, back: o.sign.back }, ...np });
      return r(FAIL, 'block_entity.sign_text.lines', { observed: { front: o.sign.front, back: o.sign.back }, ...np });
    }
    case 'sign_flags': {
      if (!o.sign) return r(FAIL, 'block_entity.sign_flags', { observed: 'not a sign' });
      const ok = JSON.stringify(signFlags(o.sign)) === JSON.stringify(signFlags(exp.sign));
      return r(ok ? PASS : FAIL, 'block_entity.sign_flags.glowing-waxed', ok ? {} : { observed: signFlags(o.sign) });
    }
    case 'command': {
      const src = normCmd(exp.command.text), got = normCmd(o.command?.text);
      if (!o.command) return r(FAIL, 'block_entity.command', { observed: 'not a command block' });
      if (spec === 'CMD_EMPTY') return got === '' ? r(PASS, 'block_entity.command.empty-stays-empty') : r(FAIL, 'block_entity.command.empty-stays-empty', { observed: got });
      // Removed command: a loss only when the station DECLARED an equivalent (DIRECT /
      // ADAPTABLE). For an undeclared command MCCB does not know whether the target
      // edition can express it at all, so it gives no verdict (counted apart).
      if (got === '') {
        if (spec !== 'CMD_UNCLASSIFIED') return r(FAIL, 'block_entity.command.removed-despite-declared-equivalent', { observed: '' });
        const srcEd = d.edition === 'java' ? 'bedrock' : 'java';
        // Contre-audit r114 (A18.1) : perte évitable seulement si la commande est TRANSPOSABLE (pas sur le seul nom racine).
        const { etat: tr, raison, syntaxe } = analyserCommande(srcEd, src);
        // (R115-14) commande source invalide : elle ne faisait rien, son retrait n'est pas une perte évitable (son TEXTE reste exigé au retour)
        if (syntaxe === 'invalide') return notEvaluated('command-removed-source-command-invalid', { observed: '', transposabilite: tr, syntaxe, raison });
        // R127-12 : seules ses données n'ont pas de règle ; son effet principal (la créature apparaît…) s'écrit dans l'autre édition — perdu en entier
        if (tr === 'indetermine' && srcEd === 'java' && principalTransposable(src)) return r(FAIL, 'block_entity.command.removed-despite-official-equivalent', { observed: '', commande: src.split(' ')[0], transposabilite: 'effet principal transposable', texte_source_conservable: true });
        return tr === 'transposable' ? r(FAIL, 'block_entity.command.removed-despite-official-equivalent', { observed: '', commande: src.split(' ')[0], transposabilite: tr, texte_source_conservable: true })
          : notEvaluated(tr === 'incompatible' ? 'command-removed-no-equivalent-in-target-edition' : 'command-removed-transposability-undetermined', { observed: '', transposabilite: tr, syntaxe, raison });
      }
      // Rule 42 (audit 2026-09-25): a verbatim copy was a PASS whenever the station declared a
      // DIRECT equivalent — but "an equivalent exists" is not "the same text is valid in the
      // other edition": `summon … {NBT}` or `@e[limit=1]` copied into Bedrock are not. MCCB
      // cannot check either the copy or a translation without the game: same verdict for both.
      // Audit r114 (I8) : la sortie est LUE PAR LE JEU cible (vrai bloc de commande du serveur Bedrock officiel, avec la clé
      // `Version` du bloc écrit : elle décide de la grammaire — docs/reference/bedrock-commande-version-bds.txt). Avant : une
      // traduction lisible et un texte que le jeu refuse restaient le même « non évalué ».
      //  · refusée, alors que l'autre édition a la commande (même critère que pour une commande EFFACÉE) : perte ;
      //  · refusée, sans équivalent connu : non évaluée, comme une commande effacée (ni l'une ni l'autre ne marche) ;
      //  · lue : l'EFFET n'est pas prouvé par la lecture (il dépend du monde) : non évaluée, mais dite « lue par le jeu ».
      // Cible Java : pas d'instrument (aucun sujet des mondes publics ne porte de commande Bedrock non vide hors B03).
      const lu = d.edition === 'bedrock' ? lectureBedrock(o.command_version, o.command.text) : null;
      if (lu?.lu === 'refuse') {
        const preuve = { observed: got, verbatim: got === src, version_du_bloc: o.command_version ?? null, reponse_du_jeu: lu.sortie, ou: lu.ou };
        // (A18.1) refus = perte évitable pour une commande déclarée adaptable ou TRANSPOSABLE ; incompatible ou indéterminée : non
        // évaluée (un refus ne prouve pas qu'une traduction était possible). Validité source, transposabilité, syntaxe cible et
        // équivalence fonctionnelle restent quatre questions distinctes (la lecture par le jeu ne juge que la syntaxe cible).
        const { etat: tr, raison, syntaxe } = analyserCommande('java', src);
        if (spec === 'CMD_UNCLASSIFIED' && syntaxe === 'invalide') return notEvaluated('command-refused-source-command-invalid', { ...preuve, transposabilite: tr, syntaxe, raison });
        const principal = tr === 'indetermine' && principalTransposable(src); // (R127-12)
        return spec !== 'CMD_UNCLASSIFIED' || tr === 'transposable' || principal ? r(FAIL, 'block_entity.command.refused-by-target-game', { ...preuve, transposabilite: spec !== 'CMD_UNCLASSIFIED' ? 'déclarée par la station' : principal ? 'effet principal transposable' : tr }) : notEvaluated(tr === 'incompatible' ? 'command-refused-no-equivalent-in-target-edition' : 'command-refused-transposability-undetermined', { ...preuve, transposabilite: tr, syntaxe, raison });
      }
      if (d.edition === 'bedrock') {
        // R127-12 : données de la source absentes du texte traduit — perte certaine, quel que soit l'effet du reste
        const mod = got === src ? null : commandeParModele(src, got, o, d.world, lu); if (mod) return mod; // R127-18
        const perdues = got === src ? [] : donneesPerdues(src, got);
        if (perdues.length) return r(PARTIAL, 'block_entity.command.data-lost', { observed: got, donnees_perdues: cap(perdues, 12), donnees_recuperables: recuperables(src, perdues), count: perdues.length, lu_par_le_jeu: lu ? lu.lu : 'non lu' });
        // R127-13 : fonction de pack de données recopiée telle quelle — Bedrock lit la ligne, mais la fonction n'existe dans aucun pack de la sortie :
        // la commande ne fait rien, comme si elle avait été vidée
        const fn = got === src && d.world ? fonctionAppelee(src) : null;
        if (fn && !fonctionsDesPacks(d.world.rawRoot || d.world.root).has(fn.replace(/^#/, '').replace(/^minecraft:/, '').replace(':', '/')) && !fonctionsDesPacks(d.world.rawRoot || d.world.root).has(fn.replace(/^[^:]*:/, ''))) return notEvaluated('command-calls-function-absent-from-target', { observed: got, fonction: fn });
      }
      if (lu) return notEvaluated('command-read-by-target-game-effect-needs-runtime', { observed: got, verbatim: got === src, version_du_bloc: o.command_version ?? null });
      if (spec === 'CMD_DIRECT') return notEvaluated(got === src ? 'verbatim-command-validity-needs-runtime' : REASON.TRANSLATION_NEEDS_RUNTIME, { observed: got });
      return notEvaluated(REASON.TRANSLATION_NEEDS_RUNTIME, { observed: got, verbatim: got === src });
    }
    case 'command_flags': {
      if (!o.command) return r(FAIL, 'block_entity.command_flags', { observed: 'not a command block' });
      if (exp.command.text && !normCmd(o.command.text)) return notEvaluated('flags-moot-command-removed', { observed: { auto: o.command.auto, track_output: o.command.track_output } });
      const ok = o.command.auto === exp.command.auto && o.command.track_output === exp.command.track_output;
      return r(ok ? PASS : FAIL, 'block_entity.command_flags.auto-track', ok ? {} : { observed: { auto: o.command.auto, track_output: o.command.track_output } });
    }
    case 'lectern_book': {
      const eb = exp.lectern_book, ob = o.lectern_book;
      if (!ob) return r(FAIL, 'block_entity.lectern_book', { observed: 'no book' });
      const ep = eb.written_book?.pages || eb.writable_book?.pages || [], op = ob.written_book?.pages || ob.writable_book?.pages || [];
      // A-19 : titre et auteur d'un livre écrit (avant : pages seulement).
      const ta = (b) => (b?.written_book ? [String(b.written_book.title ?? '').replace(/§./g, ''), String(b.written_book.author ?? '')] : null);
      if (JSON.stringify(ta(eb)) !== JSON.stringify(ta(ob))) return r(FAIL, 'block_entity.lectern_book.title-author', { attendu: ta(eb), observed: ta(ob) });
      const ok = JSON.stringify(ep) === JSON.stringify(op);
      if (ok) return r(PASS, 'block_entity.lectern_book.pages');
      // Même texte une fois retirés les codes `§x` (cf. sign_text) : adaptation d'édition.
      const nu = (pp) => JSON.stringify(pp.map((x) => String(x ?? '').replace(/§./g, '')));
      if (nu(ep) === nu(op)) return r(ADAPTED, 'block_entity.lectern_book.pages.formatting-codes', { observed: cap(op, 3) });
      return r(FAIL, 'block_entity.lectern_book.pages', { observed: cap(op, 3) });
    }
    case 'record': return o.record && (exp.record.targets || []).includes(o.record.id) ? r(PASS, 'block_entity.record.identity') : r(FAIL, 'block_entity.record.identity', { observed: o.record?.id ?? null });
    case 'sign_color': {
      if (!o.sign) return r(FAIL, 'block_entity.sign_color', { observed: 'not a sign' });
      const t = (sg) => (sg.front_color !== undefined ? [sg.front_color, sg.back_color] : [teinteDeArgb(sg.front_color_argb), teinteDeArgb(sg.back_color_argb)]);
      const a = t(exp.sign), b = t(o.sign);
      return JSON.stringify(a) === JSON.stringify(b) ? r(PASS, 'block_entity.sign_color.nearest-dye') : r(FAIL, 'block_entity.sign_color.nearest-dye', { attendu: a, observed: b });
    }
    default: return notEvaluated('unknown-aspect');
  }
}

/** A-4 : piles du conteneur (et de l'autre moitié d'un coffre double) que la source n'avait pas. */
async function objetsEnTrop(view, subject, srcEd, same) {
  // Mission 13/12 (F06) : contenu non décodé (liste de blocs-entités illisible, enregistrements contradictoires, pile illisible) = INCONNU →
  // null ; seul un contenu lu, vide compris, peut prouver qu'aucun objet n'a été ajouté.
  let inconnu = false;
  const lire = async (pos) => { const o = await view.blockEntityAt(subject.locator.dim, pos); if (o?.illisible || (o?.variantes && new Set(o.variantes.map((v) => JSON.stringify(v.facts.items || []))).size > 1) || o?.facts?.items_illisibles) inconnu = true; return o?.facts.items || []; };
  const cible = [...(await lire(subject.locator.pos)), ...(subject.expected.paire ? await lire(subject.expected.paire) : [])].map((x) => ({ id: x.item.id, count: x.item.count }));
  if (inconnu) return null;
  // Audit O11 (06/12/2026) : objet source sans cible dans la table d'identité (ex. nom récent) = comme un nom ancien, il
  // peut correspondre à n'importe quel objet de la sortie — mais seulement après les correspondances prouvées.
  const reste = (subject.expected.items || []).map((x) => { const targets = same ? [x.id] : (equivalents('item', srcEd, x.id).targets || []); return { ...x, targets, legacy: (srcEd === 'bedrock' && isLegacyName(x.id)) || (!same && !targets.length) }; });
  const enTrop = [];
  // Association EXCLUSIVE et optimale (même défaut que F04/F06 : avant, glouton — 3 + 5 pommes face à 5 + 1 donnait 4 pommes « en trop ») :
  // le moins d'objets en plus au total, les correspondances prouvées avant les noms anciens.
  const ok = (e, g) => e.targets.includes(g.id), m = affectation(cible.length, reste.length, (i, j) => { const g = cible[i], e = reste[j]; const prouve = ok(e, g); return prouve || e.legacy ? (prouve ? 0 : 1000) + Math.max(0, g.count - e.count) * 2 + (g.count === e.count ? 0 : 1) : null; });
  cible.forEach((g, i) => { if (!m.has(i)) { enTrop.push(`${g.id}x${g.count}`); return; } const e = reste[m.get(i)]; if (g.count > e.count) enTrop.push(`${g.id}x${g.count - e.count}`); });
  return enTrop;
}
const isLegacyName = (id) => !!id && !bedrockRegistry().items.has(id) && !bedrockRegistry().blocks.has(id);

export function roundtripAspect(aspect, exp, obs, edition) {
  if (aspect === 'presence') return obs && obs.facts.id === exp.id ? r(PASS, 'block_entity.presence.roundtrip') : r(FAIL, 'block_entity.presence.roundtrip', { observed: obs ? obs.facts.id : 'no block entity' });
  if (!obs) return r(FAIL, `block_entity.${aspect}.roundtrip`, { observed: 'no block entity' });
  const o = obs.facts;
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  switch (aspect) {
    case 'custom_name': return eq(o.custom_name, exp.custom_name) ? r(PASS, 'block_entity.custom_name.roundtrip') : r(FAIL, 'block_entity.custom_name.roundtrip', { observed: o.custom_name ?? null });
    case 'sign_text': return o.sign && eq(trimLines(o.sign.front), trimLines(exp.sign.front)) && eq(trimLines(o.sign.back), trimLines(exp.sign.back)) ? r(PASS, 'block_entity.sign_text.roundtrip') : r(FAIL, 'block_entity.sign_text.roundtrip', { observed: o.sign ? { front: o.sign.front, back: o.sign.back } : null });
    case 'sign_flags': return o.sign && eq(signFlags(o.sign), signFlags(exp.sign)) ? r(PASS, 'block_entity.sign_flags.roundtrip') : r(FAIL, 'block_entity.sign_flags.roundtrip', { observed: signFlags(o.sign) });
    case 'sign_color': {
      const pick = (s) => (s ? [s.front_color ?? s.front_color_argb, s.back_color ?? s.back_color_argb] : null);
      return eq(pick(o.sign), pick(exp.sign)) ? r(PASS, 'block_entity.sign_color.roundtrip') : r(FAIL, 'block_entity.sign_color.roundtrip', { observed: pick(o.sign) });
    }
    case 'command': return o.command && o.command.text === exp.command.text ? r(PASS, 'block_entity.command.roundtrip') : r(FAIL, 'block_entity.command.roundtrip', { observed: o.command?.text ?? null });
    case 'command_flags': return o.command && o.command.auto === exp.command.auto && o.command.track_output === exp.command.track_output ? r(PASS, 'block_entity.command_flags.roundtrip') : r(FAIL, 'block_entity.command_flags.roundtrip', { observed: o.command ? { auto: o.command.auto, track_output: o.command.track_output } : null });
    case 'lectern_book': return o.lectern_book && eq(o.lectern_book.written_book || o.lectern_book.writable_book, exp.lectern_book.written_book || exp.lectern_book.writable_book) ? r(PASS, 'block_entity.lectern_book.roundtrip') : r(FAIL, 'block_entity.lectern_book.roundtrip');
    case 'record': return o.record && o.record.id === exp.record.id ? r(PASS, 'block_entity.record.roundtrip') : r(FAIL, 'block_entity.record.roundtrip', { observed: o.record?.id ?? null });
    case 'data': {
      const got0 = withoutItems(o.data);
      // Audit r114 (I20), décision du 09/12/2026 : clé de la sortie seule et absente des chaînes du jeu = recensée à part, ni écart ni
      // équivalence (même règle que les entités) ; seule différence = NON ÉVALUÉ.
      const privees = new Set(clesPrivees(edition, exp.data, got0));
      const inconnues = privees.size ? { cles_inconnues_du_jeu: [...privees].sort() } : {};
      const got = Object.fromEntries(Object.entries(got0).filter(([k]) => !privees.has(k)));
      // (R115-07) mêmes unités que les entités : clés de la source et de la sortie ; clés inconnues du jeu comptées non jugées, écart ailleurs ou non
      const union = new Set([...Object.keys(exp.data), ...Object.keys(got)]), cpt = { judged: union.size, ...(privees.size ? { not_judged: privees.size } : {}), unites: unites('cles-de-la-source', union.size, [...union].every((k) => k in exp.data) ? undefined : null) };
      const neInconnues = () => notEvaluated('unknown-game-key-effect-not-proven', { ...inconnues, ...cpt });
      const strict = [...new Set([...Object.keys(exp.data), ...Object.keys(got)])].filter((k) => exp.data[k] !== got[k]).sort();
      if (!strict.length) return privees.size ? neInconnues() : r(PASS, 'block_entity.data.roundtrip', cpt);
      // Rule 54: stored values as the game reads them, from the typed data (lib/nbt.mjs gameRead);
      // only field-specific demonstrated defaults (Bedrock `BlockEntityVersion:0`; item defaults only
      // inside the item keys of lib/nbt.mjs ITEM_PATHS) read like absent.
      const root = `${edition}-block-entity`;
      const es = gameReadMap(exp.data, { root }), gs = gameReadMap(got, { root });
      retirerDefautsRelus(es, gs, { edition, famille: 'block_entity', id: exp.id }); // (R128-31) clé absente ≡ valeur que le jeu lit alors
      if (edition === 'java') { equivalencesEpreuveEtCoffre(es); equivalencesEpreuveEtCoffre(gs); } // (R125-FP22, R125-FP25)
      if (exp.sign) { sansChampsJugesAilleurs(es, exp); sansChampsJugesAilleurs(gs, exp); } // (R125-T3)
      const keys = [...new Set([...Object.keys(es), ...Object.keys(gs)])].filter((k) => es[k] !== gs[k] && !(k === 'SpawnPotentials' && edition === 'java' && potentielsEquivalents(es, gs))).sort(); // (R124-FP12)
      if (!keys.length) return privees.size ? neInconnues() : r(PASS, 'block_entity.data.roundtrip.semantic-equal', { ...cpt, strict_differing_keys: cap(strict, 20) });
      return r(PARTIAL, 'block_entity.data.roundtrip', { ...cpt, differing_keys: cap(keys, 20), differing_count: keys.length, ...inconnues, ...keyClasses(keys, es, gs), ...keyDetails(keys, exp.sem, o.sem, edition, { fideles: { e: es, g: gs } }), sample: Object.fromEntries(cap(keys, 3).map((k) => [k, [es[k] ?? null, gs[k] ?? null].map((x) => x && cap(x, 160))])), ...(cap(keys, 3).length === keys.length ? { sample_complet: true } : {}) }); // (R117) extrait attesté
    }
    default: return notEvaluated('unknown-aspect');
  }
}

/**
 * R124-FP12 (réaudit R123, 20/12/2026) — générateur Java : `SpawnPotentials` vide (ou absent) ≡ une seule entrée dont `data` est le `SpawnData`,
 * quand `SpawnData` est le même des deux côtés. BaseSpawner.load : liste absente → WeightedList.of(nextSpawnData) ; BaseSpawner.delay :
 * spawnPotentials.getRandom → setNextSpawnData — liste vide : SpawnData gardé ; entrée unique (poids quelconque) : le même SpawnData remis à
 * chaque cycle (docs/reference/java-preuves-r124-26.3.txt). Deux entrées ou plus, une entrée d'une autre créature, ou SpawnData changé : écart.
 * Entrées : valeurs « comme le jeu les lit » (gameReadMap : texte JSON de la forme typée).
 */
/**
 * R125 (réaudit R124) — deux valeurs Java que le jeu lit comme leur absence, retirées des deux côtés (valeurs « comme le jeu les lit », texte JSON typé) :
 *  - FP22 : coffre-fort, `server_data.state_updating_resumes_at` — VaultBlockEntity$Server.tick : `if (gameTime < stateUpdatingResumesAt) return` ; le jeu
 *    ne l'écrit qu'à l'heure du monde + 20 ticks au plus (registres : toutes ≤ heure + 20) ; absent = 0 (codec lenientOptionalFieldOf 0L) : la mise à jour
 *    reprend au plus une seconde plus tôt. TRANSITOIRE. `rewarded_players` et le reste de `server_data` restent comparés.
 *  - FP25 : générateur d'épreuves dont aucune configuration (normal_config, ominous_config) n'est écrite : `spawn_data {entity:{}}` ≡ absent —
 *    TrialSpawnerStateData.getOrCreateNextSpawnData pose `new SpawnData()` (= {entity:{}}) quand la liste de la config active est vide, et
 *    TrialSpawnerConfig$Builder part d'une liste vide (docs/reference/java-preuves-r125-26.3.txt). Une config écrite (référence ou objet) : comparé.
 */
/**
 * R125-T3 (réaudit R124) — panneau : les champs que jugent déjà `sign_text` (lignes), `sign_color` (couleur), `sign_flags` (lueur, cire) et
 * `custom_name` ne sont plus comptés une seconde fois dans `data` (UMT J04 retour : 169 panneaux CRITIQUES en `sign_text` ET MAJEURS en `data`).
 * Les autres champs des faces (Java `filtered_messages` ; Bedrock `TextOwner`, `PersistFormatting`, `HideGlowOutline`, `FilteredText`) restent jugés ici.
 */
const FACES = { front_text: ['messages', 'color', 'has_glowing_text'], back_text: ['messages', 'color', 'has_glowing_text'], FrontText: ['Text', 'SignTextColor', 'IgnoreLighting'], BackText: ['Text', 'SignTextColor', 'IgnoreLighting'] };
export function sansChampsJugesAilleurs(m, exp) {
  for (const [face, champs] of Object.entries(FACES)) { if (typeof m[face] !== 'string') continue; let v; try { v = JSON.parse(m[face]); } catch { continue; }
    if (!Array.isArray(v) || v[0] !== 'c' || !v[1]) continue; for (const c of champs) delete v[1][c]; if (Object.keys(v[1]).length) m[face] = JSON.stringify(v); else delete m[face]; }
  delete m.is_waxed; delete m.IsWaxed;
  if (exp.custom_name !== undefined) delete m.CustomName;
}
export function equivalencesEpreuveEtCoffre(m) {
  const lit = (v) => { try { return JSON.parse(v); } catch { return undefined; } };
  if (typeof m.server_data === 'string') { const v = lit(m.server_data); if (Array.isArray(v) && v[0] === 'c' && v[1]) { delete v[1].state_updating_resumes_at; if (Object.keys(v[1]).length) m.server_data = JSON.stringify(v); else delete m.server_data; } } // vide ≡ absent (loadAdditional : défaut neuf)
  if (typeof m.spawn_data === 'string' && m.normal_config === undefined && m.ominous_config === undefined) {
    const v = lit(m.spawn_data); const vide = (x) => Array.isArray(x) && x[0] === 'c' && x[1] && Object.keys(x[1]).length === 0;
    if (Array.isArray(v) && v[0] === 'c' && v[1] && Object.keys(v[1]).length === 1 && vide(v[1].entity)) delete m.spawn_data;
  }
}
const triCles = (x) => (Array.isArray(x) ? x.map(triCles) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, triCles(x[k])])) : x);
export function potentielsEquivalents(es, gs) {
  // R128-51 : `SpawnData` absent des DEUX côtés = aucune créature (`new SpawnData()`, entité vide : BaseSpawner 26.3) ; une liste vide et ce seul potentiel vide tirent la même chose
  if (es.SpawnData !== gs.SpawnData) return false;
  let sd; try { sd = es.SpawnData === undefined ? '["c",{"entity":["c",{}]}]' : JSON.stringify(triCles(JSON.parse(es.SpawnData))); } catch { return false; }
  const forme = (v) => {
    if (v === undefined) return 'vide';
    let t; try { t = JSON.parse(v); } catch { return null; }
    if (!Array.isArray(t) || t[0] !== 'l' || !Array.isArray(t[1])) return null;
    if (!t[1].length) return 'vide';
    if (t[1].length !== 1) return null;
    const x = t[1][0]; if (!Array.isArray(x) || x[0] !== 'c' || !x[1] || x[1].data === undefined) return null;
    return JSON.stringify(triCles(x[1].data)) === sd ? 'vide' : null;
  };
  const a = forme(es.SpawnPotentials), b = forme(gs.SpawnPotentials);
  return a !== null && a === b;
}
const TOURS_POT = { north: 0, east: 1, south: 2, west: 3 }, DIM_POT = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
/** R128-80 : coffres simples soudés en un coffre double (ou l'inverse) à l'aller. Un coffre double de la source est jugé une fois, sur sa première moitié. */
async function pairePortee(ctx, subject, dObs) {
  const { dim, pos } = subject.locator, d = ctx.direct; if (!/^(minecraft:(trapped_)?chest|Chest)$/.test(subject.expected.id) || !/^(minecraft:(trapped_)?chest|Chest)$/.test(dObs?.facts?.id || '') || !d.world?.blockAt) return undefined;
  const t = await coffreDouble(d.edition, d.world, dim, pos); if (t && !t.double && !subject.expected.paire) return undefined;
  const src = ctx._terrainSource?.world || await mondeSource(ctx), s = src && await coffreDouble(ctx.sourceEdition, src, dim, pos); if (!s) return { porte: { k: 'coffre_double', inconnu: true } };
  if (!s.double && t && !t.double) return undefined; // moitié déjà seule pour le jeu dans la source
  if (s.double && !subject.expected.paire) return undefined; // seconde moitié : jugée avec la première
  if (!t) return { porte: { k: 'coffre_double', inconnu: true } };
  const v = (x) => (x.double ? x.partner.join(',') : 'simple'); return { porte: { k: 'coffre_double', sv: v(s), tv: v(t), ok: v(s) === v(t) } };
}
/** R128-61, sens B → J : orientation, pose, rotation ou note du bloc-entité Bedrock, relue dans l'ÉTAT du bloc Java de la sortie. */
async function etatPorte(ctx, subject, dObs) {
  const d = ctx.direct; if (ctx.sourceEdition !== 'bedrock' || !dObs || !d.world?.blockAt || !/^(ShulkerBox|CopperGolemStatue|Skull|Music)$/.test(subject.expected.id)) return undefined;
  const { dim, pos } = subject.locator, b = await d.world.blockAt(dim, ...pos); if (!b || b.nonDecode || !reglePortee(b.name)) return undefined;
  const be = Object.fromEntries(['facing', 'Pose', 'Rotation', 'note'].map((k) => { let v = subject.expected.sem?.[k]; try { v = JSON.parse(v); } catch { /* absente */ } return [k, Array.isArray(v) ? v[1] : v]; })), po = ecartPorte('bedrock', { name: b.name, props: b.props }, be);
  return po ? { porte: po } : undefined;
}
/** R128-27 : orientation (quarts de tour) du pot de la source et de celui de la sortie, lue sur leur bloc ; undefined = illisible. */
async function toursPot(ctx, { dim, pos }) {
  const lire = async (edition, world) => { if (!world?.blockAt) return undefined; const b = edition === 'java' ? await world.blockAt(dim, ...pos) : world.blockAt(DIM_POT[dim], ...pos); if (!b || b.name !== 'minecraft:decorated_pot') return undefined; return edition === 'java' ? TOURS_POT[b.props?.facing ?? 'north'] : Number(b.states?.direction ?? 0); };
  const src = ctx._terrainSource || (ctx.worldId ? (ctx._potSource ||= await openSource(ctx.worldId)) : null);
  return { source: src ? await lire(src.edition, src.world) : undefined, sortie: await lire(ctx.direct.edition, ctx.direct.world) };
}

/** R128-96 (règle 482) : enregistrement vide absent, bloc en place, que le jeu recrée à l'identique — compté, classé sans effet. */
async function sansEffetSiRecree(res, { locator: { dim, pos }, expected }, level, view, obs) {
  if (obs || !view?.world?.blockAt || (view.edition === 'bedrock' && DIM_POT[dim] === undefined)) return;
  const perdus = Object.values(res).filter((v) => v[level]?.status === FAIL && v[level].evidence?.observed === 'no block entity'); if (!perdus.length) return;
  const b = view.edition === 'java' ? await view.world.blockAt(dim, ...pos) : view.world.blockAt(DIM_POT[dim], ...pos); if (!recreeParLeJeu(view.edition, expected, b?.name)) return;
  for (const v of perdus) v[level] = { ...v[level], evidence: { ...v[level].evidence, technical_only: true, note: 'enregistrement vide, recréé à l’identique par le jeu' } };
}

export async function evaluate(subject, ctx) {
  const res = {};
  const d = ctx.direct, rt = ctx.roundtrip;
  if (subject.locator.ajouts) {
    const un = async (view, code, same) => (!view ? notEvaluated(REASON.NO_ROUNDTRIP) : !view.world ? r(FAIL, 'block_entity.added.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN })
      : String(code).startsWith('NA:') ? r(NOT_APPLICABLE, `block_entity.added.${code.slice(3)}`) : ajoutes(subject, ctx, view, same));
    return { added: { direct: await un(d, subject.aspects.added.direct, false), roundtrip: await un(rt, subject.aspects.added.roundtrip, true) } };
  }
  const dObs = d.world ? await d.blockEntityAt(subject.locator.dim, subject.locator.pos) : null;
  const rObs = rt?.world ? await rt.blockEntityAt(subject.locator.dim, subject.locator.pos) : null;
  const opts = /decorated_?pot$/i.test(subject.expected.id) && dObs && d.world ? { toursPot: await toursPot(ctx, subject.locator) } : await etatPorte(ctx, subject, dObs) ?? await pairePortee(ctx, subject, dObs); // (R128-27, R128-80)
  for (const [aspect, spec] of Object.entries(subject.aspects)) {
    if (aspect === 'extra_items') {
      const un = async (view, code, same) => {
        if (!view) return notEvaluated(REASON.NO_ROUNDTRIP);
        if (!view.world) return r(FAIL, 'block_entity.extra_items.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
        if (String(code).startsWith('NE:')) return notEvaluated(code.slice(3));
        if (String(code).startsWith('NA:')) return r(NOT_APPLICABLE, `block_entity.extra_items.${code.slice(3)}`);
        const t = await objetsEnTrop(view, subject, ctx.sourceEdition, same);
        if (!t) return notEvaluated('target-container-content-unreadable');
        return t.length ? r(FAIL, `block_entity.extra_items.${same ? 'roundtrip' : 'direct'}`, { extra_count: t.length, extra: cap(t, 12) }) : r(PASS, `block_entity.extra_items.${same ? 'roundtrip' : 'direct'}`);
      };
      res[aspect] = { direct: await un(d, spec.direct, false), roundtrip: await un(rt, spec.roundtrip, true) };
      continue;
    }
    if (aspect === 'sign_color' && String(spec.direct).startsWith(`NE:${REASON.NO_RULE}`)) spec.direct = 'NEAREST_DYE';
    // Mission 13/12 (N05) : chaque jambe est jugée pour son compte — un retour illisible ne change plus le verdict de l'aller (CMD-J-175 :
    // FAIL sans retour, non évalué avec un retour illisible, pour la même sortie directe) ; la table J04 juge aussi une sortie contradictoire.
    const juge = (o) => (aspect === 'command' && subject.declared?.case && d.edition === 'bedrock' ? commandeJ04(subject.declared.case, o, d.world) : directAspect(aspect, spec.direct, subject.expected, o, d, opts));
    const f2 = (dObs?.illisible || dObs?.variantes || rObs?.illisible || rObs?.variantes) ? flou(subject, aspect, spec, ctx, dObs, rObs, juge) : null;
    res[aspect] = {
      direct: !d.world ? r(FAIL, `block_entity.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN })
        : dObs?.illisible || dObs?.variantes ? f2.direct : juge(dObs),
      roundtrip: !rt ? notEvaluated(REASON.NO_ROUNDTRIP) : !rt.world ? r(FAIL, `block_entity.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN })
        : String(spec.roundtrip || '').startsWith('NE:') ? notEvaluated(spec.roundtrip.slice(3))
        : String(spec.roundtrip || '').startsWith('NA:') ? r(NOT_APPLICABLE, `block_entity.${aspect}.${spec.roundtrip.slice(3)}`)
        : rObs?.illisible || rObs?.variantes ? f2.roundtrip : roundtripAspect(aspect, subject.expected, rObs, rt.edition),
    };
  }
  for (const [level, view, obs] of [['direct', d, dObs], ['roundtrip', rt, rObs]]) await sansEffetSiRecree(res, subject, level, view, obs);
  return res;
}

/**
 * Rapport F/G (F09, G08) : données du chunk illisibles → non évalué ; enregistrements contradictoires à la même position (Bedrock : celui que
 * garde le jeu n'est pas mesuré) → chaque version est jugée ; un verdict identique pour toutes vaut, sinon non évalué.
 */
function flou(subject, aspect, spec, ctx, dObs, rObs, jugeDirect = (o) => directAspect(aspect, spec.direct, subject.expected, o, ctx.direct)) {
  const un = (obs, view, code, juge) => {
    if (!view) return notEvaluated(REASON.NO_ROUNDTRIP);
    if (!view.world) return r(FAIL, `block_entity.${aspect}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN });
    if (String(code || '').startsWith('NE:') && !(aspect === 'data' && code === `NE:${REASON.NO_RULE}`)) return notEvaluated(code.slice(3)); // (N03)
    if (String(code || '').startsWith('NA:')) return r(NOT_APPLICABLE, `block_entity.${aspect}.${code.slice(3)}`);
    if (obs?.illisible) return notEvaluated('target-block-entity-data-unreadable');
    const v = (obs?.variantes || [obs]).map(juge);
    const cle = (x) => (x.evaluated ? x.status : `NE:${x.reason}`);
    return v.every((x) => cle(x) === cle(v[0])) ? v[0] : notEvaluated('contradictory-duplicate-block-entities', { verdicts: v.map(cle) });
  };
  return { direct: un(dObs, ctx.direct, spec.direct, jugeDirect), roundtrip: un(rObs, ctx.roundtrip, spec.roundtrip, (o) => roundtripAspect(aspect, subject.expected, o, ctx.roundtrip?.edition)) };
}

/** Evidence only (never changes a status): which differing keys were lost, added or changed. */
export function keyClasses(keys, src, got) {
  return { lost: keys.filter((k) => k in src && !(k in got)), added: keys.filter((k) => !(k in src) && k in got), changed: keys.filter((k) => k in src && k in got) };
}
