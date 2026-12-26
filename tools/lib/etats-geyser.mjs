// MCCB 2026-12 (constat A-6) : ÉTATS de bloc jugés À L'ALLER. Aucune table Java ↔ Bedrock n'est publiée par Mojang ;
// référence neutre : tables de GeyserMC (MIT, générées pour Java 26.3 et Bedrock 1.26.60 par mappings-generator,
// docs/reference/geyser-mappings/ : commit épinglé, licence). Validées le 05/12/2026 : identité concordante avec la table
// d'identité de MCCB pour 34 342 états sur 34 342 comparables ; biomes concordants avec les 15 identifiants relevés sur le
// serveur Bedrock officiel. GeyserMC n'est pas un convertisseur de mondes (passerelle de jeu en ligne).
//   Java → Bedrock : l'état Bedrock attendu est celui de la table pour l'état Java source ; chaque clé de cet état que le
//     registre Bedrock 1.26.70 définit doit avoir la même valeur dans la sortie (clé omise = défaut officiel, règle 43).
//   Bedrock → Java : l'état Java de la sortie doit être l'un des états Java que la table envoie sur l'état Bedrock source.
// Clés Bedrock recalculées des voisins (`minecraft:corner`, connexions, fil de redstone) : non jugées (CLE_B_DERIVEE ; R120-A1).
// Avant (registre 1.26.40) : absentes du registre, donc non jugées de même.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { javaReportsDir, bedrockRegistry, fullJavaState } from './registry.mjs';
import { DEFAUTS_BEDROCK } from './defauts-bedrock.mjs';
import { equivalents } from './identity.mjs';
// Audit A2 : nom de sortie admis par la table d'identité (même contrat que l'aspect identité) ; fluide (Table 1.6).
const admis = (ed, de, vers) => { const e = equivalents('block', ed, de); return e.status === 'equivalent' && (e.targets || []).includes(vers); };
const fluide = (n) => /^minecraft:(flowing_)?(water|lava)$/.exec(n || '')?.[2];
const require = createRequire(import.meta.url);
const nbt = require('prismarine-nbt');
const REF = fileURLToPath(new URL('../../docs/reference/geyser-mappings/', import.meta.url));

// R122b (contre-audit n° 5 du 18/12/2026) : valeurs de la table GeyserMC (table d'AFFICHAGE) remplacées là où elles contredisent la fonction du bloc.
//   • P1-B levier au sol / au plafond : GeyserMC inverse `open_bit` pour `facing=south|east` (aspect de la poignée) — or `open_bit` EST l'état
//     alimenté du levier Bedrock (serveur officiel 1.26.66.1 : lampe voisine allumée ⇔ open_bit 1, sol, plafond et mur — docs/reference/bedrock-levier-open-bit-bds-r122b.txt) : un levier Java allumé deviendrait
//     éteint. Règle : `open_bit` = `powered`, axe de la table (les deux sens d'un même axe ne se distinguent pas en Bedrock).
//   • P2-A bambou : la table met `age_bit` 0 partout et perd `stage` (Java : 1 = ne pousse plus) ; `age_bit` est ce même réglage côté Bedrock.
//     Règle : `age_bit` = `stage` (`age` reste l'épaisseur de la tige, comme dans la table).
export function corrigerTable(name, props, etats) {
  if (name === 'minecraft:lever' && etats.open_bit !== undefined) return { ...etats, open_bit: props.powered === 'true' ? 1 : 0 };
  // R128-27 (serveur officiel 1.26.70.3, joueur simulé, docs/reference/bedrock-orientations-r128-1.26.70.txt) : petite feuille tombante — regard nord → sud en
  // Java (jar) comme en Bedrock ; la table GeyserMC tourne d'un quart de tour.
  if (name === 'minecraft:small_dripleaf' && props.facing) return { ...etats, 'minecraft:cardinal_direction': props.facing };
  if (name === 'minecraft:bamboo' && props.stage !== undefined) return { ...etats, age_bit: Number(props.stage) };
  return etats;
}
let _t = null;
export function tables() {
  if (_t) return _t;
  const blocks = JSON.parse(fs.readFileSync(path.join(javaReportsDir(), 'blocks.json'), 'utf8'));
  const buf = fs.readFileSync(path.join(REF, 'blocks.nbt'));
  const raw = require('zlib').gunzipSync(buf);
  const parsed = nbt.protos.big.parsePacketBuffer('nbt', raw, 0).data;
  const liste = parsed.value.bedrock_mappings.value.value.map((e) => nbt.simplify({ type: 'compound', value: e }));
  const parJava = new Map(), parBedrock = new Map(), parBedrockSansAge = new Map();
  const defauts = DEFAUTS_BEDROCK; // règle 82 : défauts du serveur officiel
  const reg = bedrockRegistry();
  for (const [name, b] of Object.entries(blocks)) for (const st of b.states) {
    if (approximationTable(name, st.properties || {})) continue; // R120-P1-2/P1-3 : aucune référence (ni J→B, ni image B→J)
    const g = liste[st.id] || {};
    const bn = `minecraft:${String(g.bedrock_identifier ?? name).replace(/^minecraft:/, '')}`;
    const cle = cleJava(name, st.properties || {});
    const etats = corrigerTable(name, st.properties || {}, g.state || {});
    parJava.set(cle, { name: bn, states: etats });
    const kb = cleBedrock(bn, etats, reg, defauts);
    if (!parBedrock.has(kb)) parBedrock.set(kb, new Set());
    parBedrock.get(kb).add(cle);
    // Audit O4 : plante qui pousse — index sans l'âge (la table met un seul âge au corps ; le corps Java n'en a pas).
    if (PLANTE_B.test(bn)) { const ka = cleBedrock(bn, etats, reg, defauts, true); if (!parBedrockSansAge.has(ka)) parBedrockSansAge.set(ka, new Set()); parBedrockSansAge.get(ka).add(cle); }
  }
  _t = { parJava, parBedrock, parBedrockSansAge, reg, defauts };
  return _t;
}
// États NON jugés : bits de redstone (recalculés par le jeu au premier tick ; la table, faite pour l'affichage, les inverse
// parfois — entonnoir : le serveur officiel pose un entonnoir actif avec toggle_bit 0, la table attend 1) et âge des tiges
// de lianes / varech (seule la pointe pousse ; sans effet sur le corps).
// Propriétés Java que le jeu recalcule des voisins (mêmes listes que la famille block) : non jugées à l'aller B → J.
const FACES = ['north', 'south', 'east', 'west'];
const DERIVES = [[/_stairs$/, ['shape']], [/(_fence|iron_bars|_pane|_bars|_wall)$/, [...FACES, 'up']], [/redstone_wire$/, FACES], [/tripwire$/, FACES],
  [/chorus_plant$/, [...FACES, 'up', 'down']], [/^minecraft:fire$/, [...FACES, 'up']], [/_leaves$/, ['distance']], [/(grass_block|podzol|mycelium)$/, ['snowy']],
  [/repeater$/, ['locked']], [/campfire$/, ['signal_fire']], [/note_block$/, ['instrument']], [/fence_gate$/, ['in_wall']], [/^minecraft:vine$/, ['up']]];
