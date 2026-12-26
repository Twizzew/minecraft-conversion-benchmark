// Famille "donnees" (MCCB 2026-12, audit du 05/12/2026 : constats A-12 et A-15) : les ENREGISTREMENTS DE MONDE qu'aucune
// autre famille ne lisait — images des cartes, combat du dragon, liaisons des portails, événements de créatures, villages
// Bedrock (lits, postes, cloches réservés), points d'intérêt Java, et tout autre enregistrement nommé de la base Bedrock.
//   • carte (image) : aller — une carte de l'autre édition au même centre, à la même échelle, dans la même dimension, et
//     la même image pixel par pixel (palette Java lue dans le jeu : docs/reference/java-map-colors.v1.json ; un pixel
//     Bedrock est ramené à la couleur Java la plus proche ; transparent = inexploré) ; retour — identique ;
//   • combat du dragon : dragon tué, déjà tué, portails de l'End (ordre), sortie (Bedrock `TheEnd` ↔ Java
//     `ender_dragon_fight`) ;
//   • portails : chaque liaison Bedrock ↔ un point d'intérêt Java `nether_portal` au même endroit (et l'inverse) ;
//   • événements : patrouilles, marchand ambulant (Bedrock `mobevents` ↔ règles Java `spawn_patrols`,
//     `spawn_wandering_traders`) ;
//   • village Bedrock : chaque lit / poste / cloche réservé (`VILLAGE_*_POI`) ↔ un point d'intérêt Java à la même place ;
//   • points d'intérêt Java : chaque enregistrement ↔ son équivalent Bedrock quand il en a un (portail, village) ;
//   • tout autre enregistrement : aller sans équivalent dans l'autre édition (NOT_APPLICABLE, liste ci-dessous) ;
//     retour — identique.
import { cap, capPaire, modeExhaustif, empreinteListe, valeursDe } from '../lib/preuve.mjs';
import { enregistrementUnique, etatInconnu } from '../lib/bedrock/world.mjs';
import { affectation, appariementMaximal } from '../lib/appariement.mjs';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { plain, semantic, semanticLibre, scalaireClassique } from '../lib/nbt.mjs';
import { r, notEvaluated, PASS, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { openSource, mondeSource } from '../lib/open.mjs';
import { couleurFidele } from '../lib/cartes.mjs';
import { NBT_ATTENDU } from '../lib/bedrock/world.mjs';

const PALETTE = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/java-map-colors.v1.json', import.meta.url)), 'utf8')).argb;
const DIMS = ['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end'];
const DIM_B = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };
// Enregistrements Bedrock sans équivalent Java (le jeu Java ne garde rien de semblable) : aller NOT_APPLICABLE.
const BEDROCK_SEUL = /^(AutonomousEntities|BiomeData|LevelChunkMetaDataDictionary|WorldClocks|schedulerWT|Overworld|Nether|chunk_loaded_request_.*|VILLAGE_.*_(INFO|DWELLERS|PLAYERS))$/;
// Lus par une famille spécialisée (player, scoreboard, world). Rapport F/G (G17, invariant « chaque exclusion générique = une prise en
// charge réelle ») : `mVillages`, `dimension<N>` et `idcounts`, exclus sans lecteur, repassent par le contrôle générique.
const IGNORES = /^(~local_player|player_.*|scoreboard|tickingarea_.*|game_flatworldlayers)$/;
// R128 : `player_<compte>` = { MsaId, SelfSignedId, ServerId } — le lien qui rend SON personnage (`player_server_<id>`) à un joueur qui se connecte. Avant : exclu
// avec les joueurs, lu par personne ; un personnage gardé mais sans lien est perdu pour son joueur.
const LIEN_COMPTE = /^player_(?!server_)/;
export const lienCompte = (w, k) => { const d = bedrockNomme(w, k); return d && typeof d.ServerId === 'string' && d.ServerId ? { compte: String(d.MsaId || d.SelfSignedId || k.slice(7)), personnage: d.ServerId, existe: w.named.has(d.ServerId) } : null; };
export function verdictLienCompte(e, w) {
  if (!e.existe) return notEvaluated('source-account-link-points-to-no-character');
  const cles = [...w.named.keys()].filter((k) => LIEN_COMPTE.test(k)), l = cles.map((k) => (illisible(w, k) ? null : lienCompte(w, k))).filter(Boolean).find((x) => x.compte === e.compte);
  if (l) return l.existe ? r(PASS, 'donnees.record.roundtrip.account-link') : r(FAIL, 'donnees.record.roundtrip.account-link', { observed: 'le lien mène à un personnage absent', personnage: l.personnage });
  if (cles.some((k) => illisible(w, k))) return notEvaluated('target-record-unreadable');
  return [...w.named.keys()].some((k) => k.startsWith('player_server_')) ? r(FAIL, 'donnees.record.roundtrip.account-link', { observed: 'absent', note: 'personnage présent mais relié à aucun compte' }) : notEvaluated('character-lost-judged-by-player');
}
// Points d'intérêt Java dont Bedrock garde l'équivalent : portail (liaisons) et lits / postes / cloche (villages).
const POI_PORTAIL = 'minecraft:nether_portal';
// (R125-FP24) un enregistrement dont TOUTES les feuilles sont des listes ou des composés vides (au moins une liste) ne porte aucune donnée.
export const verdictBrutAbsent = (e) => (e.sem === '{}' ? notEvaluated('record-not-nbt') : enregistrementVide(e.sem) ? r(NOT_APPLICABLE, 'donnees.record.roundtrip.empty-record', { expected: e.sem }) : r(FAIL, 'donnees.record.roundtrip', { observed: 'absent' })); // (R125-T4, R125-FP24)
// R128-56 (7e audit) : enregistrements que le serveur officiel 1.26.70.3 recrée à l'ouverture (docs/reference/bedrock-enregistrements-recrees-1.26.70.txt).
//   • BiomeData : la même liste (15 biomes) pour les 17 mondes relus, sources comprises — absent = sans effet tant que la source ne porte que ces valeurs ;
//   • WorldClocks : l'horloge de l'Overworld repart du `Time` de level.dat — conservée si ce temps est celui de la source et que l'horloge n'est pas en pause.
const NEIGE = { 10: 0.125, 11: 0.125, 12: 0.25, 13: 0.375, 26: 0.125, 30: 0.125, 31: 0.125, 46: 0.125, 47: 0.125, 140: 0.5, 182: 0.125, 183: 0.125, 184: 0.125, 185: 0.125, 196: 0.125 };
const nombre = (x) => Number(String(x).replace(/^\u0001[a-z]+:/, ''));
export function enregistrementRecree(cle, sem, temps) {
  let v; try { v = JSON.parse(sem); } catch { return null; }
  if (cle === 'BiomeData') return Object.keys(v).join() === 'list' && Array.isArray(v.list) && v.list.every((x) => NEIGE[nombre(x.id)] === nombre(x.snowAccumulation)) ? r(NOT_APPLICABLE, 'donnees.record.roundtrip.recreated-by-game') : null;
  if (cle !== 'WorldClocks' || temps === undefined || temps === null || v.clocks?.length !== 1) return null;
  const h = v.clocks[0]; return h.Name === 'minecraft:overworld' && nombre(h.IsPaused) === 0 && nombre(h.Time) === Number(temps) ? r(PASS, 'donnees.record.roundtrip', { note: 'horloge recréée par le jeu depuis le Time de level.dat' }) : null;
}
// Prochain marchand ambulant : le jeu recrée l'enregistrement, seule la date du prochain passage change — MINEUR.
const mineur = (cle) => (cle === 'schedulerWT' ? { minor_only: true, note: 'seule la date du prochain marchand ambulant change' } : {});
export const enregistrementVide = (sem) => { let v; try { v = JSON.parse(sem); } catch { return false; } let liste = false;
  const vide = (x) => (Array.isArray(x) ? (liste = true, x.length === 0) : x && typeof x === 'object' ? Object.values(x).every(vide) : false);
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && vide(v) && liste; };
const POI_VILLAGE = /^minecraft:(home|meeting|armorer|butcher|cartographer|cleric|farmer|fisherman|fletcher|leatherworker|librarian|mason|shepherd|toolsmith|weaponsmith)$/;

// ── lecteurs ─────────────────────────────────────────────────────────────
function bedrockNomme(w, k) { const e = enregistrementUnique(w, k); return e.etat === 'lu' ? plain(e.doc) : null; } // (R116 N04) jamais le premier de plusieurs documents différents
// Rapport F/G (F09) : enregistrement Bedrock présent dont ce lecteur ne décode pas les octets — jamais « absent ».
const illisible = (w, k) => etatInconnu(enregistrementUnique(w, k)); // (R116 N04) illisible ou contradictoire : contenu inconnu
/**
 * Rapport F/G (F11) — image VALIDÉE avant toute comparaison. Java 26.3 (mesuré, docs/reference/java-preuves-fg-26.3.txt § 1) : sans
 * `colors` la carte est REFUSÉE par le jeu (perdue : `refusee`) ; toute longueur autre que 16 384 donne une image vierge
 * (`longueur`, lue comme le jeu la lit). Bedrock : effet d'une longueur autre que 65 536 non mesuré → image non jugeable (`invalide`).
 * Avant : les trois cas étaient lus comme une image vierge valable, donc « identiques ».
 * Propriétés en jeu : verrouillée, suivi de la position, suivi illimité (défauts Java mesurés), bannières marquées.
 */
