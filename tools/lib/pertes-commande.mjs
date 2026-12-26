// R127-12 (audit du 22/12/2026) — perte VISIBLE dans le texte d'une commande Java traduite pour Bedrock : ce que la source écrivait (données d'une
// créature invoquée ou d'un bloc, composants d'un objet, clic et infobulle d'un message) et que la sortie n'écrit plus. L'effet d'une commande reste
// non mesuré, mais une donnée absente du texte est perdue à coup sûr. Le critère ne lit que les deux textes, jamais le nom du convertisseur. Une donnée
// portée autrement (autre commande, modèle de structure, argument JSON) n'est pas déclarée perdue : le cas reste non évalué.
import fs from 'node:fs';
import path from 'node:path';
import { decouper, normCmd, analyserCommande } from './commandes.mjs';
const VIDE = /^(0|0\.0*|0[bslfdBSLFD]|0\.0*[fdFD]|false|\[\]|\{\}|""|'')$/;
const finale = (t) => { const m = decouper(normCmd(t)); const i = m[0] === 'execute' ? m.lastIndexOf('run') : -1; return { avant: m.slice(0, i + 1), cmd: m.slice(i + 1) }; };
/** Clés de premier niveau d'un composé SNBT `{…}` (sep `:`) ou d'une liste de composants `[…]` (sep `=`) → [[clé, valeur]]. */
export function clesNiveau1(texte, sep) {
  const out = []; let a = '', q = null, prof = 0; const pousser = () => { const g = /^\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/.exec(a)?.[0].length ?? 0, i = a.indexOf(sep, g); // le séparateur d'une clé entre guillemets est après elle
    if (a.trim()) out.push(i < 0 ? [a.trim(), ''] : [a.slice(0, i).trim().replace(/^["']|["']$/g, ''), a.slice(i + 1).trim()]); a = ''; };
  const t = texte.slice(1, -1);
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { a += c; if (c === '\\' && i + 1 < t.length) a += t[++i]; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '[' || c === '{') prof++; else if (c === ']' || c === '}') prof--;
    if (c === ',' && !prof) { pousser(); continue; } a += c;
  }
  pousser(); return out;
}
/** Première ouverture `car` hors guillemets et hors autre groupe, avec son texte : `oak_sign[rotation=0]{…}` → `{…}`. */
function groupe(arg, car) { let q = null, prof = 0; for (let i = 0; i < arg.length; i++) { const c = arg[i]; if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === car && !prof) return arg.slice(i); else if (c === '[' || c === '{') prof++; else if (c === ']' || c === '}') prof--; } return null; }
const texteDe = (v) => /(?:^|[{,\s])["']?text["']?\s*:\s*(["'])((?:\\.|(?!\1).)*)\1/.exec(v)?.[2] ?? /^(["'])([^{[]*)\1$/.exec(v)?.[2];
const OBJET = /^(?!@)[a-z0-9_.:-]+\[/;
const MEME = { summon: ['summon'], setblock: ['setblock'], fill: ['fill'], give: ['give'], item: ['replaceitem'], tellraw: ['tellraw'], title: ['title', 'titleraw'] };
const CLIC = ['click_event', 'clickEvent', 'hover_event', 'hoverEvent', 'insertion'];
// propriétés d'objet que la commande Bedrock porte dans sa valeur de données : jamais déclarées perdues ici
const PAR_VALEUR = /^(minecraft:)?(damage|potion_contents|map_id|instrument)$/;

/** Données écrites par la source et absentes de la sortie (noms), ou [] si rien n'est démontré. */
export function donneesPerdues(source, sortie) {
  const s = finale(source).cmd, g = finale(sortie).cmd, tg = g.join(' ');
  if (!MEME[s[0]]?.includes(g[0])) return [];
  if (s[0] === 'tellraw' || s[0] === 'title') { const ts = s.join(' '); return CLIC.filter((k) => new RegExp(`["']?${k}["']?\\s*:`).test(ts) && !new RegExp(`["']?${k}["']?\\s*:`).test(tg)); }
  if (g.some((x) => groupe(x, '{'))) return []; // donnée écrite sous une autre forme : non jugée
  if (s[0] === 'give' || s[0] === 'item') { const o = s.find((x) => OBJET.test(x)); return o ? clesNiveau1(groupe(o, '['), '=').filter(([k, v]) => !PAR_VALEUR.test(k) && !VIDE.test(v)).map(([k]) => k) : []; }
  const arg = s[0] === 'summon' ? s.find((x) => x.startsWith('{')) : s.slice(1).map((x) => groupe(x, '{')).find(Boolean);
  if (!arg) return [];
  const cles = clesNiveau1(arg, ':').filter(([, v]) => !VIDE.test(v));
  if (s[0] !== 'summon') return cles.map(([k]) => k);
  const nom = texteDe(cles.find(([k]) => k === 'CustomName')?.[1] || ''), nomGarde = !!nom && tg.includes(nom), nombres = g.slice(2).filter((x) => /^[~^]?-?[\d.]*$/.test(x)).length;
  // un nom donné par la commande Bedrock est gardé, et la créature nommée ne disparaît pas ; deux nombres après la position = orientation
  return cles.filter(([k]) => !(nomGarde && /^(CustomName|CustomNameVisible|PersistenceRequired)$/.test(k)) && !(k === 'Rotation' && nombres >= 5)).map(([k]) => k);
}
/** La commande sans ses données : son effet principal (la créature apparaît, le bloc est posé, le message s'affiche). null si elle n'en porte pas. */
export function sansDonnees(source) {
  const { avant, cmd } = finale(source); let touche = false; const couper = (x, car) => { const gr = groupe(x, car); if (!gr) return x; touche = true; return x.slice(0, x.length - gr.length); };
  let out;
  if (cmd[0] === 'summon') out = cmd.filter((x) => !(x.startsWith('{') && (touche = true)));
  else if (cmd[0] === 'setblock' || cmd[0] === 'fill') out = cmd.map((x) => couper(x, '{'));
  else if (cmd[0] === 'give' || cmd[0] === 'item') out = cmd.map((x) => (OBJET.test(x) ? couper(x, '[') : x));
  else if (cmd[0] === 'tellraw' && cmd.length === 3 && texteDe(cmd[2])) { touche = true; out = [cmd[0], cmd[1], '{"text":"x"}']; }
  return touche ? [...avant, ...out].join(' ') : null;
}
/** Commande perdue en entier alors que son effet principal a une écriture dans l'autre édition. */
export const principalTransposable = (source) => { const p = sansDonnees(source); return p !== null && analyserCommande('java', p).etat === 'transposable'; };

/** Fonction appelée par la commande (`function a:b`, `schedule function a:b`), ou null. */
export const fonctionAppelee = (t) => { const { cmd } = finale(t); return cmd[0] === 'function' ? cmd[1] ?? null : cmd[0] === 'schedule' && cmd[1] === 'function' ? cmd[2] ?? null : null; };
const parRacine = new Map();
/** Fonctions des packs de comportement embarqués dans la sortie (chemins sans extension). */
export function fonctionsDesPacks(racine) {
  if (!racine) return new Set(); if (parRacine.has(racine)) return parRacine.get(racine);
  const out = new Set(), dir = path.join(racine, 'behavior_packs');
  for (const p of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { const f = path.join(dir, p, 'functions'); if (fs.existsSync(f)) for (const x of fs.readdirSync(f, { recursive: true }).map(String)) if (x.endsWith('.mcfunction')) out.add(x.slice(0, -11).replaceAll('\\', '/')); }
  parRacine.set(racine, out); return out;
}
