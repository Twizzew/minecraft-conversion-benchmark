// MCCB 2026-11 — ÉTATS TEMPORAIRES ET DÉTAILS, jugés À L'ALLER (règle 59).
//
// Le lecteur v1.1 ne jugeait `block_entity.data` / `entity.data` qu'au retour (champ brut contre
// champ brut) : à l'aller, minuteries, mèches, âges, abeilles, soin, capitaine… n'étaient JAMAIS
// comptés (« no-mccb-v1.1-rule-for-this-property »). Cette table met en regard, champ par champ, la
// forme Java et la forme Bedrock d'un même état, relevées sur des mondes natifs et sur les fichiers
// du jeu (BDS 1.26.36.1, jar 26.3) :
//   • four / haut fourneau / fumoir : lit_time_remaining ↔ BurnTime, cooking_time_spent ↔ CookTime,
//     lit_total_time ↔ BurnDuration ;
//   • alambic : BrewTime ↔ CookTime, Fuel ↔ FuelAmount, total_fuel ↔ FuelTotal ;
//   • feu de camp : CookingTimes[i] ↔ ItemTime{i+1} ;
//   • entonnoir : TransferCooldown ↔ TransferCooldown ;
//   • ruche : nombre d'abeilles, (min_ticks_in_hive − ticks_in_hive) ↔ TicksLeftToStay, HasNectar ;
//   • pupitre : Page ↔ page ;
//   • TNT amorcée : fuse ↔ Fuse ; bloc qui tombe : Time ↔ Time ; objet au sol : Age, quantité ;
//     orbe d'expérience : Value ↔ `experience value`, Age ;
//   • villageois zombie : soin en cours (ConversionTime ≥ 0) ↔ groupe `+to_villager` ;
//   • pillard / vindicateur : PatrolLeader ↔ IsIllagerCaptain ;
//   • toute entité : mouvement (Motion, à 1e-4 près), durées des effets actifs.
// Chaque différence est rapportée sous le NOM JAVA du champ : la table de gravité (impact-classes)
// la classe comme au retour. Les champs source qu'aucune règle ne couvre sont listés
// (`not_compared`) : la couverture reste visible, rien n'est passé sous silence.
import { cap } from './preuve.mjs';
import { r, notEvaluated, PASS, PARTIAL, FAIL } from './status.mjs';
import { equivalents } from './identity.mjs';
import { bedrockRegistry } from './registry.mjs';
import { MOTIFS, TEINTES, POTION_BEDROCK, detailsDe, ecartsDetails } from './details-objet.mjs';
import { comportementsPerdus, groupes, groupesDEtat } from './comportements.mjs';
import { attributsAutreEdition } from './attributs-espece.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JAVA_LIT_ISBABY } from './facts.mjs';
import { affectationCanonique } from './appariement.mjs';
import { etatDirect } from './etats-geyser.mjs';
import { textOf } from './nbt.mjs';
import { unitesNommees } from './unites.mjs';
const VIE_MAX_JAVA_TABLE = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-default-max-health.v1.json', import.meta.url)), 'utf8')).max_health;

const num = (x) => (x === undefined || x === null || x === '' ? undefined : Number(x));
export const plainOf = (facts) => {
  const o = {};
  for (const [k, v] of Object.entries(facts?.sem || {})) { try { o[k] = JSON.parse(v); } catch { o[k] = v; } }
  return o;
};

const FURNACE = [
  { k: 'lit_time_remaining', j: (d) => num(d.lit_time_remaining ?? d.BurnTime), b: (d) => num(d.BurnTime) },
  { k: 'cooking_time_spent', j: (d) => num(d.cooking_time_spent ?? d.CookTime), b: (d) => num(d.CookTime) },
  // Durée totale du feu : n'a de sens que pour un four qui BRÛLE.
  { k: 'lit_total_time', j: (d) => (num(d.lit_time_remaining ?? d.BurnTime) > 0 ? num(d.lit_total_time) : undefined), b: (d) => (num(d.BurnTime) > 0 ? num(d.BurnDuration) : undefined) },
];
const CAMPFIRE = [0, 1, 2, 3].map((i) => ({ k: 'CookingTimes', j: (d) => (Array.isArray(d.CookingTimes) ? num(d.CookingTimes[i]) : undefined), b: (d) => num(d[`ItemTime${i + 1}`]) }));
const bees = (d) => (Array.isArray(d.bees) ? d.bees : Array.isArray(d.Bees) ? d.Bees : undefined);
const occ = (d) => (Array.isArray(d.Occupants) ? d.Occupants : undefined);
// Table 1.6 : l'abeille Bedrock native n'écrit pas `HasNectar` ; son nectar est le groupe `has_nectar`
// (bee.json `collected_nectar` ; 55 abeilles de ruche R01 le portent, aucune n'a le champ).
const nectarDuGroupe = (defs) => {
  if (!Array.isArray(defs)) return false;
  let actif = false;
  for (const g of defs) { if (g === '+has_nectar') actif = true; else if (g === '-has_nectar') actif = false; }
  return actif;
};
// R115-05, R115-07 : les abeilles sont associées par leur contenu (l'ordre de la liste n'a aucun sens en jeu), et leur NOM est comparé — avant, abeille i
// contre abeille i, et un nom perdu, changé ou gagné n'était ni jugé ni compté.
const nomAbeille = (x) => { const s = textOf(x); return s === undefined || s === null || String(s).replace(/§./g, '') === '' ? 'aucun' : String(s).replace(/§./g, ''); };
const ticksJ = (x) => { const v = num(x.min_ticks_in_hive ?? x.MinOccupationTicks) - num(x.ticks_in_hive ?? x.TicksInHive); return Number.isNaN(v) ? undefined : v; };
const abeilles = (ed, d) => (ed === 'java' ? bees(d)?.map((x) => { const e = x.entity_data ?? x.EntityData ?? {}; return { ticks: ticksJ(x), nectar: num(e.HasNectar ?? 0), nom: nomAbeille(e.CustomName) }; })
  : (occ(d) ?? []).map((x) => ({ ticks: num(x.TicksLeftToStay), nectar: num(x.SaveData?.HasNectar ?? 0) || (nectarDuGroupe(x.SaveData?.definitions) ? 1 : 0), nom: nomAbeille(x.SaveData?.CustomName) })));
const BEEHIVE = [{ k: 'bees', comparer: (S, T, edS, edT) => {
  const a = abeilles(edS, S) ?? [], b = abeilles(edT, T) ?? []; if (!a.length && !b.length && edS === 'java' && bees(S) === undefined) return null; // (Bedrock : liste absente = ruche vide, jugée comme avant)
  const checks = [{ k: 'bees', u: 'bees:nombre', sv: a.length, tv: b.length, ok: a.length === b.length }], c = (x) => JSON.stringify(x);
  // R116 (lot C, T05) : chaque propriété jugée est l'unité « abeille SOURCE n°r, propriété p » — r = rang de l'abeille dans l'ordre canonique de la
  // SOURCE (le même pour toutes les sorties), jamais l'ordre ni le nombre des abeilles retrouvées. Avant : `bees` ×3 pour n'importe quelle abeille.
  const rang = new Map(a.map((x, i) => [i, c(x)]).sort((p, q) => (p[1] < q[1] ? -1 : p[1] > q[1] ? 1 : p[0] - q[0])).map(([i], r) => [i, r]));
  for (const [i, j] of affectationCanonique(a, b, c, c, (i, j) => (a[i].nom === b[j].nom ? 0 : 4) + (a[i].ticks === b[j].ticks ? 0 : 2) + (a[i].nectar === b[j].nectar ? 0 : 1))) {
    const u = (p) => `bees[${rang.get(i)}].${p}`;
    if (a[i].ticks !== undefined) checks.push({ k: 'ticks_in_hive', u: u('ticks'), sv: a[i].ticks, tv: b[j].ticks, ok: a[i].ticks === b[j].ticks });
    checks.push({ k: 'bees', u: u('nectar'), sv: a[i].nectar, tv: b[j].nectar, ok: a[i].nectar === b[j].nectar });
    if (a[i].nom !== 'aucun' || b[j].nom !== 'aucun') checks.push({ k: 'bees', u: u('nom'), sv: `nom ${a[i].nom}`, tv: `nom ${b[j].nom}`, ok: a[i].nom === b[j].nom });
  }
  return { checks };
} }];
const BLOCK_ENTITY_RULES = [
  [['minecraft:furnace', 'Furnace', 'minecraft:blast_furnace', 'BlastFurnace', 'minecraft:smoker', 'Smoker'], FURNACE],
  [['minecraft:brewing_stand', 'BrewingStand'], [
    { k: 'BrewTime', j: (d) => num(d.BrewTime), b: (d) => num(d.CookTime) },
    { k: 'Fuel', j: (d) => num(d.Fuel), b: (d) => num(d.FuelAmount) },
    // Charge totale : seulement s'il reste du combustible (Java la pose à 20 même vide).
    { k: 'Fuel', j: (d) => (num(d.Fuel) > 0 ? num(d.total_fuel) : undefined), b: (d) => (num(d.FuelAmount) > 0 ? num(d.FuelTotal) : undefined) },
  ]],
  [['minecraft:campfire', 'minecraft:soul_campfire', 'Campfire', 'SoulCampfire'], CAMPFIRE],
  [['minecraft:hopper', 'Hopper'], [{ k: 'TransferCooldown', j: (d) => (d.TransferCooldown === undefined ? undefined : Math.max(0, num(d.TransferCooldown))), jT: (d) => Math.max(0, num(d.TransferCooldown ?? 0)), b: (d) => Math.max(0, num(d.TransferCooldown ?? 0)) }]],
  [['minecraft:beehive', 'minecraft:bee_nest', 'Beehive', 'BeeNest'], BEEHIVE],
  [['minecraft:lectern', 'Lectern'], [{ k: 'Page', j: (d) => (d.Book ? num(d.Page ?? 0) : undefined), b: (d) => (d.book ? num(d.page ?? 0) : undefined) }]],
];