const carteJava = (id, d) => {
  const brut = d.colors === undefined ? null : Buffer.from((d.colors || []).map((v) => v & 255));
  const bonne = brut && brut.length === 16384;
  return { id, scale: Number(d.scale ?? 0), x: Number(d.xCenter), z: Number(d.zCenter), dim: String(d.dimension ?? 'minecraft:overworld'), colors: bonne ? brut : Buffer.alloc(16384), ...(brut === null ? { refusee: true } : !bonne ? { longueur: brut.length } : {}),
    props: { verrouillee: Number(d.locked ?? 0) ? 1 : 0, suivi: Number(d.trackingPosition ?? 1) ? 1 : 0, suivi_illimite: Number(d.unlimitedTracking ?? 0) ? 1 : 0 }, bannieres: (d.banners || []).map((b) => JSON.stringify(b)).sort() };
};
async function javaMaps(w) {
  const out = []; // R115-13 : inventaire commun (JavaWorld.cartes) — une entrée par identifiant, collisions contradictoires comme des lectures impossibles
  for (const x of (await w.cartes?.()) || []) {
    if (x.etat !== 'lu') { (out.illisibles ||= []).push(x.id); if (x.etat === 'contradictoire') (out.contradictoires ||= []).push(x.id); continue; }
    const c = carteJava(x.id, x.data); if (c.refusee) (out.refusees ||= []).push(x.id); else out.push(c);
  }
  return out;
}
const carteBedrock = (id, d) => {
  const colors = Buffer.from((d.colors || []).map((v) => v & 255));
  return { id, scale: Number(d.scale ?? 0), x: Number(d.xCenter), z: Number(d.zCenter), dim: DIMS[Number(d.dimension ?? 0)] ?? `dim${d.dimension}`, colors, ...(colors.length !== 65536 ? { invalide: `${colors.length} octets au lieu de 65536` } : {}),
    props: { verrouillee: Number(d.mapLocked ?? 0) ? 1 : 0, suivi: null, suivi_illimite: d.unlimitedTracking === undefined ? null : Number(d.unlimitedTracking) ? 1 : 0 }, bannieres: [], parent: d.parentMapId === undefined ? null : String(d.parentMapId) }; // (R124-FP16) carte d'échelle supérieure créée par le jeu
};
function bedrockMaps(w) {
  const out = [];
  for (const k of w.named.keys()) {
    if (!k.startsWith('map_')) continue;
    if (illisible(w, k)) { (out.illisibles ||= []).push(k.slice(4)); continue; }
    const d = bedrockNomme(w, k); if (!d) continue;
    out.push(carteBedrock(k.slice(4), d));
  }
  return out;
}
/** Couleur de chaque pixel, en index de palette Java (0 = inexploré). */
const memoProche = new Map();
function procheJava(rr, gg, bb) {
  const k = (rr << 16) | (gg << 8) | bb; let v = memoProche.get(k);
  if (v === undefined) { let bd = Infinity; v = 0; for (let i = 4; i < 256; i++) { const c = PALETTE[i]; if (!c) continue; const d = (rr - ((c >> 16) & 255)) ** 2 + (gg - ((c >> 8) & 255)) ** 2 + (bb - (c & 255)) ** 2; if (d < bd) { bd = d; v = i; } } memoProche.set(k, v); }
  return v;
}
function pixels(ed, m) {
  if (ed === 'java') return Array.from({ length: 16384 }, (_, i) => (m.colors[i] >> 2 === 0 ? 0 : m.colors[i]));
  const out = new Array(16384);
  for (let i = 0; i < 16384; i++) { const a = m.colors[i * 4 + 3]; out[i] = a === 0 || m.colors.length < 65536 ? 0 : procheJava(m.colors[i * 4], m.colors[i * 4 + 1], m.colors[i * 4 + 2]); }
  return out;
}
// Deux couleurs Java « identiques » : même index, ou même RGB (des index différents peuvent rendre la même couleur).
const memeCouleur = (a, b) => a === b || (a && b && (PALETTE[a] & 0xffffff) === (PALETTE[b] & 0xffffff));
async function poiJava(w, dim) {
  const out = [];
  for await (const { tag } of w.chunks(dim, 'poi')) {
    const s = plain(tag)?.Sections || {};
    for (const sec of Object.values(s)) for (const rec of sec?.Records || []) out.push({ pos: (rec.pos || []).map(Number), type: String(rec.type) });
  }
  return out;
}
// Audit r114 (défaut trouvé en vérifiant I6) : en Java 26.x le combat du dragon est dans le dossier de l'End
// (`dimensions/minecraft/the_end/data/minecraft/ender_dragon_fight.dat`), en clés minuscules (`dragon_killed`, `gateways`,
// `exit_portal_location`…) ; le jeu IGNORE les anciens noms `DragonKilled`… (preuve : docs/reference/java-preuves-r114-26.3.txt).
// Avant : lu dans `data/` sous les anciens noms → jamais trouvé (aucun sujet dragon pour une source Java, toute sortie Java lue
// « combat neuf »). Forme commune aux deux éditions : { killed, previously, gateways | null, exit | null }.
const xyzDe = (v) => (Array.isArray(v) && v.length === 3 ? v.map(Number) : v && typeof v === 'object' && 'X' in v ? [v.X, v.Y, v.Z].map(Number) : null);
// R128-76 (audit n° 13) : le codec Java ne lit la sortie que sous forme de liste de trois nombres ; `{X,Y,Z}` est abandonné SANS erreur.
// `needs_state_scanning` absent vaut 1 (preuve : docs/reference/java-dragon-26.3-r128.txt).
const sortieJava = (v) => (Array.isArray(v) && v.length === 3 ? v.map(Number) : null);
async function javaDragon(w) {
  let t; try { t = await w.savedData('ender_dragon_fight', 'minecraft:the_end', { propreALaDimension: true }); } catch { return { illisible: true }; } // (H02) illisible ≠ absent
  const d = t ? plain(t.tag)?.data ?? plain(t.tag) : null;
  return d ? { killed: Number(d.dragon_killed ?? 0), previously: Number(d.previously_killed ?? 0), gateways: Array.isArray(d.gateways) ? d.gateways.map(Number) : null, exit: sortieJava(d.exit_portal_location), scan: Number(d.needs_state_scanning ?? 1) } : null;
}
function bedrockDragon(w) {
  const d = bedrockNomme(w, 'TheEnd')?.data?.DragonFight;
  return d ? { killed: Number(d.DragonKilled ?? 0), previously: Number(d.PreviouslyKilled ?? 0), gateways: Array.isArray(d.Gateways) ? d.Gateways.map(Number) : null, exit: xyzDe(d.ExitPortalLocation) } : null;
}
async function javaRegles(w) { const t = w.donnee ? await w.donnee('game_rules') : { etat: 'absent' }; if (t.etat === 'illisible') return { illisible: true }; const g = t.etat === 'lu' ? plain(t.tag)?.data ?? plain(t.tag) : {}; return Object.fromEntries(Object.entries(g).map(([k, v]) => [k.replace(/^minecraft:/, ''), Number(v)])); }

/**
 * Rapport F/G (F10) — portails de l'End RESTANT à ouvrir, lus selon l'édition. Java 26.3 (mesuré : java-preuves-fg-26.3.txt § 2 et 5) :
 * liste vide et liste absente sont la MÊME chose ([] en mémoire, clé non réécrite) et le jeu y met aussitôt les 20 portails, mélangés
 * avec la graine du monde — « neuve ». Java n'a donc aucune forme « tout est ouvert ». Bedrock : sens d'une liste absente ou vide non
 * mesuré — gardés distincts. Entrée hors de 0..19 ou non entière : liste illisible.
 */
export function gatewaysDe(edition, l) {
  if (l !== null && l !== undefined && !(Array.isArray(l) && l.every((x) => Number.isInteger(Number(x)) && Number(x) >= 0 && Number(x) < 20))) return { etat: 'illisible' };
  if (edition === 'java' && !l?.length) return { etat: 'neuve' };
  if (l === null || l === undefined) return { etat: 'absente' };
  return l.length ? { etat: 'liste', l: l.map(Number) } : { etat: 'vide' };
}
/** { ecart: bool, nonJuge: raison|null } entre deux états de la liste des portails. `same` : même édition (retour). */
export function comparerGateways(a, b, same) {
  const ok = { ecart: false, nonJuge: null }, ecart = { ecart: true, nonJuge: null }, ne = (nonJuge) => ({ ecart: false, nonJuge });
  if (a.etat === 'illisible' || b.etat === 'illisible') return ne('liste des portails illisible');
  if (a.etat === 'liste' && b.etat === 'liste') {
    if (JSON.stringify(a.l) === JSON.stringify(b.l)) return ok;
    const tri = (l) => JSON.stringify([...l].sort((x, y) => x - y));
    // même ensemble, autre ordre : à l'aller, l'ordre de tirage de l'autre édition n'est pas établi ; au retour, restitution exacte
    return tri(a.l) === tri(b.l) && !same ? ne('mêmes portails, ordre de tirage différent (non établi entre éditions)') : ecart;
  }
  if (a.etat === b.etat) return ok;
  const l = a.etat === 'liste' ? a.l : b.etat === 'liste' ? b.l : null; const autre = a.etat === 'liste' ? b.etat : a.etat;
  // liste entamée ou pleine face à un état sans liste : 20 tirés (neuve) ou 0 / 20 (Bedrock) — jamais une liste ENTAMÉE
  if (l && l.length < 20) return ecart;
  if (l) return autre === 'vide' ? ne('liste pleine face à une liste vide Bedrock (sens non mesuré)') : ne('20 portails de part et d\'autre, ordre non jugé');
  return ne(`liste ${a.etat} face à une liste ${b.etat} (sens Bedrock non mesuré)`);
}

