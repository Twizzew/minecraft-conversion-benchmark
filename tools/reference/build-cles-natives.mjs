#!/usr/bin/env node
// R115-08 — clés que le jeu écrit DE LUI-MÊME, par édition et par type, avec leur valeur quand elle est la même dans TOUS les exemplaires natifs du
// corpus (mondes sources, registres courants) : sert à distinguer, dans une sortie, une écriture native neutre (même clé, même valeur constante)
// d'une propriété AJOUTÉE dont l'effet n'est pas établi. Aucune sortie de convertisseur n'est lue.
//   node tools/reference/build-cles-natives.mjs   → docs/reference/cles-natives-par-type.v1.json
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../lib/archive.mjs';
import { readFixtures } from '../lib/fixtures-io.mjs';
const MONDES = ['B01@1.0', 'B02@1.0', 'B03@1.0', 'J01@2.0', 'J02@2.0', 'J03@2.0', 'J04@2.0', 'J05@1.0'];
const t = {}, sources = {};
for (const w of MONDES) {
  const fx = readFixtures(w), ed = fx.header.source_edition; sources[w] = fx.header.source_sha256;
  for (const s of fx.subjects) if ((s.family === 'entity' || s.family === 'block_entity') && s.expected?.id) {
    const x = ((((t[ed] ||= {})[s.family] ||= {})[s.expected.id] ||= { n: 0, cles: {} })); x.n++;
    for (const [k, v] of Object.entries(s.expected.sem || {})) { const c = (x.cles[k] ||= { n: 0, v: String(v) }); c.n++; if (c.v !== null && c.v !== String(v)) c.v = null; }
  }
}
// constante : même valeur partout, vue au moins deux fois et courte ; sinon seulement « connue » (null) — sa valeur dans une sortie reste à juger
const out = {}; for (const [ed, f] of Object.entries(t)) for (const [fam, ids] of Object.entries(f)) for (const [id, x] of Object.entries(ids).sort()) ((out[ed] ||= {})[fam] ||= {})[id] = Object.fromEntries(Object.entries(x.cles).sort().map(([k, c]) => [k, c.n >= 2 && c.v !== null && c.v.length <= 60 ? c.v : null]));
const f = path.join(REPO_ROOT, 'docs', 'reference', 'cles-natives-par-type.v1.json');
fs.writeFileSync(f, JSON.stringify({ source: 'mondes sources du corpus (registres courants), tools/reference/build-cles-natives.mjs', sources, types: out }, null, 0).replace(/},"/g, '},\n"') + '\n');
console.log(f, fs.statSync(f).size);
