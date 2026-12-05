# Phase H1 Gameplan — Settling

Dec 5, 2026 · drafted by Claude for review

## Summary

History's first version. When a world is made with a run-to year, its towns, states and cultures come from a
simulation run forward on the finished terrain, one year at a time, in place of AFMG's. Each culture starts with
one capital; towns grow, send settlers, and hold the land around them; strife sets fast-growing peoples back.
AFMG's later steps then lay routes, provinces and religions around the towns history placed.

The design is `docs/history-design.md`. Read it first. Where it and this gameplan disagree, this gameplan wins,
because it was written after the prototype.

**This is the phase the user will tune.** Every number below is a starting value in the pack. The work is done
when the loop runs in the app and the user can change a number in a YAML file, make a world, and watch the
result on a year slider.

## Already tried, outside the repo

Both halves were prototyped on AFMG 1.161 terrain before this was written. The code is in `docs/prototypes/`:

| File | What it is |
| --- | --- |
| `h1_settling.py` | The yearly loop: site scores, capitals, grow, strife, found, claim. Port this |
| `h1-afmg-handover.ts` | History's result handed to AFMG's later steps. Port this |
| `h1-dump-terrain.ts`, `h1_render.py` | Write a world's terrain for the Python; draw the sheets |
| `h1-continents.png`, `h1-archipelago.png` | Years 0 to 1,000 with four peoples, beside AFMG's own towns |

**Reference figures.** Seed 1127, `continents`, 10,000 points (6,190 cells, 4,416 land), the numbers in "The
pack" below, humans only with strife off, so that nothing is random:

| Year | Towns | Habitable land claimed |
| --- | --- | --- |
| 0 | 13 | 4.8% |
| 100 | 16 | 12.4% |
| 200 | 37 | 20.4% |
| 300 | 139 | 44.3% |
| 400 | 383 | 70.2% |
| 500 | 565 | 88.2% |
| 600 | 632 | 91.7% |

Largest town 71,667, median 1,629. The port will not match these to the digit (ties in the search break
differently), but it must be close: see step 2.

With four peoples and strife (three seeds), year 1,000 on that map: about 80% of land claimed, about 500 towns,
and every people holding between a tenth and a third of it.

**The handover, as tried:** a 600-year history of four peoples (371 towns, 13 states) on the same world.

- Every town kept its cell, population and state. Every town ended on a route. Every cell kept history's state.
- Names came from each culture's name base: Claywich and Aldredsworth (`english`), Khizduzad (`dwarven`),
  Langa Mindolmo (`quenya`), Gurkutarsh (`orc`).
- Our importer read the export with no warning, and every population exactly.
- All 371 cities were made. Six layouts were made (two cities over 30,000, a port town, two villages, a walled
  town) and each kept every invariant.

**Three things the prototype changed in the design.** They are already in this gameplan and in the design doc.

1. A town's claim is a bounded local hinterland. As first written (claim grows with population, capacity is the
   claim) no town ever filled up, and each state stayed one giant town.
2. Strife is in H1. Without it the fastest-growing people takes four fifths of every mixed world. A flat yearly
   loss does not help; a setback whose chance rises with a state's size does.
3. Growth rates are close together (0.6% to 1.4%). At the first table's rates elves barely founded a second
   town in a thousand years.

## Decisions this plan assumes

Say so before starting if any is wrong.

- **A people is a species of the pack, for now.** The design says a culture is a pack paired with a name base.
  The server loads one pack, and the pack already has species (`species.yaml`, `cultures.yaml`). So in H1 a
  people is an entry in the pack's new `history.yaml` that names a species and the name bases it may use.
  Separate packs per people is a later phase; nothing here blocks it.
- **Peoples other than human are placeholders.** Orc, dwarf, gnome, elf and drow get history numbers and name
  bases, and name `human` as their species, so their towns are made with human households until the user
  writes those species. Mark them for review in the file's header, as `specialties.yaml` does.
