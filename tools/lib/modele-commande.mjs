// R127-18 (22/12/2026) — commande Java à DONNÉES (`summon`, `give`, `setblock`) traduite par un modèle rangé dans le monde : `structure load <nom> <pos>`.
// Le texte seul ne dit rien : le modèle est ouvert et comparé à la source. Ce que Bedrock garde ou ignore d'un modèle est MESURÉ sur le serveur
// officiel (docs/reference/bedrock-modeles-commande-1.26.70-r127.txt) : une clé recopiée que le jeu ignore (`NoGravity`, copie privée d'un convertisseur)
// n'est pas une donnée gardée. Aucun nom de convertisseur n'est lu.
import { decouper, normCmd } from './commandes.mjs';
import { clesNiveau1 } from './pertes-commande.mjs';
import { plain } from './nbt.mjs';
import { equivalents } from './identity.mjs';
import { ENCHANT_BEDROCK } from './details-objet.mjs';
import { entitesDesPacks } from './texte-flottant.mjs';
import { nomObjetLu } from './noms-objets-bedrock.mjs';

/** Données qu'un monde Bedrock sait garder pour ces commandes, sans pack : leur perte est évitable. `item replace` n'a pas de telle écriture. */
const RECUPERABLES = {
  summon: new Set(['Tags', 'CustomName', 'CustomNameVisible', 'PersistenceRequired', 'Rotation', 'Item', 'VillagerData', 'Offers', 'BlockState', 'pickup', 'Invisible']),
  setblock: new Set(['front_text', 'back_text', 'is_waxed', 'Items', 'CustomName']),
  give: new Set(['minecraft:written_book_content', 'minecraft:custom_name', 'minecraft:lore', 'minecraft:enchantments', 'custom_name', 'lore', 'enchantments']),
};
RECUPERABLES.fill = RECUPERABLES.setblock;
const finale = (t) => { const m = decouper(normCmd(t)), i = m[0] === 'execute' ? m.lastIndexOf('run') : -1; return { avant: m.slice(0, Math.max(0, i)), cmd: m.slice(i + 1) }; };
/** Parmi des données perdues, celles qu'un modèle aurait gardées. */
export const recuperables = (source, perdues) => { const s = RECUPERABLES[finale(source).cmd[0]]; return s ? perdues.filter((k) => s.has(k)) : []; };