// R122-C1/C4 (contre-audit du 18/12/2026) : UNE liste des propriétés Java que le jeu recalcule — voisins (DERIVES : murs, `in_wall`…) et
// signaux de redstone (`enabled`, `powered`, `triggered`, `power`, sauf la position du levier, réglée par le joueur, audit O3). Partagée par
// l'aller B → J (non jugées) et le retour Java (familles block et terrain : un écart limité à elles = ADAPTED). Avant : le retour Java avait
// sa propre liste, sans murs, `in_wall` ni signaux de redstone (J01 : 4 650 FAIL Chunker, 8 848 UMT sur les seuls murs et portillons).
// R122b : (P2-C, décision de l'utilisateur) états TRANSITOIRES finis par un tick programmé, comme le bouton enfoncé — phase du capteur sculk, inclinaison
// de la grande feuille, tête de piston courte ; (P2-D) `lit` de la lampe et de la torche de redstone (suit le signal, comme `powered`) ; (P2-E) `bottom`
// de l'échafaudage (recalculé du support par tick, comme `stability_check` côté Bedrock).
export const CLES_RECALCULEES_JAVA = Object.freeze([[/./, ['enabled']], [/^(?!minecraft:lever$)/, ['powered']], [/./, ['triggered', 'power']], ...DERIVES,
  [/sculk_sensor$/, ['sculk_sensor_phase']], [/^minecraft:big_dripleaf$/, ['tilt']], [/^minecraft:piston_head$/, ['short']],
  [/^minecraft:(redstone_lamp|redstone_torch|redstone_wall_torch)$/, ['lit']], [/^minecraft:scaffolding$/, ['bottom']],
  // R122c-P2T : autres états transitoires remis par un tick programmé (voir CLES_DERIVEES_RETOUR_JAVA) — sans référence à l'aller B → J
  [/^minecraft:sculk_shrieker$/, ['shrieking']], [/^minecraft:crafter$/, ['crafting']], [/^minecraft:suspicious_(sand|gravel)$/, ['dusted']],
  // R122d-A3 (audit n° 7) : catalyseur sculk `bloom`, tonneau `open` (voir CLES_DERIVEES_RETOUR_JAVA) — sans référence à l'aller B → J
  [/^minecraft:sculk_catalyst$/, ['bloom']], [/^minecraft:barrel$/, ['open']]]);
export const clesRecalculeesJava = (name) => [...new Set(CLES_RECALCULEES_JAVA.filter(([re]) => re.test(name)).flatMap(([, p]) => p))];
// R122b-C1 (serveur Java 26.3 officiel, 19/12/2026, docs/reference/java-recalcul-chargement-26.3-r122b.txt) : le jeu NE recalcule PAS au CHARGEMENT
// d'un chunk les propriétés tirées des voisins ni les signaux de redstone — 12 états incohérents posés (`setblock … strict` : murs, portillon `in_wall`,
// barrière, vitre, escalier, poudre `power`, répéteur, porte et trappe `powered`, bloc musical `instrument`, lampe `lit`), sauvegardés, serveur
// redémarré, chunk chargé (forcé) et laissé 12 s : tous INCHANGÉS ; une mise à jour de voisin les recalcule (témoin). Au RETOUR Java, ces écarts sont
// donc des pertes visibles, jugées (avant : ADAPTED). Seuls restent dérivés au retour les états transitoires décidés par l'utilisateur (P2-C).
// À l'aller B → J, CLES_RECALCULEES_JAVA reste la liste des propriétés sans référence Bedrock (non jugées) : inchangé.
// R122b-P2C (décision de l'utilisateur : transitoire = non jugé, comme le bouton) : états REMIS PAR UN TICK PROGRAMMÉ — classes du jar 26.3 qui
// appellent scheduleTick : ButtonBlock, BasePressurePlateBlock (plaques simples et pondérées), TripWireBlock, TripWireHookBlock, ObserverBlock,
// DetectorRailBlock. Non inclus : porte, trappe, répéteur, poudre (RepeaterBlock et DoorBlock n'en programment pas ici ; recalcul au voisin seulement).
// Côté Bedrock, leurs clés sont déjà dérivées (`button_pressed_bit`, `redstone_signal`, `powered_bit`, `rail_data_bit` : CLE_B_NON_JUGEE).
// R122c-P2T (contre-audit n° 6, 19/12/2026) : la liste suit son critère — toute classe du jar 26.3 dont le tick() PROGRAMMÉ remet l'état à son
// repos (javap -c, sorties dans docs/reference/java-ticks-transitoires-26.3-r122c.txt) : LightningRodBlock (`powered` → false), TargetBlock
// (`power` → 0), LecternBlock (changePowered(false)), SculkShriekerBlock (`shrieking` → false), CrafterBlock (dispenseFrom : `crafting` → false),
// SculkSensorBlock.deactivate (`power` → 0 avec la phase), BrushableBlock → BrushableBlockEntity.checkReset (`dusted` du sable / gravier suspect).
// Non inclus : DiodeBlock (répéteur, comparateur), RedstoneTorchBlock, RedstoneLampBlock — leur tick RECALCULE l'état d'après le signal voisin
// (programmé par une mise à jour de voisin), pas une remise au repos ; prouvés inchangés au chargement (R122b-C1).
export const CLES_DERIVEES_RETOUR_JAVA = Object.freeze([[/sculk_sensor$/, ['sculk_sensor_phase', 'power']], [/^minecraft:big_dripleaf$/, ['tilt']], [/^minecraft:piston_head$/, ['short']],
  [/_button$/, ['powered']], [/_pressure_plate$/, ['powered', 'power']], [/^minecraft:(tripwire|tripwire_hook|observer|detector_rail)$/, ['powered']],
  [/lightning_rod$/, ['powered']], [/^minecraft:target$/, ['power']], [/^minecraft:lectern$/, ['powered']], [/^minecraft:sculk_shrieker$/, ['shrieking']],
  [/^minecraft:crafter$/, ['crafting']], [/^minecraft:suspicious_(sand|gravel)$/, ['dusted']],
  // R122d-A3 (audit n° 7, javap du jar 26.3) : la méthode R122c ne lisait que les classes *Block ; trois états de plus suivent le même critère —
  // SculkCatalystBlock.tick remet PULSE (`bloom`) à false (tick programmé par SculkCatalystBlockEntity$CatalystListener.bloom) ; BarrelBlock.tick →
  // BarrelBlockEntity.recheckOpen remet `open` (tick programmé par ContainerOpenersCounter.scheduleRecheck) ; DaylightDetectorBlock.tickEntity recalcule
  // `power` toutes les 20 ticks (getGameTime % 20, updateSignalStrength) — le jeu le refait dans la seconde qui suit le chargement (côté Bedrock,
  // `redstone_signal` du capteur : mesuré recalculé, déjà dérivé). docs/reference/java-ticks-transitoires-26.3-r122d.txt.
  [/^minecraft:sculk_catalyst$/, ['bloom']], [/^minecraft:barrel$/, ['open']], [/^minecraft:daylight_detector$/, ['power']]]);