- **A world without a run-to year is made as today,** by AFMG's whole pipeline. Every existing fixture and test
  keeps its bytes.
- **The year's length (364 days) is not in this phase.** It touches the clock and daily life. History counts
  whole years.

## What to build

### 1. The pack: `history.yaml`

A new optional pack file (`OPTIONAL_PACK_FILES`). Without it a pack has no history, and the form does not offer
a run-to year. Schema first. Starting values, all from the prototype:

**Per people:**

| People | Species | Name bases (AFMG IDs) | Growth a year | Strife |
| --- | --- | --- | --- | --- |
| human | human | `english`, `gothic`, `roman`, `human-generic` | 1.0% | 0.030 |
| orc | human (placeholder) | `orc` | 1.4% | 0.075 |
| dwarf | human (placeholder) | `dwarven` | 0.8% | 0.015 |
| gnome | human (placeholder) | `gnome` | 0.8% | 0.015 |
| elf | human (placeholder) | `quenya`, `sindarin` | 0.6% | 0.006 |
| drow | human (placeholder) | `dark-elven` | 0.6% | 0.006 |

Strife is the chance in a year that a state of this people with 20 towns has a strife; it scales with the
state's number of towns and is capped at 0.5.

**Per people, the settling weights** (the same for all six to start; they are per people so that the user can
make dwarves like mountains):

| Weight | Value |
| --- | --- |
| Habitability by biome | AFMG's biome habitability (`HAB` in the prototype) |
| Best temperature, and falloff | 8 to 24 °C; score falls to nothing 18 °C outside it |
| River | ×1.6 at full flow (flux 120 or more), less for a smaller river, never under a quarter of the bonus |
| Coast | ×1.15 |
| Hills (height 35 and up), mountains (50 and up) | ×0.75, ×0.35 |
| Least score a town can stand on | 6 |
| Crossing land | AFMG's biome cost (`COST`; glacier 5,000), plus 6 per unit of height above sea level |
| Crossing water | 600 a cell |

**For every people:**

| Number | Value |
| --- | --- |
| People a unit of score × cell area feeds | 0.25 |
| A capital's starting population | half its capacity |
| Capital spacing | 12% of the map's diagonal, halved until all are placed |
| Claim reach | 260 + 1.5 × √population in crossing cost, at most 520 |
| Crowded: sends settlers at | 60% of capacity |
| Settlers | a quarter of the town, at least 250 |
| Wait between foundings | 5 years; doubled after each failure, up to 80 |
| Settlers' reach | 1,200 in crossing cost |
| Site score falls with distance by | score ÷ (1 + cost ÷ 400) |
| Sea relief | each year a state wanted land and found none makes water 2% cheaper for it, down to 8% |
| Strife radius, loss, pause | 7% of the diagonal; 15% to 35% of each town's people; no founding for 20 years |
| Smallest town | 250 |
| Snapshot every | 10 years |

Keep the file's header comment accurate and plain: it is the file the user will edit.

### 2. The simulation: `packages/core/src/history`

Pure, like the rest of `core`. Port `h1_settling.py`.

- **Input:** the terrain as plain arrays (per cell: neighbours, position, area, height, biome, river, flux,
  temperature, whether it is coast), the pack's history, the cultures asked for (people and name base each), a
  run-to year and a seed. No AFMG shapes: `worldgen` converts (rule 2).
- **Output:** towns (cell, population, state, culture, founding year, parent, capital or not), each land cell's
  state, the chronicle, and the snapshots.
- **One year, in this order:** claim, grow, strife, found. Then the next year's claim.
  - **Claim.** One search from every town at once over crossing cost, each town stopped at its own reach. A
    cell goes to the town that reaches it most cheaply. A town's capacity is what its cells feed.
  - **Grow.** Logistic toward capacity, at its people's rate. Never under the smallest town.
  - **Strife.** Per state, in state order. When it happens, one of the state's towns is drawn; every town of
    that state within the radius loses a drawn share of its people (never under the smallest town) and founds
    nothing for the pause.
  - **Found.** Towns in ID order. A crowded town whose wait is over searches out to the settlers' reach, with
    water at its state's present price, and takes the unclaimed cell with the best score for its people.
    The new town's neighbouring unclaimed cells are held for it until the next claim.
