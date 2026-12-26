# Banc de mutations du correcteur MCCB

Prouve qu'une erreur précise est vue par le correcteur : copie d'une sortie réelle, UNE erreur injectée, notation par
`oracles/evaluate.mjs` inchangé, comparaison assertion par assertion avec la notation de la sortie d'origine.
Verdict : `detectee`, `non-evaluee`, `preuve-seule` (statut inchangé, seule la preuve bouge) ou `invisible`.

    node tools/banc-mutations/banc.mjs [--seulement T1,A5] [--sortie <dossier>]     (depuis 02-mccb/, MCCB_JAVA_REPORTS défini)

- Ne modifie jamais une sortie d'origine ; travaille dans `../_work-banc-mutations/` (dans le projet, jamais sous Temp).
- Hors empreinte `scorer` : aucun point d'entrée du correcteur n'importe ce dossier.
- Classpath : copie de travail de `%APPDATA%\.minecraft` (26.3) dans le dossier de sortie ; vérifiée avant chaque notation.
- Une mutation par constat de `05-rapports/AUDIT-EXHAUSTIF-VERIFICATION-2026-12-05.md` ; les témoins (`T*`, `A17b`)
  doivent être détectés, sinon le banc lui-même est faux.
- Après chaque correction du correcteur : relancer le banc ; une mutation `invisible` qui devient `detectee` prouve la correction.