// Audit O3 (06/12/2026) : `output_subtract_bit` (mode du comparateur) est un RÉGLAGE du joueur, pas un état recalculé : jugé.
// R120-A1 (registre Bedrock 1.26.70) : clés Bedrock qui portent un état RECALCULÉ des voisins — coin d'escalier (`shape` Java),
// connexions (barrières, vitres, barreaux, chorus, feu, fil de déclenchement), directions du fil de redstone — non jugées, comme
// leurs propriétés Java (DERIVES). Avant : absentes du registre 1.26.40, donc jamais jugées à l'aller (au retour : comparées si présentes des deux côtés).
// R120-P1-2 / P1-3 (audit du 17/12/2026) : états Java sans représentation Bedrock exacte, pour lesquels la table GeyserMC choisit une valeur
// arbitraire — aucune référence : J→B non jugé (sans référence), et retirés des images B→J (avant : un panneau Bedrock nord acceptait 13 rotations).
//   • panneau suspendu au plafond NON attaché (`attached=false`) à rotation non cardinale : Bedrock n'a que 4 orientations (facing_direction) ;
//     la table laisse le défaut (nord) pour 12 rotations sur 16.
//   • bloc de champignon géant dont la combinaison de faces n'a pas de motif Bedrock (huge_mushroom_bits 0–9 et 14 ; tige 10 et 15).
const FACES_CHAMPIGNON = ['down', 'east', 'north', 'south', 'up', 'west'];
const motif = (l) => l.split(',').filter(Boolean).sort().join(',');
const EXACT_CHAPEAU = new Set(['', 'north,up,west', 'north,up', 'east,north,up', 'up,west', 'up', 'east,up', 'south,up,west', 'south,up', 'east,south,up', 'down,east,north,south,up,west'].map(motif));
const EXACT_TIGE = new Set(['east,north,south,west', 'down,east,north,south,up,west', ''].map(motif));
export function approximationTable(name, props) {
  if (/_hanging_sign$/.test(name) && !/_wall_hanging_sign$/.test(name)) return props.attached === 'false' && Number(props.rotation) % 4 !== 0;
  if (/^minecraft:(brown_mushroom_block|red_mushroom_block|mushroom_stem)$/.test(name)) {
    const f = FACES_CHAMPIGNON.filter((k) => props[k] === 'true').join(',');
    return !(name === 'minecraft:mushroom_stem' ? EXACT_TIGE : EXACT_CHAPEAU).has(f);
  }
  return false;
}
// (audit 3, P0-B) murs : `wall_connection_type_*` et `wall_post_bit` sont le même mécanisme (connexions recalculées des voisins) — avant : jugés à l'aller
// pour les seuls murs (UMT J01 : 8 848 échecs, sortie à « none ») alors que les barrières ne l'étaient pas, et non jugés de B → J (DERIVES `_wall`).
export const CLE_B_DERIVEE = /(^|:)(corner|connection_(north|south|east|west|up|down)|redstone_(north|south|east|west)|wall_connection_type_(north|south|east|west)|wall_post_bit)$/;
// R120-P1-4 : `suspended_bit` (fil de déclenchement) et `stability_check` (échafaudage) : la table les fixe à 1 quel que soit l'état Java (qui ne
// porte pas cette information), défaut Bedrock 0 — sens en jeu non mesuré : non jugés.
// R122b : (P2-C) `sculk_sensor_phase`, `big_dripleaf_tilt` — états transitoires, comme `button_pressed_bit` ; (P2-E) clés du registre 1.26.70 que la
// table 1.26.60 et les défauts du serveur ne connaissent pas : `locked` (répéteur, recalculé comme la propriété Java), `bottom` (échafaudage).
// R122c (P2-T) : états transitoires côté Bedrock — `active` (hurleur sculk), `crafting` (fabricateur), `brushed_progress` (sable / gravier suspect) ;
// clés propres à ces blocs dans le registre 1.26.70 (sonde audit-agent-6/nonjuge-cles.mjs).
const NON_JUGE = new RegExp(`${/(^|:)(bloom|toggle_bit|powered_bit|triggered_bit|output_lit_bit|button_pressed_bit|rail_data_bit|in_wall_bit|update_bit|redstone_signal|suspended_bit|stability_check|sculk_sensor_phase|big_dripleaf_tilt|locked|bottom|active|crafting|brushed_progress)$/.source}|${CLE_B_DERIVEE.source}`);
// R122-C4 : la MÊME liste vaut au retour d'une source Bedrock (familles block et terrain) — avant, seules les clés de voisinage y étaient dérivées.
export const CLE_B_NON_JUGEE = NON_JUGE;
// R122d-A3 : clé Bedrock transitoire PROPRE À UN BLOC (le nom de la clé sert ailleurs : `open_bit` des portes et trappes est jugé) — tonneau.
export const CLES_B_TRANSITOIRES_DU_BLOC = Object.freeze([[/^minecraft:barrel$/, /^open_bit$/]]);
export const cleBTransitoireDuBloc = (bloc, cle) => CLES_B_TRANSITOIRES_DU_BLOC.some(([rb, rk]) => rb.test(bloc) && rk.test(cle));
// R122c-B10 (contre-audit n° 6, 19/12/2026, serveur Bedrock officiel 1.26.66.1, docs/reference/bedrock-recalcul-chargement-1.26.66-r122c.txt) : le jeu
// Bedrock garde-t-il au CHARGEMENT d'un chunk un état de voisinage ou de redstone INCOHÉRENT écrit par une sortie ? Sortie J → B de Chunker (J01, blocs
// entourés de barrières, aucun signal) chargée par le serveur, lue tout de suite, après 30 s de ticks et après redémarrage ; témoin : mise à jour de voisin.
//   GARDÉS (non recalculés) : connexions et poteau des murs, `in_wall_bit` du portillon, `button_pressed_bit`, `powered_bit` du fil de déclenchement, de
//     l'observateur et du paratonnerre, `redstone_signal` de la plaque pondérée, `output_lit_bit` du comparateur → au RETOUR Bedrock, un écart sur eux est
//     une perte visible : JUGÉS (avant : dérivés, ADAPTED). Généralisés à la famille du bloc mesuré (tous les murs, boutons, plaques, paratonnerres).
//   RECALCULÉS au chargement : `redstone_signal` de la poudre et du capteur de lumière, `triggered_bit` du distributeur, `rail_data_bit` du rail, `toggle_bit`
//     de l'entonnoir → restent dérivés. `minecraft:corner`, `minecraft:connection_*` : selon le chunk (R128-30). Non mesurés :
//     `toggle_bit` de la cloche et les autres clés de NON_JUGE → restent dérivés (hypothèse déclarée, KNOWN_LIMITATIONS § 1.14).
// Placement par commande (`setblock`, `structure load`) : l'état est recalculé à la pose — ce n'est pas un chargement (même référence).
// R122c-A1 (décision de l'utilisateur) : les clés gardées NON transitoires sont aussi jugées à l'aller J → B (ecartsClesJugees, plus bas) ; les transitoires
// gardés (bouton, plaques, fil, observateur, paratonnerre) restent dérivés dans les deux sens (CLES_B_TRANSITOIRES).
export const CLES_B_GARDEES_AU_CHARGEMENT = Object.freeze([[/(_wall|^minecraft:border_block)$/, /^(wall_connection_type_(north|south|east|west)|wall_post_bit)$/],
  [/fence_gate$/, /^in_wall_bit$/], [/_button$/, /^button_pressed_bit$/], [/^minecraft:(trip_wire|observer|(\w+_)?lightning_rod)$/, /^powered_bit$/],
  [/_pressure_plate$/, /^redstone_signal$/], [/^minecraft:(powered|unpowered)_comparator$/, /^output_lit_bit$/]]);