- **A state's land is the union of its towns' cells.** In H1 a state is a capital and its descendants, one
  state per culture.
- **Randomness.** Only strife draws any. Its stream is named by the seed and the year (`stepRng`), so a year
  does not depend on how many draws an earlier year made. History never calls `Math.random`: AFMG's seeded
  generator is running around it.
- **Chronicle.** Two kinds in H1, as structured records: `founded` (year, town, parent, state) and `strife`
  (year, state, the towns hit and what each lost). The framework for event plug-ins comes in H2; do not build
  it now, but keep each kind in a file of its own so that it can.
- **Snapshots.** Every so many years: each town's population and state. A snapshot does not hold cells: who
  holds a cell follows from the towns by the claim search, and is worked out when asked for.
- **Invariants** (`history/invariants.ts`), run on every result: every town on a land cell of at least the
  least score; no two towns on a cell; every town's state is its capital's; capitals first in ID order; no
  population under the smallest town; every claimed cell's town exists.

### 3. The handover: `packages/worldgen`

Port `h1-afmg-handover.ts` into the wrapper. With history asked for, the wrapper runs AFMG's steps itself
in place of `GenerationPipeline.run`:

1. AFMG's steps from `grid` to `rankCells`, as its pipeline lists them.
2. The terrain is converted and given to a function the caller supplies; the bundle does not import `core`'s
   history itself. The caller is whoever calls `generate` today.
3. **Cultures:** `pack.cultures` is written from history's (name left empty, `base` the name base's ID, centre
   the capital's cell), with AFMG's "Wildlands" at 0. Each cell's culture is its state's; unclaimed land is 0.
   `Cultures.generate` and `Cultures.expand` are not run.
4. AFMG's `nameBases`, `cultureNames`, `lore`, `riversSpecify`, `featureNames` steps.
5. **Burgs:** `pack.burgs` is written from history's towns, capitals first, population in AFMG's units
   (divided by `units.population.scale × urbanization.rate`), then `Burgs.assignPorts` and
   `Toponyms.nameBurgs` for the capitals. `Burgs.generate` is not run.
6. `States.generate()`, then each cell's and each burg's state is set to history's, then `States.getPoles()`
   and `States.findNeighbors()`.
7. `routes`, `development`, `religions`.
8. For each burg, AFMG's own `defineEmblem` and `defineFeatures` (walls, plaza and the rest, by its rules on
   history's population), then `lock: true`. Then `burgsSpecify`, which only groups and names locked burgs.
9. The rest of AFMG's pipeline in its order, `routeNames` to `legends`.

- `defineEmblem` and `defineFeatures` are private in AFMG's TypeScript. Calling them is allowed here, and only
  here; say so in a comment. Nothing under `vendor/afmg/` is edited.
- **A test compares the step list with AFMG's.** The wrapper's list of step IDs must equal
  `generationPipelineSteps` in `model/generation-pipeline.ts`, less the ones replaced and plus the ones added,
  so that a later rebase that adds a step fails a test, not a world.
- AFMG's wars and diplomacy still run inside `States.generate` on its own borders. They are not imported into
  anything that matters; leave them.

### 4. The world format and the importer

- A settlement gains its founding year, and its culture carries the people and species history gave it.
  `speciesOf` reads the species from the brief when it is there, and the pack's `cultures.yaml` only when it
  is not (an imported or AFMG-made world).
- A world gains its history: the run-to year, the cultures (people, name base), the chronicle and the
  snapshots. Absent in a world made without one.
- The importer does not learn history. The wrapper's caller joins history's result to the imported world by
  settlement number (burg `i`), which the prototype showed is kept.
- New fields are optional; a world stored before this phase still opens.

### 5. The app

