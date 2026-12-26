// Aides des bacs d'essai de la suite officielle (pass3, pass6, pipeline) — R127, 22/12/2026. Ces tests étaient SAUTÉS faute de sources et avaient vieilli :
// sortie Java remplacée par un monde Bedrock, sens du retour faux, registres d'avant r126. Ici : une vraie sortie Java (le monde source J05), les registres
// de la révision courante, et un gel d'essai (dans le bac seulement) qui porte leurs empreintes.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fixtureFile } from '../../lib/fixtures-io.mjs';
export const SORTIE_JAVA = ['MCCB_J05_JAVA_26.3.zip', '9170fde88fbd7286782c3c3216ec0e23087b40ece3f41c2e511d934e1d6031d8'];
const contenu = (f) => crypto.createHash('sha256').update(zlib.gunzipSync(fs.readFileSync(f))).digest('hex');
/** Nom du registre courant d'un monde. */
export const registre = (monde) => path.basename(fixtureFile(monde));
/** Copie des registres courants et des mondes sources dans le bac ; le gel v1.3 DU BAC porte les empreintes de ces registres et reste authentifié (dans le bac). */
export function registresDuBac(repo, bac, mondes, sources) {
  const gel = path.join(bac, 'reports', 'freeze', 'FREEZE-v1.3.json'), sha = (x) => crypto.createHash('sha256').update(x).digest('hex'), avant = sha(fs.readFileSync(gel)), j = JSON.parse(fs.readFileSync(gel, 'utf8'));
  for (const w of Object.keys(mondes)) {
    fs.copyFileSync(path.join(repo, 'fixtures', registre(w)), path.join(bac, 'fixtures', registre(w)));
    j.fixtures.find((x) => x.world === w).content_sha256 = contenu(path.join(repo, 'fixtures', registre(w)));
    const f = path.join(bac, '..', '01-sources', mondes[w][0]); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(path.join(sources, mondes[w][0]), f);
  }
  const neuf = JSON.stringify(j); fs.writeFileSync(gel, neuf);
  const ref = path.join(bac, 'tools', 'lib', 'freeze-ref.mjs'); fs.writeFileSync(ref, fs.readFileSync(ref, 'utf8').replace(avant, sha(neuf)));
}
const BACS = [];
/** Le bac que CE test vient de créer (…/02-mccb) est effacé à la fin du processus ; son lien vers node_modules est retiré d'abord, et rien n'est effacé si ce lien reste. */
export function effacerALaFin(bac) {
  if (!BACS.length) process.on('exit', () => { for (const b of BACS) try { const l = path.join(b, 'tools', 'node_modules'); if (fs.lstatSync(l, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(l); if (!fs.lstatSync(l, { throwIfNoEntry: false })) fs.rmSync(path.dirname(b), { recursive: true, force: true }); } catch { /* reste dans le dossier temporaire */ } });
  BACS.push(bac);
}
