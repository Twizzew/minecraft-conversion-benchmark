// Famille "terrain" (MCCB 2026-12, audit du 05/12/2026 : constats A-1, A-3, A-4, A-22).
// La famille `block` ne juge que des positions choisies (setblock, boîtes, échantillon) : 64 blocs sur 3,5 millions
// dans J02. Ici, UN sujet par chunk de la source (dimensions vanilla) et TOUS ses blocs :
//   • blocks     : chaque bloc non-air de la source retrouvé (aller : identité équivalente par la table d'identité ;
//                  retour : même identifiant, corps/tête des plantes et eau/eau qui coule admis) ;
//   • added      : aucun bloc posé là où la source a de l'air (aller et retour) ;
//   • states     : retour seulement — mêmes propriétés (celles que le jeu recalcule exclues, comme la famille block) ;
//   • generation : un chunk FINI de la source reste fini (Java `Status` full ; Bedrock FinalizedState 2) — sinon le
//                  jeu le régénère et efface son contenu (mutation A22a du banc).
// Non jugés et comptés à part (preuve) : identifiant sans référence, propre à une édition ou ancien (Bedrock), contenu
// Java au-dessus de y = 127 dans le Nether (pas de place en Bedrock).
// Le monde source est ROUVERT à la notation (même fichier, même empreinte que le registre) : le registre ne garde que
// le nombre de blocs par chunk.
import { cap, collecteur, modeExhaustif } from '../lib/preuve.mjs';
import { equivalents, AIR_LIKE } from '../lib/identity.mjs';
import { bedrockRegistry, javaStateKey, javaRegistry, fullJavaState } from '../lib/registry.mjs';
import { estFeuille, distanceRecalculee, memeDevenir, pourrit } from '../lib/feuilles.mjs'; // (R122e-F)
import { voisinsConnexions, jugerConnexions, jugerLiaisonsBedrock } from '../lib/connexions-java.mjs'; // (R128-28)
import { marquesDe, actionsMarque, effetMarque, estMultiface, facesSansAppui, fluideTick } from '../lib/marques-java.mjs'; // (R128-49)
import { r, notEvaluated, PASS, PARTIAL, FAIL, REASON } from '../lib/status.mjs';
import { openSource } from '../lib/open.mjs';
import { DERIVED_JAVA_IDENTITY, DERIVED_JAVA_PROPERTIES, A_VARIANTE, varianteDe } from './block.mjs';
import { unpack, biomesSection } from '../lib/java/world.mjs';
import { chunkEnregistre } from '../lib/bedrock/world.mjs';
import { generateurVide, memeGeneration } from './world.mjs';
import { structuresDuChunk } from '../lib/structures.mjs';
import { etatDirect, etatSansPorteur, stadeNonMesure, biomesGeyser, clesPortee, clesBedrockValides, TETE_DE_CORPS, SENS_POUSSE, cleBDeriveeAuRetour, CLE_B_LIAISON, etatsJavaDe } from '../lib/etats-geyser.mjs';
const CORPS_DE_TETE = Object.fromEntries(Object.entries(TETE_DE_CORPS).map(([c, t]) => [t, c]));
const AGE_PLANTE = /^(growing_plant_age|weeping_vines_age|twisting_vines_age|kelp_age)$/;
import { categorieJava, statutDe, ORDRE } from '../lib/statut-chunk.mjs';
import { DEFAUTS_BEDROCK } from '../lib/defauts-bedrock.mjs';
import { artefactsRecuperation } from '../lib/artefacts.mjs';
import { reglePortee, ecartPorte } from '../lib/etat-porte.mjs'; // (R128-61)
import { unites } from '../lib/unites.mjs';
import { TargetView } from '../oracles/target.mjs';
const propsDe = (k) => { const m = /\[(.*)\]$/.exec(String(k)); return m && m[1] ? Object.fromEntries(m[1].split(',').map((kv) => kv.split('='))) : {}; };
const _blocs = new Map(); const blocComplet = (k) => { let b = _blocs.get(k); if (!b) { const n = String(k).replace(/\[.*$/, ''); b = { name: n, props: fullJavaState(n, propsDe(k)).props }; _blocs.set(k, b); } return b; }; // (R128-28)
const LIEURS = /_(fence|pane|bars|stairs)$|^minecraft:(iron_bars|redstone_wire|trip_wire|chorus_plant|fire)$/; const VOISINS_LIAISON = [-1, 0, 1].flatMap((y) => [[0, y, 0], [0, y, -1], [0, y, 1], [1, y, 0], [-1, y, 0]]).filter((o) => o.some(Boolean)); // (R128-30)
const statesDe = (k) => { const i = String(k).indexOf('{'); try { return i >= 0 ? JSON.parse(String(k).slice(i)) : {}; } catch { return {}; } };
const DEFAUTS_B = DEFAUTS_BEDROCK; // règle 82
const etatsBedrock = (name, states, liaisons = false) => { const reg = bedrockRegistry(); const cles = reg.blockStateKeys.get(name) || []; const o = { ...(DEFAUTS_B[name] ? Object.fromEntries(Object.entries(DEFAUTS_B[name]).filter(([k]) => cles.includes(k))) : {}), ...(states || {}) }; delete o.update_bit; for (const k of Object.keys(o)) if (cleBDeriveeAuRetour(name, k) && !(liaisons && CLE_B_LIAISON.test(k))) delete o[k]; /* (R128-30) liaisons que ce chunk garde : conservées */ /* (R122c-B10) clés gardées au chargement : conservées, donc jugées au retour Bedrock (l'aller les écarte dans etatDirect) */ /* R120-A1 : clés recalculées, non jugées ; (R122-C4) bits de redstone et clés constantes non jugés à l'aller : de même */ return `${name}${JSON.stringify(Object.fromEntries(Object.entries(o).sort()))}`; };
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// ── Biomes (constat A-16) : une valeur par cellule de 4×4×4 blocs (la résolution de Java ; Bedrock : le bloc d'origine
// de la cellule). Retour : valeur identique. Aller : même biome par la table des noms (docs/reference/biome-names.v1.json)
// et les identifiants numériques Bedrock relevés sur le serveur officiel ; un identifiant sans nom prouvé n'est pas jugé.
const lireRef = (f) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(`../../docs/reference/${f}`, import.meta.url)), 'utf8'));
const NOMS = lireRef('biome-names.v1.json');
const IDS_B = lireRef('bedrock-bds-refs.v1.json').biomes_ids || {};
const NOM_DE_ID = Object.fromEntries(Object.entries(IDS_B).map(([n, i]) => [i, n]));
const javaDeBedrock = (nom) => NOMS.bedrock_to_java[nom] || nom;
// Biomes Java qui ont un équivalent Bedrock (image de la liste des biomes du serveur officiel) : les autres (`the_void`…) ne
// sont pas jugés à l'aller.
const JAVA_AVEC_EQUIVALENT = new Set([...(lireRef('bedrock-bds-refs.v1.json').biomes_bedrock || []).map(javaDeBedrock), ...Object.keys(NOMS.java_vers_bedrock_supplementaires)]);
// Valeur commune = identifiant Bedrock : Java → table neutre (GeyserMC, validée : 15 identifiants sur 15 concordants avec le
// serveur officiel) ; un biome Java sans entrée (`the_void`) n'est pas jugé.
const DERIVES_BEDROCK = CLE_B_LIAISON;
// identifiants Bedrock qui reçoivent plusieurs biomes Java (table validée)
const CONFONDUS = (() => { const n = {}; for (const [j, id] of Object.entries(biomesGeyser().versId)) if (JAVA_AVEC_EQUIVALENT.has(j)) n[id] = (n[id] || 0) + 1; return new Set(Object.keys(n).filter((k) => n[k] > 1).map(Number)); })();
const versCommun = (ed, v) => {
  if (v === undefined || v === null) return undefined;
  // biome Java sans vrai équivalent Bedrock (la table donne un repli : `the_void` → rivière) : non jugé
  if (ed === 'java') { if (!JAVA_AVEC_EQUIVALENT.has(String(v))) return undefined; const id = biomesGeyser().versId[String(v)]; return id === undefined ? undefined : id; }
  return Number(v);
};
const PILES_JAVA = { 'minecraft:overworld': [-4, 20], 'minecraft:the_nether': [0, 16], 'minecraft:the_end': [0, 16] };
const PILES_BEDROCK = { 'minecraft:overworld': [-4, 20], 'minecraft:the_nether': [0, 8], 'minecraft:the_end': [0, 16] };
/** Biomes d'un chunk : Map<sy, Array(64)> (index (y<<4)|(z<<2)|x des cellules), valeurs brutes de l'édition. */
export function biomes(edition, g, dim) {
  const out = new Map();
  if (!g) return out;
  if (edition === 'java') {
    const root = g.tag?.value?.Level?.value || g.tag?.value || {};
    for (const sec of root.sections?.value?.value || []) {
      const b = sec.biomes?.value; if (!b) continue;
      // Contre-audit r114 (A24) : indice hors palette ou palette vide = valeur INCONNUE (non jugée, comptée), jamais un biome. R116 (U03) : indices
      // manquants ou de mauvaise longueur aussi (lib/java/world.mjs biomesSection).
      const { vals, invalide } = biomesSection(b);
      if (invalide) (out.invalides ||= new Map()).set(Number(sec.Y?.value), invalide);
      out.set(Number(sec.Y?.value), vals);
    }
    // Audit O6 (06/12/2026) : section absente = celle que le jeu crée au chargement, biome `plains` (jar 26.3 :
    // PalettedContainerFactory, defaultBiome = Biomes.PLAINS). Avant : non jugée (favorisait la sortie qui omet).
    const [bas, haut] = PILES_JAVA[dim] || [];
    if (out.size) for (let sy = bas; sy < haut; sy++) if (!out.has(sy)) out.set(sy, Array(64).fill('minecraft:plains'));
    return out;
  }
  const buf = g.tags?.get('43'); if (!buf) return out;
  out.brut = new Map(); // audit O9 : les 4 096 valeurs de chaque pile (retour Bedrock jugé exactement)
  let o = 512, last = null, lastBrut = null;
  // Contre-audit r114 (A24) : un indice absent de la palette donnait `undefined`, écrit 0 dans le tableau brut (biome 0 =
  // océan, un biome valide) ; un Data3D tronqué arrêtait la notation. Ici : cellule INCONNUE (non jugée, comptée), pile tronquée
  // = lecture arrêtée sans recopie de la dernière pile (la recopie « 0xFF » ne vaut que pour un Data3D bien formé).
  const INCONNU = -0x80000000; let tronque = false;
  for (let s = 0; o < buf.length; s++) { try {
    const h = buf[o++]; const sy = s + (dim === 'minecraft:overworld' ? -4 : 0); // Data3D part du bas de la dimension
    if (h === 0xff) { if (last) { out.set(sy, last); out.brut.set(sy, lastBrut); } continue; }
    const bits = h >> 1; let vals;
    let brut;
    if (bits === 0) { const v = buf.readInt32LE(o); o += 4; vals = Array.from({ length: 64 }, () => new Set([v])); brut = new Int32Array(4096).fill(v); }
    else {
      const per = Math.floor(32 / bits), mots = Math.ceil(4096 / per), m = (1 << bits) - 1;
      const at = (i) => (buf.readUInt32LE(o + Math.floor(i / per) * 4) >>> ((i % per) * bits)) & m;
      const debut = o; o += mots * 4; const n = buf.readInt32LE(o); o += 4; if (!(n >= 1) || n > 4096) throw new RangeError(`palette de ${n} biomes`); const pal = []; for (let k = 0; k < n; k++) { pal.push(buf.readInt32LE(o)); o += 4; }
      vals = Array.from({ length: 64 }, () => new Set());
      const save = o; o = debut;
      brut = new Int32Array(4096);
      let horsPalette = 0;
      for (let i = 0; i < 4096; i++) { const x = i >> 8, z = (i >> 4) & 15, y = i & 15; const v = pal[at(i)]; if (v === undefined) horsPalette++; brut[i] = v === undefined ? INCONNU : v; vals[((y >> 2) << 4) | ((z >> 2) << 2) | (x >> 2)].add(v); }
      if (horsPalette) (out.invalides ||= new Map()).set(sy, `${horsPalette} indice(s) de biome hors palette`);
      o = save;
    }
    out.set(sy, vals); out.brut.set(sy, brut); last = vals; lastBrut = brut;
  } catch (e) { tronque = true; (out.invalides ||= new Map()).set('Data3D', `tronqué (${String(e.message || e).slice(0, 60)})`); break; } }
  out.inconnu = INCONNU;
  // Audit O6 : piles non écrites = copie de la dernière (serveur officiel 1.26.66.1 : Data3D coupé après 8 piles, réécrit
  // par le jeu avec des piles « copie » 0xFF). Avant : non jugées.
  const [bas, haut] = PILES_BEDROCK[dim] || [];
  if (last && !tronque) for (let sy = bas; sy < haut; sy++) if (!out.has(sy)) { out.set(sy, last); out.brut.set(sy, lastBrut); }
  return out;
}