export const cleBGardeeAuChargement = (bloc, cle) => CLES_B_GARDEES_AU_CHARGEMENT.some(([rb, rk]) => rb.test(bloc) && rk.test(cle));
// R122c-A1 (décision de l'utilisateur, 19/12/2026) : les états TRANSITOIRES (bouton, plaques, fil de déclenchement, observateur, paratonnerre — remis
// au repos par un tick programmé côté Java, CLES_DERIVEES_RETOUR_JAVA) restent non jugés, de façon SYMÉTRIQUE : ni à l'aller, ni au retour Bedrock,
// même si le serveur Bedrock les garde au chargement. Restent JUGÉES (aller J → B et retour Bedrock) : connexions et poteau des murs, `in_wall_bit`,
// `output_lit_bit` du comparateur.
export const CLES_B_TRANSITOIRES = Object.freeze([[/_button$/, /^button_pressed_bit$/], [/^minecraft:(trip_wire|observer|(\w+_)?lightning_rod)$/, /^powered_bit$/], [/_pressure_plate$/, /^redstone_signal$/]]);
/** Clé Bedrock d'ordinaire non jugée (NON_JUGE) mais JUGÉE parce que le jeu la garde au chargement et qu'elle n'est pas transitoire (R122c-B10, R122c-A1). */
export const cleBJugee = (bloc, cle) => cleBGardeeAuChargement(bloc, cle) && !CLES_B_TRANSITOIRES.some(([rb, rk]) => rb.test(bloc) && rk.test(cle));
/** Clé Bedrock dérivée AU RETOUR d'une source Bedrock (block, terrain) : non jugée à l'aller ET recalculée, non mesurée ou transitoire. */
export const cleBDeriveeAuRetour = (bloc, cle) => (CLE_B_NON_JUGEE.test(cle) || cleBTransitoireDuBloc(bloc, cle)) && !cleBJugee(bloc, cle);
/**
 * R122c-A1 : clés Bedrock gardées au chargement, jugées à l'ALLER J → B. Valeur attendue = celle que la table GeyserMC donne pour l'état Java source
 * (`exp.states`) ; table muette pour la clé = non jugée (renvoyée dans `muettes`). Clé omise par la sortie = défaut officiel (règle 82).
 */
// R128-30 (mesuré sur le serveur officiel 1.26.70.3, docs/reference/bedrock-connexions-1.26.70.txt) : coin d'escalier et liaisons (barrière, vitre, barreaux, chorus,
// feu, fil, poudre) — recalculés au chargement, SAUF dans un chunk dont les métadonnées portent `NeighborAwareBlockUpgradeVersion` 8 (jeu actuel, Chunker) : gardés
// tels qu'écrits, donc jugés (`liaisons` vrai : BedrockWorld.liaisonsGardees). Clé omise = aucune liaison.
export const CLE_B_LIAISON = /^(minecraft:corner|minecraft:connection_(north|south|east|west|up|down)|redstone_(north|south|east|west))$/;
export const liaisonAbsente = (cle) => (/connection_/.test(cle) ? 0 : 'none');
export function ecartsClesJugees(name, expStates, tgtStates, defauts, liaisons = false) {
  const ecarts = [], muettes = [];
  for (const k of bedrockRegistry().blockStateKeys.get(name) || []) {
    const li = liaisons === true && CLE_B_LIAISON.test(k);
    if (!li && (!CLE_B_NON_JUGEE.test(k) || !cleBJugee(name, k))) continue;
    if (expStates?.[k] === undefined) { muettes.push(k); continue; }
    const vu = tgtStates?.[k] ?? defauts[name]?.[k] ?? (li ? liaisonAbsente(k) : undefined);
    if (vu === undefined || String(vu) !== String(expStates[k])) ecarts.push(`${k}:${expStates[k]}->${vu}`);
  }
  return { ecarts, muettes };
}
// R122-C6 : états Bedrock qu'AUCUN état Java ne porte — aller : sans référence (NE) ; retour : perte réelle, comptée et DÉCLARÉE (KNOWN_LIMITATIONS
// § 2), signalée dans la preuve (`sans_porteur_java`), comme l'âge d'un corps de plante dans le terrain (audit O4). Purpur : l'axe Java est porté
// par `purpur_pillar`, pas par `purpur_block`.
// R122b (P2-H) : liste complétée par le balayage des clés que la table fixe à une constante faute de porteur Java — orientation de la citrouille non
// sculptée, sens d'un éventail de corail au sol, neige qui couvre une plante, âge du feu des âmes, âge de la pousse de bambou. Aller J → B : ces clés
// ne sont pas comparées (aucune valeur Java ne les détermine) ; aller B → J : sans référence ; retour Bedrock : perte comptée et nommée.
const CORAUX = ['brain', 'bubble', 'fire', 'horn', 'tube'].flatMap((c) => [`minecraft:${c}_coral_fan`, `minecraft:dead_${c}_coral_fan`]);
export const ETATS_B_SANS_PORTEUR_JAVA = Object.freeze({ 'minecraft:purpur_block': ['pillar_axis'], 'minecraft:bedrock': ['infiniburn_bit'], 'minecraft:suspicious_sand': ['hanging'], 'minecraft:suspicious_gravel': ['hanging'],
  'minecraft:pumpkin': ['minecraft:cardinal_direction'], 'minecraft:snow_layer': ['covered_bit'], 'minecraft:soul_fire': ['age'], 'minecraft:bamboo_sapling': ['age_bit'],
  ...Object.fromEntries(CORAUX.map((n) => [n, ['coral_fan_direction']])) });
