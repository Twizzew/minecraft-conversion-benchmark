# MCCB methodology — revision R128

This document governs the current tools: v1.3 (rules 36–52) plus the rules up to 373 of
`docs/rules-changelog.md`, on the worlds of MCCB 2026-11 (J01–J04 @2.0, J05, B01–B03). The v1.0 methodology (source worlds only) is kept
verbatim in [`docs/history/METHODOLOGY-v1.0.md`](docs/history/METHODOLOGY-v1.0.md).
The exact rule of every assertion is in [`docs/fixture-rules.md`](docs/fixture-rules.md).

## 1. What MCCB measures — and what it does not

MCCB measures how much of a world's **stored state** survives a conversion between
Minecraft Java Edition and Bedrock Edition, on a fixed, public, hash-pinned set of source
worlds, with checks that anyone can rerun.

It does **not** produce a single score, does not claim to cover all of Minecraft, and does
not decide whether a converter is "good": it reports, per world, per family of content and
per level, how many assertions passed, adapted, partially survived, failed, were not
applicable, or could not be evaluated — with the evidence of each.

## 2. Three levels, never merged

| Level | Question | How it is read |
|---|---|---|
| **direct** | What exists in the *target edition* right after conversion? | The target world, read the way the target game reads it (Java: after Mojang's own world upgrade; Bedrock: as stored). Data kept only in a converter's private archive (e.g. a "sidecar" file) does **not** count: the game does not read it. |
| **behavior** | Does it *work* in the target game? | One check is automated: whether the reference Java game (26.3) accepts to open a Java world (Mojang's world-upgrade file migration). Everything else at this level is NOT_EVALUATED: grading runs no game server. The official Java and Bedrock servers were used only beforehand, to establish facts the rules rely on (what the game reads, which command text it accepts). |
| **roundtrip** | After A → B → A with the same converter, is the source state back? | The returned world, read exactly like the source world. A converter may legitimately restore data it archived during the first leg: this is why a sidecar can give `direct = PARTIAL` and `roundtrip = PASS`. |

**Read as the player gets it, the same way for every converter.** A converter may write
an older format and let the game migrate it at opening: MCCB judges what the reference game
actually obtains after its own normal processing — Mojang's file migration and DataFixer,
and the game's own loading of block entities — never the style of the file. The same
processing is applied to every Java output, whatever produced it, and to the Java source
worlds. What the game reads identically is judged identically: an absent game rule is its
registry default (rule 45), an omitted Bedrock block state is its default (rule 43), a
zero-valued key reads like an absent one (rule 46). No rule names a converter.

Round-trip results measure a *pair* of conversions by the same tool. They are never
presented as direct fidelity.

## 3. World classes, never merged

| Class | Worlds (v1.1) | Purpose |
|---|---|---|
| `LAB` | J01, J02, J03, J04, B01, B03 | Synthetic, systematic coverage of families (built by generator packs). |
| `MANUAL_NATIVE` | B02, J05 | Built by hand in the retail game: engine-authentic state (class recorded in `manifests/worlds.json`). |
| `REAL_WORLD_SURVIVAL` | none published | Long-played worlds. One (R01, a multiplayer Realm) is measured **privately** with the same tools and rules; its file, fixtures and results stay unpublished until a sanitised derivative exists, and no public statistic uses them — see KNOWN_LIMITATIONS.md. |

Results are published per world and per class. No statistic ever combines classes.

## 4. Results vocabulary

| Status | Meaning |
|---|---|
| `PASS` | The asserted meaning is preserved, per the fixture's rule. |
| `ADAPTED` | Represented differently, with an equivalent useful behaviour, or an adaptation imposed by an edition difference. Exactly eight rules can produce it (R122d; R127 for the eighth): (1) Java forced chunks ↔ Bedrock ticking areas; (2) Java body/head plant identities; (3) DERIVED states of a round trip — Java source: the transient states the game resets by a scheduled tick (buttons, pressure plates, tripwire and hook, observer, detector rail, lightning rods, lectern, target, sculk sensor phase and power, sculk shrieker, crafter, suspicious sand / gravel `dusted`, big dripleaf tilt, short piston head, sculk catalyst `bloom`, barrel `open`, daylight detector `power`; classes of the 26.3 jar in docs/reference/java-ticks-transitoires-26.3-r122c.txt and -r122d.txt) — neighbour-derived properties and other redstone signals are judged since R122b-C1 (the official Java 26.3 server keeps them at chunk load); Bedrock source: the keys the official Bedrock server recomputes at chunk load, that were not measured, or that are transient (R122c-B10, R122c-A1, docs/reference/bedrock-recalcul-chargement-1.26.66-r122c.txt) — the non-transient keys it keeps (wall connections, fence gate `in_wall_bit`, comparator output) are judged, at the round trip and forward in both directions (R122d-A1); (4) sign text with the same words broken into lines differently (Bedrock wraps sign text itself, Java has 4 fixed lines — direct only); (5)–(7) the same text once the `§x` formatting codes are removed (R118-T01, direct only): lectern book pages, written-book item component, scoreboard objective display name; (8) a floating text (invisible, hanging, always-named Java armour stand) carried by an entity of a pack the converter adds to the world (R127-9, direct only): active pack, entity defined there without gravity, same text, same place, one carrier per text. |
| `PARTIAL` | A significant part survives but a real loss remains. |
| `FAIL` | Lost or wrong, while preservation was reasonably possible. |
| `UNSUPPORTED` | The converter does not support the SOURCE FORMAT (R122b, user decision of 19/12/2026): a CELL verdict, given to every assertion of the cell (both levels; NOT_EVALUATED and NOT_APPLICABLE codes of the registry kept), reason `source-format-not-supported`, never a FAIL per subject. Decided on evidence only, never on the converter's name — all three together: its log says that 0 chunks were converted, its forward output holds no chunk, and the Java source stores its regions under `dimensions/<namespace>/<dimension>/region` (Java 26.x) with none at the root. A converter that converts part of the chunks is judged subject by subject. Bedrock sources: never. Case met: je2be core 8dfc4de on J01–J05. The cell's `summary.json` carries `cellule: { verdict, motif, preuves }`. |
| `NOT_APPLICABLE` | The target edition has no relevant counterpart AND nothing the player would miss is lost (default or empty value, counter, seed, converter-internal or edition-internal record). Declared in advance, in the fixture file, from public references (identity reference, gamerule table, J04 station declarations, edition-only data). Since R127, a content that IS lost for want of a carrier is a FAIL / PARTIAL marked `sans_solution` (§ 5, principle 2), impact class `NORMAL`. |

**NOT_EVALUATED is not a status.** An assertion MCCB cannot judge neutrally (no neutral
reference, needs a game runtime, undeclared equivalence…) is counted apart, with its
reason. It is never folded into PASS or FAIL.

The v1.0 methodology announced another vocabulary; no result was ever published with it.
Correspondence: `PRESERVED` → PASS, `SEMANTIC_EQUIVALENT` → ADAPTED, `DEGRADED` → PARTIAL,
`LOST` → FAIL, `NOT_APPLICABLE` → NOT_APPLICABLE; `UNSUPPORTED` and NOT_EVALUATED are new.

## 5. Principles of the rules

1. **The source world is the truth.** Fixtures are generated from the source world's
   content. Declarations shipped inside the world (case lists, generator functions, J04
   station books, J01 specification) choose positions and classifications; they never
   create an expectation for content the world does not contain. Declared-but-absent
   content is reported in `reports/source-validation/`, never evaluated.
2. **A loss nobody can avoid is still a loss — counted apart** (user decision, 20 and
   22/12/2026, R127; before: NOT_APPLICABLE). When the source carries something that NO data
   of the vanilla target world can carry without an added pack (edition-only block, item or
   creature, untranslatable command, advancements, statistics, world border, custom dimension…),
   the forward verdict is FAIL (PARTIAL when only a part is concerned), rule `sans-solution.…`,
   evidence `sans_solution: true`, impact class `NORMAL` — never CRITICAL, MAJOR or MINOR. Three limits
   (`tools/lib/sans-solution.mjs`): forward step only (at the round trip a converter can keep the data
   elsewhere, so a loss is an ordinary one); only if something is really lost (default, empty or
   recomputed value: verdict unchanged); one loss per subject. The criterion is the same for
   every converter and never reads its name; the COUNT is not the same, because it depends on what each output
   really lost. Commands show it: a converter that writes the translated command without its data has a partial loss
   without a solution (NORMAL) only if nothing in a Bedrock world could hold these data; data that a structure
   template stored in the world can hold (tags, name, item, trades, sign text: R127-18, R127-19) are an ordinary loss (MAJOR)
   for everyone, and the template is opened and compared. A command that is empty or refused by the game, although its main
   effect can be written, is an ordinary loss too. A command replaced by a function of an embedded pack is judged on the
   reviewed content of that function (R127-20): obtaining an effect no single command gives is a success, not obtaining it is NORMAL. A translation whose feasibility is NOT established stays NOT_EVALUATED.
   Settings of a placed Java entity or block with no Bedrock counterpart (`NoAI`, `Silent`, `NoGravity`, `lock`…, R128-9) and item components
   that only a pack could reproduce (R128-10) count the same way: one NORMAL loss per subject, never when the value changes nothing.
   Exception, floating texts (user decision, 22/12/2026, R127-9): only an added pack can carry a `text_display`.
   Adding one is an extra, not a duty: a lost `text_display` stays NOT_APPLICABLE for everyone, and a converter that
   carries it gets no credit in the counts. The extra is described in `docs/converters/`.
3. **A loss is not an adaptation.** ADAPTED is limited to the eight rules above (§ 4).
4. **Serialization style is not state.** Strict typed equality first; if it fails, a
   documented semantic equality (fixture-rules §4) is tried, and the result says which
   one matched.
5. **Read like the game.** Java data goes through Mojang's upgrade code of the reference
   version, and Java block entities through its block-entity load and save code; text is
   literal as in game; Bedrock layouts are normalised only where the native game's own
   layout was observed (fixture-rules §1). Where MCCB cannot run the game's code (Java
   entities, everything Bedrock), stored data is compared as stored.
6. **No neutral reference, no verdict.** An assertion is judged in direct only against a
   neutral cross-edition reference bundled with MCCB; without one it is NOT_EVALUATED and
   evaluated in round trip (same edition, no reference needed). v1.1 had none for block
   states, variants, colours, enchantment and potion ids, or commands. Since MCCB 2026-12
   (constats A-6, A-7, lots L3): block states are judged against the validated GeyserMC
   state table (fixture-rules § 3.1), variants (bed / banner colour, pot plant, cauldron
   content) by the identity reference and the block entity, item details and enchantments
   by `lib/cross-data.mjs` and `lib/details-objet.mjs`, commands by the official Java 26.3
   and Bedrock 1.26.66.1 command trees with the J04 declarations. What these references do
   not cover (approximated states, keys without carrier, untransposable commands…) stays
   NOT_EVALUATED, counted with its reason.

## 6. Aggregation

MCCB v1.1 publishes **counts**, not scores. For every world × family × aspect × level:
`PASS`, `ADAPTED`, `PARTIAL`, `FAIL`, `UNSUPPORTED`, `NOT_APPLICABLE`, and `NOT_EVALUATED`
(with reasons). No percentage is computed by MCCB. Anyone deriving a rate must state its
denominator; the one MCCB recommends is *evaluated and applicable* assertions
(PASS + ADAPTED + PARTIAL + FAIL + UNSUPPORTED), with ADAPTED and PARTIAL shown
separately, never counted as PASS. Counts are per assertion, and **every lost element
counts** (user decision, R122b, 18/12/2026, which cancels the single counting of R122-C3):
block, state, entity, content. A lost chunk therefore counts for everything it contains —
each block, each block state, each block entity and its contents, each mob — and a lost
block, entity, stack or block entity fails each of its aspects (identity, state, water,
position, health, count, sign text, colour…), across families as well (block, then its
block entity, then its contents). Assertions are thus NOT independent: one loss is
expected to appear in several counts. Older exclusions, unchanged and declared
(KNOWN_LIMITATIONS § 1.14): the water of a missing terrain chunk, the sub-aspects of a lost
entity's trades (judged by `trades`), the `details` of a lost entity whose items carry no
judgeable detail, and
the forward state of a lost ground item without judgeable detail (`item_details`; with a
detail it now counts, R122c-P2X). Since R122d (user decision) the state of a block lost or replaced counts too, at the forward step as at the round trip, in both directions: in the `block` family (`state` FAIL) and in the `terrain` family (a lost or replaced cell counts in `blocks` AND in `states`; transient states and plant head ↔ body excepted). `custom_dimension` judges each chunk with one `blocks` assertion that covers name and state together (its registry has no separate state assertion). A cell whose converter does not read the source format
(UNSUPPORTED) is written « NON PRISE EN CHARGE » with its reason and evidence by the
severity report and the comparison — never as « 0 · 0 · 0 » (R122c-P0-1).

**R122e (19/12/2026).** A value is no loss when the game reads the output exactly as the source: a Java block state is always read completed with
the defaults of `blocks.json` 26.3 (water of corals included); a key lost at the value the game reads when it is missing is TECHNICAL only when that
default is proven twice, per entity type — jar 26.3 bytecode AND a 26.3 server (`docs/reference/java-defauts-cles-26.3-r122e.txt`); a flag a type does
not read, a constant its Bedrock definition sets, an attribute the game sets again from the entity's state, and display or first-tick values are no
loss either (KNOWN_LIMITATIONS § 1.16). Any other value — a key added or lost at a value DIFFERENT from that default — stays a loss. The `distance`
of Java leaves is judged as a derived value: the source's or the one the game recomputes from the output's logs. Llama speed follows a species
equivalence decided by the user (Java 0.175 ≡ Bedrock 0.25).

**Contre-audit r114 (09/12/2026).** Unreadable, absent, incompatible, unknown and empty are five different states: a failed read is
NOT_EVALUATED, never a value and never an equality. Additions are judged even when the source collection is empty. Correspondences
(entities, players, offers, nested stacks, maps, double-chest halves) are exclusive and optimal (most admissible pairs, then lowest
cost — `tools/lib/appariement.mjs`), shared by every aspect. Internal coverage is recorded per family.aspect.level with its own unit
(blocks, properties, 4×4×4 cells, offer conditions…), never added across families; NOT_EVALUATED and NOT_APPLICABLE subjects are counted.
The comparison publishes, next to the table, the fine coverage and the common evaluated perimeter of each world (`<table>.couverture.md`).
Where the game's own behaviour decides (malformed Bedrock sub-chunks, layer-1 blocks under air, scheduled-tick state, command
sub-commands), the reading follows a MEASUREMENT on the official server (BDS 1.26.66.1, 09/12/2026, scripts in `_work-banc-mutations/`),
never a guess; what was not measured keeps a rule-based reading and is listed in KNOWN_LIMITATIONS §1.3. A key absent from the game's
strings is neither a difference nor an equivalence: it is recorded apart (`cles_inconnues_du_jeu`) and the aspect is NOT_EVALUATED when
it is the only difference. A command is a loss only when TRANSPOSABLE into one Bedrock command (sub-commands and arguments included);
every command loss is MAJOR, whether the converter removed it or the target game refused it.