// Audit r114 (C14) : MISES À JOUR PROGRAMMÉES d'un chunk (répéteur en cours de délai, eau qui coule, observateur…) — Java
// `block_ticks` / `fluid_ticks` ({ i, p, t, x, y, z }), Bedrock clé 0x33 PendingTicks ({ currentTick, tickList[{ blockState, time,
// x, y, z }] }). Aucune famille ne les lisait : un mécanisme en mouvement pouvait revenir figé sans aucun écart. Jugées au
// RETOUR (même édition : mêmes mises à jour, même bloc, même délai restant). À l'aller, l'équivalence des délais entre les deux
// moteurs n'est pas mesurée : non évalué, dit comme tel. Un délai déjà échu (négatif) vaut « tout de suite » (0).
import { parseAllLittle, plain as nbtPlain } from '../lib/nbt.mjs';
// Contre-audit r114 (A11) : une lecture ÉCHOUÉE n'est jamais une liste (avant : la chaîne « illisible », égale à elle-même — deux
// lectures échouées passaient pour la même liste) ; l'ÉTAT du bloc Bedrock fait partie de la mise à jour (avant : nom seul).
export function ticksProgrammes(edition, g) {
  const out = [];
  if (!g) return out;
  if (edition === 'java') {
    const root = g.tag?.value?.Level?.value || g.tag?.value || {};
    // (une mise à jour programmée sur de l'AIR ne fait rien — docs/reference/java-tick-air-26.3.txt : non comptée)
    for (const cle of ['block_ticks', 'fluid_ticks']) for (const t of nbtPlain(root[cle]) || []) if (!AIR_LIKE.has(String(t.i))) out.push(`${cle === 'fluid_ticks' ? 'fluide' : 'bloc'}|${String(t.i)}|${t.x},${t.y},${t.z}|${Math.max(0, Number(t.t))}|${Number(t.p ?? 0)}`);
  } else {
    // R126-M5 : clé 0x3a RandomTicks, même forme (B03 : 22 mises à jour de feu) — perdue sans aucun écart avant. Effet MESURÉ (docs/reference/bedrock-feux-programmes-r126.txt)
    const docs = []; for (const cle of ['51', '58']) { const buf = g.tags?.get(cle); if (!buf) continue; try { docs.push(...parseAllLittle(buf)); } catch { out.illisible = true; return out; } }
    const etat = (st) => (st && typeof st === 'object' && Object.keys(st).length ? JSON.stringify(Object.fromEntries(Object.entries(st).sort())) : '');
    for (const d of docs) { const p = nbtPlain(d); const maintenant = Number(p.currentTick ?? 0); for (const t of p.tickList || []) if (!AIR_LIKE.has(String(t.blockState?.name))) out.push(`bloc|${String(t.blockState?.name)}${etat(t.blockState?.states)}|${t.x},${t.y},${t.z}|${Math.max(0, Number(t.time) - maintenant)}`); }
  }
  out.sort();
  return out;
}
/**
 * R126-M5 — mises à jour SANS EFFET : la case ne porte plus de bloc (air), ou plus de feu pour une mise à jour de feu (elle ne s'exécute que sur le bloc
 * nommé) ; feu ÉTERNEL Bedrock (bedrock dans l'End : mesuré au serveur officiel, 10 feux sur 10 identiques avec ou sans ; netherrack, magma et sables des
 * âmes : par analogie). Leur perte n'est pas comptée. Prudence, côté Bedrock : autre bloc présent (répéteur allumé / éteint…), fluide ou chunk non décodé = gardée.
 */
function ticksPerimes(edition, g) {
  const out = new Set(); if (!(g instanceof Map) || g.chunkIllisible) return out; const FEU = /^minecraft:(soul_)?fire$/;
  // R128-75 : Java, règle exacte du jeu (ServerLevel.tickBlock, tickFluid, jar 26.3) — une mise à jour ne s'exécute que si la case porte CE bloc, ou CE fluide
  // (`flowing_water` n'est pas `water`). Avant : fluides et autres blocs toujours gardés — leur perte, sans effet, était comptée.
  const lire = edition === 'java' ? lecteurJava(g) : null;
  for (const t of ticksProgrammes(edition, g)) {
    if (lire) { const [genre, i, p] = t.split('|'), b = lire(...p.split(',').map(Number)); if (b && (genre === 'fluide' ? fluideTick(b) : b.name) !== i) out.add(t); continue; }
    const m = /^bloc\|([a-z0-9_:.\-/]+)[^|]*\|(-?\d+),(-?\d+),(-?\d+)\|/.exec(t); if (!m || /(water|lava)$/.test(m[1])) continue;
    const [x, y, z] = m.slice(2, 5).map(Number), sy = Math.floor(y / 16); if (g.illisibles?.has(sy) || g.invalides?.has(sy)) continue;
    const nomA = (yy) => g.get(Math.floor(yy / 16))?.noms[((yy & 15) << 8) | ((z & 15) << 4) | (x & 15)] ?? 'minecraft:air', nom = nomA(y);
    if (AIR_LIKE.has(nom) || (FEU.test(m[1]) && !FEU.test(nom))) out.add(t);
    else if (edition === 'bedrock' && FEU.test(m[1]) && (/^minecraft:(netherrack|magma|soul_sand|soul_soil)$/.test(nomA(y - 1)) || (g.dim === 'minecraft:the_end' && nomA(y - 1) === 'minecraft:bedrock'))) out.add(t);
  }
  return out;
}
/** Mises à jour qui ont un effet : `ailleurs` = périmées de l'autre côté, écartées aussi. */
export const ticksUtiles = (edition, g, ailleurs = null) => { const l = ticksProgrammes(edition, g); if (l.illisible) return l; const p = ticksPerimes(edition, g); return l.filter((t) => !p.has(t) && !ailleurs?.has(t)); };
/**
 * Mises à jour programmées d'un chunk au RETOUR (même édition), source `gs` / sortie `gt` ({ tag } Java, { tags } Bedrock). Mission 13/12 (M02) :
 * une seule règle, partagée par le terrain et les dimensions personnalisées (avant : une perte de tick d'enclume était FAIL en dimension
 * ordinaire et PASS dans une dimension personnalisée).
 */
const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** (R128-49) Bloc d'une grille Java de chunk, { name, props } complet ; hors du chunk : `voisins` (« cx,cz » → grille), sinon undefined. */
function lecteurJava(g, voisins = null) {
  const root = g?.tag?.value?.Level?.value || g?.tag?.value; if (!(g instanceof Map) || !root) return () => undefined; const cx = Number(nbtPlain(root.xPos)), cz = Number(nbtPlain(root.zPos));
  return (x, y, z) => { const X = Math.floor(x / 16), Z = Math.floor(z / 16), q = X === cx && Z === cz ? g : voisins?.get(`${X},${Z}`), sy = Math.floor(y / 16); if (!q || q.chunkIllisible || q.invalides?.has(sy) || q.illisibles?.has(sy)) return undefined; return blocComplet(q.get(sy)?.etats[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] ?? 'minecraft:air'); };
}
/** (R128-49) Marques `PostProcessing` d'un chunk Java qui changent le monde (`utiles`), ou d'effet non établi (`inconnues`), et leur nombre ; `voisins` : grilles des chunks voisins. */
export function marquesUtiles(g, voisins = null) {
  const m = marquesDe(g?.tag), o = { total: m.size, utiles: new Set(), inconnues: new Set() }; if (!m.size) return o; const lire = lecteurJava(g, voisins);
  for (const p of m) { const [x, y, z] = p.split(',').map(Number), e = effetMarque(lire(x, y, z), (a, b, c) => lire(x + a, y + b, z + c)); if (e === true) o.utiles.add(p); else if (e === null) o.inconnues.add(p); }
  return o;
}
const posTick = (t) => t.split('|')[2];
/**
 * R128-103 (règle 489) — échéances de fluide Bedrock, au retour : l'eau et la lave ont deux noms (`lava`, `flowing_lava`), le même fluide partout ailleurs dans le banc
 * (Table 1.6). Le jeu exécute l'échéance quand elle porte le nom du bloc de SA case : mesuré au serveur 1.26.70.3 (26/12/2026), quatre coulées, 21 blocs sur 21 avec le même
 * nom que le bloc, 7 sur 21 avec l'autre. Nom du bloc de la case : ramené à un seul nom. Autre nom du même fluide : `!sans-effet`, donc perdue si la source, elle, coulait
 * (avant : les noms seuls étaient comparés, d'où une fausse perte dans un cas et une coulée figée non vue dans l'autre). Case illisible ou bloc noyé : nom gardé.
 */