- **New world form:** a run-to year (a number, with two presets, 300 and 1,000), and for each people of the
  pack how many cultures it gets. Defaults: humans only, as many cultures as AFMG would have rolled states.
  Leaving the year empty makes a world as today.
- **Draft preview:** towns, states, the share of habitable land claimed, the largest town, and the count per
  people.
- **Year slider on the world map,** for a world with history: at a year, the towns that existed (sized by
  population at the nearest snapshot at or before it) and each cell coloured by state. The server works out
  the cells from the snapshot by the claim search; the client only draws (rule 16). Unclaimed land is drawn
  as today's neutral land.
- **`npm run world`** takes `--run-to <year>` and `--peoples human:6,orc:3`.
- A history world is edited like any other. Editing does not rerun history.

## Order of work

Branch `h1-settling` (it holds this file and the prototypes). Commit after each step.

1. **Pack file and schema.** `history.yaml`, its schema, the loader, the pack check.
   **Done when:** the pack loads, and a pack without the file behaves as before (baselines unchanged).
2. **The simulation, human only, strife off.**
   **Done when:** on the seed-1127 `continents` 10,000-point terrain, towns at years 200, 400 and 600 are
   within 10% of the reference table and land claimed within 3 points; the same seed gives the same bytes
   twice; the invariants hold. Save that terrain as a fixture so the test does not need AFMG.
3. **Strife and several peoples.**
   **Done when:** with orc, human, dwarf and elf cultures on that terrain, over seeds 1 to 3 at year 1,000,
   each people holds between 8% and 40% of habitable land and 70% to 92% is claimed. Report the figures.
4. **The handover.**
   **Done when:** a world made with a run-to year imports with no warning; every town has history's cell,
   population and state; every town is on a route; and every city of it is made (`generateCity`) without a
   throw. Lay out the largest town of each people, one port, one walled town and the two smallest villages,
   and keep every invariant.
5. **World format, storage, `npm run world`.**
   **Done when:** a history world is kept, closed, reopened, and its chronicle and snapshots are the same.
6. **The form, the preview and the year slider.**
   **Done when:** by hand, through `npm start`: make a 10,000-point world to year 600 with two peoples, watch
   the slider fill the map, open the world, enter its largest town.
7. **Timings and findings.** `FINDINGS-H1.md`: the figures of steps 2 and 3, time per 100 years at 10,000 and
   100,000 points (claim and found apart), the size of a stored history, and anything the port changed.

`npm run check` and `npm run test:viewer` pass before the phase is called done.

## Rules and stop conditions

**Rules.**

- Every number comes from `history.yaml`. No weight, rate or threshold in code (rule 5). The two AFMG tables
  (`HAB`, `COST`) become pack data too.
- Code does not know a people: no `if (people === 'orc')` (rule 4).
- `core`'s history knows no AFMG shape or field name (rule 2).
- Nothing under `vendor/afmg/` is edited.
- No change to the town generator, the layout or daily life, beyond `speciesOf` reading the brief.
- Tune nothing. If a done-when figure is missed, report it with the numbers; the user tunes.

**Stop and report if:**

- Step 2's figures are outside the tolerance and the cause is not a porting slip you can point to.
- AFMG's later steps move, drop or rename a town history placed, or change a cell's state after step 6 of the
  handover.
- More than 1 town in 100 of a history world cannot be made into a city, or a laid-out town breaks an
  invariant.
- A 1,000-year history on a 100,000-point world takes more than two minutes. Before stopping, one thing may
  be tried: run the claim search only in years when a town was founded or a town's reach changed by a whole
  cell's cost. Report the time both ways.
- A stored history adds more than 20 MB to a 100,000-point world.

**Out of scope.**

- War, secession, coups, collapse, ruins, free cities (H2). Religion and mixed towns (H3). Rulers (H4).
- The event plug-in framework.
- Separate packs per people, and species other than human.
- The year's length as a world setting.
- Cutting AFMG's economy, wars or coats of arms out of the pipeline.
- Rerunning or continuing a history after the world is made.
