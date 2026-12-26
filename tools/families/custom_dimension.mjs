// Family "custom_dimension": chunks of a Java datapack dimension (J01 mccb26:states).
// Bedrock has no data-driven dimension: direct = NOT_APPLICABLE by definition; the round
// trip must bring every chunk back. docs/fixture-rules.md §3.7
import { collecteur, modeExhaustif } from '../lib/preuve.mjs';
import crypto from 'node:crypto';
import { r, notEvaluated, PASS, PARTIAL, FAIL, NOT_APPLICABLE, REASON } from '../lib/status.mjs';
import { javaStateKey } from '../lib/registry.mjs';
import { AIR_LIKE } from '../lib/identity.mjs'; // (R128-50)
import { biomesSection } from '../lib/java/world.mjs';
import { categorieJava } from '../lib/statut-chunk.mjs';
import { openSource } from '../lib/open.mjs';
import { jugerTicksRetour, jugerGeneration, ticksProgrammes, ticksUtiles, grille } from './terrain.mjs';
import { estFeuille, pourrit } from '../lib/feuilles.mjs'; // (R128-74)
import { generateur } from './world.mjs';
import { DERIVED_JAVA_IDENTITY, DERIVED_JAVA_PROPERTIES } from './block.mjs';

const VANILLA = new Set(['minecraft:overworld', 'minecraft:the_nether', 'minecraft:the_end']);

/** Per-section content fingerprint of a chunk: Map<sectionY, {hash, states:Array(4096)}> */
function chunkContent(world, tag) {
  const out = new Map();
  for (const [y, s] of world.sections(tag)) {
    if (s.invalide) { out.set(y, { hash: `section refusée par le jeu : ${s.invalide}`, states: [] }); continue; } // audit r114 (C16)
    const keys = s.palette.map((p) => javaStateKey(p.name, p.props));
    const arr = new Array(4096);
    for (let i = 0; i < 4096; i++) arr[i] = keys[s.idx ? s.idx[i] : 0];
    if (arr.every((k) => k === 'minecraft:air')) continue;
    out.set(y, { hash: crypto.createHash('sha1').update(arr.join('|')).digest('hex'), states: arr });
  }
  return out;
}