// ── énumération ─────────────────────────────────────────────────────────
export async function enumerate(ctx) {
  const { source } = ctx; const ed = source.edition; const w = source.world; const out = [];
  const ILLISIBLE = [{ kind: 'illisible' }, 'NE:source-record-unreadable', 'NE:source-record-unreadable'];
  const sujetCarte = (m) => ({ kind: 'carte', id: m.id, scale: m.scale, x: m.x, z: m.z, dim: m.dim, props: m.props, ...(m.bannieres.length ? { bannieres: m.bannieres } : {}), ...(m.invalide ? { invalide: m.invalide } : {}) });
  const S = (cle, expected, direct, roundtrip = 'EQUAL', relation = null) => out.push({ family: 'donnees', locator: { key: cle, ...(expected.pos ? { pos: expected.pos, dim: expected.dim } : {}) }, expected, aspects: { record: { direct, roundtrip }, ...(relation ? { relation } : {}) } });
  if (ed === 'bedrock') {
    for (const k of [...w.named.keys()].sort()) {
      if (IGNORES.test(k)) continue;
      if (NBT_ATTENDU.test(k) && illisible(w, k)) { S(k, ...ILLISIBLE); continue; } // (F09)
      if (k.startsWith('map_')) { const m = bedrockMaps({ named: new Map([[k, w.named.get(k)]]), namedNbt: (x) => w.namedNbt(x) })[0]; if (m) S(k, sujetCarte(m), 'MAP_IMAGE'); else if (illisible(w, k)) S(k, ...ILLISIBLE); continue; }
      if (k === 'TheEnd') { const d = bedrockDragon(w); if (d) S(k, { kind: 'dragon', ...d }, 'DRAGON'); else S(k, { kind: 'brut', sem: semantic(w.namedNbt(k)[0]) }, 'NA:bedrock-only-record'); continue; }
      if (k === 'portals') { for (const p of bedrockNomme(w, k)?.data?.PortalRecords || []) S(`portals:${p.DimId}:${p.TpX},${p.TpY},${p.TpZ}`, { kind: 'portail', dim: DIMS[Number(p.DimId)] ?? `dim${p.DimId}`, pos: [p.TpX, p.TpY, p.TpZ].map(Number), span: Number(p.Span), axe: Number(p.Xa) ? 'x' : 'z' }, 'NA:java-computes-portal-links-from-blocks', 'SAME_PORTAL'); continue; }
      if (k === 'mobevents') { const d = bedrockNomme(w, k); S(k, { kind: 'evenements', patrouilles: Number(d.events_enabled ?? 1) && Number(d['minecraft:pillager_patrols_event'] ?? 1) ? 1 : 0, marchand: Number(d.events_enabled ?? 1) && Number(d['minecraft:wandering_trader_event'] ?? 1) ? 1 : 0, sem: semantic(w.namedNbt(k)[0]) }, 'EVENTS_GAMERULES'); continue; }
      if (/^VILLAGE_.*_POI$/.test(k)) {
        const dim = /^VILLAGE_Overworld/.test(k) ? 'minecraft:overworld' : /^VILLAGE_Nether/.test(k) ? 'minecraft:the_nether' : 'minecraft:the_end';
        for (const v of bedrockNomme(w, k)?.POI || []) for (const inst of v.instances || []) if (!Number(inst.Skip) && inst.X !== undefined) S(`${k}:${inst.X},${inst.Y},${inst.Z}`, { kind: 'village_poi', dim, pos: [inst.X, inst.Y, inst.Z].map(Number), nom: inst.Name, type_poi: inst.Type === undefined ? null : Number(inst.Type), villageois: String(v.VillagerID) }, 'JAVA_VILLAGER_MEMORY', 'SAME_VILLAGE_POI', { direct: 'SAME_OWNER', roundtrip: 'SAME_OWNER' });
        continue;
      }
      S(k, { kind: 'brut', sem: semDocs(w.namedNbt(k)) }, BEDROCK_SEUL.test(k) ? 'NA:bedrock-only-record' : 'NE:record-without-cross-edition-rule');
    }
    S('__ajouts__', { kind: 'ajouts', dragon: w.named.has('TheEnd') }, 'NONE_ADDED', 'NONE_ADDED');
    for (const k of [...w.named.keys()].filter((x) => LIEN_COMPTE.test(x)).sort()) { if (illisible(w, k)) S(k, ...ILLISIBLE); else { const l = lienCompte(w, k); if (l) S(k, { kind: 'compte', ...l }, 'NE:java-account-identity-not-derivable-from-bedrock-account', 'SAME_ACCOUNT_LINK'); } } // (R128) en fin de liste
    return out;
  }
  const jm = await javaMaps(w);
  for (const m of jm) S(`map:${m.id}`, sujetCarte(m), 'MAP_IMAGE');
  for (const id of jm.illisibles || []) { if (jm.contradictoires?.includes(id)) S(`map:${id}`, { kind: 'illisible', contradictoire: true }, 'NE:source-contradictory-duplicate-records', 'NE:source-contradictory-duplicate-records'); else S(`map:${id}`, ...ILLISIBLE); }
  const dr = await javaDragon(w);
  if (dr?.illisible) S('ender_dragon_fight', ...ILLISIBLE); else if (dr) { const { scan, ...d } = dr; S('ender_dragon_fight', { kind: 'dragon', ...d }, 'DRAGON'); } // `scan` : relu à l'évaluation (R128-76), registres inchangés
  const g = await javaRegles(w);
  if (g.illisible) S('evenements', ...ILLISIBLE); else S('evenements', { kind: 'evenements', patrouilles: g.spawn_patrols ?? 1, marchand: g.spawn_wandering_traders ?? 1 }, 'EVENTS_GAMERULES', 'NE:roundtrip-judged-by-world-gamerules');
  S('__ajouts__', { kind: 'ajouts', dragon: !!dr }, 'NONE_ADDED', 'NONE_ADDED');
  // Points d'intérêt Java (`poi/`) : NON jugés comme enregistrements — le jeu les reconstruit à partir des blocs au chargement
  // (lits, postes, portails) ; ce qui ne se reconstruit pas, la réservation par un villageois, est dans sa mémoire `Brain`
  // (famille entity, aspect data au retour ; Bedrock → Java : aspect village_poi ci-dessus).
  return out;
}