// ── Lot 3 (08/11/2026) : DÉTAILS des blocs-entités, à l'aller.
// Table de butin d'un conteneur pas encore ouvert (la perdre = coffre vide) : nom Java ; chemin Bedrock
// `loot_tables/<x>.json`, avec les noms que Bedrock écrit autrement (relevés sur les mondes sources).
const BUTIN_BEDROCK = {
  'chests/buriedtreasure': 'chests/buried_treasure', 'chests/dispenser_trap': 'chests/jungle_temple_dispenser',
  'chests/shipwrecksupply': 'chests/shipwreck_supply', 'chests/shipwrecktreasure': 'chests/shipwreck_treasure', 'chests/shipwreck': 'chests/shipwreck_map',
  'entities/cold_ocean_ruins_brushable_block': 'archaeology/ocean_ruin_cold', 'entities/warm_ocean_ruins_brushable_block': 'archaeology/ocean_ruin_warm',
  'entities/trail_ruins_brushable_block_common': 'archaeology/trail_ruins_common', 'entities/trail_ruins_brushable_block_rare': 'archaeology/trail_ruins_rare',
  'entities/desert_pyramid_brushable_block': 'archaeology/desert_pyramid', 'entities/desert_well_brushable_block': 'archaeology/desert_well',
};
const butinJ = (d) => (typeof d.LootTable === 'string' && d.LootTable ? d.LootTable.replace(/^minecraft:/, '') : undefined);
// Un nom JAVA écrit tel quel dans un monde Bedrock (`archaeology/ocean_ruin_warm`) n'existe pas en Bedrock :
// lu comme invalide (vérification du 08/11/2026 : la table l'acceptait à tort).
const NOMS_JAVA_SEULS = new Set(Object.values(BUTIN_BEDROCK));
const butinB = (d) => { if (typeof d.LootTable !== 'string' || !d.LootTable) return undefined; const x = d.LootTable.replace(/^loot_tables\//, '').replace(/\.json$/, ''); return NOMS_JAVA_SEULS.has(x) ? `invalide-en-bedrock:${x}` : (BUTIN_BEDROCK[x] ?? x); };
// R115-08 : une table de butin AJOUTÉE remplit le conteneur à la première ouverture — ajout fonctionnel (avant : table absente à la source = rien de
// regardé). Présence et nom : deux unités, comme avant.
const BUTIN = [{ k: 'LootTable', comparer: (S, T, edS) => {
  const [a, b] = edS === 'java' ? [butinJ(S), butinB(T)] : [butinB(S), butinJ(T)]; if (!a && !b) return null;
  if (!a) return { checks: [{ k: 'LootTable', sv: 'aucune', tv: b, ok: false }] };
  return { checks: [{ k: 'LootTable', u: 'LootTable:presence', sv: 1, tv: b ? 1 : undefined, ok: !!b }, { k: 'LootTable', u: 'LootTable:valeur', sv: a, tv: b, ok: a === b }] };
} }];
// Créature d'un générateur : identifiant ramené au nom Java par la table d'identité du script.
const javaEntite = (id) => { if (!id) return undefined; const t = equivalents('entity', 'bedrock', id).targets; return (t?.length ? t[0] : id).replace(/^minecraft:/, ''); };
const GENERATEUR = [
  { k: 'SpawnData', j: (d) => (d.SpawnData?.entity?.id ? String(d.SpawnData.entity.id).replace(/^minecraft:/, '') : undefined), b: (d) => javaEntite(d.EntityIdentifier) },
  ...['MinSpawnDelay', 'MaxSpawnDelay', 'SpawnCount', 'MaxNearbyEntities', 'RequiredPlayerRange', 'SpawnRange'].map((k) => ({ k, j: (d) => num(d[k]), b: (d) => num(d[k]) })),
];
// Tessons d'un pot décoré : Java { back, left, right, front } ; Bedrock liste [arrière, gauche, droite, avant].
const tesson = (x) => String(x?.id ?? x ?? 'minecraft:brick').replace(/^minecraft:/, '');
const tessonsJ = (d) => (d.sherds ? (Array.isArray(d.sherds) ? d.sherds.map(tesson) : ['back', 'left', 'right', 'front'].map((c) => tesson(d.sherds[c]))) : undefined), tessonsB = (d) => (Array.isArray(d.sherds) ? d.sherds.map(tesson) : undefined);
// R128-27 (mesuré sur le serveur 1.26.70.3 et relu dans le jar : docs/reference/bedrock-orientations-r128-1.26.70.txt) : les faces sont rangées par rapport à
// l'AVANT du pot, tourné selon `facing` (Java) / `direction` (Bedrock), nord = 0, est, sud, ouest. On compare ce qui se VOIT : le tesson de chaque côté du monde (un
// demi-tour avec la liste retournée donne le même pot). `tours` = quarts de tour de la source et de la sortie ; inconnus : listes égales = conformes, sinon non jugé.
const QUARTS = [0, 3, 1, 2]; // arrière, gauche, droite, avant → quarts de tour horaires depuis l'arrière
const faceMonde = (l, tour) => { const o = []; l.forEach((x, i) => { o[(QUARTS[i] + tour) % 4] = x; }); return o; };
// (R128-62) objet rangé dans un pot : `item` dans les deux éditions (Bedrock : pile vide `Count` 0). Identité, nombre, détails.
const pilePot = (ed, d) => { const it = d.item; const id = ed === 'java' ? it?.id : it?.Name, c = num(ed === 'java' ? it?.count ?? 1 : it?.Count ?? 1); return typeof id === 'string' && id && !/^(minecraft:)?air$/.test(id) && c > 0 ? { id, c, it } : null; };
const OBJET_POT = { k: 'item', comparer: (S, T, edS, edT) => {
  const a = pilePot(edS, S), b = pilePot(edT, T); if (!a && !b) return null;
  if (!a || !b) return { checks: [{ k: 'item', sv: a ? `${a.c} ${a.id}` : 'vide', tv: b ? `${b.c} ${b.id}` : undefined, ok: false }] };
  const q = equivalents('item', edS, a.id), meme = (q.targets?.length ? q.targets : [a.id]).includes(b.id), e = meme ? ecartsDetails(edS, a.it, b.it) : { ecarts: [], nonJuges: [], incompatibles: [] };
  return { checks: [{ k: 'item', sv: `${a.c} ${a.id}`, tv: `${b.c} ${b.id}`, ok: meme && a.c === b.c }, ...(Object.keys(detailsDe(edS, a.it)).length || e.ecarts.length ? [{ k: 'item', u: 'item:details', sv: JSON.stringify(detailsDe(edS, a.it)), tv: JSON.stringify(detailsDe(edT, b.it)), ok: !e.ecarts.length }] : [])], inconnus: [...e.nonJuges, ...e.incompatibles].map((x) => `item:${x.detail}`) };
} };
const POT = [OBJET_POT, { k: 'sherds', comparer: (S, T, edS, edT, opts) => {
  const a = (edS === 'java' ? tessonsJ : tessonsB)(S), b = (edS === 'java' ? tessonsB : tessonsJ)(T); if (!a) return null; if (!b) return { checks: [{ k: 'sherds', sv: a, tv: undefined, ok: false }] };
  const { source, sortie } = opts?.toursPot || {}, connus = Number.isInteger(source) && Number.isInteger(sortie), egal = String(a) === String(b);
  if (!connus || a.length !== 4 || b.length !== 4) return egal ? { checks: [{ k: 'sherds', sv: a, tv: b, ok: true }] } : a.slice().sort().join() === b.slice().sort().join() ? { checks: [], inconnus: ['sherds'] } : { checks: [{ k: 'sherds', sv: a, tv: b, ok: false }] };
  const x = faceMonde(a, source), y = faceMonde(b, sortie); return { checks: [{ k: 'sherds', sv: `nord, est, sud, ouest : ${x}`, tv: `nord, est, sud, ouest : ${y}`, ok: String(x) === String(y) }] };
} }];
// Motifs d'une bannière posée (la couleur de fond est portée par le bloc).
// (R123-FP1) Bannière sinistre posée : Bedrock la stocke `{Base:0, Type:1}` sans motif (220 natives dans R01, monde écrit par le jeu) ; `Type 1` impose
// le dessin de la bannière de pillard, que Java écrit en 8 motifs explicites (Raid.getOminousBannerInstance, fond blanc). Avant : lue « sans motif » = 8 perdus.
export const MOTIFS_SINISTRES = ['rhombus:cyan', 'stripe_bottom:light_gray', 'stripe_center:gray', 'border:light_gray', 'stripe_middle:black', 'half_horizontal:light_gray', 'circle:light_gray', 'border:black'];
const BANNIERE = [{ k: 'patterns', vide: [], j: (d) => (Array.isArray(d.patterns) && d.patterns.length ? d.patterns.map((p) => `${String(p.pattern).replace(/^minecraft:/, '')}:${p.color ?? 'white'}`) : undefined),
  b: (d) => num(d.Type) === 1 ? [...MOTIFS_SINISTRES] : (Array.isArray(d.Patterns) && d.Patterns.length && d.Patterns.every((p) => MOTIFS[p.Pattern]) ? d.Patterns.map((p) => `${MOTIFS[p.Pattern]}:${TEINTES[15 - (num(p.Color ?? 15) & 15)]}`) : undefined) }];
const AVEC_BUTIN = [['minecraft:chest', 'Chest', 'minecraft:trapped_chest'], ['minecraft:barrel', 'Barrel'], ['minecraft:dispenser', 'Dispenser'], ['minecraft:dropper', 'Dropper'], ['minecraft:hopper', 'Hopper'], ['minecraft:shulker_box', 'ShulkerBox'], ['minecraft:brushable_block', 'BrushableBlock', 'minecraft:suspicious_sand', 'minecraft:suspicious_gravel'], ['minecraft:decorated_pot', 'DecoratedPot']];
for (const ids of AVEC_BUTIN) {
  const row = BLOCK_ENTITY_RULES.find(([names]) => ids.some((id) => names.includes(id)));
  const plus = [...BUTIN, ...(ids.includes('DecoratedPot') ? POT : [])];
  if (row) row[1].push(...plus); else BLOCK_ENTITY_RULES.push([ids, plus]);
}
// R128-73 : bloc suspect jamais brossé (Bedrock `brush_direction` 6) écrit avec une direction en Java (`hit_direction`, 6 y vaut « bas ») : l'objet sortirait de ce côté
BLOCK_ENTITY_RULES.find(([ids]) => ids.includes('BrushableBlock'))[1].push({ k: 'hit_direction', sens: 'bedrock', defaut: 'aucune', j: () => undefined, b: (d) => (num(d.brush_direction ?? 6) === 6 ? 'aucune' : undefined), jT: (d) => (d.hit_direction === undefined ? 'aucune' : `direction ${num(d.hit_direction)}`) });
GENERATEUR.push({ k: 'Delay', j: (d) => num(d.Delay), b: (d) => num(d.Delay) });
// Audit r114 (C18) : ALTERNATIVES pondérées d'un générateur. Java `SpawnPotentials` = [{ weight, data: { entity: { id } } }] ;
// Bedrock `SpawnPotentials` = [{ TypeId (texte) | Properties, Weight }]. Comparées par créature et poids (noms Java) ; une
// forme Bedrock sans identifiant texte (numéro ancien) n'est pas prouvée : non jugée. Liste Java vide ou absente = aucune
// alternative (le générateur ne produit que `SpawnData`).
const potJ = (d) => { const l = d.SpawnPotentials; if (!Array.isArray(l) || !l.length) return { l: [], inconnus: 0, absente: true }; return { l: l.map((x) => `${String((x.data?.entity ?? x.Entity ?? {}).id ?? '?').replace(/^minecraft:/, '')}:${num(x.weight ?? x.Weight ?? 1)}`).sort(), inconnus: 0 }; };
const potB = (d) => { const l = d.SpawnPotentials; if (!Array.isArray(l) || !l.length) return { l: [], inconnus: 0, absente: true }; const c = l.filter((x) => typeof x.TypeId === 'string'); return { l: c.map((x) => `${javaEntite(x.TypeId)}:${num(x.Weight ?? 1)}`).sort(), inconnus: l.length - c.length }; };
// R115-02 : une entrée sans identifiant texte n'efface plus les autres — créatures connues comparées, entrées inconnues comptées. R115-08 : alternatives
// AJOUTÉES (autre créature que celle du générateur) = autre comportement. (Aucun générateur Bedrock natif du corpus ne porte d'alternatives : liste
// absente côté Bedrock face à une liste Java = non prouvée, non jugée, comme avant.)
GENERATEUR.push({ k: 'SpawnPotentials', comparer: (S, T, edS) => {
  const a = (edS === 'java' ? potJ : potB)(S), b = (edS === 'java' ? potB : potJ)(T); if (a.absente && b.absente) return null;
  const principal = edS === 'java' ? String(S.SpawnData?.entity?.id ?? '').replace(/^minecraft:/, '') : javaEntite(S.EntityIdentifier); const inc = (n, q) => Array.from({ length: n }, (_, i) => `SpawnPotentials:${q}#${i + 1}`);
  if (a.absente) { const autres = b.l.filter((x) => x.slice(0, x.lastIndexOf(':')) !== principal); return autres.length ? { checks: [{ k: 'SpawnPotentials', sv: 'aucune', tv: b.l, ok: false }], inconnus: inc(b.inconnus, 'sortie') } : b.inconnus ? { checks: [], inconnus: inc(b.inconnus, 'sortie') } : null; }
  if (b.absente) return { checks: [], inconnus: ['SpawnPotentials'] };
  const reste = b.l.slice(), perdues = a.l.filter((x) => { const i = reste.indexOf(x); if (i >= 0) reste.splice(i, 1); return i < 0; });
  // une entrée connue manquante peut être l'une des inconnues d'en face : certaine seulement au-delà de leur nombre
  const certain = perdues.length > b.inconnus || reste.length > a.inconnus; const checks = !certain && (perdues.length || reste.length) ? [] : [{ k: 'SpawnPotentials', sv: a.l, tv: b.l, ok: !certain }];
  return { checks, inconnus: [...inc(a.inconnus, 'source'), ...inc(b.inconnus, 'sortie')] };
} });
// Données propres de la créature produite (Java `SpawnData.entity` hors `id` : NoAI, équipement, nom…) : le générateur
// Bedrock ne porte qu'un identifiant — aucun porteur à l'aller. Signalé (`sans_porteur`), jamais compté conforme en silence.
// R115-07 : toutes les données sans porteur sont RELEVÉES (règles d'apparition et équipement de `SpawnData`, données de chaque alternative) et comptées.
// (R127) valeur nulle ou vide (NoAI: 0, liste vide) = comme absente : rien de perdu.
const neutre = (v) => (Array.isArray(v) ? v.every(neutre) : v && typeof v === 'object' ? Object.values(v).every(neutre) : v === undefined || v === null || v === '' || /^(-?0(\.0+)?[bslfd]?|false)$/i.test(String(v)));
const clesHorsId = (e) => (e && typeof e === 'object' ? Object.keys(e).filter((k) => k !== 'id' && !neutre(e[k])).sort() : []);
export const generateurDonneesSansPorteur = (d) => [...clesHorsId(d?.SpawnData?.entity), ...Object.keys(d?.SpawnData && typeof d.SpawnData === 'object' ? d.SpawnData : {}).filter((k) => k !== 'entity').sort().map((k) => `../${k}`),
  ...(Array.isArray(d?.SpawnPotentials) ? d.SpawnPotentials : []).flatMap((x, i) => [...clesHorsId(x?.data?.entity).map((k) => `SpawnPotentials[${i}].entity.${k}`), ...Object.keys(x?.data || {}).filter((k) => k !== 'entity').sort().map((k) => `SpawnPotentials[${i}].${k}`)])];
BLOCK_ENTITY_RULES.push([['minecraft:mob_spawner', 'MobSpawner'], GENERATEUR]);
// ── MCCB 2026-12 (audit du 05/12/2026, constat A-8) : blocs-entités qui n'avaient AUCUNE règle à l'aller.
const xyz = (v) => (Array.isArray(v) && v.length === 3 ? v.map(Number).join(',') : v && typeof v === 'object' && 'X' in v ? [v.X, v.Y, v.Z].map(Number).join(',') : undefined);
// Portail de l'End : sa SORTIE (Java `exit_pos`, Bedrock `ExitPortal`) et le téléport exact. Sans sortie : « aucune ».
BLOCK_ENTITY_RULES.push([['minecraft:end_gateway', 'EndGateway'], [
  { k: 'exit_pos', j: (d) => xyz(d.exit_portal ?? d.exit_pos ?? d.ExitPortal) ?? 'aucune', b: (d) => { const p = xyz(d.ExitPortal); return !p || (Array.isArray(p) ? p : String(p).split(/[ ,]+/)).every((v) => Number(v) === 0) ? 'aucune' : p; } },
  { k: 'ExactTeleport', j: (d) => bool(d.ExactTeleport ?? 0), b: (d) => bool(d.ExactTeleport ?? 0), defaut: 0 },
]]);
// Balise : effets choisis (Java : nom ; Bedrock : numéro d'effet, table prouvée sur BDS ; 0 = aucun).
const effetBalise = (v) => { const n = num(v); if (!n) return 'aucun'; const b = EFFET_PAR_NUMERO[n]; return b ? (EFFETS.bedrock_to_java_name[b] ?? b) : `bedrock#${n}`; };
BLOCK_ENTITY_RULES.push([['minecraft:beacon', 'Beacon'], [
  { k: 'primary_effect', j: (d) => sansNs(d.primary_effect) ?? 'aucun', b: (d) => effetBalise(d.primary) },
  { k: 'secondary_effect', j: (d) => sansNs(d.secondary_effect) ?? 'aucun', b: (d) => effetBalise(d.secondary) },
]]);
// Coffre-fort (vault) : clé, table de butin, distances d'activation.
const cleVault = (ed) => (d) => { const k = d.config?.key_item; const id = ed === 'java' ? k?.id : k?.Name; if (!id) return undefined; const e = ed === 'java' ? sansNs(id) : sansNs((equivalents('item', 'bedrock', id).targets || [id])[0]); return e; };
const butinVault = (ed) => (d) => { const t = d.config?.loot_table; if (typeof t !== 'string' || !t) return undefined; return ed === 'java' ? t.replace(/^minecraft:/, '') : butinB({ LootTable: t }); };
BLOCK_ENTITY_RULES.push([['minecraft:vault', 'Vault'], [
  { k: 'config', j: cleVault('java'), b: cleVault('bedrock') },
  { k: 'config', j: butinVault('java'), b: butinVault('bedrock') },
  { k: 'config', j: (d) => num(d.config?.activation_range), b: (d) => num(d.config?.activation_range), tol: 1e-4 },
  { k: 'config', j: (d) => num(d.config?.deactivation_range), b: (d) => num(d.config?.deactivation_range), tol: 1e-4 },
]]);
// Générateur d'épreuves : configurations normale / sinistre et réglages.
// Audit r114 (C18) : la configuration peut être un NOM (référence de registre) ou un COMPOSÉ écrit sur place ; les deux
// formes sont comparées (composé : forme canonique, clés triées). Nom d'un côté et composé de l'autre : équivalence non
// prouvée hors du jeu → non jugé (INCONNU), jamais ignoré en silence.
const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((c) => [c, x[c]])) : x));
// (R128-88) composé : même contenu sous l'écriture de chaque édition. Java omet ses valeurs par défaut (TrialSpawnerConfig, jar 26.3), Bedrock les écrit toutes et nomme
// les butins par leur fichier ; configuration sans créature = générateur inerte, comme absente ; taille et bébé d'une créature : correspondance non établie.
const DEFAUTS_EPREUVE = { spawn_range: 4, total_mobs: 6, simultaneous_mobs: 2, total_mobs_added_per_player: 2, simultaneous_mobs_added_per_player: 1, ticks_between_spawn: 40 };
const tableButin = (t) => String(t).replace(/^minecraft:/, '').replace(/^loot_tables\//, '').replace(/\.json$/, '');
const BUTINS_EPREUVE = ['spawners/trial_chamber/consumables:1', 'spawners/trial_chamber/key:1'], CHUTE_EPREUVE = 'spawners/trial_chamber/items_to_drop_when_ominous';
const potentielsEpreuve = (c) => (Array.isArray(c?.spawn_potentials) ? c.spawn_potentials : []).filter((p) => p?.data?.entity?.id);
const composeEpreuve = (c) => ({ ...Object.fromEntries(Object.entries(DEFAUTS_EPREUVE).map(([k, def]) => [k, Math.round((num(c[k]) ?? def) * 1e4) / 1e4])),
  butins: Array.isArray(c.loot_tables_to_eject) ? c.loot_tables_to_eject.map((x) => `${tableButin(x?.data)}:${num(x?.weight ?? 1)}`).sort() : BUTINS_EPREUVE, chute: tableButin(c.items_to_drop_when_ominous ?? CHUTE_EPREUVE),
  creatures: potentielsEpreuve(c).map(({ data: { entity: e, equipment: q }, weight }) => [javaEntite(e.id), num(weight ?? 1), q?.loot_table ? tableButin(q.loot_table) : null, ...(neutre(e.Size) && neutre(e.IsBaby) ? [] : ['taille?', num(e.Size) ?? 0, num(e.IsBaby) ?? 0])]).sort((a, b) => (canon(a) < canon(b) ? -1 : 1)) });
const cfgEpreuve = (k) => (d) => { const v = d[k]; return typeof v === 'string' ? sansNs(v) : v && typeof v === 'object' && potentielsEpreuve(v).length ? `composé:${canon(composeEpreuve(v))}` : undefined; };
// Données d'une créature d'épreuve que Bedrock ne porte pas (NoAI, nom…), et règles d'apparition ; `PersistenceRequired` : posé par le jeu à chaque apparition, rien de perdu.
const epreuveSansPorteur = (d) => ['normal_config', 'ominous_config'].flatMap((k) => potentielsEpreuve(d[k]).flatMap((p, i) => [...clesHorsId(p.data.entity).filter((c) => !/^(PersistenceRequired|Size|IsBaby)$/.test(c)).map((c) => `${k}.spawn_potentials[${i}].entity.${c}`),
  ...(neutre(p.data.custom_spawn_rules) ? [] : [`${k}.spawn_potentials[${i}].custom_spawn_rules`])]));
// Recharge : au niveau du bloc en Java, dans CHAQUE configuration en Bedrock (relevé du bloc posé, BDS 1.26.70 ; effet vu avec un joueur simulé) ; 36 000 par défaut.
const rechargeB = (d) => { const c = [d.normal_config, d.ominous_config], l = [...new Set(c.filter((x) => x && typeof x === 'object').map((x) => num(x.target_cooldown_length) ?? 36000))];
  if (!l.length) return d.target_cooldown_length === undefined ? undefined : INCONNU; if (c.some((x) => typeof x === 'string') && !l.includes(36000)) l.push(36000); return l.length === 1 ? l[0] : l.sort((a, b) => a - b).join('/'); };
const memeCfg = (a, b) => { const c = [a, b].map((x) => String(x).startsWith('composé:')); if (a === 'aucune') return false; if (c[0] !== c[1]) return INCONNU; if (a === b || !c[0]) return a === b;
  const [x, y] = [a, b].map((s) => { const o = JSON.parse(s.slice(8)), sans = { ...o, creatures: o.creatures.map((l) => l.filter((_, i) => i < 3)) }; return [canon(sans), o.creatures.some((l) => l.length > 3)]; }); return x[0] === y[0] && (x[1] || y[1]) ? INCONNU : false; };
BLOCK_ENTITY_RULES.push([['minecraft:trial_spawner', 'TrialSpawner'], [
  // (R128-60) source SANS configuration = générateur inerte (jar 26.3 : TrialSpawnerConfig.DEFAULT, aucune créature) : une configuration écrite par la sortie le met en marche
  { k: 'normal_config', vide: 'aucune', j: cfgEpreuve('normal_config'), b: cfgEpreuve('normal_config'), eq: memeCfg },
  { k: 'ominous_config', vide: 'aucune', j: cfgEpreuve('ominous_config'), b: cfgEpreuve('ominous_config'), eq: memeCfg },
  { k: 'required_player_range', j: (d) => num(d.required_player_range), b: (d) => num(d.required_player_range) },
  { k: 'target_cooldown_length', vide: 36000, j: (d) => num(d.target_cooldown_length), jT: (d) => num(d.target_cooldown_length) ?? 36000, b: rechargeB },
]]);
// Bloc de structure : nom, décalage, taille, entités ignorées.
BLOCK_ENTITY_RULES.push([['minecraft:structure_block', 'StructureBlock'], [
  { k: 'name', j: (d) => (d.name ? String(d.name).replace(/^minecraft:/, '') : undefined), b: (d) => (d.structureName ? String(d.structureName).replace(/^minecraft:/, '') : undefined) },
  { k: 'posX', j: (d) => [num(d.posX), num(d.posY), num(d.posZ)].join(','), b: (d) => [num(d.xStructureOffset), num(d.yStructureOffset), num(d.zStructureOffset)].join(',') },
  { k: 'sizeX', j: (d) => [num(d.sizeX), num(d.sizeY), num(d.sizeZ)].join(','), b: (d) => [num(d.xStructureSize), num(d.yStructureSize), num(d.zStructureSize)].join(',') },
  { k: 'ignoreEntities', j: (d) => bool(d.ignoreEntities ?? 1), b: (d) => bool(d.ignoreEntities ?? 1) },
]]);
// Jigsaw : nom, cible, réserve, bloc final, jointure.
BLOCK_ENTITY_RULES.push([['minecraft:jigsaw', 'JigsawBlock'], [
  { k: 'name', j: (d) => d.name, b: (d) => d.name },
  { k: 'target', j: (d) => d.target, b: (d) => d.target },
  { k: 'pool', j: (d) => d.pool, b: (d) => d.target_pool },
  { k: 'final_state', j: (d) => d.final_state, b: (d) => d.final_state },
  { k: 'joint', j: (d) => d.joint, b: (d) => d.joint },
]]);
// (R128-43) bannière SINISTRE : Java = bannière blanche nommée « ominous_banner » ; Bedrock = `Type` 1. Sans lui, reprise en main, elle n'est qu'une blanche à motifs.
// Les huit motifs du pillard SANS le nom (forme qu'aucun jeu ne donne) : ambigu, non jugé.
BANNIERE.push({ k: 'banniere_sinistre', defaut: 0, j: (d) => (/ominous_banner/.test(JSON.stringify([d.components?.['minecraft:item_name'], d.CustomName, d.components?.['minecraft:custom_name']] ?? '')) ? 1 : BANNIERE[0].j(d)?.join() === MOTIFS_SINISTRES.join() ? INCONNU : 0), b: (d) => (num(d.Type) === 1 ? 1 : 0) });
BLOCK_ENTITY_RULES.push([['minecraft:banner', 'Banner'], BANNIERE]);

const defs = (d) => (Array.isArray(d.definitions) ? d.definitions : []);
// Identité d'un objet au sol : identifiant gardé s'il a une référence dans la table d'identité du script.
const blocAncien = (b) => {
  if (!b || typeof b !== 'object' || !b.name || !b.states || typeof b.states !== 'object') return false;
  const reg = bedrockRegistry(); if (!reg.blocks.has(b.name)) return true;
  const cles = reg.blockStateKeys.get(b.name) || [];
  return Object.keys(b.states).some((k) => !cles.includes(k));
};
const objetConnu = (ed, id) => { if (typeof id !== 'string' || !id) return undefined; const e = equivalents('item', ed, id); return e.status === 'equivalent' ? `${ed}|${id}` : INCONNU; };
const memeObjet = (a, b) => {
  const [ea, ia] = String(a).split('|'), [eb, ib] = String(b).split('|');
  if (ea === eb) return ia === ib;
  return (equivalents('item', ea, ia).targets || []).includes(ib);
};
// Bateaux (contrôle 4) : l'ESSENCE. Java : dans l'identifiant (`spruce_boat`, `bamboo_raft`) ; Bedrock :
// `Variant` 0 chêne … 9 chêne pâle — alias d'objet `boat/N` du Minecraft Wiki, recoupés sur J02 par un
// convertisseur indépendant (UMT : 0-4, 8, 9 identiques). `poplar` et Variant >= 10 : numéro non prouvé, non jugé.
const BOIS_BEDROCK = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'bamboo', 'cherry', 'pale_oak'];
const boisJava = (d) => {
  const id = String(d.id ?? '');
  if (/^minecraft:(chest_)?boat$/.test(id)) return typeof d.Type === 'string' ? d.Type : INCONNU; // forme 1.20.4
  const m = /^minecraft:(.+?)_(chest_)?(boat|raft)$/.exec(id);
  return m ? m[1] : undefined;
};
const BATEAU = { k: 'Variant', j: boisJava, b: (d) => { const v = num(d.Variant); return v !== undefined && BOIS_BEDROCK[v] ? BOIS_BEDROCK[v] : INCONNU; } };
const BATEAUX_JAVA = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak', 'mangrove', 'cherry', 'pale_oak', 'poplar']
  .flatMap((b) => [`minecraft:${b}_boat`, `minecraft:${b}_chest_boat`]).concat(['minecraft:bamboo_raft', 'minecraft:bamboo_chest_raft', 'minecraft:boat', 'minecraft:chest_boat']);
