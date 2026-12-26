// Périmètre d'un comparatif (13/12/2026, règle 178) : avec un gel AUTHENTIFIÉ de la révision, les colonnes et les mondes sont ceux que
// le gel inscrit (toutes les sorties, tous les registres) — ni plus (colonnes historiques jamais renotées : tableau éternellement
// « incomplet »), ni moins (une colonne gelée absente du comparatif est une erreur, pas un oubli silencieux). Sans gel authentifié : liste complète.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { OFFICIAL_FREEZES } from './freeze-ref.mjs';

export function perimetreDuGel(fichier, colonnes, mondes, officiels = OFFICIAL_FREEZES) {
  const complet = { colonnes, mondes, gel: null };
  if (!fs.existsSync(fichier)) return complet;
  const b = fs.readFileSync(fichier), sha = crypto.createHash('sha256').update(b).digest('hex');
  if (!officiels[sha]) return complet;
  const g = JSON.parse(b.toString('utf8')); if (!g.sorties) return complet;
  const voulus = Object.keys(g.sorties), noms = g.fixtures.map((x) => x.world.split('@')[0]);
  const cols = voulus.map((id) => colonnes.find((c) => c.runs === `03-conversions-${id}`) || id), inconnues = cols.filter((c) => typeof c === 'string'), hors = noms.filter((m) => !mondes.includes(m));
  if (inconnues.length || hors.length) throw new Error(`périmètre du gel non couvert par le comparatif : ${[...inconnues, ...hors].join(', ')}`);
  return { colonnes: cols, mondes: mondes.filter((m) => noms.includes(m)), gel: sha };
}
