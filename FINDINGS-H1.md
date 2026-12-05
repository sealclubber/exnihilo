# Findings: Phase H1, Settling

Dec 5, 2026

## Where it ended

**All seven steps are done.** The work stopped once, at step 2, on the stop condition "step 2's figures are
outside the tolerance and the cause is not a porting slip". The cause was found, and the user said to go on
(see the next section).

| Step | Commit | What |
| --- | --- | --- |
| 1. Pack | `9e697df` | `history.yaml`, its schema and checks. Pack 0.22.0. |
| 2, 3. Simulation | `3c3354a` | `packages/core/src/history`: the yearly loop, strife, several peoples, the chronicle, snapshots, invariants. The seed-1127 terrain as a fixture. |
| 4. Handover | `dd96804` | The wrapper runs AFMG's steps with history's towns, cultures and states. `joinHistory`, `speciesOf` reading the brief. |
| 5. Storage | `e04af08` | The store keeps the history. `npm run world -- --run-to <year> --peoples human:6,orc:3`. |
| 6. App | `f9467f3` | The form, the draft preview, and the year slider with Play. |
| 7. Findings | this commit | Timings and this file. |

**Checks:**
- `npm run check` exited 0 in 633 s: 1,249 tests passed and 1 skipped, then the 5 cost tests (2.6, 2.6 and 3.9 yardsticks; nearby queries 0.0005 and 0.0045).
- `npm run test:viewer` exited 0, 38 of 38.

## Step 2: the reference table cannot be reproduced

The port matches the prototype exactly once both break ties the same way, but neither reproduces the table in
`sim-h1.md`. Figures are towns and habitable land claimed at years 200, 400 and 600, on the seed-1127
`continents` terrain, humans only, strife off.

