// R119 (R116-01) — le relevé des fichiers (lieux-reporter.mjs) nomme chaque test EXACTEMENT comme la sortie TAP lue par la porte (lireTap), y compris
// pour les noms à dièse, antislash ou caractère de contrôle : un nom « \# » du TAP contre « # » du relevé rendait la porte « contraire » à tort (16/12).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lireTap } from './tap.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));

test('lieux-reporter : noms relevés identiques à la sortie TAP (dièse, antislash, contrôles), états compris', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mccb-lieux-'));
  try {
    const noms = ['a#b', 'a\\b', 'a\\#b', 'a\nb', 'a\tb', 'a\rb', 'a\bb', 'a\fb', 'a\vb', 'plain', 'é — \\n #n'];
    fs.writeFileSync(path.join(d, 'x.test.mjs'), `import test from 'node:test';\nfor (const n of ${JSON.stringify(noms)}) test(n, () => {});\ntest('saute #1', { skip: 'motif' }, () => {});\n`);
    const dest = path.join(d, 'lieux.jsonl');
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', `--test-reporter=${pathToFileURL(path.join(ICI, 'lieux-reporter.mjs')).href}`, `--test-reporter-destination=${dest}`, 'x.test.mjs'], { cwd: d, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')) }); // lanceur autonome (rapporteurs actifs)
    assert.equal(r.status, 0, r.stderr);
    const tap = lireTap(r.stdout).map((t) => `${t.nom}\u0000${t.etat}`).sort();
    const rel = fs.readFileSync(dest, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(tap.length, noms.length + 1);
    assert.deepEqual(rel.map((t) => `${t.nom}\u0000${t.etat}`).sort(), tap);
    assert.ok(rel.every((t) => t.fichier === 'x.test.mjs'));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