// Audit r114 (I5) : réservation d'un lit / poste / cloche. Aller (Bedrock → Java) : la mémoire doit être celle du villageois
// APPARIÉ à l'habitant de la source, du bon type (0 lit ↔ home, 1 rassemblement ↔ meeting_point, 2 poste ↔ job_site) et dans
// la bonne dimension — avant, n'importe quelle mémoire de n'importe quel villageois à ces coordonnées suffisait. Retour : le
// point d'intérêt doit revenir au même habitant (apparié), même type. Identité non établie (habitant sans sujet, famille
// notée seule) : coordonnées, type et dimension seulement, signalé dans la preuve.
const MEMOIRE_DU_TYPE = { 0: ['home'], 1: ['meeting_point'], 2: ['job_site', 'potential_job_site'] };
// Rapport F/G (F12) : DEUX affirmations, deux aspects — `record` : le point d'intérêt existe toujours (place, type, dimension) ;
// `relation` : il est toujours réservé par le MÊME villageois. Relation non établie (habitant sans sujet apparié) = non évaluée :
// avant, un propriétaire changé de 123 à 999 passait conforme avec la seule mention `identite: non établie`.
function poiVillage(e, c, ctx, lv, same) {
  const sujet = ctx._relations?.sujetParUuid?.get(String(e.villageois));
  const cible = sujet ? ctx._entityMatch?.[lv]?.get(sujet.id) : null;
  const uuid = cible?.facts?.uuid !== undefined ? String(cible.facts.uuid) : null;
  const typeConnu = e.type_poi !== undefined && e.type_poi !== null;
  const regle = `donnees.village_poi.${lv}`;
  const sansLieu = notEvaluated('place-lost-judged-by-record');
  const relation = (proprietaires) => {
    const vus = [...new Set(proprietaires.filter((x) => x !== null && x !== undefined).map(String))];
    if (!uuid) return notEvaluated('village-poi-owner-not-matched', { proprietaire_source: e.villageois, vus: cap(vus, 4) });
    return vus.includes(uuid) ? r(PASS, `${regle}.same-owner`) : vus.length ? r(FAIL, `${regle}.other-owner`, { observed: same ? 'reserved by another villager' : 'remembered by another villager', ...valeursDe([['proprietaires', String(e.villageois), vus]]) }) : notEvaluated('target-owner-unknown');
  };
  if (same) {
    // Contre-audit r114 (A33) : au retour, MÊME dimension et coordonnées EXACTES (tolérance 0 = 0, aussi en hauteur) ; un type
    // inconnu de la sortie ne satisfait pas un type explicite de la source (non jugé, jamais conforme).
    const ici = (c.villagePoi || []).filter((p) => p.dim === e.dim && pres(p.pos, e.pos, 0, 0));
    const bonType = ici.filter((p) => !typeConnu || p.type === e.type_poi);
    if (!ici.length) return c.villagesIllisibles ? { record: notEvaluated('target-village-record-unreadable'), relation: sansLieu } : { record: r(FAIL, regle, { observed: 'reservation lost' }), relation: sansLieu };
    if (!bonType.length) return { record: ici.some((p) => p.type === null) ? notEvaluated('target-poi-type-unknown', { attendu: e.type_poi }) : r(FAIL, regle, { observed: 'reserved with another type', vu: cap(ici, 3).map((p) => p.type) }), relation: relation(ici.map((p) => p.villageois)) };
    return { record: r(PASS, regle), relation: relation(bonType.map((p) => p.villageois)) };
  }
  const ici = (c.memoires || []).filter((m) => pres(m.pos, e.pos, 0, 0));
  if (!ici.length) return c.memoiresIllisibles ? { record: notEvaluated('target-entities-unreadable', { emplacements_illisibles: c.memoiresIllisibles }), relation: sansLieu } : { record: r(FAIL, regle, { observed: 'no villager remembers this place' }), relation: sansLieu };
  const bons = ici.filter((m) => m.dim === e.dim && (!typeConnu || !MEMOIRE_DU_TYPE[e.type_poi] || MEMOIRE_DU_TYPE[e.type_poi].includes(m.type)));
  if (!bons.length) return { record: r(FAIL, regle, { observed: 'remembered with another type or dimension', vu: cap(ici, 3).map((m) => `${m.type} ${m.dim}`) }), relation: relation(ici.map((m) => m.uuid)) };
  return { record: r(PASS, regle), relation: relation(bons.map((m) => m.uuid)) };
}

// ── évaluation ─────────────────────────────────────────────────────────
/** La source est relue dès qu'une carte, même ILLISIBLE, est au registre : sans elle, chaque carte de la sortie devenait un ajout (R115-01). */
export const sourceRequise = (subjects) => subjects.some((s) => s.expected.kind === 'carte' || /^map[:_]/.test(String(s.locator?.key || '')));
export async function prepare(ctx, subjects = []) {
  if (!subjects.length) return;
  ctx._donneesSource = sourceRequise(subjects) ? await openSource(ctx.worldId) : null;
  ctx._donneesSujets = subjects;
  // R128-76 : le registre ne porte pas `needs_state_scanning` ; il est relu dans la source Java pour juger le retour
  ctx._dragonSource = ctx.sourceEdition === 'java' && ctx.roundtrip?.world && subjects.some((s) => s.expected.kind === 'dragon') ? await mondeSource(ctx).then((w) => (w ? javaDragon(w) : null)) : null;
  for (const lv of ['direct', 'roundtrip']) {
    const v = ctx[lv]; if (!v?.world) continue;
    const w = v.world; const c = (v._donnees = {});
    if (v.edition === 'java') {
      c.maps = await javaMaps(w); c.dragon = await javaDragon(w); c.regles = await javaRegles(w);
      if (lv === 'direct' && w.donnee) { const { javaWorldFacts, categoriesPresentes, borduresAjoutees } = await import('./world.mjs'); const f = await javaWorldFacts(w); c.categoriesJava = [...categoriesPresentes(f), ...borduresAjoutees(f)]; c.sauvegardes = Object.keys(f.java_only).filter((k) => k.startsWith('saved:')).sort(); }
      // positions réservées par les villageois de la sortie (mémoires lit / poste / rassemblement)
      c.memoires = [];
      // Audit r114 (I5) : chaque mémoire avec SON villageois, son type (lit / poste / rassemblement) et sa dimension.
      for (const ent of await v.entitiesIndex()) {
        if (!ent.facts.brain) continue;
        let mem; try { mem = JSON.parse(ent.facts.brain); } catch { c.memoiresIllisibles = (c.memoiresIllisibles || 0) + 1; continue; }
        for (const [nom, val] of Object.entries(mem)) { const x = val?.value ?? val; const p = Array.isArray(x?.pos) ? x.pos.map(Number) : null; if (p && p.length === 3) c.memoires.push({ pos: p, dim: String(x.dimension ?? ent.dim), type: nom.replace(/^minecraft:/, ''), uuid: ent.facts.uuid !== undefined ? String(ent.facts.uuid) : null }); }
      }
      // R115-01 : un villageois d'un chunk d'entités non décodé peut tenir n'importe quelle réservation — « personne ne s'en souvient » n'est plus prouvé
      c.memoiresIllisibles = (c.memoiresIllisibles || 0) + ((await v.entitesIllisibles?.()) || 0);
    } else {
      c.maps = bedrockMaps(w); c.dragon = bedrockDragon(w); c.mobevents = bedrockNomme(w, 'mobevents');
      c.portails = (bedrockNomme(w, 'portals')?.data?.PortalRecords || []).map((p) => ({ dim: DIMS[Number(p.DimId)] ?? `dim${p.DimId}`, pos: [p.TpX, p.TpY, p.TpZ].map(Number), span: Number(p.Span), axe: Number(p.Xa) ? 'x' : 'z' }));
      c.illisible = (k) => illisible(w, k); c.villagesIllisibles = [...w.named.keys()].some((k) => /^VILLAGE_.*_POI$/.test(k) && illisible(w, k));
      c.villagePoi = []; for (const k of w.named.keys()) if (/^VILLAGE_.*_POI$/.test(k)) for (const v2 of bedrockNomme(w, k)?.POI || []) for (const i of v2.instances || []) if (!Number(i.Skip) && i.X !== undefined) c.villagePoi.push({ k, pos: [i.X, i.Y, i.Z].map(Number), type: i.Type === undefined ? null : Number(i.Type), villageois: String(v2.VillagerID), dim: /^VILLAGE_Overworld/.test(k) ? 'minecraft:overworld' : /^VILLAGE_Nether/.test(k) ? 'minecraft:the_nether' : 'minecraft:the_end' });
      c.nommes = w.named;
    }
  }
}
// Contre-audit r114 (A33) : tolérance verticale EXPLICITE (avant : toujours `tol + 2` — 2 blocs de marge même pour une tolérance 0).
// Contre-audit r114 (A13) : un enregistrement nommé peut porter PLUSIEURS composés NBT à la suite — tous comptent (avant : le
// premier seul ; les suivants pouvaient être perdus sans écart). Un seul composé : forme inchangée (registres compatibles).
// R116 (lot B) : contenu brut d'un enregistrement = données LIBRES (projection fidèle : vides et types gardés), comparé tel quel au retour
// (R117) enregistrement Bedrock sans règle, restitué tel quel : données libres typées (vides, types scalaires et d'éléments)
const semDocs = (docs) => (Array.isArray(docs) && docs.length > 1 ? JSON.stringify(docs.map((d) => JSON.parse(semanticLibre(d)))) : semanticLibre(docs?.[0] ?? { type: 'compound', value: {} }));
const pres = (a, b, tol = 1, tolY = tol + 2) => a && b && Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tolY && Math.abs(a[2] - b[2]) <= tol;
// Audit r114 (I2) :
//  • retour d'une source Bedrock : image comparée en couleurs Bedrock EXACTES (RGBA) — avant, les deux images étaient ramenées
//    à la palette Java : deux couleurs proches confondues masquaient une image changée ;
//  • appariement EXCLUSIF : parmi les cartes de même centre, échelle et dimension, chaque carte de la sortie ne sert qu'à UNE
//    carte de la source (avant : deux cartes distinctes de la même zone pouvaient être « retrouvées » dans la même carte cible).
/** Pixels différents, ou null quand une des deux images n'est pas jugeable (F11 : longueur Bedrock invalide, effet non mesuré). */
// R118 (R115-17) : `noter(i, attendu, observé)` (facultatif) reçoit CHAQUE pixel différent, dans l'ordre des indices — énumération exhaustive du mode banc.
function ecartImage(srcEd, src, m, same, memeEdition = false, noter = null) {
  if (src.invalide || m.invalide) return null;
  if (same && srcEd === 'bedrock' && !memeEdition) {
    let f = 0; for (let i = 0; i < 16384; i++) { const o = i * 4; const ta = src.colors[o + 3] === 0, tb = m.colors[o + 3] === 0; if (ta !== tb || (!ta && (src.colors[o] !== m.colors[o] || src.colors[o + 1] !== m.colors[o + 1] || src.colors[o + 2] !== m.colors[o + 2] || src.colors[o + 3] !== m.colors[o + 3]))) { f++; noter?.(i, src.colors.readUInt32BE(o).toString(16), m.colors.readUInt32BE(o).toString(16)); } }
    return f;
  }
  const a = pixels(srcEd, src), b = pixels(same || memeEdition ? srcEd : srcEd === 'java' ? 'bedrock' : 'java', m);
  // (R128-67) côté Bedrock = couleur libre : une couleur Java au moins aussi fidèle à l'œil que la plus proche en RVB n'est pas un écart
  const libre = same && !memeEdition ? null : memeEdition || srcEd === 'bedrock' ? [src, b] : [m, a];
  const fidele = (i) => { if (!libre || !a[i] || !b[i]) return false; const c = libre[0].colors, o = i * 4; return couleurFidele(c[o], c[o + 1], c[o + 2], libre[1][i]); };
  let f = 0; for (let i = 0; i < 16384; i++) if (!memeCouleur(a[i], b[i]) && !fidele(i)) { f++; noter?.(i, a[i], b[i]); }
  return f;
}
/** R118 (R115-17) — mode banc : empreinte de la liste ENTIÈRE des pixels différents (indice, couleur attendue, couleur observée), indices croissants. */
const pixelsDifferents = (srcEd, a, b, same) => { const l = []; ecartImage(srcEd, a, b, same, false, (i, x, y) => l.push(`${i}:${x}>${y}`)); return empreinteListe(l); };
const cleCarte = (m) => `${m.scale}|${m.x}|${m.z}|${m.dim}`;
/** Propriétés en jeu comparables qui diffèrent (verrou dans les deux sens d'édition ; suivi, suivi illimité, bannières au retour). */
export const ecartProps = (a, b, same) => { let n = 0; for (const k of ['verrouillee', 'suivi', 'suivi_illimite']) { if (!same && k !== 'verrouillee') continue; if (a.props?.[k] !== null && b.props?.[k] !== null && a.props?.[k] !== undefined && a.props?.[k] !== b.props?.[k]) n++; } if (same && JSON.stringify(a.bannieres || []) !== JSON.stringify(b.bannieres || [])) n++; return n; };
/**
 * id de carte source → { carte cible, pixels différents }. Rapport F/G (F06) : affectation OPTIMALE par zone (même centre, échelle,
 * dimension) — le plus de cartes appariées, puis le moins de pixels différents au total, puis les mêmes identifiants. Avant, glouton :
 * la première paire la plus ressemblante pouvait imposer un total deux fois plus grand. `equivalentes` : autres cartes de la sortie
 * qui ressemblent autant — l'association n'est alors pas une identité prouvée (les références d'objets le savent : lib/cartes.mjs).
 */
