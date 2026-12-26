// COMMANDES d'une édition à l'autre — analyse indépendante de tout convertisseur (déplacée de families/block_entity.mjs le 13/12/2026,
// rapport F01–G23 : F14, F15). Quatre questions distinctes, jamais confondues :
//   1. validité SOURCE : la commande suit-elle la grammaire de son jeu ? (Java : arbre officiel `commands.json` de la 26.3) ;
//   2. TRANSPOSABILITÉ : une écriture équivalente existe-t-elle en une commande dans l'autre édition ? (ce module) ;
//   3. validité CIBLE : le jeu cible lit-il le texte écrit ? (lib/commandes-lues.mjs, vrai bloc de commande du serveur officiel) ;
//   4. équivalence FONCTIONNELLE : mesurée ou revue à la main seulement (table J04), jamais déduite des trois autres.
// Avant (F14) : les mots étaient ceux d'un découpage sur les espaces — `execute as @e[name="foo store bar"] run …` était « incompatible »
// à cause du mot `store`, le sélecteur non transposable d'un `execute` n'était pas regardé, `give` sans argument était transposable.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { equivalents } from './identity.mjs';
import { javaReportsDir, javaRegistry, bedrockRegistry } from './registry.mjs';
import { ENCHANT_BEDROCK } from './details-objet.mjs';
import { GAMERULE_J2B, GAMERULE_B2J, GAMERULE_BEDROCK_ONLY } from '../reference/gamerules.v1.mjs';
import { validerJava, validerBedrock } from './arguments-commandes.mjs';

const lire = (rel) => fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

// ── forme normale ──────────────────────────────────────────────────────────────────────────────
// Audit r114 (I21) : les espaces ne sont réduits qu'HORS des chaînes entre guillemets. Avant, `tellraw @a {"text":"A  B"}` et
// `… "A B"`, ou `@e[name="Jean  Dupont"]` et `@e[name="Jean Dupont"]`, avaient la même clé : une sortie héritait du verdict
// revu pour une AUTRE commande. Une sortie dont un littéral porte des espaces multiples n'a donc plus la clé d'une entrée
// revue de la table J04 (construite avec l'ancienne clé) : elle est « non revue », jamais validée par ressemblance.
// Contre-audit r114 (A18.3) : le TEXTE LIBRE de fin de commande (`say`, `me`, `tell`/`msg`/`w <cible>`, `tm`/`teammsg`) est un
// argument pris tel quel par le jeu (Java : chaîne « greedy ») — ses espaces multiples ne sont jamais réduits (avant : `say A  B`
// et `say A B` avaient la même clé). Ailleurs, les espaces hors guillemets séparent des arguments et restent réduits.
const TEXTE_LIBRE = { say: 0, me: 0, tm: 0, teammsg: 0, tell: 1, msg: 1, w: 1 };
export const normCmd = (s) => {
  const t = String(s ?? '').trim().replace(/^\//, '');
  let out = '', q = null, libre = -1;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (libre >= 0) { out += c; continue; }
    if (q) { out += c; if (c === '\\' && i + 1 < t.length) out += t[++i]; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; out += c; continue; }
    if (/\s/.test(c)) {
      if (!out.endsWith(' ')) {
        out += ' ';
        // début du texte libre : après la racine (et la cible pour tell/msg/w), éventuellement derrière `execute … run` ; le
        // premier blanc sépare, les suivants appartiennent au message. (F14) mots = ARGUMENTS : un `run` écrit dans un nom entre
        // guillemets ou dans un sélecteur n'ouvre rien.
        const derniers = decouper(out.trim());
        const iRun = derniers[0] === 'execute' ? derniers.lastIndexOf('run') : -1; const cmd = iRun >= 0 ? derniers.slice(iRun + 1) : derniers;
        const r0 = cmd[0];
        if (Object.hasOwn(TEXTE_LIBRE, r0) && cmd.length === TEXTE_LIBRE[r0] + 1) { libre = out.length; while (i + 1 < t.length && /\s/.test(t[i + 1])) { out += t[++i]; } }
      }
      continue;
    }
    out += c;
  }
  return out;
};
/** Arguments d'une commande : séparés par les espaces HORS guillemets, crochets et accolades (sélecteur, NBT, JSON = un argument). */
export function decouper(t) {
  const out = []; let a = '', q = null, prof = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { a += c; if (c === '\\' && i + 1 < t.length) a += t[++i]; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; a += c; continue; }
    if (c === '[' || c === '{') prof++; else if ((c === ']' || c === '}') && prof > 0) prof--;
    if (/\s/.test(c) && !prof) { if (a) out.push(a); a = ''; continue; }
    a += c;
  }
  if (a) out.push(a);
  return out;
}

