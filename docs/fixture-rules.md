# MCCB v1.1 — fixture and comparison rules (as amended by v1.2 and v1.3)

This document is the normative description of what every MCCB v1.1 assertion checks.
The code in `tools/` implements it; if the two disagree, that is a bug to report, and
the published results say which version of the code produced them.

Vocabulary: a **subject** is one thing in a source world (a block at a position, an
entity, a gamerule…). An **assertion** is one aspect of a subject (`subject#aspect`)
measured at up to three **levels**: `direct`, `behavior`, `roundtrip`
(METHODOLOGY.md §2). Each aspect carries, in the fixture file, a pre-declared
expectation code per level, written when the fixture was generated from the source
world — never after looking at an output.

Expectation codes:

| Code | Meaning |
|---|---|
| `EQUIV`, `EQUAL`, `TEXT_EQUAL`, `NEAR`, `RULE`, … | evaluated with the rule of the family (below) |
| `NA:<reason>` | NOT_APPLICABLE, declared in advance (the target edition has no counterpart) |
| `NE:<reason>` | NOT_EVALUATED, declared in advance (MCCB v1.1 has no neutral rule) |
| `CROSS:<target>` | the counterpart lives in another family in the other edition (item frames) |

---

## 1. How worlds are read

- **Java worlds (sources and outputs)** are read after `tools/java/src/MccbNormalize.java`,
  which runs Mojang's own code of the reference version (Java 26.3, DataVersion 5023):
  the world-upgrade file migration (`FileFixerUpper`) and the DataFixerUpper for every
  chunk, entity chunk, POI chunk, player and saved-data file. This is what the game does
  when it opens a world. If the file migration refuses the world, the world "does not
  open": every direct assertion of that run is FAIL (`…world-opens`).
- **Java block entities** are then loaded and saved back by Mojang's own block-entity
  code (same program; registries from `VanillaRegistries.createWorldLookup()` and the
  item-component initialisers, as the server has them). A block entity the game would not
  load — unknown type, or a block at its position that is not valid for its type — is
  removed, as the game removes it at chunk load. A loaded one is replaced by what the game
  would save: codec defaults written, unknown and legacy keys gone, undecodable parts
  skipped (as the game skips them, e.g. an item whose data fails its codec, or an item id
  unknown to the game). Only a problem naming a registry that a world datapack can extend
  (a dynamic registry such as enchantments, absent from the vanilla lookup) keeps the
  block entity as stored; an unknown key in a built-in registry (items, blocks…) is a real
  failure. Every removal, problem and kept-as-stored
  case is listed in the normalisation report of the world. Entities are not loaded this
  way (it needs a running level).
- **Text** is read as the reference game reads it: a string is literal text; only a
  text *compound* is interpreted (`{text:"x"}` → `x`). Legacy `§x` formatting codes are
  removed before text is compared (both editions render them as formatting, not text).
- **Java item stacks** are read with the 26.3 codec's fields and defaults: `count`
  (default 1) and `components`. Keys of the pre-1.20.5 layout (`Count`, `tag`) that the
  DataFixer left in place are ignored, as the game ignores them.
- **Bedrock worlds** are read as stored (LevelDB copied to a scratch folder first).
  Blocks: sub-chunk format 8/9, layer 0 = block, layer 1 = water-logging layer.
  Entities: `actorprefix` + `digp` records, and legacy `0x32` records.
- **Representations normalised on reading** (same code for every converter):
  - Bedrock mount saddles: the `Saddled` flag, and the first `ChestItems` slots, read as the
    Java equipment slots `saddle` / `body` by species (rule 55): horse (and skeleton / zombie
    horse) slot 0 saddle, slot 1 armour (observed in the hand-built B02 world); donkey and
    mule slot 0 saddle, slots 1–15 the chest (B02 donkey: 16 entries); llama / trader llama
    slot 0 carpet; camel slot 0 saddle, slot 1 `body` (no native example).
  - Bedrock campfires keep their four positions as `Item1`…`Item4` (no `Items` list): read as
    slots 0–3, Java slot i ↔ `Item(i+1)` (rule 56).
  - Bedrock player position: `Pos.y − 1.62` (Bedrock stores the eye position).
  - Java parrots on a player's shoulder (`ShoulderEntityLeft/Right`, stored inside the
    player data) are read as entities at the player's position + 1.4 (Bedrock stores them
    as actors riding the player).
  - Java block states are completed with the registry default of each property
    (a palette entry without a property means "the default value").

## 2. Which subjects exist (derived from the SOURCE world only)

| World | Block subjects | Other subjects |
|---|---|---|
| J01@1.1 | every non-air block in the boxes of its own `specification/LAYOUT.json`: state matrix (1000..1359, 80, 1000..1359) and block-entity fixtures (998..1030, 79..80, 1458..1474), plus every absolute-coordinate `setblock` target of its datapack functions | all block entities, container stacks, entities, world data, scoreboard, player, and every non-empty chunk of the datapack dimension `mccb26:states` |
| J02, J03, J04 | every absolute-coordinate `setblock` target of the build functions shipped in the world's datapack (`fill` = support geometry, excluded) holding a non-air block in the source | same families |
| B01, B02 | every non-air block above the superflat terrain (y > −61) | same families |
| B03 | every absolute-coordinate `setblock` target of the behaviour-pack functions (with `execute in <dim>`) holding a non-air block in the source | same families |
| REAL_WORLD_SURVIVAL worlds (R01@1.0, measured privately) | every non-air block of a **sample of whole sub-chunks** (16×16×16), drawn by SHA-256 of `salt\|dim\|cx\|sy\|cz` (first 4 bytes, unsigned, modulo N = 0), in two strata fixed before any output was examined: *uniform* — 1 sub-chunk in 4 096 anywhere; *built* — 1 in 64 of the sub-chunks that hold at least one block entity | **all** block entities, container stacks, entities, players, world data and scoreboard (no sampling) |

