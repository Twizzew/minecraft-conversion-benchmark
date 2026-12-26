// Lecture d'une sortie TAP de node:test (porte de fin et fautes réintroduites) — module sans dépendance, pour éviter un import circulaire.
/** Tests d'une sortie TAP : nom, état, motif de saut, nature de l'échec (assertion ou autre). */
export function lireTap(tap) {
  const out = [], lignes = tap.split(/\r?\n/);
  for (let i = 0; i < lignes.length; i++) {
    const m = /^(not ok|ok) \d+ - (.*?)(?: # SKIP ?(.*))?$/.exec(lignes[i]); if (!m) continue;
    const t = { nom: m[2], etat: m[3] !== undefined ? 'sauté' : m[1] === 'ok' ? 'réussi' : 'échec', ...(m[3] !== undefined ? { motif: m[3] } : {}) };
    if (t.etat === 'échec') { let bloc = ''; for (let j = i + 1; j < lignes.length && !/^(not ok|ok) \d+ - /.test(lignes[j]); j++) bloc += lignes[j] + '\n'; t.assertion = /code: 'ERR_ASSERTION'/.test(bloc); }
    out.push(t);
  }
  return out;
}
