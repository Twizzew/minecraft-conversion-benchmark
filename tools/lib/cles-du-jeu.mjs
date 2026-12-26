// Audit r114 (I20) — clé INCONNUE DU JEU : critère neutre qui remplace le filtre par préfixe « WS… ».
// Une clé NBT de premier niveau qu'une sortie porte, que la source n'a pas, et dont le nom n'apparaît nulle part dans le jeu
// de cette édition (tables de constantes du jar Java 26.3 ; chaînes du serveur Bedrock officiel 1.26.66.1 —
// docs/reference/cles-du-jeu-*.txt.gz, construites par tools/reference/build-cles-du-jeu.mjs) n'est lue par aucun code du jeu :
// balise privée d'un convertisseur, quel qu'il soit. Elle n'est ni comptée « ajoutée » ni excusée par sa marque. Une clé que
// le jeu connaît, même pour un autre type d'objet, reste comptée (prudence).
import fs from 'node:fs';
import zlib from 'node:zlib';
const FICHIERS = { java: 'cles-du-jeu-java-26.3.txt.gz', bedrock: 'cles-du-jeu-bedrock-1.26.66.1.txt.gz' };
const tables = {};
function table(edition) {
  if (!tables[edition]) {
    const f = new URL(`../../docs/reference/${FICHIERS[edition]}`, import.meta.url);
    tables[edition] = new Set(zlib.gunzipSync(fs.readFileSync(f)).toString('latin1').split('\n').filter((l) => l && !l.startsWith('#')));
  }
  return tables[edition];
}
/** La clé est-elle absente de tout le code du jeu de cette édition ? (nom hors du format des tables : considéré connu) */
export function cleInconnueDuJeu(edition, cle) {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,47}$/.test(String(cle))) return String(cle) === '' ? true : false;
  return !table(edition === 'java' ? 'java' : 'bedrock').has(String(cle));
}
/** Clés présentes dans la sortie seulement et inconnues du jeu. */
export const clesPrivees = (edition, source, sortie) => Object.keys(sortie || {}).filter((k) => !(k in (source || {})) && cleInconnueDuJeu(edition, k));