export function apparierCartes(srcEd, sources, cibles, same) {
  const out = new Map(); const groupes = new Map();
  for (const m of sources) { const k = cleCarte(m); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(m); }
  for (const [k, srcs] of groupes) {
    const cands = cibles.filter((m) => cleCarte(m) === k);
    const e = srcs.map((a) => cands.map((b) => ecartImage(srcEd, a, b, same)));
    // Mission 13/12 (H01) : propriétés en jeu (verrou ; suivi, bannières au retour) dans la correspondance — image d'abord, puis propriétés,
    // puis identifiant : deux cartes de même image dont l'une est verrouillée ne s'échangent plus (avant : substitution acceptée, ou deux
    // PARTIAL pour une permutation légitime des identifiants).
    const pr = srcs.map((a) => cands.map((b) => ecartProps(a, b, same)));
    const cout = (i, j) => (e[i][j] === null ? 16385 : e[i][j]) * 64 + pr[i][j] * 2 + (String(srcs[i].id) === String(cands[j].id) ? 0 : 1);
    const m = affectation(srcs.length, cands.length, cout);
    srcs.forEach((a, i) => {
      if (!m.has(i)) { out.set(String(a.id), cands.length ? { cible: null, prise: true } : { cible: null }); return; }
      const j = m.get(i), d = e[i][j]; const eqv = cands.filter((_, q) => q !== j && e[i][q] === d && pr[i][q] === pr[i][j]).map((x) => String(x.id));
      out.set(String(a.id), { cible: cands[j], ecart: d, ...(eqv.length ? { equivalentes: eqv } : {}), ...(d && modeExhaustif() ? { pixels: pixelsDifferents(srcEd, a, cands[j], same) } : {}), ...(d && same && srcEd === 'bedrock' ? { ecartPalette: ecartImage(srcEd, a, cands[j], false, true) } : {}) });
    });
  }
  // carte sans correspondance alors que la sortie porte des cartes illisibles : une illisible n'explique qu'une carte perdue (F09)
  let ill = (cibles.illisibles || []).length;
  for (const [id, p] of out) if (!p.cible && ill > 0) { ill--; out.set(id, { ...p, illisible: true }); }
  return out;
}
/** Contre-audit r114 (A21) : cartes complètes (image comprise) d'un monde — entrée de l'appariement partagé (lib/cartes.mjs). */
export const cartesCompletes = (edition, w) => (edition === 'java' ? javaMaps(w) : Promise.resolve(bedrockMaps(w)));
export function carteVerdict(e, paire, sansSource, memeCle, same) { // (R118) exportée pour le contrat R115-17
  // (A21) carte du registre que le lecteur ne retrouve plus dans la source : sa conservation n'est pas prouvable (avant : une
  // carte cible de même zone suffisait).
  if (sansSource) return notEvaluated('source-map-not-found-or-unreadable', { carte_de_meme_zone_dans_la_sortie: memeCle });
  if (!paire?.cible && paire?.illisible) return notEvaluated('target-map-unreadable', { note: 'la sortie porte une carte que ce lecteur ne décode pas' });
  if (!paire?.cible) return r(FAIL, 'donnees.carte', { observed: paire?.prise ? 'every map with this centre, scale and dimension already stands for another source map' : 'no map with the same centre, scale and dimension' });
  // propriétés en jeu (F11) : verrouillée (les deux éditions) ; suivi et suivi illimité, bannières marquées (même édition seulement)
  const p = e.props, q = paire.cible.props; const props = [], nonJuges = [];
  if (p && q) for (const k of ['verrouillee', 'suivi', 'suivi_illimite']) {
    if (p[k] === null || q[k] === null || (!same && k !== 'verrouillee')) { if (p[k] !== null && q[k] === null && same) props.push(k); else if (p[k] !== q[k]) nonJuges.push(k); } else if (p[k] !== q[k]) props.push(k);
  }
  if (same && JSON.stringify(e.bannieres || []) !== JSON.stringify(paire.cible.bannieres || [])) props.push('bannieres'); else if (!same && e.bannieres?.length) nonJuges.push('bannieres');
  const np = { ...(nonJuges.length ? { not_judged: nonJuges.length, proprietes_non_jugees: nonJuges } : {}) };
  const vp = valeursDe(props.map((k) => (k === 'bannieres' ? [k, e.bannieres || [], paire.cible.bannieres || []] : [k, p?.[k] ?? null, q?.[k] ?? null]))); // (R119, R115-17) valeurs des différences, mode banc seulement
  if (paire.ecart === null) return props.length ? r(PARTIAL, 'donnees.carte.proprietes', { differing_keys: props, not_judged: 16384, image: 'non jugeable', ...vp }) : notEvaluated('map-image-length-invalid-native-effect-not-measured', { source: e.invalide ?? null, sortie: paire.cible.invalide ?? null });
  if (paire.ecart === 0) return props.length ? r(PARTIAL, 'donnees.carte.proprietes', { differing_keys: props, image: 'identique', ...np, ...vp }) : r(PASS, 'donnees.carte.image', { ...np, ...(paire.cible.longueur !== undefined ? { note: `colors de ${paire.cible.longueur} octets : lue vierge par le jeu, comme la source` } : {}) });
  np.proprietes_differentes = props.length ? props : undefined;
  // Retour Bedrock : couleurs exactes différentes mais MÊME couleur de la palette Java partout — l'image est passée par la
  // palette des cartes Java (256 teintes) sans être rendue telle quelle : écart compté (réversibilité exacte), classé mineur.
  if (paire.ecartPalette === 0) return r(PARTIAL, 'donnees.carte.image.couleurs-arrondies', { pixels_differents: paire.ecart, sur: 16384, ...(paire.pixels ? { pixels: paire.pixels } : {}), ...vp, ...(props.length ? np : { ...np, minor_only: true }), note: 'couleurs arrondies à la palette des cartes Java (aucun pixel ne change de teinte de palette)' });
  return r(paire.ecart < 8192 ? PARTIAL : FAIL, 'donnees.carte.image', { pixels_differents: paire.ecart, sur: 16384, ...(paire.pixels ? { pixels: paire.pixels } : {}), ...np, ...vp });
}
/**
 * R124-FP16 (réaudit R123, 20/12/2026) — carte « parente » Bedrock : le jeu Bedrock crée avec chaque carte la chaîne de ses cartes d'échelle
 * supérieure (`parentMapId`, échelles 1 à 4 ; B02 : 16 chaînes de 5, seules les cartes d'échelle 0 tenues par un objet). Java n'a aucun
 * mécanisme qui atteigne une telle carte (MapItem.scaleMap : getFreeMapId puis MapItemSavedData.scaled → createFresh, carte neuve —
 * docs/reference/java-preuves-r124-26.3.txt) : à l'aller vers Java, une carte d'échelle ≥ 1, parente d'une autre carte de la source et
 * qu'AUCUN objet du registre ne référence (`map_uuid`, `carte:<id>`), n'a pas de porteur Java — NON APPLICABLE. Registre absent du
 * contexte : jugée (jamais excusée d'office).
 */
