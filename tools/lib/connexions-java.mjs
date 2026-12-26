// R128-28 (audit indépendant n° 3 du 23/12/2026) — propriétés Java qui dépendent des VOISINS et que Bedrock ne stocke pas (ou recalcule) : faces d'une
// barrière, d'une vitre, de barreaux, forme d'escalier, poudre de redstone, fil de déclenchement, chorus, feu, `up` d'une liane, `snowy`, bloc musical,
// fumée du feu de camp. Java 26.3 ne les recalcule PAS au chargement (R122b-C1) : une valeur fausse se voit en jeu. Référence : la valeur que le JEU calcule
// d'après les voisins de la SORTIE (règles relues dans le jar 26.3 ; propriétés de chaque état demandées au jeu : docs/reference/java-connexions-26.3.v1.json).
// Un voisin illisible, hors du chunk lu ou de forme dépendante du monde : propriété non jugée.
import fs from 'node:fs';
let _ref = null;
function ref() {
  if (_ref) return _ref;
  const j = JSON.parse(fs.readFileSync(new URL('../../docs/reference/java-connexions-26.3.v1.json', import.meta.url), 'utf8')); const cls = new Map();
  for (const [c, l] of Object.entries(j.classes)) for (const n of l) cls.set(n, c);
  return (_ref = { blocs: j.blocs, cls, instruments: j.instruments });
}
const O = { north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] }, INV = { north: 'south', south: 'north', west: 'east', east: 'west' };
const GAUCHE = { north: 'west', west: 'south', south: 'east', east: 'north' }; // getCounterClockWise
const FACE = { down: 0, up: 1, north: 2, south: 3, west: 4, east: 5 }, COTES = ['north', 'south', 'east', 'west'];
const AIR = /^minecraft:(air|cave_air|void_air)$/;
const BARRIERE = /_fence$/, NETHER = 'minecraft:nether_brick_fence', MUR = /_wall$/, NEIGE = /^minecraft:(snow|snow_block|powder_snow)$/;
/** Bits du jeu pour un état, ou null (bloc ou état inconnu du jeu, forme dépendant du monde). */
export function bits(b) {
  const m = ref().blocs[b.name]; if (m === undefined) return null;
  const v = typeof m === 'number' ? m : m[Object.entries(b.props || {}).map(([k, x]) => `${k}=${x}`).sort().join(',')];
  return v === undefined || v < 0 ? null : v;
}
const a = (v, i) => (v === null ? null : !!(v & (1 << i)));
export const plein = (b, face) => { const v = bits(b); return v === null || v & (1 << 15) ? null : !!(v & (1 << FACE[face])); };
// Mesuré sur le serveur Bedrock 1.26.70.3 (docs/reference/bedrock-connexions-1.26.70.txt : 17 642 états voisins) : les deux jeux relient de même, sauf ces voisins —
// l'aspect Bedrock et le calcul Java y diffèrent, la face tournée vers eux n'est pas jugée.
const DIFFERENTS = { lien: /^minecraft:(jigsaw|honey_block|oxidized_copper_door)$/, feu: /campfire$/ };
const oui = (...l) => (l.includes(true) ? true : l.includes(null) ? null : false); // « ou » à trois valeurs
const estEscalier = (b) => ref().cls.get(b.name) === 'stairs';
const axe = (f) => (f === 'north' || f === 'south' ? 'z' : 'x');

