// Audit r114 (I8) — table des commandes LUES PAR LE JEU cible (construite par tools/reference/lire-commandes-bedrock.mjs).
// Une ligne par [Version du bloc, texte exact] : « refuse » (le jeu n'a pas pu lire la commande), « accepte » (il l'a lue ;
// son EFFET n'est pas jugé) ou « non_lue » (pas de réponse du jeu : aucun verdict n'en est tiré).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const VERSION_BEDROCK = '1.26.66.1';
export const fichierTable = () => fileURLToPath(new URL(`../../docs/reference/commandes-lues-bedrock-${VERSION_BEDROCK}.jsonl.gz`, import.meta.url));
// Réponses du jeu qui disent « commande non lue » (contrôlées contre la lecture d'un fichier de fonctions par le même serveur :
// docs/reference/bedrock-commande-version-bds.txt). Toute autre réponse vient de l'exécution et dépend du monde : non jugée.
export const REFUS_DE_LECTURE = new Set(['commands.generic.syntax', 'commands.generic.unknown']);
export const cleCommande = (version, texte) => JSON.stringify([version ?? null, String(texte)]);

let _table = null;
function charger() {
  if (_table) return _table; _table = new Map();
  if (fs.existsSync(fichierTable())) for (const l of zlib.gunzipSync(fs.readFileSync(fichierTable())).toString('utf8').split('\n')) if (l) { const e = JSON.parse(l); _table.set(cleCommande(e.v, e.t), e); }
  return _table;
}
/** Lecture par le jeu Bedrock d'un texte de bloc de commande : { lu: 'accepte'|'refuse', sortie, ou } ou null (pas dans la table / non lue). */
export function lectureBedrock(version, texte) { const e = charger().get(cleCommande(version, texte)); return e && e.lu !== 'non_lue' ? e : null; }