const ENTITY_RULES = [
  [['minecraft:tnt'], [{ k: 'fuse', j: (d) => num(d.fuse ?? d.Fuse), b: (d) => num(d.Fuse) }]],
  [['minecraft:falling_block'], [{ k: 'Time', j: (d) => num(d.Time), b: (d) => num(d.Time) }]],
  [['minecraft:item'], [
    { k: 'Age', j: (d) => num(d.Age ?? 0), b: (d) => num(d.Age ?? 0) },
    { k: 'Item', j: (d) => num(d.Item?.count ?? d.Item?.Count), b: (d) => num(d.Item?.Count) },
    // Contrôle 3 (09/11/2026, audit externe) : l'OBJET lui-même, pas seulement la quantité (3 diamants
    // devenus 3 terres passaient). Table d'identité des objets du script ; nom sans référence : non jugé.
    // Bedrock ancien : la variante est dans la valeur de donnée (`Damage`) ou dans un état ANCIEN du `Block` de la pile
    // (`stone_type: granite`, absent du registre 1.26.40) — le nom seul ne désigne pas l'objet (essai r113 du
    // 09/11/2026 : 91 faux écarts R01). Même critère que la table de gravité 1.11 (« bloc ancien ») : non jugé.
    { k: 'Item', j: (d) => objetConnu('java', d.Item?.id), b: (d) => (num(d.Item?.Damage) || blocAncien(d.Item?.Block) ? INCONNU : objetConnu('bedrock', d.Item?.Name)), eq: memeObjet },
  ]],
  [['minecraft:experience_orb', 'minecraft:xp_orb'], [
    // R123-FP8 : orbe Java fusionnée = `Value` × `Count` (ExperienceOrb : count orbes de value points ; Count absent = 1) ; Bedrock : une valeur totale.
    { k: 'Value', j: (d) => (num(d.Value) === undefined ? undefined : num(d.Value) * (num(d.Count) ?? 1)), b: (d) => num(d['experience value'] ?? d.experience_value) },
    { k: 'Age', j: (d) => num(d.Age), b: (d) => num(d.Age) },
  ]],
  [['minecraft:zombie_villager', 'minecraft:zombie_villager_v2'], [
    { k: 'ConversionTime', j: (d) => (num(d.ConversionTime ?? -1) >= 0 ? 1 : 0), b: (d) => (groupesActifs(d).includes('to_villager') ? 1 : 0) },
    { k: 'Xp', j: (d) => num(d.Xp), b: (d) => num(d.TradeExperience) },
  ]],
  [['minecraft:pillager', 'minecraft:vindicator'], [
    { k: 'PatrolLeader', j: (d) => (num(d.PatrolLeader) ? 1 : 0), b: (d) => (num(d.IsIllagerCaptain) || groupesActifs(d).includes('illager_squad_captain') ? 1 : 0) },
    // Bannière du capitaine : TÊTE Java ↔ PLASTRON Bedrock (Armor[1] ; capitaines natifs relevés,
    // table BDS `slot.armor.chest`). Ailleurs, Bedrock ne la dessine pas.
    { k: 'equipment', j: (d) => (/banner/.test(JSON.stringify(d.equipment?.head ?? (Array.isArray(d.ArmorItems) ? d.ArmorItems[3] : '') ?? '')) ? 1 : 0),
      b: (d) => (Array.isArray(d.Armor) && d.Armor[1]?.Name === 'minecraft:banner' ? 1 : 0) },
  ]],
  // Villageois (et zombie) : expérience d'échange et niveau.
  [['minecraft:villager', 'minecraft:villager_v2'], [
    { k: 'Xp', j: (d) => num(d.Xp), b: (d) => num(d.TradeExperience) },
    { k: 'VillagerData', j: (d) => num(d.VillagerData?.level), b: (d) => (num(d.TradeTier) === undefined ? undefined : num(d.TradeTier) + 1) },
  ]],
];
// ── Lot 2 (08/11/2026) : APPARENCE et ÉTAT des créatures, à l'aller. Ordres = constantes du jeu ;
// chaque ordre Bedrock est cohérent avec les mondes natifs relevés (R01, B02 : colliers rouges 14,
// moutons blancs 0, `Variant` du loup conforme à son groupe `wolf_<nom>`, slimes 1/2/4). Non jugés faute
// de forme Bedrock établie : variantes climatiques vache/cochon/poulet, gènes du panda, pose du porte-armure.
const sansNs = (x) => (x === undefined || x === null ? undefined : String(x).replace(/^minecraft:/, ''));
const plat = (x) => (x === undefined ? undefined : String(x).toLowerCase().replace(/[^a-z0-9]/g, ''));
const CHAT = ['white', 'black', 'red', 'siamese', 'british_shorthair', 'calico', 'persian', 'ragdoll', 'tabby', 'all_black', 'jellie'];
const LOUP = ['pale', 'ashen', 'black', 'chestnut', 'rusty', 'snowy', 'spotted', 'striped', 'woods'];
const GRENOUILLE = ['temperate', 'cold', 'warm'];
const METIER = ['none', 'farmer', 'fisherman', 'shepherd', 'fletcher', 'librarian', 'cartographer', 'cleric', 'armorer', 'weaponsmith', 'toolsmith', 'butcher', 'leatherworker', 'mason', 'nitwit'];
const BIOME_VILLAGEOIS = ['plains', 'desert', 'jungle', 'savanna', 'snow', 'swamp', 'taiga'];
const idx = (table) => (v) => (num(v) === undefined ? undefined : table[num(v)] ?? `bedrock#${v}`);
const bool = (v) => (v === undefined ? undefined : num(v) ? 1 : 0);
const COULEUR = { k: 'Color', j: (d) => num(d.Color), b: (d) => num(d.Color) };
const COLLIER = { k: 'CollarColor', j: (d) => (d.Owner !== undefined || d.owner !== undefined ? num(d.CollarColor ?? 14) : undefined), b: (d) => (num(d.IsTamed) ? num(d.Color) : undefined) };
const ASSIS = { k: 'Sitting', j: (d) => (d.Owner !== undefined || d.owner !== undefined ? bool(d.Sitting ?? 0) : undefined), b: (d) => (num(d.IsTamed) ? bool(d.Sitting ?? 0) : undefined) };
const SELLE = { k: 'Saddle', j: (d) => (d.equipment?.saddle ? 1 : bool(d.Saddle ?? 0)), b: (d) => bool(d.Saddled ?? 0) };
const COFFRE = { k: 'ChestedHorse', j: (d) => bool(d.ChestedHorse ?? 0), b: (d) => bool(d.Chested ?? 0) };
const VARIANTE = { k: 'Variant', j: (d) => num(d.Variant), b: (d) => num(d.Variant) };
// Côté Bedrock, la valeur que le JEU retient (correction A2, 09/11/2026) : le champ s'il est écrit, sinon le
// DERNIER groupe actif `+<nom>` de `definitions` qui la fixe (`minecraft:variant` / `mark_variant` des groupes,
// BDS 1.26.36.1 : axolotl, slime, magma_cube, frog, wolf, villager_v2). Ni champ ni groupe : INCONNU — la valeur
// que BDS relirait à la place n'est pas prouvée hors jeu ; la règle n'est pas jugée (ni perdue, ni conservée).
export const INCONNU = Symbol('valeur-bedrock-non-prouvee');
// Audit r114 (I30) : `+g` ajoute le groupe, `-g` le RETIRE (comme groupesFinaux plus bas, prouvé sur le serveur officiel) ;
// l'ordre du dernier ajout est gardé. Avant : les retraits étaient ignorés (`+axolotl_blue` puis `-axolotl_blue` restait bleu).
const groupesActifs = (d) => {
  const a = [];
  for (const g of defs(d).map(String)) {
    const n = g.slice(1).replace(/^minecraft:/, ''); if (!n) continue;
    const i = a.indexOf(n); if (i >= 0) a.splice(i, 1);
    if (g.startsWith('+')) a.push(n);
  }
  return a;
};
const parGroupe = (table, champ = 'Variant') => (d) => {
  const v = num(d[champ]); if (v !== undefined) return v;
  const g = groupesActifs(d).filter((x) => Object.hasOwn(table, x));
  return g.length ? table[g[g.length - 1]] : INCONNU;
};
const siConnu = (f) => (v) => (v === INCONNU ? INCONNU : f(v));
const nomme = (liste, suffixe = '', prefixe = '') => Object.fromEntries(liste.map((n, i) => [`${prefixe}${n}${suffixe}`, i]));
// Axolotl (correction A1) : Bedrock 0 lucy, 1 cyan, 2 gold, 3 wild, 4 blue (axolotl.json) ;
// Java 0 lucy, 1 wild, 2 gold, 3 cyan, 4 blue (Axolotl.Variant). Valeur Bedrock rendue en numéro Java.
const AXOLOTL_B = { axolotl_lucy: 0, axolotl_cyan: 1, axolotl_gold: 2, axolotl_wild: 3, axolotl_blue: 4 };
const AXOLOTL_B_EN_J = [0, 3, 2, 1, 4];
const AXOLOTL = { k: 'Variant', j: (d) => num(d.Variant), b: (d) => siConnu((v) => AXOLOTL_B_EN_J[v] ?? `bedrock#${v}`)(parGroupe(AXOLOTL_B)(d)) };
const TAILLE_B = { slime_large: 4, slime_medium: 2, slime_small: 1 };
const LOT2 = [
  [['minecraft:sheep'], [COULEUR, { k: 'Sheared', j: (d) => bool(d.Sheared ?? 0), b: (d) => bool(d.Sheared ?? 0) }]],
  [['minecraft:wolf'], [COLLIER, ASSIS, { k: 'variant', j: (d) => sansNs(d.variant), b: (d) => siConnu(idx(LOUP))(parGroupe(nomme(LOUP, '', 'wolf_'))(d)) }]],
  [['minecraft:cat'], [COLLIER, ASSIS, { k: 'variant', j: (d) => sansNs(d.variant), b: (d) => idx(CHAT)(d.Variant) }]],
  [['minecraft:parrot'], [ASSIS, VARIANTE]],
  [['minecraft:axolotl'], [AXOLOTL]],
  [['minecraft:llama', 'minecraft:trader_llama'], [VARIANTE, { k: 'Strength', j: (d) => num(d.Strength), b: (d) => num(d.Strength) }, COFFRE]],
  [['minecraft:horse'], [{ k: 'Variant', j: (d) => num(d.Variant), b: (d) => (num(d.Variant) === undefined ? undefined : num(d.Variant) + 256 * (num(d.MarkVariant) ?? 0)) }, SELLE]],
  [['minecraft:donkey', 'minecraft:mule'], [COFFRE, SELLE]],
  [['minecraft:camel', 'minecraft:skeleton_horse', 'minecraft:zombie_horse', 'minecraft:pig', 'minecraft:strider'], [SELLE]],
  [['minecraft:rabbit'], [{ k: 'RabbitType', j: (d) => (num(d.RabbitType) === 99 ? undefined : num(d.RabbitType)), b: (d) => num(d.Variant) }]],
  [['minecraft:mooshroom'], [{ k: 'Type', j: (d) => sansNs(d.Type), b: (d) => idx(['red', 'brown'])(d.Variant) }]],
  [['minecraft:fox'], [{ k: 'Type', j: (d) => sansNs(d.Type), b: (d) => idx(['red', 'snow'])(d.Variant) }]],
  [['minecraft:frog'], [{ k: 'variant', j: (d) => sansNs(d.variant), b: (d) => siConnu(idx(GRENOUILLE))(parGroupe(nomme(GRENOUILLE, '_frog'))(d)) }]],
  [['minecraft:slime', 'minecraft:magma_cube'], [{ k: 'Size', j: (d) => num(d.Size), b: (d) => siConnu((v) => v - 1)(parGroupe(TAILLE_B)(d)) }]],
  // Poisson tropical : Java = forme | motif<<8 | couleur<<16 | couleur du motif<<24.
  [['minecraft:tropical_fish', 'minecraft:tropicalfish'], [{ k: 'Variant', j: (d) => (num(d.Variant) === undefined ? undefined : num(d.Variant) >>> 0), b: (d) => (num(d.Variant) === undefined ? undefined : ((num(d.Variant) & 255) | ((num(d.MarkVariant) ?? 0) << 8) | ((num(d.Color) ?? 0) << 16) | ((num(d.Color2) ?? 0) << 24)) >>> 0) }]],
  [['minecraft:painting'], [{ k: 'variant', j: (d) => plat(sansNs(d.variant ?? d.Motive)), b: (d) => plat(d.Motif) },
    { k: 'Direction', j: (d) => num(d.facing ?? d.Facing), b: (d) => num(d.Direction) }]], // R126-T3 : 0 sud, 1 ouest, 2 nord, 3 est des deux côtés (GeyserMC PaintingEntity)
];
// Villageois : métier et biome d'origine (le niveau est déjà jugé plus haut).
const METIER_REGLES = [
  // `Variant` = métier ; un groupe de métier de `definitions` qui le contredit (R01 : `+cartographer`
  // puis `+unskilled`, Variant 0) rend le métier ambigu : non jugé (vérification du 09/11/2026).
  { k: 'VillagerData', j: (d) => sansNs(d.VillagerData?.profession), b: (d) => { const v = siConnu(idx(METIER))(parGroupe({ ...nomme(METIER), unskilled: 0 })(d)); const g = groupesActifs(d).filter((x) => METIER.includes(x) && x !== 'none'); return v !== INCONNU && g.length && !g.includes(v) ? INCONNU : v; } },
  { k: 'VillagerData', j: (d) => sansNs(d.VillagerData?.type), b: (d) => siConnu(idx(BIOME_VILLAGEOIS))(parGroupe(nomme(BIOME_VILLAGEOIS, '_villager'), 'MarkVariant')(d)) },
];
for (const [ids, regles] of LOT2) ENTITY_RULES.push([ids, regles]);
ENTITY_RULES.push([BATEAUX_JAVA, [BATEAU]]);
for (const [names, regles] of ENTITY_RULES) if (names.includes('minecraft:villager')) regles.push(...METIER_REGLES);
// Table des échanges FUTURS (révision 1.12) — Java → Bedrock seulement. Bedrock écrit `TradeTablePath`
// dès qu'un villageois a des offres (B02, R01 natifs : présent ssi `Offers`) ; c'est la table d'où
// viennent les échanges débloqués aux niveaux suivants. Chemins = `minecraft:economy_trade_table` des
// groupes de métier de villager_v2.json (BDS 1.26.36.1). Jugée par COHÉRENCE avec le métier que porte
// la sortie elle-même : un métier faux reste compté une seule fois (VillagerData). Table absente ou métier
// inconnu : non jugé.
const TABLE_METIER = { farmer: 'farmer', fisherman: 'fisherman', shepherd: 'shepherd', fletcher: 'fletcher', librarian: 'librarian', cartographer: 'cartographer', cleric: 'cleric', armorer: 'armorer', weaponsmith: 'weapon_smith', toolsmith: 'tool_smith', butcher: 'butcher', leatherworker: 'leather_worker', mason: 'stone_mason' };
// (R128-46, audit n° 5, N3) Une table étrangère au métier n'est pas un défaut des échanges FUTURS : au chargement, le jeu corrige le chemin et REMPLACE toutes les
// offres (BDS 1.26.70.3 : armurier d'UMT avec la table du forgeron d'armes, 2 offres → 9 autres ; mêmes offres avec le bon chemin : gardées). Jugé par `trades`.
export const tableEchanges = (d) => {
    if (typeof d.TradeTablePath !== 'string' || !d.TradeTablePath) return INCONNU;
    const m = METIER_REGLES[0].b(d);
    if (m === INCONNU || m === undefined || !TABLE_METIER[m]) return INCONNU;
    return d.TradeTablePath === `trading/economy_trades/${TABLE_METIER[m]}_trades.json` ? 'coherente' : 'incoherente';
};
// Villageois zombie (révision 1.12, audit 09/11/2026) : en Bedrock son métier est porté par ses GROUPES
// (zombie_villager_v2.json : farmer … nitwit, unskilled) ; `Variant` n'est pas fiable (R01 natif :
// `Variant` 0 avec `+cleric`, `+fisherman`, `+nitwit`, `+shepherd`). Métier lu dans les groupes seuls ;
// sans groupe, inconnu. Biome : comme le villageois (champ, sinon groupe `<biome>_villager`).
// Niveau et échanges d'un zombie Bedrock : aucun monde natif ne les porte (TradeTier 0, pas d'Offers) —
// non jugés.
const METIER_ZOMBIE = [
  { k: 'VillagerData', j: (d) => sansNs(d.VillagerData?.profession), b: (d) => { const g = groupesActifs(d).filter((x) => x === 'unskilled' || (METIER.includes(x) && x !== 'none')); return g.length ? (g[g.length - 1] === 'unskilled' ? 'none' : g[g.length - 1]) : INCONNU; } },
  METIER_REGLES[1],
];
for (const [names, regles] of ENTITY_RULES) if (names.includes('minecraft:zombie_villager')) regles.push(...METIER_ZOMBIE);

