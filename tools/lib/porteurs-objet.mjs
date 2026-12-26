// R128-53 (audit indépendant n° 6, 23/12/2026) — composants d'un objet Java que Bedrock porte dans SES clés : jugés à l'aller (avant : non évalués, donc perte invisible).
// Clés vérifiées dans le serveur officiel 1.26.70.3 (chaînes du binaire : `MarkVariant`, `Color2`, `sherds`, `trackingHandle` + `PosTrackDB-`, `Occupants` ;
// ABSENTES : `BucketVariantTag`, `LodestonePos` — des clés Java recopiées telles quelles que le jeu ne lit pas ne portent rien).
// Rend { ok: true | false | null, attendu, observe } ; null = porteur présent mais équivalence non établie (non jugé, jamais une perte).
import { textOf, plain } from './nbt.mjs';
const n = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v)), sans = (s) => String(s ?? '').replace(/^minecraft:/, '').replace(/<.*$/, '');
const AXOLOTL = { lucy: 0, cyan: 1, gold: 2, wild: 3, blue: 4 }; // Variant Bedrock (axolotl.json 1.26.70)
const MOTIFS_POISSON = Object.fromEntries([['kob', 'sunstreak', 'snooper', 'dasher', 'brinely', 'spotty'], ['flopper', 'stripey', 'glitter', 'blockfish', 'betty', 'clayfish']].flatMap((l, forme) => l.map((m, i) => [m, `${forme}/${i}`])));
const TEINTES = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const juge = (attendu, observe) => ({ ok: attendu === undefined ? null : observe === undefined ? false : attendu === observe, attendu: attendu ?? null, observe: observe ?? null });
const BRIQUE = 'brick';
export const PORTEURS_OBJET = {
  'minecraft:axolotl/variant': (v, t) => juge(AXOLOTL[sans(v)], n(t.Variant)),
  'minecraft:tropical_fish/pattern': (v, t) => juge(MOTIFS_POISSON[sans(v)], n(t.Variant) === undefined || n(t.MarkVariant) === undefined ? undefined : `${n(t.Variant)}/${n(t.MarkVariant)}`),
  'minecraft:tropical_fish/base_color': (v, t) => juge(TEINTES.indexOf(sans(v)) < 0 ? undefined : TEINTES.indexOf(sans(v)), n(t.Color)),
  'minecraft:tropical_fish/pattern_color': (v, t) => juge(TEINTES.indexOf(sans(v)) < 0 ? undefined : TEINTES.indexOf(sans(v)), n(t.Color2)),
  // faces dans l'ordre arrière, gauche, droite, avant (comme le bloc : lib/cross-data.mjs) ; face absente = brique
  'minecraft:pot_decorations': (v, t) => {
    const a = (Array.isArray(v) ? [0, 1, 2, 3].map((i) => v[i]) : ['back', 'left', 'right', 'front'].map((c) => v?.[c])).map((x) => sans(typeof x === 'object' && x ? x.id : x) || BRIQUE);
    const b = Array.isArray(t.sherds) ? [0, 1, 2, 3].map((i) => sans(t.sherds[i]) || BRIQUE) : [BRIQUE, BRIQUE, BRIQUE, BRIQUE];
    return a.join() !== b.join() && a.slice().sort().join() === b.slice().sort().join() ? { ok: null, attendu: a, observe: b } : { ok: a.join() === b.join(), attendu: a, observe: b };
  },
  'minecraft:lodestone_tracker': (v, t, monde) => {
    if (!v?.target?.pos) return { ok: null, attendu: null, observe: null }; const dims = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 }, attendu = `${dims[v.target.dimension] ?? v.target.dimension} ${v.target.pos.map(Number).join(' ')}`;
    if (n(t.trackingHandle) === undefined) return { ok: false, attendu, observe: null };
    const cle = `PosTrackDB-0x${(n(t.trackingHandle) >>> 0).toString(16).padStart(8, '0')}`, e = monde?.etatNomme?.(cle); if (!e || (e.etat !== 'lu' && e.etat !== 'absent')) return { ok: null, attendu, observe: 'suivi illisible' };
    if (e.etat === 'absent') return { ok: false, attendu, observe: 'suivi absent du monde' }; const p = plain(monde.namedNbt(cle)[0]); // (R128-70) suivi actif = `status` 0 (mesuré : boussole liée par un joueur, BDS 1.26.70.3) ; l'effet d'une autre valeur n'est pas mesuré
    if (n(p?.status) !== undefined && n(p.status) !== 0 && `${p.dim} ${(p.pos || []).map(Number).join(' ')}` === attendu) return { ok: null, attendu, observe: `${attendu}, status ${p.status} : effet non mesuré` };
    return p?.pos ? { ok: `${p.dim} ${p.pos.map(Number).join(' ')}` === attendu, attendu, observe: `${p.dim} ${p.pos.map(Number).join(' ')}` } : { ok: null, attendu, observe: 'suivi illisible' };
  },
  'minecraft:bees': (v, t) => { const l = (x, k) => (Array.isArray(x) ? x.map(k).sort().join() : ''), a = l(v, (x) => sans(x.entity_data?.id ?? 'bee')), b = l(t.Occupants, (x) => sans(x.ActorIdentifier)); return a === '' ? { ok: null, attendu: null, observe: null } : { ok: a === b, attendu: a, observe: b || null }; },
  // Bedrock n'a qu'un nom : si l'objet a aussi un `custom_name`, c'est lui qui s'affiche dans les deux éditions (non jugé ici)
  'minecraft:item_name': (v, t, monde, tous) => { if (tous?.['minecraft:custom_name'] !== undefined) return { ok: null, attendu: null, observe: null }; const a = textOf(v), b = t.display?.Name; if (!a) return { ok: null, attendu: null, observe: null }; const x = b === undefined ? undefined : String(b).replace(/§./g, ''); return { ok: x === undefined ? false : x === String(a).replace(/§./g, ''), attendu: a, observe: b ?? null }; },
};
