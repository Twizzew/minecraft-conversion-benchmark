// Audit r114 (I8) — fait LIRE par le jeu Bedrock chaque commande écrite par un convertisseur dans un bloc de commande.
//
// Instrument : de VRAIS blocs de commande du serveur officiel (Bedrock Dedicated Server). Chaque texte de sortie est écrit tel
// quel dans un bloc de commande d'un monde de travail, avec la clé `Version` que le convertisseur a écrite (ou sans elle), le
// bloc est alimenté, puis le jeu enregistre lui-même sa réponse (`LastOutput`). On ne retient QUE « le jeu a refusé de lire la
// commande » (erreur de syntaxe, commande inconnue) contre « le jeu l'a lue » : l'effet n'est pas jugé (il dépend du monde).
// Aucun traducteur n'est consulté : le même instrument lit les sorties de tous les convertisseurs.
//
//   node tools/reference/lire-commandes-bedrock.mjs --bds <dossier du serveur> --cellule <dossier des conversions>=<run> [...]
// Le serveur doit avoir pour `level-name` un monde de travail jetable (il est modifié). Un seul serveur à la fois.
// Table produite : docs/reference/commandes-lues-bedrock-<version du serveur>.jsonl.gz (une ligne par [Version, texte]).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as O from '../banc-mutations/outils.mjs';
import { openRunOutput } from '../lib/open.mjs';
import { plain } from '../lib/nbt.mjs';
import { REFUS_DE_LECTURE, cleCommande, fichierTable, VERSION_BEDROCK } from '../lib/commandes-lues.mjs';

const args = process.argv.slice(2); const opt = { cellules: [] };
for (let i = 0; i < args.length; i++) { if (args[i] === '--bds') opt.bds = path.resolve(args[++i]); else if (args[i] === '--cellule') opt.cellules.push(args[++i]); else if (args[i] === '--textes') opt.textes = args[++i]; else if (args[i] === '--relire') opt.relire = true; }
if (!opt.bds || (!opt.cellules.length && !opt.textes)) { console.error('usage : --bds <dossier> --cellule <dossier des conversions>=<run> [...] [--textes fichier.json] [--relire]'); process.exit(2); }
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const monde = path.join(opt.bds, 'worlds', fs.readFileSync(path.join(opt.bds, 'server.properties'), 'utf8').match(/^level-name=(.*)$/m)[1].trim());

// ── 1. Les textes à faire lire ─────────────────────────────────────────────────────────────────────────────────────────────
const aLire = new Map();
for (const c of opt.cellules) {
  const [runs, run] = c.split('='); process.env.MCCB_RUNS_DIR = path.resolve(runs);
  const o = await openRunOutput(run);
  if (o.missing || o.edition !== 'bedrock') { console.log(`${c} : pas une sortie Bedrock, ignorée`); continue; }
  let n = 0;
  for (const { dim, cx, cz } of o.world.chunkIds()) for (const [, be] of o.world.blockEntities(dim, cx, cz)) {
    const p = plain(be); if (p.id !== 'CommandBlock' || !String(p.Command ?? '').trim()) continue;
    const e = { v: Number.isInteger(p.Version) ? p.Version : null, t: String(p.Command) }; aLire.set(cleCommande(e.v, e.t), e); n++;
  }
  console.log(`${c} : ${n} blocs de commande non vides`);
}
if (opt.textes) for (const e of JSON.parse(fs.readFileSync(opt.textes, 'utf8'))) aLire.set(cleCommande(e.v ?? null, e.t), { v: e.v ?? null, t: e.t });
const table = new Map();
if (fs.existsSync(fichierTable())) for (const l of zlib.gunzipSync(fs.readFileSync(fichierTable())).toString('utf8').split('\n')) if (l) { const e = JSON.parse(l); table.set(cleCommande(e.v, e.t), e); }
let file = [...aLire.values()].filter((e) => opt.relire || !table.has(cleCommande(e.v, e.t)) || table.get(cleCommande(e.v, e.t)).lu === 'non_lue');
console.log(`${aLire.size} textes distincts, ${file.length} à faire lire (table : ${table.size})`);

