#!/usr/bin/env node
// Build the fixture registry of one or more source worlds: fixtures/<world>.jsonl
// (first line = header, then one subject per line; an assertion is subject#aspect).
// Fixtures are derived from the SOURCE world only — no converter output is read here.
//   node tools/fixtures/build-fixtures.mjs [J01@1.1 ...]     (default: every ACTIVE world)
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { REPO_ROOT, sha256File } from '../lib/archive.mjs';
import { worldsManifest, openSource, NORMALIZER_SHA256 } from '../lib/open.mjs';
import { identityRef } from '../lib/identity.mjs';
import { javaRegistry, bedrockRegistry, JAVA_REFERENCE_VERSION } from '../lib/registry.mjs';
import { FAMILIES } from '../families/index.mjs';
import { TargetView } from '../oracles/target.mjs';
import { registreDeBase, joinLines } from '../lib/fixtures-io.mjs';
import { chainesNonExactes } from '../lib/nbt.mjs';
import { javaGameIdentity } from '../lib/java-oracle.mjs';
// (R115-10) jeu Java qui a normalisé la source et produit les références : un jeu altéré ou incomplet ne construit pas de registre
const jeuObserve = javaGameIdentity(); if (jeuObserve.library_problems.length) throw new Error(`jeu Java non conforme à son manifeste : ${jeuObserve.library_problems.slice(0, 3).join(' ; ')}`);
const jeuJava = { jar_sha256: jeuObserve.jar_sha256, classpath_sha256: jeuObserve.classpath_sha256 };

const VANILLA_DIMS = new Set(['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end']);
const DIM_NUM = { 'minecraft:overworld': 0, 'minecraft:the_nether': 1, 'minecraft:the_end': 2 };

/** Is the chunk holding `pos` not fully generated? Java: Status != full (or a proto-chunk
 *  entity); Bedrock: no sub-chunk and FinalizedState (key 0x36) absent or != 2 (rule 88). */
import { categorieJava } from '../lib/statut-chunk.mjs';
/** Entités que la génération d'un monde ne pose jamais (projectiles, objets au sol, expérience). */
export const JAMAIS_GENERE = /^minecraft:(arrow|spectral_arrow|trident|thrown_trident|snowball|egg|ender_pearl|eye_of_ender(_signal)?|experience_bottle|xp_bottle|potion|(splash|lingering)_potion|firework_rocket|fireworks_rocket|(small_|dragon_)?fireball|wither_skull(_dangerous)?|shulker_bullet|llama_spit|(breeze_)?wind_charge(_projectile)?|breeze_wind_charge_projectile|item|experience_orb|xp_orb)$/;
async function chunkIncomplete(edition, world, dim, pos, origin) {
  // entité gardée dans un chunk-prototype : jugée selon la catégorie de son chunk (règle 81), comme le reste
  const cx = Math.floor(pos[0] / 16), cz = Math.floor(pos[2] / 16);
  if (edition === 'java') {
    const c = await world.chunk(dim, cx, cz);
    if (!c) return false;
    // Règle 81 : contenu DÉFINITIF (light / spawn, ou initialize_light aux 8 voisins décorés) = jugé ; sinon non jugé
    // (rien n'est encore définitif : un voisin décoré plus tard peut écrire dans ce chunk).
    const { categorie } = await categorieJava(world, dim, cx, cz, c);
    return categorie !== 'fini' && categorie !== 'definitif';
  }
  const t = world.chunkTags(DIM_NUM[dim], cx, cz);
  if (!t) return false;
  // Audit O5 / règle 88 (06/12/2026) : serveur officiel 1.26.66.1 — un chunk qui a des sous-chunks est gardé tel quel
  // quelle que soit sa clé 0x36 (absente, 0, 1 → réécrite 2, aucun bloc changé, rien ajouté dans un chunk rempli de
  // pierre) : son contenu est définitif. Incomplet seulement sans sous-chunk et sans FinalizedState 2.
  if ([...t.keys()].some((k) => k.startsWith('47:'))) return false;
  const f = t.get('54');
  return !f || f.readInt32LE(0) !== 2;
}
const TOOLS_VERSION = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'tools', 'package.json'), 'utf8')).version;
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const fam = (process.argv.find((a) => a.startsWith('--families=')) || '').split('=')[1]?.split(',');
// MCCB 2026-12 : `--suffixe=r114` écrit une RÉVISION du registre (<monde>-r114.jsonl.gz) sans jamais écraser le registre
// de base ni une révision existante ; `--source-normalisee` n'est pas utilisé (le monde est rouvert comme une notation).
const suffixe = (process.argv.find((a) => a.startsWith('--suffixe=')) || '').split('=')[1] || null;
// PRIVATE worlds are built only when named, and their fixtures stay in _staging/private/.
const worlds = worldsManifest().worlds.filter((w) => (w.status === 'ACTIVE' && (!only.length || only.includes(w.id))) || (w.status === 'PRIVATE' && only.includes(w.id)));
const outDir = path.join(REPO_ROOT, 'fixtures');
fs.mkdirSync(outDir, { recursive: true });