const AGE_TIGE = /_age$|^growing_plant_age$|^age$/;
const cleJava = (name, props) => `${name}[${Object.keys(props).sort().map((k) => `${k}=${props[k]}`).join(',')}]`;
/** État Bedrock canonique : clés du registre (1.26.70) seulement, hors clés recalculées, défauts officiels complétés. */
// Portes : Bedrock ne garde la charnière que sur la moitié HAUTE, l'orientation et l'ouverture que sur la moitié BASSE
// (l'autre moitié se déduit en jeu). R128-27 : cloche et petite feuille mesurées, jugées.
// `retour` : seules les clés que le JEU ne lit pas (porte, panneau suspendu) ; le pot reste comparé au retour (même édition).
// Rapport F/G (G12) : `nonProuve` — clés exclues sans mécanisme démontré (pot : jugé avec ses tessons) ; elles ne valent plus conformité :
// une différence qui ne porte que sur elles, ou sur un bit de redstone, est rendue `nonJuge` (nommée et comptée par le terrain).
export function clesPortee(name, states, retour = false) {
  if (/_door$/.test(name)) return Number(states?.upper_block_bit) ? new Set(['door_hinge_bit', 'upper_block_bit']) : new Set(['minecraft:cardinal_direction', 'direction', 'open_bit', 'upper_block_bit']);
  // R122b (P1-A) : panneau suspendu MURAL (`hanging` 0) — le jeu ne lit que `facing_direction` ; `attached_bit` n'a de sens qu'au plafond. Le jeu
  // natif écrit 0 (B01 : 4 panneaux), la table GeyserMC 1 : avant, 94 FAIL J01 pour chacun des trois convertisseurs qui écrivent 0, et B → J sans référence.
  if (/_hanging_sign$/.test(name)) return Number(states?.hanging) ? new Set(['hanging', 'attached_bit', Number(states?.attached_bit) ? 'ground_sign_direction' : 'facing_direction']) : new Set(['hanging', 'facing_direction']);
  if (retour === true || retour === 'prouve') return null;
  // R128-27 : pot décoré — nord = direction 0 (mesuré) ; un demi-tour avec les tessons inversés donne le même pot : la direction est jugée avec les tessons (famille block_entity).
  if (name === 'minecraft:decorated_pot') return new Set([]);
  return null;
}
/** Clés exclues sans preuve dont les valeurs diffèrent entre deux états du même bloc Bedrock. */
function exclusDifferents(name, sa, sb, reg, defauts) {
  const out = []; const pa = { ...(defauts[name] || {}), ...(sa || {}) }, pb = { ...(defauts[name] || {}), ...(sb || {}) };
  const prouve = clesPortee(name, pa, 'prouve'), large = clesPortee(name, pa);
  for (const k of reg.blockStateKeys.get(name) || []) if (k !== 'update_bit' && !cleBJugee(name, k) && (NON_JUGE.test(k) || cleBTransitoireDuBloc(name, k) || (large && !large.has(k))) && !(prouve && !prouve.has(k)) && pa[k] !== undefined && pb[k] !== undefined && String(pa[k]) !== String(pb[k])) out.push(k);
  return out;
}
function cleBedrock(name, states, reg, defauts, tige = false) {
  const cles = reg.blockStateKeys.get(name) || [];
  const portee = clesPortee(name, { ...(defauts[name] || {}), ...(states || {}) });
  const o = {};
  for (const k of cles) {
    if (NON_JUGE.test(k) || cleBTransitoireDuBloc(name, k) || (tige && AGE_TIGE.test(k)) || (portee && !portee.has(k))) continue; const v = states?.[k] ?? defauts[name]?.[k]; if (v !== undefined) o[k] = String(v); }
  // (R128-27) cloche au sol, au plafond ou entre deux murs : un demi-tour ne se voit pas ; contre un seul mur, la direction désigne ce mur
  if (name === 'minecraft:bell' && o.attachment !== 'side' && o.direction !== undefined) o.direction = String(Number(o.direction) % 2);
  return `${name}${JSON.stringify(Object.fromEntries(Object.entries(o).sort()))}`;
}

/** Plantes qui poussent (Java) : corps → tête, et sens de pousse (-1 vers le bas, +1 vers le haut). */
const PLANTE_B = /^minecraft:(cave_vines(_body_with_berries|_head_with_berries)?|weeping_vines|twisting_vines|kelp)$/;
export const TETE_DE_CORPS = { 'minecraft:cave_vines_plant': 'minecraft:cave_vines', 'minecraft:weeping_vines_plant': 'minecraft:weeping_vines', 'minecraft:twisting_vines_plant': 'minecraft:twisting_vines', 'minecraft:kelp_plant': 'minecraft:kelp' };
export const SENS_POUSSE = { 'minecraft:cave_vines': -1, 'minecraft:weeping_vines': -1, 'minecraft:twisting_vines': 1, 'minecraft:kelp': 1 };
/** Verdict de l'état à l'aller : { ok:true } | { ok:false, attendu, observe } | null (pas de référence). */
/**
 * R125-D2 (audit de la notation du 20/12, décision D-2) — aller J → B : pour ces blocs, Bedrock a plus de valeurs que Java et la table GeyserMC en choisit
 * UNE (betterave, pichet, torche-fleur, buisson de baies : `growth` ; jigsaw tourné vers le bas ou le haut : `rotation`). Les autres valeurs n'ont jamais été
 * mesurées équivalentes ou non (aspect en jeu : client requis ; les tables de butin des cultures ne sont pas dans les packs du serveur). METHODOLOGY F01–G23 (5) :
 * une tolérance non mesurée n'excuse ni n'accuse → NON ÉVALUÉ quand SEULE cette clé diffère du choix GeyserMC (même bloc, mêmes autres clés).
 * Toute autre différence (autre bloc, autre `facing_direction`, autre `upper_block_bit`) reste jugée ; le retour reste exact.
 */
const STADES_NON_MESURES = { 'minecraft:beetroot': 'growth', 'minecraft:pitcher_crop': 'growth', 'minecraft:torchflower_crop': 'growth', 'minecraft:sweet_berry_bush': 'growth', 'minecraft:jigsaw': 'rotation' };
const lireCle = (x) => { const m = /^([a-z0-9_:.]+)(\{.*\})$/.exec(String(x ?? '')); if (!m) return null; try { return { name: m[1], states: JSON.parse(m[2]) }; } catch { return null; } };
export function stadeNonMesure(v) {
  const a = lireCle(v.attendu), o = lireCle(v.observe); if (!a || !o || a.name !== o.name) return false;
  const cle = STADES_NON_MESURES[a.name]; if (!cle) return false;
  if (a.name === 'minecraft:jigsaw' && !['0', '1'].includes(String(a.states.facing_direction))) return false;
  const ks = new Set([...Object.keys(a.states), ...Object.keys(o.states)]);
  return [...ks].every((k) => k === cle || String(a.states[k]) === String(o.states[k])) && String(a.states[cle]) !== String(o.states[cle]);
}
/**
 * R128-29 — état SOURCE qu'aucun état de l'autre édition ne porte (etatDirect muet, bloc gardé) : { perdu: [propriétés] } = perte sans solution, comptée NORMALE
 * (décision de l'utilisateur, 22/12/2026) ; { garde: true } = rien de perdu ; null = pas de référence. Mesuré (1.26.70.3) : un feu posé sur la bedrock à
 * `infiniburn_bit` 0 s'éteint (20 sur 20 en 70 s), à 1 il reste (20 sur 20) ; en Java toute bedrock de l'End entretient le feu (tag `infiniburn_end`), ailleurs aucune.
 * Restent sans référence les clés sans effet établi (orientation de la citrouille entière, `hanging`, `covered_bit`, âges).
 */