A declared case whose position holds nothing in the source world is **not** a subject:
it is listed in `reports/source-validation/` (for B01 and B03 this is the majority of the
declared palette; see WORLDS.md). Converters are never judged on content the source
world does not contain.

Declared in advance for every family, at the direct level only (the round trip is
always judged):

- a subject located in a Java datapack dimension is `NA:bedrock-has-no-custom-dimension`
  (for the player: position, dimension and spawn point);
- a subject in the Java Nether at y ≥ 128 is `NA` (Bedrock's Nether ends at y = 127,
  measured on the native B03 world: highest Nether sub-chunk index 7);
- a block entity, stack or entity that is **natural content** (not at a position placed
  by the world's generator) in a chunk whose generation is incomplete (Java `Status` ≠
  `minecraft:full` or proto-chunk entities; Bedrock `FinalizedState` ≠ 2) is
  `NE:natural-content-in-incomplete-chunk`: MCCB does not define the correct conversion
  of a half-generated chunk.

**Unfinished chunks missing from the output (rule 480, both levels).** A Java source chunk whose
generation never finished (`Status` ≠ `minecraft:full`) and where no player ever stayed
(`InhabitedTime` = 0) is **removed from the counts** (`NE:unfinished-source-chunk-generated-by-target-game`)
when a converter does not write it, provided the output keeps the same seed, generator and structure
setting: the game generates the chunk again when a player gets there. This applies to every converter.
A structure crossing that chunk is judged separately (rule 483): its pieces are removed from the counts
only if the game can place them again, that is if the structure's start is still in the output or its
chunk is regenerated too. Otherwise the structure is a loss; the few blocks it had there are not counted
one by one (one case: UMT, J03, about 350 blocks of a mineshaft).
Limits: the regenerated chunk is not compared block by block (on Bedrock, trees, ores and structures may
differ), and a converter that does write these chunks gets no credit for it. A finished chunk, a visited chunk, or a changed seed or generator is a
loss, and every block, block state and biome cell of the chunk counts (rule 479).

**Added pack that gives the host's pets back (rule 481, direct level, Bedrock → Java).** Runs give the
converters no Java account, so a pet can only be written with a provisional owner. An added data pack
whose only change is to give the pets of the output's **host player** to the nearest player is not
counted as an added pack. This applies to every converter, whatever the pack's name. Any other change,
another player's pets, or the same pack on the round trip (the real owner is in the source) is counted.
Limit: in multiplayer, the first player who comes near a pet receives it, who may not be the host.

**Records the game rebuilds (rule 482).** A block entity missing from the output, while its block is
there and the source record held only default values, is still counted, but in the TECHNICAL class, when
the game was seen to rebuild it with no loss. Bedrock output: empty beehive, empty crafter, default
jigsaw, never-opened ordinary vault, creaking heart, blank structure block. Java output: empty beehive,
empty crafter, default jigsaw. A vault without its record stays switched off in front of a player in
Java (seen on the 26.3 server): it remains a loss.

**Steps replayed without effect (rule 486).** A Java chunk written one step before the end (`light`)
passes only if it is in the measured list `docs/reference/etapes-rejouees-mesurees.v1.json` (opened on a
real server: nothing added) and its blocks are right. Any other chunk keeps the minor gap.

**Occupied beds (rule 488).** Java to Bedrock only: a bed saved with `occupied=true` may be written free.
Bedrock never frees a bed written as occupied without its sleeper (official server 1.26.70.3: 0 villagers
asleep out of 8 when copied, 8 out of 8 when freed). A plain copy still passes, for every converter, even
though that bed can no longer be used. A free bed written as occupied is a loss.

**Names of scheduled fluid updates (rule 489).** Bedrock has two names for each fluid (`lava` and
`flowing_lava`). On the round trip, an update that carries the name of the block in its own cell is the
same update under either name. An update that carries the other name is lost: the flow stays frozen
(official server 1.26.70.3: 7 blocks out of 21, against 21 out of 21).

**Known limits of the counts.**
- Worlds are graded as written by the converters, not after being played. A WorldSwitch J02 world opened
  and saved by Bedrock, then converted back, shows 94 more major gaps (some are only simulation, some
  are real, such as item frame names); the other converters were not measured this way.
- At the first opening of B03, Java decorates 147 edge chunks again (18,758 blocks), whatever the
  converter: not counted.
- Packs added to a **Bedrock** output are not judged (WorldSwitch adds some on J01 to J05, all creative
  worlds with commands).
- A `NoAI` creature written with speed 0 can still move on Bedrock (97 of 239 seen moving): the missing
  flag is counted in the NORMAL class, since Bedrock has no such flag.

## 3. Families

### 3.1 `block` — a block at a position

