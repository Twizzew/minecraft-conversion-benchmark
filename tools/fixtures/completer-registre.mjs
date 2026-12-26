#!/usr/bin/env node
// R126 — complète un registre existant : les familles nommées sont relues dans la SOURCE et remplacées, les autres lignes sont recopiées telles quelles.
// Un sujet déjà présent ne peut que GAGNER des aspects ou des champs attendus ; toute autre différence arrête l'outil (rien n'est écrit).
//   node tools/fixtures/completer-registre.mjs <monde@version> [--de=r114] [--suffixe=r126] [--familles=world,player] [--remplacer]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { REPO_ROOT, sha256File } from '../lib/archive.mjs';
import { openSource, worldsManifest } from '../lib/open.mjs';
import { registreDeBase, joinLines } from '../lib/fixtures-io.mjs';
import { FAMILIES } from '../families/index.mjs';
import { TargetView } from '../oracles/target.mjs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').split('=')[1] || d;
const id = process.argv.slice(2).find((a) => !a.startsWith('--')); const de = arg('de', 'r114'), vers = arg('suffixe', 'r126'), fam = arg('familles', 'world,player').split(',');
const entree = worldsManifest().worlds.find((w) => w.id === id); if (!entree) throw new Error(`monde inconnu : ${id}`);
// (R128) `donnees` d'un monde Bedrock : enregistrements nommés de la base, sans lien avec les chunks incomplets.
if (fam.some((f) => !['world', 'player', ...(entree.edition === 'bedrock' ? ['donnees'] : [])].includes(f))) throw new Error('familles admises : world, player, et donnees pour une source Bedrock (les autres dépendent des chunks incomplets : build-fixtures)');
const base = registreDeBase(id), src = base.replace(/\.jsonl\.gz$/, `-${de}.jsonl.gz`), dst = base.replace(/\.jsonl\.gz$/, `-${vers}.jsonl.gz`);
if (fs.existsSync(dst) && !process.argv.includes('--remplacer')) throw new Error(`${dst} existe déjà (--remplacer pour le refaire)`);
const VANILLA = new Set(['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end']);
const s = await openSource(id); if (s.normalize?.errors?.length) throw new Error('source en partie illisible');
const ctx = { worldId: id, entry: entree, source: { edition: s.edition, world: s.world, rawRoot: s.rawRoot }, sourceView: new TargetView({ edition: s.edition, world: s.world, label: 'source' }) };
const lignes = []; { const t = zlib.gunzipSync(fs.readFileSync(src)); let o = 0; for (let i = t.indexOf(10); i !== -1; i = t.indexOf(10, o)) { if (i > o) lignes.push(t.toString('utf8', o, i)); o = i + 1; } }
const entete = JSON.parse(lignes[0]); if (entete.source_sha256 !== entree.asset.sha256) throw new Error('registre d’une autre source');
const familleDe = (l) => /^\{"id":"[^"]*\/([a-z_]+)\/\d+"/.exec(l)?.[1];
const neuf = {};
for (const nom of fam) {
  const sujets = await FAMILIES.find((f) => f.name === nom).enumerate(ctx);
  for (const x of sujets) { // mêmes règles que build-fixtures (1) : contenu d'une dimension personnalisée
    const dim = x.locator?.dim; if (entree.edition !== 'java') continue;
    if (dim && !VANILLA.has(dim)) for (const a of Object.values(x.aspects)) a.direct = 'NA:bedrock-has-no-custom-dimension';
    else if (nom === 'player' && x.expected?.dim && !VANILLA.has(x.expected.dim)) for (const k of ['position', 'dimension', 'spawn_point']) if (x.aspects[k]) x.aspects[k].direct = 'NA:bedrock-has-no-custom-dimension';
  }
  neuf[nom] = sujets.map((x, i) => JSON.stringify({ id: `${id}/${nom}/${String(i + 1).padStart(6, '0')}`, ...x }));
}
// contrôle : l'ancien est inclus dans le nouveau
const inclus = (a, b, ch = '') => { if (a === b) return null; if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) { for (const k of Object.keys(a)) { const d = inclus(a[k], b[k], `${ch}.${k}`); if (d) return d; } return null; } return JSON.stringify(a) === JSON.stringify(b) ? null : `${ch} : ${JSON.stringify(a)?.slice(0, 120)} → ${JSON.stringify(b)?.slice(0, 120)}`; };
const ecarts = []; let ajoutes = 0;
for (const nom of fam) { const anc = lignes.slice(1).filter((l) => familleDe(l) === nom); ajoutes += neuf[nom].length - anc.length; anc.forEach((l, i) => { const d = neuf[nom][i] === undefined ? 'sujet disparu' : inclus(JSON.parse(l), JSON.parse(neuf[nom][i])); if (d) ecarts.push(`${JSON.parse(l).id} ${d}`); }); }
if (ecarts.length) { console.error(`${id} : ${ecarts.length} sujet(s) changé(s), rien n’est écrit`); for (const e of ecarts.slice(0, 12)) console.error(`  ${e}`); process.exit(1); }
const out = [], fait = new Set();
for (const l of lignes.slice(1)) { const f = familleDe(l); if (!fam.includes(f)) { out.push(l); continue; } if (!fait.has(f)) { fait.add(f); out.push(...neuf[f]); } }
for (const f of fam) if (!fait.has(f)) out.push(...neuf[f]);
for (const f of fam) { const x = neuf[f].map((l) => JSON.parse(l)); entete.families[f] = { subjects: x.length, assertions: x.reduce((n, y) => n + Object.keys(y.aspects).length, 0) }; }
const tete = { ...entete, revision: vers, complete_de: { revision: de, file_sha256: sha256File(src), familles_relues: fam, outil: 'tools/fixtures/completer-registre.mjs' } };
fs.writeFileSync(dst, zlib.gzipSync(joinLines([JSON.stringify(tete), ...out]), { level: 9 }));
if (s.world?.cleanup) s.world.cleanup();
console.log(`${id}: ${out.length} sujets (+${ajoutes}) -> ${path.relative(REPO_ROOT, dst)} (sha256 ${sha256File(dst).slice(0, 12)})`);