/** Cases voisines à lire pour ce bloc, ou null (aucune propriété calculée des voisins). */
const H = COTES.map((c) => O[c]), HAUT = [0, 1, 0], BAS = [0, -1, 0];
function regle(name) {
  const c = ref().cls.get(name);
  if (c === 'fence' || c === 'pane') return { voisins: H, calcul: relie(c) };
  if (c === 'stairs') return { voisins: H, calcul: escalier };
  if (c === 'snowy') return { voisins: [HAUT], calcul: (b, v) => ({ snowy: v(HAUT) ? NEIGE.test(v(HAUT).name) : null }) };
  switch (name) {
    case 'minecraft:redstone_wire': return { voisins: [HAUT, ...H, ...H.map(([x, , z]) => [x, 1, z]), ...H.map(([x, , z]) => [x, -1, z])], calcul: poudre };
    case 'minecraft:tripwire': return { voisins: H, calcul: (b, v) => Object.fromEntries(COTES.map((d) => { const n = v(O[d]); return [d, n ? (n.name === 'minecraft:tripwire_hook' ? n.props?.facing === INV[d] : n.name === name) : null]; })) };
    case 'minecraft:chorus_plant': return { voisins: [...H, HAUT, BAS], calcul: (b, v) => Object.fromEntries([...COTES.map((d) => [d, O[d]]), ['up', HAUT], ['down', BAS]].map(([d, o]) => { const n = v(o); return [d, n ? /^minecraft:chorus_(plant|flower)$/.test(n.name) || (d === 'down' && n.name === 'minecraft:end_stone') : null]; })) };
    case 'minecraft:fire': return { voisins: [...H, HAUT, BAS], calcul: feu };
    case 'minecraft:vine': return { voisins: [HAUT], calcul: () => ({}) };
    case 'minecraft:note_block': return { voisins: [HAUT, BAS], calcul: musique };
    // RepeaterBlock.isLocked : un répéteur ou comparateur allumé, sur le côté, tourné vers lui (DiodeBlock.getSignal : sortie dans `facing`)
    case 'minecraft:repeater': return { voisins: H, calcul: (b, v) => ({ locked: oui(...COTES.filter((d) => axe(d) !== axe(b.props.facing)).map((d) => { const n = v(O[d]); return n ? ref().cls.get(n.name) === 'diode' && n.props.powered === 'true' && n.props.facing === d : null; })) }) };
    default: if (/_door$/.test(name)) return { voisins: [HAUT, BAS], calcul: porte }; return /campfire$/.test(name) ? { voisins: [BAS], calcul: (b, v) => ({ signal_fire: v(BAS) ? v(BAS).name === 'minecraft:hay_block' : null }) } : null;
  }
}
const _regles = new Map();
const regleDe = (name) => { let r = _regles.get(name); if (r === undefined) { r = regle(name); _regles.set(name, r); } return r; };
export const voisinsConnexions = (name) => regleDe(name)?.voisins || null;