| Aspect | Direct | Round trip |
|---|---|---|
| `identity` | target block name ∈ the equivalent set of the identity reference (`docs/reference/identity-equivalence.v1.json`); air or another name = FAIL; edition-only source = NOT_APPLICABLE; chunk missing = FAIL | same name |
| `state` (blocks with properties) | **Since MCCB 2026-12 (constat A-6), judged by the neutral state table** (`tools/lib/etats-geyser.mjs`: GeyserMC tables Java 26.3 ↔ Bedrock 1.26.60, Bedrock registry 1.26.70, defaults measured on the official server). J → B: each key of the expected Bedrock state equal in the output (omitted key = official default); B → J: the Java state of the output is one of the Java states the table sends to the source Bedrock state. Not judged (named in the evidence): Java properties without Bedrock reference (`CLES_RECALCULEES_JAVA`: neighbour shapes, redstone signals, transient states), Bedrock keys of `NON_JUGE` / `CLE_B_DERIVEE`, Bedrock states without Java carrier (`ETATS_B_SANS_PORTEUR_JAVA`); a state the table only approximates: NOT_EVALUATED (`state-not-in-neutral-table`); block lost or replaced by a block the identity reference does not admit = FAIL (`block.state.direct.block-lost`, R122d-ETAT, user decision); chunk missing = FAIL | full state equal (Java: registry defaults applied on both sides; Bedrock: official defaults). Java source: only the TRANSIENT states reset by a scheduled tick differ (`CLES_DERIVEES_RETOUR_JAVA`, list below) → ADAPTED; neighbour and redstone properties are JUDGED (R122b-C1: the official Java 26.3 server keeps them at chunk load). Bedrock source: only keys the official Bedrock server recomputes at load, or that were not measured, differ → ADAPTED (`cleBDeriveeAuRetour`, R122c-B10). A key present on one side only, without default → NOT_EVALUATED (`state-key-omitted-engine-default-unknown`). Anything else → FAIL |
| `waterlog` (water-logged sources) | Java→Bedrock: layer 1 is water. Bedrock→Java: `waterlogged=true`; if the KEPT Java block has no `waterlogged` property → NOT_APPLICABLE; block lost or replaced by a block the identity reference does not admit → FAIL, as in the other direction (R122c-P2W) | same water-logging; Java source: lost water counted here only, not again in `state` (R122b-P2G) |

Java properties not judged at the forward step B → J (`CLES_RECALCULEES_JAVA`) — EXCEPT, since R122d-A1, wall connections and `up`, fence gate `in_wall`
and comparator `powered`: the Bedrock source keeps them (wall connections and post, `in_wall_bit`, `output_lit_bit`, R122c-B10), so they are judged by
comparing those kept keys with the table image of the Java output (`ecartsGardeesBJ`). The others: stairs `shape`;
fence / pane / bars / wall connections and `up`; redstone wire connections and `power`; note block `instrument`; tripwire
connections; chorus plant connections; fire faces; leaves `distance`; `snowy` of grass/podzol/mycelium; repeater `locked`;
campfire `signal_fire`; fence gate `in_wall`; vine `up`; `enabled`, `triggered`, `power`, and `powered` except the lever;
`lit` of redstone lamps and torches; scaffolding `bottom`; transient states (sculk sensor phase, big dripleaf tilt, short
piston head, sculk shrieker `shrieking`, crafter `crafting`, suspicious sand / gravel `dusted`, sculk catalyst `bloom`, barrel `open`, R122d-A3).

Java properties DERIVED at the Java round trip (`CLES_DERIVEES_RETOUR_JAVA`) — states the game resets by a scheduled tick
(classes of the 26.3 jar, docs/reference/java-ticks-transitoires-26.3-r122c.txt): `powered` of buttons (ButtonBlock), pressure
plates `powered` / `power` (BasePressurePlateBlock), tripwire and hook (TripWireBlock, TripWireHookBlock), observer
(ObserverBlock), detector rail (DetectorRailBlock), lightning rods (LightningRodBlock), lectern (LecternBlock); target `power`
(TargetBlock); sculk sensor phase and `power` (SculkSensorBlock); sculk shrieker `shrieking` (SculkShriekerBlock); crafter
`crafting` (CrafterBlock); suspicious sand / gravel `dusted` (BrushableBlock); big dripleaf `tilt`; short piston head; since R122d-A3
(docs/reference/java-ticks-transitoires-26.3-r122d.txt) sculk catalyst `bloom` (SculkCatalystBlock), barrel `open` (BarrelBlock, ContainerOpenersCounter) and
daylight detector `power` (recomputed every 20 ticks by its block-entity ticker).

Bedrock keys JUDGED at the forward step J → B — also when the output uses another admitted name (comparator, R122d-A2) — although they are in `NON_JUGE` (R122c-A1, kept by the game at load, not transient; value
of the table for the source Java state, key absent from the table = not judged): wall connections and post, fence gate `in_wall_bit`,
comparator `output_lit_bit`.

Bedrock keys DERIVED at the Bedrock round trip (and not judged forward): sculk catalyst `bloom`, barrel `open_bit` (R122d-A3; `open_bit` of doors and trapdoors stays judged), leaves `update_bit`, the TRANSIENT kept keys (`button_pressed_bit`, `powered_bit` of
tripwire, observer and lightning rods, pressure plate `redstone_signal` — user decision, symmetric), and the keys of `NON_JUGE` that the official server
recomputes at load (redstone wire and daylight detector `redstone_signal`, `triggered_bit`, `rail_data_bit`, hopper
`toggle_bit`) or that were not measured (`minecraft:corner`, `minecraft:connection_*`, bell `toggle_bit`, `update_bit`,
`stability_check`, `suspended_bit`, sculk phase, dripleaf tilt, `locked`, `bottom`, `active`, `crafting`,
`brushed_progress`). JUDGED (kept by the server at load and not transient, docs/reference/bedrock-recalcul-chargement-1.26.66-r122c.txt):
wall connections and post, fence gate `in_wall_bit`, comparator `output_lit_bit`.