// ── référentiels ───────────────────────────────────────────────────────────────────────────────
// Racines Bedrock : liste officielle du serveur 1.26.66.1 ; formes : sa réponse complète à `/help` (bedrock-aide-commandes-1.26.66.1.txt).
let _cmdB = null, _aide = null;
const commandesBedrock = () => (_cmdB ||= new Set(JSON.parse(lire('../../docs/reference/bedrock-bds-refs.v1.json')).commandes));
const aideBedrock = () => (_aide ||= lire('../../docs/reference/bedrock-aide-commandes-1.26.66.1.txt').split(/\r?\n/).filter((l) => l.startsWith('/')).map((l) => l.slice(1).replace(/<(set\|add\|remove)[^>]*>/g, '$1')));
// Audit O12 : rapport commands.json obligatoire (haché avec les autres rapports Java) — absent : erreur, pas un NE silencieux.
const arbreJava = () => { const a = javaRegistry().commandsTree; if (!a) throw new Error(`rapport Java commands.json absent de ${javaReportsDir()}`); return a; };
const commandesJava = () => new Set(Object.keys(arbreJava().children || {}));
export const RENOMMEES_J2B = { experience: 'xp', item: 'replaceitem' };
export const SYSTEMES_DIFFERENTS = new Set(['function', 'schedule', 'reload']);
// Effets Java sans effet Bedrock (mesuré : tools/reference/bedrock-effect-ids.v1.json, `java_only`).
let _effetsJ;
const effetsJavaSeuls = () => (_effetsJ ||= new Set(JSON.parse(lire('../reference/bedrock-effect-ids.v1.json')).java_only.map((e) => `minecraft:${e}`)));
// objet absent de la liste des objets des commandes Bedrock (MESURÉ : `clear|give … written_book` refusé sous toutes ses formes,
// `writable_book` et `bread` acceptés — a18-preuves-bds-0912.json) ; liste à compléter par mesure, jamais devinée
const OBJETS_HORS_COMMANDES_BEDROCK = new Set(['minecraft:written_book']);
const VANILLA_DIM = new Set(['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end']);
// Contrôle du 06/12/2026 : `execute` existe dans les deux éditions, mais pas toutes ses sous-commandes (aide officielle ci-dessus) :
// ni `store`, ni `on`, ni `summon`, ni `positioned over`, ni if|unless biome|data|dimension|function|items|loaded|predicate.
const EXECUTE_JAVA_SEUL = new Set(['store', 'on', 'summon']);
const SI_BEDROCK = new Set(['block', 'blocks', 'entity', 'score']);

// ── grammaire Java (arbre Brigadier officiel) ──────────────────────────────────────────────────
const TAILLE = { 'minecraft:block_pos': 3, 'minecraft:vec3': 3, 'minecraft:vec2': 2, 'minecraft:column_pos': 2, 'minecraft:rotation': 2 };
function admet(n, mots, i) {
  const p = n.parser;
  if (p === 'minecraft:message' || (p === 'brigadier:string' && n.properties?.type === 'greedy')) return i < mots.length ? mots.length - i : 0;
  const k = TAILLE[p] || 1; if (i + k > mots.length) return 0;
  // R115-14 : type et BORNES de l'argument (entiers 32 bits, min / max de l'arbre officiel, énumérations fermées) ; null = non vérifié, admis ici
  // et relu par `argumentJava` (jamais « transposable »)
  return validerJava(p, n.properties, mots.slice(i, i + k), argumentsSelecteur(mots[i])) === false ? 0 : k;
}
/** Chemin [{ lit } | { arg, parser, texte }] suivi par la commande dans l'arbre officiel, ou null (grammaire non respectée). */
export function cheminJava(mots) {
  const racine = arbreJava();
  const suivre = (n, i, prof) => {
    if (i === mots.length) return n.executable ? [] : null;
    if (prof > 400) return null;
    const enfants = Object.entries(n.children || {});
    const apres = (c, nom) => (c.redirect ? racine.children[c.redirect[0]] : !c.children && !c.executable && nom === 'run' ? racine : c);
    for (const [nom, c] of enfants) if (c.type === 'literal' && nom === mots[i]) { const r = suivre(apres(c, nom), i + 1, prof + 1) ; if (r) return [{ lit: nom }, ...r]; if (i + 1 === mots.length && c.executable) return [{ lit: nom }]; }
    for (const [nom, c] of enfants) if (c.type === 'argument') { const k = admet(c, mots, i); if (!k) continue; const e = { arg: nom, parser: c.parser, texte: mots.slice(i, i + k).join(' '), verifie: validerJava(c.parser, c.properties, mots.slice(i, i + k), argumentsSelecteur(mots[i])) }; if (i + k === mots.length && c.executable) return [e]; const r = suivre(apres(c, nom), i + k, prof + 1); if (r) return [e, ...r]; }
    return null;
  };
  return suivre(racine, 0, 0);
}

