// R126 (22/12/2026, audit de la notation R125c) — état du monde qu'aucune règle ne lisait : jour, horloge arrêtée, difficulté verrouillée, orientation du
// point d'apparition, icône, réglages et packs Bedrock, temps d'occupation des chunks. Sujets `world` de clé `etat:<nom>`, ajoutés EN FIN de registre
// (les identifiants des sujets existants ne bougent pas). Les compteurs qui se terminent d'eux-mêmes (météo, horloges du Nether et de l'End) sont
// signalés TRANSITOIRES, jamais comptés comme une perte.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { plain } from './nbt.mjs';
import { cap, collecteur } from './preuve.mjs';
import { r, notEvaluated, PASS, PARTIAL, FAIL, REASON } from './status.mjs';

const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
const racineDe = (w) => w?.rawRoot || w?.root || null;
export const JOUR = 24000;
/** Réglages de level.dat Bedrock comparés au retour. Aucun défaut n'est établi pour ces clés : une absence n'est pas jugée. */
export const REGLAGES_BEDROCK = ['texturePacksRequired', 'startWithMapEnabled', 'bonusChestEnabled', 'serverChunkTickRange', 'playerPermissionsLevel'];

function icone(w, edition) {
  const racine = racineDe(w); if (!racine) return undefined;
  const f = path.join(racine, edition === 'java' ? 'icon.png' : 'world_icon.jpeg');
  return fs.existsSync(f) ? sha1(fs.readFileSync(f)) : null;
}
/** Packs embarqués d'un monde Bedrock : contenu de chaque dossier et listes actives (`world_*_packs.json`). */
export function packsBedrock(racine) {
  const out = {}; if (!racine) return out;
  for (const sorte of ['behavior', 'resource']) {
    let actifs = []; try { actifs = JSON.parse(fs.readFileSync(path.join(racine, `world_${sorte}_packs.json`), 'utf8').replace(/^\uFEFF/, '')); } catch { actifs = []; }
    const ids = new Set((Array.isArray(actifs) ? actifs : []).map((p) => String(p?.pack_id || '').toLowerCase()).filter(Boolean));
    const dir = path.join(racine, `${sorte}_packs`), trouves = new Set();
    for (const n of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
      const p = path.join(dir, n), fichiers = []; let id = null;
      const marche = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const s = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) marche(path.join(d, e.name), s); else { const o = fs.readFileSync(path.join(d, e.name)); fichiers.push(`${s} ${sha1(o)}`); if (s === 'manifest.json') { try { id = String(JSON.parse(o.toString('utf8').replace(/^\uFEFF/, '')).header.uuid).toLowerCase(); } catch { id = null; } } } } };
      if (fs.statSync(p).isDirectory()) marche(p, ''); else fichiers.push(`${n} ${sha1(fs.readFileSync(p))}`);
      // identité : uuid du manifeste (le dossier peut être renommé), sinon le nom
      if (id) trouves.add(id);
      out[`${sorte}:${id || n}`] = { sha1: sha1(fichiers.sort().join('\n')), actif: !!id && ids.has(id) };
    }
    for (const id of ids) if (!trouves.has(id)) out[`${sorte}:${id}`] = { sha1: null, actif: true }; // pack actif non embarqué : la référence compte
  }
  return out;
}
/** Temps d'occupation (`InhabitedTime`, difficulté locale) des chunks Java qui en portent : [cx, cz, ticks]. */
const occupationDe = (tag) => { const v = tag?.value?.Level?.value || tag?.value; const x = plain(v?.InhabitedTime); return x === undefined ? 0 : Number(x); };
async function occupation(w) {
  const out = {};
  for (const d of w.dimensions?.() || []) { const l = []; for await (const { cx, cz, tag } of w.chunksStream(d.id)) { const n = occupationDe(tag); if (n) l.push([cx, cz, n]); } if (l.length) out[d.id] = l.sort((a, b) => a[0] - b[0] || a[1] - b[1]); }
  return out;
}