Legacy Bedrock palette entries: a source block whose name the current game no longer
defines, or which carries a state its block no longer has (e.g. `stone` with
`stone_type=granite`, `planks` with `wood_type`), is upgraded by the game when the chunk
loads; MCCB has no neutral upgrade table, so its identity and state are NOT_EVALUATED at
both levels (`legacy-bedrock-block-entry-no-upgrade-reference`). "Current" = the block
list and state keys of `@minecraft/vanilla-data` used to build the registry (1.26.40 for the registries of B01–B03, J02–J05,
1.26.70 for J01 — recorded in each registry header `bedrock_reference`); the evaluation reads 1.26.70. Checked on 19/12/2026
(R122c): the 1.26.70 list gives the same « legacy » marks for every block subject of B01–B03 (no difference).

Derived Java identity (one Bedrock block, two Java blocks chosen from the neighbour
above): `kelp` ↔ `kelp_plant`, `weeping_vines` ↔ `weeping_vines_plant`,
`twisting_vines` ↔ `twisting_vines_plant`, `cave_vines` ↔ `cave_vines_plant`. A round
trip that returns the other member of the pair is ADAPTED (identity and state).

### 3.2 `block_entity` — data attached to a block (not the container items)

| Aspect | Direct | Round trip |
|---|---|---|
| `presence` | a block entity exists at the position; NOT_APPLICABLE when the source kind has no block entity in the other edition (Java: test blocks; Bedrock: FlowerPot, Music, Cauldron, ItemFrame, GlowItemFrame, PistonArm, Lodestone, NetherReactor, ChemistryTable, ChalkboardBlock, Bed, SporeBlossom) | same block-entity id |
| `custom_name` | same text (an empty stored name is no name: no assertion) | same text |
| `sign_text` | same lines, front and back (trailing empty lines ignored) → PASS; the same words broken into lines differently → ADAPTED (Bedrock wraps sign text itself, Java has 4 fixed lines) | same lines |
| `sign_flags` | same glowing (front/back) and waxed flags | same |
| `sign_color` | NOT_EVALUATED (no colour mapping in v1.1) | same colours |
| `command` | see table below | identical command text |
| `command_flags` | same `auto` and `TrackOutput`; NOT_EVALUATED when the target command is empty (`flags-moot-command-removed`) | same |
| `lectern_book` | same page texts | same |
| `record` | jukebox record identity equivalent | same item |
| `data` | NOT_EVALUATED | every stored key equal (volatile keys excluded: `x y z keepPacked isMovable`, and `Items`, judged per stack) — strict first, then semantic (§4); otherwise PARTIAL (the block entity exists, some data differs) |