| Run | Towns | Land claimed |
| --- | --- | --- |
| The gameplan's table | 37 / 383 / 632 | 20.4 / 70.2 / 91.7% |
| The prototype, unchanged, on this terrain here | 34 / 377 / 618 | 20.1 / 73.1 / 91.7% |
| The prototype with `kind='stable'` added | 36 / 406 / 612 | 22.5 / 78.4 / 91.7% |
| The port, set as that run (14 cultures, its diagonal) | 36 / 406 / 612 | 22.5 / 78.4 / 91.7% |
| The port as specified (13 cultures, the map's diagonal) | 29 / 418 / 617 | 21.3 / 78.8 / 91.8% |

- **The cause is numpy's sort.** The prototype ranks capital sites with `np.argsort(-S)`. Its default sort
  leaves the order of equal values to the machine (it uses SIMD code where the processor has it), and many cells
  share the top score: 100 habitability × river 1.6 × coast 1.15.
  - The same prototype on the same terrain placed 12 capitals here, where the table has 13.
  - The tie order alone moves land claimed at year 400 by about 5 points. That figure falls in the boom between
    years 300 and 500, when it moves several points a decade, so small differences in where capitals start show
    most there.
- **The port is checked against the stable-sort prototype, town for town and cell for cell.** Every century's
  town count and claimed cell count match exactly, and total population within 0.1% (rounding per town).
  `history.test.ts` holds that run, and also the port's own figures as specified, so that a change shows.
- **Two choices differ from the prototype, both as the gameplan says:**
  - Capital spacing and strife radius are measured against the map's diagonal (1,280 × 800). The prototype
    measured against its furthest cell (1,214 × 787).
  - Capitals are placed best score first with ties broken by cell number, so the order no longer depends on
    the machine.

## Step 3: strife and several peoples

Orc, human, dwarf and elf, 14 cultures dealt as the prototype dealt them (culture *k* is people *k* mod 4), year
1,000. Every figure is within the done-when range (each people 8% to 40%, 70% to 92% claimed).

| Seed | Towns | Claimed | Orc | Human | Dwarf | Elf |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 518 | 82.9% | 23.1% | 20.8% | 20.0% | 19.2% |
| 2 | 567 | 86.1% | 28.9% | 23.4% | 20.3% | 13.4% |
| 3 | 540 | 84.4% | 25.2% | 25.6% | 21.3% | 12.3% |

Each run has 414 to 549 strifes. The median town has 480 to 750 people, the largest 45,000 to 65,000.

## Step 4: the handover

A 600-year history of four peoples (orc 3, human 4, dwarf 3, elf 3) on seed 1127, `continents`, 10,000 points.

- **380 towns in 13 states.** 74.5% of habitable land claimed: human 23.8%, orc 19.5%, dwarf 17.4%, elf 13.8%.
- **Nothing moved.** No import warning. Every town kept history's cell, population, state and culture, and every
  cell kept history's state.
  - The wrapper's last step checks this on every history world, and throws if AFMG moved, dropped or re-stated
    anything. It never fired.
- **Every town is on a route, and all 380 cities were made.**
- **Names come from each culture's base.** For example Crossing (`english`), Turgoi (`orc`), Ahazdum
  (`dwarven`), Morcosto (`quenya`), Dalathabaurgs (`gothic`), Baradost (`sindarin`), Municipium Sextum (`roman`).
- **Eight layouts, each keeping every invariant:**

  | Kind | Town |
  | --- | --- |
  | Largest orc | Lurbagoi, 10,185 |
  | Largest human | Furds, 43,634 |
  | Largest dwarf | Gurumkhizd, 42,730 |
  | Largest elf | Baradost, 35,405 |
  | Port | Widawalthus, 26,995 |
  | Walled | Dum-Khiz, 26,470 |
  | Smallest villages | Gathgarb and Naragushar, 250 each |

- **A test compares the step list with AFMG's own.** The history run's step IDs, less its own, must equal AFMG's
  `generationPipelineSteps` less the three it replaces (`cultures`, `culturesExpand`, `burgs`).
  - That list is private in AFMG's TypeScript. The wrapper reads it from the pipeline object and changes nothing.
  - The steps are taken from that list, so a step AFMG adds later runs, and fails the test until it is placed.
- AFMG now and then logs "Placed only 2 of 3 religions" on a history world. Its religion step wants more room
  than a world with large unclaimed land gives. It is a warning only.

## Step 6: by hand

Through `npm start`, against a scratch library:
- A 10,000-point world to year 600 with two peoples (human 6, dwarf 4): the draft was ready in 1.8 s.
  - 316 towns in 10 states, 69.0% claimed: human 41.9%, dwarf 27.1%.
- The slider was moved to years 0, 150, 300 and 450, then played from 0 to 600 in 9 s.
- The world was opened, and its largest town entered: Ad Traiectum, 45,562 people, 15 s to the first walkers.
- No browser errors.

The map fills as expected: small claims around the capitals at 150, most regions filled by 450.

## Timings and size (step 7)

History alone, four peoples, 14 cultures, strife on, on the development machine:

| Terrain | Years | Total | Claim | Found | Per 100 years | Towns | Claimed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10,000 points (6,190 cells) | 1,000 | 0.5 s | 0.5 s | 0.0 s | 0.05 s | 518 | 82.9% |
| 10,000 points | 2,000 | 1.5 s | 1.3 s | 0.2 s | 0.08 s | 673 | 91.0% |
| 100,000 points (62,477 cells) | 1,000 | 0.4 s | 0.4 s | 0.0 s | 0.04 s | 186 | 5.9% |
| 100,000 points, crossing costs ÷ 3.18 | 1,000 | 6.9 s | 6.3 s | 0.5 s | 0.69 s | 514 | 69.3% |
| 100,000 points, crossing costs ÷ 3.18 | 2,000 | 21.5 s | 17.5 s | 3.9 s | 1.07 s | 692 | 77.6% |

The port runs about 5 times as fast as the Python prototype on the same run.

The 100,000-point run as the pack stands fills almost nothing; see "History does not scale with the number of
points" below. To time a filled map, the last two rows divide every crossing cost by √(62,477 / 6,190), the
ratio of cell spacing. That was a measurement only and is not committed. **Either way a 1,000-year history at
100,000 points is far under the two-minute stop** (6.9 s at worst), and the claim is most of it. The claim search
runs every year; the "only when something changed" shortcut the gameplan allowed was not needed.

Whole worlds, made and stored with `createWorldFile` (seed 1127, `continents`, orc 3, human 4, dwarf 3, elf 3):

| Points | History | Time | Settlements | File | History stored |
| --- | --- | --- | --- | --- | --- |
| 10,000 | none | 1.4 s | 851 | 8.8 MB | |
| 10,000 | to year 1,000 | 1.8 s | 574 | 7.9 MB | 0.52 MB |
| 100,000 | none | 5.3 s | 1,396 | 51.5 MB | |
| 100,000 | to year 1,000 | 4.3 s | 239 | 41.6 MB | 0.21 MB |

**A stored history is well under the 20 MB stop.** Its size follows the number of towns, not points: 1.3 MB for
2,000 years and about 690 towns, about half of it snapshots.

## Found on the way

1. **History does not scale with the number of points.**
   - Crossing costs are per cell, as in AFMG. A town's reach (260 to 520) and settlers' reach (1,200) are
     crossing costs, so they cover about a tenth of the area when cells are a tenth the size.
   - Capacity is score × area, so a town at 100,000 points holds a tenth of the land and feeds a tenth of the
     people. Few towns reach the 1,000 people (`founding.leastTown`) and 60% of capacity needed to send settlers.
   - Result: 186 towns and 5.9% claimed at year 1,000 on 100,000 points, against 518 and 82.9% on 10,000.
   - Dividing crossing costs by the ratio of cell spacing gives back nearly the 10,000-point result (514 towns,
     69.3%). So the fix is likely a crossing cost per unit of distance, not per cell. That is a design choice for
     the user; nothing was tuned.
2. **Numbers that were in the prototype's code are pack data now** (rule 5):
   - `founding.leastTown` 1,000: the prototype's `4 × settlers_min`.
   - `leastCapacity` 50, `claim.leastPopulation` 400.
   - `founding.wait.most` 80 (the cap on the doubling wait).
   - `strife.towns` 20 and `strife.most` 0.5.
3. **The pack field is `names`, not `nameBases`.** The boundary test keeps the word `nameBases` for AFMG's, and
   it was not weakened.
4. **A town's growth never takes it under the smallest town.**
   - The gameplan says so; the prototype let a town whose land shrank fall as low as 94 people.
   - It changes none of the step-2 figures: the stable-sort prototype with and without it agree.
5. **Strife draws from a stream per year** (seed and year), as the gameplan says. The prototype used one stream
   for the whole run.
6. **Cultures are dealt one people at a time.**
   - `--peoples human:4,orc:3` gives human, orc, human, orc, … in the pack's order of peoples, so that no people
     takes every best site before the next places its first capital.
   - A people's cultures take its name bases in turn: English, Gothic, Roman, Human Generic, English, …
   - Without `peoples`, the pack's first people gets as many cultures as AFMG rolls states. Code names no people
     (rule 4).
7. **The slider's year 0 is not exactly the loop's.** A snapshot keeps towns, and the cells are worked out by the
   claim search from their populations. At year 0 the loop claimed before its capitals had people, with the least
   population (400). The frame for year 0 uses their starting population, so the capitals reach slightly further.
   Every later year is exact; a test checks the last frame against the loop's last claim.
8. **The world's year is still AFMG's.** `info.currentYear` comes from AFMG's lore (456 in the world made by
   hand, with history run to 600). The design says the player enters in the year after the run-to year; H1 does
   not touch the calendar, so the two disagree for now.