export async function etatMonde(edition, w) {
  const L = plain(w.level) || {}; const o = { icone: icone(w, edition) };
  if (edition === 'java') {
    const lire = async (n) => { const t = w.donnee ? await w.donnee(n, null, {}) : null; return t?.etat === 'illisible' ? null : t?.etat === 'lu' ? plain(t.tag)?.data ?? plain(t.tag) : {}; };
    const h0 = await lire('world_clocks'), m = await lire('weather'), h = h0 && w.root ? (({ horlogesApresRemise: f, remisesDe: g }) => f(h0, g(w)))(await import('../families/world.mjs')) : h0; // (R128-90)
    if (h === null) o.horloges_illisibles = true;
    else {
      const s = h['minecraft:overworld'];
      o.jour = Math.floor(Number(s?.total_ticks ?? 0) / JOUR); // horloge absente : le jeu part de 0 (UMT écrit DayTime dans un level.dat 26.x, que le jeu ne lit plus)
      o.pause = !!Number(s?.paused ?? 0);
      o.horloges = Object.fromEntries(['minecraft:the_nether', 'minecraft:the_end'].map((d) => [d, { ticks: Number(h[d]?.total_ticks ?? 0), pause: !!Number(h[d]?.paused ?? 0) }]));
    }
    if (m !== null) o.meteo = { clear_weather_time: Number(m.clear_weather_time ?? 0), rain_time: Number(m.rain_time ?? 0), thunder_time: Number(m.thunder_time ?? 0) };
    o.verrou = !!Number(L.difficulty_settings?.locked ?? L.DifficultyLocked ?? 0);
    if (L.spawn) o.orientation = { yaw: Number(L.spawn.yaw ?? 0), pitch: Number(L.spawn.pitch ?? 0) };
  } else {
    if (L.Time !== undefined) o.jour = Math.floor(Number(L.Time) / JOUR);
    if (L.rainTime !== undefined || L.lightningTime !== undefined) o.meteo = { rainTime: Number(L.rainTime ?? 0), lightningTime: Number(L.lightningTime ?? 0) };
    o.reglages = Object.fromEntries(REGLAGES_BEDROCK.filter((k) => L[k] !== undefined).map((k) => [k, Number(L[k])]));
    // (R128-35) monde déjà ouvert en créatif (succès coupés pour de bon) : jugé en survie SANS commandes ; sinon le jeu repose ce drapeau au chargement
    // (BDS 1.26.70.3 : 0 → 1 sur les sorties UMT et je2be de B01, commandes activées)
    o.ouvertEnCreatif = Number(L.hasBeenLoadedInCreative ?? 0);
    if (Number(L.GameType ?? 0) === 0 && !Number(L.commandsEnabled ?? 0) && L.hasBeenLoadedInCreative !== undefined) o.reglages.hasBeenLoadedInCreative = Number(L.hasBeenLoadedInCreative);
    // expériences ACTIVÉES seulement : une liste absente ou toute à 0 est le même état
    o.experiences = Object.entries(L.experiments || {}).filter(([, v]) => Number(v)).map(([k]) => k).sort();
    o.packs = packsBedrock(racineDe(w));
  }
  return o;
}