Direct `command` rule, from the classification **declared by the source world** (J04:
each station's book and sign; other worlds: none):

| Declared | Target empty | Target identical to source | Target different |
|---|---|---|---|
| `DIRECT` | FAIL | PASS | NOT_EVALUATED (`translated-command-correctness-needs-runtime`) |
| `ADAPTABLE` | FAIL | NOT_EVALUATED | NOT_EVALUATED |
| `NO_EQUIVALENT`, `ROUND_TRIP_ONLY` | NOT_APPLICABLE | NOT_APPLICABLE | NOT_APPLICABLE |
| none (support commands, J03, B03) | NOT_EVALUATED (`command-removed-equivalence-undeclared`) | NOT_EVALUATED | NOT_EVALUATED |
| source empty | PASS if target empty, else FAIL | | |

Whether a translated command WORKS is a behaviour question; commands are not run.

Since R127 (rules 364, 369, 370, 375 to 377, 380), Java → Bedrock, whatever the declaration above when it leaves the case open:

| Target command | Verdict |
|---|---|
| translated, but data written by the source is absent from the text (entity or block NBT, item components, click and hover events) | PARTIAL (`data-lost`), names of the lost data in the evidence: ordinary loss if a structure template can hold one of them (tags, name, item, trades, sign text), otherwise without a solution, class NORMAL |
| `structure load` of a template stored in the world | the template is opened: PASS if it holds everything, at the same place; PARTIAL if data are missing or misplaced; FAIL if it is absent or does not hold the creature, item or block |
| `function` of an embedded pack | judged on the reviewed content of the function, never on its name; FAIL if no active pack defines it |
| `summon text_display`, lost or carried by a pack | NOT_APPLICABLE for everyone |
| empty, or refused by the game, although its main effect can be written in Bedrock (the creature without its data, for example) | FAIL, ordinary loss |
| `function` copied as it is, defined by no pack of the output | FAIL without a solution, class NORMAL — the same as an empty command |
| anything whose translation has not been studied | NOT_EVALUATED |

A loss without a solution (METHODOLOGY § 5) carries `sans_solution: true` in its evidence and is sorted in the impact class NORMAL; it exists at
the direct level only.

### 3.3 `item_stack` — one stack in a container block entity

| Aspect | Direct | Round trip |
|---|---|---|
| `identity` | an item of the equivalent set in the same container, in the slot holding the same role (rule 53: same slot number, except the brewing stand — Java 0–2 bottles / 3 ingredient / 4 fuel ↔ Bedrock 1–3 / 0 / 4); a stack in another slot is FAIL (where it was found is noted) | same id, same slot; a Bedrock stack whose `aux` has no assertion of its own (aux 0) must also come back with the same aux (rule 59) |
| `count` | same count | same count |
| `component:<name>` (one per stored Java component; for Bedrock sources, one per tag field with a rule) | rule below, else NOT_EVALUATED (`no-mccb-v1.1-rule-for-this-property`) | component equal (strict, then semantic) |
| `tag`, `aux` (Bedrock sources) | NOT_EVALUATED | equal |

Java targets: `repair_cost` and `damage` default to 0 and the game does not save them at
0; a source value 0 against an absent Java component is PASS (`…java-default-0`). Rule 48
(v1.3): the same holds in both directions and in the round trip — a value 0 and an absent
value are the same state (`…default-0`).

**Double chests (rule 49, v1.3).** A double chest is ONE container for the player: 54
slots, the first half shown in slots 0–26. Java shows first the chest whose block state
`type` is `right` (its partner is at `facing` turned counter-clockwise); Bedrock shows first
the chest whose block entity has `pairlead` = 1 (recent Bedrock keeps `pairx`/`pairz`/
`pairlead` on that chest only; the other half is the neighbour pointing to it). When the
source stack is in one half of a double chest, and the chest at the same position in the
observed world is also one half of a double chest, the stack is looked for in the combined
container at slot `slot + 27 × half`. Otherwise a chest is read on its own, as before. The
order in which the two block entities are stored or read is not state: the same 54 slots
shown are equal whatever block holds which half. A Bedrock pair with no unique lead (no
chest with `pairlead` = 1, or both, or two chests claiming the same partner) shows its
halves in an order MCCB cannot tell; so does a chest that CARRIES pair markers whose pair is
not valid (Java `type` left / right with the partner missing, of another block, of the same
type or facing another way; Bedrock `pairx` / `pairz` pointing to a missing, non-adjacent or
non-chest block; or Bedrock markers that do not form one consistent pair: `pairx` or `pairz`
alone, `pairlead` alone, a partner carrying markers that do not point back, two leads, no
lead, two claimants) — such a chest is never read as a single chest. Three states are kept
apart: single chest (no pair marker), valid pair, undetermined pair. A stack whose source
chest was an undetermined pair, or whose target chest is one (whatever the source), is
NOT_EVALUATED (`double-chest-half-order-undetermined`) when found in its local slot of either
half, never PASS; elsewhere it is FAIL. Only a chest with no pair marker (and not claimed by a
neighbour) is a single chest. A stack found in the same local slot of
the other half is a FAIL with the evidence `double-chest-halves-shown-in-other-order`. A
block-entity kind with no counterpart in the target edition (item frames, flower pots…)
has its `custom_name` NOT_EVALUATED in direct (the name moves to another family). When
the identity reference does not know the source item, a different item in the slot is
NOT_EVALUATED (a correctly renamed item cannot be told from a wrong one); an empty slot
is FAIL.

Component rules (Java ↔ Bedrock): `custom_name` ↔ `display.Name` (text), `lore` ↔
`display.Lore` (lines), `damage` ↔ `Damage`, `unbreakable` ↔ `Unbreakable`,
`repair_cost` ↔ `RepairCost`, `trim` ↔ `Trim` (material and pattern names),
`dyed_color` ↔ `customColor` (RGB), `written_book_content` ↔ `title`/`author`/`pages`,
`writable_book_content` ↔ `pages`.

### 3.4 `entity`

A Bedrock actor record that no chunk's actor list (`digp`) references is not loaded by
the game: in a source it stays a subject but every aspect is NOT_EVALUATED
(`bedrock-actor-not-referenced-by-any-chunk`); in a target it is not a candidate for
matching.

Matching (deterministic, one-to-one): round trip — same UUID first; both levels — same
custom name, then the nearest free entity of an equivalent type in the same dimension
within 2.0 blocks (direct) / 0.75 block (round trip).

| Aspect | Direct | Round trip |
|---|---|---|
| `identity` | a matched entity of the equivalent type exists; edition-only type → NOT_APPLICABLE; Java item frames → a `frame`/`glow_frame` block at the frame's block position | same type |
| `position` | Δx, Δz ≤ 0.5 and Δy ≤ 1.0 | all ≤ 0.01 |
| `custom_name` | same text | same text |
| `baby` (babies) | target is a baby | same |
| `health` (living entities only) | \|Δ\| ≤ 0.5; target storing no health value → NOT_EVALUATED | \|Δ\| ≤ 0.001 |
| `tamed` (tamed) | target is tamed; a Bedrock species whose Java counterpart stores no tamed state → NOT_APPLICABLE (Java species that do: subclasses of `TamableAnimal` / `AbstractHorse` in the 26.3 jar — wolf, cat, parrot, nautilus, zombie nautilus, horse, donkey, mule, llama, trader llama, skeleton / zombie horse, camel, camel husk) | same |
| `equipment` | every source item has an equivalent in the SAME slot of the target equipment (rule 53: head … feet, body, mainhand, offhand, saddle; PARTIAL if some) | identical items in the same slots (strict, then semantic §4), and no other item (rule 57: an item the source did not hold → PARTIAL / FAIL) |
| `inventory` | containers a player opens (chest / hopper minecarts, chest boats, chested donkeys, mules, llamas): equivalent items with counts in the same `Slot` (rule 53; chested equines / llamas: numbering across editions not established, a full match is NOT_EVALUATED); other inventories (villager, piglin…, stored without positions by Java): multiset (PARTIAL if some) | identical items in the same slots; unordered for inventories without positions; no other stack (rule 57) |
| `trades` | every source offer exists (first cost, second cost and result: identities and counts — rule 58), any order; extra target offers noted, not penalised. Bedrock source: only the unlocked offers (`tier ≤ TradeTier`) are expected — Bedrock stores every tier in advance | identical offer list, in order, every cost the edition stores (rule 58: second-cost count; Bedrock `buyCountA` / `buyCountB` too). Source offers are read from the fixture's stored `Offers` |
| `data` | NOT_EVALUATED | every stored key equal (volatile keys excluded: position, motion, rotation, UUID, air, fire, fall distance, hurt/death timers, brain memories…), strict then semantic; otherwise PARTIAL |

### 3.5 `world`

`opens_in_reference_game` (behaviour for Bedrock→Java, round trip for Java→Bedrock→Java):
Mojang's world-upgrade file migration of Java 26.3 accepts the world.

Direct mappings: level name; seed (64-bit value); game type (Java 0/1/2/3 ↔ Bedrock
0/1/2/6); difficulty; hardcore; commands allowed; spawn (x and z); time of day
(`% 24000`); raining; thundering; gamerules through `tools/reference/gamerules.v1.mjs`
(same meaning and unit only; different unit → NOT_EVALUATED; edition-only →
NOT_APPLICABLE). Java world border, scheduled functions, custom clocks, custom boss
bars, random sequences, stopwatches, data packs → NOT_APPLICABLE in direct, compared in
round trip. Java forced chunks ↔ Bedrock ticking areas → **ADAPTED** when every forced
chunk is covered (PARTIAL: some, FAIL: none), and the reverse.

### 3.6 `scoreboard`

Objectives (presence, display name), scores (value), display slots (`list`, `sidebar`,
`below_name` ↔ `belowname`). Non-`dummy` criteria and Java team-coloured sidebars →
NOT_APPLICABLE. Scores held by entities (UUID) or Bedrock players → NOT_EVALUATED in
direct (identity not mappable). A Java name found only as a Bedrock player entry →
NOT_EVALUATED (`holder-mapped-to-player-identity`).

### 3.7 `custom_dimension`

Every non-empty chunk of a Java datapack dimension: direct NOT_APPLICABLE; round trip:
every section's full block states equal (PARTIAL: some sections differ, FAIL: chunk
missing or all sections differ). Since R122d-A4, a section whose only differences are the ones the
Overworld terrain admits at the Java round trip (transient states `CLES_DERIVEES_RETOUR_JAVA`, plant head ↔ body)
is conform (cell-by-cell comparison with the reopened source, whose hash must match the registry).