export function etatSansPorteur(srcEd, src, dim) {
  if (srcEd === 'java') { const p = fullJavaState(src.name, src.props).props; return approximationTable(src.name, p) ? { perdu: [/_sign$/.test(src.name) ? 'rotation' : 'faces'] } : null; }
  const { defauts } = tables(), k = (ETATS_B_SANS_PORTEUR_JAVA[src.name] || []).filter((c) => ['infiniburn_bit', 'pillar_axis', 'coral_fan_direction'].includes(c) && src.states?.[c] !== undefined && String(src.states[c]) !== String(defauts[src.name]?.[c]));
  if (!k.length) return null;
  return src.name === 'minecraft:bedrock' && dim === 'minecraft:the_end' ? { garde: true } : { perdu: k };
}
/**
 * R128-102 (règle 488) — aller J → B, lit enregistré OCCUPÉ et rendu LIBRE : pas une perte. `occupied` dit qu'un dormeur s'y trouvait à l'enregistrement ; Bedrock ne
 * libère jamais un lit écrit `occupied_bit` 1 sans son dormeur. Mesuré au serveur 1.26.70.3 (26/12/2026) : lits recopiés occupés, 0 villageois couché sur 8 ; rendus
 * libres, 8 sur 8. Cette clé SEULE, dans ce sens SEUL : lit libre rendu occupé, autre orientation, autre moitié = écart. La recopie telle quelle reste conforme.
 */
