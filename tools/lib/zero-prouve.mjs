// Rapport F01–G23 (F20) — clés dont le jeu lit l'ABSENCE comme la valeur nulle, preuve à l'appui, par édition et par type : table
// `zero_lost_proven` de docs/reference/impact-classes.v1.json (Bedrock : mesuré au serveur officiel 1.26.66.1 ; Java : bytecode 26.3).
// Partagé par le tri par gravité (results/impact-report.mjs) et le détail des clés (lib/key-detail.mjs, cavaliers) : le même déclassement
// partout, jamais pour une clé non établie.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
let _t = null;
const table = () => (_t ||= (() => { const z = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../docs/reference/impact-classes.v1.json', import.meta.url)), 'utf8')).zero_lost_proven || {}; return { bedrock: new Set(z.bedrock || []), java: Object.fromEntries(Object.entries(z.java || {}).map(([k, m]) => [k, new RegExp(m)])) }; })());
export const zeroProuve = (edition, cle, id) => (edition === 'bedrock' ? table().bedrock.has(cle) : !!table().java[cle]?.test(String(id ?? '')));