export function carteParenteSansPorteur(ctx, e) {
  if (!(Number(e.scale) >= 1) || !Array.isArray(ctx._registre) || !Array.isArray(ctx._donneesCartes)) return false;
  if (!ctx._cartesParentes) {
    ctx._cartesParentes = new Set(ctx._donneesCartes.map((m) => m.parent).filter((x) => x !== null && x !== undefined && x !== '-1'));
    const ref = new Set(); for (const s of ctx._registre) { if (s.family === 'donnees') continue; const t = JSON.stringify(s); for (const m of t.matchAll(/map_uuid\\?"?[^0-9-]{0,40}(-?\d+)|carte:(-?\d+)/g)) ref.add(m[1] ?? m[2]); }
    ctx._cartesReferencees = ref;
  }
  const id = String(e.id); return ctx._cartesParentes.has(id) && !ctx._cartesReferencees.has(id);
}
/**
 * R125-E3 (réaudit R123, décision E-3) — carte INATTEIGNABLE : ni portée par un objet du registre (`map_uuid`, `carte:<id>`, `map_id` d'une commande),
 * ni ancêtre (`parentMapId`, en remontant) d'une carte portée. Aucun mécanisme du jeu ne la montre au joueur : sa perte ou sa différence n'est pas
 * comptée (NON APPLICABLE). Les parentes d'une carte PORTÉE restent jugées au retour Bedrock (la table de cartographie peut s'en servir pour le zoom :
 * effet non mesuré, jamais excusé d'office). Registre absent : jugée.
 */
export function carteInatteignable(ctx, e) {
  if (!Array.isArray(ctx._registre) || !Array.isArray(ctx._donneesCartes)) return false;
  if (!ctx._cartesAtteignables) {
    const ref = new Set(); for (const s of ctx._registre) { if (s.family === 'donnees') continue; const t = JSON.stringify(s); for (const m of t.matchAll(/map_uuid\\?"?[^0-9-]{0,40}(-?\d+)|carte:(-?\d+)|map_id[^0-9-]{0,8}(-?\d+)/g)) ref.add(m[1] ?? m[2] ?? m[3]); }
    const parent = new Map(ctx._donneesCartes.map((m) => [String(m.id), m.parent === null || m.parent === undefined ? null : String(m.parent)]));
    const ok = new Set(); for (let id of ref) { let n = 0; while (id && id !== '-1' && !ok.has(id) && n++ < 64) { ok.add(id); id = parent.get(id) ?? null; } }
    ctx._cartesAtteignables = ok;
  }
  return !ctx._cartesAtteignables.has(String(e.id));
}
async function assurerPaires(ctx, c, same) {
  if (c.paires) return;
  ctx._donneesCartes ||= ctx._donneesSource ? (ctx.sourceEdition === 'java' ? await javaMaps(ctx._donneesSource.world) : bedrockMaps(ctx._donneesSource.world)) : [];
  c.paires = apparierCartes(ctx.sourceEdition, ctx._donneesCartes, c.maps, same);
}
export async function evaluate(subject, ctx) {
  const e = subject.expected; const res = { record: {} }; if (subject.aspects.relation) res.relation = {};
  for (const lv of ['direct', 'roundtrip']) {
    const v = ctx[lv]; const code = String(subject.aspects.record[lv] || ''); const same = lv === 'roundtrip';
    let out, rel = null;
    if (!v) out = notEvaluated(REASON.NO_ROUNDTRIP);
    else if (!v.world) out = r(FAIL, 'donnees.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
    else if (code.startsWith('NE:')) out = notEvaluated(code.slice(3));
    else if (code.startsWith('NA:')) out = r(NOT_APPLICABLE, `donnees.${code.slice(3)}`);
    else {
      const c = v._donnees;
      if (e.kind === 'carte') {
        // appariement fait une fois par niveau (toutes les cartes de la source)
        await assurerPaires(ctx, c, same);
        out = !same && ctx.sourceEdition === 'bedrock' && carteParenteSansPorteur(ctx, e) ? r(NOT_APPLICABLE, 'donnees.carte.bedrock-parent-map-no-java-carrier')
          : carteVerdict(e, c.paires.get(String(e.id)), !ctx._donneesCartes.some((m) => String(m.id) === String(e.id)), c.maps.some((m) => m.scale === e.scale && m.x === e.x && m.z === e.z && m.dim === e.dim), same);
        if (out.status !== PASS && out.status !== NOT_APPLICABLE && out.evaluated !== false && carteInatteignable(ctx, e)) out = r(NOT_APPLICABLE, 'donnees.carte.unreachable-map', { verdict_sans_cette_regle: out.status, rule_sans_cette_regle: out.rule }); // (R125-E3)
      } else if (e.kind === 'ajouts') {
        if (ctx._donneesSource) await assurerPaires(ctx, c, same);
        out = donneesAjoutees(e, c, ctx, v, lv, same);
      } else if (e.kind === 'dragon') {
        const d = c.dragon; const t = d && !d.illisible ? d : { killed: 0, previously: 0, gateways: null, exit: null };
        const ecarts = []; const note = [];
        if (t.killed !== e.killed) ecarts.push('DragonKilled'); if (t.previously !== e.previously) ecarts.push('PreviouslyKilled');
        // Audit r114 (I6) : portails de l'End RESTANT à ouvrir. Liste absente de la sortie = le jeu en tire une neuve de 20
        // (preuve : champ optionnel du codec 26.3) : une source qui en a moins de 20 perd sa progression — avant, la branche
        // n'était lue que si la sortie avait la liste. 20 de part et d'autre dont l'une absente : ordre non prouvé, noté.
        // Rapport F/G (F10) : état de la liste lu selon l'édition (gatewaysDe) ; ce qui n'est pas établi est compté non jugé.
        const srcEd = ctx.sourceEdition, dstEd = same ? srcEd : srcEd === 'java' ? 'bedrock' : 'java';
        const cg = comparerGateways(gatewaysDe(srcEd, e.gateways ?? null), gatewaysDe(dstEd, t.gateways), same);
        if (cg.ecart) ecarts.push('Gateways');
        const nj = cg.nonJuge ? { judged: 3, not_judged: 1, non_juge: cg.nonJuge } : {};
        // Sortie (portail central) : une position DIFFÉRENTE déplace le combat ; absente, le jeu la retrouve en scannant les blocs
        // (needs_state_scanning) — à l'aller : notée ; au retour (réversibilité exacte) : écart classé technique.
        const xe = Array.isArray(e.exit) ? e.exit.map(Number) : xyzDe(e.exit);
        if ((!d && c.illisible?.('TheEnd')) || d?.illisible) { res.record[lv] = notEvaluated('target-record-unreadable'); continue; }
        if (xe && t.exit && JSON.stringify(xe) !== JSON.stringify(t.exit)) ecarts.push('ExitPortalLocation');
        // R128-76 : le jeu Java ne retrouve la sortie (et ne pose le socle) que si `needs_state_scanning` vaut 1 ou manque ; à 0, une sortie
        // absente ou illisible est perdue : le portail est posé d'après le relief à la mort du dragon.
        else if (xe && !t.exit && dstEd === 'java' && t.scan === 0) ecarts.push('ExitPortalLocation');
        else if (xe && !t.exit) { if (same) ecarts.push('ExitPortalLocation:absent'); else note.push('ExitPortalLocation absent : retrouvé par le jeu'); }
        // Sortie écrite alors que la source n'en a pas : en Java, le jeu la prend telle quelle au lieu de la calculer. En Bedrock : non mesuré.
        else if (!xe && t.exit) { if (dstEd === 'java') ecarts.push('ExitPortalLocation:added'); else { nj.not_judged = (nj.not_judged ?? 0) + 1; nj.judged ??= 3; nj.non_juge = [nj.non_juge, `sortie ${t.exit.join(',')} écrite, absente de la source : effet dans Bedrock non mesuré`].filter(Boolean).join(' ; '); } }
        const scanSource = same && srcEd === 'java' ? ctx._dragonSource?.scan ?? null : null;
        if (scanSource === 1 && t.scan === 0) ecarts.push('NeedsStateScanning'); // l'End n'est plus examiné : pas de socle avant la mort du dragon
        const techniqueSeul = ecarts.length === 1 && ecarts[0] === 'ExitPortalLocation:absent';
        out = !ecarts.length ? r(PASS, 'donnees.dragon', { ...(d ? {} : { note: 'aucune donnée : combat neuf, dragon non tué' }), ...(note.length ? { notes: note } : {}), ...nj })
          : r(ecarts.includes('DragonKilled') || ecarts.includes('PreviouslyKilled') ? FAIL : PARTIAL, 'donnees.dragon', { differing_keys: ecarts, ...valeursDe([['dragon', e, t]], ecarts.length), ...(techniqueSeul ? { technical_only: true, note: 'la sortie du combat est retrouvée par le jeu en scannant les blocs' } : {}), observed: { gateways: t.gateways, exit: t.exit, ...(t.scan === undefined ? {} : { needs_state_scanning: t.scan }) }, ...(scanSource === null ? {} : { source_needs_state_scanning: scanSource }), ...nj });
      } else if (e.kind === 'compte') {
        out = verdictLienCompte(e, v.world);
      } else if (e.kind === 'portail') {
        // Rapport F/G (F13) : étendue et axe de la liaison comparés aussi (même place, étendue 2 axe X contre 15 axe Z passait). Le jeu les
        // recalcule peut-être à partir des blocs : non mesuré — l'écart est donc dit (restitution exacte au retour), effet non affirmé.
        const ici = (c.portails || []).filter((p) => p.dim === e.dim && pres(p.pos, e.pos, 0, 0));
        const diff = (p) => [['span', p.span, e.span], ['axe', p.axe, e.axe]].filter(([, a, b]) => b !== undefined && b !== null && a !== b && !(Number.isNaN(a) && Number.isNaN(b))).map(([k]) => k);
        const best = ici.map((p) => ({ p, d: diff(p) })).sort((a, b) => a.d.length - b.d.length)[0];
        out = !best ? (c.illisible?.('portals') ? notEvaluated('target-record-unreadable') : r(FAIL, `donnees.portail.${lv}`, { observed: 'no portal at this place' }))
          : !best.d.length ? r(PASS, `donnees.portail.${lv}`) : r(PARTIAL, `donnees.portail.${lv}.etendue-axe`, { differing_keys: best.d, ...valeursDe(best.d.map((k) => [k, e[k] ?? null, best.p[k] ?? null])), attendu: { span: e.span, axe: e.axe }, observed: { span: best.p.span, axe: best.p.axe }, effet_natif: 'recalcul par le jeu non mesuré' });
      } else if (e.kind === 'evenements') {
        if (c.illisible?.('mobevents') || c.regles?.illisible) { res.record[lv] = notEvaluated('target-record-unreadable'); continue; }
        const t = same ? { patrouilles: Number(c.mobevents?.events_enabled ?? 1) && Number(c.mobevents?.['minecraft:pillager_patrols_event'] ?? 1) ? 1 : 0, marchand: Number(c.mobevents?.events_enabled ?? 1) && Number(c.mobevents?.['minecraft:wandering_trader_event'] ?? 1) ? 1 : 0 }
          : v.edition === 'java' ? { patrouilles: c.regles?.spawn_patrols ?? 1, marchand: c.regles?.spawn_wandering_traders ?? 1 }
          : { patrouilles: Number(c.mobevents?.events_enabled ?? 1) && Number(c.mobevents?.['minecraft:pillager_patrols_event'] ?? 1) ? 1 : 0, marchand: Number(c.mobevents?.events_enabled ?? 1) && Number(c.mobevents?.['minecraft:wandering_trader_event'] ?? 1) ? 1 : 0 };
        const bad = ['patrouilles', 'marchand'].filter((k) => Number(t[k]) !== Number(e[k]));
        out = !bad.length ? r(PASS, `donnees.evenements.${lv}`) : r(bad.length === 2 ? FAIL : PARTIAL, `donnees.evenements.${lv}`, { differing_keys: bad, ...valeursDe(bad.map((k) => [k, e[k] ?? null, t[k] ?? null])) }); // (R119, R115-17) valeurs des différences, mode banc seulement
      } else if (e.kind === 'village_poi') {
        ({ record: out, relation: rel } = poiVillage(e, c, ctx, lv, same));
      } else if (e.kind === 'poi') {
        if (same) out = (c.poi?.[e.dim] || []).some((p) => p.type === e.type && pres(p.pos, e.pos, 0, 0)) ? r(PASS, 'donnees.poi.roundtrip') : r(FAIL, 'donnees.poi.roundtrip', { observed: 'point of interest lost' });
        else if (e.type === POI_PORTAIL) out = (c.portails || []).some((p) => p.dim === e.dim && pres(p.pos, e.pos, 3)) ? r(PASS, 'donnees.poi.direct.portal') : notEvaluated('bedrock-portal-record-rebuilt-by-game', { note: 'Bedrock recrée une liaison au premier passage' });
        else out = (c.villagePoi || []).some((p) => p.dim === e.dim && pres(p.pos, e.pos, 0, 0)) ? r(PASS, 'donnees.poi.direct.village') : notEvaluated('bedrock-village-rebuilt-by-game', { note: 'Bedrock recrée le village quand les villageois revendiquent lits et postes' });
      } else if (e.kind === 'brut') {
        const t = c.nommes?.get(subject.locator.key);
        // R125-T4 : enregistrement qui n'est pas du NBT (LevelChunkMetaDataDictionary, lu {}) — non comparé présent, donc non comparé absent (avant : FAIL
        // MAJEUR s'il manquait, NON ÉVALUÉ quel que soit son contenu s'il était là). R125-FP24 : enregistrement qui ne porte que des listes vides
        // (`Overworld` = {data:{LimboEntities:[]}}, `AutonomousEntities` = {AutonomousEntityList:[]}) — aucune donnée, le jeu le réécrit vide : absent ≡ NON APPLICABLE.
        out = !t ? enregistrementRecree(subject.locator.key, e.sem, plain(v.world.level)?.Time) || ((x) => (x.status === FAIL ? r(FAIL, x.rule, { ...x.evidence, ...mineur(subject.locator.key) }) : x))(verdictBrutAbsent(e)) : (() => {
          const v2 = v.world.namedNbt(subject.locator.key);
          // enregistrement qui n'est pas du NBT (LevelChunkMetaDataDictionary) : lu comme {} des deux côtés au registre — non comparé
          if (!v2) return notEvaluated(e.sem === '{}' ? 'record-not-nbt' : 'target-record-unreadable'); // (F09) illisible ≠ vide ≠ différent
          const obs = semDocs(v2);
          if (obs === e.sem) return r(PASS, 'donnees.record.roundtrip');
          // Contrôle du 06/12/2026 : identifiants d'acteurs (renumérotés à chaque conversion, inévitable) et horodatages /
          // totaux recalculés par le jeu retirés ; listes triées ; position à un bloc près.
          const village = /^VILLAGE_/.test(subject.locator.key);
          const [ida, idb] = village ? jetonsActeurs(ctx) : [null, null];
          const a2 = sansIds(JSON.parse(e.sem), village, ida), b2 = sansIds(JSON.parse(obs), village, idb);
          return memeEnregistrement(a2, b2, village) ? r(PASS, 'donnees.record.roundtrip', { note: 'equal-without-actor-ids' }) : r(PARTIAL, 'donnees.record.roundtrip', ((x, o) => ({ observed: 'different', attendu: x, obtenu: o, ...mineur(subject.locator.key) }))(...capPaire(JSON.stringify(a2), JSON.stringify(b2), 300))); // (R120-P2-1) extraits appariés
        })();
      } else out = notEvaluated('unknown-record-kind');
    }
    res.record[lv] = out; if (res.relation) res.relation[lv] = rel || (out.evaluated && out.status !== FAIL ? notEvaluated('village-poi-owner-not-judged') : out);
  }
  return res;
}

/**
 * Rapport F/G (invariant « contrôler les ajouts même lorsque la source est vide ») : cartes, liaisons de portail et combat du dragon que la
 * sortie porte et que la source n'a pas. Cartes : celles qui ne correspondent à aucune carte source (même appariement que les pertes).
 * Villages : que le jeu Bedrock recrée à sa guise — recensés, non jugés.
 */
function donneesAjoutees(e, c, ctx, v, lv, same) {
  const sujets = ctx._donneesSujets || []; const plus = [], nonJuges = [];
  // Mission 13/12 (H02, M07) : enregistrements de la SORTIE présents mais non décodés (cartes, combat, liaisons) — leur contenu est inconnu :
  // jamais « rien en plus » ; et cartes de la SOURCE non décodées : une carte de la sortie peut être la leur (ajout non prouvé).
  const illisibles = [...(c.maps?.illisibles || []).map((id) => `carte ${id}`), ...(c.dragon?.illisible || c.illisible?.('TheEnd') ? ['combat du dragon'] : []), ...(same && c.illisible?.('portals') ? ['liaisons de portail'] : [])];
  const srcIll = (ctx._donneesCartes?.illisibles || []).length;
  const srcCartes = ctx._donneesSource ? null : [];
  const pris = new Set(c.paires ? [...c.paires.values()].filter((p) => p.cible).map((p) => String(p.cible.id)) : []);
  // une carte de la source revenue sous une autre zone ou échelle est déjà comptée perdue : elle explique une carte « nouvelle » — pas de
  // second compte (contrôle Chunker B02 : 64 cartes revenues à l'échelle 4 étaient perdues ET ajoutées)
  const enPlus = (l, perdus, nom, inconnus = 0) => { const n = Math.max(0, l.length - perdus), k = Math.min(n, inconnus); plus.push(...l.slice(0, n - k).map(nom)); if (k) nonJuges.push(`${k} carte(s) en plus, peut-être celles que la source porte sans qu'on les lise`); if (l.length > n) changes += l.length - n; }; let changes = 0;
  if (srcCartes || c.paires) enPlus((c.maps || []).filter((m) => !pris.has(String(m.id))), c.paires ? [...c.paires.values()].filter((p) => !p.cible).length : 0, (m) => `carte ${m.id} (${m.x},${m.z} échelle ${m.scale} ${m.dim})`, srcIll);
  if ((c.maps || []).length && !srcCartes && !c.paires) nonJuges.push('cartes : appariement non fait');
  if (!e.dragon && c.dragon && !c.dragon.illisible && (c.dragon.killed || c.dragon.previously)) plus.push(`combat du dragon (tué ${c.dragon.killed}, déjà tué ${c.dragon.previously})`);
  // R128-76 : End jamais visité dans la source Bedrock, mais sortie imposée ou examen de l'End désactivé dans la sortie Java
  else if (!e.dragon && !same && ctx.sourceEdition === 'bedrock' && c.dragon && !c.dragon.illisible && (c.dragon.exit || c.dragon.scan === 0)) plus.push(`combat du dragon (sortie ${c.dragon.exit ?? 'absente'}, needs_state_scanning ${c.dragon.scan})`);
  if (same && ctx.sourceEdition === 'bedrock') {
    const cle = (p) => `${p.dim}|${p.pos.join(',')}`;
    // R115-01 : liaisons de la SOURCE non décodées (sujet « illisible » du registre) — une liaison de la sortie peut être l'une d'elles
    const srcPortailsIll = sujets.some((s) => s.locator.key === 'portals' && s.expected.kind === 'illisible');
    const src = new Set(sujets.filter((s) => s.expected.kind === 'portail').map((s) => cle(s.expected)));
    const vus = new Set((c.portails || []).map(cle));
    if (srcPortailsIll) { if ((c.portails || []).length) nonJuges.push(`${c.portails.length} liaison(s) de portail, peut-être celles que la source porte sans qu'on les lise`); }
    else enPlus((c.portails || []).filter((p) => !src.has(cle(p))), [...src].filter((k) => !vus.has(k)).length, (p) => `liaison de portail ${cle(p)}`);
    const poi = new Set(sujets.filter((s) => s.expected.kind === 'village_poi').map((s) => cle(s.expected)));
    const n = (c.villagePoi || []).filter((p) => !poi.has(cle(p))).length; if (n) nonJuges.push(`${n} réservation(s) de village en plus (recréées par le jeu)`);
  }
  // R115-08 : données persistantes AJOUTÉES hors des règles ci-dessus — effet non établi : nommées et comptées, l'assertion « rien d'ajouté » n'est alors
  // ni conforme ni fautive (avant : jamais regardées). Sortie Bedrock : enregistrements nommés que la source n'a pas et que le jeu n'écrit pas pour son
  // propre compte ; sortie Java d'un monde Bedrock : données sauvegardées (stockage de commandes…) et catégories à éléments (événements, boss, raids).
  let sansRegle = 0; const connues = new Set(sujets.map((s) => s.locator.key));
  for (const k of c.nommes?.keys() || []) if (!connues.has(k) && !IGNORES.test(k) && !BEDROCK_SEUL.test(k) && !/^(map_.*|portals|TheEnd|mobevents|VILLAGE_.*|idcounts|mVillages|dimension\d+)$/.test(k)) { sansRegle++; nonJuges.push(`enregistrement ${k} : ajouté, effet non établi`); }
  if (!same && ctx.sourceEdition === 'bedrock') {
    plus.push(...(c.categoriesJava || []));
    for (const k of c.sauvegardes || []) { sansRegle++; nonJuges.push(`${k} : ajouté, effet non établi`); }
  }
  nonJuges.push(...illisibles.map((x) => `${x} : enregistrement non décodé`));
  const np = { ...(nonJuges.length ? { not_judged: nonJuges.length, non_juges_exemples: cap(nonJuges, 8) } : {}), ...(changes ? { changees_deja_comptees_perdues: changes } : {}) };
  if (plus.length) return r(FAIL, `donnees.ajouts.${lv}`, { count: plus.length, ajouts: cap(plus, 12), ...np });
  return illisibles.length || nonJuges.some((x) => /source porte sans/.test(x)) ? notEvaluated('records-unreadable-additions-unknown', np) : sansRegle ? notEvaluated('added-records-effect-not-proven', np) : r(PASS, `donnees.ajouts.${lv}`, np);
}

// Enregistrements de VILLAGE Bedrock (`VILLAGE_*_DWELLERS / PLAYERS / RAID / INFO`, relevés natifs B02, B03) : `TS` (dernier
// passage), `TotalMaxHealth`, `last_saved_pos` sont réécrits par le jeu ; `ID` (acteur) et `Raiders` sont renumérotés par
// toute conversion. Audit r114 (C12) :
//  • ces retraits ne valent QUE pour les enregistrements de village (avant : toute clé `ID` de tout enregistrement) ;
//  • l'identifiant d'acteur n'est plus effacé mais REMPLACÉ par le sujet apparié (la même créature des deux côtés) : un
//    habitant échangé contre un autre se voit ; sans appariement disponible, l'identifiant est retiré comme avant ;
//  • plus AUCUN tri : un tableau de nombres est un vecteur, comparé position par position ([1,20,40] ≠ [40,1,20]) ; seules les
//    listes d'enregistrements (objets) sont appariées sans ordre.
const CLES_VOLATILES = new Set(['TS', 'TotalMaxHealth', 'last_saved_pos']);
function jetonsActeurs(ctx) {
  const rel = ctx._relations, app = ctx._entityMatch?.roundtrip;
  if (!rel?.sujetParUuid || !app) return [null, null];
  const inverse = new Map(); for (const [sid, t] of app) if (t?.facts?.uuid !== undefined) inverse.set(String(t.facts.uuid), sid);
  return [(id) => (rel.sujetParUuid.has(String(id)) ? `acteur:${rel.sujetParUuid.get(String(id)).id}` : 'acteur:hors-registre'), (id) => (inverse.has(String(id)) ? `acteur:${inverse.get(String(id))}` : 'acteur:non-apparié')];
}
export function sansIds(x, village = false, jeton = null) {
  // (R117, K01) enregistrement de VILLAGE = structure connue du jeu (positions à ±1, identifiants d'acteurs) : scalaires relus comme avant ; ailleurs, types gardés
  if (village && typeof x === 'string') return scalaireClassique(x);
  if (Array.isArray(x)) return x.map((v) => sansIds(v, village, jeton));
  if (!x || typeof x !== 'object') return x;
  const o = {};
  for (const [k, v] of Object.entries(x)) {
    if (village && CLES_VOLATILES.has(k)) continue;
    if (village && k === 'ID') { if (jeton && x.last_saved_pos !== undefined) o[k] = jeton(scalaireClassique(v)); continue; } // (R117) identifiant relu avant l'appariement // habitant (acteur) ; joueur : identifiant de compte, retiré
    o[k] = village && k === 'Raiders' && Array.isArray(v) ? v.length : sansIds(v, village, jeton);
  }
  return o;
}
// Contre-audit r114 (A13) : aucune tolérance générique. Avant, TOUT tableau de trois nombres valait à ±1 près (compteurs et
// paramètres compris : [5,10,20] ≡ [6,11,21]) et toute liste d'objets était appariée sans ordre. Ici :
//  • ±1 bloc seulement sous une clé de POSITION d'un enregistrement de village (POSITIONS_VILLAGE) ;
//  • sans ordre seulement pour les listes d'habitants / joueurs / instances d'un enregistrement de village (LISTES_VILLAGE),
//    avec association exclusive maximale ; ailleurs l'ordre, les types et les valeurs sont gardés tels quels.
const POSITIONS_VILLAGE = new Set(['last_saved_pos', 'Pos', 'pos']);
const LISTES_VILLAGE = new Set(['Dwellers', 'Players', 'POI', 'instances', 'actors', 'Raiders']);
export function memeEnregistrement(a, b, village = false, cle = null) {
  if (village && POSITIONS_VILLAGE.has(cle) && Array.isArray(a) && Array.isArray(b) && a.length === 3 && b.length === 3 && a.every((v) => typeof v === 'number') && b.every((v) => typeof v === 'number')) return a.every((v, i) => Math.abs(v - b[i]) <= 1);
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!(Array.isArray(a) && Array.isArray(b) && a.length === b.length)) return false;
    if (!(village && LISTES_VILLAGE.has(cle) && a.some((v) => v && typeof v === 'object'))) return a.every((v, i) => memeEnregistrement(v, b[i], village, null));
    return appariementMaximal(a.length, b.length, (i, j) => memeEnregistrement(a[i], b[j], village, null)).size === a.length;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const k = new Set([...Object.keys(a), ...Object.keys(b)]); return [...k].every((c) => memeEnregistrement(a[c], b[c], village, c)); }
  return a === b && typeof a === typeof b;
}
