// R126-T3 — face d'un cadre : `Facing` de l'entité Java et `facing_direction` du bloc Bedrock portent les mêmes numéros (0 bas, 1 haut, 2 nord, 3 sud,
// 4 ouest, 5 est — GeyserMC ItemFrameEntity : `facing_direction` = direction.ordinal()). Avant : un cadre retourné passait, dans les deux sens.
import { r, PASS, PARTIAL } from './status.mjs';
export function faceCadre(attendue, obtenue, regle, plus = {}) {
  const a = parseInt(attendue, 10), b = parseInt(obtenue, 10); // (« 3b » dans le registre)
  if (!Number.isInteger(a) || !Number.isInteger(b)) return r(PASS, regle, { ...plus, judged: 1, not_judged: 1, note: 'face non lue' });
  return a === b ? r(PASS, regle, plus) : r(PARTIAL, `${regle}.facing`, { ...plus, attendu: `face ${a}`, observed: `face ${b}`, note: 'cadre posé sur une autre face' });
}