const litLibere = (props, a, b) => props.occupied === 'true' && a.includes('"occupied_bit":"1"') && a.replace('"occupied_bit":"1"', '"occupied_bit":"0"') === b;
export function etatDirect(srcEd, src, tgt, { liaisons = false } = {}) {
  const { parJava, parBedrock, reg, defauts } = tables();
  if (srcEd === 'java') {
    const full = fullJavaState(src.name, src.props);
    const exp = parJava.get(cleJava(src.name, full.props));
    if (!exp) return null;
    const tige = /_plant$/.test(src.name);
    if (exp.name !== tgt.name) {
      // Audit A2 (16/12/2026) : un AUTRE nom admis par l'identité (dalle simple ↔ double, capteur inversé…) n'échappe plus à
      // l'état. Même fluide (eau ↔ eau qui coule, Table 1.6, vérifié en jeu) : état comparé sous le nom attendu. Sinon : la
      // sortie doit être l'image, par la même table, de l'état Java source. Nom non admis : identité en échec, jugée ailleurs.
      if (fluide(exp.name) && fluide(exp.name) === fluide(tgt.name)) tgt = { ...tgt, name: exp.name, ecrit: tgt.name };
      else {
        if (!admis('java', src.name, tgt.name)) return null;
        const kt = cleBedrock(tgt.name, tgt.states, reg, defauts);
        const set = parBedrock.get(kt);
        if (!set) return null; // nom admis, état qu'aucun état Java ne donne dans la table : sans référence, compté non jugé
        // R122d-A2 (audit n° 7) : sous un AUTRE nom admis (comparateur allumé ↔ éteint), les clés gardées au chargement restent jugées contre la table
        // (avant : `unpowered_comparator` + `output_lit_bit` 0 passait pour un comparateur allumé, alors que `powered_comparator` + 0 échouait).
        { const { ecarts: ecN } = ecartsClesJugees(tgt.name, exp.states, tgt.states, defauts); if (ecN.length) return { ok: false, attendu: `${cleBedrock(exp.name, exp.states, reg, defauts, tige)} + ${ecN.map((e) => e.split('->')[0]).join(', ')}`, observe: `${kt} (${ecN.join(', ')})` }; }
        if (set.has(cleJava(src.name, full.props))) return { ok: true };
        // R122b (P2-D) : signal de redstone porté par le NOM Bedrock (répéteur, comparateur, torche, lampe alimentés ou non) — comme à l'aller B → J et au
        // retour, une propriété Java recalculée (`powered`, `lit`) n'est pas jugée : l'image de la sortie qui ne diffère de la source que par elle passe.
        const derS = new Set(clesRecalculeesJava(src.name));
        const sansS = (x) => x.replace(/\[(.*)\]$/, (_, p) => `[${p.split(',').filter((kv) => kv && !derS.has(kv.split('=')[0])).join(',')}]`);
        const kS = sansS(cleJava(src.name, full.props));
        if ([...set].some((x) => x.startsWith(`${src.name}[`) && sansS(x) === kS)) return { ok: true, nonJuge: [...derS].filter((p) => full.props[p] !== undefined) };
        return { ok: false, attendu: cleBedrock(exp.name, exp.states, reg, defauts, tige), observe: kt };
      }
    }
    // Clé omise par la sortie : valeur que le jeu lui donne (règle 82, plus aucune clé « à défaut inconnu »).
    // Seule exception PROUVÉE (aller seulement, le retour reste exact) : la citrouille non sculptée — Java n'a qu'un état, et
    // son orientation Bedrock est invisible (pack de ressources Bedrock : face sud = `pumpkin_face`, dont la variante de la
    // citrouille non sculptée est `pumpkin_side`, comme les trois autres côtés). Torches, quartz, purpur : orientation visible,
    // jugée.
    // Règle 87 (06/12/2026) : `hanging` du sable / gravier suspect — Java n'a pas cette donnée ; défaut du jeu = 1 (BDS
    // 1.26.66.1, `setblock` sans état), la table en met 0, et 0 comme 1 tombent quand le support disparaît
    // (docs/reference/bedrock-suspicious-hanging-bds.txt) : valeur non déterminée par la source, sans effet mesuré. Aller seulement.
    // R122b (P2-H) : généralisé à toute clé Bedrock sans porteur Java (ETATS_B_SANS_PORTEUR_JAVA : citrouille, sable / gravier suspect, purpur,
    // socle, éventail de corail, neige, feu des âmes, pousse de bambou) — aucune valeur Java ne la détermine.
    const omises = ETATS_B_SANS_PORTEUR_JAVA[exp.name] || [];
    const sansOmises = (st) => (omises.length ? Object.fromEntries(Object.entries(st || {}).filter(([k]) => !omises.includes(k))) : st);
    const a = cleBedrock(exp.name, sansOmises(exp.states), reg, { ...defauts, [exp.name]: sansOmises(defauts[exp.name]) }, tige), b = cleBedrock(tgt.name, sansOmises(tgt.states), reg, { ...defauts, [tgt.name]: sansOmises(defauts[tgt.name]) }, tige);
    if (a !== b && exp.name === 'minecraft:cauldron' && full.props.level !== undefined) {
      // Contrôle du 06/12/2026 : niveau du chaudron — Bedrock 0–6, Java 1–3 ; une fiole vaut 2 niveaux Bedrock (1 → 2), la
      // table donne 1 → 3 (rendu) : les deux sont acceptés ; le reste de l'état doit concorder.
      const L = Number(full.props.level), vu = Number(tgt.states?.fill_level ?? defauts[tgt.name]?.fill_level);
      const sans = (k) => k.replace(/"fill_level":"\d+"/, '');
      if (sans(a) === sans(b) && [2 * L, Number(exp.states.fill_level)].includes(vu)) return { ok: true };
    }
    if (a !== b && litLibere(full.props, a, b)) return { ok: true, nonJuge: ['occupied'] }; // (R128-102)
    if (a !== b) return { ok: false, attendu: a, observe: tgt.ecrit ? tgt.ecrit + b.slice(tgt.name.length) : b }; // (A2) nom réellement écrit
    // R122c-A1 : clés gardées au chargement par le jeu Bedrock (murs, `in_wall_bit`, `output_lit_bit` du comparateur) — jugées à l'aller (même nom seulement)
    if (exp.name === tgt.name) { const { ecarts } = ecartsClesJugees(exp.name, exp.states, tgt.states, defauts, liaisons); if (ecarts.length) return { ok: false, attendu: `${a} + ${ecarts.map((e) => e.split('->')[0]).join(', ')}`, observe: `${b} (${ecarts.join(', ')})` }; }
    const nonJuge = exclusDifferents(exp.name, sansOmises(exp.states), sansOmises(tgt.states), reg, { ...defauts, [exp.name]: sansOmises(defauts[exp.name]) });
    return nonJuge.length ? { ok: true, nonJuge } : { ok: true };
  }
  // Chaudron Bedrock à niveau impair (1, 3, 5 sur 6) : entre deux niveaux Java — arrondi inférieur ou supérieur accepté.
  if (src.name === 'minecraft:cauldron' && /_cauldron$/.test(tgt.name) && Number(src.states?.fill_level) % 2 === 1) {
    const n = Number(src.states.fill_level), L = Number(tgt.props?.level);
    const liq = { water: 'minecraft:water_cauldron', lava: 'minecraft:lava_cauldron', powder_snow: 'minecraft:powder_snow_cauldron' }[String(src.states.cauldron_liquid ?? 'water')];
    if (tgt.name === liq && tgt.name !== 'minecraft:lava_cauldron') return [Math.floor(n / 2), Math.ceil(n / 2)].includes(L) ? { ok: true } : { ok: false, attendu: `${liq}[level=${Math.floor(n / 2)}|${Math.ceil(n / 2)}]`, observe: `${tgt.name}[level=${L}]` };
  }
  let set = parBedrock.get(cleBedrock(src.name, src.states, reg, defauts));
  if (!set && PLANTE_B.test(src.name)) set = tables().parBedrockSansAge.get(cleBedrock(src.name, src.states, reg, defauts, true));
  // R122b (P2-F) : liquide Bedrock IMMOBILE à profondeur non nulle (`lava` / `water` + liquid_depth 1–15) — même fluide que `flowing_*` à la même
  // profondeur (Table 1.6, déjà appliquée à l'aller J → B) ; avant : sans référence (B03 : 13 sujets × 4 convertisseurs).
  if (!set && fluide(src.name) && !/^minecraft:flowing_/.test(src.name)) set = parBedrock.get(cleBedrock(`minecraft:flowing_${fluide(src.name)}`, src.states, reg, defauts));
  if (!set) return null;
  const full = fullJavaState(tgt.name, tgt.props);
  const k = cleJava(tgt.name, full.props);
  // Propriétés Java de redstone et dérivées (recalculées par le jeu) : non jugées — un état qui ne diffère que par elles passe.
  // R122d-A1 (audit n° 7) : propriétés Java dont la clé Bedrock source est GARDÉE au chargement et non transitoire (murs, `in_wall`, sortie du
  // comparateur) — jugées par l'image de la sortie dans la table (ecartsGardeesBJ), symétrique de l'aller J → B (R122c-A1) ; retirées des « non jugées ».
  const gardees = proprietesJavaGardees(src.name, tgt.name);
  const voisins = DERIVES.filter(([re]) => re.test(tgt.name)).flatMap(([, p]) => p).filter((p) => full.props[p] !== undefined && !gardees.includes(p));
  // (R122-C1) liste partagée avec le retour Java ; audit O3 : le levier ne se recalcule pas — `powered` est sa position (jugée), exclue de la liste.
  const der = new Set(clesRecalculeesJava(tgt.name));
  if (/_door$/.test(tgt.name)) { if (tgt.props?.half === 'upper') { der.add('facing'); der.add('open'); } else der.add('hinge'); }
  if (tgt.name === 'minecraft:decorated_pot') der.add('facing'); // (R128-27) jugée avec les tessons (block_entity)
  const sansR = (x) => { const m = /^(.*)\[(.*)\]$/.exec(x); return m ? `${m[1]}[${m[2].split(',').filter((kv) => kv && !der.has(kv.split('=')[0])).join(',')}]` : x; };
  // (G12) propriétés que Bedrock ne stocke pas et que Java calcule des voisins (forme d'escalier, faces d'une barrière…) : leur valeur
  // n'est pas jugée ici, et c'est dit ; bits de redstone et orientations non établies : dits quand ils diffèrent de la table.
  if ([...set].some((x) => sansR(x) === sansR(k))) {
    const ecBJ = ecartsGardeesBJ(src, tgt.name, full.props, defauts); if (ecBJ.length) return { ok: false, attendu: `${[...set].slice(0, 2).join(' | ')} + ${ecBJ.map((e) => e.split('->')[0]).join(', ')}`, observe: `${k} (${ecBJ.join(', ')})` }; // (R122d-A1)
    const exclus = set.has(k) ? [] : [...der].filter((p) => !voisins.includes(p) && !gardees.includes(p) && full.props[p] !== undefined && !(/_door$/.test(tgt.name) && (tgt.props?.half === 'upper' ? ['facing', 'open'] : ['hinge']).includes(p)) && ![...set].some((x) => sansR(x) === sansR(k) && x.includes(`${p}=${full.props[p]}`)));
    const nonJuge = [...voisins, ...exclus];
    return nonJuge.length ? { ok: true, nonJuge } : { ok: true };
  }
  // Audit O4 (06/12/2026) : corps Java d'une plante qui pousse (Bedrock ne distingue pas tête / corps, la table ne donne que
  // la tête) — même état que la tête attendue, sans `age` (le corps Java n'en a pas). Avant : non jugé, ce qui favorisait
  // la sortie qui écrit des têtes partout. La place de la tête (bout de tige) est jugée par la famille terrain.
  const tete = TETE_DE_CORPS[tgt.name];
  if (tete) {
    const sansAge = (x) => x.replace(tete, tgt.name).replace(/\[(.*)\]$/, (_, p) => `[${p.split(',').filter((kv) => kv && kv.split('=')[0] !== 'age').join(',')}]`);
    const attendus = [...new Set([...set].filter((x) => x.startsWith(`${tete}[`)).map(sansAge))];
    if (attendus.length) return attendus.includes(k) ? { ok: true } : { ok: false, attendu: attendus.slice(0, 4), observe: k };
  }
  if (![...set].some((x) => x.startsWith(`${tgt.name}[`))) {
    // Audit A2 : autre nom Java admis par l'identité — jugé par l'image de l'état Java de sortie dans la même table.
    if (!admis('bedrock', src.name, tgt.name)) return null; // autre bloc : identité jugée ailleurs
    const img = parJava.get(k);
    if (!img) return null;
    return cleBedrock(img.name, img.states, reg, defauts) === cleBedrock(src.name, src.states, reg, defauts) ? { ok: true } : { ok: false, attendu: [...set].slice(0, 4), observe: k };
  }
  if (set.has(k)) { const ecBJ = ecartsGardeesBJ(src, tgt.name, full.props, defauts); return ecBJ.length ? { ok: false, attendu: [...set].slice(0, 4), observe: `${k} (${ecBJ.join(', ')})` } : { ok: true }; } // (R122d-A1)
  return { ok: false, attendu: [...set].slice(0, 4), observe: k };
}
// R122d-A1 : propriétés Java portées par une clé Bedrock gardée au chargement et non transitoire (cleBJugee), selon le bloc source et la sortie.
const JAVA_DE_CLE_GARDEE = Object.freeze([[/(_wall|^minecraft:border_block)$/, /_wall$/, [...FACES, 'up']], [/fence_gate$/, /fence_gate$/, ['in_wall']], [/^minecraft:(powered|unpowered)_comparator$/, /^minecraft:comparator$/, ['powered']]]);
export function proprietesJavaGardees(srcB, tgtJ) { return JAVA_DE_CLE_GARDEE.filter(([rb, rj]) => rb.test(srcB) && rj.test(tgtJ)).flatMap(([, , p]) => p); }
/** R122d-A1 : aller B → J — clés Bedrock gardées (cleBJugee) de la source comparées à l'IMAGE, par la table, de l'état Java de la sortie (table muette : non jugée). */
export function ecartsGardeesBJ(src, tgtName, tgtProps, defauts) {
  if (!proprietesJavaGardees(src.name, tgtName).length) return [];
  const img = tables().parJava.get(cleJava(tgtName, tgtProps)); if (!img) return [];
  const out = [];
  for (const k of bedrockRegistry().blockStateKeys.get(src.name) || []) {
    if (!cleBJugee(src.name, k) || img.states?.[k] === undefined) continue;
    const vu = src.states?.[k] ?? defauts[src.name]?.[k];
    if (vu === undefined || String(vu) !== String(img.states[k])) out.push(`${k}:${vu}->${img.states[k]}`);
  }
  return out;
}
// R122-C5 (contre-audit du 18/12/2026) : `powered_shelf_type` (étagère alimentée) — la valeur de la table GeyserMC est retenue, non prouvée en jeu
// mais établie par CONSENSUS : elle suit l'ordre de l'énumération Java `side_chain` (rapport blocks.json 26.3 : unconnected, right, center, left
// = 0..3), et deux convertisseurs indépendants l'écrivent (J01 : Chunker 794 PASS, UMT 786 PASS ; WorldSwitch c33 inverse 1 ↔ 3 : 396 FAIL).
// Le contrôle ci-dessous (contrat R122-C5) rend la suite rouge pour toute table qui s'écarterait de cet ordre : elle devrait être rejugée.
export const CONSENSUS_POWERED_SHELF_TYPE = Object.freeze({ regle: 'side_chain d’indice i (ordre du jeu Java 26.3) → powered_shelf_type i',
  sources: ['ordre de l’énumération Java side_chain (blocks.json 26.3)', 'table GeyserMC 26.3 ↔ 1.26.60', 'Chunker 1.21.0 (J01 : 794 PASS)', 'UMT 1.5.10 (J01 : 786 PASS)'] });
