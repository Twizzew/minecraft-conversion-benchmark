# Reference files kept out of this repository

MCCB redistributes no Mojang or Microsoft file. These notes were read straight from the game (names found in its
executables, excerpts of its bytecode), so they stay offline. SHA-256 of the files used for the grading:

| File | SHA-256 | Read by the scorer |
|---|---|---|
| `cles-du-jeu-bedrock-1.26.66.1.txt.gz` | `060087369b27c4870f9883c7fe3ff7707c3b7ac33202b6739a6d11697be4f6b3` | yes |
| `cles-du-jeu-java-26.3.txt.gz` | `2a9430244d5e045b5bcf28361bfbeea01e500a8433f8fd4596a6b97530a5c627` | yes |
| `java-joueur-persistants-26.3-r123.txt` | `c359fa985f8c457d02e4f3bdd579143df4fad5bb441e0dad77fd18b2e3c922d9` | no (evidence quoted in the rules) |
| `java-persistance-26.3-r125.txt` | `9387d978ac5bc9f0ec2d74df73dba21389b10c73ab8a4cdab163c69d0edf847f` | no (evidence quoted in the rules) |
| `java-preuves-fg-26.3.txt` | `1549cdd4439d392562b23a3a3a84ade05e735fa6991a246940b9c573e39828ab` | no (evidence quoted in the rules) |
| `java-preuves-r115-26.3.txt` | `2749ba3dffe5fc6250840dae42b66763ec47eb553d22de5966d3cafbb88978d4` | no (evidence quoted in the rules) |
| `java-preuves-r123-26.3.txt` | `044e9d83279e178609ef32f4475f933871ad9b3afbaf1bfa2f27ea398bab7ae1` | no (evidence quoted in the rules) |
| `java-preuves-r125-26.3.txt` | `309670d36ca22559460847fd84e1063294150c0744f963f11234b720d0432e60` | no (evidence quoted in the rules) |
| `java-ticks-transitoires-26.3-r122c.txt` | `c855c3b285f11ee61456d3495dced455385127cb2c13103f0f461433a26ee1bc` | no (evidence quoted in the rules) |
| `java-ticks-transitoires-26.3-r122d.txt` | `779840034a45402c3098484e62c1194701416beeb65154a1a21cf3dafcac9d3b` | no (evidence quoted in the rules) |

The two `cles-du-jeu-*` files list the names known to each game; the scorer uses them to recognise a private key written
by a converter. Rebuild them from your own copy of Minecraft Java 26.3 and of the official Bedrock server 1.26.66.1 with
`tools/reference/build-cles-du-jeu.mjs`. Without them, grading stops with a missing-file error.