// ── 2. Le serveur ──────────────────────────────────────────────────────────────────────────────────────────────────────────
async function serveur(fn) {
  const p = spawn(path.join(opt.bds, 'bedrock_server.exe'), [], { cwd: opt.bds, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); const fin = new Promise((r) => p.on('exit', r));
  const attendre = async (re, ms, depuis = 0) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const m = out.slice(depuis).match(re); if (m) return m; await pause(100); } return null; };
  const cmd = async (c, re, ms = 20000) => { const d = out.length; p.stdin.write(c + '\n'); if (re) return attendre(re, ms, d); await pause(300); return null; };
  try {
    if (!await attendre(/Server started/, 180000)) throw new Error('serveur non démarré');
    const v = out.match(/Version: ([\d.]+)/)?.[1]; if (v !== VERSION_BEDROCK) throw new Error(`serveur ${v} : la table de référence est celle de ${VERSION_BEDROCK}`);
    return await fn(cmd);
  } finally { p.stdin.write('stop\n'); await Promise.race([fin, pause(90000)]); }
}
const N = 64, X0 = 4096, Z0 = 4096, Y = 200;
const zone = (y) => `${X0} ${y} ${Z0} ${X0 + N - 1} ${y} ${Z0 + N - 1}`;
const coins = [[X0, Z0], [X0 + N - 1, Z0], [X0, Z0 + N - 1], [X0 + N - 1, Z0 + N - 1]];
async function charge(cmd, bloc) {
  for (let essai = 0; essai < 120; essai++) {
    let ok = 0; for (const [x, z] of coins) { const m = await cmd(`testforblock ${x} ${Y} ${z} ${bloc}`, /Successfully found the block|The block at|outside of the world|Cannot|rror/, 10000); if (m && /Successfully|The block at/.test(m[0])) ok++; }
    if (ok === 4) return; await pause(1000);
  }
  throw new Error('zone de lecture non chargée');
}
// Témoins de chaque lot (réponses mesurées : docs/reference/bedrock-commande-version-bds.txt) : un lot dont un témoin répond
// autrement est REJETÉ en entier (rien n'est écrit dans la table).
const TEMOINS = [
  { v: null, t: 'setblock ~ ~3 ~ gold_block', attendu: 'accepte' }, { v: null, t: 'setblock ~ ~3 ~ stone 0', attendu: 'refuse' },
  { v: 38, t: 'execute positioned ~ ~ ~ run setblock ~ ~3 ~ gold_block', attendu: 'accepte' }, { v: 10, t: 'execute positioned ~ ~ ~ run setblock ~ ~3 ~ gold_block', attendu: 'refuse' },
];
// Règles du monde de travail remises à chaque lancement : une commande d'un lot précédent a pu les changer.
const REGLES = ['gamerule commandblocksenabled true', 'gamerule sendcommandfeedback true', 'gamerule commandblockoutput false'];
async function lot(entrees, pas, seule = false) {
  // positions : tout le carré (pas = 1) ou une sur `pas` (reprise des blocs non lus, à l'écart de leurs voisins)
  const places = []; for (let z = 0; z < N; z += pas) for (let x = 0; x < N; x += pas) places.push([x, z]);
  const plan = new Map(); const tous = [...TEMOINS, ...entrees, ...TEMOINS];
  tous.forEach((e, i) => plan.set(places[i].join(), e));
  await serveur(async (cmd) => {
    for (const g of REGLES) await cmd(g);
    await cmd(`tickingarea add ${X0} 0 ${Z0} ${X0 + N - 1} 0 ${Z0 + N - 1} lecture`);
    await charge(cmd, 'air'); await cmd('kill @e');
    for (const y of [Y + 1, Y]) await cmd(`fill ${zone(y)} air`, /filled|rror|Cannot/);
    const m = await cmd(`fill ${zone(Y)} command_block`, /(\d+) blocks? filled|rror|Cannot/);
    if (!m || Number(m[1]) !== N * N) throw new Error('pose des blocs de commande : ' + (m ? m[0] : 'pas de réponse'));
  });
  const bd = await O.ouvrirBedrock(monde); let ecrits = 0;
  try {
    for (let cz = Z0 >> 4; cz <= (Z0 + N - 1) >> 4; cz++) for (let cx = X0 >> 4; cx <= (X0 + N - 1) >> 4; cx++) {
      const k = O.cleChunk(0, cx, cz, O.TAG.BlockEntity); const v = await bd.get(k); if (!v) continue; const tags = O.lireTousLE(v);
      for (const t of tags) { const p = O.simple(t); const e = p.y === Y ? plan.get([p.x - X0, p.z - Z0].join()) : null; if (!e) continue;
        t.value.Command = O.S(e.t); t.value.TrackOutput = O.B(1); delete t.value.Version; if (e.v !== null) t.value.Version = O.I(e.v); ecrits++; }
      await bd.put(k, O.ecrireTousLE(tags));
    }
  } finally { await bd.fermer(); }
  if (ecrits !== tous.length) throw new Error(`écriture des commandes : ${ecrits} / ${tous.length}`);
  await serveur(async (cmd) => {
    for (const g of REGLES) await cmd(g);
    await cmd(`tickingarea add ${X0} 0 ${Z0} ${X0 + N - 1} 0 ${Z0 + N - 1} lecture`);
    await charge(cmd, 'command_block');
    const m = await cmd(`fill ${zone(Y + 1)} redstone_block`, /(\d+) blocks? filled|rror|Cannot/);
    if (!m || Number(m[1]) !== N * N) throw new Error('alimentation : ' + (m ? m[0] : 'pas de réponse'));
    await pause(5000);
  });
  const lus = new Map(); const bd2 = await O.ouvrirBedrock(monde);
  try {
    for (let cz = Z0 >> 4; cz <= (Z0 + N - 1) >> 4; cz++) for (let cx = X0 >> 4; cx <= (X0 + N - 1) >> 4; cx++) {
      const v = await bd2.get(O.cleChunk(0, cx, cz, O.TAG.BlockEntity)); if (!v) continue;
      for (const t of O.lireTousLE(v)) { const p = O.simple(t); const pos = [p.x - X0, p.z - Z0].join(); const e = p.y === Y ? plan.get(pos) : null; if (!e || p.id !== 'CommandBlock') continue;
        // le jeu a-t-il VRAIMENT lu CE texte ? même commande, exécution datée, réponse enregistrée
        // (`LastExecution` : instant de la dernière exécution, 0 pour un bloc jamais exécuté — une commande réussie sans message,
        // `say` par exemple, laisse `LastOutput` vide mais date son exécution)
        const le = p.LastExecution; const date = Array.isArray(le) ? le.some((x) => x !== 0) : !!Number(le);
        const execute = String(p.Command) === e.t && (date || String(p.LastOutput ?? '') !== '');
        // Réponse VIDE : une commande réussie sans message (`say`) — ou un refus dont le message a été coupé par une autre commande
        // du lot (`gamerule sendcommandfeedback false` : constaté, les témoins « refusés » du lot revenaient vides). Elle ne vaut
        // « lue » que si le jeu a compté un succès (une commande refusée ne réussit jamais).
        // Contre-audit r114 (A18.4) : plus d'exception pour une commande SEULE dans son lot — une réponse vide sans succès n'est
        // la preuve de rien (silence, message coupé, bloc non exécuté) : NON LUE (indéterminé), jamais « acceptée ».
        const vide = execute && String(p.LastOutput ?? '') === ''; const sur = !vide || Number(p.SuccessCount) > 0;
        lus.set(pos, { v: e.v, t: e.t, lu: !execute || !sur ? 'non_lue' : REFUS_DE_LECTURE.has(p.LastOutput) ? 'refuse' : 'accepte', sortie: execute ? p.LastOutput : null, ...(execute ? { succes: Number(p.SuccessCount) } : {}), ...(execute && REFUS_DE_LECTURE.has(p.LastOutput) ? { ou: (p.LastOutputParams || []).join('»«') } : {}), version_relue: p.Version ?? null }); }
    }
  } finally { await bd2.fermer(); }
  const res = tous.map((e, i) => lus.get(places[i].join()) || { v: e.v, t: e.t, lu: 'non_lue', sortie: null });
  const nt = TEMOINS.length; const temoins = [...res.slice(0, nt), ...res.slice(-nt)];
  // un témoin NON LU (bloc détruit ou règle coupée par une commande du lot) ne dit rien ; un témoin lu AUTREMENT qu'attendu
  // rejette le lot. Aucun témoin lu : le lot ne prouve rien, ses réponses ne sont pas retenues.
  // (A18.4) témoins contrôlés de la même façon dans les essais isolés que dans les lots
  const faux = temoins.filter((r, i) => r.lu !== 'non_lue' && r.lu !== TEMOINS[i % nt].attendu);
  if (temoins.every((r) => r.lu === 'non_lue')) return res.slice(nt, -nt).map((r) => ({ ...r, lu: 'non_lue', sortie: null }));
  if (faux.length) throw new Error('témoins du lot en défaut (lot rejeté) : ' + JSON.stringify(faux.map((r) => [r.v, r.t, r.lu, r.sortie])));
  return res.slice(nt, -nt);
}
const ecrireTable = () => { const l = [...table.values()].sort((a, b) => (cleCommande(a.v, a.t) < cleCommande(b.v, b.t) ? -1 : 1)).map((e) => JSON.stringify(e)); fs.writeFileSync(fichierTable(), zlib.gzipSync(l.join('\n') + '\n', { level: 9 })); };
// Une commande du lot peut empêcher la lecture des autres (bloc voisin détruit, règle `commandblocksenabled` coupée…). Une
// commande lue sort de la file : les reprises (une position sur quatre) se répètent tant qu'elles font avancer la lecture.
for (let passe = 0, pas = 1; file.length && passe < 12; passe++, pas = 4) {
  const cap = (N / pas) ** 2 - 2 * TEMOINS.length; const avant = file.length;
  for (let i = 0; i < file.length; i += cap) {
    const res = await lot(file.slice(i, i + cap), pas); const n = {};
    for (const r of res) { table.set(cleCommande(r.v, r.t), r); n[r.lu] = (n[r.lu] || 0) + 1; }
    ecrireTable(); console.log(`passe ${passe + 1}${pas > 1 ? ' (blocs écartés)' : ''} : lot ${1 + i / cap} — ${JSON.stringify(n)}`);
  }
  file = file.filter((e) => table.get(cleCommande(e.v, e.t))?.lu === 'non_lue'); if (pas > 1 && file.length === avant) break;
}
// Dernier recours, borné : chaque commande restante SEULE dans son lot.
const MAX_SEULES = 60;
for (const e of file.slice(0, MAX_SEULES)) { const [r] = await lot([e], 4, true); table.set(cleCommande(r.v, r.t), r); ecrireTable(); console.log(`seule : ${r.lu} ${JSON.stringify(r.sortie)} — ${JSON.stringify(e.t).slice(0, 90)}`); }
const bilan = {}; for (const e of aLire.values()) { const r = table.get(cleCommande(e.v, e.t)); const k = `Version ${e.v} : ${r?.lu}`; bilan[k] = (bilan[k] || 0) + 1; }
console.log('bilan', JSON.stringify(bilan, null, 1), '→', fichierTable());
