// R127-9 (décision de l'utilisateur, 22/12/2026) — TEXTE FLOTTANT (hologramme) Java → Bedrock. Bedrock n'a ni `text_display` ni porte-armure qui flotte :
// un convertisseur peut porter le texte par une entité à lui, définie dans un pack qu'il intègre au monde. Règle neutre, dans les deux sens :
//   • qui ajoute ce pack n'est pas pénalisé : le porte-armure remplacé par une entité du pack au MÊME texte, au même endroit, est ADAPTÉ ;
//   • qui ne l'ajoute pas ne l'est pas non plus : le porte-armure gardé est jugé comme avant, et un `text_display` perdu n'est jamais compté.
// Le porteur est vérifié dans la sortie (pack actif, définition de l'entité, sans gravité, texte, position, un porteur par texte), jamais reconnu à son
// nom ni à celui du convertisseur. Un texte perdu, changé ou déplacé reste une perte ordinaire.
import fs from 'node:fs';
import path from 'node:path';
const lire = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const vrai = (x) => Number(x) === 1;

/** Hologramme en porte-armure : invisible, suspendu, nom toujours affiché, sans équipement ni passager. Rien d'autre que son nom n'est visible. */
export function hologramme(e) {
  const s = e?.sem || {}; const passagers = s.Passengers !== undefined && !['[]', ''].includes(String(s.Passengers));
  return e?.id === 'minecraft:armor_stand' && vrai(s.Invisible) && vrai(s.CustomNameVisible) && (vrai(s.Marker) || vrai(s.NoGravity)) && !passagers
    && !(e.equipment || []).length && !!String(e.custom_name || '').trim();
}
/** Entités définies par un pack de comportement ACTIF et embarqué : Map identifiant → { sansGravite, hauteur }. Les types du jeu n'en sont jamais. */
export function entitesDesPacks(racine) {
  const out = new Map(); if (!racine) return out;
  const actifs = lire(path.join(racine, 'world_behavior_packs.json')), ids = new Set((Array.isArray(actifs) ? actifs : []).map((p) => String(p?.pack_id || '').toLowerCase()));
  const dir = path.join(racine, 'behavior_packs');
  for (const n of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    const id = String(lire(path.join(dir, n, 'manifest.json'))?.header?.uuid || '').toLowerCase(), ents = path.join(dir, n, 'entities');
    if (!id || !ids.has(id) || !fs.existsSync(ents)) continue;
    for (const f of fs.readdirSync(ents, { recursive: true }).map(String).filter((x) => x.endsWith('.json')).sort()) {
      const d = lire(path.join(ents, f))?.['minecraft:entity'], nom = d?.description?.identifier, c = d?.components || {};
      if (typeof nom !== 'string' || nom.startsWith('minecraft:')) continue;
      out.set(nom, { sansGravite: c['minecraft:physics']?.has_gravity === false, hauteur: Number(c['minecraft:collision_box']?.height ?? 1) });
    }
  }
  return out;
}
const PLAN = 0.5, HAUTEUR = 1; // blocs : écart admis entre le texte dessiné par Java et par Bedrock
/** Hauteur du nom : Java le dessine 0,5 bloc au-dessus de l'entité (repère 0, petit 0,9875, normal 1,975) ; Bedrock de même au-dessus de sa boîte. */
const nomJava = (e) => e.pos[1] + (vrai(e.sem.Marker) ? 0 : vrai(e.sem.Small) ? 0.9875 : 1.975) + 0.5;
/** Map identifiant de sujet → cible qui porte son texte. `libres` : cibles qu'aucun sujet n'a prises ; chacune sert une fois. */
export function porteursDeTexte(sujets, libres, definitions) {
  const out = new Map(); if (!definitions.size) return out;
  const cibles = libres.filter((t) => definitions.get(t.facts.id)?.sansGravite && t.facts.pos?.length === 3), paires = [];
  for (const s of sujets) {
    const e = s.expected; if (!hologramme(e) || e.pos?.length !== 3) continue;
    cibles.forEach((t, i) => {
      if (t.dim !== s.locator.dim || t.facts.custom_name !== e.custom_name) return;
      const plan = Math.hypot(t.facts.pos[0] - e.pos[0], t.facts.pos[2] - e.pos[2]), haut = Math.abs(t.facts.pos[1] + definitions.get(t.facts.id).hauteur + 0.5 - nomJava(e));
      if (plan <= PLAN && haut <= HAUTEUR) paires.push([plan + haut, String(s.id), i]);
    });
  }
  paires.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2]);
  const pris = new Set(); for (const [, id, i] of paires) if (!out.has(id) && !pris.has(i)) { out.set(id, cibles[i]); pris.add(i); }
  return out;
}