for (const w of worlds) {
  const t0 = Date.now();
  const src = await openSource(w.id);
  // Audit r114 (C17) : une source dont la normalisation a écarté des unités (chunk ou fichier illisible) ne fait PAS un registre
  // — rien ne disparaît en silence de la référence.
  if (src.normalize?.errors?.length) throw new Error(`${w.id} : la normalisation de la SOURCE a écarté ${src.normalize.errors.length} unité(s) illisible(s) — ${src.normalize.errors.slice(0, 3).join(' | ')}`);
  const ctx = {
    worldId: w.id, entry: w,
    source: { edition: src.edition, world: src.world, rawRoot: src.rawRoot },
    sourceView: new TargetView({ edition: src.edition, world: src.world, label: 'source' }),
  };
  const lines = [];
  const counts = {};
  const blockPositions = new Set();
  const setDirect = (s, code, aspects = Object.keys(s.aspects)) => { for (const k of aspects) if (s.aspects[k]) s.aspects[k].direct = code; };
  for (const f of FAMILIES) {
    if (fam && !fam.includes(f.name)) continue;
    const subjects = await f.enumerate(ctx);
    // Contre-audit r114 (A34) : une source dont des chaînes NBT n'ont pu être décodées exactement (repli de lecture) ne fait pas
    // un registre exact — refusée, comme une source illisible.
    if (chainesNonExactes().documents) throw new Error(`source ${w.id} : ${chainesNonExactes().documents} document(s) NBT aux chaînes non décodées exactement (Modified UTF-8, repli de lecture)`);
    for (const s of subjects) {
      const dim = s.locator?.dim;
      const pos = s.locator?.pos;
      if (f.name === 'block') blockPositions.add(`${dim}|${pos.join(',')}`);
      // (1) A Java datapack dimension has no Bedrock counterpart: whatever lives in it is
      //     NOT_APPLICABLE in direct conversion (METHODOLOGY §5.2), for every family.
      if (w.edition === 'java' && dim && !VANILLA_DIMS.has(dim)) { setDirect(s, 'NA:bedrock-has-no-custom-dimension'); continue; }
      if (w.edition === 'java' && f.name === 'player' && s.expected?.dim && !VANILLA_DIMS.has(s.expected.dim)) {
        setDirect(s, 'NA:bedrock-has-no-custom-dimension', ['position', 'dimension', 'spawn_point']); continue;
      }
      // (2) Bedrock's Nether ends at y=127 (measured in B03: highest Nether sub-chunk = 7);
      //     Java content above it has no place in Bedrock. Round trip still judged.
      if (w.edition === 'java' && dim === 'minecraft:the_nether' && pos && pos[1] >= 128) { setDirect(s, 'NA:above-bedrock-nether-height'); continue; }
      // (3) Natural content (not placed by the world's generator) in a chunk whose
      //     generation is not complete: MCCB v1.1 does not define its correct conversion
      //     (keep it frozen half-generated, or let the target generate the chunk).
      //     NOT_EVALUATED at BOTH levels (rule 38, audit 2026-09-25). Judging the round
      //     trip penalised one of the two accepted answers: a converter that lets the
      //     target generate the chunk necessarily loses the half-generated content on the
      //     way back (B03: 632 FAIL for each converter, 16 more for one of them).
      // (R128-33) un projectile, un objet au sol ou une boule d'expérience vient d'une ACTION, jamais du générateur : jugé, même dans un chunk inachevé
      if (['block_entity', 'item_stack', 'entity'].includes(f.name) && !(f.name === 'entity' && JAMAIS_GENERE.test(s.expected?.id)) && dim && pos && !blockPositions.has(`${dim}|${pos.map(Math.floor).join(',')}`)) {
        if (await chunkIncomplete(w.edition, src.world, dim, pos, s.locator.origin)) {
          setDirect(s, 'NE:natural-content-in-incomplete-chunk');
          for (const k of Object.keys(s.aspects)) s.aspects[k].roundtrip = 'NE:natural-content-in-incomplete-chunk';
        }
      }
    }
    subjects.forEach((s, i) => {
      s.id = `${w.id}/${f.name}/${String(i + 1).padStart(6, '0')}`;
      lines.push(JSON.stringify({ id: s.id, ...s }));
    });
    counts[f.name] = { subjects: subjects.length, assertions: subjects.reduce((a, s) => a + Object.keys(s.aspects).length, 0) };
  }
  // (F09) une source dont le lecteur n'a pas décodé des données le DIT dans son registre (sujets « illisibles » non jugés compris)
  const illisiblesSource = src.world?.lecturesImpossibles?.() || [];
  if (illisiblesSource.length) console.error(`attention ${w.id} : ${illisiblesSource.length} donnée(s) de la source non décodée(s) — ${illisiblesSource.slice(0, 5).join(' | ')}`);
  const header = {
    ...(illisiblesSource.length ? { lectures_impossibles_source: illisiblesSource.slice(0, 50), lectures_impossibles_source_nombre: illisiblesSource.length } : {}),
    schema: 'mccb.fixtures/1', world: w.id, ...(suffixe ? { revision: suffixe } : {}), source_asset: w.asset.name, source_sha256: w.asset.sha256,
    source_edition: w.edition, target_edition: w.edition === 'java' ? 'bedrock' : 'java',
    generated_by: 'tools/fixtures/build-fixtures.mjs', tools_version: TOOLS_VERSION,
    identity_reference: { file: 'docs/reference/identity-equivalence.v1.json', sha256: identityRef().sha256 },
    java_reference: { version: JAVA_REFERENCE_VERSION, ...javaRegistry().provenance, ...jeuJava },
    bedrock_reference: bedrockRegistry().provenance,
    java_normalization: src.normalize ? { tool: 'tools/java/src/MccbNormalize.java', tool_sha256: NORMALIZER_SHA256, block_entities_dropped_by_game_load: (src.normalize.block_entities_dropped_by_game_load || []).length, block_entities_kept_as_stored: (src.normalize.block_entities_kept_as_stored || []).length, level_data_version_before: src.normalize.level_data_version_before, data_version_after: src.normalize.minecraft_data_version, file_fix: src.normalize.file_fix } : null,
    families: counts,
  };
  // gzip with mtime 0: same content -> same bytes -> same SHA-256 (reproducible)
  const file = suffixe ? registreDeBase(w.id).replace(/\.jsonl\.gz$/, `-${suffixe}.jsonl.gz`) : registreDeBase(w.id);
  if (suffixe && fs.existsSync(file) && !process.argv.includes('--remplacer')) throw new Error(`${file} existe déjà (--remplacer pour le refaire)`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Joined as bytes, not as one string (a string is limited to ~512 MB); same bytes as before.
  fs.writeFileSync(file, zlib.gzipSync(joinLines([JSON.stringify(header), ...lines]), { level: 9 }));
  const plainFile = file.replace(/\.gz$/, '');
  if (fs.existsSync(plainFile)) fs.renameSync(plainFile, `${plainFile}.superseded-local`);
  if (src.world?.cleanup) src.world.cleanup();
  console.log(`${w.id}: ${lines.length} subjects ${JSON.stringify(counts)} -> ${path.relative(REPO_ROOT, file)} (${((Date.now() - t0) / 1000).toFixed(1)} s, sha256 ${sha256File(file).slice(0, 12)})`);
}