const S = (nom, value, direct, roundtrip = 'ETAT', locator = {}) => ({ family: 'world', locator: { key: `etat:${nom}`, ...locator }, expected: { value }, aspects: { value: { direct, roundtrip } } });
const JAVA_SEUL = 'NA:java-only-world-data', BEDROCK_SEUL = 'NE:bedrock-setting-without-java-counterpart-rule';
export async function sujetsEtat(edition, w) {
  const e = await etatMonde(edition, w), out = [];
  if (e.jour !== undefined) out.push(S('jour', e.jour, 'ETAT'));
  if (e.meteo) out.push(S('compteurs_meteo', e.meteo, 'NE:weather-counters-are-transient'));
  out.push(S('icone', e.icone ?? null, 'ETAT'));
  if (edition === 'java') {
    if (!e.horloges_illisibles) {
      out.push(S('horloge_arretee', e.pause, 'ETAT'));
      out.push(S('horloges_dimensions', e.horloges, JAVA_SEUL));
    }
    out.push(S('difficulte_verrouillee', e.verrou, JAVA_SEUL));
    if (e.orientation) out.push(S('orientation_apparition', e.orientation, JAVA_SEUL));
    for (const [dim, l] of Object.entries(await occupation(w))) out.push(S('occupation', l, 'NE:inhabited-time-has-no-proven-bedrock-carrier', 'ETAT', { dim }));
  } else {
    // ajouts possibles d'une sortie Java : horloge arrêtée ou difficulté verrouillée que la source n'a pas
    out.push(S('horloge_arretee', false, 'ETAT', 'NE:bedrock-has-no-paused-clock'));
    out.push(S('difficulte_verrouillee', false, 'ETAT', 'NE:bedrock-has-no-difficulty-lock'));
    for (const [k, v] of Object.entries(e.reglages)) out.push(S(`reglage:${k}`, v, BEDROCK_SEUL));
    out.push(S('experiences', e.experiences, BEDROCK_SEUL));
    out.push(S('packs', e.packs, BEDROCK_SEUL));
    // clés BlendingData / BlendingBiomeHeight : constantes dans tout le corpus, effet d'une absence non mesuré — dit, jamais compté
    out.push(S('raccord_generation', null, 'NE:chunk-blending-data-effect-not-measured', 'NE:chunk-blending-data-effect-not-measured'));
  }
  return out;
}