// ── transposabilité ────────────────────────────────────────────────────────────────────────────
const SELECTEUR_J_TRANSPOSABLE = new Set(['x', 'y', 'z', 'dx', 'dy', 'dz', 'distance', 'type', 'name', 'tag', 'scores', 'limit', 'level', 'gamemode', 'x_rotation', 'y_rotation', 'sort']);
const SELECTEUR_B_TRANSPOSABLE = new Set(['x', 'y', 'z', 'dx', 'dy', 'dz', 'r', 'rm', 'type', 'name', 'tag', 'scores', 'c', 'l', 'lm', 'm', 'rx', 'rxm', 'ry', 'rym']);
const TEXTE_TRANSPOSABLE = new Set(['text', 'translate', 'with', 'selector', 'score', 'extra', 'rawtext', 'name', 'objective', 'value', 'type']);
const ok = null, ind = (raison) => ({ etat: 'indetermine', raison }), invalide = (raison) => ({ etat: 'indetermine', raison, syntaxe: 'invalide' }), nonVerifiee = (raison) => ({ etat: 'indetermine', raison, syntaxe: 'non-verifiee' }), inc = (raison) => ({ etat: 'incompatible', raison });
const idDe = (x) => { const s = String(x || '').replace(/[{[].*$/s, ''); return s.includes(':') ? s : `minecraft:${s}`; };
/** Morceaux `clé=valeur` d'un sélecteur, séparés par les virgules de PREMIER niveau. */
function argumentsSelecteur(s) {
  const corps = /^@[a-z]+\[(.*)\]$/s.exec(String(s ?? ''))?.[1]; if (corps === undefined) return [];
  const out = []; let a = '', q = null, prof = 0;
  for (let i = 0; i < corps.length; i++) { const c = corps[i]; if (q) { a += c; if (c === '\\') a += corps[++i] ?? ''; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '[' || c === '{') prof++; else if (c === ']' || c === '}') prof--; if (c === ',' && !prof) { out.push(a); a = ''; } else a += c; }
  if (a.trim()) out.push(a);
  return out.map((kv) => { const j = kv.indexOf('='); return [kv.slice(0, j < 0 ? undefined : j).trim(), j < 0 ? null : kv.slice(j + 1).trim()]; }); // R117b (R115-14, V07 rejoué) : option sans `=` = valeur null, jamais vide
}
function selecteur(srcEd, s) {
  if (!s.startsWith('@')) return /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s) ? ind('cible désignée par UUID') : ok;
  if (!/^@[aeprs](\[|$)/.test(s)) return ind(`sélecteur ${s.slice(0, 2)} sans équivalent établi`);
  const admis = srcEd === 'java' ? SELECTEUR_J_TRANSPOSABLE : SELECTEUR_B_TRANSPOSABLE;
  for (const [k, v] of argumentsSelecteur(s)) {
    if (v === null) return srcEd === 'java' ? invalide('option de sélecteur sans « = »') : nonVerifiee('option de sélecteur sans « = »'); // R117b (R115-14)
    if (!admis.has(k)) return ind(`argument de sélecteur « ${k} » sans équivalent établi`);
    if (k === 'type') { const t = v.replace(/^!/, ''); if (t.startsWith('#')) return ind('étiquette de types dans un sélecteur'); const e = identite('entity', srcEd, t); if (e) return e; }
    if (k === 'sort' && !/^(nearest|furthest|arbitrary)$/.test(v)) return ind(`tri de sélecteur « ${v} »`);
  }
  return ok;
}
/** Identifiant d'objet, de bloc ou d'entité : équivalent établi (null), propre à l'édition source, ou inconnu de la table d'identité. */
function identite(kind, srcEd, texte) {
  const s = String(texte); const id = idDe(s);
  if (s.startsWith('#')) return ind(`étiquette ${s}`);
  if (s === '*') return ind('joker');
  if (/[{[]/.test(s)) return ind('état de bloc, composant ou NBT sans équivalent établi');
  const e = equivalents(kind, srcEd, id).status;
  return e === 'equivalent' ? ok : e === 'edition_only' ? inc(`${id} n’existe que dans l’édition source`) : ind(`${id} absent de la table d’identité`);
}
function texteRiche(s) {
  let j; try { j = JSON.parse(s); } catch { return ind('composant de texte non lu (SNBT ou JSON invalide)'); }
  let inconnu = null; const voir = (x) => { if (Array.isArray(x)) x.forEach(voir); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (!TEXTE_TRANSPOSABLE.has(k)) inconnu ||= k; voir(v); } }; voir(j);
  return inconnu ? ind(`texte : « ${inconnu} » (couleur, style, clic, survol…) sans équivalent établi`) : ok;
}
/** Règle d'un argument Java selon son type officiel ; null = transposable. Tout type absent d'ici est indéterminé. */
function argumentJava(e, racine) {
  const t = e.texte;
  switch (e.parser) {
    case 'minecraft:entity': case 'minecraft:game_profile': case 'minecraft:score_holder': return t === '*' ? ok : selecteur('java', t);
    case 'minecraft:item_stack': case 'minecraft:item_predicate': return OBJETS_HORS_COMMANDES_BEDROCK.has(idDe(t)) ? inc(`${idDe(t)} hors des objets des commandes Bedrock (mesuré)`) : t === 'minecraft:air' || t === 'air' ? ok : identite('item', 'java', t);
    case 'minecraft:block_state': case 'minecraft:block_predicate': return identite('block', 'java', t);
    case 'minecraft:resource': case 'minecraft:resource_key': case 'minecraft:resource_or_tag':
      if (e.registre === 'minecraft:entity_type') return identite('entity', 'java', t);
      if (e.registre === 'minecraft:mob_effect') return effetsJavaSeuls().has(idDe(t)) ? inc(`effet ${idDe(t)} absent de Bedrock (mesuré)`) : ok;
      if (e.registre === 'minecraft:enchantment') return idDe(t) === 'minecraft:sweeping_edge' ? inc('enchantement Java seul') : ok;
      return ind(`nom de ${e.registre} : table inter-éditions non établie`);
    // repères horaires des deux éditions (Java : `time set <repère>` ; Bedrock : énumération TimeSpec, mêmes quatre noms)
    case 'minecraft:resource_location': return racine === 'time' && /^minecraft:(day|noon|night|midnight)$/.test(idDe(t)) ? ok : ind(`argument ${e.arg} (${e.parser}) sans règle établie`);
    case 'minecraft:component': return texteRiche(t);
    case 'minecraft:dimension': return VANILLA_DIM.has(idDe(t)) ? ok : inc('dimension personnalisée');
    case 'minecraft:item_slot': case 'minecraft:slot_source': return /\.\*$/.test(t) ? ind('emplacement générique : une commande Bedrock par emplacement') : ok;
    case 'minecraft:objective_criteria': return t === 'dummy' ? ok : inc(`critère « ${t} » absent de Bedrock`);
    case 'minecraft:scoreboard_slot': return /^(list|sidebar|below_name)$/.test(t) ? ok : inc(`affichage « ${t} » absent de Bedrock`);
    case 'minecraft:heightmap': return inc('carte de hauteurs');
    case 'minecraft:block_pos': case 'minecraft:vec3': case 'minecraft:vec2': case 'minecraft:column_pos': case 'minecraft:rotation': case 'minecraft:swizzle': case 'minecraft:entity_anchor':
    case 'minecraft:objective': case 'minecraft:operation': case 'minecraft:int_range': case 'minecraft:gamemode': case 'minecraft:loot_table': case 'minecraft:time': case 'minecraft:message':
    case 'brigadier:integer': case 'brigadier:float': case 'brigadier:double': case 'brigadier:bool':
    case 'brigadier:string': return e.verifie === true ? ok : nonVerifiee(`argument ${e.arg} (${e.parser}) : syntaxe non vérifiée`);
    default: return ind(`argument ${e.arg} (${e.parser}) sans règle établie`);
  }
}
/** La suite de mots littéraux `lits` (racine comprise) existe-t-elle dans une forme officielle Bedrock ? */
const formeBedrock = (lits) => aideBedrock().some((l) => { const m = l.split(/\s+/).flatMap((x) => x.replace(/[<>[\]:]/g, '|').split('|')).filter(Boolean); let k = 0; for (const x of m) if (x === lits[k]) k++; return k >= lits.length; });

function analyserJava(mots) {
  if (SYSTEMES_DIFFERENTS.has(mots[0])) return inc(`${mots[0]} : système différent`);
  const chemin = cheminJava(mots);
  if (!chemin) return commandesJava().has(mots[0]) && !commandesBedrock().has(RENOMMEES_J2B[mots[0]] || mots[0]) ? inc(`${mots[0]} absent de Bedrock`) : invalide('commande source incomplète ou hors de la grammaire officielle 26.3');
  let pire = null; const noter = (v) => { if (v && (!pire || (v.etat === 'incompatible' && pire.etat !== 'incompatible'))) pire = v; };
  // `execute` : sous-commandes puis commande lancée (celle-ci soumise aux mêmes critères)
  let i = 0;
  while (chemin[i]?.lit === 'execute' || i > 0) {
    if (chemin[i]?.lit === 'execute') { i++; }
    let fini = true;
    while (i < chemin.length) {
      const l = chemin[i].lit;
      if (l === 'run') { i++; fini = false; break; }
      if (EXECUTE_JAVA_SEUL.has(l)) noter(inc(`execute ${l} absent de Bedrock`));
      if ((l === 'if' || l === 'unless') && !SI_BEDROCK.has(chemin[i + 1]?.lit)) noter(inc(`execute ${l} ${chemin[i + 1]?.lit} absent de Bedrock`));
      if (l === 'positioned' && chemin[i + 1]?.lit === 'over') noter(inc('execute positioned over absent de Bedrock'));
      i++;
      while (i < chemin.length && chemin[i].lit === undefined) { noter(argumentJava(annoter(chemin[i]), 'execute')); i++; }
    }
    if (fini) return pire;
    if (chemin[i]?.lit !== 'execute') break;
  }
  const cmd = chemin.slice(i), r0 = cmd[0].lit, rB = RENOMMEES_J2B[r0] || r0;
  if (SYSTEMES_DIFFERENTS.has(r0)) { noter(inc(`${r0} : système différent`)); return pire; }
  if (!commandesBedrock().has(rB)) { noter(inc(`${r0} absent de Bedrock`)); return pire; }
  noter(racineJava(r0, cmd));
  for (const e of cmd) if (e.lit === undefined) noter(argumentJava(annoter(e), r0));
  return pire;
}
// registre visé par un argument `resource*` : relu dans l'arbre (nom d'argument → propriétés)
let _reg = null;
function annoter(e) {
  if (!/^minecraft:resource/.test(e.parser)) return e;
  if (!_reg) { _reg = new Map(); const voir = (n) => { for (const [k, c] of Object.entries(n.children || {})) { if (c.properties?.registry) { const l = _reg.get(`${k}|${c.parser}`); _reg.set(`${k}|${c.parser}`, l && l !== c.properties.registry ? 'plusieurs' : c.properties.registry); } voir(c); } }; voir(arbreJava()); }
  return { ...e, registre: _reg.get(`${e.arg}|${e.parser}`) };
}
/** Règles propres à une commande racine Java (sous-commandes), prouvées au serveur officiel ou par son aide. */
function racineJava(r0, cmd) {
  const lits = cmd.filter((e) => e.lit !== undefined).map((e) => e.lit);
  // objectif « trigger » : n'existe pas en Bedrock (ni critère, ni `scoreboard players enable`, ni `/trigger`)
  if (r0 === 'scoreboard') { if (lits[1] === 'players' && lits[2] === 'enable') return inc('objectif trigger absent de Bedrock'); return formeBedrock(lits.slice(0, 3)) ? ok : inc(`scoreboard ${lits.slice(1, 3).join(' ')} absent de Bedrock`); }
  if (r0 === 'time') return formeBedrock(lits.slice(0, 2)) ? ok : ind(`time ${lits[1]}`);
  // `xp` Bedrock AJOUTE (points ou niveaux) ; fixer un total ou lire la valeur demande plusieurs commandes ou n'existe pas
  if ((r0 === 'experience' || r0 === 'xp') && (lits[1] === 'set' || lits[1] === 'query')) return ind('`xp` Bedrock ajoute seulement');
  // `item` → `replaceitem` : seul le remplacement par un objet a son équivalent ; modificateurs d'objet (aucun en Bedrock) et copie : non
  if (r0 === 'item') return lits[1] === 'modify' ? inc('modificateur d’objet') : lits.includes('from') ? ind('copie depuis un autre emplacement') : lits[1] !== 'replace' ? ind(`item ${lits[1]}`) : ok;
  if (r0 === 'loot' && lits.includes('fish')) return inc('loot … fish absent de Bedrock');
  if (r0 === 'gamerule') { const g = lits[1] || String(cmd[1]?.texte || ''); return GAMERULE_J2B[g.replace(/^minecraft:/, '')] ? ok : ind(`règle de jeu ${g}`); }
  // noms différents d'une édition à l'autre, tables non établies
  if (['place', 'playsound', 'stopsound', 'particle', 'recipe', 'locate', 'fillbiome', 'damage'].includes(r0)) return ind(`${r0} : noms propres à chaque édition`);
  return ok;
}

function analyserBedrock(mots) {
  const inv = Object.fromEntries(Object.entries(RENOMMEES_J2B).map(([a, b]) => [b, a])); let reste = mots, pire = null;
  const noter = (v) => { if (v && (!pire || (v.etat === 'incompatible' && pire.etat !== 'incompatible'))) pire = v; };
  while (reste[0] === 'execute') {
    // forme actuelle seulement : l'ancienne (`execute @a ~ ~ ~ say`) change d'origine ET de position, équivalence non établie
    if (!/^(align|anchored|as|at|facing|if|unless|in|positioned|rotated|run)$/.test(reste[1] || '')) return nonVerifiee('forme ancienne d’execute');
    // R115-14 : chaîne suivie sous-commande par sous-commande, avec ses arguments obligatoires (avant : `execute as`, `execute positioned 0 0`
    // passaient — seuls les mots commençant par @ étaient regardés)
    const c = chaineExecute(reste); if (!c) return invalide('execute : sous-commande incomplète ou hors des formes officielles Bedrock');
    for (const m of c.args) { if (m.startsWith('@')) noter(selecteur('bedrock', m)); else if (/[{[]/.test(m)) noter(ind('état de bloc sans équivalent établi')); }
    if (c.nonVerifie) noter(nonVerifiee(`execute : ${c.nonVerifie}`));
    if (!c.suite) return pire;
    reste = c.suite;
  }
  const r0 = reste[0];
  if (SYSTEMES_DIFFERENTS.has(r0)) { noter(inc(`${r0} : système différent`)); return pire; }
  if (!commandesJava().has(inv[r0] || r0)) { noter(inc(`${r0} absent de Java`)); return pire; }
  // Mission 13/12 (F07) : la forme SOURCE d'abord — elle doit suivre une forme officielle (mots fixes compris), sinon commande invalide à la
  // source : indéterminée (ni transposable, ni perte évitable).
  const forme = formeComplete(r0, reste);
  if (!forme) { noter(invalide('commande source incomplète ou hors des formes officielles Bedrock (aide du serveur)')); return pire; }
  if (forme !== true) noter(nonVerifiee(`argument « ${forme} » : syntaxe non vérifiée`));
  noter(racineBedrock(r0, reste.slice(1)));
  const libre = Object.hasOwn(TEXTE_LIBRE, r0) ? TEXTE_LIBRE[r0] + 1 : Infinity;
  for (const m of reste.slice(1, libre)) {
    if (m.startsWith('@')) noter(selecteur('bedrock', m));
    else if (/^(tellraw|titleraw)$/.test(r0) && /^[{[]/.test(m)) noter(texteRiche(m));
    else if (/[{[]/.test(m)) noter(ind('état de bloc, composant ou NBT sans équivalent établi'));
  }
  const pos = { give: ['item', 2], clear: ['item', 2], summon: ['entity', 1], setblock: ['block', 4], fill: ['block', 7] }[r0];
  if (pos && reste[pos[1]]) noter(identite(pos[0], 'bedrock', reste[pos[1]]));
  return pire;
}
/**
 * La commande suit-elle UNE forme officielle Bedrock (aide du serveur) ? Mission 13/12 (F07) : avant, seul le nombre minimal d'arguments de
 * TOUTES les formes était comparé — `gamerule` (forme sans argument) rendait complète toute commande `gamerule x`, et un mot fixe faux
 * (`time sett 5`) passait. Ici : arguments obligatoires présents, mots fixes (et listes `a|b`) identiques à leur place, pas plus de mots que
 * la forme n'en accepte (sauf un dernier argument de texte libre).
 */
function formeComplete(r0, mots) {
  const f = aideBedrock().filter((l) => l.split(' ')[0] === r0); if (!f.length) return false; // sans forme officielle : non établie
  const args = mots.slice(1); let douteux = null;
  // R115-14 : les arguments sont lus selon leur TYPE (entier 32 bits, cible, coordonnées, booléen, énumération fermée) — une forme suivie mais dont un
  // argument n'est pas vérifiable rend le nom de ce type, jamais « valide ».
  for (const l of f) { const v = suivreForme(l.slice(r0.length), args); if (v === true) return true; if (v) douteux ||= v; }
  return douteux || false;
}
/** Suit une forme officielle : true (valide), nom d'un type non vérifié, ou false. `rendre` : { i } reçoit le nombre de mots consommés (chaîne execute). */
function suivreForme(forme, args, rendre = null) {
  const parts = [...forme.matchAll(/<[^>]*>L?|\[[^\]]*\]|\S+/g)].map((m) => m[0]); let i = 0, libre = false, doute = null;
  for (const p of parts) {
    const opt = p.startsWith('['), corps = p.replace(/^[<[]|[>\]]L?$/g, ''), type = corps.includes(':') ? corps.slice(corps.indexOf(':') + 1).trim() : null;
    if (type && /^ExecuteChainedOption/.test(type)) { if (rendre) { rendre.i = i; rendre.optionnel = opt; } return doute || true; }
    if (i >= args.length) { if (opt) break; return false; }
    if (!type) { if (!corps.split('|').includes(args[i])) { if (opt) continue; return false; } i++; continue; }
    const largeur = type === 'x y z' ? 3 : type === 'x z' ? 2 : 1, texte = /^(message|text|json|command|string\.\.\.)$/.test(type) || type.endsWith('...');
    const mots = texte ? args.slice(i) : args.slice(i, i + largeur); if (mots.length < largeur) return false;
    const suffixe = p.endsWith('>L') ? mots.map((m) => (/^-?\d+L$/i.test(m) ? m.slice(0, -1) : '?')) : mots;
    const v = validerBedrock(type, suffixe, argumentsSelecteur(mots[0]), connusBedrock());
    if (v === false) { if (opt) continue; return false; }
    if (v === null) doute ||= type; if (texte) { libre = true; i = args.length; break; } i += largeur;
  }
  return i >= args.length || libre ? doute || true : false;
}
/** Une chaîne `execute` actuelle : { args, suite (commande après run) | null, nonVerifie } ou null si elle ne suit aucune forme officielle. */
function chaineExecute(mots) {
  const formes = aideBedrock().filter((l) => /^execute </.test(l) === false && /^execute /.test(l) || /^execute <subcommand: Option_If_Unless>/.test(l)).map((l) => l.slice('execute '.length));
  let reste = mots.slice(1), nonVerifie = null, condition = false; const args = [];
  while (reste.length) {
    if (reste[0] === 'run') return reste.length > 1 ? { args, suite: reste.slice(1), nonVerifie } : null;
    let pris = null;
    for (const f of formes) {
      const si = f.startsWith('<subcommand: Option_If_Unless>'); if (si ? !/^(if|unless)$/.test(reste[0]) : f.split(' ')[0] !== reste[0]) continue;
      const c = {}; const v = suivreForme(si ? f.slice('<subcommand: Option_If_Unless>'.length) : f.slice(reste[0].length), reste.slice(1), c); if (!v || c.i === undefined) continue;
      // la forme la plus longue qui convient (états de bloc, donnée)
      if (!pris || c.i > pris.n || (c.i === pris.n && v === true && pris.v !== true)) pris = { n: c.i, v, si };
    }
    if (!pris) return null;
    args.push(...reste.slice(1, 1 + pris.n)); if (pris.v !== true) nonVerifie ||= pris.v; condition = pris.si; reste = reste.slice(1 + pris.n);
  }
  return condition ? { args, suite: null, nonVerifie } : null; // sans `run`, seule une condition finale se suffit
}
// Noms établis par les tables du benchmark (registre Bedrock, numéros d'effets, enchantements) — pour reconnaître un nom, jamais pour le refuser.
let _connus = null;
const connusBedrock = () => (_connus ||= (() => { const reg = bedrockRegistry(), nu = (s) => new Set([...s].map((x) => x.replace(/^minecraft:/, ''))); const eff = JSON.parse(lire('../reference/bedrock-effect-ids.v1.json'));
  const regles = [...Object.keys(GAMERULE_B2J), ...GAMERULE_BEDROCK_ONLY].map((x) => x.toLowerCase());
  return { Item: nu(new Set([...reg.items, ...reg.blocks])), Block: nu(reg.blocks), EntityType: nu(reg.entities), Effect: new Set(Object.keys(eff.ids)), Enchant: new Set(ENCHANT_BEDROCK), BoolGameRule: new Set(regles), IntGameRule: new Set(regles) }; })());
/**
 * Mission 13/12 (K06, L03) — règles propres à une commande racine BEDROCK : son équivalence Java est établie argument par argument, ou elle
 * ne l'est pas (indéterminée), ou elle est démontrée absente (incompatible). Avant, toute commande Bedrock existant aussi en Java était
 * « transposable » par défaut (règles de jeu propres à Bedrock comprises).
 */
const EQUIVALENTES_B2J = new Set(['say', 'tell', 'msg', 'w', 'me', 'tellraw', 'give', 'clear', 'summon', 'setblock', 'fill', 'clone', 'tp', 'teleport', 'kill', 'effect', 'enchant', 'gamemode', 'difficulty', 'weather', 'time', 'xp', 'scoreboard', 'tag', 'gamerule', 'spawnpoint', 'setworldspawn', 'title', 'titleraw', 'replaceitem', 'execute', 'list', 'seed', 'stop', 'kick', 'op', 'deop', 'help']);
function racineBedrock(r0, a) {
  if (r0 === 'gamerule') {
    const g = String(a[0] || '').toLowerCase();
    if (!g) return null; // forme de consultation (liste) : sans effet sur le monde
    if (GAMERULE_BEDROCK_ONLY.includes(g)) return inc(`règle de jeu ${g} propre à Bedrock`);
    return GAMERULE_B2J[g] ? null : ind(`règle de jeu ${g} : porteur Java non établi`);
  }
  if (r0 === 'scoreboard' && a[0] === 'players' && ['random', 'test'].includes(a[1])) return inc(`scoreboard players ${a[1]} absent de Java`);
  if (r0 === 'title' || r0 === 'titleraw') return ['clear', 'reset', 'title', 'subtitle', 'actionbar', 'times'].includes(a[1]) ? null : ind(`${r0} ${a[1] ?? ''}`);
  if (!EQUIVALENTES_B2J.has(r0)) return ind(`${r0} : équivalence Java non établie argument par argument`);
  return null;
}

/**
 * Contre-audit r114 (A18.1), rapport F/G (F14) — { etat: 'transposable' | 'incompatible' | 'indetermine', raison } : « transposable » = une
 * écriture équivalente existe et se construit argument par argument ; « incompatible » = commande, sous-commande ou donnée absente de
 * l'autre édition ; « indéterminé » = source incomplète, ou au moins un argument sans équivalence établie. Les commandes lancées par
 * `execute … run` suivent les mêmes critères que les autres. Une suppression ou un refus n'est une perte évitable que pour une
 * commande TRANSPOSABLE.
 */
// R115-14 — `syntaxe` de la source, dite à part : 'valide' | 'invalide' | 'non-verifiee'. Une commande invalide ou non vérifiée n'est jamais
// « transposable » ; une commande valide ne l'est pas pour autant (la transposabilité est une autre question).
export function analyserCommande(srcEd, texte) {
  let mots = decouper(normCmd(texte)); if (!mots.length) return ind('commande vide');
  if (srcEd === 'bedrock') mots = mots.flatMap((m) => (/^([~^]-?[\d.]*){2,3}$/.test(m) ? m.match(/[~^]-?[\d.]*/g) : [m])); // coordonnées collées (`~~1~`)
  const v = (srcEd === 'java' ? analyserJava(mots) : analyserBedrock(mots)) || { etat: 'transposable', raison: null };
  return { syntaxe: 'valide', ...v };
}
export const transposabilite = (srcEd, texte) => analyserCommande(srcEd, texte).etat;
export const commandeAEquivalent = (srcEd, texte) => transposabilite(srcEd, texte) === 'transposable';
