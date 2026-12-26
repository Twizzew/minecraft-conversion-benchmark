# MCCB 2026-12 — results

Graded on 2026-12-26 with the rules revision R128 (489 rules, [`docs/rules-changelog.md`](../../docs/rules-changelog.md)).
Same source worlds, same fixtures and same scorer for every column. Human-readable page:
<https://worldswitchapp.com/en/benchmark>.

**These figures cannot be compared with MCCB 2026-11.** That edition counted failed checks (a damaged chunk was one
failure). This one counts every damaged **element**: a wrong block, a wrong block state, a lost item, mob or setting is one.
Losses that no tool can avoid, because the other edition has nothing to carry them, are counted apart (`NORMAL` in
`results.json`) and are not in these tables.

Each cell: **critical · major · minor** damaged elements, biomes apart. Worlds are never added together.
`not supported`: je2be does not read Java 26.3 yet.

## One way (the conversion a user orders)

| World | WorldSwitch now (c50) | WorldSwitch before (5e2e2d5) | Chunker 1.22.1 | UMT 1.5.10 | je2be (core 8dfc4de) |
|---|---|---|---|---|---|
| J01 | 0 · 0 · 0 | 15 · 114,549 · 12 | 46 · 109,838 · 11 | 140 · 222,192 · 24 | not supported |
| J02 | 0 · 0 · 0 | 7 · 59 · 18 | 38 · 554 · 3 | 14 · 570 · 1 | not supported |
| J03 | 0 · 0 · 0 | 0 · 627 · 22 | 13 · 757 · 17 | 27 · 11,819 · 15 | not supported |
| J04 | 0 · 0 · 1 | 0 · 469 · 1 | 0 · 1,917 · 4 | 1 · 1,912 · 2 | not supported |
| J05 | 0 · 0 · 0 | 0 · 14 · 1 | 1 · 192 · 2 | 5 · 148 · 3 | not supported |
| B01 | 0 · 0 · 0 | 0 · 2 · 2 | 1 · 12 · 3 | 3 · 20 · 1 | 1 · 1 · 9 |
| B02 | 0 · 0 · 1 | 1 · 2 · 4 | 40 · 31 · 85 | 13 · 52 · 82 | 3 · 44 · 74 |
| B03 | 0 · 0 · 0 | 0 · 33 · 1 | 2 · 93 · 6 | 2 · 63 · 5 | 2 · 213,027 · 7 |

## Round trip (converted back with the same tool, compared with the source)

| World | WorldSwitch now (c50) | WorldSwitch before (5e2e2d5) | Chunker 1.22.1 | UMT 1.5.10 | je2be (core 8dfc4de) |
|---|---|---|---|---|---|
| J01 | 0 · 0 · 0 | 44 · 26,842 · 3,109 | 184 · 28,228 · 1,347,205 | 288 · 314,777 · 3,086 | not supported |
| J02 | 0 · 0 · 0 | 7 · 97 · 23 | 38 · 762 · 180 | 12 · 592 · 12 | not supported |
| J03 | 0 · 0 · 1 | 0 · 4,746 · 876 | 86 · 2,814 · 75,993 | 95 · 19,874 · 1,642 | not supported |
| J04 | 0 · 0 · 0 | 0 · 16 · 2 | 0 · 1,078 · 167 | 639 · 1,074 · 7 | not supported |
| J05 | 0 · 0 · 0 | 0 · 4 · 89 | 1 · 195 · 11 | 8 · 192 · 39 | not supported |
| B01 | 0 · 0 · 0 | 0 · 7 · 12 | 2 · 16 · 14 | 2 · 6 · 20 | 0 · 30 · 21 |
| B02 | 0 · 0 · 0 | 29 · 18 · 27 | 40 · 45 · 86 | 9 · 70 · 86 | 3 · 68 · 81 |
| B03 | 0 · 0 · 1 | 0 · 904 · 86 | 3 · 1,002 · 109 | 2 · 936 · 110 | 1 · 213,969 · 70 |

## Rules that favour someone

WorldSwitch writes this benchmark and sells a converter, so the two rules added last, while looking at its own output, are named here:

- Rule 488: a Java bed saved as occupied and written free in Bedrock is not counted. It removed 126 bed halves from
  WorldSwitch's losses on J01. Tried on the official server: 0 villagers out of 8 lie down in a bed left occupied, 8 out of 8 in a free
  one. The other tools copy the occupied bed, which is not counted against them either.
- Rule 489: the scheduled update of flowing water or lava is judged against the block in its cell. It removed 26 minor
  differences from WorldSwitch now, and added 26 to WorldSwitch before.

Every other rule and its effect: `docs/rules-changelog.md` (partly in French).

## Files

- `results.json`, `details.json`: every count of the page (also at <https://worldswitchapp.com/benchmark/mccb-2026-12.json>).
- `<converter>/<WORLD>/`: `summary.json` (checks per status), `results.jsonl.gz` (every verdict), `losses.json.gz` (every loss by
  severity, with its location and evidence), `run-aller.json` / `run-retour.json` (how the conversion was run).
- Converted worlds: WorldSwitch c50 and Chunker 1.22.1 in the release `v2026.12-results`. UMT, je2be and WorldSwitch 5e2e2d5 did not
  change since the previous edition: the same files, byte for byte, are in `v2026.11-results`. Hashes: `checksums/MCCB-2026-12-outputs-*.sha256`.
- Source worlds: unchanged, release `v2026.11-source-worlds`.

## What was and was not checked

- The 35 cells were graded with one scorer, fingerprint `203b0ce21f30fe9b…`. This repository gives another fingerprint for the same rules:
  the name of a private world and local paths were replaced in the scorer files, and notes read from the game are left out
  ([`docs/reference/NOT-REDISTRIBUTED.md`](../../docs/reference/NOT-REDISTRIBUTED.md)).
- Checked from this repository's files (with the two name lists rebuilt): B01, B02, B03, J02 and J05 were graded again for every
  converter that reads them, 23 cells, and gave the same verdicts one by one. J01, J03 and J04 (12 cells) were **not** graded again.
- J02 with Chunker needs `MCCB_CACHE_REGIONS=4 MCCB_CACHE_CHUNKS=768 MCCB_CACHE_FICHIERS=16` and a 6 GB Node.js heap; J01 and J03 need more.
- WorldSwitch c50 is the code put online on 2026-12-26, converted on a Windows PC; the others were converted as described in
  `docs/converters/`. Conversion times are therefore not comparable and not published.
- R01, the private multiplayer world of the previous edition, was not graded again.