### 3.8 `player`

Host player (Java: `singleplayer_uuid` file; Bedrock: `~local_player`): position, dimension,
game mode, health, food, XP level, inventory / ender chest / armour (rule 53: position by
position — `Slot` 0–35 / 0–26, armour and offhand by slot name; round trip strict then
semantic §4; armour of a v1.3 fixture, which did not record the slot name: a full match is
NOT_EVALUATED; round trip: no stack the source did not hold either, rule 57), spawn point. Other stored players: round trip only
(their identity cannot be mapped across editions).

Game mode, direct: Bedrock `PlayerGameMode` 5 means "the world's default game mode" and is
compared as the world's `GameType`; round trip: the stored value.

Spawn point, direct: PASS when the target stores the same respawn **block** (x, y, z) —
Java `respawn.pos` ↔ Bedrock `SpawnBlockPosition{X,Y,Z}`, the only position both
editions store with the same meaning — or the same (x, z) spawn position; otherwise
FAIL. Bedrock also stores where the player reappears (`SpawnX/Y/Z`, e.g. above the bed
foot); Java does not. Round trip: both Bedrock positions (or the Java one) identical.

Items (rule 47, v1.3): inventory, ender chest and armour stacks are compared as the other
families compare items (§4, rule 54: a zero or empty value equals an absent key only where
the field's default is demonstrated — item `tag.Damage` / `tag.RepairCost` and an empty
`tag`, components `damage` / `repair_cost` and an empty `components`; an item's
`Block.version` is ignored).

### 3.9 `structure` (v1.3, rules 50–52)

What each edition uses to decide that a position is inside a structure (where its mobs
spawn — blazes, guardians, witches, pillagers…):

- **Java**: the chunk holding the position lists, in `structures.References[id]`, the
  chunks holding the start of structure `id`; the position must lie in the box of one of
  that start's pieces (`StructureManager.getStructureWithPieceAt`). Ocean monuments: at
  load the game rebuilds the monument from the first stored piece's corner
  (`OceanMonumentStructure.regeneratePiecesAfterLoad` → a 58 × 23 × 58 building at y 39,
  read in the 26.3 jar); that building is the box tested.
- **Bedrock**: chunk key 0x39 (spawn areas, type 1 fortress, 2 swamp hut, 3 monument,
  5 pillager outpost) and chunk key 0x77 (the structure pieces present in the chunk; one
  of its boxes is the structure's bounding box cut to the chunk — found geometrically as
  the chunk ∩ the union of the boxes of the connected chunks holding the same structure —
  the others are pieces). Format of both keys: `tools/lib/structures.mjs` (read from every
  record of the corpus; a record that does not fit is reported, never guessed).

Subjects, from the source only:

| Subject | Aspect | Direct | Round trip |
|---|---|---|---|
| `bedrock_zone` (Bedrock source): every 0x39 area and every 0x77 piece whose centre is in a chunk with terrain | `spawn_zone` | rule 50: centre and 8 corners inside a piece of the same structure by the Java rule; PASS 9/9, PARTIAL 1–8, FAIL 0 | the same points covered by a zone of the same key (0x39 same type, 0x77 piece same name) |
| `java_piece` (Java source): every piece of a structure start × every chunk it crosses whose generation reached `features` (monument: the rebuilt building) | `spawn_zone` | rule 51: the centre of piece ∩ chunk covered by a 0x77 piece of the same structure or a 0x39 area of its type. Structures for which no native Bedrock world of the corpus stores data (villages, fossils…): NOT_EVALUATED | the same point inside a piece of the same structure by the Java rule |
| `frontier` (Java source), per dimension: the chunks whose generation had not reached `features` and that hold no block | `generation_frontier` | rule 52: none of them written as a finished Bedrock chunk (FinalizedState 2 or any sub-chunk) — the game would never generate it; PASS none, PARTIAL some, FAIL all | none of them back as a Java chunk at or past `features` |
| `frontier` (Java source), per dimension: the same kind of chunks that already hold terrain | `generation_frontier` | NOT_EVALUATED (rule 38: keeping them half-generated and letting the target generate them are both accepted) | NOT_EVALUATED |

A frontier is one subject per dimension, however many chunks it holds, so that one
repeated behaviour is counted once. Bedrock zones on chunks without terrain are not
subjects (nothing generated there to judge). A 0x39/0x77 record of the source that does not
fit the format is one subject, NOT_EVALUATED at both levels.

### 3.10 Révision du 13/12/2026 (rapport F01–G23, règles 152–174)

Nouveaux sujets et aspects du registre r114 ; ils s'ajoutent aux tables ci-dessus et les remplacent là où elles disent autre chose.

| Famille.aspect | Aller | Retour |
|---|---|---|
| `terrain.water` | eau du bloc conservé (blocs) | Bedrock : couche 1 entière ; Java : jugée par `states` |
| `terrain.states` | états seuls ; sans référence = `not_judged` ; propriétés exclues nommées | idem |
| `block_entity.added` (un par dimension) | bloc-entité d'un type commun là où la source n'en a pas = FAIL ; type propre à l'édition cible : recensé | idem, même édition |
| `world.crash` | sous-chunk à 7 bits par cellule = FAIL critique (plantage mesuré) | idem |
| `world.biome` (monde plat) | biome séparé des couches ; `the_void` = NA | jugé par `value` |
| `world.value` `generator` Nether / End, `categories_java_ajoutees` | NA | définition identique ou standard ; élément, séquence ou bordure ajoutés = FAIL ; compteurs du marchand = `not_judged` |
| `donnees.relation` | même villageois apparié, sinon NE | idem |
| `donnees.record` `__ajouts__` | cartes, dragon ajoutés | + liaisons de portail ; villages recréés par le jeu : `not_judged` |
| `scoreboard.value` `team`, `extras` | NA | identiques |
| `entity_extra.extra` `__autres_dimensions__` | entités de toute dimension que la source n'a pas | idem |
| `structure.spawn_zone`, `spawn_zone_extent` | perte / extension certaine au-delà d'un bloc ; marge = NE avec son volume | exact |
| `item_stack` `component:mccb:potion_personnalisee` | NA (aucun porteur Bedrock) | jugé par le composant |

### 3.11 Révision R122c (contre-audit n° 6, 19/12/2026)

| Famille.aspect | Aller | Retour |
|---|---|---|
| `terrain.biomes` | J → B : les 64 positions Bedrock d'une cellule portent le biome de la cellule Java ; B → J : la valeur Java est l'une de celles de la cellule Bedrock (inchangé) | source Java : biome sans porteur Bedrock (`the_void`, absent du registre Bedrock 1.26.70) NON jugé (`sans_porteur_bedrock_non_juges` ; toutes les cellules ainsi : `biome-without-bedrock-carrier`) ; sous-biomes de l'End (un seul biome Bedrock, `the_end`) jugés par groupe. Source Bedrock : résolution JAVA (cellule 4×4×4) — chaque valeur rendue dans une cellule doit être l'une des valeurs de la source dans cette cellule (une cellule uniforme reste exacte) |
| `custom_dimension.*` | NA | classes de gravité de `terrain.*` (MAJEUR par chunk pour blocs, biomes, génération ; table 1.24) |
| `entity.item_details` | objet au sol perdu : FAIL s'il porte un détail jugeable, sinon NE | idem |
| `player.xp_progress` | progression non écrite par une sortie Bedrock = 0 (composant `minecraft:player.experience`, valeur 0) | idem |
| cellule entière | format de la source non pris en charge (R122b) : UNSUPPORTED ; le tri par gravité et le comparatif écrivent « NON PRISE EN CHARGE » avec le motif et les trois preuves, jamais des compteurs | idem |

### 3.12 Révision R122d (audit indépendant n° 7, 19/12/2026)

| Famille.aspect | Aller | Retour |
|---|---|---|
| `block.state` | bloc perdu ou remplacé par un bloc non admis : FAIL (avant : NE) ; B → J : murs, `in_wall`, sortie du comparateur jugés par l'image de la table | inchangé (bloc perdu : FAIL) |
| `terrain.states` | cellule de bloc perdue ou remplacée : comptée fausse dans `states` comme dans `blocks` (R122d-ETAT) | idem (transitoires, tête ↔ corps exceptés) |
| `block.state` / `terrain.states` | J → B, comparateur sous un autre nom admis : `output_lit_bit` jugé | catalyseur `bloom`, tonneau `open`, capteur de lumière `power` dérivés (ADAPTED) |
| `item_stack.component:minecraft:written_book_content` | inchangé | seul `resolved` différent, aucune page résoluble : FAIL `technical_only` (TECHNIQUE) |
| `custom_dimension.blocks` | NA | exceptions du terrain (transitoires, tête ↔ corps) |
| `entity.item_details` | gravité MAJEURE (table 1.25) | idem |
| `block_entity.data` `allow_op_features` | — | TECHNIQUE sans événement de clic ; MAJEUR avec (table 1.25) |