// Animaux : bébé (Age < 0 ↔ Age) et délai de reproduction (Age > 0 ↔ BreedCooldown), amoureux.
const NOT_AGEABLE = new Set(['minecraft:item', 'minecraft:experience_orb', 'minecraft:xp_orb', 'minecraft:tnt', 'minecraft:falling_block']);
const ANIMAL = [
  // Java n'écrit pas `Age` 0 (adulte prêt) : absent = 0.
  // R123-FP7 : têtard — Java compte vers le HAUT de 0 à 24 000 (devient grenouille) ; Bedrock est un bébé permanent (tadpole.json : minecraft:is_baby,
  // ageable 1200 s = 24 000 ticks) dont l'âge décompte depuis −24 000 : âge Bedrock = âge Java − 24 000 (avant : comparés tels quels).
  { k: 'Age', j: (d) => (d.id === 'minecraft:tadpole' ? num(d.Age ?? 0) - 24000 : num(d.Age ?? 0)), b: (d) => (num(d.Age) < 0 ? num(d.Age) : num(d.BreedCooldown ?? 0)) },
  { k: 'InLove', j: (d) => num(d.InLove ?? 0), b: (d) => num(d.InLove ?? 0) },
  // R125-D1 (audit indépendant, 21/12) : âge bloqué — Java `AgeLocked` ↔ Bedrock `GrowthPaused` (clé native des animaux, cles-natives-par-type) ; absent = 0
  // des deux côtés. Avant : `AgeLocked` dans JAVA_ONLY, jugé au seul retour.
  { k: 'AgeLocked', j: (d) => (num(d.AgeLocked ?? 0) ? 1 : 0), b: (d) => (num(d.GrowthPaused ?? 0) ? 1 : 0) },
];
// Champs Java sans aucun équivalent Bedrock (moteur : ENTITY_JAVA_ONLY_KEYS) : ils ne peuvent
// être jugés qu'au retour ; listés à part, pas comme « non comparés ».
const JAVA_ONLY = new Set(['NoAI', 'Silent', 'NoGravity', 'Glowing', 'HasVisualFire', 'CanPickUpLoot', 'LeftHanded', 'FallFlying', 'AbsorptionAmount', 'ForcedAge']); // (R125-D1) AgeLocked et sound_variant ont un porteur Bedrock : règles ANIMAL et SON
// Effets actifs (contrôle 5, 09/11/2026) : NATURE, puissance et durée de chaque effet — avant, les seules
// durées triées (un poison devenu vitesse passait). Numéros Bedrock = ceux que le moteur écrit (preuve BDS,
// tools/reference/bedrock-effect-ids.v1.json). Effets sans équivalent dans l'autre édition (luck, glowing…,
// fatal_poison) mis à part ; un numéro Bedrock inconnu rend la règle non jugée.
const EFFETS = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../reference/bedrock-effect-ids.v1.json', import.meta.url)), 'utf8'));
const EFFET_PAR_NUMERO = Object.fromEntries(Object.entries(EFFETS.ids).map(([n, i]) => [i, n]));
const SANS_EQUIVALENT = new Set([...EFFETS.bedrock_only, ...EFFETS.java_only]);
// R115-02 : effet par effet — un effet inconnu n'efface plus les autres (avant : un seul numéro inconnu rendait toute la liste « non jugée », et un
// amplificateur changé sur un effet connu passait inaperçu). R115-07 : `Ambient` et `ShowParticles` sont relevés ; leur équivalence entre éditions n'est
// pas mesurée : un écart est COMPTÉ non jugé, jamais ignoré. (Effets sans équivalent dans l'autre édition : mis à part, comme avant.)
const effetsDe = (ed, d) => {
  // Java 26.3 ne lit que `active_effects` (LivingEntity.readAdditionalSaveData, jar) ; les mondes Java sont lus APRÈS le DataFixer : une liste `ActiveEffects`
  // encore là (sortie qui l'écrit dans un chunk déjà à la version courante) est ignorée par le jeu — ses effets sont perdus, pas « de forme inconnue ».
  const l = ed === 'java' ? d.active_effects : d.ActiveEffects; const o = { connus: new Map(), inconnus: 0, vides: !Array.isArray(l) };
  for (const x of Array.isArray(l) ? l : []) {
    const b = ed === 'java' ? null : EFFET_PAR_NUMERO[num(x?.Id)], n = ed === 'java' ? (typeof x?.id === 'string' ? x.id.replace(/^minecraft:/, '') : undefined) : b && (EFFETS.bedrock_to_java_name[b] ?? b);
    if (!n) { o.inconnus++; continue; } // ancien format numérique Java, numéro Bedrock hors de la table prouvée
    if (SANS_EQUIVALENT.has(n) || (b && SANS_EQUIVALENT.has(b))) continue;
    o.connus.set(n, ed === 'java' ? { v: `${num(x.amplifier ?? 0)}:${num(x.duration ?? 0)}`, ambient: num(x.ambient ?? 0), particules: num(x.show_particles ?? 1) } : { v: `${num(x.Amplifier ?? 0)}:${num(x.Duration ?? 0)}`, ambient: num(x.Ambient), particules: num(x.ShowParticles) });
  }
  return o;
};
export const comparerEffets = (S, T, edS, edT) => {
  const a = effetsDe(edS, S), b = effetsDe(edT, T), txt = (o) => [...o.connus].map(([n, x]) => `${n}:${x.v}`).sort(); const inconnus = [];
  // (R122f, 20/12/2026) porte-armure invisible : Java le porte par le drapeau `Invisible` (seul type qui l'enregistre), Bedrock n'a pas ce drapeau et
  // ne le rend invisible que par l'EFFET d'invisibilité permanent (-1) sans particules. Cet effet, côté Bedrock, ÉQUIVAUT au drapeau Java : il n'est
  // ni « en plus » (J → B) ni « perdu » (B → J) quand l'autre côté porte `Invisible` 1. Tout autre effet d'invisibilité reste comparé.
  const invisibleDrapeau = (o, d, ed) => ed === 'bedrock' && o.connus.get('invisibility')?.v === '0:-1' && !o.connus.get('invisibility').particules;
  const drapeauJava = (d) => num(d?.Invisible) === 1;
  // (R128-81) porte-armure Java invisible, sans effet : la sortie Bedrock ne porte ni l'effet ni `IsInvisible` = il devient visible (perdu) ; `IsInvisible`
  // seul (effet sur ce type non mesuré) : non jugé
  const drapeau = edS === 'java' && drapeauJava(S) && S.id === 'minecraft:armor_stand' && !a.connus.has('invisibility') ? (invisibleDrapeau(b, T, edT) ? 'garde' : [...b.connus.keys()].includes('invisibility') || b.inconnus || num(T?.IsInvisible) === 1 ? 'inconnu' : 'perdu') : null;
  if (drapeau === 'inconnu') inconnus.push('Invisible');
  if (edS === 'java' && drapeauJava(S) && invisibleDrapeau(b, T, edT) && !a.connus.has('invisibility')) b.connus.delete('invisibility');
  if (edS === 'bedrock' && invisibleDrapeau(a, S, edS) && drapeauJava(T) && !b.connus.has('invisibility')) a.connus.delete('invisibility');
  for (const [o, q] of [[a, 'source'], [b, 'sortie']]) for (let i = 1; i <= o.inconnus; i++) inconnus.push(`active_effects:${q}#${i}`);
  for (const [n, x] of a.connus) { const y = b.connus.get(n); if (y) for (const [k, defaut] of [['ambient', 0], ['particules', 1]]) if ((x[k] ?? defaut) !== (y[k] ?? defaut)) inconnus.push(`active_effects:${n}.${k}`); }
  const visible = drapeau === 'garde' || drapeau === 'perdu' ? [{ k: 'Invisible', sv: 1, tv: drapeau === 'garde' ? 1 : undefined, ok: drapeau === 'garde' }] : [];
  if (!a.connus.size && !b.connus.size) return inconnus.length || visible.length ? { checks: visible, inconnus } : null;
  // un effet CONNU de la source a un numéro connu : absent des effets lus de la sortie, il est perdu, quoi que soient les inconnus ; un effet en plus n'est
  // certain que si la source est entièrement lue
  const perdus = [...a.connus].filter(([n, x]) => b.connus.get(n)?.v !== x.v), plus = [...b.connus.keys()].filter((n) => !a.connus.has(n));
  if (plus.length && a.inconnus) inconnus.push(...plus.map((n) => `active_effects:${n} en plus`));
  return { checks: [...visible, { k: 'active_effects', sv: txt(a), tv: b.vides ? undefined : txt(b), ok: !perdus.length && !(plus.length && !a.inconnus) }], inconnus };
};
// Bébé / apprivoisé quand la source NE l'est PAS (contrôle 7) : l'état vrai est déjà jugé par les aspects
// `baby` / `tamed` ; ici, un adulte devenu bébé ou un animal sauvage devenu apprivoisé. Java : absent = faux
// (le jeu n'écrit `Age` < 0, `IsBaby`, `Owner`, `Tame` que pour l'état vrai). Bedrock : champ absent = non prouvé.
const vivant = (d) => d.Health !== undefined || Array.isArray(d.attributes) || Array.isArray(d.Attributes);
const BEBE = { k: 'IsBaby', siSource: (v) => v === 0,
  j: (d) => (!vivant(d) ? INCONNU : d.id === 'minecraft:tadpole' ? 1 /* (R123-FP7) têtard : stade juvénile, bébé en Bedrock */ : typeof d.id === 'string' && !JAVA_LIT_ISBABY.has(d.id) ? (num(d.Age) < 0 ? 1 : 0)
    : (num(d.Age) < 0 || num(d.IsBaby) ? 1 : 0)),
  // MCCB 2026-12 (B-2) : champ absent → groupe actif `…baby` / `…adult` (groupes du serveur officiel : cow_baby/cow_adult,
  // villager_v2 baby/adult…) ; ni champ ni groupe : non prouvé.
  b: (d) => { if (!vivant(d)) return INCONNU; if (d.IsBaby !== undefined) return bool(d.IsBaby); const g = [...groupesFinaux(d)]; if (g.some((x) => /(^|[_:])baby$/.test(x))) return 1; if (g.some((x) => /(^|_)adult$/.test(x))) return 0; return INCONNU; } };
const APPRIVOISE = { k: 'Tame', siSource: (v) => v === 0,
  j: (d) => (d.Owner !== undefined || d.owner !== undefined || num(d.Tame) === 1 ? 1 : 0),
  b: (d) => { if (d.IsTamed !== undefined) return bool(d.IsTamed); const g = [...groupesFinaux(d)]; if (g.some((x) => /_tamed?$/.test(x))) return 1; if (g.some((x) => /_wild$/.test(x))) return 0; return INCONNU; } };
// Cheval squelette et cheval zombie exclus : Bedrock les déclare apprivoisés PAR DÉFINITION
// (`minecraft:is_tamed` dans les composants de base, skeleton_horse.json / zombie_horse.json, BDS 1.26.36.1) —
// un Java non apprivoisé ne peut pas s'y écrire autrement (vérifié le 09/11/2026 : WorldSwitch c26 J02).
const ESPECES_APPRIVOISABLES = new Set(['minecraft:wolf', 'minecraft:cat', 'minecraft:parrot', 'minecraft:nautilus', 'minecraft:zombie_nautilus',
  'minecraft:horse', 'minecraft:donkey', 'minecraft:mule', 'minecraft:llama', 'minecraft:trader_llama']);
