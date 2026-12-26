// R122b (décision de l'utilisateur, 19/12/2026) — FORMAT DE LA SOURCE NON PRIS EN CHARGE par le convertisseur : verdict de CELLULE, pas une perte
// par sujet. Constaté sur PREUVES, jamais sur le nom du convertisseur ; les trois doivent tenir ensemble :
//   1. le journal de la conversion aller dit qu'aucun chunk n'a été converti (« 0 chunks converted » / written / exported) ;
//   2. la sortie aller ne contient AUCUN chunk (lue par le lecteur du vérificateur) ;
//   3. la source Java range ses régions sous `dimensions/<espace>/<dimension>/region/` (format Java 26.x) et n'en a aucune à la racine `region/`.
// Constat de départ : je2be core 8dfc4de cherche `region/` à la racine — J01 à J05 : « 0 chunks converted » en 0,08 s, code de sortie 0, sortie de 2 Ko.
// Un convertisseur qui convertit une PARTIE des chunks n'entre pas ici (condition 2) : il reste jugé sujet par sujet.
import fs from 'node:fs';
import path from 'node:path';
import { runsDir } from './open.mjs';
import { r, notEvaluated, UNSUPPORTED, NOT_APPLICABLE, REASON } from './status.mjs';

export const MOTIF_NON_PRIS_EN_CHARGE = 'source-format-not-supported';
export const JOURNAL_ZERO_CHUNK = /(^|[^\d.])0 chunks? (converted|written|exported)\b/im;

/** Journal (stdout + stderr) d'une conversion enregistrée. */
export function journalDe(runId, dir = runsDir()) {
  return ['stdout.log', 'stderr.log'].map((f) => { try { return fs.readFileSync(path.join(dir, runId, f), 'utf8'); } catch { return ''; } }).join('\n');
}
/** Au moins un chunk dans un monde ouvert par le vérificateur (Bedrock : clés de chunk ; Java : un chunk lu dans une dimension). */
export async function aDesChunks(edition, world) {
  if (!world) return false;
  if (edition === 'bedrock') return (world.chunkIds?.() || []).length > 0;
  for (const d of world.dimensions?.() || []) for await (const c of world.chunks(d.id)) { if (c) return true; }
  return false;
}
/** Régions d'une racine Java : sous `dimensions/…/region` (26.x) et à la racine `region/`. */
export function regionsJava(root) {
  const mca = (d) => { try { return fs.readdirSync(d).filter((f) => /\.mca$/.test(f)).length; } catch { return 0; } };
  let sousDimensions = 0; const base = path.join(root || '', 'dimensions');
  try { for (const ns of fs.readdirSync(base)) for (const dim of fs.readdirSync(path.join(base, ns))) sousDimensions += mca(path.join(base, ns, dim, 'region')); } catch { /* aucune */ }
  return { sousDimensions, racine: mca(path.join(root || '', 'region')) };
}
/**
 * Preuves réunies → { motif, preuves } ; sinon null. `ouvrirSource` n'est appelé qu'une fois le journal et la sortie vide constatés.
 * Source Bedrock : jamais (les mondes Bedrock restent notés normalement).
 */
export async function formatNonPrisEnCharge({ editionSource, directId, sortie, ouvrirSource, dir }) {
  if (editionSource !== 'java' || !directId || !sortie?.world) return null;
  const journal = journalDe(directId, dir); const m = JOURNAL_ZERO_CHUNK.exec(journal);
  if (!m) return null;
  if (await aDesChunks(sortie.edition, sortie.world)) return null;
  const src = await ouvrirSource(); const reg = regionsJava(src?.world?.root ?? src?.root);
  if (!(reg.sousDimensions > 0 && reg.racine === 0)) return null;
  return { motif: MOTIF_NON_PRIS_EN_CHARGE, preuves: { journal: m[0].trim(), sortie_chunks: 0, source_regions_sous_dimensions: reg.sousDimensions, source_regions_racine: reg.racine, format: 'Java 26.x dimensions/<espace>/<dimension>/region' } };
}
/** Verdict d'un sujet d'une cellule non prise en charge : UNSUPPORTED à chaque niveau jugé (NE / NA du registre gardés tels quels). */
export function verdictNonPrisEnCharge(subject, npc, avecRetour) {
  const v = (code, niveau) => { const c = String(code ?? '');
    if (niveau === 'roundtrip' && !avecRetour) return notEvaluated(REASON.NO_ROUNDTRIP);
    if (c.startsWith('NE:')) return notEvaluated(c.slice(3));
    if (c.startsWith('NA:')) return r(NOT_APPLICABLE, `cell.${c.slice(3)}`);
    return r(UNSUPPORTED, `cell.${npc.motif}`, npc.preuves); };
  const out = {};
  for (const [a, spec] of Object.entries(subject.aspects || {})) out[a] = { direct: v(spec?.direct, 'direct'), roundtrip: v(spec?.roundtrip, 'roundtrip') };
  return out;
}