export function etagereSelonOrdreJava() {
  const blocks = JSON.parse(fs.readFileSync(path.join(javaReportsDir(), 'blocks.json'), 'utf8')); const { parJava } = tables(); let vus = 0;
  for (const [name, b] of Object.entries(blocks)) {
    const ordre = b.properties?.side_chain; if (!/_shelf$/.test(name) || !ordre) continue;
    for (const st of b.states) { const e = parJava.get(cleJava(name, st.properties)); if (!e) return false; vus++; if (Number(e.states.powered_shelf_type) !== ordre.indexOf(st.properties.side_chain)) return false; }
  }
  return vus > 0;
}
/** Clés d'état valides d'un bloc Bedrock : registre 1.26.70 ∪ états de la table (Bedrock 1.26.60). */
/** (R128-30) États Java dont l'image est cet état Bedrock, liaisons écrites comprises : [{ name, props }…] (vide : aucune référence). */
export function etatsJavaDe(name, states) {
  const { parJava, parBedrock, reg, defauts } = tables(), l = [...(parBedrock.get(cleBedrock(name, states, reg, defauts)) || [])];
  const memes = l.filter((k) => Object.entries(parJava.get(k)?.states || {}).every(([c, v]) => !CLE_B_LIAISON.test(c) || String(states?.[c] ?? liaisonAbsente(c)) === String(v)));
  return (memes.length ? memes : l).map((k) => { const m = /^([^[]+)(?:\[(.*)\])?$/.exec(k); return { name: m[1], props: Object.fromEntries((m[2] || '').split(',').filter(Boolean).map((x) => x.split('='))) }; });
}
export function clesBedrockValides(name) {
  const { parJava, reg } = tables();
  if (!tables()._cles) {
    const m = new Map();
    for (const v of parJava.values()) { if (!m.has(v.name)) m.set(v.name, new Set()); for (const k of Object.keys(v.states)) m.get(v.name).add(k); }
    tables()._cles = m;
  }
  const s = new Set([...(reg.blockStateKeys.get(name) || []), ...(tables()._cles.get(name) || [])]);
  // Bloc CONNU sans clé (terre…) : ensemble vide, pas « inconnu » (banc R86r, 07/12/2026).
  return s.size || reg.blocks.has(name) || tables()._cles.has(name) ? s : null;
}
/** Valeurs que la table donne à chaque clé d'un bloc Bedrock (Bedrock 1.26.60) : Map<clé, Set<valeur>>. */
export function valeursBedrock(name) {
  const t = tables();
  if (!t._vals) {
    const m = new Map();
    for (const v of t.parJava.values()) { if (!m.has(v.name)) m.set(v.name, new Map()); const mm = m.get(v.name); for (const [k, x] of Object.entries(v.states)) { if (!mm.has(k)) mm.set(k, new Set()); mm.get(k).add(String(x)); } }
    t._vals = m;
  }
  return t._vals.get(name) || new Map();
}
/** Biomes : nom Java → identifiant Bedrock (table validée sur le serveur officiel). */
let _b = null;
export function biomesGeyser() {
  if (!_b) { const j = JSON.parse(fs.readFileSync(path.join(REF, 'biomes.json'), 'utf8')); const parId = new Map(); for (const [n, v] of Object.entries(j)) { if (!parId.has(v.bedrock_id)) parId.set(v.bedrock_id, new Set()); parId.get(v.bedrock_id).add(n); } _b = { versId: Object.fromEntries(Object.entries(j).map(([n, v]) => [n, v.bedrock_id])), parId }; }
  return _b;
}