// Audit r114 (C10) : la famille ne jugeait que les sections NON-AIR. S'y ajoutent, au retour (l'aller reste non applicable :
// Bedrock n'a pas de dimension de pack de données) :
//  • biomes de chaque section (empreinte des 64 cellules) — aspect `biomes` ;
//  • les chunks SANS bloc (sujets eux aussi : ils doivent revenir vides, avec leurs biomes) ;
//  • un sujet par dimension, `hors_source` : aucun chunk à blocs que la source n'a pas.
// La définition de la dimension (générateur, type) est jugée par `world.generator` ; son pack par `world java_only:datapack_files` ;
// ses entités, blocs-entités et objets par leurs familles (toutes dimensions).
// R122d-A4 : deux clés d'état Java (javaStateKey) équivalentes au retour selon la règle du terrain (terrain.mjs : `derive`, CLES_DERIVEES_RETOUR_JAVA, `age`).
const etatJ = (k) => { const m = /^([^[]+)(?:\[(.*)\])?$/.exec(String(k)); return { n: m[1], p: m[2] ? Object.fromEntries(m[2].split(',').map((kv) => kv.split('='))) : {} }; };
const derivees = (n) => DERIVED_JAVA_PROPERTIES.filter(([re]) => re.test(n)).flatMap(([, p]) => p);
export function memeEtatAuRetour(ka, kb) {
  if (ka === kb) return true;
  if (AIR_LIKE.has(etatJ(ka).n) && AIR_LIKE.has(etatJ(kb).n)) return true; // (R128-50) comme le terrain : aucun air ne se distingue pour le joueur
  const a = etatJ(ka), b = etatJ(kb), der = derivees(a.n);
  if (a.n === b.n && estFeuille(a.n) && pourrit(a.p) === pourrit(b.p)) der.push('distance'); // (R128-74) même devenir
  if (a.n === b.n) return [...new Set([...Object.keys(a.p), ...Object.keys(b.p)])].every((k) => der.includes(k) || a.p[k] === b.p[k]);
  if (!DERIVED_JAVA_IDENTITY.some(([x, y]) => (a.n === x && b.n === y) || (a.n === y && b.n === x))) return false;
  return Object.keys(a.p).every((k) => b.p[k] === undefined || k === 'age' || der.includes(k) || a.p[k] === b.p[k]);
}
/** (R128-50) Cellules différentes d'une section : leur nombre ; chacune va au collecteur `ex` (coordonnées dans la section). */
const cellules = (y, sa, sb, ex) => { let n = 0; for (let i = 0; i < 4096; i++) { const a = sa?.[i] ?? 'minecraft:air', b = sb?.[i] ?? 'minecraft:air'; if (!memeEtatAuRetour(a, b)) { n++; ex.add(`section ${y} : ${i & 15},${i >> 8},${(i >> 4) & 15} ${a} -> ${b}`); } } return n; };
export function memeSectionAuRetour(sa, sb) {
  for (let i = 0; i < 4096; i++) if (!memeEtatAuRetour(sa[i], sb ? sb[i] : 'minecraft:air')) return false;
  return true;
}
const BIOME_DEFAUT = crypto.createHash('sha1').update(Array(64).fill('minecraft:plains').join('|')).digest('hex');
function biomesChunk(tag) {
  const out = {};
  const root = tag?.value?.Level?.value || tag?.value || {};
  for (const sec of root.sections?.value?.value || []) {
    const b = sec.biomes?.value; if (!b) continue;
    // Contre-audit r114 (A24) : indice hors palette = biome INCONNU (marqué, jamais haché comme une valeur) ; R116 (U03) : indices manquants ou de
    // longueur fausse aussi — jamais complétés par des zéros
    const { vals, invalide } = biomesSection(b);
    out[Number(sec.Y?.value)] = invalide ? `illisible:${invalide}` : crypto.createHash('sha1').update(vals.join('|')).digest('hex');
  }
  return out;
}
export async function enumerate(ctx) {
  if (ctx.source.edition !== 'java') return [];
  const w = ctx.source.world;
  const out = [];
  for (const d of w.dimensions().filter((x) => !VANILLA.has(x.id))) {
    for await (const { cx, cz, tag } of w.chunks(d.id)) {
      const c = chunkContent(w, tag);
      const invalide = [...c.values()].find((v) => !v.states.length);
      if (invalide) throw new Error(`source ${d.id} chunk ${cx},${cz} : ${invalide.hash}`);
      const bio = biomesChunk(tag);
      if (Object.values(bio).some((h) => String(h).startsWith('illisible:'))) throw new Error(`source ${d.id} chunk ${cx},${cz} : biomes illisibles`);
      // Contre-audit r114 (A15) : même politique que le terrain pour un chunk pas fini de générer (règles 38 / 81) — son contenu
      // naturel n'est pas défini ; jugé au retour seulement s'il est fini ou définitif.
      const cat = await categorieJava(w, d.id, cx, cz, tag);
      const rt = cat.categorie === 'fini' || cat.categorie === 'definitif' ? 'EQUAL' : 'NE:natural-content-in-incomplete-chunk';
      // Mission 13/12 (M02, M03) : mises à jour programmées et statut de génération, mêmes règles que le terrain des dimensions du jeu
      const NA = 'NA:bedrock-has-no-custom-dimension', definitif = cat.categorie === 'fini' || cat.categorie === 'definitif';
      if (ticksProgrammes('java', { tag }).illisible) throw new Error(`source ${d.id} chunk ${cx},${cz} : mises à jour programmées illisibles`);
      out.push({ family: 'custom_dimension', locator: { dim: d.id, chunk: [cx, cz] },
        expected: { sections: Object.fromEntries([...c].map(([y, v]) => [y, v.hash])), non_air_sections: c.size, biomes: bio },
        aspects: { blocks: { direct: NA, roundtrip: rt }, biomes: { direct: NA, roundtrip: rt },
          ...(definitif ? { ticks: { direct: NA, roundtrip: 'EQUAL_ALL' }, generation: { direct: NA, roundtrip: cat.categorie === 'fini' ? 'FINISHED' : `SAME_STATUS:${cat.statut}` } } : {}) } });
    }
    // R116 (lot A, U04) : chunk de la source présent mais non décodé — un sujet NON JUGÉ, compté (avant : aucun sujet, le chunk disparaissait de
    // l'univers ; même contrat que le terrain des dimensions du jeu)
    for (const c of w.chunksIllisibles?.(d.id) || []) { const NE = { direct: 'NE:source-chunk-unreadable', roundtrip: 'NE:source-chunk-unreadable' }; out.push({ family: 'custom_dimension', locator: { dim: d.id, chunk: [c.cx, c.cz] }, expected: { illisible: true }, aspects: { blocks: NE, biomes: NE } }); }
    out.push({ family: 'custom_dimension', locator: { dim: d.id, hors_source: true }, expected: {}, aspects: { hors_source: { direct: 'NA:bedrock-has-no-custom-dimension', roundtrip: 'NONE_ADDED' } } });
  }
  // Contre-audit r114 (A15) : dimension ENTIÈREMENT AJOUTÉE par la sortie (déclarée ou sur disque, absente de la source), au retour.
  out.push({ family: 'custom_dimension', locator: { dimensions_ajoutees: true }, expected: { dims: w.dimensions().filter((x) => !VANILLA.has(x.id)).map((x) => x.id).sort() }, aspects: { dimensions_ajoutees: { direct: 'NA:bedrock-has-no-custom-dimension', roundtrip: 'NONE_ADDED' } } });
  return out;
}
export async function prepare(ctx, subjects = []) {
  ctx._cdSource = new Map(); // dimension → chunks de la source (sujets)
  for (const s of subjects) if (s.locator.chunk) { if (!ctx._cdSource.has(s.locator.dim)) ctx._cdSource.set(s.locator.dim, new Set()); ctx._cdSource.get(s.locator.dim).add(s.locator.chunk.join(',')); }
  // Mission 13/12 (F05) : chunks de la SOURCE présents mais non décodés — un chunk de la sortie à cet endroit n'est pas un ajout certain
  ctx._cdSourceIllisibles = new Map();
  for (const s of subjects) if (s.locator.chunk && s.expected?.illisible) { if (!ctx._cdSourceIllisibles.has(s.locator.dim)) ctx._cdSourceIllisibles.set(s.locator.dim, new Set()); ctx._cdSourceIllisibles.get(s.locator.dim).add(s.locator.chunk.join(',')); } // (R116 U04)
  // monde source rouvert une fois (ticks et statut des chunks, dimensions déclarées, chunks illisibles)
  if (!ctx._cdSourceWorld && ctx.worldId && ctx.roundtrip?.world && subjects.length) ctx._cdSourceWorld = (ctx._terrainSource || await openSource(ctx.worldId)).world; // source déjà ouverte par le terrain
  if (ctx._cdSourceWorld && subjects.some((s) => s.locator.hors_source) && ctx.roundtrip?.world) {
    const w = ctx._cdSourceWorld;
    for (const s of subjects) if (s.locator.hors_source && w.dimension?.(s.locator.dim) && w.parcourir) { await w.parcourir(s.locator.dim); const e = ctx._cdSourceIllisibles.get(s.locator.dim) || new Set(); for (const c of w.chunksIllisibles(s.locator.dim)) e.add(`${c.cx},${c.cz}`); ctx._cdSourceIllisibles.set(s.locator.dim, e); }
  }
}

export async function evaluate(subject, ctx) {
  const rt = ctx.roundtrip;
  const dr0 = !ctx.direct.world ? r(FAIL, 'custom_dimension.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN }) : r(NOT_APPLICABLE, 'custom_dimension.bedrock-has-no-custom-dimension');
  if (subject.locator.dimensions_ajoutees) {
    let v;
    if (!rt) v = notEvaluated(REASON.NO_ROUNDTRIP);
    else if (!rt.world) v = r(FAIL, 'custom_dimension.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
    else {
      // Mission 13/12 (M09) : UNION des dimensions DÉCLARÉES (`world_gen_settings`) et enregistrées sur le disque, des deux côtés — une
      // dimension déclarée sans aucun chunk existe pour le jeu (avant : ignorée jusqu'à la création d'une région).
      // R116 (lot A, U01) : déclarations ILLISIBLES = ensemble inconnu, jamais vide (avant : `.dims` seul, et une exception donnait `{}` — source illisible
      // → ajout « certain » ; sortie illisible → « rien d'ajouté »). Seules les dimensions SUR DISQUE restent connues de ce côté.
      const declarees = async (w) => { try { const g = await generateur('java', w); return { ids: Object.keys(g.dims || {}), illisible: !!g.illisible }; } catch { return { ids: [], illisible: true }; } };
      const src = ctx._cdSourceWorld || null, dS = src ? await declarees(src) : { ids: [], illisible: false }, dT = await declarees(rt.world);
      const att = new Set([...(subject.expected.dims || []), ...dS.ids]), surDisqueT = new Set(rt.world.dimensions().map((x) => x.id));
      const plus = [...new Set([...surDisqueT, ...dT.ids])].filter((x) => !VANILLA.has(x) && !att.has(x));
      // source illisible : une dimension de la sortie peut être l'une de celles que la source déclare sans qu'on les lise — rien n'est certain
      const certains = dS.illisible ? [] : plus, inconnus = dS.illisible ? plus.length : 0, cotes = [...(dS.illisible ? ['source'] : []), ...(dT.illisible ? ['sortie'] : [])];
      const nj = cotes.length ? { not_judged: Math.max(1, inconnus), declarations_illisibles: cotes } : {};
      v = certains.length ? r(FAIL, 'custom_dimension.dimensions_ajoutees.roundtrip', { dimensions: certains, ...nj }) : cotes.length ? notEvaluated('dimension-declarations-unreadable', { ...nj, ...(inconnus ? { dimensions_non_jugees: plus } : {}) }) : r(PASS, 'custom_dimension.dimensions_ajoutees.roundtrip');
    }
    return { dimensions_ajoutees: { direct: dr0, roundtrip: v } };
  }
  if (subject.locator.hors_source) {
    let v;
    if (!rt) v = notEvaluated(REASON.NO_ROUNDTRIP);
    else if (!rt.world) v = r(FAIL, 'custom_dimension.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
    else {
      const connus = ctx._cdSource?.get(subject.locator.dim) || new Set(), srcIll = ctx._cdSourceIllisibles?.get(subject.locator.dim) || new Set(); let n = 0, inconnus = 0; const ex = collecteur(5); // (R117) extrait attesté / empreinté
      if (rt.world.dimension(subject.locator.dim)) {
        for await (const { cx, cz, tag } of rt.world.chunks(subject.locator.dim)) { const k = `${cx},${cz}`; if (connus.has(k)) continue; const c = chunkContent(rt.world, tag); if (!c.size) continue; if (srcIll.has(k)) { inconnus++; continue; } n++; ex.add(k); }
        // (F05) chunk de la sortie non décodé hors des chunks de la source : contenu inconnu (ni ajout certain, ni absence d'ajout)
        inconnus += rt.world.chunksIllisibles(subject.locator.dim).filter((c) => !connus.has(`${c.cx},${c.cz}`)).length;
      }
      const nj = inconnus ? { not_judged: inconnus, chunks_illisibles: inconnus } : {};
      v = n ? r(FAIL, 'custom_dimension.hors_source.roundtrip', { chunks: n, sample: [...ex], ...ex.attestation(), ...nj }) : inconnus ? notEvaluated('target-or-source-chunk-unreadable', nj) : r(PASS, 'custom_dimension.hors_source.roundtrip');
    }
    return { hors_source: { direct: dr0, roundtrip: v } };
  }
  let rr, rb = null;
  if (String(subject.aspects.blocks?.roundtrip || '').startsWith('NE:')) { const ne = notEvaluated(subject.aspects.blocks.roundtrip.slice(3)); return { blocks: { direct: dr0, roundtrip: ne }, ...(subject.aspects.biomes ? { biomes: { direct: dr0, roundtrip: ne } } : {}) }; }
  if (!rt) rr = notEvaluated(REASON.NO_ROUNDTRIP);
  else if (!rt.world) rr = r(FAIL, 'custom_dimension.world-opens', { observed: REASON.WORLD_DOES_NOT_OPEN });
  else {
    const tag = await rt.world.chunk(subject.locator.dim, ...subject.locator.chunk);
    if (!tag && rt.world.chunkIllisible?.(subject.locator.dim, ...subject.locator.chunk)) { rr = notEvaluated('target-chunk-unreadable'); rb = rr; } // (F05) illisible ≠ absent
    else if (!tag) {
      // (R128-93) chunk perdu : combien de blocs (hors air) et de cellules de biome (64 par section)
      const tagS = await ctx._cdSourceWorld?.chunk(subject.locator.dim, ...subject.locator.chunk), n = tagS ? [...chunkContent(ctx._cdSourceWorld, tagS).values()].reduce((a, x) => a + x.states.filter((k) => !AIR_LIKE.has(etatJ(k).n)).length, 0) : undefined;
      rr = r(FAIL, 'custom_dimension.blocks.roundtrip', { observed: 'chunk-missing', ...(n === undefined ? {} : { wrong: n }) }); rb = r(FAIL, 'custom_dimension.biomes.roundtrip', { observed: 'chunk-missing', wrong: 64 * Object.keys(subject.expected.biomes || {}).length });
    }
    else {
      if (subject.aspects.biomes) {
        // Rapport F/G (G19) : TOUTES les sections des deux côtés (avant : celles de la source seulement — une section de biomes ajoutée
        // passait). Section absente = `plains` partout : c'est ce que le jeu crée au chargement (PalettedContainerFactory, jar 26.3 ; audit
        // O6) — l'initialisation du jeu n'est pas un ajout, un autre biome en est un.
        const eb = subject.expected.biomes || {}, gb = biomesChunk(tag);
        const ys = [...new Set([...Object.keys(eb), ...Object.keys(gb)])]; const ill = ys.filter((y) => String(gb[y] ?? '').startsWith('illisible:'));
        const diff = ys.filter((y) => !ill.includes(y) && (gb[y] ?? BIOME_DEFAUT) !== (eb[y] ?? BIOME_DEFAUT)), plus = diff.filter((y) => !(y in eb));
        const np = { judged: ys.length - ill.length, ...(ill.length ? { not_judged: ill.length } : {}) };
        rb = diff.length ? r(diff.length < ys.length ? PARTIAL : FAIL, 'custom_dimension.biomes.roundtrip', { differing_sections: diff.length, sections: ys.length, ...(plus.length ? { sections_ajoutees: plus.length } : {}), ...(modeExhaustif() ? { sections_differentes: diff.map((y) => ({ y: Number(y), attendu: eb[y] ?? null, observe: gb[y] ?? null })) } : {}), ...np }) : ill.length ? notEvaluated('target-biome-section-unreadable', np) : r(PASS, 'custom_dimension.biomes.roundtrip', np);
      }
      const got = chunkContent(rt.world, tag);
      const exp = subject.expected.sections;
      let bad = Object.keys(exp).filter((y) => got.get(Number(y))?.hash !== exp[y]);
      // R122d-A4 (audit n° 7) : mêmes exceptions que le terrain au retour Java (dimension de datapack = même gravité que l'Overworld) — états
      // transitoires (CLES_DERIVEES_RETOUR_JAVA), tête ↔ corps d'une plante qui pousse ; une section dont les seuls écarts sont ceux-là est conforme.
      // Comparaison cellule par cellule avec la source rouverte (empreinte vérifiée contre le registre) ; sans source : empreinte seule, comme avant.
      let srcC = null;
      if (bad.length && ctx._cdSourceWorld) {
        const tagS = await ctx._cdSourceWorld.chunk(subject.locator.dim, ...subject.locator.chunk);
        srcC = tagS ? chunkContent(ctx._cdSourceWorld, tagS) : null;
        if (srcC) bad = bad.filter((y) => { const a = srcC.get(Number(y)); return !(a && a.hash === exp[y] && memeSectionAuRetour(a.states, got.get(Number(y))?.states)); });
      }
      const extra = [...got.keys()].filter((y) => !(String(y) in exp) && !(got.get(y).states.length && got.get(y).states.every((k) => AIR_LIKE.has(etatJ(k).n))));
      const exC = collecteur(5), nC = srcC ? bad.reduce((s, y) => s + cellules(y, srcC.get(Number(y))?.states, got.get(Number(y))?.states, exC), 0) : 0;
      rr = !bad.length && !extra.length ? r(PASS, 'custom_dimension.blocks.roundtrip')
        : r(bad.length + extra.length < Math.max(1, Object.keys(exp).length) ? PARTIAL : FAIL, 'custom_dimension.blocks.roundtrip', { differing_sections: bad.length + extra.length, sections: Object.keys(exp).length, ...(extra.length ? { sections_ajoutees: extra.length } : {}), ...(nC ? { cellules_differentes: nC, sample: [...exC], ...exC.attestation() } : {}),
          // R118 (R115-17) : mode banc — chaque section différente avec son contenu attendu et observé (avant : compteur seul, sections remplacées ou déplacées = même preuve)
          ...(modeExhaustif() ? { sections_differentes: [...bad.map((y) => ({ y: Number(y), attendu: exp[y], observe: got.get(Number(y))?.hash ?? null })), ...extra.map((y) => ({ y: Number(y), attendu: null, observe: got.get(y)?.hash ?? null }))] } : {}) });
    }
  }
  const res = { blocks: { direct: dr0, roundtrip: rr } };
  if (subject.aspects.biomes) res.biomes = { direct: dr0, roundtrip: rb || rr };
  // (M02, M03) mêmes contrôles que le terrain ; chunk illisible ou absent : comme `blocks`
  if (subject.aspects.ticks || subject.aspects.generation) {
    const tag = rt?.world ? await rt.world.chunk(subject.locator.dim, ...subject.locator.chunk) : null;
    const src = rt?.world ? ctx._cdSourceWorld : null; const tagS = src ? await src.chunk(subject.locator.dim, ...subject.locator.chunk) : null;
    // (R128-75) grille lue seulement si une mise à jour existe : sans les blocs, une mise à jour sans effet ne se reconnaît pas
    const avecBlocs = async (w, t) => (t && ticksProgrammes('java', { tag: t }).length ? (await grille('java', w, subject.locator.dim, ...subject.locator.chunk)) || { tag: t } : { tag: t });
    const gS = await avecBlocs(src, tagS), gT = rt?.edition === 'java' ? await avecBlocs(rt.world, tag) : { tag };
    const ill = !tag && rt?.world?.chunkIllisible?.(subject.locator.dim, ...subject.locator.chunk);
    const un = (a, f2) => (!rt ? notEvaluated(REASON.NO_ROUNDTRIP) : !rt.world ? rr : ill ? notEvaluated('target-chunk-unreadable') : f2());
    if (subject.aspects.ticks) res.ticks = { direct: dr0, roundtrip: un('ticks', () => (!tagS ? notEvaluated('source-chunk-not-reopened') : !tag ? (ticksUtiles('java', gS).length ? r(FAIL, 'custom_dimension.ticks.roundtrip', { observed: 'chunk-missing' }) : notEvaluated('chunk-missing-no-scheduled-tick-in-source')) : jugerTicksRetour('java', gS, rt.edition, gT))) };
    if (subject.aspects.generation) res.generation = { direct: dr0, roundtrip: un('generation', () => jugerGeneration(subject.aspects.generation.roundtrip, rt.edition, tag ? { tag } : null, 'roundtrip')) };
  }
  return res;
}