// (R128-38) dromadaire : même composant permanent `minecraft:is_tamed` (BDS 1.26.70.3) — retiré des espèces apprivoisables.
const APPRIVOISES_PAR_DEFINITION = new Set(['minecraft:skeleton_horse', 'minecraft:zombie_horse', 'minecraft:camel', 'minecraft:camel_husk']);
// ── MCCB 2026-12 (audit du 05/12/2026, constats A-9, A-10) : champs comparés pour toute entité concernée.
const REFS_BDS = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/bedrock-bds-refs.v1.json', import.meta.url)), 'utf8'));
// Groupes Bedrock actifs, dans l'ordre : `+g` l'ajoute, `-g` le retire (serveur officiel : creeper chargé =
// `+minecraft:charged_creeper`, vérifié le 05/12/2026 par `event … minecraft:become_charged` sur BDS 1.26.66.1).
const groupesFinaux = (d) => { const a = new Set(); for (const g of defs(d).map(String)) { if (g.startsWith('+')) a.add(g.slice(1)); else if (g.startsWith('-')) a.delete(g.slice(1)); } return a; };
const MOBS_JAVA = new Set(Object.keys(VIE_MAX_JAVA_TABLE).filter((id) => id !== 'minecraft:armor_stand' && id !== 'minecraft:player'));
const attributJava = (d, id) => { const a = (Array.isArray(d.attributes) ? d.attributes : []).find((x) => sansNs(x?.id) === id); return a ? num(a.base) : undefined; };
const attributBedrock = (d, nom) => { const a = (Array.isArray(d.Attributes) ? d.Attributes : []).find((x) => x?.Name === nom); return a ? num(a.Base ?? a.Current) : undefined; };
const tagsTries = (d) => (Array.isArray(d.Tags) && d.Tags.length ? d.Tags.map(String).sort() : undefined);
const COMMON_ENTITY = [
  // Mission 13/12 (N02) : `vide` = ce que vaut l'ABSENCE à la source (liste vide : codec des deux éditions) — un effet ajouté se voit
  { k: 'active_effects', comparer: comparerEffets },
  // Invulnérable (Java `Invulnerable` ↔ Bedrock `Invulnerable`).
  { k: 'Invulnerable', j: (d) => bool(d.Invulnerable ?? 0), b: (d) => bool(d.Invulnerable ?? 0), defaut: 0 },
  // Étiquettes des commandes (`Tags` dans les deux éditions).
  { k: 'Tags', j: tagsTries, b: tagsTries, vide: [] },
  // `CustomNameVisible` n'est PAS comparé : tout mob Bedrock natif nommé porte 1 (B02, R01 : 6 sur 6), un mob Java nommé
  // porte 0 — la correspondance des deux réglages n'est pas établie (contrôle des faux écarts du 05/12/2026).
  // Attachée à une laisse (Java `leash` ; Bedrock `LeasherID` ≠ -1).
  { k: 'leash', j: (d) => (d.leash !== undefined || d.Leash !== undefined ? 1 : 0), b: (d) => (d.LeasherID !== undefined && String(d.LeasherID) !== '-1' ? 1 : 0), defaut: 0 },
];
// Disparition : une créature (mob) persistante doit le rester (Java `PersistenceRequired` ↔ Bedrock `Persistent`).
// R125-FN2 (réaudit R124, FN-2 / FP-21 / G-2) : la persistance comparée est la persistance EFFECTIVE, celle qui décide si le jeu retire la créature quand le
// joueur s'éloigne — pas le drapeau brut. Java (jar 26.3, docs/reference/java-persistance-26.3-r125.txt) : `Mob.checkDespawn` ne retire rien si
// `persistenceRequired`, en laisse, ou si `removeWhenFarAway` rend faux — constant pour `Animal`, `AbstractGolem`, `Allay`, `Warden`, conditionnel pour les
// surcharges ci-dessous. Bedrock (BDS 1.26.70, docs/reference/bedrock-despawn-1.26.70-r125.txt) : `Persistent`, ou aucun `minecraft:despawn` actif (permanent
// ou dans un groupe actif), ou un groupe `minecraft:persistent` actif. Avant : un mouton Java (jamais retiré) écrit `Persistent 0` en Bedrock (retiré) passait.
const JAVA_JAMAIS_RETIRES = new Set(['armadillo', 'bee', 'camel', 'cow', 'mooshroom', 'donkey', 'horse', 'llama', 'mule', 'skeleton_horse', 'fox', 'frog', 'goat',
  'happy_ghast', 'panda', 'parrot', 'pig', 'polar_bear', 'rabbit', 'sheep', 'sniffer', 'strider', 'turtle', 'wolf', 'allay', 'iron_golem', 'snow_golem', 'copper_golem',
  'shulker', 'warden'].map((n) => `minecraft:${n}`));
const JAVA_POISSONS = new Set(['axolotl', 'cod', 'salmon', 'pufferfish', 'tropical_fish', 'tadpole'].map((n) => `minecraft:${n}`));
const JAVA_PILLARDS = new Set(['pillager', 'vindicator', 'evoker', 'illusioner', 'ravager', 'witch'].map((n) => `minecraft:${n}`));
const present = (v) => v !== undefined && v !== null;
export function persistanceJava(d, idSujet = undefined, passager = false) {
  const brut = typeof d.id === 'string' ? d.id : idSujet; const id = typeof brut === 'string' ? (brut.includes(':') ? brut : `minecraft:${brut}`) : undefined;
  if (bool(d.PersistenceRequired) === 1) return 'drapeau';
  if (present(d.leash) || present(d.Leash)) return 'etat';
  // (R125-FN2b, reconversion c40 : zombie monté sur un cochon, J02) `Mob.requiresCustomPersistence` = isPassenger || isLeashed (jar 26.3,
  // docs/reference/java-persistance-26.3-r125.txt) : un PASSAGER n'est jamais retiré. Le passager est une relation (le `Passengers` du véhicule),
  // pas une clé de l'entité : fourni par l'appelant (families/entity.mjs). Avant : zombie passager Java → `Persistent 1` compté majeur.
  if (passager) return 'passager';
  if (!id) return INCONNU;
  if (JAVA_JAMAIS_RETIRES.has(id)) return 'type';
  if (id === 'minecraft:chicken') return bool(d.IsChickenJockey) === 1 ? 'non' : 'type';
  if (id === 'minecraft:cat' || id === 'minecraft:nautilus' || id === 'minecraft:zombie_nautilus') return present(d.Owner) ? 'etat' : 'non'; // apprivoisé
  if (id === 'minecraft:ocelot') return bool(d.Trusting) === 1 ? 'etat' : 'non';
  if (JAVA_POISSONS.has(id)) return bool(d.FromBucket) === 1 || present(d.CustomName) ? 'etat' : 'non';
  if (id === 'minecraft:zombie_villager') return num(d.Xp) > 0 || num(d.ConversionTime ?? -1) > -1 ? 'etat' : 'non';
  if (id === 'minecraft:enderman') return present(d.carriedBlockState) ? 'etat' : 'non';
  if (id === 'minecraft:sulfur_cube') return bool(d.FromBucket) === 1 || present(d.equipment?.body) ? 'etat' : 'non';
  if (JAVA_PILLARDS.has(id)) return present(d.RaidId) ? 'etat' : 'non'; // Raider : jamais retiré pendant son raid
  return 'non';
}
const BEDROCK_DESPAWN_PERMANENT = new Set(['armadillo', 'axolotl', 'bat', 'blaze', 'bogged', 'camel', 'camel_husk', 'cat', 'cave_spider', 'chicken', 'cow', 'creaking', 'creeper',
  'dolphin', 'donkey', 'drowned', 'enderman', 'endermite', 'cod', 'fox', 'frog', 'frostbite', 'ghast', 'glow_squid', 'goat', 'guardian', 'happy_ghast', 'hoglin', 'horse', 'husk', 'llama',
  'magma_cube', 'mooshroom', 'mule', 'nautilus', 'ocelot', 'panda', 'parched', 'parrot', 'phantom', 'pig', 'piglin', 'piglin_brute', 'pillager', 'polar_bear', 'pufferfish',
  'rabbit', 'ravager', 'salmon', 'sheep', 'silverfish', 'skeleton', 'skeleton_horse', 'slime', 'spider', 'squid', 'stray', 'strider', 'sulfur_cube', 'tadpole', 'tropicalfish',
  'turtle', 'vex', 'witch', 'wither_skeleton', 'wolf', 'zoglin', 'zombie', 'zombie_horse', 'zombie_nautilus', 'zombie_pigman', 'zombie_villager', 'zombie_villager_v2'].map((n) => `minecraft:${n}`));
const BEDROCK_GROUPES_DESPAWN = { 'minecraft:evocation_illager': ['minecraft:raid_despawn'], 'minecraft:vindicator': ['minecraft:raid_despawn'] };
const BEDROCK_GROUPES_PERSISTANTS = ['minecraft:raid_persistence', 'minecraft:llama_persistence'];
const groupeActif = (defs, g) => { let a = false; for (const x of defs) { if (x === `+${g}`) a = true; else if (x === `-${g}`) a = false; } return a; };
export function persistanceBedrock(d, idSujet = undefined) {
  const id = typeof d.identifier === 'string' ? d.identifier : idSujet;
  if (bool(d.Persistent) === 1) return 'drapeau';
  if (!id) return INCONNU;
  const defs = Array.isArray(d.definitions) ? d.definitions.map(String) : [];
  if (BEDROCK_GROUPES_PERSISTANTS.some((g) => groupeActif(defs, g))) return 'etat';
  if (BEDROCK_DESPAWN_PERMANENT.has(id)) return 'non';
  if (BEDROCK_GROUPES_DESPAWN[id]) return BEDROCK_GROUPES_DESPAWN[id].some((g) => groupeActif(defs, g)) ? 'non' : 'type';
  return 'type'; // aucun minecraft:despawn dans sa définition (allay, abeille, golems, renifleur, gardien…)
}
// Valeurs : 'drapeau' (persistant par son drapeau), 'etat' (laisse, apprivoisé, seau, raid…), 'type' (le jeu ne retire jamais ce type),
// 'passager' (Java : monté sur un véhicule), 'non' (retirable).
// Égalité : même retirabilité. Une source RETIRABLE dont la cible est persistante PAR SON TYPE n'est pas un écart (aucun convertisseur ne peut la rendre
// retirable : mouton Bedrock apparu naturellement → mouton Java) ; persistante par drapeau alors que le type restait retirable (hoglin Java → `Persistent 1`)
// en est un, comme une créature persistante devenue retirable (la vraie perte : elle peut disparaître). Une cible Java persistante parce que PASSAGÈRE ne
// l'est pas non plus (la monture est gardée : le convertisseur ne peut la rendre retirable qu'en la démontant).
const persistanceEq = (sv, tv) => ((sv === 'non') === (tv === 'non') ? true : sv === 'non' && (tv === 'type' || tv === 'passager'));
const REGLE_PERSISTANCE = { k: 'PersistenceRequired', j: persistanceJava, b: persistanceBedrock, defaut: 'non', eq: persistanceEq };
// identifiant du SUJET en secours quand la donnée n'en porte pas (source : srcIds[0] ; cible : son équivalent, srcIds[1])
// (R125-FN2b) `passagerJava` : le sujet est passager du côté JAVA (source J→B, sortie B→J)
const persistancePour = (ed, ids, passagerJava = false) => { const [s, t = s] = ids; const [idJ, idB] = ed === 'java' ? [s, t] : [t, s]; return { ...REGLE_PERSISTANCE, j: (d) => persistanceJava(d, idJ, passagerJava), b: (d) => persistanceBedrock(d, idB) }; };
// Marchand ambulant et lama de marchand : départ réglé par leur propre minuteur dans les deux éditions (Java `DespawnDelay`, Bedrock filtre
// `wandering_trader_despawning` / groupe `llama_persistence`) — la persistance par la distance n'est pas leur règle : non comparée.
const PERSISTANCE_MINUTEUR_PROPRE = new Set(['minecraft:wandering_trader', 'minecraft:trader_llama']);
// Montures : vitesse, saut et vie maximale propres à chaque animal (Java attributs ↔ Bedrock Attributes).
// (R128-64) attribut RÉGLÉ d'une autre espèce (cochon ralenti par `/attribute`…), quand Bedrock a le même : base différente du défaut Java de l'espèce. Mis à part : ce
// que le jeu règle lui-même — taille des slimes et cubes (jugée par `Size`), bébés, montures (`monture`). Attribut absent de la sortie = valeur de l'espèce : perdu.
const ATTR_ESPECES = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-attributs-defaut-26.3.v1.json', import.meta.url)), 'utf8')).especes;
// (R128-65) SORTIE Java sans l'attribut : le jeu prend la valeur de l'espèce (avant : « perdu » même quand la source avait exactement cette valeur — ânes, chameau).
const attributSortie = (id, a) => (d) => attributJava(d, a) ?? ATTR_ESPECES[id]?.[`minecraft:${a}`];
const monture = (id) => [['movement_speed', 'minecraft:movement'], ['jump_strength', 'minecraft:horse.jump_strength']].map(([a, nom]) => ({ k: 'attributes', vitesse: a === 'movement_speed', j: (d) => attributJava(d, a), jT: attributSortie(id, a), b: (d) => attributBedrock(d, nom), tol: 1e-4 }));
const ATTR_COMMUNS = { movement_speed: 'minecraft:movement', attack_damage: 'minecraft:attack_damage', follow_range: 'minecraft:follow_range', knockback_resistance: 'minecraft:knockback_resistance' };
const attributsRegles = (id) => Object.entries(ATTR_COMMUNS).map(([a, nom]) => ({ k: 'attributes', vitesse: a === 'movement_speed', sens: 'java', tol: 1e-4, b: (d) => attributBedrock(d, nom),
  j: (d) => { const v = attributJava(d, a), def = ATTR_ESPECES[id]?.[`minecraft:${a}`]; return v === undefined || def === undefined || num(d.Age) < 0 || num(d.IsBaby) || Math.abs(v - def) <= 1e-4 ? undefined : v; } }));