### 3.13 Révision R122e (erreurs du banc relevées par l'audit des pertes de WorldSwitch, 19/12/2026)

| Famille.aspect | Aller | Retour |
|---|---|---|
| `terrain.water` (et coffre double) | eau d'une cellule Java lue sur l'état COMPLÉTÉ par les défauts de `blocks.json` 26.3 (corail, éventail, cornichon, conduit sans `Properties` = noyés) | idem |
| `entity.data` (tri) | — | clé Java perdue à son défaut prouvé (bytecode ET serveur 26.3), par type : TECHNIQUE (`zero_lost_proven.java`, table 1.26) |
| `entity.data` (détail des clés) | — | drapeau de persistance sur un type qui ne le lit pas (Java hors `Mob`) ou sans `minecraft:despawn` (Bedrock) : TECHNIQUE ; `MarkVariant` 1 / `StrengthMax` 5 du lama de marchand : TECHNIQUE ; armure reposée (cube de magma, lapin tueur) : TECHNIQUE ; passagers : clés au défaut prouvé et minuteries −1 sans effet ; TNT `block_state` même état : TECHNIQUE |
| `entity.data` (règles croisées) | villageois : persistance non jugée ; lama, lama de marchand : vitesse d'espèce Java 0,175 ↔ Bedrock 0,25 | — |
| `block_entity.sign_color` | couleur Bedrock décodée avec les couleurs DIFFUSES des teintures (DyeColor 26.3) | inchangé |
| `player.inventory` / piles | `count` absent ≡ 1 à toute profondeur | idem |
| `*.data` (tri) | — | `HasTicked`, `wasOnGround`, `EatingHaystack`, `speed_multiplier` TRANSITOIRES ; `LastExecution`, `total_brew_time`, `total_fuel` TECHNIQUES |
| `block.state` / `terrain.states`, feuilles Java `distance` | B → J : jugée contre la distance que le jeu recalcule dans la sortie (`lib/feuilles.mjs`) | égale à la source OU à la distance recalculée dans la sortie ; indéterminable : non jugée (R122e-F). Dans les deux sens, de 1 à 6 toutes les valeurs ont le même effet : seul un écart qui met en cause la valeur 7 compte (R127-10) |
| `entity.data` lama, lama de marchand | vitesse : équivalence PAR ESPÈCE (décision), Java 0,175 ≡ Bedrock 0,25 ; vitesse personnalisée comparée | — |

## 4. Semantic equality (second chance, round trip)

Applied only after strict typed equality failed, and reported with the rule suffix
`.semantic-equal`: a text compound that is only `{text:"x"}` ≡ `"x"`; the width of a numeric
SCALAR ignored for equal values (`1b` ≡ `1s` ≡ `1` ≡ `1L`, `1.0f` ≡ `1.0d`), compared EXACTLY (integers by their exact value — a
long keeps all its digits: 2^53 + 1 is not the double 2^53 — other numbers by their exact
shortest decimal form) — but a byte, int or long ARRAY is never equal to a list (structural
types kept); key order ignored. The canonical form tags every value with its kind (compound,
list, each array type, number, string), so no stored value can be read as another kind. Rule 54 (v1.3
closure): it is computed from the TYPED stored value (`lib/nbt.mjs` `gameRead`) and is DEFAULT-DENY — an empty compound, an empty list, 0,
`""` and `false` are values, never equal to an absent key, except the field-specific defaults
of `KNOWN_DEFAULTS` (exhaustive list): Bedrock item `tag.Damage` 0 and `tag.RepairCost` 0
and a `tag` left empty (rule 39); Java item components `minecraft:damage` 0 and
`minecraft:repair_cost` 0 and an empty `components` (rules 2, 24, 48); Bedrock block entity
`BlockEntityVersion` 0. An item's `Block.version` is ignored; two encodings of an EMPTY
Bedrock stack (`Name` "" or `Count` 0) in a list of items are one value. The item rules apply
only where the extraction path says the value IS an item, never because a compound looks like
one (`minecraft:custom_data`, a marker's `data` may hold anything): the held / player / stored
items themselves, and in entity or block-entity data the keys of `ITEM_PATHS` — Java entity
`equipment.*`, `Inventory[]`, `Items[]`, `Item` (and riders in `Passengers[]`); Bedrock actor
`Armor[]`, `Mainhand[]`, `Offhand[]`, `ChestItems[]`, `Inventory[]`, `Item`; Java block entity
`Items[]`, `Book`, `RecordItem`, `item`; Bedrock block entity `Items[]`, `book`, `RecordItem`,
`item`, `Item1`…`Item4`. An item anywhere else (trade offers, an item inside another item) gets
no item rule: it is compared as stored. (Exception: `world` saved data are still
compared with the v1.1 semantic form, empties dropped — their fixtures keep only that form.)

## 5. What is never done

- No assertion is added, removed or reclassified because of a converter's result after
  the freeze (METHODOLOGY §8). Changes made before the freeze are logged in
  `docs/rules-changelog.md` with their effect on WorldSwitch.
- No converter's code, mapping table or self-report decides a status.
- No output is modified before analysis.