**Rapport F01–G23 (13/12/2026).** (1) A value is *absent*, *read*, or *unreadable*; the three never merge, from the reader to the
summary (`lectures_impossibles`). (2) An established identity (UUID, unique name) is never reopened; anonymous matches are optimal, and
one association serves conservation, losses and additions. (3) Conform, different, incompatible and not judged stay distinct at every
depth; a certain difference survives any uncertainty; equal bytes of two unreadable values prove nothing. (4) Internal units are counted
whatever the status of the assertion that holds them. (5) A tolerance that was not measured neither excuses nor accuses: the units it
concerns are NOT_EVALUATED and counted. (6) For a command, four separate questions: source validity (official 26.3 command tree),
transposability, target validity (read by the official server), functional equivalence (measured or reviewed by hand only). A PASS of the
J04 table claims the first three and a manual review — never a measured effect. (7) The common perimeter published by the comparison is an
intersection of ASSERTIONS; per aspect it says whether the same numbers of units were judged (*établie*) or not (*INDÉTERMINÉE*). No
global score.

## 7. Runs and provenance

A run is identified by **source SHA-256 + converter build + options + direction**
(`manifests/runs.json`). Every tool receives the canonical source asset unmodified. The
evaluator refuses to run when the direct run did not consume the canonical source, or
when the return run did not consume the direct run's output. Outputs are hashed and
published as release assets; no output is modified before analysis.