9. **Past years are drawn with today's roads.** Routes are AFMG's, laid once over the towns at the end, and the
   slider shows them in every year. Rivers belong in every year; roads do not.
10. **Neutral land is AFMG's state 0 and culture 0 ("Wildlands").** The draft counts include that placeholder
    state, so the preview's counts say 11 states where the history line says 10.
11. **`runHistory` takes an optional clock function**, for measuring the claim and founding apart. Core still reads
    no clock; only a caller that wants timings passes one.
12. **A stored history carries the history file it was made with** (`world.history.settings`), so the slider
    claims cells as the run did, whatever the pack says now. That copy is read back with the pack's schema, which is
    strict: a new field in `history.yaml` must stay optional, as the convention for pack fields already says, or
    older worlds stop opening.
13. **No generator, layout or life version changed.** None of their output changed for the same inputs. A history
    world's briefs carry two new optional fields (`founded`, and the culture's `people` and `species`). The town
    generator reads only the species.

## Decisions for the user

- **Crossing cost per cell or per distance** (item 1). As the pack stands, a 100,000-point world gets almost no
  history.
- **The reference table** (step 2). The test now holds the port's own figures. If the table's figures matter,
  they need re-running with a stable sort.
- **The world's year after a history** (item 8): the run-to year, or AFMG's as now.
- **Roads in past years** (item 9): hide them before the last year, or leave them.