// ── petit lecteur SNBT (valeurs d'une commande) ──
const NOMBRE = /^-?(\d+\.?\d*|\.\d+)[bslfdBSLFD]?$/;
export function snbt(t) {
  t = String(t).trim(); if (t[0] === '{') return Object.fromEntries(clesNiveau1(t, ':').map(([k, v]) => [k, snbt(v)]));
  if (t[0] === '[') return clesNiveau1(t.replace(/^\[[BIL];/, '['), '\u0000').map(([k]) => snbt(k0(t, k)));
  if (/^["']/.test(t)) return t.slice(1, -1).replace(/\\(.)/g, '$1');
  return NOMBRE.test(t) ? Number(t.replace(/[a-z]$/i, '')) : t === 'true' ? 1 : t === 'false' ? 0 : t;
}
// `clesNiveau1` ôte les guillemets d'une clé : dans une liste, un texte entre guillemets reste un texte (jamais un nombre)
const k0 = (t, k) => (t.includes(`"${k}"`) || t.includes(`'${k}'`) ? JSON.stringify(k) : k);
const texte = (v) => (v == null ? '' : typeof v !== 'object' ? (/^\s*[{["]/.test(String(v)) ? (() => { try { return texte(JSON.parse(v)); } catch { return String(v); } })() : String(v)) : Array.isArray(v) ? v.map(texte).join('') : String(v.text ?? '') + texte(v.extra));
const nu = (s) => String(s ?? '').replace(/§./g, ''), memeTexte = (a, b) => nu(texte(a)) === nu(b), ns = (x) => (String(x).includes(':') ? String(x) : `minecraft:${x}`);
const memeId = (genre, java, bedrock) => { const e = equivalents(genre, 'java', ns(java)); return e.targets ? e.targets.includes(bedrock) : null; };

/** Composants d'un objet source contre la pile Bedrock → noms perdus / non vérifiables. */
function composants(comps, pile, out) {
  const t = pile?.tag || {};
  for (const [brut, v] of comps) {
    const k = ns(brut);
    if (k === 'minecraft:custom_name') { if (!memeTexte(v, t.display?.Name)) out.perdues.push(k); }
    else if (k === 'minecraft:lore') { const l = t.display?.Lore || []; if (!(Array.isArray(v) && v.length === l.length && v.every((x, i) => memeTexte(x, l[i])))) out.perdues.push(k); }
    else if (k === 'minecraft:enchantments') {
      const vus = new Map((t.ench || []).map((e) => [ENCHANT_BEDROCK[Number(e.id)], Number(e.lvl)])), src = Object.entries(v?.levels ?? v ?? {});
      if (!src.every(([id, n]) => vus.get(String(id).replace('minecraft:', '')) === Number(n))) out.perdues.push(k);
    } else if (k === 'minecraft:written_book_content') {
      const brut2 = (x) => x?.raw ?? x, p = (v.pages || []).map(brut2); if (nu(texte(brut2(v.title))) !== nu(t.title) || String(v.author ?? '') !== String(t.author ?? '') || p.length !== (t.pages || []).length || !p.every((x, i) => memeTexte(x, t.pages[i]?.text))) out.perdues.push(k);
    } else if (k === 'minecraft:custom_data') out.perdues.push(k); // aucune commande Bedrock ne lit une donnée libre
    else out.inconnues.push(k);
  }
}
const pileOk = (id, nombre, pile) => !!pile && memeId('item', id, nomObjetLu(pile.Name, pile.Damage)) === true && Number(pile.Count) === Number(nombre ?? 1);

const ENTITE = {
  Tags: (v, e) => v.every((x) => (e.Tags || []).includes(x)),
  CustomName: (v, e) => memeTexte(v, e.CustomName),
  CustomNameVisible: (v, e) => Number(e.CustomNameVisible) === Number(v),
  PersistenceRequired: (v, e) => Number(e.Persistent) === 1 || !!e.CustomName,
  Rotation: (v, e) => Array.isArray(e.Rotation) && Math.abs(((Number(v[0]) - Number(e.Rotation[0])) % 360 + 540) % 360 - 180) < 0.1 && Math.abs(Number(v[1]) - Number(e.Rotation[1])) < 0.1,
  VillagerData: (v, e) => !v.profession || /:?none$/.test(v.profession) || String(e.PreferredProfession) === String(v.profession).replace('minecraft:', ''),
  BlockState: (v, e) => memeId('block', v.id ?? v.Name, e.FallingBlock?.name),
  pickup: (v, e) => (Number(v) === 0 ? Number(e.player ?? 0) === 0 : Number(e.player) === 1),
  Invisible: (v, e) => (e.ActiveEffects || []).some((x) => Number(x.Id) === 14),
  NoGravity: () => false, NoAI: () => false, Marker: () => false, Passengers: () => false, // ignorés par le jeu (mesuré)
  Offers: (v, e) => { // objets et nombres de chaque offre, offre accessible (`tier` ≤ niveau) ; stocks et expérience non comparés
    const l = (e.Offers?.Recipes || []).filter((o) => Number(o.tier ?? 0) <= Number(e.TradeTier ?? 0)), vides = (p) => !p || !(p.id ?? p.Name) || /(^|:)air$/.test(p.id ?? p.Name);
    return (v.Recipes || []).every((o) => l.some((b) => [['buy', 'buyA'], ['buyB', 'buyB'], ['sell', 'sell']].every(([x, y]) => (vides(o[x]) ? vides(b[y]) : pileOk(o[x].id, o[x].count ?? 1, b[y])))));
  },
  Time: () => true, // d'un bloc qui tombe : un tick
};
const RIEN = (v) => v === 0 || v === '' || v == null || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);

/**
 * null si la sortie n'est pas un `structure load`, sinon { etat: 'absent' | 'illisible' | 'non-juge' | 'lu', nom, perdues, inconnues, mal_places, avant }.
 * `perdues` : données de la source que le jeu n'aura pas ; `objet` : ce que la commande devait créer n'est pas dans le modèle.
 */
export function jugerModele(world, source, sortie) {
  const s = finale(source), g = finale(sortie); if (g.cmd[0] !== 'structure' || g.cmd[1] !== 'load') return null;
  const nom = String(g.cmd[2] ?? '').replace(/^"|"$/g, ''), cle = `structuretemplate_${nom.includes(':') ? nom : `mystructure:${nom}`}`, out = { etat: 'lu', nom, perdues: [], inconnues: [], mal_places: [], avant_source: s.avant, avant_sortie: g.avant, position: g.cmd.slice(3, 6) };
  if (!world?.named) return { ...out, etat: 'illisible' };
  if (!world.named.has(cle)) return { ...out, etat: 'absent' }; // un modèle rangé dans un pack n'est pas cherché (aucune sortie connue)
  let m; try { m = plain((world.namedNbt(cle) || [])[0]); } catch { m = null; } if (!m?.structure) return { ...out, etat: 'illisible' };
  const ents = m.structure.entities || [], pal = m.structure.palette?.default || {}, taille = (m.size || [1, 1, 1]).map(Number);
  for (const e of ents) { const p = (e.Pos || []).map((x, i) => Number(x) - Number(m.structure_world_origin?.[i] ?? 0)); if (p.length !== 3 || p.some((x, i) => !(x >= -1 && x <= taille[i] + 2))) out.mal_places.push(`${e.identifier} ${p.map((x) => Math.round(x * 100) / 100).join(' ')}`); }
  if (s.cmd[0] === 'summon' && ns(s.cmd[1]) === 'minecraft:text_display') { // texte flottant porté par une entité d'un pack intégré (mêmes conditions que lib/texte-flottant.mjs)
    const defs = entitesDesPacks(world.rawRoot || world.root), d = snbt(s.cmd.find((x) => x.startsWith('{')) ?? '{}'), e = ents.find((x) => defs.get(x.identifier)?.sansGravite && memeTexte(d.text, x.CustomName) && Number(x.CustomNameVisible) === 1);
    if (!e || !nu(texte(d.text))) return { ...out, objet: 'texte flottant absent du modèle' };
    for (const [k, v] of Object.entries(d)) { if (k === 'text' || RIEN(v)) continue; if (k === 'Tags') { if (!ENTITE.Tags(v, e)) out.perdues.push(k); } else out.inconnues.push(k); }
    return out;
  }
  if (s.cmd[0] === 'summon') {
    const e = ents.find((x) => memeId('entity', s.cmd[1], x.identifier) === true); if (!e) return { ...out, objet: 'créature absente du modèle' };
    const arg = s.cmd.find((x) => x.startsWith('{'));
    for (const [k, v] of Object.entries(arg ? snbt(arg) : {})) {
      if (RIEN(v) && k !== 'pickup') continue;
      if (k === 'Item') { if (!pileOk(v.id, v.count ?? v.Count, e.Item)) out.perdues.push(k); else composants(Object.entries(v.components || {}), e.Item, out); continue; }
      const f = Object.hasOwn(ENTITE, k) ? ENTITE[k] : null, ok = f ? f(v, e) : null; if (ok === null) out.inconnues.push(k); else if (!ok) out.perdues.push(k);
    }
    return out;
  }
  if (s.cmd[0] === 'give') {
    const o = s.cmd[2] ?? '', id = o.replace(/\[.*$/s, ''), e = ents.find((x) => x.identifier === 'minecraft:item'); if (!e || !pileOk(id, s.cmd[3] ?? 1, e.Item)) return { ...out, objet: 'objet absent du modèle' };
    if (o.includes('[')) composants(clesNiveau1(o.slice(o.indexOf('[')), '=').map(([k, v]) => [k, snbt(v)]), e.Item, out); return out;
  }
  if (s.cmd[0] === 'setblock') {
    const o = s.cmd[4] ?? '', id = /^[a-z0-9_:.-]+/.exec(o)?.[0], bloc = (pal.block_palette || []).find((b) => memeId('block', id, b.name) === true); if (!bloc) return { ...out, objet: 'bloc absent du modèle' };
    const be = pal.block_position_data?.['0']?.block_entity_data || {}, i = o.indexOf('{'), d = i < 0 ? {} : snbt(o.slice(i)), face = (v, f) => { const l = (v?.messages || []).map((x) => nu(texte(x))); while (l.length && !l[l.length - 1]) l.pop(); return l.join('\n') === nu(f?.Text).replace(/\n+$/, ''); };
    for (const [k, v] of Object.entries(d)) { if (RIEN(v)) continue; const ok = k === 'front_text' ? face(v, be.FrontText) : k === 'back_text' ? face(v, be.BackText) : k === 'is_waxed' ? Number(be.IsWaxed) === 1 : null; if (ok === null) out.inconnues.push(k); else if (!ok) out.perdues.push(k); }
    return out;
  }
  return { ...out, etat: 'non-juge' };
}
/** Le modèle est posé là où la source agissait : même position écrite ; un `give` pose l'objet aux pieds du joueur visé. */
export function memeLieu(source, mod) {
  const s = finale(source).cmd; if (s[0] === 'give') return mod.position.join(' ') === '~ ~ ~' && mod.avant_sortie.join(' ') === `execute as ${s[1]} at @s` && !mod.avant_source.length;
  const p = s[0] === 'summon' ? s.slice(2, 5) : s.slice(1, 4); return p.length === 3 && p.join(' ') === mod.position.join(' ');
}