const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Verdict d'un sujet `etat:` pour une jambe. `regles` : règles de jeu lues dans la sortie (cycle du jour). */
export async function jugerEtat(subject, view, level, regles = {}) {
  if (!view) return notEvaluated(REASON.NO_ROUNDTRIP);
  if (!view.world) return r(FAIL, 'world.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
  const nom = subject.locator.key.slice(5), v = subject.expected.value, regle = `world.etat.${nom.split(':')[0]}.${level}`, ed = view.edition;
  const t = (view._etat ||= await etatMonde(ed, view.world));
  const simple = (obs) => (obs === undefined ? notEvaluated('target-stores-no-value', { attendu: v }) : egal(obs, v) ? r(PASS, regle) : r(FAIL, regle, { attendu: v, observed: obs }));
  switch (nom.split(':')[0]) {
    case 'jour': return t.jour === undefined && t.horloges_illisibles ? notEvaluated('target-record-unreadable') : t.jour === undefined ? r(FAIL, regle, { attendu: v, observed: 'absent' }) : simple(t.jour);
    case 'compteurs_meteo': return !t.meteo ? notEvaluated('target-stores-no-value', { attendu: v }) : egal(t.meteo, v) ? r(PASS, regle) : r(PARTIAL, regle, { transient_only: true, attendu: v, observed: t.meteo, note: 'seuls les compteurs de la météo diffèrent' });
    case 'icone': {
      if (t.icone === undefined) return notEvaluated('target-folder-not-readable');
      if (v === null) return t.icone === null ? r(PASS, regle) : notEvaluated('source-has-no-icon', { observed: 'présente' }); // une image posée là où il n'y en avait pas : non comptée
      if (t.icone === null) return r(FAIL, regle, { attendu: 'présente', observed: 'absente' });
      return t.icone === v ? r(PASS, regle) : level === 'direct' ? r(PASS, `${regle}.presence`, { judged: 1, not_judged: 1, note: 'présence seule : l’égalité des images n’est pas jugée' }) : notEvaluated('icon-re-encoded-visual-equality-not-measured');
    }
    case 'horloge_arretee': {
      if (ed === 'java') { if (t.horloges_illisibles) return notEvaluated('target-record-unreadable');
        // règle advance_time à 0 : ServerClockManager.tick n'avance aucune horloge (jar 26.3) — la pause seule n'a alors pas d'effet (J03)
        if (t.pause !== v && Number(regles.advance_time ?? 1) === 0) return r(PARTIAL, regle, { minor_only: true, attendu: v, observed: t.pause, note: 'temps déjà arrêté par la règle advance_time : seul le drapeau de pause diffère' });
        return simple(t.pause); }
      // Bedrock n'a pas d'horloge arrêtée : le même effet s'obtient par le cycle du jour coupé ; horloge en marche : jugée par la règle de jeu
      if (!v) return notEvaluated('running-clock-judged-by-daylight-cycle-rule');
      return Number(regles.dodaylightcycle ?? 1) === 0 ? r(PASS, `${regle}.daylight-cycle-off`) : r(FAIL, regle, { attendu: 'temps arrêté', observed: 'dodaylightcycle 1' });
    }
    case 'horloges_dimensions': {
      if (!t.horloges) return notEvaluated('target-record-unreadable');
      if (egal(t.horloges, v)) return r(PASS, regle);
      const pause = Object.keys(v).some((d) => v[d].pause !== t.horloges[d]?.pause);
      return r(PARTIAL, regle, { attendu: v, observed: t.horloges, ...(pause ? {} : { transient_only: true, note: 'seule l’avance des horloges du Nether ou de l’End diffère' }) });
    }
    case 'difficulte_verrouillee': return simple(t.verrou);
    case 'orientation_apparition': {
      if (!t.orientation) return r(FAIL, regle, { attendu: v, observed: 'absent' });
      const d = Math.abs((((t.orientation.yaw - v.yaw) % 360) + 540) % 360 - 180);
      return d <= 0.01 && Math.abs(t.orientation.pitch - v.pitch) <= 0.01 ? r(PASS, regle) : r(FAIL, regle, { attendu: v, observed: t.orientation });
    }
    case 'occupation': {
      // chunk absent ou non décodé dans la sortie : jugé par la famille terrain, pas une seconde fois ici
      let faux = 0, absents = 0; const ex = collecteur(5), { dim } = subject.locator;
      for (const [cx, cz, n] of v) { const c = await view.world.chunk(dim, cx, cz); if (!c) { absents++; continue; } const o = occupationDe(c); if (o !== n) { faux++; ex.add(`${cx},${cz} : ${n} → ${o}`); } }
      const juges = v.length - absents, cpt = { judged: juges, ...(absents ? { not_judged: absents } : {}) };
      if (!juges) return notEvaluated('chunks-missing-judged-by-terrain', cpt);
      return faux ? r(faux === v.length ? FAIL : PARTIAL, regle, { ...cpt, chunks: faux, sample: [...ex], ...ex.attestation(), note: 'temps d’occupation du chunk (difficulté locale)' }) : r(PASS, regle, cpt);
    }
    case 'reglage': { if (nom === 'reglage:hasBeenLoadedInCreative') return simple(t.ouvertEnCreatif ?? 0); // absent ≡ 0
      return simple(t.reglages?.[nom.slice(8)]); }
    case 'experiences': return simple(t.experiences || []);
    case 'packs': {
      const b = t.packs || {}, perdus = Object.keys(v).filter((k) => !b[k]), changes = Object.keys(v).filter((k) => b[k] && (b[k].sha1 !== v[k].sha1 || b[k].actif !== v[k].actif)), ajoutes = Object.keys(b).filter((k) => !v[k]);
      if (!perdus.length && !changes.length && !ajoutes.length) return r(PASS, regle);
      // un pack que ni la source ni la sortie n'active ne change rien au jeu : secondaire
      const actif = [...perdus, ...changes].some((k) => v[k].actif || b[k]?.actif) || ajoutes.some((k) => b[k].actif);
      return r(perdus.length && perdus.length === Object.keys(v).length ? FAIL : PARTIAL, regle, { packs_perdus: cap(perdus, 12), packs_changes: cap(changes, 12), packs_ajoutes: cap(ajoutes, 12), count: perdus.length + changes.length + ajoutes.length, ...(actif ? {} : { minor_only: true, note: 'packs embarqués non activés' }) });
    }
    default: return notEvaluated('unknown-world-key');
  }
}
