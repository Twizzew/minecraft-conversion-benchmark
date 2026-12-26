// R119 (R116-01) — rapporteur node:test : FICHIER de chaque test de premier niveau, relevé par le lanceur de la suite (porte-r115.mjs --suite), une ligne
// JSON par test `{ nom, fichier, etat }`. C'est la référence INDÉPENDANTE de la porte pour la complétude du témoin des fautes : la liste des tests d'un
// fichier de contrats vient de la suite, jamais d'une seconde déclaration du lanceur de fautes (avant : un test retiré à la fois du témoin et des issues de
// toutes ses fautes, compteurs ajustés, passait inaperçu).
import path from 'node:path';
// Nom écrit SOUS LA FORME DU TAP (lireTap ne déséchappe pas ; le témoin des fautes vient aussi du TAP) : mêmes remplacements, même ordre que le
// rapporteur tap de node:test — contrôles, puis antislash, puis dièse (relevé le 16/12 sur Node 24.16 ; « \# » d'un nom R118 faisait diverger la porte).
export const nomTap = (n) => [['\b', '\\b'], ['\f', '\\f'], ['\t', '\\t'], ['\n', '\\n'], ['\r', '\\r'], ['\v', '\\v'], ['\\', '\\\\'], ['#', '\\#']].reduce((s, [a, b]) => s.replaceAll(a, b), String(n));
export default async function* lieux(source) {
  for await (const ev of source) {
    if ((ev.type !== 'test:pass' && ev.type !== 'test:fail') || ev.data?.nesting !== 0 || ev.data?.details?.type === 'suite') continue;
    const etat = ev.data.skip !== undefined && ev.data.skip !== false ? 'sauté' : ev.type === 'test:pass' ? 'réussi' : 'échec';
    yield `${JSON.stringify({ nom: nomTap(ev.data.name), fichier: ev.data.file ? path.basename(ev.data.file) : null, etat })}\n`;
  }
}