const ATTRIBUTS_DU_JEU = /^minecraft:(slime|magma_cube|sulfur_cube|horse|donkey|mule|camel|camel_husk|skeleton_horse|zombie_horse|llama|trader_llama)$/;
// R122e-B8 : la vitesse d'un lama (et du lama de marchand) est FIXÉE PAR L'ESPÈCE dans chaque édition, avec deux valeurs différentes — Java 0,175
// (serveur 26.3 : 6 lamas invoqués, apparition comprise, tous à 0,17499999701976776 ; absente = celle de l'espèce) ; Bedrock 0,25 (llama.json et
// trader_llama.json, BDS 1.26.66.1 : composant permanent minecraft:movement {value: 0.25}). Les deux constantes se correspondent ; toute autre valeur
// reste comparée telle quelle (vitesse personnalisée perdue = écart).
const VITESSE_LAMA = { j: 0.175, b: 0.25 };
// Équivalence PAR ESPÈCE (décision de l'utilisateur) : la copie BRUTE d'une vitesse d'espèce (0,175 → 0,175 vers Bedrock, 0,25 → 0,25 vers Java) donne un
// lama plus lent ou plus rapide que son espèce dans l'autre édition — refusée ; deux autres valeurs égales (vitesse personnalisée gardée) restent égales.
// (R122e-B8 ter, vérificateur indépendant) la SOURCE décide selon le sens : vitesse d'espèce de la source → vitesse d'espèce de la cible ;
// toute autre valeur (personnalisée, même 0,25 en Java ou 0,175 en Bedrock) → recopiée telle quelle.
const presDe = (v, c) => Math.abs(v - c) <= 1e-4;
const vitesseLamaEq = (sv, tv, depuisJava) => { const [espS, espT] = depuisJava ? [VITESSE_LAMA.j, VITESSE_LAMA.b] : [VITESSE_LAMA.b, VITESSE_LAMA.j]; return presDe(sv, espS) ? presDe(tv, espT) : same(sv, tv, 1e-4); };
// `jT` : lecture du côté Java quand il est la SORTIE — attribut absent = vitesse de l'espèce (mesuré) ; une source Java sans attribut reste non jugée.
const MONTURE_LAMA = [{ k: 'attributes', vitesse: true, j: (d) => attributJava(d, 'movement_speed'), jT: (d) => attributJava(d, 'movement_speed') ?? VITESSE_LAMA.j, b: (d) => attributBedrock(d, 'minecraft:movement'), tol: 1e-4, eq: vitesseLamaEq }, monture('minecraft:llama')[1]];
// R122e-B4 : un villageois ne disparaît JAMAIS, dans les deux éditions — Java : Villager.removeWhenFarAway rend faux (jar 26.3) ; Bedrock :
// villager_v2.json (BDS 1.26.66.1) porte le composant permanent minecraft:persistent et aucun minecraft:despawn. Le drapeau de persistance y est sans effet.
const PERSISTANTS_PAR_ESPECE = new Set(['minecraft:villager', 'minecraft:villager_v2']);
const ARCHETYPES = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-archetypes-cube-soufre-26.3.v1.json', import.meta.url)), 'utf8')).archetypes;
const NOMS_ARCHETYPES = new Set(Object.values(ARCHETYPES));
const archetypeB = (d) => { if (!Array.isArray(d.definitions)) return INCONNU; const g = groupesActifs(d).filter((x) => NOMS_ARCHETYPES.has(x.replace(/^sulfur_cube_/, ''))).at(-1)?.slice(12) ?? 'none', p = String(d.properties?.['minecraft:sulfur_cube_archetype'] ?? 'none'); return g === p ? g : `${p} (groupe ${g})`; };
// Gènes du panda : allèle Bedrock → gène (serveur officiel, panda.json `minecraft:genetics`) : 0 lazy, 1 worried,
// 2 playful, 3 aggressive, 4–7 weak, 8–9 brown, autres normal.
const GENE = (a) => { const n = num(a); if (n === undefined) return undefined; return n === 0 ? 'lazy' : n === 1 ? 'worried' : n === 2 ? 'playful' : n === 3 ? 'aggressive' : n <= 7 ? 'weak' : n <= 9 ? 'brown' : 'normal'; };
// (R128-42) Personnalité AFFICHÉE d'un panda. Java : Panda$Gene.getVariantFromGenes (jar 26.3) — un gène récessif (weak, brown) seul donne « normal ».
// Bedrock : `Variant` (0 normal, 1 lazy, 2 worried, 3 playful, 4 brown, 5 weak, 6 aggressive ; panda.json, BDS 1.26.70), gardé tel quel au chargement ;
// le caractère (se rouler, attaquer, 10 points de vie…) vient du GROUPE `panda_<nom>` seul, que le jeu n'ajoute pas s'il manque.
const PANDA_NOMS = ['normal', 'lazy', 'worried', 'playful', 'brown', 'weak', 'aggressive'];
const pandaJ = (d) => { const m = sansNs(d.MainGene ?? 'normal'), h = sansNs(d.HiddenGene ?? 'normal'); return /^(weak|brown)$/.test(m) && m !== h ? 'normal' : m; };
const pandaGroupe = (d) => { const g = groupesActifs(d).filter((x) => PANDA_NOMS.includes(x.replace(/^panda_/, '')) && x.startsWith('panda_')); return g.length ? g.at(-1).slice(6) : undefined; };
const PANDA = [
  { k: 'Variant', j: pandaJ, b: (d) => (num(d.Variant) !== undefined ? PANDA_NOMS[num(d.Variant)] : pandaGroupe(d) ?? 'normal') },
  { k: 'temperament', sens: 'java', defaut: 'normal', j: pandaJ, b: (d) => (Array.isArray(d.definitions) ? pandaGroupe(d) ?? 'normal' : INCONNU) },
];
const geneB = (k) => (d) => { const g = Array.isArray(d.GeneArray) ? d.GeneArray[0] : undefined; return g ? GENE(g[k]) : undefined; };
// Shulker : Bedrock `Variant` = 15 − teinture Java ; 16 = sans teinture (groupes `minecraft:shulker_*` du serveur officiel).
// R126-T3 : face d'accroche, mêmes numéros (0 bas, 1 haut, 2 nord, 3 sud, 4 ouest, 5 est — GeyserMC ShulkerEntity) ; absente ≡ 0
const FACE_SHULKER = { k: 'AttachFace', j: (d) => num(d.AttachFace ?? 0), b: (d) => (d.AttachFace === undefined ? undefined : num(d.AttachFace)), defaut: 0 };
const SHULKER = { k: 'Color', j: (d) => { const c = num(d.Color ?? 16); return c === 16 ? 16 : c; }, b: (d) => { const v = num(d.Variant); if (v === undefined) return INCONNU; return v === 16 ? 16 : 15 - v; } };
// Creeper chargé.
const CHARGE = { k: 'powered', j: (d) => bool(d.powered ?? 0), b: (d) => (REFS_BDS.creeper_charge_groupe.some((g) => groupesFinaux(d).has(g)) ? 1 : 0), defaut: 0 };
// Bloc porté par l'enderman (identité par la table du script).
// R115-15 : un état de bloc Java a QUATRE écritures selon la version — chaîne (`"minecraft:grass_block"`, forme de 26.3 pour un état par défaut : J02),
// `{ id, properties }`, `{ Name, Properties }`, `{ "": nom }`. Avant, seule `Name` était lue : l'enderman de J02 « ne portait rien », et la sortie qui gardait
// son bloc était fautive. Une écriture inconnue est INCONNUE, jamais « aucun ».
export function etatBlocJava(v) {
  if (v === undefined || v === null) return null;
  const nom = typeof v === 'string' ? v : typeof v === 'object' && !Array.isArray(v) ? [v.id, v.Name, v['']].find((x) => typeof x === 'string') : undefined;
  if (typeof nom !== 'string' || !/^([a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(nom)) return INCONNU;
  const props = typeof v === 'object' ? v.properties ?? v.Properties ?? {} : {};
  return { name: nom.includes(':') ? nom : `minecraft:${nom}`, props: Object.fromEntries(Object.entries(props).map(([k, x]) => [k, String(x)])) };
}
// Bedrock : `carriedBlock` ; depuis la 1.26, le jeu range le bloc dans la main (`Mainhand[0].Block`) — les deux représentations sont lues.
export function etatBlocPorteBedrock(d) {
  const main = Array.isArray(d.Mainhand) ? d.Mainhand[0] : null, b = [d.carriedBlock, Number(main?.Count ?? 0) > 0 ? main.Block : null].find((x) => x && typeof x === 'object' && typeof x.name === 'string' && x.name && !/^minecraft:air$/.test(x.name));
  if (b) return { name: b.name, states: b.states ?? {} };
  const c = d.carriedBlock; return c !== undefined && c !== null && typeof c?.name !== 'string' ? INCONNU : null;
}
const PORTE = { k: 'carriedBlockState', comparer: (S, T, edS) => comparerBloc('carriedBlockState', edS === 'java' ? etatBlocJava(S.carriedBlockState) : etatBlocPorteBedrock(S), edS === 'java' ? etatBlocPorteBedrock(T) : etatBlocJava(T.carriedBlockState), edS) };
/** Bloc (identité et état) rangé dans une entité, comparé d'une édition à l'autre — porté par un enderman, tombant (R128). */
function comparerBloc(k, a, b, edS) {
  const vide = (x) => x === null || (x !== INCONNU && x.name === 'minecraft:air');
  if (a === INCONNU || b === INCONNU) return { checks: [], inconnus: [k] };
  const txt = (x) => (vide(x) ? 'aucun' : `${x.name}${Object.keys(x.props ?? x.states).length ? JSON.stringify(x.props ?? x.states) : ''}`), un = (ok, inconnus = []) => ({ checks: [{ k, sv: txt(a), tv: txt(b), ok }], inconnus });
  if (vide(a) || vide(b)) return un(vide(a) && vide(b));
  const e = equivalents('block', edS, a.name); if (e.status !== 'equivalent') return { checks: [], inconnus: [k] };
  if (!(e.targets || []).includes(b.name)) return un(false);
  const st = etatDirect(edS, a, b); return st ? un(st.ok) : un(true, [`${k}:état`]); // identité établie, état sans référence : compté non jugé
}
// Variante climatique (vache, cochon, poulet) : Java `variant` ↔ propriété Bedrock `minecraft:climate_variant`.
const CLIMAT = { k: 'variant', j: (d) => sansNs(d.variant), b: (d) => (d.properties?.['minecraft:climate_variant'] !== undefined ? String(d.properties['minecraft:climate_variant']) : INCONNU) };
// R125-D1 (audit indépendant, 21/12) : variante sonore — Java `sound_variant` ↔ propriété Bedrock `minecraft:sound_variant`. Définitions BDS 1.26.70
// (bds-r124/behavior_packs, dernière définition de chaque entité) : chat default|royal, poulet default|picky, cochon default|big|mini, vache
// default|moody, loup default|big|cute|grumpy|mad|puglin|sad, défaut « default ». Java `classic` ↔ `default`, loup `angry` ↔ `mad`, autres noms
// identiques. Bedrock sans la propriété = son défaut (« default ») ; Java sans la clé : non prouvé (INCONNU, compté non jugé). Avant : JAVA_ONLY.
const SON_JAVA_BEDROCK = { classic: 'default', angry: 'mad' };
// R128-57 (7e audit, 23/12) : Java sans la clé, ou avec un nom `minecraft:` que le jeu n'a pas (`mad`, écrit par je2be), garde son défaut `classic` — readVariant rend
// un Optional vide et setSoundVariant n'est pas appelé (bytecode 26.3 ; defauts-cle-absente.v1.json). Avant : INCONNU, voix perdue jamais comptée en B → J.
const SONS_JAVA = new Set(['classic', 'royal', 'picky', 'moody', 'big', 'mini', 'angry', 'cute', 'grumpy', 'puglin', 'sad']); // data/minecraft/*_sound_variant du jeu 26.3
const sonJava = (v) => { const n = v === undefined ? 'classic' : sansNs(v); return !String(v ?? '').replace(/^minecraft:/, '').includes(':') && !SONS_JAVA.has(n) ? 'classic' : n; };
const SON = { k: 'sound_variant', defaut: 'default', j: (d) => ((v) => SON_JAVA_BEDROCK[v] ?? v)(sonJava(d.sound_variant)), b: (d) => String(d.properties?.['minecraft:sound_variant'] ?? 'default') };
for (const [ids, regles] of [
  [['minecraft:creeper'], [CHARGE]],
  [['minecraft:shulker'], [SHULKER, FACE_SHULKER]],
  [['minecraft:panda'], [{ k: 'MainGene', j: (d) => sansNs(d.MainGene), b: geneB('MainAllele') }, { k: 'HiddenGene', j: (d) => sansNs(d.HiddenGene), b: geneB('HiddenAllele') }, ...PANDA]],
  [['minecraft:enderman'], [PORTE]],
]) { const row = ENTITY_RULES.find(([n]) => ids.some((i) => n.includes(i))); if (row) row[1].push(...regles); else ENTITY_RULES.push([ids, regles]); }
// (R125-D1) une règle par espèce, jamais deux fois dans une même ligne (les cinq espèces peuvent partager une ligne de la table)
// (R128-11, audit du 23/12/2026) CLIMAT : même boucle — posé sur la ligne du seul cochon, il laissait la vache et la poule sans règle.
for (const id of ['minecraft:cow', 'minecraft:pig', 'minecraft:chicken']) { const row = ENTITY_RULES.find(([n]) => n.includes(id)); if (!row) ENTITY_RULES.push([[id], [CLIMAT]]); else if (!row[1].includes(CLIMAT)) row[1].push(CLIMAT); }
for (const id of ['minecraft:cat', 'minecraft:chicken', 'minecraft:pig', 'minecraft:cow', 'minecraft:wolf']) { const row = ENTITY_RULES.find(([n]) => n.includes(id)); if (!row) ENTITY_RULES.push([[id], [SON]]); else if (!row[1].includes(SON)) row[1].push(SON); }

// ── R128 (23/12/2026) : propriétés d'entités et de blocs-entités dont les DEUX éditions ont le porteur, jamais comparées à l'aller avant (perdues ou
// changées sans être signalées). Codages établis par des enregistrements écrits par le jeu (serveur officiel 1.26.70, mondes B02/B03) et deux
// convertisseurs indépendants concordants : docs/reference/bedrock-porteurs-r128-1.26.70.txt. Valeur Bedrock non établie : INCONNU, jamais un écart.
const actif = (d, ...g) => { const a = groupesActifs(d); return g.some((x) => a.includes(x)); };
const parGroupes = (vrais, faux) => (d) => (actif(d, ...vrais) ? 1 : actif(d, ...faux) ? 0 : INCONNU);
const apprivoiseJ = (d) => d.Owner !== undefined || d.owner !== undefined || num(d.Tame) === 1;
const bebeJ = (d) => num(d.Age) < 0;
const TEMPER = { k: 'Temper', j: (d) => (apprivoiseJ(d) ? undefined : num(d.Temper ?? 0)), b: (d) => (num(d.IsTamed) ? undefined : num(d.Temper ?? 0)), defaut: 0 };
const blocTombant = (d) => { const b = d.FallingBlock; return b && typeof b === 'object' && typeof b.name === 'string' && b.name ? { name: b.name, states: b.states ?? {} } : INCONNU; };
const TOMBANT = { k: 'BlockState', comparer: (S, T, edS) => {
  const lire = (ed, d) => (ed === 'java' ? (d.BlockState === undefined ? INCONNU : etatBlocJava(d.BlockState)) : blocTombant(d));
  return comparerBloc('BlockState', lire(edS, S), lire(edS === 'java' ? 'bedrock' : 'java', T), edS);
} };
const commande = (d) => (typeof d.Command === 'string' && d.Command.trim() ? d.Command.trim().replace(/^\//, '') : '');
// Retournement d'un bloc de structure : l'axe Bedrock n'est pas établi — seuls « aucun » et « un retournement » sont distingués.
const borne = (x) => Math.min(1, Math.max(0, x)); // intégrité : les deux jeux bornent la proportion à la pose (jar 26.3 : `if (integrity < 1)`, puis Mth.clamp)
const retourne = (x, y) => (x && y ? INCONNU : x === y);
const sol = (v) => (Array.isArray(v) && v.length === 3 ? v.map((x) => Math.floor(Number(x))) : undefined);
const PROJECTILE = { k: 'pickup', j: (d) => num(d.pickup ?? 0), b: (d) => (d.player === undefined ? INCONNU : !num(d.player) ? 0 : num(d.isCreative) ? 2 : 1) };
// Flèche à effet : `auxValue` = valeur de donnée de l'objet flèche (numéro de potion + 1 ; B02 : 42 = la flèche 42 de l'arbalète qui l'a tirée).
const EFFET_FLECHE = { k: 'item', defaut: 'aucun', eq: (a, b) => sansNs(a) === sansNs(b),
  j: (d) => { const p = d.item?.components?.['minecraft:potion_contents']; return p === undefined ? 'aucun' : typeof p === 'string' ? sansNs(p) : typeof p?.potion === 'string' ? sansNs(p.potion) : 'effets-personnalises'; },
  b: (d) => { const n = num(d.auxValue); return n === undefined ? INCONNU : n === 0 ? 'aucun' : POTION_BEDROCK[n - 1] ?? INCONNU; } };
const objetTrident = { k: 'item', comparer: (S, T, edS, edT) => {
  const [a, b] = edS === 'java' ? [S.item, T.Trident] : [S.Trident, T.item]; if (!a) return null; if (!b) return { checks: [], inconnus: ['item'] };
  const e = ecartsDetails(edS, a, b);
  return { checks: [{ k: 'item', u: 'item:details', sv: JSON.stringify(detailsDe(edS, a)), tv: JSON.stringify(detailsDe(edT, b)), ok: !e.ecarts.length }], inconnus: [...e.nonJuges, ...e.incompatibles].map((x) => `item:${x.detail}`) };
} };
// (R128-20) remise de SOIN d'un villageois : Bedrock LowTier / HighTier / NearbyCuredDiscount ↔ Java `Gossips` (major_positive ×5, minor_positive) ou prix déjà réduits.
// Même formule que `trades` (families/entity.mjs) ; comptée seulement si une offre accessible change vraiment de prix.
const remiseB = (d) => { const nb = (k) => Math.abs(num(d[k] ?? 0)) || 0; return Math.min(nb('LowTierCuredDiscount'), 25) + nb('NearbyCuredDiscount') + 5 * Math.min(nb('HighTierCuredDiscount'), 20); };
const remiseJ = (d) => { const m = new Map(); for (const g of Array.isArray(d.Gossips) ? d.Gossips : []) { const t = sansNs(g.Type), p = JSON.stringify(g.Target ?? null), v = num(g.Value) || 0; m.set(p, (m.get(p) || 0) + (t === 'major_positive' ? 5 * Math.min(v, 20) : t === 'minor_positive' ? Math.min(v, 25) : 0)); } return Math.max(0, ...m.values()); };
const REMISE = { k: 'remise_de_soin', comparer: (S, T, edS, edT) => {
  const offres = (d, ed) => (Array.isArray(d.Offers?.Recipes) ? d.Offers.Recipes : []).filter((o) => ed === 'java' || o.tier === undefined || d.TradeTier === undefined || num(o.tier) <= num(d.TradeTier))
    .map((o) => (ed === 'java' ? { a: o.buy?.id, v: o.sell?.id, n: num(o.buy?.count ?? 1), eff: num(o.buy?.count ?? 1) + num(o.specialPrice ?? 0), pm: num(o.priceMultiplier ?? 0) } : { a: o.buyA?.Name, v: o.sell?.Name, n: num(o.buyA?.Count), eff: num(o.buyA?.Count), pm: num(o.priceMultiplierA ?? 0) }));
  const rS = edS === 'java' ? remiseJ(S) : remiseB(S), rT = edT === 'java' ? remiseJ(T) : remiseB(T); if (!rS) return null;
  const prix = (o, r) => Math.max(1, o.n - Math.floor(r * o.pm)), eq = (x, y) => (equivalents('item', edS, x).targets || [x]).includes(y);
  const so = offres(S, edS).filter((o) => prix(o, rS) < o.n), to = offres(T, edT); if (!so.length) return null;
  const gardees = so.filter((o) => to.some((t) => eq(o.a, t.a) && eq(o.v, t.v) && [t.eff, prix(t, rT)].some((p) => p <= prix(o, rS)))).length;
  return { checks: [{ k: 'remise_de_soin', sv: so.length, tv: gardees, ok: gardees === so.length }], inconnus: [] };
} };
const DOMICILE = (k) => ({ k, j: (d) => sol(d[k]), b: (d) => sol(d.HomePos), tol: 1 }); // (R128-21)
const CONTENANTS_R128 = ['minecraft:chest_minecart', 'minecraft:hopper_minecart', 'minecraft:chest_boat', ...BATEAUX_JAVA.filter((id) => /chest_(boat|raft)$/.test(id) && id !== 'minecraft:chest_boat')];
const REGLES_R128 = [
  ...CONTENANTS_R128.map((id) => [id, BUTIN]),
  ['minecraft:falling_block', [TOMBANT]],
  // (R128-41) entonnoir roulant coupé par un rail activateur : Java `Enabled` 0 ; Bedrock groupe `hopper_active` (composant item_hopper) ou `hopper_inactive`
  ['minecraft:hopper_minecart', [{ k: 'Enabled', j: (d) => bool(d.Enabled ?? 1), b: (d) => (Array.isArray(d.definitions) ? (actif(d, 'hopper_active') ? 1 : 0) : INCONNU) }]],
  ['minecraft:sulfur_cube', [{ k: 'Size', j: (d) => num(d.Size), b: (d) => siConnu((v) => v - 1)(parGroupe({ sulfur_cube_small: 1, sulfur_cube_medium: 2 })(d)) },
    // (R128-66) comportement donné par le bloc avalé : Java le déduit du bloc ; Bedrock l'ÉCRIT (propriété et groupe), le serveur officiel ne le repose pas au chargement
    { k: 'archetype', sens: 'java', j: (d) => ARCHETYPES[d.equipment?.body?.id], b: archetypeB }]],
  // (R128-44) marchand qui ne part jamais (Java : `DespawnDelay` 0 = aucun départ, ou plus de 5 jours) ; Bedrock : `TimeStamp`, instant du départ. Absent, le
  // jeu en tire un (BDS : absent → 80 207, moins d'une heure). Un délai ordinaire est un compte à rebours : non comparé.
  ['minecraft:wandering_trader', [{ k: 'depart_du_marchand', sens: 'java', j: (d) => { const n = num(d.DespawnDelay ?? 0); return n === 0 || n >= 1e7 ? 'jamais' : undefined; }, b: (d) => (num(d.TimeStamp) >= 1e7 ? 'jamais' : 'bientot') }]],
  // santé d'un objet au sol : 5 dans les deux éditions
  ['minecraft:item', [{ k: 'Health', j: (d) => num(d.Health ?? 5), b: (d) => num(d.Health ?? 5), defaut: 5 }]],
  ['minecraft:ominous_item_spawner', [{ k: 'item', comparer: (S, T, edS, edT) => {
    const lu = (ed, d) => (d.item && typeof d.item === 'object' ? { id: ed === 'java' ? d.item.id : d.item.Name, n: num((ed === 'java' ? d.item.count : d.item.Count) ?? 1) } : null), s = lu(edS, S), t = lu(edT, T); if (!s?.id) return null;
    return { checks: [{ k: 'item', sv: s, tv: t ?? undefined, ok: !!t && s.n === t.n && (equivalents('item', edS, s.id).targets || [s.id]).includes(t.id) }], inconnus: [] }; } }]],
  // flèche : dégâts de base (2). Bedrock n'enregistre que `enchantPower` ; présent, l'équivalence n'est pas mesurée
  ['minecraft:arrow', [{ k: 'damage', sens: 'java', j: (d) => (Math.abs(num(d.damage ?? 2) - 2) > 1e-6 ? num(d.damage) : undefined), b: (d) => (num(d.enchantPower) ? INCONNU : undefined) }]],
  // particule choisie d'un nuage : Bedrock `ParticleId` (0 = aucune)
  ['minecraft:area_effect_cloud', [{ k: 'custom_particle', sens: 'java', j: (d) => d.custom_particle?.type, b: (d) => (num(d.ParticleId) ? INCONNU : undefined) }]],
  // patrouille en cours (marche vers une cible lointaine) : groupes `patrol_captain` / `patrol_follower`
  ...['minecraft:pillager', 'minecraft:vindicator'].map((id) => [id, [{ k: 'Patrolling', sens: 'java', j: patrouille, b: (d) => (Array.isArray(d.definitions) ? (actif(d, 'patrol_captain', 'patrol_follower') ? 1 : 0) : INCONNU), defaut: 0 }]]),
  ['minecraft:command_block_minecart', [{ k: 'Command', j: commande, b: commande, defaut: '', eq: (a, b) => (a === b ? true : a && b ? INCONNU : false) }]],
  ...['minecraft:end_crystal', 'minecraft:ender_crystal'].map((id) => [id, [{ k: 'ShowBottom', j: (d) => bool(d.ShowBottom ?? 1), b: (d) => (d.ShowBottom === undefined ? INCONNU : bool(d.ShowBottom)) }]]),
  // Rayon du cristal : BlockTargetX/Y/Z, gardés par le jeu au réenregistrement.
  ...['minecraft:end_crystal', 'minecraft:ender_crystal'].map((id) => [id, [{ k: 'beam_target', j: (d) => (Array.isArray(d.beam_target) ? d.beam_target.map(Number) : undefined), b: (d) => (d.BlockTargetX === undefined ? undefined : [num(d.BlockTargetX), num(d.BlockTargetY), num(d.BlockTargetZ)]) }]]),
  // Ponte de la poule, écaille du tatou : même minuteur en ticks (`entries[0].SpawnTimer`) ; absent, le jeu en tire un au hasard. Bébé : minuteur arrêté, non jugé.
  ...[['minecraft:chicken', 'EggLayTime'], ['minecraft:armadillo', 'scute_time']].map(([id, k]) => [id, [{ k, j: (d) => (bebeJ(d) || num(d.IsChickenJockey) ? undefined : num(d[k])), b: (d) => { const t = num(d.entries?.[0]?.SpawnTimer); return num(d.IsBaby) || t < 0 ? undefined : t; } }]]),
  ['minecraft:horse', [TEMPER]], ['minecraft:donkey', [TEMPER]], ['minecraft:mule', [TEMPER]],
  ['minecraft:goat', [
    { k: 'IsScreamingGoat', j: (d) => bool(d.IsScreamingGoat ?? 0), b: (d) => (actif(d, 'goat_screamer') || num(d.Variant) === 1 ? 1 : actif(d, 'goat_default') || num(d.Variant) === 0 ? 0 : INCONNU) },
    { k: 'HasLeftHorn', j: (d) => (bebeJ(d) ? undefined : bool(d.HasLeftHorn ?? 1) + bool(d.HasRightHorn ?? 1)), b: (d) => (num(d.IsBaby) ? undefined : num(d.GoatHornCount) ?? INCONNU) },
  ]],
  ['minecraft:snow_golem', [{ k: 'Pumpkin', j: (d) => bool(d.Pumpkin ?? 1), b: (d) => (num(d.Sheared) || actif(d, 'snowman_sheared') ? 0 : 1) }]],
  ['minecraft:bee', [
    { k: 'HasNectar', j: (d) => bool(d.HasNectar ?? 0), b: (d) => (d.properties?.['minecraft:has_nectar'] !== undefined ? bool(d.properties['minecraft:has_nectar']) : actif(d, 'has_nectar') ? 1 : 0) },
    { k: 'HasStung', j: (d) => bool(d.HasStung ?? 0), b: (d) => (actif(d, 'countdown_to_perish') || num(d.MarkVariant) === 1 ? 1 : 0) },
  ]],
  ['minecraft:copper_golem', [
    { k: 'weather_state', j: (d) => { const v = sansNs(d.weather_state ?? 'unaffected'); return v === 'unaffected' ? 'unoxidized' : v; }, b: (d) => String(d.properties?.['minecraft:oxidation_level'] ?? 'unoxidized') },
    { k: 'next_weather_age', j: (d) => (num(d.next_weather_age) === -2 ? 'cire' : 'non-cire'), // (R128-82) la cire du jeu RETIRE les groupes `copper_oxidizing` et `becoming_statue` (`wax_on`), que `is_waxed` n'arrête pas : ciré avec eux, il s'oxyde ou devient une statue
      b: (d) => (!num(d.properties?.['minecraft:is_waxed'] ?? 0) ? 'non-cire' : actif(d, 'copper_oxidizing', 'becoming_statue') ? 'cire-mais-s-oxyde' : 'cire') },
  ]],
  // Coussin : `Variant` (V majuscule, 15 = blanc) ; `variant` en minuscules n'est pas lu par le jeu, qui reprend 15.
  ['minecraft:cushion', [{ k: 'color', j: (d) => sansNs(d.color ?? 'white'), b: (d) => TEINTES[15 - num(d.Variant ?? 15)] ?? INCONNU }]],
  ['minecraft:turtle', [
    { k: 'home_pos', j: (d) => sol(d.home_pos), b: (d) => sol(d.HomePos) ?? INCONNU, tol: 1 },
    { k: 'has_egg', j: (d) => bool(d.has_egg ?? 0), b: (d) => (actif(d, 'pregnant') || num(d.IsPregnant) ? 1 : 0) },
  ]],
  ['minecraft:bee', [DOMICILE('hive_pos')]], ['minecraft:happy_ghast', [DOMICILE('home_pos')]],
  ...['minecraft:villager', 'minecraft:villager_v2'].map((id) => [id, [REMISE]]),
  // (R128-25) golem construit par un joueur (ne l'attaque jamais) ou par un village ; nautile zombie : `warm` = corail
  ['minecraft:iron_golem', [{ k: 'PlayerCreated', j: (d) => bool(d.PlayerCreated ?? 0), b: parGroupes(['player_created'], ['village_created']) }]],
  ['minecraft:zombie_nautilus', [{ k: 'variant', j: (d) => (sansNs(d.variant ?? 'temperate') === 'warm' ? 'coral' : 'default'), b: (d) => (d.properties?.['minecraft:variant'] === 'coral' ? 'coral' : 'default') }]], // autre texte (UMT : `temperate`) : BDS réécrit `default`
  // (R128-84) petit : Bedrock ne dit rien, `ageable_grow_up` le rend toujours chassable → compté sans porteur (SANS_PORTEUR_BEDROCK)
  ['minecraft:hoglin', [{ k: 'CannotBeHunted', j: (d) => (bebeJ(d) ? undefined : bool(d.CannotBeHunted ?? 0)), b: parGroupes(['unhuntable_adult'], ['huntable_adult']) }]],
  ['minecraft:piglin', [{ k: 'CannotHunt', j: (d) => bool(d.CannotHunt ?? 0), b: parGroupes(['not_hunter'], ['hunter']) }]],
  ['minecraft:area_effect_cloud', [{ k: 'Radius', j: (d) => num(d.Radius), b: (d) => num(d.Radius), tol: 1e-4 }, { k: 'Duration', j: (d) => num(d.Duration), b: (d) => num(d.Duration) }]],
  ['minecraft:arrow', [PROJECTILE, EFFET_FLECHE]], ['minecraft:spectral_arrow', [PROJECTILE]],
  ['minecraft:trident', [PROJECTILE, objetTrident]], ['minecraft:thrown_trident', [PROJECTILE, objetTrident]],
];
// Une ligne partagée par plusieurs types est dédoublée : la règle ne vaut que pour le type nommé.
for (const [id, regles] of REGLES_R128) {
  const i = ENTITY_RULES.findIndex(([n]) => n.includes(id));
  if (i < 0) ENTITY_RULES.push([[id], [...regles]]);
  else if (ENTITY_RULES[i][0].length === 1) ENTITY_RULES[i][1].push(...regles);
  else ENTITY_RULES.unshift([[id], [...ENTITY_RULES[i][1], ...regles]]);
}
BLOCK_ENTITY_RULES.find(([n]) => n.includes('StructureBlock'))[1].push(
  { k: 'rotation', j: (d) => ['NONE', 'CLOCKWISE_90', 'CLOCKWISE_180', 'COUNTERCLOCKWISE_90'].indexOf(String(d.rotation ?? 'NONE').replace(/^180$/, 'CLOCKWISE_180')), b: (d) => num(d.rotation ?? 0) },
  { k: 'mirror', j: (d) => (String(d.mirror ?? 'NONE') === 'NONE' ? 0 : 1), b: (d) => (num(d.mirror ?? 0) ? 1 : 0), eq: retourne },
  { k: 'integrity', j: (d) => borne(num(d.integrity ?? 1)) * 100, b: (d) => borne(num(d.integrity ?? 100) / 100) * 100, tol: 0.01 },
  { k: 'showboundingbox', j: (d) => bool(d.showboundingbox ?? 1), b: (d) => bool(d.showBoundingBox ?? 1) });
BLOCK_ENTITY_RULES.push([['minecraft:comparator', 'Comparator'], [{ k: 'OutputSignal', j: (d) => num(d.OutputSignal ?? 0), b: (d) => num(d.OutputSignal ?? 0), defaut: 0 }]]);
// Bibliothèque ciselée : dernier emplacement touché (signal du comparateur). Même numéro chez deux convertisseurs indépendants ; décalage de 1 non exclu.
BLOCK_ENTITY_RULES.push([['minecraft:chiseled_bookshelf', 'ChiseledBookshelf'], [{ k: 'last_interacted_slot', j: (d) => (num(d.last_interacted_slot ?? -1) < 0 ? undefined : num(d.last_interacted_slot)), b: (d) => (d.LastInteractedSlot === undefined ? undefined : num(d.LastInteractedSlot)), sens: 'java', eq: (a, b) => (a === b ? true : INCONNU) }]]);
// ── R128 : réglages d'une entité ou d'un bloc-entité qu'AUCUNE donnée d'un monde de l'autre édition ne peut porter. Décision de l'utilisateur (20 et 22/12/2026,
// règle 376 pour les commandes) : perte réelle, gravité NORMALE — ici pour les entités et blocs POSÉS dans le monde. Seule une valeur qui change quelque chose compte.
const VOLENT = /^minecraft:(allay|bee|parrot|vex|wither|ghast|happy_ghast|phantom|bat|blaze|ender_dragon|shulker|shulker_bullet|end_crystal|area_effect_cloud|painting|leash_knot|cushion|(glow_)?item_frame|.*fireball|wither_skull|(breeze_)?wind_charge|eye_of_ender|lightning_bolt|evoker_fangs)$/;
const tientObjet = (d) => ['mainhand', 'offhand'].some((c) => d.equipment?.[c]?.id);
const SANS_PORTEUR_BEDROCK = {
  entity: { NoAI: (d) => num(d.NoAI), Silent: (d) => num(d.Silent), Glowing: (d) => num(d.Glowing), HasVisualFire: (d) => num(d.HasVisualFire),
    NoGravity: (d, id) => num(d.NoGravity) && !VOLENT.test(id), // ces espèces ne tombent dans aucune des deux éditions
    // (R128-45) réglages relevés dans les cinq mondes Java et lus par le jeu 26.3, sans clé correspondante dans les entités enregistrées par le BDS 1.26.70.3
    PickupDelay: (d, id) => id === 'minecraft:item' && num(d.PickupDelay) === 32767, // jamais ramassable
    home_radius: (d, id) => num(d.home_radius) > 0 && !/^minecraft:(bee|turtle|happy_ghast)$/.test(id), // créature retenue autour d'un point
    invulnerable_time: (d) => num(d.invulnerable_time) > 1200, // au-delà d'une minute, un réglage ; en deçà, l'effet d'un coup reçu
    potion_duration_scale: (d, id) => id === 'minecraft:area_effect_cloud' && d.potion_duration_scale !== undefined && num(d.potion_duration_scale) !== 1,
    DropItem: (d, id) => id === 'minecraft:falling_block' && d.DropItem !== undefined && !num(d.DropItem),
    FallHurtAmount: (d, id) => id === 'minecraft:falling_block' && num(d.HurtEntities) && num(d.FallHurtAmount) > 0,
    RabbitType: (d, id) => id === 'minecraft:rabbit' && num(d.RabbitType) === 99, // lapin tueur : Bedrock n'a pas cette créature
    CannotBeHunted: (d, id) => id === 'minecraft:hoglin' && num(d.CannotBeHunted) && num(d.Age) < 0, // (R128-84) petit : chassable une fois grand (hoglin.json)
    LeftHanded: (d) => num(d.LeftHanded) && tientObjet(d), // sans objet en main, rien ne se voit
    ...Object.fromEntries(['Small', 'NoBasePlate', 'Marker', 'DisabledSlots'].map((k) => [k, (d, id) => id === 'minecraft:armor_stand' && num(d[k])])) },
  block_entity: { lock: (d) => d.lock && Object.keys(d.lock).length, profile: (d, id) => /skull$/.test(id) && d.profile && Object.keys(d.profile).length },
};
const SANS_PORTEUR_JAVA = { entity: { SkinID: (d, id) => /villager/.test(id) && num(d.SkinID) }, block_entity: {} };
export const reglagesSansPorteur = (family, ed, d, id) => Object.entries((ed === 'java' ? SANS_PORTEUR_BEDROCK : SANS_PORTEUR_JAVA)[family] || {}).filter(([, f]) => f(d, String(id))).map(([k]) => k);
BLOCK_ENTITY_RULES.push([['minecraft:crafter', 'Crafter'], [{ k: 'disabled_slots', j: (d) => (Array.isArray(d.disabled_slots) ? d.disabled_slots.reduce((m, c) => m | (1 << num(c)), 0) : 0), b: (d) => num(d.disabled_slots ?? 0), defaut: 0 }]]);

/**
 * R115-08 — clés de la sortie qu'aucune règle n'a lues : retirées quand elles sont conservées telles quelles (même clé, même valeur que la source), jugées
 * par un autre aspect, ou écrites nativement par le jeu avec CETTE valeur constante (table tirée des mondes natifs). Le reste a un effet non établi.
 */
const NATIVES = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/cles-natives-par-type.v1.json', import.meta.url)), 'utf8')).types;
const AUTRES_ASPECTS = /^(id|identifier|x|y|z|Pos|CustomName|custom_name|Items|Item\d?|Inventory|ChestItems|Mainhand|Offhand|Armor|equipment|HandItems|ArmorItems|Book|book|RecordItem|Command|auto|TrackOutput|front_text|back_text|is_waxed|FrontText|BackText|IsWaxed|Offers|TradeTablePath|Health|Attributes|attributes|Passengers|Item|ItemRotation|UniqueID|UUID)$/;
// (R128-61) clés Bedrock qui portent un ÉTAT du bloc Java : jugées avec l'état du bloc (lib/etat-porte.mjs)
const PORTE_L_ETAT = { ShulkerBox: 'facing', CopperGolemStatue: 'Pose', Skull: 'Rotation', Music: 'note' };
export function ajoutsNonEtablis(family, ed, target, expected, lues) {
  const nat = NATIVES[ed]?.[family]?.[target?.id] || {};
  return Object.entries(target?.sem || {}).filter(([k, v]) => !lues.has(k) && k !== PORTE_L_ETAT[target?.id] && !AUTRES_ASPECTS.test(k) && expected?.sem?.[k] !== v && nat[k] !== String(v) && v !== '{}' && v !== '[]').map(([k]) => k).concat(ed === 'bedrock' && family === 'entity' && lues.has('definitions') ? groupesDEtat(target?.id, plainOf(target).definitions).filter((g) => !ETATS_JUGES.test(g)).map((g) => `definitions:+${g}`) : []).sort();
}
// (R128-82) états portés par un groupe et jugés par une règle ; les autres groupes d'état actifs sont nommés, non jugés (avant : une règle qui lisait `definitions` pour UN groupe les taisait tous)
const ETATS_JUGES = /sheared|saddled|chested|tamed?$|charged|harnessed|huntable|hunter|^hopper_|^strength_|^panda_|^sulfur_cube|^to_villager$|^pregnant$|^has_nectar$|^countdown_to_perish$|^becoming_statue$|captain|patrol|_(created|spawned)$/;
const find = (table, ids) => table.find(([names]) => ids.some((id) => names.includes(id)))?.[1];
const same = (a, b, tol) => {
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i], tol));
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= (tol || 0);
  return a === b;
};

/**
 * R116 (lot C, R115-03) — identifiant STABLE de chaque unité jugée : `u` donné par la règle (porteur source + propriété) ; sinon le nom de la règle, et
 * pour une même règle émise plusieurs fois, son rang d'émission (les règles sans `u` émettent dans l'ordre de la SOURCE : table puis relations). Jamais
 * deux unités sous un même nom : une liste à doublons ne permet aucune intersection (lib/unites.mjs).
 */
const unitesDesControles = (checks) => { const vus = new Map(); return checks.map((c) => { const b = c.u ?? c.k, n = vus.get(b) || 0; vus.set(b, n + 1); return n ? `${b}#${n}` : b; }); };
/** Verdict of the cross-edition rules for one subject at the DIRECT level, or null (no rule). */
const javaCote = (ed, ids) => ed === 'java' && !ATTRIBUTS_DU_JEU.test(String(ids[0])) && !!ATTR_ESPECES[ids[0]]; // (R128-64)
// (R128-89) un raider ne marche en patrouille que s'il a un BUT (PatrollingMonster$LongDistancePatrolGoal.canUse : `isPatrolling` ET `hasPatrolTarget`, jar 26.3 ; mesuré au serveur :
// 0 bloc en 600 ticks sans but). Un chef sans but reste sur place ; un suiveur sans but peut encore en recevoir un de son chef : non établi.
function patrouille(d) { if (!num(d.Patrolling ?? 0)) return 0; if (d.patrol_target ?? d.PatrolTarget) return 1; return num(d.PatrolLeader ?? 0) ? 0 : INCONNU; }
export function crossData(family, sourceEdition, expected, target, srcIds, motion, extra = [], opts = {}) {
  const table = family === 'entity' ? ENTITY_RULES : BLOCK_ENTITY_RULES;
  const S = plainOf(expected), T = plainOf(target);
  const PERSISTANCE = persistancePour(sourceEdition, srcIds, opts.passagerJava === true); // (R125-FN2) règle de persistance effective, identifiant du sujet en secours
  const ageable = family === 'entity' && !srcIds.some((id) => NOT_AGEABLE.has(id)) && (S.Age !== undefined || S.BreedCooldown !== undefined || S.InLove !== undefined);
  const rules = [...(find(table, srcIds) || []), ...(family === 'entity' ? COMMON_ENTITY : []), ...(ageable ? ANIMAL : []),
    ...(family === 'entity' && srcIds.some((id) => MOBS_JAVA.has(id)) && !srcIds.some((id) => PERSISTANCE_MINUTEUR_PROPRE.has(id)) && !srcIds.some((id) => PERSISTANTS_PAR_ESPECE.has(id)) ? [PERSISTANCE] : []),
    ...(family === 'entity' && srcIds.some((id) => /^minecraft:(llama|trader_llama)$/.test(id)) ? MONTURE_LAMA : family === 'entity' && srcIds.some((id) => /^minecraft:(horse|donkey|mule|camel|skeleton_horse|zombie_horse|camel_husk)$/.test(id)) ? monture(srcIds.find((id) => ATTR_ESPECES[id])) : []),
    ...(family === 'entity' && javaCote(sourceEdition, srcIds) ? attributsRegles(srcIds[0]) : []),
    ...(family === 'entity' && !srcIds.some((id) => NOT_AGEABLE.has(id)) ? [BEBE] : []),
    ...(family === 'entity' && srcIds.some((id) => ESPECES_APPRIVOISABLES.has(id)) && !srcIds.some((id) => APPRIVOISES_PAR_DEFINITION.has(id)) ? [APPRIVOISE] : [])];
  const javaSide = sourceEdition === 'java';
  const checks = [];
  const inconnus = [];
  // Mission 13/12 (L09) : clés de la SOURCE lues par chaque règle (relevées à la lecture) — une propriété jugée sous son nom Java ne
  // reste plus « non comparée » sous son nom Bedrock brut (four B→J : 3 jugées + 4 restantes, contre 3 + 1 dans l'autre sens).
  const lues = new Set(), lecteur = new Proxy(S, { get: (t, k) => { if (typeof k === 'string') lues.add(k); return t[k]; } });
  const luesT = new Set(), lecteurT = new Proxy(T, { get: (t, k) => { if (typeof k === 'string') luesT.add(k); return t[k]; } });
  for (const rule of rules) {
    if (rule.sens && rule.sens !== sourceEdition) continue;
    // R115-02 : comparaison PAR ÉLÉMENTS — rend ses unités certaines et ses inconnues, indépendantes ; null : propriété absente de part et d'autre
    if (rule.comparer) { const v = rule.comparer(lecteur, lecteurT, sourceEdition, javaSide ? 'bedrock' : 'java', opts); if (v) { checks.push(...v.checks); inconnus.push(...(v.inconnus || [])); } continue; }
    const avant = new Set(lues);
    let sv = javaSide ? rule.j(lecteur) : rule.b(lecteur);
    const parCetteRegle = [...lues].filter((k) => !avant.has(k)); // (lecture d'une clé absente sans effet : seules les clés présentes comptent)
    // (N02) propriété ABSENTE de la source : la cible est consultée quand l'absence a une valeur établie (`vide`) — un ajout est un écart
    let ajoutSeul = false;
    if (sv === undefined && rule.vide !== undefined) { sv = rule.vide; ajoutSeul = true; }
    if (sv === undefined || sv === INCONNU) { for (const k of parCetteRegle) lues.delete(k); continue; }
    if (rule.siSource && !rule.siSource(sv)) continue;
    const tv = javaSide ? rule.b(lecteurT) : (rule.jT ?? rule.j)(lecteurT); // (R122e-B8) `jT` : lecture propre à une SORTIE Java
    if (ajoutSeul && (tv === undefined || same(rule.vide, tv, rule.tol) === true)) continue; // absent de part et d'autre : rien à compter
    if (tv === INCONNU) { inconnus.push(rule.k); continue; }
    // MCCB 2026-12 : une règle à valeur par défaut ne compte que si l'un des deux côtés s'en écarte (pas de « 0 = 0 »
    // qui ferait d'un vrai FAIL un PARTIAL).
    if (rule.defaut !== undefined && sv === rule.defaut && (tv === rule.defaut || tv === undefined)) continue;
    // (R128-92) créature que Java fige (`NoAI`) : Bedrock n'a pas ce drapeau, la vitesse 0 est ce qui la garde immobile — fidèle, pas une vitesse perdue
    const figee = rule.vitesse && javaSide && num(S.NoAI) === 1 && tv === 0;
    const egal = figee || tv !== undefined && (rule.eq ? rule.eq(sv, tv, javaSide) : same(sv, tv, rule.tol));
    if (egal === INCONNU) { inconnus.push(rule.k); continue; }
    checks.push({ k: rule.k, sv, tv, ok: egal });
  }
  // (R128-82) comportements de naissance absents de la créature écrite : jamais reposés par le jeu
  const perdus = family === 'entity' && javaSide ? comportementsPerdus(target?.id, T, num(S.NoAI) === 1) : null;
  // R128-99 (règle 485) : piglin, brute ou hoglin qui ne se transforme jamais en Java (immunisé, ou figé par `NoAI` hors du Nether) mais que Bedrock transforme en 20 s
  // tant que son capteur de zombification est actif (vu sur le serveur 1.26.70.3) ; sans ce groupe il reste intact : perte évitable
  const transforme = family === 'entity' && javaSide && /^minecraft:(piglin|piglin_brute|hoglin)$/.test(String(target?.id)) && (num(S.IsImmuneToZombification) === 1 || (num(S.NoAI) === 1 && !!opts.dim && opts.dim !== 'minecraft:the_nether'))
    && [...groupes(T.definitions)].some((g) => /zombification/.test(g)) ? ['se transforme (zombification)'] : [];
  const manques = [...(perdus || []), ...transforme];
  if (perdus || transforme.length) checks.push({ k: 'comportement', sv: 'complet', tv: manques.length ? manques : 'complet', ok: !manques.length });
  // (R128-85) créature ordinaire écrite avec la vitesse (vers Java : aussi l'attaque, la portée) de l'autre édition
  if (family === 'entity') {
    const a = attributsAutreEdition(sourceEdition, String(srcIds[0]), String(target?.id), S, T);
    if (a.juges.length) checks.push({ k: 'attributes', sv: a.faux.length ? Object.fromEntries(a.faux.map(([n, v]) => [n, v])) : 'espèce', tv: a.faux.length ? Object.fromEntries(a.faux.map(([n, , w]) => [n, w])) : 'espèce', ok: !a.faux.length });
  }
  // Relations calculées par l'appelant (montures et passagers, propriétaire) : mêmes champs { k, sv, tv, ok }.
  for (const c of extra) { if (c.inconnu) inconnus.push(c.k); else checks.push(c); }
  if (family === 'entity' && Array.isArray(motion?.source) && motion.source.length === 3) {
    const tv = motion.target ?? (javaSide ? undefined : [0, 0, 0]); // (R128-19) Entity.load 26.3 : `Motion` absent = Vec3.ZERO
    checks.push({ k: 'Motion', sv: motion.source, tv, ok: Array.isArray(tv) && same(motion.source, tv, 1e-4) });
  }
  // Mission 13/12 (L07) : aucune propriété jugée mais des propriétés présentes (sans règle ou sans valeur prouvée dans la sortie) — le
  // périmètre et ses motifs restent dans la preuve d'un verdict non évalué (avant : `null`, comptes perdus).
  // R115-08 : propriétés que la SORTIE ajoute et qu'aucune règle ne lit — ni écart, ni conformité : comptées non jugées, nommées
  const ajouts = ajoutsNonEtablis(family, javaSide ? 'bedrock' : 'java', target, expected, luesT);
  const sansPorteur = family === 'block_entity' && javaSide && /mob_spawner$/.test(String(srcIds[0])) ? generateurDonneesSansPorteur(S).map((k) => (k.startsWith('../') ? `SpawnData.${k.slice(3)}` : k.startsWith('SpawnPotentials') ? k : `SpawnData.entity.${k}`)) : family === 'block_entity' && javaSide && /trial_spawner$/.test(String(srcIds[0])) ? epreuveSansPorteur(S) : reglagesSansPorteur(family, sourceEdition, S, srcIds[0]);
  const complements = { ...(ajouts.length ? { ajouts_non_etablis: cap(ajouts, 40), ajouts_non_etablis_count: ajouts.length } : {}), ...(sansPorteur.length ? { sans_porteur_count: sansPorteur.length, sans_porteur: cap(sansPorteur, 40) } : {}) };
  if (!checks.length) {
    const reste = Object.keys(expected?.data || {}).filter((k) => !lues.has(k) && !inconnus.includes(k) && !(javaSide && JAVA_ONLY.has(k))); const n = reste.length + new Set(inconnus).size + ajouts.length;
    return n || sansPorteur.length ? notEvaluated('cross-edition-properties-not-judgeable', { compared: 0, judged: 0, not_judged: n, not_compared_count: n, sans_regle_count: reste.length, not_compared: cap(reste.sort(), 40), ...(inconnus.length ? { unproven_in_target: [...new Set(inconnus)].sort() } : {}), ...complements }) : null;
  }
  const bad = checks.filter((c) => !c.ok);
  const keys = [...new Set(bad.map((c) => c.k))].sort();
  const covered = new Set([...checks.map((c) => c.k), ...inconnus, ...lues]);
  const srcKeys = Object.keys(expected?.data || {}).filter((k) => !covered.has(k));
  const javaOnly = javaSide ? srcKeys.filter((k) => JAVA_ONLY.has(k)).sort() : [];
  const notCompared = srcKeys.filter((k) => !javaOnly.includes(k)).sort();
  // (F16) toutes les propriétés non jugées : sans règle ET sans valeur prouvée dans la sortie. (L09) UN compteur, deux noms concordants
  // (avant : `not_compared_count` comptait les seules propriétés sans règle, `not_judged` les deux).
  const nonJ = notCompared.length + new Set(inconnus).size + ajouts.length;
  const noms = unitesDesControles(checks); // (R117) identité STABLE de chaque propriété jugée : sert aux unités ET aux différences élémentaires
  const ev = { compared: checks.length, unites: unitesNommees('regles', noms), not_compared: cap(notCompared, 40), sans_regle_count: notCompared.length, not_compared_count: nonJ,
    not_judged: nonJ, ...(javaOnly.length ? { java_only: javaOnly } : {}),
    ...complements,
    ...(inconnus.length ? { unproven_in_target: [...new Set(inconnus)].sort() } : {}) };
  const rule = `${family}.data.direct.cross-edition`;
  if (!bad.length) return r(PASS, rule, ev);
  return r(bad.length === checks.length ? FAIL : PARTIAL, rule, {
    ...ev, differing_keys: keys, differing_count: bad.length,
    lost: [...new Set(bad.filter((c) => c.tv === undefined).map((c) => c.k))],
    changed: [...new Set(bad.filter((c) => c.tv !== undefined).map((c) => c.k))],
    // R117 (R115-17) : chaque différence nommée par l'unité qu'elle touche (`CookingTimes#1` = 2e emplacement), jamais par son rang parmi les écarts (avant :
    // `CookingTimes#0` pour toute première différence — un écart déplacé d'un emplacement à l'autre gardait la même preuve) ; extrait attesté entier ou non.
    sample: Object.fromEntries(cap(bad, 4).map((c) => [noms[checks.indexOf(c)], [c.sv, c.tv ?? null]])), ...(cap(bad, 4).length === bad.length ? { sample_complet: true } : {}),
  });
}
