#!/usr/bin/env bash
# MCCB 2026-11 — notation finale (révision 1.14 du registre (audit exhaustif du 05/12/2026) + table de gravité 1.15).
# Écrit dans de NOUVEAUX dossiers : <racine>/04-notation-<conv>-r114/<MONDE>/ (aucun ancien dossier touché).
# R01 : registre R01_1.0-r114 (construit par tools/fixtures/build-fixtures.mjs, dans _staging/private/fixtures). Un monde à la fois.
#   bash tools/runners/worldswitch-lab/renoter-r114.sh <racine de sortie> <conv[,conv…]> <MONDE…>   (depuis 02-mccb/)
set -u
RACINE="$1"; CONVS="$2"; shift 2
# Toujours écrire DANS le projet (jamais sous le dossier Temp de Windows : un dossier .tmp vide y est effacé pendant une longue notation).
export MCCB_JAVA_REPORTS="$(cd ../_work/java-reports/out/reports && pwd -W)"
export MCCB_WORK_DIR="$(cd ../_work && pwd -W)"
declare -A RUNS=( [worldswitch-avant-table18]=03-conversions-worldswitch [worldswitch-c25]=03-conversions-worldswitch-c25 [worldswitch-c26]=03-conversions-worldswitch-c26 [worldswitch-c27]=03-conversions-worldswitch-c27 [worldswitch-c28]=03-conversions-worldswitch-c28 [worldswitch-c29]=03-conversions-worldswitch-c29 [worldswitch-c30]=03-conversions-worldswitch-c30 [worldswitch-c31]=03-conversions-worldswitch-c31 [worldswitch-c32]=03-conversions-worldswitch-c32 [worldswitch-c33]=03-conversions-worldswitch-c33 [chunker-1.21.0]=03-conversions-chunker-1.21.0 [je2be-8dfc4de]=03-conversions-je2be-8dfc4de [umt-1.5.10]=03-conversions-umt-1.5.10 )
declare -A CONV_ID=( [worldswitch-avant-table18]=worldswitch-5e2e2d5 [worldswitch-c25]=worldswitch-5e2e2d5-c25 [worldswitch-c26]=worldswitch-5e2e2d5-c26 [worldswitch-c27]=worldswitch-5e2e2d5-c27 [worldswitch-c28]=worldswitch-5e2e2d5-c28 [worldswitch-c29]=worldswitch-5e2e2d5-c29 [worldswitch-c30]=worldswitch-5e2e2d5-c30 [worldswitch-c31]=worldswitch-5e2e2d5-c31 [worldswitch-c32]=worldswitch-5e2e2d5-c32 [worldswitch-c33]=worldswitch-5e2e2d5-c33 [chunker-1.21.0]=chunker-1.21.0 [je2be-8dfc4de]=je2be-core-8dfc4de [umt-1.5.10]=umt-1.5.10 )
declare -A FX=( [J01]=J01@2.0:fixtures/J01_2.0-r114.jsonl.gz [J02]=J02@2.0:fixtures/J02_2.0-r114.jsonl.gz [J03]=J03@2.0:fixtures/J03_2.0-r114.jsonl.gz [J04]=J04@2.0:fixtures/J04_2.0-r114.jsonl.gz [J05]=J05@1.0:fixtures/J05_1.0-r114.jsonl.gz [B01]=B01@1.0:fixtures/B01_1.0-r114.jsonl.gz [B02]=B02@1.0:fixtures/B02_1.0-r114.jsonl.gz [B03]=B03@1.0:fixtures/B03_1.0-r114.jsonl.gz [R01]=R01@1.0:_staging/private/fixtures/R01_1.0-r114.jsonl.gz )
[ -n "${MCCB_REGLE_ZONE:-}" ] && echo "NOTE : MCCB_REGLE_ZONE est sans effet depuis le 08/12/2026 (règle de zone du jeu, unique)"
EMPREINTE="$(node tools/lib/fingerprint.mjs --print | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).fingerprint))")"
for c in ${CONVS//,/ }; do
  export MCCB_RUNS_DIR="$(cd "../${RUNS[$c]}" && pwd -W)"
  OUT="$RACINE/04-notation-$c-r114"; mkdir -p "$OUT"
  for m in "$@"; do
    w="${FX[$m]%%:*}"; f="${FX[$m]#*:}"; t0=$(date +%s)
    # MCCB 2026-12 (constat E-6) : une cellule n'est sautée que si elle a été notée avec LE MÊME script (empreinte) ET le
    # MÊME registre (audit O13 : un registre reconstruit fait renoter la cellule).
    FXSHA="$(sha256sum "$f" | cut -c1-64)"
    # Audit r114 (C2) : … ET les MÊMES SORTIES (empreintes des deux jambes du résumé = run.json d'aujourd'hui), une notation
    # COMPLÈTE (toutes les familles) et un tri par gravité fait sur CES résultats. Avant : une sortie remplacée sous le même
    # nom, ou un tri resté d'une notation précédente, gardait l'ancienne cellule.
    AJOUR="$(node -e "
      const fs=require('fs'),p=require('path');const [out,runs,m,emp,fx]=process.argv.slice(1);
      const lire=(f)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch{return null;}};
      const s=lire(p.join(out,m,'summary.json')),t=lire(p.join(out,m,'pertes-par-gravite.json'));
      const sha=(j)=>lire(p.join(runs,m+'_'+j,'run.json'))?.output?.sha256??null;
      console.log(s&&t&&s.scorer?.fingerprint===emp&&s.fixtures?.file_sha256===fx&&s.direct_output_sha256===sha('aller')&&s.roundtrip_output_sha256===sha('retour')&&s.families==='toutes'&&t.notation?.results_sha256===s.results_file?.sha256?'oui':'non');
    " "$OUT" "../${RUNS[$c]}" "$m" "$EMPREINTE" "$FXSHA")"
    if [ "$AJOUR" = "oui" ]; then echo "== $c $m déjà noté (même script, même registre, mêmes sorties, tri à jour)"; continue; fi
    node --max-old-space-size="${MCCB_HEAP:-22528}" --max-semi-space-size=128 tools/oracles/evaluate.mjs --world "$w" --direct "${m}_aller" --roundtrip "${m}_retour" \
      --converter "${CONV_ID[$c]}" --fixtures "$f" --out "$OUT/$m" > "$OUT/$m.evaluate.log" 2>&1
    st=$?; echo "== $c $m exit $st ($(( $(date +%s) - t0 )) s)"
    [ $st -eq 0 ] || { tail -3 "$OUT/$m.evaluate.log"; continue; }
    # MCCB 2026-12 : le cache adressé par contenu gardait l'extraction et la normalisation de CHAQUE sortie (~0,8 Go par
    # cellule, disque plein le 10/11 puis le 05/12). Les copies de travail des deux sorties de la cellule sont retirées dès
    # que la cellule est notée (jamais une source : elle resert à toutes les colonnes ; jamais une sortie d'origine).
    for leg in aller retour; do h=$(node -e "console.log(require(process.argv[1]).output.sha256)" "../${RUNS[$c]}/${m}_${leg}/run.json" 2>/dev/null); [ -n "$h" ] && rm -rf "$MCCB_WORK_DIR/extract/$h" "$MCCB_WORK_DIR/normalized/$h"-*; done
    node --max-old-space-size="${MCCB_HEAP:-22528}" --max-semi-space-size=128 tools/results/impact-report.mjs "$OUT/$m" --md "$OUT/$m/PERTES-PAR-GRAVITE.md" --json "$OUT/$m/pertes-par-gravite.json" > "$OUT/$m.impact.log" 2>&1 || { echo "== $c $m TRI EN ÉCHEC"; tail -3 "$OUT/$m.impact.log"; }
  done
done
echo "== fini $(date +%T)"