export function nomsFluides(edition, g, l) {
  if (edition !== 'bedrock' || !(g instanceof Map)) return l;
  return l.map((t) => {
    const m = /^bloc\|minecraft:(flowing_)?(water|lava)(\{[^|]*\})?\|((-?\d+),(-?\d+),(-?\d+)\|.*)$/.exec(t); if (!m) return t;
    const [x, y, z] = m.slice(5, 8).map(Number), sy = Math.floor(y / 16); if (g.illisibles?.has(sy) || g.invalides?.has(sy)) return t;
    const nom = g.get(sy)?.noms[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)]; if (nom !== `minecraft:${m[2]}` && nom !== `minecraft:flowing_${m[2]}`) return t;
    return `bloc|minecraft:${m[2]}${nom === `minecraft:${m[1] || ''}${m[2]}` ? '' : '!sans-effet'}${m[3] || ''}|${m[4]}`;
  });
}
/** La mise à jour programmée `t` rejoue-t-elle une marque du chunk `g` (même case, même action, tout de suite : 40 ticks au plus) ? */
function rejoueMarque(t, g, marques, lire) {
  const p = posTick(t); if (!marques.has(p)) return false; const [genre, i, , delai] = t.split('|'), b = lire(...p.split(',').map(Number));
  return Number(delai) <= 40 && actionsMarque(b).some((a) => a.genre === genre && a.i === i);
}
export function jugerTicksRetour(srcEd, gs, edT, gt, voisins = null) {
  // doublons EXACTS (même bloc, même position, même délai — relevés dans la source Bedrock B03 ; Java ne peut pas en stocker) :
  // la même mise à jour au même instant, comptée une fois. Hypothèse dite : effet d'un doublon non mesuré en jeu.
  let brutA = ticksUtiles(srcEd, gs), brutB = ticksUtiles(edT, gt, ticksPerimes(srcEd, gs));
  if (brutA.illisible || brutB.illisible) { return (notEvaluated('scheduled-ticks-unreadable', { cote: brutA.illisible ? 'source' : 'sortie' })); }
  else {
    brutA = nomsFluides(srcEd, gs, brutA); brutB = nomsFluides(edT, gt, brutB); // (R128-103)
    // (A11) MESURÉ au serveur officiel 1.26.66.1 (09/12/2026, _work-banc-mutations/mesure-natif-0912.mjs, enclumes en suspens) :
    // une mise à jour d'ÉTAT différent (même bloc) s'exécute — l'enclume tombe comme avec l'état exact ; au nom d'un AUTRE bloc
    // elle ne s'exécute pas (perdue) ; un doublon exact n'a qu'un effet (une chute). Les mises à jour sont donc appariées sur bloc,
    // position et délai ; un état seul différent est conservé et DIT (`etats_differents`), un doublon exact compté une fois.
    const sansEtat = (t) => t.replace(/\{[^|]*\}(?=\|)/, '');
    const parCle = (l) => { const m = new Map(); for (const t of l) { const k = sansEtat(t); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(t); } return m; };
    const A2 = parCle(brutA), B2 = parCle(brutB);
    // (R128-49) marque de la source rejouée par une mise à jour de la sortie (ou l'inverse) : le jeu fait la même chose au même moment — ni ajout, ni perte ;
    // marque UTILE disparue sans mise à jour à sa place : perte ; marque utile ajoutée : ajout.
    const mA = marquesDe(gs?.tag), mB = marquesDe(gt?.tag), lireA = mA.size ? lecteurJava(gs, voisins) : null, lireB = mB.size ? lecteurJava(gt) : null;
    let perdusL = [...A2.keys()].filter((k) => !B2.has(k)), enPlusL = [...B2.keys()].filter((k) => !A2.has(k));
    const avant = enPlusL.length; if (mA.size) enPlusL = enPlusL.filter((t) => !rejoueMarque(t, gs, mA, lireA)); const rejoues = avant - enPlusL.length; if (mB.size) perdusL = perdusL.filter((t) => !rejoueMarque(t, gt, mB, lireB));
    const uM = marquesUtiles(gs, voisins), tousB = new Set(ticksProgrammes(edT, gt).map(posTick)), tousA = new Set(ticksProgrammes(srcEd, gs).map(posTick)), lireT = mA.size ? lecteurJava(gt) : null,
      tombé = (p) => { const [x, y, z] = p.split(',').map(Number); return estMultiface(lireA(x, y, z)?.name) && AIR_LIKE.has(lireT(x, y, z)?.name); }, // (R128-87) lichen déjà retiré de la sortie : l'effet de la marque est acquis
      restee = (p) => mB.has(p) || tousB.has(p) || tousA.has(p) || tombé(p); // tick aussi dans la source : sa perte est déjà comptée
    const marquesPerdues = [...uM.utiles].filter((p) => !restee(p)), marquesInconnues = [...uM.inconnues].filter((p) => !restee(p)).length;
    for (const p of marquesPerdues) perdusL.push(`marque|${lireA(...p.split(',').map(Number)).name}|${p}|0`);
    if (mB.size) for (const p of marquesUtiles(gt).utiles) if (!mA.has(p) && !tousA.has(p)) enPlusL.push(`marque|${lireB(...p.split(',').map(Number)).name}|${p}|0`);
    const nMarques = [...uM.utiles].filter((p) => !tousA.has(p)).length, evM = mA.size ? { marques_postprocessing: { source: mA.size, avec_effet: nMarques, perdues: marquesPerdues.length, ...(rejoues ? { rejouees_par_un_tick: rejoues } : {}), ...(marquesInconnues ? { perdues_effet_non_etabli: marquesInconnues } : {}) } } : {};
    const etatsL = [...A2.keys()].filter((k) => B2.has(k) && [...A2.get(k)].sort().join() !== [...B2.get(k)].sort().join());
    // Rapport F/G (F22) : la mesure ne vaut que pour les blocs mesurés (enclumes). Ailleurs (fluides, redstone…), un état différent ou
    // un nombre de doublons différent reste d'effet INCONNU : ni conservé d'office, ni perdu.
    const MESURE = /^bloc\|minecraft:([a-z_]*_)?anvil[|{]/;
    const nb = (l) => { const m = new Map(); for (const t of l) m.set(sansEtat(t), (m.get(sansEtat(t)) || 0) + 1); return m; }; const nA = nb(brutA), nB = nb(brutB);
    const inconnusL = [...new Set([...etatsL, ...[...nA.keys()].filter((k) => nB.has(k) && nA.get(k) !== nB.get(k))])].filter((k) => !MESURE.test(k));
    const ev0 = { ...(brutA.length !== A2.size || brutB.length !== B2.size ? { doublons_non_comptes: [brutA.length - A2.size, brutB.length - B2.size] } : {}), ...(inconnusL.length ? { not_judged: inconnusL.length, effet_non_mesure: cap(inconnusL, 3) } : {}), judged: A2.size + nMarques - inconnusL.length, unites: unites('mises-a-jour-de-la-source', A2.size + nMarques, inconnusL), ...evM, ...(etatsL.length ? { etats_differents: etatsL.length, exemples_etats: cap(etatsL, 3).map((k) => `${[...A2.get(k)].join(' ')} → ${[...B2.get(k)].join(' ')}`) } : {}) };
    const na = A2.size + nMarques, perdus = perdusL.length;
    // (A11) source sans mise à jour : la sortie n'en ajoute aucune — un ajout relance un mécanisme que la source n'avait pas.
    return (!perdus && !enPlusL.length && inconnusL.length ? notEvaluated('scheduled-tick-state-or-duplicate-effect-not-measured', { ticks: na, ...ev0 }) : !perdus && !enPlusL.length ? r(PASS, 'terrain.ticks.roundtrip', { ticks: na, ...ev0, ...(etatsL.length ? { mesure_etat: 'BDS 1.26.66.1 : enclumes, état différent exécuté' } : {}) })
      : r(perdus + enPlusL.length >= Math.max(1, na) && !(na && perdus < na) ? FAIL : PARTIAL, 'terrain.ticks.roundtrip', { attendus: na, perdus_ou_changes: perdus, en_plus: enPlusL.length, ...ev0, sample: [...cap(perdusL, 4), ...cap(enPlusL, 2).map((t) => `en plus : ${t}`)], ...((perdusL.length <= 4 && enPlusL.length <= 2) || modeExhaustif() ? { sample_complet: true } : {}) })); // (R117) extrait attesté entier, ou entier en mode banc
  }
}
/**
 * Statut de génération d'un chunk de la sortie face au code du registre (FINISHED ou SAME_STATUS:<statut>). Mission 13/12 (M03) : partagé
 * par le terrain et les dimensions personnalisées (avant : `full` → `empty` passait inaperçu dans une dimension personnalisée).
 */
export function jugerGeneration(code, edT, gt, level) {
  if (!gt) return r(FAIL, `terrain.generation.${level}`, { observed: 'chunk-missing' });
  
  const f54 = edT === 'bedrock' ? gt.tags.get('54') : null;
  const vu = edT === 'java' ? String(statutDe(gt.tag) ?? 'absent').replace(/^minecraft:/, '') : `FinalizedState ${f54 && f54.length >= 4 ? f54.readInt32LE(0) : 'absent'}`;
  const ok = code.startsWith('SAME_STATUS:') ? vu === code.slice(12) : fini(edT, gt);
  // Règle 81 : statut Java PLUS AVANCÉ que la source (ex. light → full) = étapes restantes non rejouées (spawn :
  // créatures de départ ; full : post-traitement) ; aucune étape après `features` n'écrit de bloc → MINEUR. Statut
  // moins avancé (le jeu redécorerait) ou autre : grave, inchangé.
  const att = code.startsWith('SAME_STATUS:') ? code.slice(12) : null;
  const sautees = att && ORDRE.indexOf(vu) > ORDRE.indexOf(att) && ORDRE.indexOf(att) >= ORDRE.indexOf('initialize_light') ? ORDRE.slice(ORDRE.indexOf(att) + 1, ORDRE.indexOf(vu) + 1) : null;
  // R128-69 : l'inverse — chunk terminé écrit `light` ou `spawn`. Le jeu n'y pose plus aucun bloc (mêmes preuves) mais rejoue la fin : des créatures de départ,
  // absentes de la source, apparaissent au premier chargement → écart MINEUR, terrain intact. Plus tôt que `light`, il redécorerait : grave, inchangé.
  const rejouees = !att && edT === 'java' && (vu === 'light' || vu === 'spawn') ? ORDRE.slice(ORDRE.indexOf(vu) + 1) : null;
  return (ok ? r(PASS, `terrain.generation.${level}`, edT === 'bedrock' ? { observed: vu } : {}) : r(FAIL, `terrain.generation.${level}`, { observed: vu, ...(att ? { attendu: att } : {}), ...(sautees ? { minor_only: true, note: `étapes non rejouées par le jeu : ${sautees.join(', ')} (créatures de départ, post-traitement) ; aucun bloc perdu` } : {}), ...(rejouees ? { minor_only: true, note: `étapes rejouées par le jeu au premier chargement : ${rejouees.join(', ')} (créatures de départ en plus de la source) ; aucun bloc perdu` } : {}) }));
}
/** Biomes d'une cellule 4×4×4 : toutes les valeurs de la sortie (vb) sont des biomes de la source (va). */
export const biomeConforme = (va, vb) => [...vb].every((x) => va.has(x));
const DIM_NUM = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
const DIM_NAME = { 0: 'minecraft:overworld', 1: 'minecraft:the_nether', 2: 'minecraft:the_end' };
const CROSS_TARGETS = new Set(['minecraft:frame', 'minecraft:glow_frame']); // cadres : bloc en Bedrock, entité en Java
const fluide = (n) => /^minecraft:(flowing_)?(water|lava)$/.exec(n || '')?.[2];
// Audit O2 (06/12/2026) : eau d'un bloc. Java : `waterlogged=true`, ou plante toujours dans l'eau (pas de propriété) ;
// Bedrock : eau en COUCHE 1 — mesuré sur le serveur officiel 1.26.66.1 : herbes marines, varech, colonne de bulles,
// escalier et barrière posés dans l'eau gardent `minecraft:water` en couche 1.
const EAU_IMPLICITE_JAVA = new Set(['minecraft:kelp', 'minecraft:kelp_plant', 'minecraft:seagrass', 'minecraft:tall_seagrass', 'minecraft:bubble_column']);
const EST_EAU = /^minecraft:(flowing_)?water$/;
const derive = (a, b) => DERIVED_JAVA_IDENTITY.some(([x, y]) => (a === x && b === y) || (a === y && b === x));

/** Grille d'un chunk : Map<sy, { noms:Array(4096), etats:Array(4096) }> en ordre Java (y<<8 | z<<4 | x). */
export async function grille(edition, world, dim, cx, cz) {
  const out = new Map(); out.dim = dim;
  if (edition === 'java') {
    const tag = await world.chunk(dim, cx, cz);
    // R115-01 : chunk présent mais non décodé — une grille VIDE marquée, jamais null (null = absent, prouvé)
    if (!tag) return world.chunkIllisible?.(dim, cx, cz) ? Object.assign(new Map(), { chunkIllisible: true }) : null;
    for (const [sy, s] of world.sections(tag)) {
      // Audit r114 (C16) : section que le jeu refuse (indices absents, tableau trop court ou trop long, indice hors palette) —
      // jamais lue comme « palette[0] » ; ses blocs sont perdus pour le jeu (preuve docs/reference/java-preuves-r114-26.3.txt).
      if (s.invalide) { (out.invalides ||= new Map()).set(sy, s.invalide); continue; }
      const noms = new Array(4096), etats = new Array(4096), eau = new Uint8Array(4096);
      // R122e-B1 : l'eau est lue sur l'état COMPLÉTÉ par les défauts du rapport blocks.json 26.3 (fullJavaState), comme l'état lui-même — une entrée de
      // palette sans `Properties` est l'état par défaut, noyé pour les coraux, éventails, cornichons de mer et le conduit (serveur 26.3 : `setblock … tube_coral`
      // → `[waterlogged=true]`). Avant : propriétés BRUTES, source lue « sèche » (349 chunks par convertisseur). Une fois par entrée de palette.
      const parEntree = s.palette.map((p) => { if (!p) return null; const f = fullJavaState(p.name, p.props); return { k: javaStateKey(p.name, p.props), e: (f.props.waterlogged === 'true' && f.known) || EAU_IMPLICITE_JAVA.has(p.name) ? 1 : 0 }; });
      for (let i = 0; i < 4096; i++) { const j = s.idx ? s.idx[i] : 0, p = s.palette[j], q = parEntree[j]; noms[i] = p?.name ?? 'minecraft:air'; etats[i] = q ? q.k : 'minecraft:air'; eau[i] = q ? q.e : 0; } // règle 102 : `waterlogged` sur un bloc qui ne l'a pas = ignoré par le jeu (fullJavaState)
      out.set(sy, { noms, etats, eau });
    }
    out.tag = tag;
    return out;
  }
  const d = DIM_NUM[dim];
  const tags = world.chunkTags(d, cx, cz);
  // Audit r114 (C9) : des clés sans Version ni sous-chunk ne sont pas un chunk pour le jeu (il le génère) — comme absent.
  if (!chunkEnregistre(tags)) return null;
  const liaisons = out.liaisons = world.liaisonsGardees?.(d, cx, cz) === true; // (R128-30)
  for (const k of tags.keys()) {
    if (!k.startsWith('47:')) continue;
    const sy = +k.slice(3); const sc = world.subchunk(d, cx, cz, sy);
    // Constat C-2 : sous-chunk d'un format ancien (versions 0, 2–7) que ce lecteur ne décode pas — jamais lu comme de l'air.
    // Audit O14 (06/12/2026) : seules les versions anciennes que le jeu sait mettre à jour (0, 2–7) restent non jugées ; une
    // version inconnue (10 et plus…) n'est lisible par aucun jeu → lue comme de l'air (les blocs de la source y sont perdus).
    // Audit r114 (C23) : sous-chunk tronqué ou indice hors palette (`corrompu`) = indécodable → perdu, jamais de l'air.
    // Contre-audit r114 (A03) : forme valide hors sauvegarde (identifiants runtime : `nonProuve`) = non décodée, non jugée.
    if (sc?.unsupported) { if (!sc.corrompu && (sc.nonProuve || [0, 2, 3, 4, 5, 6, 7].includes(sc.version))) (out.illisibles ||= new Set()).add(sy); else (out.invalides ||= new Map()).set(sy, sc.corrompu || `version ${sc.version} inconnue`); continue; }
    const l0 = sc?.layers?.[0]; if (!l0) continue;
    const l1 = sc.layers[1];
    const noms = new Array(4096), etats = new Array(4096), eau = new Uint8Array(4096);
    // clé d'état calculée une fois par entrée de palette (avant : une fois par cellule)
    const k0 = l0.palette.map((p) => etatsBedrock(p.name, p.states, liaisons));
    // Audit r114 (I25) : la COUCHE 1 entière (bloc et états), pas seulement « eau ou non ». `c1` = état de la couche 1 de
    // chaque cellule (eau ↔ eau qui coule sous le même nom, comme en couche 0), jugé exactement au retour Bedrock ; une
    // cellule dont la couche 0 est de l'air et la couche 1 un bloc porte CE bloc (avant : lue comme de l'air).
    const k1 = l1 ? l1.palette.map((q) => (q && !AIR_LIKE.has(q.name) ? etatsBedrock(q.name.replace(/^minecraft:flowing_(water|lava)$/, 'minecraft:$1'), q.states, liaisons) : null)) : null;
    const c1 = l1 ? new Array(4096) : null;
    for (let i = 0; i < 4096; i++) {
      const pi = l0.idx ? l0.idx[i] : 0; const p = l0.palette[pi];
      const j = ((i & 15) << 8) | (((i >> 4) & 15) << 4) | (i >> 8); // Bedrock XZY → Java YZX
      noms[j] = p?.name ?? 'minecraft:air';
      etats[j] = p ? k0[pi] : 'minecraft:air';
      if (l1) {
        const qi = l1.idx ? l1.idx[i] : 0; const q = l1.palette[qi];
        if (k1[qi] && AIR_LIKE.has(noms[j])) { noms[j] = q.name; etats[j] = etatsBedrock(q.name, q.states, liaisons); }
        else { eau[j] = q && EST_EAU.test(q.name) ? 1 : 0; if (k1[qi]) c1[j] = k1[qi]; }
      }
    }
    out.set(sy, { noms, etats, eau, c1 });
  }
  out.tags = tags;
  return out;
}
/**
 * R126-T1 — chunk Java 26.x sans `Status` : SerializableChunkData.parse rend null (« missing level data, skipping », jar 26.3) et le jeu repart d'un
 * chunk neuf. Il est donc ABSENT pour le jeu (avant : lu comme terminé). Un monde ancien normalisé porte toujours un statut.
 */
const chunkRejete = (edition, g) => (edition === 'java' && g?.tag?.value && statutDe(g.tag) === undefined ? null : g);
/** `InhabitedTime` nul ou absent (chunk Java) : aucun joueur n'est resté à proximité. */
const jamaisVisite = (g) => [].concat(g.tag.value.InhabitedTime?.value ?? 0).every((x) => Number(x) === 0);
const fini = (edition, g) => {
  if (!g) return false;
  if (edition === 'java') { const st = g.tag?.value?.Status?.value ?? g.tag?.value?.Level?.value?.Status?.value; return st === 'minecraft:full' || st === 'full'; }
  // Règle 88 (audit O5) : chunk Bedrock à sous-chunks = gardé tel quel par le jeu quelle que soit la clé 0x36 (mesuré).
  if ([...(g.tags?.keys() || [])].some((k) => k.startsWith('47:'))) return true;
  const f = g.tags?.get('54'); return chunkEnregistre(g.tags) && !!f && f.length >= 4 && f.readInt32LE(0) === 2;
};

export async function enumerate(ctx) {
  const { source } = ctx; const ed = source.edition; const w = source.world;
  const out = [];
  const ajouter = async (dim, cx, cz, g) => {
    // Audit r114 (C16, C23) : une SOURCE illisible par le jeu ne fait pas un registre (jamais d'effacement silencieux).
    if (g.invalides?.size) throw new Error(`source ${dim} chunk ${cx},${cz} : section(s) ${[...g.invalides.keys()].join(', ')} illisible(s) par le jeu (${[...g.invalides.values()][0]})`);
    let n = 0; for (const s of g.values()) for (const x of s.noms) if (!AIR_LIKE.has(x)) n++;
    // Contre-audit r114 (A28) : sous-chunks de la source que ce lecteur ne décode pas (format ancien, forme runtime) — avant, ils
    // disparaissaient du compte : un chunk dont tout le contenu était illisible devenait un chunk VIDE (non_air 0, aucun aspect de
    // conservation des blocs). Ils restent dans le registre ; leurs blocs sont NON JUGÉS (jamais de l'air, jamais conservés).
    const nIll = g.illisibles?.size || 0;
    // Audit O15 (06/12/2026) : chunk de la source SANS bloc — sujet quand même, pour les ajouts et les biomes (avant : aucun
    // ajout compté dans un chunk vide, ex. vide de l'End, the_void).
    const aspects = n || nIll ? { blocks: { direct: 'EQUIV_ALL', roundtrip: 'EQUAL_ALL' }, added: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' }, states: { direct: 'STATE_TABLE', roundtrip: 'EQUAL_ALL' }, water: { direct: 'SAME_WATER', roundtrip: ed === 'java' ? 'NE:waterlogged-judged-by-states' : 'SAME_LAYER1' }, biomes: { direct: 'SAME_BIOME', roundtrip: 'EQUAL_ALL' } }
      : { added: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' }, biomes: { direct: 'SAME_BIOME', roundtrip: 'EQUAL_ALL' } };
    // Règle 81 (lib/statut-chunk.mjs) : chunk Java non terminé — on juge ce qui est DÉFINITIF selon la pyramide du jeu.
    if (!n && nIll) for (const k of ['blocks', 'states', 'water']) aspects[k] = { direct: 'NE:source-subchunk-format-not-decoded-by-reader', roundtrip: 'NE:source-subchunk-format-not-decoded-by-reader' };
    const cat = ed === 'java' ? await categorieJava(w, dim, cx, cz, g.tag) : { categorie: fini(ed, g) ? 'fini' : 'incomplet' };
    // Contre-audit r114 (A11) : mises à jour programmées contrôlées dans TOUT chunk fini ou définitif (pertes ET ajouts), même
    // quand la source n'en a aucune et même pour un chunk vide (avant : aspect créé seulement si la source en portait).
    const ticksSrc = ticksProgrammes(ed, g);
    if (ticksSrc.illisible) throw new Error(`source ${dim} chunk ${cx},${cz} : mises à jour programmées illisibles`);
    const nt = ticksSrc.length;
    const aspectTicks = { direct: 'NE:scheduled-tick-cross-edition-equivalence-not-measured', roundtrip: 'EQUAL_ALL' };
    // Règle 103 (07/12/2026) : chunk VIDE — sujet seulement s'il est terminé/définitif, et sans aspect génération (s'il manque à
    // la sortie, le jeu le génère lui-même : non jugé, comme le bord de génération de la règle 52).
    if (!n && !nIll) { if (cat.categorie !== 'fini' && cat.categorie !== 'definitif') return; out.push({ family: 'terrain', locator: { dim, chunk: [cx, cz], pos: [cx * 16 + 8, 0, cz * 16 + 8] }, expected: { non_air: 0, ...(nt ? { ticks: nt } : {}) }, aspects: { ...aspects, ticks: aspectTicks } }); return; }
    if (cat.categorie === 'fini') aspects.generation = { direct: 'FINISHED', roundtrip: 'FINISHED' };
    // définitif : à l'aller la sortie Bedrock doit être finalisée (sinon Bedrock redécore par-dessus) ; au retour, MÊME statut
    // Java (réversibilité exacte : un autre statut saute ou refait une étape).
    else if (cat.categorie === 'definitif') aspects.generation = { direct: 'FINISHED', roundtrip: `SAME_STATUS:${cat.statut}` };
    else if (cat.categorie === 'biomes') { for (const k of ['blocks', 'added', 'states', 'water']) { if (!aspects[k]) continue; aspects[k].direct = 'NE:neighbour-decoration-pending'; aspects[k].roundtrip = 'NE:neighbour-decoration-pending'; } }
    // Règle 38 (inchangée avant initialize_light) : contenu naturel pas encore généré.
    else for (const a of Object.values(aspects)) { a.direct = 'NE:natural-content-in-incomplete-chunk'; a.roundtrip = 'NE:natural-content-in-incomplete-chunk'; }
    if (cat.categorie === 'fini' || cat.categorie === 'definitif') aspects.ticks = aspectTicks;
    out.push({ family: 'terrain', locator: { dim, chunk: [cx, cz], pos: [cx * 16 + 8, 0, cz * 16 + 8] }, expected: { non_air: n, ...(nIll ? { sous_chunks_illisibles: nIll } : {}), ...(nt ? { ticks: nt } : {}) }, aspects });
  };
  if (ed === 'java') {
    for (const d of w.dimensions()) { if (DIM_NUM[d.id] === undefined) continue; for await (const { cx, cz } of w.chunks(d.id)) { const g = await grille(ed, w, d.id, cx, cz); if (g) await ajouter(d.id, cx, cz, g); }
      // R115-01 : un chunk illisible de la source garde son sujet (non jugé) — il ne disparaît pas de l'univers
      for (const c of w.chunksIllisibles?.(d.id) || []) { const NE = { direct: 'NE:source-chunk-unreadable', roundtrip: 'NE:source-chunk-unreadable' }; out.push({ family: 'terrain', locator: { dim: d.id, chunk: [c.cx, c.cz], pos: [c.cx * 16 + 8, 0, c.cz * 16 + 8] }, expected: { chunk_illisible: true }, aspects: Object.fromEntries(['blocks', 'added', 'states', 'water', 'biomes', 'ticks', 'generation'].map((a) => [a, { ...NE }])) }); } }
  } else {
    for (const { dim, cx, cz } of w.chunkIds()) { if (!DIM_NAME[dim]) continue; const g = await grille(ed, w, DIM_NAME[dim], cx, cz); if (g) await ajouter(DIM_NAME[dim], cx, cz, g); }
  }
  out.sort((a, b) => a.locator.dim.localeCompare(b.locator.dim) || a.locator.chunk[0] - b.locator.chunk[0] || a.locator.chunk[1] - b.locator.chunk[1]);
  // Audit O15 : chunks à blocs que la SORTIE a et que la source n'a sous aucune forme (un par dimension vanilla).
  for (const dim of Object.keys(DIM_NUM)) out.push({ family: 'terrain', locator: { dim, hors_source: true, pos: [0, 0, 0] }, expected: {}, aspects: { hors_source: { direct: 'NONE_ADDED', roundtrip: 'NONE_ADDED' } } });
  return out;
}

export async function prepare(ctx, subjects = []) {
  if (!subjects.length) return;
  // Pas de repli silencieux (constat E-9) : sans source, aucun verdict de cette famille n'aurait de sens.
  const src = await openSource(ctx.worldId);
  ctx._terrainSource = src;
  // Audit O15 : un cadre Bedrock n'est excusé que là où la source Java a une entité cadre (même bloc).
  ctx._terrainCadres = new Set();
  if (src.edition === 'java') for (const e of await new TargetView({ edition: 'java', world: src.world, label: 'source' }).entitiesIndex()) {
    if (!/^minecraft:(glow_)?item_frame$/.test(e.facts?.id || '') || !e.facts.pos) continue;
    ctx._terrainCadres.add(`${e.dim}|${e.facts.pos.map((v) => Math.floor(v)).join(',')}`);
  }
}

/**
 * Mission 13/12 (H06) — chunks qui EXISTENT pour le jeu, avec la même notion de présence que la grille : Bedrock, clé Version ou sous-chunk
 * (des clés FinalizedState / ActorDigestVersion seules ne font pas un chunk : le jeu le génère) ; Java, chunk décodé. `illisibles` : chunks
 * présents mais non décodés (Java) — état ambigu, jamais absent, jamais vide.
 */
const idsChunks = async (ed, w, dim) => {
  const out = new Set(); out.illisibles = new Set(); if (!w) return out;
  if (ed === 'java') { if (!w.dimensions().some((d) => d.id === dim)) return out; for await (const { cx, cz } of w.chunks(dim)) out.add(`${cx},${cz}`); for (const c of w.chunksIllisibles?.(dim) || []) out.illisibles.add(`${c.cx},${c.cz}`); }
  else for (const { dim: d, cx, cz } of w.chunkIds()) if (DIM_NAME[d] === dim && chunkEnregistre(w.chunkTags(d, cx, cz))) out.add(`${cx},${cz}`);
  return out;
};
async function horsSource(subject, ctx) {
  const src = ctx._terrainSource; const { dim } = subject.locator; const res = { hors_source: {} };
  const dejaSrc = await idsChunks(src.edition, src.world, dim);
  for (const level of ['direct', 'roundtrip']) {
    const view = ctx[level];
    if (!view) { res.hors_source[level] = notEvaluated(REASON.NO_ROUNDTRIP); continue; }
    if (!view.world) { res.hors_source[level] = r(FAIL, 'terrain.hors_source.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN }); continue; }
    let n = 0, partiels = 0; const ex = collecteur(5); let illisibles = 0; const exIll = collecteur(5); // (R117) extraits attestés / empreintés
    const ids = await idsChunks(view.edition, view.world, dim);
    // (H06) chunk présent mais non décodé de part ou d'autre : contenu inconnu (ni ajout certain, ni chunk vide)
    for (const k of ids.illisibles) if (!dejaSrc.has(k)) { illisibles++; exIll.add(k); }
    for (const k of ids) {
      if (dejaSrc.has(k)) continue;
      if (dejaSrc.illisibles.has(k)) { illisibles++; exIll.add(`${k} (source illisible)`); continue; }
      const [cx, cz] = k.split(',').map(Number); const g = await grille(view.edition, view.world, dim, cx, cz); if (!g) continue;
      let b = 0; for (const s of g.values()) for (const x of s.noms) if (!AIR_LIKE.has(x)) b++;
      if (b) { n++; ex.add(`${k} (${b} blocs)`); if (g.invalides?.size || g.illisibles?.size) partiels++; }
      // Contre-audit r114 (A28) : chunk ajouté dont des sections sont illisibles (refusées, corrompues, non décodées) — son contenu
      // est INCONNU, jamais lu comme vide (avant : un chunk ajouté entièrement indécodable laissait `hors_source` PASS).
      else if (g.invalides?.size || g.illisibles?.size) { illisibles++; exIll.add(k); }
    }
    res.hors_source[level] = n ? r(FAIL, `terrain.hors_source.${level}`, { chunks: n, sample: [...ex], ...ex.attestation(), ...(illisibles ? { chunks_illisibles: illisibles, not_judged: illisibles, judged: n } : {}), ...(partiels ? { chunks_en_partie_illisibles: partiels } : {}) })
      : illisibles ? notEvaluated('extra-target-chunk-unreadable', { chunks_illisibles: illisibles, not_judged: illisibles, sample: [...exIll], ...exIll.attestation() })
      : r(PASS, `terrain.hors_source.${level}`);
  }
  return res;
}

/**
 * R128-94 : chunk Java inachevé, jamais visité, absent d'une sortie de même génération. R128-97 (règle 483, vu en jeu : couloir de mine non refait, J03
 * chunk -24,38) : le jeu ne repose un morceau de structure que si le chunk de son DÉBUT le porte encore, ou est lui-même à refaire.
 */
/** Terrain refait par le jeu (règle 480) : même génération, chunk jamais fini ni visité. Les structures dont le début est perdu se jugent à part (chunkRefait). */
export async function terrainRefait(src, view, dim, gs, gt) {
  const srcEd = src.edition;
  const refait = !gt && srcEd === 'java' && !!gs?.tag?.value && !fini('java', gs) && jamaisVisite(gs) && await memeGeneration(srcEd, src.world, view.edition, view.world, dim, { structures: true });
  return refait;
}
/** Terrain ET structures refaits : le début de chaque structure du chunk existe encore dans la sortie, ou son chunk est lui aussi à refaire (règle 483). */
export async function chunkRefait(src, view, dim, cx, cz, gs, gt) {
  if (!await terrainRefait(src, view, dim, gs, gt)) return false;
  for (const [id, x, z] of structuresDuChunk(gs.tag).refs) {
    if (x === cx && z === cz) continue;
    const g = chunkRejete(view.edition, await grille(view.edition, view.world, dim, x, z));
    if (g && !(g.tag && structuresDuChunk(g.tag).debuts.has(id))) return false;
  }
  return true;
}
/** Le même jugement, chunks lus ici (famille des structures). */
export const chunkRefaitEn = async (src, view, dim, cx, cz) => { const gt = chunkRejete(view.edition, await grille(view.edition, view.world, dim, cx, cz)); return gt ? false : chunkRefait(src, view, dim, cx, cz, await grille(src.edition, src.world, dim, cx, cz), gt); };

/**
 * R128-100 (règle 486) : chunk écrit `light` dont le jeu a fini les étapes sans ajouter aucune créature (mesuré, docs/reference/etapes-rejouees-mesurees.v1.json).
 * Vaut pour ce monde, ce chunk, la même graine et un terrain intact ; ailleurs, l'écart reste MINEUR.
 */
const REJOUEES = lireRef('etapes-rejouees-mesurees.v1.json').mondes;
export async function rejoueeSansEffet(v, ctx, src, view, dim, cx, cz, blocs) {
  if (v.status !== FAIL || v.evidence?.observed !== 'light' || !v.evidence.minor_only || blocs?.status !== PASS || !REJOUEES[ctx.worldId]?.chunks.includes(`${dim}|${cx},${cz}`)) return v;
  return await memeGeneration(src.edition, src.world, view.edition, view.world, dim) ? r(PASS, `${v.rule}.replayed-steps-measured`, { observed: 'light', mesure: 'serveur Java : aucune créature ajoutée' }) : v;
}

export async function evaluate(subject, ctx) {
  if (subject.locator.hors_source) return horsSource(subject, ctx);
  const src = ctx._terrainSource; const srcEd = src.edition;
  const { dim, chunk: [cx, cz] } = subject.locator;
  const gs = await grille(srcEd, src.world, dim, cx, cz);
  const bReg = srcEd === 'bedrock' ? bedrockRegistry() : null;
  const res = Object.fromEntries(['blocks', 'added', 'states', 'water', 'biomes'].filter((k) => subject.aspects[k]).map((k) => [k, {}])); // chunk vide : added + biomes
  if (subject.aspects.generation) res.generation = {};
  if (subject.aspects.ticks) res.ticks = {};
  for (const level of ['direct', 'roundtrip']) {
    const view = ctx[level];
    let refait = false; // (R128-94)
    const set = (a, v) => { if (res[a]) res[a][level] = refait && v.status === FAIL && v.evidence?.observed === 'chunk-missing' ? notEvaluated('unfinished-source-chunk-generated-by-target-game', { observed: 'chunk-missing' }) : v; };
    if (!view) { for (const a of Object.keys(res)) set(a, notEvaluated(REASON.NO_ROUNDTRIP)); continue; }
    if (!view.world) { for (const a of Object.keys(res)) set(a, r(FAIL, `terrain.${a}.world-opens`, { observed: REASON.WORLD_DOES_NOT_OPEN })); continue; }
    const same = level === 'roundtrip';
    if (!same && DIM_NUM[dim] === undefined) { for (const a of Object.keys(res)) set(a, notEvaluated('bedrock-has-no-custom-dimension')); continue; }
    const gt = chunkRejete(view.edition, await grille(view.edition, view.world, dim, cx, cz));
    // R128-94 (décision de l'utilisateur du 25/12/2026) : chunk Java INACHEVÉ où aucun joueur n'est resté, absent de la sortie qui garde la même génération : le jeu le
    // refait — retiré des comptes, pour tout convertisseur. Terminé, visité, ou autre génération : perdu, chaque bloc compte.
    refait = await terrainRefait(src, view, dim, gs, gt);
    // R115-01 : chunk de la sortie (ou de la source relue) présent mais non décodé — ni perdu, ni conservé, ni vide
    if (gt?.chunkIllisible || gs?.chunkIllisible) { for (const a of Object.keys(res)) set(a, notEvaluated(gs?.chunkIllisible ? 'source-chunk-unreadable' : 'target-chunk-unreadable', a === 'blocks' && subject.expected.non_air ? { judged: 0, not_judged: subject.expected.non_air } : {})); continue; }
    // Règle 103 : chunk vide de la source absent de la sortie = généré par le jeu de la sortie → non jugé.
    // Audit r114 (C9, remplace la règle 103 trop large) : chunk VIDE de la source absent de la sortie (ou réduit à des clés
    // sans Version ni sous-chunk) = le jeu de la sortie le GÉNÈRE. Équivalent seulement si le générateur de la sortie produit
    // du vide à cet endroit (monde plat sans couche : prouvé par ses réglages) ; un générateur à relief y posera du terrain
    // (sol de bedrock compris) là où la source est vide → ajout. End (vide naturel ou île selon l'endroit) : non prouvé.
    if (!subject.aspects.blocks && !gt) {
      const vide = await generateurVide(view.edition, view.world, dim);
      for (const a of Object.keys(res)) set(a, a !== 'added' ? notEvaluated(vide === true ? 'chunk-regenerated-by-void-generator' : 'empty-source-chunk-generated-by-target-game')
        : vide === true ? r(PASS, `terrain.added.${level}.regenerated-empty`, { observed: 'chunk-missing', note: 'générateur de la sortie : monde plat sans couche — le chunk se régénère vide' })
        : vide === false ? r(FAIL, `terrain.added.${level}.regenerated-with-terrain`, { observed: 'chunk-missing', note: 'le générateur de la sortie posera du terrain là où la source est vide' })
        : notEvaluated('empty-source-chunk-regeneration-not-proven'));
      continue;
    }
    // R122b (décision de l'utilisateur du 18/12/2026, annule R122-C3) : chunk absent de la sortie — CHAQUE élément perdu compte : blocs, états,
    // biomes, mises à jour programmées et génération échouent chacun (comptage multiple, comme avant R122).
    const memo = new Map(), memoEtat = new Map();
    const voisinSortie = async (x, z) => { const m = (view._grillesVoisines ||= new Map()), k = `${dim}|${x}|${z}`; if (!m.has(k)) { if (m.size >= 48) m.delete(m.keys().next().value); m.set(k, chunkRejete(view.edition, await grille(view.edition, view.world, dim, x, z))); } const g = m.get(k); return g?.chunkIllisible ? null : g; }; // (R128-28)
    // (R128-49) marques `PostProcessing` (retour Java) et chunks voisins de la source, lus seulement s'il y a des marques
    const marquesS = srcEd === 'java' ? marquesDe(gs?.tag) : new Set(), // (R128-87) à l'aller aussi : lichens sans appui
      marquesT = same && view.edition === 'java' ? marquesDe(gt?.tag) : new Set();
    const voisinSource = async (x, z) => { const m = (ctx._grillesSource ||= new Map()), k = `${dim}|${x}|${z}`; if (!m.has(k)) { if (m.size >= 48) m.delete(m.keys().next().value); m.set(k, chunkRejete(srcEd, await grille(srcEd, src.world, dim, x, z))); } const g = m.get(k); return g?.chunkIllisible ? null : g; };
    const ok = (s, t) => {
      const k = `${s}\u0000${t}`; let v = memo.get(k);
      if (v === undefined) {
        if (same) v = s === t || (srcEd === 'java' && derive(s, t)) || (srcEd === 'bedrock' && fluide(s) && fluide(s) === fluide(t)) ? 1 : 0; // (R128-32) `flowing_water` n’existe pas en Java 26.3 : lu comme de l’air
        else if (bReg && !bReg.blocks.has(s)) v = 2;
        else { const e = equivalents('block', srcEd, s); v = e.status === 'equivalent' ? ((e.targets || []).includes(t) ? 1 : 0) : 2; }
        memo.set(k, v);
      }
      return v;
    };
    const art = await artefactsRecuperation(ctx, level);
    let ticksFeuilles = null; // (R128-74)
    let jugés = 0, faux = 0, nonJugés = 0, ajoutés = 0, etatsFaux = 0, etatsJugés = 0, artefacts = 0, sansPorteurJava = 0;
    let cibleNonDecodee = 0; const MAX = ctx.preuveComplete ? Infinity : 5; // (R115-06)
    // R117 (contrat A) : extraits par collecteur — attestés entiers, ou empreinte exhaustive de TOUTES les cellules fausses en mode banc (lib/preuve.mjs)
    const exemples = collecteur(MAX), exAjout = collecteur(MAX), exEtats = collecteur(MAX);
    // Rapport F/G (G11) : unités SÉPARÉES — identité (`blocks`), état (`states`), eau / couche 1 (`water`). Avant, le contrôle d'eau d'un
    // bloc d'état inconnu comptait sa cellule comme « état jugé ». `etatsInconnus` : cellules sans référence d'état, comptées.
    let etatsInconnus = 0, eauJugee = 0, eauFausse = 0, eauNA = 0, eauPerdue = 0, horsHauteur = 0, etatsPerdus = 0; const etatsSP = new Set(); // (R128-29)
    const exEau = collecteur(MAX), exclues = {};
    const exclure = (l) => { for (const k of l || []) exclues[k] = (exclues[k] || 0) + 1; };
    const eauFaux = (txt) => { eauFausse++; exEau.add(txt); };
    const ys = [...new Set([...(gs?.keys() || []), ...(gt?.keys() || []), ...(gs?.illisibles || []), ...(gt?.illisibles || [])])].sort((p, q) => p - q);
    // R115-03 : cellules NOMMÉES (index croissant dans le chunk). Univers des états et de l'eau = cellules de la source dont le bloc a une référence
    // d'identité — défini par la source seule ; en sont exclues les cellules que CETTE sortie ne permet pas de juger : bloc non gardé, état sans
    // référence, sous-chunk non décodé. Avant, un bloc non gardé sortait du compte : deux sorties gardant chacune une moitié différente du chunk
    // affichaient les mêmes nombres d'états jugés.
    let cellules = 0, cellulesEau = 0, biomesU = 0; const exBlocs = [], exEtat = [], exEauU = [], scExclus = [], nonGardes = { n: 0 };
    const eauUtile = !!res.water && !String(subject.aspects.water?.[level] || '').startsWith('NE:'); // (retour Java : l'eau est jugée avec l'état)
    const sansRef = (s) => (bReg && !same && !bReg.blocks.has(s)) || (!same && equivalents('block', srcEd, s).status !== 'equivalent');
    for (const sy of ys) {
      const base = (sy + 64) * 4096;
      if (gs?.illisibles?.has(sy)) { nonJugés += 4096; scExclus.push(sy); continue; } // volume de la SOURCE non décodé : hors de l'univers, pour toutes les sorties
      if (gt?.illisibles?.has(sy)) {
        cibleNonDecodee++; scExclus.push(sy); const a = gs?.get(sy);
        for (let i = 0; a && i < 4096; i++) { const s = a.noms[i]; if (AIR_LIKE.has(s) || (!same && srcEd === 'java' && dim === 'minecraft:the_nether' && sy * 16 + (i >> 8) >= 128)) continue; nonJugés++; if (sansRef(s)) continue; cellules++; exBlocs.push(base + i); exEtat.push(base + i); if (eauUtile && (same || !fluide(s))) { cellulesEau++; exEauU.push(base + i); } }
        continue;
      }
      const a = gs?.get(sy), b = gt?.get(sy);
      // R122e-F : lecture de la SORTIE Java dans ce chunk, pour la distance des feuilles que le jeu recalcule (hors du chunk ou section illisible : inconnu)
      const lireDans = (g) => (x, y2, z) => { if (x < 0 || x > 15 || z < 0 || z > 15) return undefined; const s2 = Math.floor(y2 / 16); if (g?.invalides?.has(s2) || g?.illisibles?.has(s2)) return undefined; const sec = g?.get(s2); return sec ? sec.noms[((y2 & 15) << 8) | (z << 4) | x] : 'minecraft:air'; };
      const lireSortie = lireDans(gt), lireSource = lireDans(gs);
      const distanceSortie = (i, y2) => (view.edition === 'java' ? distanceRecalculee(lireSortie, i & 15, y2, (i >> 4) & 15) : null);
      // R128-28 : propriétés que Java calcule des voisins, jugées dans la SORTIE Java de l'aller (chunks voisins lus seulement au besoin, au bord)
      const liaisonsSortie = async (i, y2) => {
        const x = i & 15, z = (i >> 4) & 15, vus = new Map();
        for (const o of VOISINS_LIAISON) { const X = x + o[0], Y = y2 + o[1], Z = z + o[2], g = X >= 0 && X < 16 && Z >= 0 && Z < 16 ? gt : await voisinSortie(cx + Math.floor(X / 16), cz + Math.floor(Z / 16)), sv = Math.floor(Y / 16);
          const k = !g || g.invalides?.has(sv) || g.illisibles?.has(sv) ? undefined : g.get(sv)?.etats[((Y & 15) << 8) | ((Z & 15) << 4) | (X & 15)] ?? 'minecraft:air'; vus.set(o.join(), k === undefined ? undefined : { name: k.replace(/\{.*$/, ''), states: statesDe(k) }); }
        return jugerLiaisonsBedrock({ name: b.noms[i], states: statesDe(b.etats[i]) }, (o) => vus.get(o.join()), (q) => etatsJavaDe(q.name, q.states));
      };
      // (R128-49) état Java relu APRÈS sa marque : propriétés que le jeu recalcule des voisins au premier chargement ; `inconnus` : non établies
      const etatApresMarque = async (g, voisinDe, i, y2) => {
        const lichen = estMultiface(g.get(sy).noms[i]), off = lichen ? SIX : voisinsConnexions(g.get(sy).noms[i]); if (!off) return null; const x = i & 15, z = (i >> 4) & 15, vus = new Map();
        for (const o of off) { const X = x + o[0], Y = y2 + o[1], Z = z + o[2], q = X >= 0 && X < 16 && Z >= 0 && Z < 16 ? g : await voisinDe(cx + Math.floor(X / 16), cz + Math.floor(Z / 16)), sv = Math.floor(Y / 16);
          vus.set(o.join(), !q || q.invalides?.has(sv) || q.illisibles?.has(sv) ? undefined : blocComplet(q.get(sv)?.etats[((Y & 15) << 8) | ((Z & 15) << 4) | (X & 15)] ?? 'minecraft:air')); }
        // lichen : faces sans appui retirées ; plus aucune face tenue = bloc retiré par le jeu (jugé comme une marque à effet, l'état écrit reste comparé)
        if (lichen) { const f = facesSansAppui(blocComplet(g.get(sy).etats[i]), (x2, y3, z2) => vus.get([x2, y3, z2].join())), l = Object.entries(f); let k = g.get(sy).etats[i]; if (l.some(([, v]) => v === false)) for (const [p, v] of l) if (v === true) k = k.replace(`${p}=true`, `${p}=false`); return { k, inconnus: l.filter(([, v]) => v === null).map(([p]) => p), tombe: l.length > 0 && l.every(([, v]) => v === true) }; }
        const c = jugerConnexions(blocComplet(g.get(sy).etats[i]), (o) => vus.get(o.join())); let k = g.get(sy).etats[i]; for (const p of c.faux) k = k.replace(new RegExp(`([\\[,]${p}=)[^,\\]]*`), `$1${c.attendu[p]}`); return { k, inconnus: c.inconnus };
      };
      const connexionsSortie = async (i, y2, source) => {
        const off = voisinsConnexions(b.noms[i]), x = i & 15, z = (i >> 4) & 15; if (!off) return null; const vus = new Map();
        for (const o of off) { const X = x + o[0], Y = y2 + o[1], Z = z + o[2], g = X >= 0 && X < 16 && Z >= 0 && Z < 16 ? gt : await voisinSortie(cx + Math.floor(X / 16), cz + Math.floor(Z / 16)), sv = Math.floor(Y / 16);
          vus.set(o.join(), !g || g.invalides?.has(sv) || g.illisibles?.has(sv) ? undefined : blocComplet(g.get(sv)?.etats[((Y & 15) << 8) | ((Z & 15) << 4) | (X & 15)] ?? 'minecraft:air')); }
        return jugerConnexions(blocComplet(b.etats[i]), (o) => vus.get(o.join()), source);
      };
      for (let i = 0; i < 4096; i++) {
        const s = a ? a.noms[i] : 'minecraft:air'; const t = b ? b.noms[i] : 'minecraft:air';
        const y = sy * 16 + (i >> 8);
        if (!same && srcEd === 'java' && dim === 'minecraft:the_nether' && y >= 128) { if (!AIR_LIKE.has(s)) horsHauteur++; continue; } // (R127) bloc au-dessus du Nether Bedrock : perdu, sans solution
        const pos = () => [cx * 16 + (i & 15), y, cz * 16 + ((i >> 4) & 15)];
        if (AIR_LIKE.has(s)) {
          if (!AIR_LIKE.has(t) && !(srcEd === 'java' && !same && CROSS_TARGETS.has(t) && ctx._terrainCadres?.has(`${dim}|${pos().join(',')}`))) {
            // règle 84 : copie de secours PROUVÉE d'un joueur — comptée à part (world « artefacts_ajoutes »), pas ici
            if (art.positions.size && art.positions.has(`${dim}|${pos().join(',')}`)) { artefacts++; continue; }
            ajoutés++; exAjout.add(`${pos().join(' ')} air -> ${t}`);
          }
          continue;
        }
        const v = ok(s, t);
        if (v === 2) { nonJugés++; continue; }
        jugés++; cellules++; const avecEau = eauUtile && (same || !fluide(s)); if (avecEau) cellulesEau++;
        // R122d-ETAT (décision de l'utilisateur, 19/12/2026 : « chaque bloc, état de bloc… compte » ; « l'état du bloc doit aussi compter à l'aller ») : une
        // cellule dont le bloc est perdu ou remplacé compte dans `blocks` ET dans `states` (état perdu avec le bloc), aux deux niveaux. Avant : hors des états jugés.
        const perdu = () => { nonGardes.n++; etatsJugés++; etatsFaux++; exEtats.add(`${pos().join(' ')} état perdu avec le bloc : ${s} -> ${t}`); if (avecEau) exEauU.push(base + i); };
        const jAvant = etatsJugés, fAvant = etatsFaux; // une cellule compte une fois (état et eau)
        // (R128-87) lichen marqué dont aucune face n'a d'appui : le jeu le retire lui-même au premier chargement (mesuré : 35 sur 35, J01 et J03) — absent de la sortie = même monde
        if (!v && estMultiface(s) && (propsDe(a.etats[i]).waterlogged === 'true' ? t === 'minecraft:water' : AIR_LIKE.has(t)) && marquesS.has(pos().join(',')) && (await etatApresMarque(gs, voisinSource, i, y)).tombe) { etatsJugés++; if (avecEau) eauJugee++; continue; }
        if (!v) { perdu(); faux++; exemples.add(`${pos().join(' ')} ${s} -> ${t}`); continue; }
        // Variante (lit, bannière, pot, chaudron) : la table d'identité accepte toutes les couleurs / plantes (A-7).
        if (!same && A_VARIANTE.test(s)) {
          const p = pos();
          const vs = varianteDe(srcEd, src.world, dim, p, srcEd === 'java' ? { name: s, props: {} } : src.world.blockAt(DIM_NUM[dim], ...p));
          if (vs !== undefined && vs !== 'inconnu') {
            const vt = varianteDe(view.edition, view.world, dim, p, view.edition === 'java' ? { name: t, props: {} } : view.world.blockAt(DIM_NUM[dim], ...p));
            if (vt !== vs) { perdu(); faux++; exemples.add(`${p.join(' ')} ${vs} -> ${vt ?? t}`); continue; }
          }
        }
        if (!same) {
          const mk = `${a.etats[i]}\u0001${b?.etats[i]}`;
          let ve = memoEtat.get(mk);
          if (ve === undefined) {
            const srcB = srcEd === 'java' ? { name: s, props: propsDe(a.etats[i]) } : { name: s, states: statesDe(a.etats[i]) };
            const tgtB = view.edition === 'java' ? { name: t, props: propsDe(b.etats[i]) } : { name: t, states: statesDe(b.etats[i]) };
            const x = etatDirect(srcEd, srcB, tgtB, { liaisons: !!gt?.liaisons }), sp = x ? null : etatSansPorteur(srcEd, srcB, dim); ve = { sp: sp?.perdu ? sp.perdu.join(', ') : null, v: sp?.garde ? 1 : !x || (!x.ok && view.edition === 'bedrock' && stadeNonMesure(x)) ? 2 : x.ok ? 1 : 0, exclues: x?.ok ? x.nonJuge : null }; memoEtat.set(mk, ve); // (R125-D2) stade non mesuré : non jugé
          }
          // (R128-87) lichen marqué : la face sans appui tombe au premier chargement — la sortie peut l'avoir déjà retirée
          if (ve.v === 0 && srcEd === 'java' && estMultiface(s) && marquesS.has(pos().join(','))) { const m = await etatApresMarque(gs, voisinSource, i, y), x = m.k !== a.etats[i] && etatDirect(srcEd, { name: s, props: propsDe(m.k) }, { name: t, states: statesDe(b.etats[i]) }, { liaisons: !!gt?.liaisons }); if (x?.ok) ve = { ...ve, v: 1, exclues: x.nonJuge }; }
          // R122e-F : aller B → J, `distance` de la feuille Java de sortie jugée contre celle que le jeu recalcule (avant : non jugée)
          let feuilleFausse = false, voisinsFaux = null; // (R128-28)
          if (ve.v === 1 && view.edition === 'java' && estFeuille(t)) { const rc = await distanceSortie(i, y), pf = propsDe(b.etats[i]); if (rc !== null && pf.distance !== undefined) { feuilleFausse = pourrit(pf) !== pourrit({ ...pf, distance: rc }); exclure((ve.exclues || []).filter((k) => k !== 'distance')); } else exclure(ve.exclues); }
          else if (ve.v === 1 && view.edition === 'java' && voisinsConnexions(t)) {
            const c = await connexionsSortie(i, y, { name: s, states: statesDe(a.etats[i]) }); exclure((ve.exclues || []).filter((k) => !c.juges.includes(k)));
            if (c.faux.length) voisinsFaux = c.faux.map((p) => `${p}=${c.attendu[p]}`).join(',');
          } else exclure(ve.exclues);
          // (R128-13, R128-29) bedrock de l'End : en Java elle entretient tout feu posé dessus (tag `infiniburn_end`) ; en Bedrock seulement avec `infiniburn_bit` 1 (mesuré :
          // etatSansPorteur). Sous un feu de la source, 0 = ce feu s'éteint : écart. Sans feu dessus : nommé, non jugé.
          let feuEteint = false;
          if (srcEd === 'java' && s === 'minecraft:bedrock' && t === s && dim === 'minecraft:the_end') { const h = y & 15 ? a.noms[i + 256] : gs.get(sy + 1)?.noms[i - 3840]; if (h !== 'minecraft:fire') exclure(['infiniburn_bit']); else feuEteint = Number(statesDe(b.etats[i]).infiniburn_bit) !== 1; }
          // (R128-61) état Java rangé par Bedrock dans le bloc-entité : boîte de Shulker, statue, tête, bloc musical
          let porteFaux = null;
          if (reglePortee(srcEd === 'java' ? s : t) && DIM_NUM[dim] !== undefined) {
            const te = (srcEd === 'java' ? view.world : src.world).blockEntityAt(DIM_NUM[dim], ...pos()), po = ecartPorte(srcEd, srcEd === 'java' ? { name: s, props: propsDe(a.etats[i]) } : { name: t, props: propsDe(b.etats[i]) }, te ? nbtPlain(te) : null);
            if (po?.inconnu) exclure([po.k]); else if (po && !po.ok) porteFaux = `${po.k} ${po.sv} -> ${po.tv}`;
          }
          if (ve.v === 2 && !porteFaux) { etatsInconnus++; exEtat.push(base + i); if (ve.sp) { etatsPerdus++; etatsSP.add(`${s} : ${ve.sp}`); } } else { etatsJugés++; if (!ve.v || feuilleFausse || voisinsFaux || feuEteint || porteFaux) { etatsFaux++; exEtats.add(`${pos().join(' ')} ${a.etats[i]} -> ${b.etats[i]}${feuilleFausse ? ' (distance recalculée par le jeu différente)' : ''}${voisinsFaux ? ` (calculé des voisins : ${voisinsFaux})` : ''}${feuEteint ? ' (feu éternel de l’End : infiniburn_bit 1 attendu)' : ''}${porteFaux ? ` (bloc-entité : ${porteFaux})` : ''}`); } }
        }
        // Audit O10 : eau ↔ eau qui coule admises au retour, mais la profondeur doit être la même (comme la famille block).
        if (same && srcEd === 'bedrock' && s !== t && fluide(s) && fluide(s) === fluide(t)) {
          etatsJugés++;
          const prof = (k) => (srcEd === 'java' ? propsDe(k).level ?? '0' : String(statesDe(k).liquid_depth ?? 0));
          if (prof(a.etats[i]) !== prof(b.etats[i])) { etatsFaux++; exEtats.add(`${pos().join(' ')} ${a.etats[i]} -> ${b.etats[i]}`); }
        }
        // Mission 13/12 (M01) : tête ↔ corps d'une plante (adaptation d'identité légitime) — les propriétés portées par LES DEUX blocs
        // (baies des lianes des cavernes) restent comparées, comme dans la famille block (avant : aucun contrôle d'état ici).
        if (same && s !== t && srcEd === 'java' && derive(s, t)) {
          etatsJugés++; const pa = propsDe(a.etats[i]), pb = propsDe(b.etats[i]);
          const perdues = Object.keys(pa).filter((p) => pb[p] !== undefined && pa[p] !== pb[p] && !(DERIVED_JAVA_PROPERTIES.filter(([re]) => re.test(s)).flatMap(([, x]) => x).includes(p)) && p !== 'age');
          if (perdues.length) { etatsFaux++; exEtats.add(`${pos().join(' ')} ${a.etats[i]} -> ${b.etats[i]}`); }
        }
        if (same && s === t) {
          etatsJugés++;
          // R128-30 : retour Bedrock, chunk qui garde les liaisons écrites — jugées contre ce que le jeu calculerait dans la sortie (la source, elle, est recalculée ou ne les écrit pas)
          const lf = gt?.liaisons && LIEURS.test(s) ? await liaisonsSortie(i, y) : null;
          let ea = a.etats[i], eb = b.etats[i], relu = false;
          if (srcEd === 'java' && (marquesS.size || marquesT.size) && (voisinsConnexions(s) || estMultiface(s))) {
            const p = pos().join(','), sansInconnus = (k, l) => k.replace(/\[(.*)\]$/, (_, x) => `[${x.split(',').filter((kv) => !l.includes(kv.split('=')[0])).join(',')}]`);
            const mA = marquesS.has(p) ? await etatApresMarque(gs, voisinSource, i, y) : null, mB = marquesT.has(p) ? await etatApresMarque(gt, voisinSortie, i, y) : null, flou = [...(mA?.inconnus || []), ...(mB?.inconnus || [])];
            if (mA) { relu = mA.k !== ea; ea = mA.k; } if (mB) eb = mB.k; if (flou.length && ea !== eb) { const pa = propsDe(ea), pb = propsDe(eb); exclure(flou.filter((q) => pa[q] !== pb[q])); ea = sansInconnus(ea, flou); eb = sansInconnus(eb, flou); }
          }
          if (ea !== eb && srcEd === 'java') {
            const der = DERIVED_JAVA_PROPERTIES.filter(([re]) => re.test(s)).flatMap(([, p]) => p);
            const pa = propsDe(ea), pb = propsDe(eb); exclure(der.filter((p) => pa[p] !== pb[p])); // (G12)
            // R122e-F : `distance` d'une feuille — dérivée : la distance que le jeu recalcule dans la sortie vaut la source ; indéterminable : non jugée
            // R128-74 : même devenir (pourrit ou non) que la source, mise à jour en attente comprise (avant : comparée à la seule distance recalculée)
            if (estFeuille(s) && pa.distance !== pb.distance) {
              const tf = (ticksFeuilles ||= [gs, gt].map((g) => new Set(ticksUtiles('java', g).filter((t) => /^bloc\|[a-z_:]*_leaves\|/.test(t)).map(posTick)))), p = pos().join(',');
              const md = await memeDevenir(pa, pb, tf[0].has(p), tf[1].has(p), () => distanceRecalculee(lireSource, i & 15, y, (i >> 4) & 15), () => distanceSortie(i, y));
              if (md !== false) { der.push('distance'); if (md === null) exclure(['distance']); }
            }
            const sans = (k) => k.replace(/\[(.*)\]$/, (_, x) => `[${x.split(',').filter((kv) => !der.includes(kv.split('=')[0])).join(',')}]`);
            ea = sans(ea); eb = sans(eb);
          }
          // Bedrock 1.26.60 : coin d'escalier et connexions de barrière = états que le jeu recalcule des voisins (comme
          // `shape` et les faces Java) ; une sortie qui les écrit (ou non) au retour ne perd rien (contrôle du 06/12/2026).
          if (ea !== eb && srcEd === 'bedrock') {
            const sans = (k) => k.replace(/\{.*\}$/, (x) => { try { const o = JSON.parse(x); for (const c of Object.keys(o)) if (DERIVES_BEDROCK.test(c)) delete o[c]; return JSON.stringify(o); } catch { return x; } });
            { const pa = statesDe(ea), pb = statesDe(eb); exclure(Object.keys({ ...pa, ...pb }).filter((c) => DERIVES_BEDROCK.test(c) && !lf?.juges && String(pa[c]) !== String(pb[c]))); } // (G12)
            ea = sans(ea); eb = sans(eb);
            // (règle 82 : les clés omises sont déjà complétées par le défaut du serveur officiel dans etatsBedrock)
            if (ea !== eb) {
              const oa = statesDe(ea), ob = statesDe(eb);
              // clés que le jeu ne lit pas pour cet état (moitié de porte, mode du panneau suspendu) : non comparées
              // Règle 86 : clé que le bloc n'a pas = effacée par le jeu à la lecture (BDS 1.26.66.1) — retirée de la SORTIE
              // seulement, et seulement si la source n'en a pas (entrée ancienne de la source : mise à jour par le jeu, autre cas).
              const cles86 = bReg?.blocks.has(s) ? clesBedrockValides(s) : null; // registre 1.26.40 ∪ table 1.26.60
              // (bloc connu SANS clé, ex. terre : toute clé de la sortie est étrangère — banc R86r, 07/12)
              if (cles86 && Object.keys(oa).every((c) => cles86.has(c))) for (const c of Object.keys(ob)) if (!cles86.has(c)) delete ob[c];
              const portee = clesPortee(s, oa, true);
              if (portee) for (const c of new Set([...Object.keys(oa), ...Object.keys(ob)])) if (!portee.has(c) && !DERIVES_BEDROCK.test(c)) { delete oa[c]; delete ob[c]; }
              const tri = (o) => JSON.stringify(Object.fromEntries(Object.entries(o).sort()));
              ea = `${s}${tri(oa)}`; eb = `${s}${tri(ob)}`;
            }
          }
          if (ea === eb && lf?.faux.length) { etatsFaux++; exEtats.add(`${pos().join(' ')} ${b.etats[i]} (calculé des voisins : ${lf.faux.join(', ')})`); }
          if (ea !== eb) {
            etatsFaux++; exEtats.add(`${pos().join(' ')} ${relu ? `${ea} (source relue après sa marque PostProcessing)` : a.etats[i]} -> ${b.etats[i]}`);
            // Audit O4 (décision : comme `the_void`, compté et SIGNALÉ) : âge d'un corps de plante Bedrock, que Java ne stocke pas.
            if (srcEd === 'bedrock') { const oa = statesDe(ea), ob = statesDe(eb); const diff = Object.keys({ ...oa, ...ob }).filter((c) => String(oa[c]) !== String(ob[c])); if (diff.length && diff.every((c) => AGE_PLANTE.test(c))) sansPorteurJava++; }
          }
        }
        // Audit O4 : sortie Java — tête d'une plante qui pousse seulement en BOUT de tige (le bloc suivant dans le sens de pousse
        // n'est pas la même plante), corps ailleurs ; sinon le jeu la change à la première mise à jour (aspect, âge).
        // Retour : seulement si la sortie a changé tête ↔ corps (une source identique est reproduite telle quelle).
        if (view.edition === 'java' && (SENS_POUSSE[t] || TETE_DE_CORPS[t]) && !(same && s === t)) {
          const tete = SENS_POUSSE[t] ? t : TETE_DE_CORPS[t]; const corps = CORPS_DE_TETE[tete]; const yy = y + SENS_POUSSE[tete];
          const bs = gt.get(Math.floor(yy / 16)); const suivant = bs ? bs.noms[((yy & 15) << 8) | (i & 255)] : 'minecraft:air';
          const milieu = suivant === tete || suivant === corps;
          if (etatsJugés === jAvant) { etatsJugés++; if (exEtat[exEtat.length - 1] === base + i) { exEtat.pop(); etatsInconnus--; } } // (état sans référence, mais place dans la tige jugée)
          if ((t === tete) === milieu && etatsFaux === fAvant) { etatsFaux++; exEtats.add(`${pos().join(' ')} ${t} ${milieu ? 'au milieu de la tige' : 'en bout de tige'}`); }
        }
        // Audit O2 : eau du bloc gardé — perte ou ajout d'eau = état faux. Retour Java : `waterlogged` est déjà dans l'état.
        const couche1 = same && srcEd === 'bedrock' && b && (a.c1 || b.c1); let eauVue = false;
        if (!fluide(s) && b && !(same && srcEd === 'java')) {
          const attendue = a.eau[i]; let vue = b.eau[i], juge = true;
          if (!same && view.edition === 'java') { if (EAU_IMPLICITE_JAVA.has(t)) vue = 1; else if (!javaRegistry().blocks.get(t)?.properties?.waterlogged) juge = false; } // bloc Java qui ne peut pas être noyé : non applicable
          if (!juge) { eauNA++; if (attendue) eauPerdue++; }
          else if (!couche1) { eauJugee++; eauVue = true; if (attendue !== vue) eauFaux(`${pos().join(' ')} ${s} eau ${attendue} -> ${vue}`); }
        }
        // Audit r114 (I25) : retour d'une source Bedrock — la couche 1 revient IDENTIQUE (bloc et états : profondeur d'une eau
        // qui coule, plante sous la neige…), pas seulement « eau ou non ». Une cellule compte une fois.
        // (R115-03) toute cellule gardée est jugée, fluide compris et même égale : l'univers ne dépend plus de ce que la sortie écrit
        if (couche1 || (same && srcEd === 'bedrock' && b && fluide(s))) { eauJugee++; eauVue = true; }
        if (couche1 && (a.c1?.[i] ?? null) !== (b.c1?.[i] ?? null)) {
          eauFaux(`${pos().join(' ')} couche 1 : ${a.c1?.[i] ?? 'rien'} -> ${b.c1?.[i] ?? 'rien'}`);
        }
        if (avecEau && !eauVue) exEauU.push(base + i);
      }
    }
    const verdict = (n, tot, regle, ev) => (n === 0 ? r(PASS, regle, ev) : r(n >= tot ? FAIL : PARTIAL, regle, ev));
    // Audit r114 (C8, C16, C23) : aucune section de la SORTIE non lue ne laisse un PASS. Section refusée par le jeu ou
    // indécodable (`invalides`) : ses blocs sont déjà comptés perdus, et le verdict n'est jamais PASS même si la source y est
    // vide ; section d'un format ancien que le jeu lit mais pas ce lecteur (`illisibles`) : sans écart ailleurs, NON ÉVALUÉ.
    const refusees = gt?.invalides?.size ? Object.fromEntries(gt.invalides) : null;
    const nonDecode = cibleNonDecodee ? { reason: 'target-subchunk-format-not-decoded-by-reader', sous_chunks: cibleNonDecodee } : null;
    const uB = { unites: unites('cellules-source', cellules, exBlocs) }, haut = horsHauteur ? { sans_porteur_count: horsHauteur, sans_porteur: ['blocs au-dessus de y = 127 dans le Nether'] } : {}; // (R127)
    set('blocks', !gt ? r(FAIL, `terrain.blocks.${level}`, { observed: 'chunk-missing', wrong: faux, judged: jugés, not_judged: nonJugés, ...uB })
      : refusees && !faux ? r(PARTIAL, `terrain.blocks.${level}.unreadable-section`, { judged: jugés, wrong: 0, not_judged: nonJugés, ...uB, sections_illisibles_par_le_jeu: refusees })
      : nonDecode && !faux ? notEvaluated(nonDecode.reason, { judged: jugés, not_judged: nonJugés, sous_chunks: nonDecode.sous_chunks, ...uB })
      : jugés ? verdict(faux, jugés, `terrain.blocks.${level}`, { judged: jugés, wrong: faux, not_judged: nonJugés, ...uB, ...haut, ...(refusees ? { sections_illisibles_par_le_jeu: refusees } : {}), ...(exemples.length ? { sample: [...exemples], ...exemples.attestation() } : {}) })
        : notEvaluated('no-block-with-identity-reference', { not_judged: nonJugés, ...haut }));
    // Mission 13/12 (H07) : sous-chunks de la SOURCE non décodés — leur volume n'est ni de l'air ni jugé : sans ajout ailleurs, NON ÉVALUÉ.
    const srcNonDecode = gs?.illisibles?.size || 0;
    // R115-02 : volumes inconnus (source ou sortie non décodées) comptés dans TOUS les cas, à côté d'un ajout certain compris
    const volumeInconnu = scExclus.length * 4096; const njA = volumeInconnu ? { not_judged: volumeInconnu, ...(srcNonDecode ? { sous_chunks_source: srcNonDecode } : {}), ...(nonDecode ? { sous_chunks: nonDecode.sous_chunks } : {}) } : {}; const uA = { unites: unites('cellules-air-de-la-source', null, scExclus.map((y) => `sous-chunk ${y}`)) };
    if (!ajoutés && srcNonDecode && !(gt && (refusees || nonDecode))) set('added', notEvaluated('source-subchunk-format-not-decoded-by-reader', { ...njA, ...uA }));
    else set('added', !ajoutés && gt && (refusees || nonDecode) ? notEvaluated(refusees ? 'target-section-unreadable-by-game' : nonDecode.reason, { ...(refusees ? { sections_illisibles_par_le_jeu: refusees } : {}), ...njA, ...uA }) : ajoutés ? r(FAIL, `terrain.added.${level}`, { added: ajoutés, sample: [...exAjout], ...exAjout.attestation(), ...njA, ...uA, ...(artefacts ? { copie_de_secours_comptee_dans_world: artefacts } : {}) }) : r(PASS, `terrain.added.${level}`, { ...uA, ...(artefacts ? { copie_de_secours_comptee_dans_world: artefacts } : {}) }));
    // R115-03, R115-07 : états non jugés = sans référence + blocs non gardés + sous-chunks non décodés ; les trois parts dites, l'ensemble identifié
    const evE = { judged: etatsJugés, not_judged: cellules - etatsJugés, ...(nonGardes.n ? { dont_blocs_non_gardes: nonGardes.n } : {}), ...(etatsPerdus ? { sans_porteur_count: etatsPerdus, sans_porteur: cap([...etatsSP].sort(), 12) } : {}), unites: unites('cellules-source', cellules, exEtat) };
    set('states', !gt ? r(FAIL, `terrain.states.${level}`, { observed: 'chunk-missing', wrong: etatsFaux, judged: etatsJugés }) : !etatsFaux && nonDecode ? notEvaluated(nonDecode.reason, { sous_chunks: nonDecode.sous_chunks, ...evE }) : etatsJugés ? verdict(etatsFaux, etatsJugés, `terrain.states.${level}`, { wrong: etatsFaux, ...evE, ...(Object.keys(exclues).length ? { proprietes_non_jugees: exclues } : {}), ...(sansPorteurJava ? { sans_porteur_java: sansPorteurJava } : {}), ...(exEtats.length ? { sample: [...exEtats], ...exEtats.attestation() } : {}) }) : etatsInconnus ? notEvaluated('no-state-reference-for-any-kept-block', evE) : notEvaluated('no-block-kept', cellules ? evE : {}));
    const evW = { judged: eauJugee, ...(cellulesEau - eauJugee - eauNA > 0 ? { not_judged: cellulesEau - eauJugee - eauNA } : {}), ...(eauNA ? { non_applicable: eauNA } : {}), ...(eauPerdue ? { sans_porteur_count: eauPerdue, sans_porteur: ['eau d’un bloc que Java ne sait pas noyer'] } : {}), unites: unites('cellules-source-eau', cellulesEau, exEauU) };
    set('water', !gt ? notEvaluated('chunk-missing-judged-by-blocks') : eauJugee ? (eauFausse || !nonDecode ? verdict(eauFausse, eauJugee, `terrain.water.${level}`, { wrong: eauFausse, ...evW, ...(exEau.length ? { sample: [...exEau], ...exEau.attestation() } : {}) }) : notEvaluated(nonDecode.reason, { ...evW, sous_chunks: nonDecode.sous_chunks })) : notEvaluated('no-block-kept', cellulesEau ? evW : {}));
    if (res.biomes) {
      const bs = biomes(srcEd, gs, dim), bt = biomes(view.edition, gt, dim);
      let j = 0, f = 0, nj = 0, sansPorteurNJ = 0, parGroupe = 0; const ex = collecteur(4), exB = []; // (R117) extrait attesté / empreinté
      for (const [sy, a] of [...bs].sort((p, q) => p[0] - q[0])) {
        const b = bt.get(sy);
        // Audit O9 : retour d'une source Bedrock = les 4 096 valeurs de la pile, pas le recoupement des ensembles d'une cellule.
        let diffCell = null;
        if (same && srcEd === 'bedrock' && bs.brut?.get(sy) && bt.brut?.get(sy)) {
          const x = bs.brut.get(sy), y2 = bt.brut.get(sy); diffCell = new Uint8Array(64);
          // R122c-B4 (contre-audit n° 6, décision de l'utilisateur) : le retour passe par Java, qui ne stocke qu'UN biome par cellule 4×4×4 (sections
          // `biomes` : 64 valeurs) — aucun convertisseur n'est pénalisé pour une précision que Java ne peut pas porter. Règle d'échantillonnage retenue :
          // dans chaque cellule, toute valeur rendue doit être l'une des valeurs que la SOURCE porte dans cette cellule (même règle qu'à l'aller B → J,
          // « compatibilité de cellule ») ; une cellule uniforme à la source reste donc jugée exactement. Avant (audit O9) : égalité bloc par bloc des
          // 4 096 valeurs — B03 : 71 chunks en échec pour Chunker, UMT et je2be (« 35|188 -> 35 »), WorldSwitch 0 grâce à son archive.
          const S = Array.from({ length: 64 }, () => new Set()), Sinc = new Uint8Array(64), cel = (i) => (((i & 15) >> 2) << 4) | ((((i >> 4) & 15) >> 2) << 2) | ((i >> 8) >> 2);
          for (let i = 0; i < 4096; i++) { if (x[i] === bs.inconnu) Sinc[cel(i)] = 1; else S[cel(i)].add(x[i]); }
          // (A24) valeur inconnue d'un côté : cellule non jugée (2), jamais égale ni différente ; (F18) une différence PROUVÉE (valeur absente d'une cellule
          // source entièrement connue) survit à une valeur inconnue de la sortie dans la même cellule
          for (let i = 0; i < 4096; i++) { const c = cel(i); if (y2[i] === bt.inconnu || (Sinc[c] && !S[c].has(y2[i]))) { if (diffCell[c] !== 1) diffCell[c] = 2; } else if (!S[c].has(y2[i])) diffCell[c] = 1; }
        }
        for (let c = 0; c < 64; c++) {
          if (!same && srcEd === 'java' && dim === 'minecraft:the_nether' && sy * 16 >= 128) continue;
          // Une valeur Java, ou l'ensemble des valeurs Bedrock de la cellule : même biome si les deux ensembles se recoupent.
          const ens = (ed, v) => { const l = v instanceof Set ? [...v] : [v]; const m = l.map((x) => (same ? x : versCommun(ed, x))); const e = new Set(m.filter((x) => x !== undefined)); e.inconnu = m.includes(undefined); return e; };
          // Pile de biomes non écrite par la sortie (Data3D plus court que la dimension) : non jugée, jamais « absente ».
          biomesU++; const exclue = () => { nj++; exB.push((sy + 64) * 64 + c); };
          if (!b && gt && bt.size) { exclue(); continue; }
          let va = ens(srcEd, a[c]); let vb = b ? ens(view.edition, b[c]) : null;
          // R122c-B3 (contre-audit n° 6, décision de l'utilisateur) : retour Java — un biome que Bedrock ne porte pas (`the_void` : aucun biome équivalent
          // dans le registre Bedrock 1.26.70, vanilla-data mojang-biome.d.ts) n'est PAS jugé, motif « sans porteur Bedrock », comme les états Bedrock
          // sans porteur Java à l'aller ; les sous-biomes de l'End, que Bedrock confond en `the_end` (seul biome de l'End du registre 1.26.70), sont
          // jugés PAR GROUPE (même identifiant Bedrock) : la distinction n'a pas de porteur, le groupe en a un. Avant (règle 83) : jugés exactement —
          // J04 retour 15 540 cellules-chunks en échec pour WorldSwitch et Chunker, 15 611 pour UMT ; J02 7 433 / 7 433 / 7 542.
          // (R127) à l'aller, le même biome est une perte sans solution : compté à part, jamais « nom non prouvé ».
          if (!same && srcEd === 'java' && typeof a[c] === 'string' && !JAVA_AVEC_EQUIVALENT.has(a[c])) { sansPorteurNJ++; exclue(); continue; }
          if (same && srcEd === 'java') {
            if ([...va].some((x) => !JAVA_AVEC_EQUIVALENT.has(String(x)))) { sansPorteurNJ++; exclue(); continue; }
            if ([...va].some((x) => CONFONDUS.has(versCommun('java', x)))) { const grp = (e) => { const o = new Set([...e].map((x) => versCommun('java', x) ?? `?${x}`)); o.inconnu = e.inconnu; return o; }; va = grp(va); vb = vb && grp(vb); parGroupe++; }
          }
          // Rapport F/G (F18) : différences certaines et valeurs inconnues séparées. Une valeur connue de la sortie qui n'est dans AUCUNE
          // valeur de la source (toutes connues) est un écart, même si une autre valeur de la cellule est inconnue (avant : cellule entière
          // « non jugée »).
          const certaine = diffCell ? diffCell[c] === 1 : vb ? !va.inconnu && [...vb].some((x) => !va.has(x)) : true;
          if (!certaine && (va.inconnu || vb?.inconnu || (diffCell && diffCell[c] === 2))) { exclue(); continue; }
          if (va.inconnu && !va.size) { exclue(); continue; }
          // Retour = réversibilité EXACTE (règle 83) : un biome que le format Bedrock standard ne peut pas porter (`the_void`, sans
          // équivalent ; sous-biomes de l'End, confondus en `the_end`) reste jugé exactement ; l'écart est seulement SIGNALÉ
          // (`sans_porteur_bedrock`), jamais excusé — un convertisseur peut le garder ailleurs pour le retour.
          // Audit r114 (I1) : TOUTES les valeurs de la sortie dans la cellule doivent être un biome de la source (avant : une
          // seule valeur commune suffisait — J→B : 1 position Bedrock juste sur 64). J→B : les 64 positions portent le biome de
          // la cellule Java ; B→J : la valeur Java est l'une de celles de la cellule Bedrock (résolution 4×4×4 de Java).
          j++; if (certaine || (!diffCell && !biomeConforme(va, vb))) {
            f++; ex.add(`${cx * 16 + (c & 3) * 4} ${sy * 16 + (c >> 4) * 4} ${cz * 16 + ((c >> 2) & 3) * 4} ${[...va].join('|')} -> ${vb ? [...vb].join('|') : 'absent'}`); }
        }
      }
      // Contre-audit r114 (A24) : à l'aller B→J, « le biome Java est l'un de ceux de la cellule Bedrock » mesure la COMPATIBILITÉ
      // (perte de résolution 4×4×4 intrinsèque), pas la fidélité spatiale de la réduction — dit dans la preuve (`mesure`).
      const mesure = srcEd === 'bedrock' ? { mesure: 'compatibilite-cellule-4x4x4' } : {}; // (R122c-B4) le retour d'une source Bedrock aussi
      const npb = sansPorteurNJ && !same ? { sans_porteur_count: sansPorteurNJ, sans_porteur: ['biome sans équivalent Bedrock'] } : sansPorteurNJ ? { sans_porteur_bedrock_non_juges: sansPorteurNJ } : {}, grp = parGroupe ? { juges_par_groupe_bedrock: parGroupe } : {}; // (R122c-B3)
      const njB = same ? nj : nj - sansPorteurNJ; // (R127) sans porteur ≠ non jugé : trois parts sans recouvrement
      const uBio = { unites: unites('cellules-de-biome', biomesU, exB) };
      const biomesIllisibles = { ...(bs.invalides?.size ? { biomes_source_illisibles: Object.fromEntries(bs.invalides) } : {}), ...(bt.invalides?.size ? { biomes_sortie_illisibles: Object.fromEntries(bt.invalides) } : {}) };
      // R127-11 : chunk INACHEVÉ de la source (ses blocs ne sont pas jugés) absent de la sortie — le jeu le génère ; même graine et même générateur : pas
      // une perte démontrée. Autre graine ou autre générateur : ses biomes sont perdus.
      const regenere = !gt && String(subject.aspects.blocks?.direct).startsWith('NE:neighbour-decoration-pending') && await memeGeneration(srcEd, src.world, view.edition, view.world, dim);
      set('biomes', regenere ? notEvaluated('unfinished-source-chunk-generated-by-target-game', { observed: 'chunk-missing' }) : !gt ? r(FAIL, `terrain.biomes.${level}`, { observed: 'chunk-missing', wrong: f, judged: j }) : j ? (f === 0 ? r(PASS, `terrain.biomes.${level}`, { judged: j, ...(njB ? { not_judged: njB } : {}), ...uBio, ...mesure, ...npb, ...grp, ...biomesIllisibles }) : r(f >= j ? FAIL : PARTIAL, `terrain.biomes.${level}`, { judged: j, wrong: f, not_judged: njB, ...uBio, ...npb, ...grp, ...mesure, ...biomesIllisibles, sample: [...ex], ...ex.attestation() })) : notEvaluated(sansPorteurNJ && sansPorteurNJ === nj ? 'biome-without-bedrock-carrier' : 'biome-id-without-proven-name', { ...(nj ? { judged: 0 } : {}), not_judged: njB, ...uBio, ...(same ? {} : npb), ...biomesIllisibles }));
    }
    if (res.ticks) {
      const voisinsDe = async () => { const m = new Map(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) m.set(`${cx + a},${cz + b}`, await voisinSource(cx + a, cz + b)); return m; };
      if (!same) set('ticks', notEvaluated('scheduled-tick-cross-edition-equivalence-not-measured'));
      // Vérification V1 : chunk absent — il n'y a de mise à jour PERDUE que si la source en avait (avant : 1 267 sujets vides de J05
      // comptés en échec, en plus de la perte réelle du chunk).
      else if (!gt) { const l = ticksUtiles(srcEd, gs); if (!l.illisible && marquesS.size) { const p = new Set(l.map(posTick)); l.push(...[...marquesUtiles(gs, await voisinsDe()).utiles].filter((x) => !p.has(x))); } // (R128-49)
        set('ticks', l.length ? r(FAIL, 'terrain.ticks.roundtrip', { observed: 'chunk-missing', attendus: l.length, perdus_ou_changes: l.length }) : notEvaluated('chunk-missing-no-scheduled-tick-in-source')); }
      else set('ticks', jugerTicksRetour(srcEd, gs, view.edition, gt, marquesS.size ? await voisinsDe() : null));
    }
    if (res.generation) set('generation', await rejoueeSansEffet(jugerGeneration(String(subject.aspects.generation[level] || ''), view.edition, gt, level), ctx, src, view, dim, cx, cz, res.blocks?.[level]));
  }
  // Codes du registre (NE / NA) : ils l'emportent, comme dans les autres familles.
  for (const [a, spec] of Object.entries(subject.aspects)) for (const level of ['direct', 'roundtrip']) {
    const c = String(spec[level] || '');
    if (c.startsWith('NE:') && res[a]) res[a][level] = notEvaluated(c.slice(3));
  }
  return res;
}
