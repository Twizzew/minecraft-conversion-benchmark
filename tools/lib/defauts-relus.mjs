// R128-31 — « clé absente ≡ valeur v » pour le jeu, par édition, famille et type : relevé au jeu lui-même (docs/reference/defauts-cle-absente.v1.json :
// serveur Java 26.3, toutes les entités et tous les blocs-entités chargés avec un NBT vide ; serveur officiel 1.26.70.3, mondes relus et réenregistrés).
// Une clé perdue ou ajoutée À CETTE VALEUR n'est pas un écart ; une autre valeur, ou deux valeurs différentes, le restent.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gameReadMap } from './nbt.mjs';
let _t = null; const table = () => (_t ||= JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/defauts-cle-absente.v1.json', import.meta.url)), 'utf8')));
const memo = new Map();
const lire = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
/** Pile ou bloc VIDE (forme lue par le jeu) : pile sans nom, sans quantité ou d'air ; liste qui n'en contient pas d'autre. */
function vide(v) {
  if (!Array.isArray(v)) return false; if (v[0] === 'empty-stack') return true;
  if (v[0] === 'l') return v[1].every(vide);
  if (v[0] !== 'c') return false; const c = v[1], nom = (x) => (x?.[0] === 's' ? x[1] : undefined);
  return nom(c.Name) === '' || nom(c.Name) === 'minecraft:air' || nom(c.name) === 'minecraft:air' || (c.Count?.[0] === 'n' && Number(c.Count[1]) <= 0) || (c.Block?.[0] === 'c' && nom(c.Block[1].name) === 'minecraft:air');
}
/** Valeur lue en l'absence de la clé. (R128-38) null = pas de défaut constant pour ce type : ne retombe PAS sur la ligne générale `*`. */
const defautDe = (edition, famille, id, k) => { const f = table()[edition]?.[famille] || {}; return f[id] && Object.hasOwn(f[id], k) ? f[id][k] : f['*']?.[k]; };
/** (R128-38) Clé que le jeu réécrit quelle que soit la valeur enregistrée, pour ce type (composant permanent de sa définition). */
export const cleImposee = (edition, famille, id, k) => !!table()[edition]?.impose?.[famille]?.[id]?.includes(k);
/** (R128-48) Clés lues par UNE classe Java (jar 26.3, readAdditionalSaveData de Mob, AgeableMob, Animal) ; le serveur en réécrit toujours le témoin : un type relevé sans lui n'est pas de cette classe et ne lit pas ces clés. */
const PAR_CLASSE = [[/^(CanPickUpLoot|LeftHanded|PersistenceRequired|drop_chances|NoAI|DeathLootTable|DeathLootTableSeed)$/, ['PersistenceRequired']], [/^(ForcedAge|AgeLocked)$/, ['ForcedAge', 'InLove']], [/^(InLove|LoveCause)$/, ['InLove']]];
export function jamaisLue(id, k) {
  const f = table().java.entity, g = PAR_CLASSE.find(([re]) => re.test(k)); if (!g || !Object.hasOwn(f, id)) return false;
  return !g[1].some((t) => Object.hasOwn(f[id], t));
}
/** Valeur `v` (texte de gameReadMap) = ce que le jeu lit quand la clé `k` manque ? */
export function estDefautRelu(edition, famille, id, k, v) {
  const d = defautDe(edition, famille, id, k); if (d === undefined || d === null || v === undefined) return false;
  if (d === 'VIDE') return vide(lire(v));
  const c = `${edition}|${famille}|${id}|${k}`; if (!memo.has(c)) memo.set(c, gameReadMap({ [k]: d }, { root: null })[k]);
  return memo.get(c) === v || JSON.stringify(sansType(lire(v))) === JSON.stringify(sansType(lire(memo.get(c))));
}
/** Même question pour une valeur SIMPLE lue hors des formes typées (cavalier, abeille en ruche) : scalaire, liste ou composé vide seulement. */
export function estDefautSimple(edition, famille, id, k, v) {
  const d = defautDe(edition, famille, id, k); if (d === undefined || d === null || d === 'VIDE' || v === undefined || v === null) return false;
  if (typeof v === 'object') return JSON.stringify(v) === d && d.length === 2;
  const n = (x) => String(x).replace(/^"|"$/g, '').replace(/^(-?\d+(?:\.\d+)?)[bsLfd]$/, '$1').replace(/\.0+$/, ''); return n(v) === n(d);
}
const sansType = (x) => (Array.isArray(x) && x[0] === 'c' ? ['c', Object.fromEntries(Object.keys(x[1]).sort().map((k) => [k, sansType(x[1][k])]))] : Array.isArray(x) && x[0] === 'l' ? ['l', x[1].map(sansType)] : x);
// Champs d'un texte de panneau Bedrock absents d'un composé PRÉSENT : le jeu les réécrit à ces valeurs (BDS 1.26.70.3, 24 textes sans ces champs)
const TEXTE = { FilteredText: '["s",""]', HideGlowOutline: '["n","0"]', IgnoreLighting: '["n","0"]', PersistFormatting: '["n","0"]', TextOwner: '["s",""]' };
const usureNulle = (x) => { if (x?.[0] !== 'c' || x[1].tag?.[0] !== 'c' || JSON.stringify(x[1].tag[1].Damage) !== '["n","0"]') return x; const { Damage: _, ...reste } = x[1].tag[1], o = { ...x[1] }; if (Object.keys(reste).length) o.tag = ['c', reste]; else delete o.tag; return ['c', o]; }; // règle 39
const spawnVide = (v) => { const x = lire(v); return x?.[0] === 'c' && Object.keys(x[1]).length === 1 && x[1].entity?.[0] === 'c' && !Object.keys(x[1].entity[1]).length; };
const potentielsVides = (v) => { if (v === undefined) return true; const x = lire(v); return x?.[0] === 'l' && x[1].every((p) => p?.[0] === 'c' && spawnVide(JSON.stringify(p[1].data))); };
/**
 * Retire de deux relevés (gameReadMap, modifiés en place) les clés qui ne diffèrent que par l'absence d'une valeur par défaut. `id` : type de l'entité ou du
 * bloc-entité (les deux côtés ont le même).
 */
export function retirerDefautsRelus(es, gs, { edition, famille, id }) {
  const oter = (k) => { delete es[k]; delete gs[k]; };
  if (edition === 'bedrock' && famille === 'block_entity') {
    for (const k of ['FrontText', 'BackText']) { const a = lire(es[k]), b = lire(gs[k]); if (a?.[0] !== 'c' || b?.[0] !== 'c' || es[k] === gs[k]) continue; for (const [c, d] of Object.entries(TEXTE)) if ((a[1][c] === undefined) !== (b[1][c] === undefined) && JSON.stringify(a[1][c] ?? b[1][c]) === d) { delete a[1][c]; delete b[1][c]; } es[k] = JSON.stringify(a); gs[k] = JSON.stringify(b); }
    // coffre SIMPLE des deux côtés (aucun `pairx`) : `pairlead` est effacé par le jeu, quelle que soit sa valeur
    // (R128-40) `forceunpair` : effacé de même au chargement (B03, coffre isolé, source comprise)
    if (id === 'Chest' && es.pairx === undefined && gs.pairx === undefined) { oter('pairlead'); oter('forceunpair'); }
  }
  // Villager / ZombieVillager.readAdditionalSaveData (jar 26.3) : `VillagerData` présent → le drapeau est posé, quelle que soit la clé
  if (edition === 'java' && es.VillagerData !== undefined && gs.VillagerData !== undefined && /^minecraft:(zombie_)?villager$/.test(id)) oter('VillagerDataFinalized');
  // BaseSpawner (jar 26.3) : sans `SpawnData`, le jeu prend une entrée de `SpawnPotentials`, sinon un `SpawnData` neuf = {entity:{}}
  if (edition === 'java' && famille === 'block_entity' && (es.SpawnData === undefined) !== (gs.SpawnData === undefined)) { const [avec, sans] = es.SpawnData === undefined ? [gs, es] : [es, gs]; if (spawnVide(avec.SpawnData) && potentielsVides(sans.SpawnPotentials)) oter('SpawnData'); }
  // Bedrock : `ItemInHand` manquant est réécrit par le jeu d'après `Mainhand` (BDS 1.26.70.3, 14 entités)
  if (edition === 'bedrock' && famille === 'entity' && (es.ItemInHand === undefined) !== (gs.ItemInHand === undefined)) { const m = es.ItemInHand === undefined ? gs : es, main = lire(m.Mainhand)?.[1]?.[0]; if (main && JSON.stringify(sansType(usureNulle(main))) === JSON.stringify(sansType(usureNulle(lire(m.ItemInHand))))) oter('ItemInHand'); }
  // équipement Bedrock : une case VIDE en fin de liste (5e case d'armure, « corps ») ≡ une liste plus courte (BDS : réécrite à 5 cases)
  if (edition === 'bedrock' && famille === 'entity') for (const k of ['Armor', 'Mainhand', 'Offhand']) { if (es[k] === undefined || gs[k] === undefined || es[k] === gs[k]) continue; const f = (v) => { const x = lire(v); if (x?.[0] !== 'l') return v; while (x[1].length && vide(x[1].at(-1))) x[1].pop(); return JSON.stringify(sansType(x)); }; if (f(es[k]) === f(gs[k])) oter(k); }
  // cases vides d'un coffre porté : la place est dite par `Slot`, une case vide écrite ≡ non écrite (BDS : réécrites) ; pose de porte-armure sans `LastSignal` ≡ 0
  if (edition === 'bedrock' && famille === 'entity' && es.ChestItems !== undefined && gs.ChestItems !== undefined) { const f = (v) => { const x = lire(v); return x?.[0] === 'l' ? JSON.stringify(x[1].filter((p) => !vide(p))) : v; }; if (f(es.ChestItems) === f(gs.ChestItems)) oter('ChestItems'); }
  if (edition === 'bedrock' && famille === 'entity' && es.Pose !== undefined && gs.Pose !== undefined) { const f = (v) => { const x = lire(v); if (x?.[0] === 'c' && JSON.stringify(x[1].LastSignal) === '["n","0"]') delete x[1].LastSignal; return JSON.stringify(sansType(x)); }; if (f(es.Pose) === f(gs.Pose)) oter('Pose'); }
  if (edition === 'bedrock' && famille === 'entity') {
    for (const k of table().bedrock.impose.entity[id] || []) oter(k); // (R128-38)
    // `Temper` d'un cheval, d'un âne ou d'un mulet APPRIVOISÉ des deux côtés : effacé par le jeu (BDS 1.26.70.3 : 50 et 0 → absent)
    if (/^minecraft:(horse|donkey|mule)$/.test(id) && [es, gs].every((m) => lire(m.IsTamed)?.[1] === '1')) oter('Temper');
  }
  // (R128-38) bloc qui tombe : sans `HurtEntities`, le jeu lit « est une enclume » (FallingBlockEntity.readAdditionalSaveData, jar 26.3)
  if (edition === 'java' && id === 'minecraft:falling_block' && (es.HurtEntities === undefined) !== (gs.HurtEntities === undefined) && es.BlockState !== undefined && es.BlockState === gs.BlockState && lire(es.HurtEntities ?? gs.HurtEntities)?.[1] === (/minecraft:(chipped_|damaged_)?anvil"/.test(es.BlockState) ? '1' : '0')) oter('HurtEntities');
  if (edition === 'java' && famille === 'entity') for (const k of new Set([...Object.keys(es), ...Object.keys(gs)])) if (jamaisLue(id, k)) oter(k);
  for (const k of new Set([...Object.keys(es), ...Object.keys(gs)])) if ((es[k] === undefined) !== (gs[k] === undefined) && estDefautRelu(edition, famille, id, k, es[k] ?? gs[k])) oter(k);
}