// FenceBlock.connectsTo ; IronBarsBlock.attachsTo ; Block.isExceptionForConnection (feuilles, barrière invisible, citrouilles, melon, boîtes de shulker)
const relie = (c) => (b, v) => Object.fromEntries(COTES.map((d) => {
  const n = v(O[d]); if (!n) return [d, null];
  if (DIFFERENTS.lien.test(n.name)) return [d, null];
  const m = bits(n), exception = /shulker_box$/.test(n.name) ? true : a(m, 14), f = plein(n, INV[d]), k = ref().cls.get(n.name);
  const appui = exception === null ? null : exception ? false : f;
  if (c === 'pane') return [d, oui(appui, k === 'pane' || MUR.test(n.name))];
  return [d, oui(appui, k === 'fence' && BARRIERE.test(n.name) && (n.name === NETHER) === (b.name === NETHER), k === 'gate' && axe(n.props?.facing) !== axe(d))];
}));
// Porte : charnière portée par la moitié haute en Bedrock, orientation et ouverture par la moitié basse ; en Java les deux moitiés les portent toutes : la
// moitié non jugée contre la source doit valoir l'autre moitié de la SORTIE (elle, jugée contre la source). Autre moitié absente : non jugée.
function porte(b, v) {
  const haute = b.props.half === 'upper', n = v(haute ? BAS : HAUT), ok = n && n.name === b.name && n.props.half !== b.props.half;
  return Object.fromEntries((haute ? ['facing', 'open'] : ['hinge']).map((p) => [p, ok ? n.props[p] : null]));
}
// StairBlock.getStairsShape / canTakeShape
function escalier(b, v) {
  const f = b.props.facing, h = b.props.half; const prend = (d) => { const n = v(O[d]); return n ? !(estEscalier(n) && n.props.facing === f && n.props.half === h) : null; };
  const devant = v(O[f]), derriere = v(O[INV[f]]); if (!devant) return { shape: null };
  if (estEscalier(devant) && devant.props.half === h && axe(devant.props.facing) !== axe(f)) { const p = prend(INV[devant.props.facing]); if (p === null) return { shape: null }; if (p) return { shape: devant.props.facing === GAUCHE[f] ? 'outer_left' : 'outer_right' }; }
  if (!derriere) return { shape: null };
  if (estEscalier(derriere) && derriere.props.half === h && axe(derriere.props.facing) !== axe(f)) { const p = prend(derriere.props.facing); if (p === null) return { shape: null }; if (p) return { shape: derriere.props.facing === GAUCHE[f] ? 'inner_left' : 'inner_right' }; }
  return { shape: 'straight' };
}
// RedstoneWireBlock.getMissingConnections / getConnectingSide / getConnectionState. Sans aucune liaison, Java garde un point ou une croix selon l'état posé :
// Bedrock montre la croix (monde B03 chargé par le serveur officiel : quatre côtés `side`), sauf un point écrit dans la source (quatre clés `none`).
const CLES_POUDRE = ['redstone_north', 'redstone_south', 'redstone_east', 'redstone_west'];
function poudre(b, v, source) {
  const o = {}, haut = v(HAUT); const cHaut = haut ? a(bits(haut), 6) : null; let inconnu = false;
  for (const d of COTES) {
    const n = v(O[d]), [x, , z] = O[d]; if (!n || cHaut === null || bits(n) === null) { inconnu = true; continue; }
    const m = bits(n); let r = null;
    if (!cHaut && (/_trapdoor$/.test(n.name) || a(m, 1) || n.name === 'minecraft:hopper')) { const nh = v([x, 1, z]); if (!nh || bits(nh) === null) { inconnu = true; continue; } if (a(bits(nh), 7)) r = a(m, FACE[INV[d]]) ? 'up' : 'side'; }
    if (!r) { if (a(m, 5 + FACE[d] + 1)) r = 'side'; else if (!a(m, 6)) { const nb = v([x, -1, z]); if (!nb || bits(nb) === null) { inconnu = true; continue; } r = a(bits(nb), 7) ? 'side' : 'none'; } else r = 'none'; }
    o[d] = r;
  }
  if (inconnu) return Object.fromEntries(COTES.map((d) => [d, null]));
  if (COTES.every((d) => o[d] === 'none')) return Object.fromEntries(COTES.map((d) => [d, CLES_POUDRE.every((c) => source?.states?.[c] === 'none') ? 'none' : 'side']));
  const ns = o.north === 'none' && o.south === 'none', eo = o.east === 'none' && o.west === 'none', r = { ...o };
  if (o.west === 'none' && ns) r.west = 'side'; if (o.east === 'none' && ns) r.east = 'side'; if (o.north === 'none' && eo) r.north = 'side'; if (o.south === 'none' && eo) r.south = 'side';
  return r;
}
// FireBlock.getStateForPlacement : posé sur un appui ou un bloc inflammable = aucune face ; sinon une face par voisin inflammable
function feu(b, v) {
  const bas = v(BAS), faces = [...COTES, 'up']; if (!bas) return Object.fromEntries(faces.map((d) => [d, null]));
  const pose = oui(a(bits(bas), 12), plein(bas, 'up'));
  return Object.fromEntries(faces.map((d) => { if (pose !== false) return [d, pose === null ? null : false]; const n = v(d === 'up' ? HAUT : O[d]); return [d, n && !DIFFERENTS.feu.test(n.name) ? a(bits(n), 12) : null]; }));
}
// NoteBlock.setInstrument
function musique(b, v) {
  const { instruments } = ref(), h = v(HAUT), s = v(BAS); if (!h || bits(h) === null) return { instrument: null };
  const ih = instruments[bits(h) >> 16]; if (ih[1]) return { instrument: ih[0] };
  if (!s || bits(s) === null) return { instrument: null }; const is = instruments[bits(s) >> 16]; return { instrument: is[1] ? 'harp' : is[0] };
}

