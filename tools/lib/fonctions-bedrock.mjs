// R127-20 (22/12/2026) — commande traduite par l'appel d'une fonction rangée dans un pack du monde (`… run function <nom>`) : le nom ne prouve rien.
// Une décision revue ne vaut que pour le CONTENU revu : empreinte de la fonction et de toutes celles qu'elle appelle. Pack inactif ou fonction
// absente = commande sans effet. Le convertisseur n'est jamais lu.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const lire = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
const APPEL = /(?:^|\brun )function "?([^\s"]+)"?\s*$/;
export const fonctionBedrock = (commande) => APPEL.exec(String(commande).trim().replace(/^\//, ''))?.[1] ?? null;
const packs = new Map();
function dossiers(racine) {
  if (packs.has(racine)) return packs.get(racine);
  const actifs = new Set((lire(path.join(racine, 'world_behavior_packs.json')) || []).map?.((p) => String(p?.pack_id || '').toLowerCase()) || []), dir = path.join(racine, 'behavior_packs');
  const l = (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []).filter((n) => actifs.has(String(lire(path.join(dir, n, 'manifest.json'))?.header?.uuid || '').toLowerCase())).map((n) => path.join(dir, n, 'functions'));
  packs.set(racine, l); return l;
}
/** { absente: nom } | { empreinte } — contenu complet : fonctions appelées et modèles posés compris. */
export function contenuFonction(world, nom) {
  const racine = world?.rawRoot || world?.root; if (!racine) return { absente: nom };
  const vus = new Map(), file = [nom];
  while (file.length) {
    const n = file.shift(); if (vus.has(n)) continue;
    const base = dossiers(racine).find((d) => !path.relative(d, path.resolve(d, n + '.mcfunction')).startsWith('..') && fs.existsSync(path.join(d, n + '.mcfunction'))); if (!base) return { absente: n };
    const lignes = fs.readFileSync(path.join(base, n + '.mcfunction'), 'utf8').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
    vus.set(n, lignes); for (const l of lignes) {
      const f = fonctionBedrock(l), m = /\bstructure load "?([^\s"]+)/.exec(l)?.[1]; if (f) file.push(f);
      if (m && !vus.has('modele ' + m)) { const o = world.named?.get('structuretemplate_' + (m.includes(':') ? m : `mystructure:${m}`)); if (!o) return { absente: m }; vus.set('modele ' + m, crypto.createHash('sha256').update(o).digest('hex')); }
    }
  }
  return { empreinte: crypto.createHash('sha256').update(JSON.stringify([...vus.values()])).digest('hex').slice(0, 32) };
}
