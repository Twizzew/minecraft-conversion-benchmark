#!/usr/bin/env node
// R128-28 : construit docs/reference/java-connexions-26.3.v1.json (états demandés au jeu, tags du jar). Usage : node reference/build-connexions-java.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { javaExecutable, minecraftClasspath } from '../lib/open.mjs'; import { javaReportsDir } from '../lib/registry.mjs';
const ICI = path.dirname(fileURLToPath(import.meta.url)), tmp = path.join(os.tmpdir(), `connexions-${process.pid}.json`);
const r = spawnSync(javaExecutable(), ['-cp', minecraftClasspath(), path.join(ICI, 'ConnexionsJava.java'), tmp], { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
const brut = JSON.parse(fs.readFileSync(tmp, 'utf8')), rapport = JSON.parse(fs.readFileSync(path.join(javaReportsDir(), 'blocks.json'), 'utf8'));
const blocs = {}, classes = {}; let etats = 0;
for (const [n, [cls, ...m]] of Object.entries(brut.blocs)) {
  if (rapport[n].states.length !== m.length) throw new Error(n); etats += m.length; if (cls) (classes[cls] ||= []).push(n);
  blocs[n] = new Set(m).size === 1 ? m[0] : Object.fromEntries(rapport[n].states.map((s, i) => [Object.entries(s.properties).map(([k, v]) => `${k}=${v}`).sort().join(','), m[i]]));
}
fs.writeFileSync(path.join(ICI, '..', '..', 'docs', 'reference', 'java-connexions-26.3.v1.json'), JSON.stringify({ source: 'jar Java 26.3, tools/reference/ConnexionsJava.java (code du jeu, chaque état)', bits: 'bas haut nord sud ouest est pleins (0-5), conducteur (6), fil relié sans côté / N S O E (7-11), prend feu (12), liane accrochable (13), jamais relié (14), forme dépendant du monde (15), instrument (16+)', instruments: brut.instruments, classes, blocs }) + '\n');
console.log(r.stderr.trim().split('\n').slice(-3).join('\n'), '| états', etats, '| variables', Object.values(blocs).filter((x) => typeof x === 'object').length, Object.fromEntries(Object.entries(classes).map(([k, l]) => [k, l.length])));