/**
 * Propriétés jugées : { attendu, faux: [prop…], juges: [prop…] }, ou null (rien de jugeable). `b` = { name, props } (état complet), `lire([dx, dy, dz])` → voisin
 * { name, props } de la sortie ou undefined, `source` = état Bedrock d'origine (liane).
 */
export function jugerConnexions(b, lire, source) {
  const r = regleDe(b.name); if (!r) return null;
  const v = (o) => { const n = lire(o); return n && AIR.test(n.name) ? { name: 'minecraft:air', props: {} } : n; };
  const attendu = b.name === 'minecraft:vine' ? liane(b, v, source) : r.calcul(b, v, source);
  const juges = Object.keys(attendu).filter((p) => attendu[p] !== null && b.props[p] !== undefined);
  const inconnus = Object.keys(attendu).filter((p) => attendu[p] === null && b.props[p] !== undefined);
  return { attendu: Object.fromEntries(juges.map((p) => [p, String(attendu[p])])), juges, inconnus, faux: juges.filter((p) => String(attendu[p]) !== String(b.props[p])) };
}
/**
 * R128-30 : liaisons écrites dans une sortie BEDROCK dont le chunk les garde (BedrockWorld.liaisonsGardees), jugées contre ce que le jeu calculerait des voisins de la
 * sortie (mêmes règles, voisins mesurés différents exclus). `javaDe(b)` → états Java de même image ; image ambiguë pour la règle, ou inconnue : voisin non jugé.
 */
const CLE_DE_PROP = { shape: ['minecraft:corner', (v) => (v === 'straight' ? 'none' : v)], ...Object.fromEntries([...COTES, 'up', 'down'].map((d) => [d, [`minecraft:connection_${d}`, (v) => (v === 'true' ? '1' : '0')]])) };
export function jugerLiaisonsBedrock(b, lire, javaDe) {
  const moi = javaDe(b)[0], r = moi && regleDe(moi.name); if (!r || !/_(fence|pane|bars|stairs)$|^minecraft:(iron_bars|redstone_wire|tripwire|chorus_plant|fire)$/.test(moi.name)) return null;
  const utile = (x) => { const m = bits(x); return m === null || moi.name === 'minecraft:fire' ? m : m & ~(1 << 12); }; // bit 12 (s'enflamme) : dépend de l'eau du bloc, lu par le feu seul
  const vus = (o) => { const n = lire(o); if (!n) return undefined; if (AIR.test(n.name)) return n; const l = javaDe(n); return l.length && l.every((x) => utile(x) === utile(l[0]) && x.props.facing === l[0].props.facing && x.props.half === l[0].props.half) ? l[0] : undefined; };
  const c = jugerConnexions(moi, vus, b), fil = moi.name === 'minecraft:redstone_wire', faux = [];
  for (const p of c.juges) { const [cle, val] = fil ? [`redstone_${p}`, (v) => v] : CLE_DE_PROP[p] || []; if (!cle) continue; const veut = val(c.attendu[p]), vu = b.states?.[cle] ?? (cle.includes('connection_') ? 0 : 'none'); if (String(vu) !== veut) faux.push(`${cle}:${veut}->${vu}`); }
  return { juges: c.juges.length, faux };
}
// VineBlock : Bedrock `vine_direction_bits` 0 = liane au plafond (seule sa face du haut existe). Avec d'autres faces, la face du haut n'est juste que si le bloc
// du dessus la porte (VineBlock.getUpdatedState l'ôte sinon) ; présente ou absente sous un bloc qui la porterait : non jugée.
function liane(b, v, source) {
  if (source?.name === 'minecraft:vine' && Number(source.states?.vine_direction_bits ?? 0) === 0) return { up: true };
  const h = v(HAUT), porte = h ? a(bits(h), 13) : null; return { up: porte === false ? false : null };
}
