#!/usr/bin/env node
// Banc de mutations en parallèle : les mutations sont réparties par GROUPE DE TÉMOIN (même cellule, même jambe, mêmes
// familles) — deux processus ne calculent jamais le même témoin — puis les résultats sont réunis et VALIDÉS (campagne.mjs, R115-18).
//   node tools/banc-mutations/banc-parallele.mjs [--n 4] [--sortie <dossier>] [--cache <dossier>] [--seulement A1,A2] [--reprise <dossier de campagne>]
// Chaque campagne a son dossier (`<sortie>/campagnes/<id>/` : manifeste écrit avant l'exécution, résultats des lots, bilan) : aucun ancien fichier n'est
// relu. `--reprise` + `--seulement` : les mutations non relancées viennent de la campagne citée, si elle est compatible. Codes : voir `codeDe`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUTATIONS } from './mutations.mjs';
import { scorerIdentity } from '../lib/fingerprint.mjs';
import { manifeste, reprendre, reunir, codeDe } from './campagne.mjs';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const N = Number(arg('n', 4)); const SORTIE = path.resolve(arg('sortie', path.join(ICI, '..', '..', '..', '_work-banc-mutations')));
const SEUL = arg('seulement')?.split(',').filter(Boolean), REPRISE = arg('reprise');
// programme lancé pour chaque lot — remplaçable par un processus SIMULÉ dans les autotests de l'orchestrateur (aucune notation)
const BANC = path.resolve(process.env.MCCB_BANC_SIMULE || path.join(ICI, 'banc.mjs'));
const arreter = (code, t) => { console.error(t); process.exit(code); };
const inconnues = (SEUL || []).filter((x) => !MUTATIONS.some((m) => m.id === x)); if (inconnues.length) arreter(3, `mutation(s) inconnue(s) : ${inconnues.join(', ')}`);

const aLancer = MUTATIONS.filter((x) => !SEUL || SEUL.includes(x.id)), attendues = REPRISE ? MUTATIONS : aLancer;
// R116 (lot E, T14) : la référence lie AUSSI le code propre au banc (exécuteur, orchestration, mutations et leurs aides) et les sorties témoins des mutations
// attendues (archives et enregistrements de conversion) — l'empreinte du vérificateur ne couvre pas ces fichiers ; une fonction empreintée seule
// n'authentifie pas ses aides.
const sha = (f) => (fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : 'absent');
const executeur = Object.fromEntries(['banc.mjs', 'banc-parallele.mjs', 'campagne.mjs', 'mutations.mjs', 'outils.mjs', 'justesse.mjs'].map((f) => [f, sha(path.join(ICI, f))]).concat([[path.basename(BANC), sha(BANC)]]));
const RACINE_C = path.resolve(ICI, '..', '..', '..');
const temoins = Object.fromEntries([...new Set(MUTATIONS.flatMap((m) => (m.jambe === 'retour' ? ['aller', 'retour'] : ['aller']).map((j) => `${m.conv}/${m.monde}_${j}`)))].sort().map((k) => [k, sha(path.join(RACINE_C, ...k.split('/'), 'run.json'))]));
const references = { verificateur: scorerIdentity().fingerprint, registres: JSON.parse(fs.readFileSync(path.join(ICI, '..', '..', 'manifests', 'registres-courants.json'), 'utf8')).registres, programme: process.env.MCCB_BANC_SIMULE ? `simulé : ${path.basename(BANC)}` : 'banc.mjs', executeur, temoins };
const man = manifeste({ mutations: attendues, toutes: MUTATIONS, references }); const DOSSIER = path.join(SORTIE, 'campagnes', man.id); fs.mkdirSync(DOSSIER, { recursive: true });
fs.writeFileSync(path.join(DOSSIER, 'manifeste.json'), JSON.stringify(man, null, 1));
const lireJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
let repris = { resultats: [], problemes: [] };
if (REPRISE) { const d = path.resolve(REPRISE), relances = new Set(aLancer.map((m) => m.id)); repris = reprendre(man, lireJson(path.join(d, 'manifeste.json')), lireJson(path.join(d, 'resultats.json')), attendues.map((m) => m.id).filter((id) => !relances.has(id) || !SEUL)); if (repris.problemes.length) arreter(3, `REPRISE REFUSÉE :\n  ${repris.problemes.join('\n  ')}`); }

const groupes = new Map();
for (const m of REPRISE && !SEUL ? [] : aLancer) { const k = `${m.conv}|${m.monde}|${m.jambe}|${m.familles?.join(',') ?? 'tout'}`; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(m.id); }
const lots = Array.from({ length: N }, () => []); const charge = new Array(N).fill(0);
for (const ids of [...groupes.values()].sort((a, b) => b.length - a.length)) { const i = charge.indexOf(Math.min(...charge)); lots[i].push(...ids); charge[i] += ids.length; }
const extra = ['--sortie', SORTIE, '--campagne', man.id, ...(arg('cache') ? ['--cache', arg('cache')] : [])];
const lancer = (ids, f, stdio) => new Promise((ok) => {
  const p = spawn(process.execPath, [BANC, '--seulement', ids.join(','), '--resultats', f, ...extra], { stdio }); let fini = false; const rendre = (x) => { if (!fini) { fini = true; ok(x); } };
  p.stdout?.on('data', (d) => process.stdout.write(d)); p.on('error', (e) => rendre({ code: null, signal: String(e.message) })); p.on('close', (code, signal) => rendre({ code, signal }));
});
const actifs = lots.filter((l) => l.length);
if (actifs.length) {
  // Classpath préparé UNE fois avant les processus (copie concurrente des bibliothèques : EBUSY le 06/12/2026) ; son échec arrête la campagne.
  const prepa = await lancer(['__aucune__'], path.join(DOSSIER, 'preparation.json'), 'ignore'); if (prepa.code !== 0) arreter(3, `préparation en échec (${prepa.signal || `code ${prepa.code}`}) : aucune mutation exécutée`);
}
const rendus = await Promise.all(actifs.map(async (ids, i) => { const f = path.join(DOSSIER, `lot-${i}.json`); const x = await lancer(ids, f, ['ignore', 'pipe', 'inherit']); return { ids, ...x, resultats: lireJson(f) }; }));
const { resultats, problemes, bilan } = reunir(man, rendus, repris.resultats);
fs.writeFileSync(path.join(DOSSIER, 'resultats.json'), JSON.stringify(resultats, null, 1)); fs.writeFileSync(path.join(DOSSIER, 'bilan.json'), JSON.stringify({ ...bilan, problemes }, null, 1));
console.log(`\ncampagne ${man.id} (${bilan.portee}) : ${bilan.conformes}/${bilan.attendues} conformes ; ${bilan.obtenues}/${bilan.attendues} résultats${bilan.reprises ? `, dont ${bilan.reprises} repris` : ''} ; ${bilan.erreurs} erreur(s)`);
if (problemes.length) console.error(`CAMPAGNE NON QUALIFIABLE :\n  ${problemes.join('\n  ')}`); else if (!bilan.qualifiee) console.log(bilan.non_conformes.length ? `non conformes : ${bilan.non_conformes.join(', ')}` : 'campagne ciblée : exécutée et conforme, sans valeur de qualification');
console.log(`dossier : ${DOSSIER}`);
process.exitCode = codeDe(bilan);