**Contre-audit r114 (09/12/2026).** A published cell is accepted only if every link is RECOMPUTED on the real files: result rows, both
legs' outputs, run records, the source → direct → return chain, exact inverse directions, the same converter build, the current
registry of the world, the current scorer fingerprint (which now includes the comparison script) and the current severity table. A
missing file or link makes the cell INVALID.

**Rapport F01–G23 (13/12/2026).** The severity report authenticates the bytes it reads (hashes computed on them, counters of the summary
recounted row by row, one result per registry subject) and refuses anything else; the comparison recomputes that report and rejects a
modified one. The EDITION detected in each output is imposed. Canonical registries are named by `manifests/registres-courants.json`,
their content checked at every read. Preparing an official grading: `05-rapports/PROCEDURE-QUALIFICATION-R114.md`.

## 8. Freezing, versions, and conflict of interest

- Source worlds are immutable. A changed world is a new revision with a new file name,
  a new hash and a new benchmark version. A published artefact is never replaced.
- The fixture registries (by content hash), the identity and gamerule references, the
  rules and the tools are frozen together by `reports/freeze/FREEZE-v1.1.json` **before
  any other converter is run**. After that, a rule change or a new fixture creates a new
  MCCB version; results of the frozen version are never re-graded.
- **Disclosure.** MCCB is built by WorldSwitch, which sells a converter. The v1.1 rules
  were written, and refined, while WorldSwitch's developers were looking at WorldSwitch
  outputs; no competitor had been run. Every rule change of that period is listed with
  its effect on WorldSwitch in [`docs/rules-changelog.md`](docs/rules-changelog.md),
  including the changes that improved WorldSwitch's counts. The mitigation is not a
  promise: it is that sources, fixtures, rules, tools and outputs are public and hashed,
  so a wrong result can be proven wrong.
- A test is never added because a competitor fails it, nor removed because WorldSwitch
  fails it.
- **v1.2.** Rules 36–46 were written during the accounting audit of v1.1, after Chunker
  1.20.0 had been measured under v1.1; each is listed with its effect on both converters.
  `reports/freeze/FREEZE-v1.2.json` fixes them before any converter is measured under
  v1.2. A defect of the oracle found after that freeze is reported separately and never
  changes v1.2 results.
- **v1.3.** Rules 47–52 correct the four oracle defects found after the v1.2 freeze
  (F10 player items, F11 `repair_cost`/`damage` 0, F12 double chests, F13 no structure
  family). They were written after WorldSwitch (several builds) and Chunker 1.20.0 had
  been measured under v1.2, and while a WorldSwitch build that fixed the structure defects
  it describes was being prepared; each is listed with its effect on both converters.
  `reports/freeze/FREEZE-v1.3.json` fixes them before the final comparison is graded.
  v1.2 results are kept as they were graded.

## 9. Reproducibility

[`REPRODUCING.md`](REPRODUCING.md) gives every step: sources and hashes, converter
versions and options, how to rerun the oracles, how to compare with the published
results. The oracles never import a converter's code.
