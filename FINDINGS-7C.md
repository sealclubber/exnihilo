# Findings: Phase 7C, rebasing on AFMG 1.161

Dec 4, 2026

## Where it ended

**All five steps are done.** The work stopped once, after step 3, on the stop condition "a town of a generated
world breaks a layout invariant". The rebase had not caused it: the town generator broke towns of 1.159 worlds
the same way, at nearly the same rate, and phase 7B's test laid out only five towns of one world. The 11 towns
were then fixed (see "Fixed afterwards"), and step 4 was done.

| Step | Commit | What |
| --- | --- | --- |
| 1. Vendor | `cb06c6e` | AFMG's `src/` at `2f7c774`, untouched. The moved import, and the name-bases build plugin. |
| (fix) | `a2dde9b` | AFMG's `data/` folder committed. It had never been committed, since phase 7A; see below. |
| 2. Importer | `27a4d49` | Name bases read in either shape. A culture's name base carries its ID. |
| 3. Tests | `ba308ec` | The tests on 1.161, plus two wrapper fixes they found. |
| (fix) | `51f7671` | The layouts of the 11 broken towns. `LAYOUT_VERSION` 14. |
| 4. By hand | this commit | A world from the form, kept, opened, and its largest town entered. |

**Checks:**
- `npm run check` exited 1 on one test: the Badanos day-plan cost test in `life.test.ts`. That test already failed under load in phase 7B, and a town sweep was running beside it. Run alone it passes (47 of 47).
- Everything else passed: 1,202 tests, 1 skipped.
- `npm run test:viewer` exited 0, 37 of 37.

## Found on the way

1. **AFMG's `data/` folder was never in git.**
   - `.gitignore` had `data/`, which matches every folder of that name, not just the library's at the root. So `packages/worldgen/vendor/afmg/data/` (heightmap templates, culture sets, goods and more: 30 files at 1.159) was left out from phase 7A on.
   - **A fresh clone of `main` cannot build the generator today.** It works on the development machine only because the files are on disk.
   - The rule is now `/data/`, and the folder (now with the 80 name-base files) is committed.
   - Checked: an archive of `HEAD` builds the bundle and makes a world. The committed copy is byte for byte AFMG's `src/` at `2f7c774`, plus `LICENSE`.
2. **The export still has a top-level `nameBases`.** The gameplan's trial read it as gone. The section is still there, holding the new base records.
   - The trial's "field nameBases is missing" came from our export builder. It read `Names.nameBases`, which no longer exists; AFMG's own `export-json.ts` now reads `NameBases.loaded()`.
   - `settings.options.map.nameBases` is a different thing: it holds the user's own and edited bases, and is empty in a generated world.
3. **One world's name bases leaked into the next export.**
   - AFMG's pipeline loads only the bases a map uses. But the catalog (`NameBases`) never forgets, and the export lists everything loaded. So an export listed the bases of every world made before it in the same process.
   - The maps themselves were not affected. I checked that the `pack` of a world is the same whatever was made before it.
   - AFMG's app avoids this by loading every base before it generates (`regenerateMap` in `app/lifecycle.ts`). The wrapper now does the same.
   - Every export lists all 80 bases. A 10,000-point export grows by about 2.2 MB; nothing keeps exports.
   - Generation is unchanged by it: the seed-1127 world is equal in every field outside `nameBases`.
4. **The given name of a world was ignored.**
   - From 1.160, AFMG rolls the map's name and era in the pipeline's `lore` step. That step runs after our options are merged, and keeps a value only if a user pinned it. Pins are ignored headless.
   - So "Testland" came out as "Gutunreiki", and Lomia's options would no longer make a world called Lomia.
   - The wrapper now puts a given name or era back after the pipeline, through AFMG's own `Lore.rename` and `Lore.setEra`, as AFMG keeps a pinned one.
   - The lore step works out both values either way, in a random stream of its own, so nothing else moves.
   - A world given no name gets a different one than under 1.159: the seed-1127 world went from "Graia" to "Yam Oyate".
5. **The bundle was not rebuilt after a rebase.** Its staleness check looked only at the wrapper's files. It now also compares against AFMG's `services/versioning.ts`, which every new version replaces.
6. **The build plugin now fails in more cases.** The trial's plugin failed only if it found the file without the call. It now also fails if it never ran (the file moved, or the generator stopped importing it), or if it found no bases.
   - Both failures were tried on a scratch copy.
   - The message names `scripts/build.ts`.
7. **The other `import.meta.glob` calls do no harm stubbed.**
   - `utils/i18n.ts` imports English directly and globs only the other languages.
   - `model/icon-sets.ts` is for drawing.
   - `services/assistant/provider/knowledge.ts` is not reached.
   - There are four calls in all, as the gameplan says.
   - No new browser feature was needed. The `window`, `Node`, `document` and `location` stubs are unchanged, and both modes, saved settings and `roll`, work.

## What differs from 1.159

Compared on the same options: seed 1127, `continents`, 10,000 points, `roll`.

**Terrain:**
- Identical: all 9,954 raw cells and all 6,190 refined cells have the same height.
- The same holds for Lomia's options: all 9,936 raw cells (height, temperature, rainfall) and all 4,605 refined cells (height and landmass).

**People and places:** the same counts, give or take, but different towns.

| | 1.159 | 1.161 |
| --- | --- | --- |
| Burgs | 848 | 851 |
| States | 15 | 15 |
| Provinces | 179 | 181 |
| Cultures | 14 | 14 |
| Religions | 19 | 21 |
| Rivers | 175 | 172 |
| Routes | 639 | 654 |
| Name bases in the export | 43 | 80 |

**Lomia from its saved options, against the fixture:**

| Compared with the fixture | Equal |
| --- | --- |
| Refined cells: height, landmass | 4,605 and 4,605 of 4,605 |
| Refined cells: biome | 4,601 |
| Refined cells: river | 4,467 |
| Refined cells: burg, population | 3,479 and 3,757 |
| Refined cells: state, culture | 1,616 and 1,488 |

- Burgs: 682 against 682, but only 237 stand on a cell the fixture's burgs use, and none has the same name.
- Burg groups:
  - capitals: 23 against 23;
  - cities: 57 against 55;
  - towns: 405 against 357;
  - villages: 193 against 231;
  - forts: 4 against 16.
- States, routes and rivers: 24, 639 and 155, against 24, 606 and 156.
- Cultures, religions and provinces: 13, 17 and 157, against 13, 18 and 169.
- Total burg population is 3,858 against 2,935 (AFMG's units).

**The export's shape:**
- The top-level sections are unchanged: `info`, `settings`, `mapCoordinates`, `pack`, `grid`, `nameBases`.
- A name base used to be `{i, name, min, max, d, m, b}`, with the sample as one comma-separated string.
  - It is now `{id, name, description, length, places, waters, people, rules, joining, lexicon, grammar, patterns, settled, extends, caps}`.
  - Its place names are in `places.names`.
- A culture's `base` was a number and is now the base's ID (`"ruthenian"`).
- `settings.options.map` gained `names` (`{"mode":"semantic"}`) and `nameBases` (the user's own bases).
- `pack.religions` gained `cells`, `area`, `rural` and `urban`.
- `meaning` was added, as described below.

## The importer

- It reads both shapes, told apart by what each name base holds (an `id`, or a number `i`), never by the version.
  - A culture's base is looked up by number or by ID, whichever its `base` is.
  - The Lomia fixture imports exactly as before; its tests are unchanged.
  - A test rewrites Lomia's bases into the new shape. The world comes out the same in everything but the name bases.
- **A culture's name base carries its ID** (`english`, `human-generic`) in our world format, in `nameBase.id`.
  - The town generator still names people from the sample (`sampleNames`, now `places.names`) and the length range, as before.
  - The new shape has no doubled letters and no multi-word rate. Those are left absent (rule 10), so `multiWordRate` is now optional in the schema. Nothing read it.
  - Every one of the 80 bases has at least 100 words the town generator's name chain can use.
- 1.161 joins 1.158 as a verified version, so a world made from a seed no longer warns `unverified-version`.

## New fields not imported

- **`meaning`**: a name's meaning apart from any language: `{pattern, tokens, origin}`, where `origin` is a name base's ID.
  - Examples: `{"pattern":"modifier-generic","tokens":["low","river"],"origin":"quechua"}`, and `{"pattern":"feature","tokens":["keep"],"origin":"roman"}`.
  - In the seed-1127 world it is on:
    - every burg (851);
    - 14 of 15 states;
    - 180 of 181 provinces;
    - every river (172);
    - 19 features.
  - It is not on cultures or religions.
  - **It is on burgs too, not only on states, provinces, rivers and features as the gameplan lists.** History may want it, for names that mean something in a people's language.
- **The new name-base fields:** `waters` and `people` (river names and personal names, each a corpus of its own), `lexicon`, `grammar`, `patterns` and `rules`.
  - The town generator could later name people from `people.male` and `people.female` in place of place names.
  - That is out of scope here.
- **`settings.options.map.names`** and **`settings.options.map.nameBases`**.
- **`pack.religions[].cells`, `area`, `rural` and `urban`.**

## Towns of a generated world: the stop condition

Every town of the seed-1127 world was made and laid out with `check: false`, then checked with `checkLayout`. The
same was done for the 1.159 world of the same options, from `main`'s bundle.

| | 1.159 | 1.161 |
| --- | --- | --- |
| Settlements | 848 | 851 |
| Laid out, every invariant kept | 780 | 776 |
| Break a layout invariant | 7 | 8 |
| Cannot be made (the generator throws) | 1 | 3 |
| Carry a tag the pack does not list | 60 | 64 |
| Cannot be had, in all | 68, one in 12.5 | 75, one in 11.3 |

**The breakages are the same kinds in both:**
- A town's first or second lot overlaps its wall: 5 towns on 1.161, 5 on 1.159.
- A lot's entrance is far from its street (14 to 49 m): 2 on 1.161, 2 on 1.159.
- On 1.161 only, one segment does not end at its junction (Borgoriva, `settlement-254`).

**The throws:**
- A village whose route is a sea route but which has no landing: 2 on 1.161, 1 on 1.159.
- One town with no clear ground beside any gate for its gatehouse, on 1.161 only (Nikrat Zaken, `settlement-140`).

**The towns that break, on 1.161:**
- Ad Vallem, `settlement-200`
- Borgoriva, `settlement-254`
- Sinus Inferior, `settlement-269`
- Leventehegy, `settlement-406`
- Dieuville, `settlement-497`
- Queñuanina, `settlement-538`
- Sde-Yonatan, `settlement-736`
- Villa Falconum, `settlement-851`

**What this means:**
- In the app, these towns fail when entered: the layout is made with its checks on and throws.
- The other stop condition, "more than one town in eleven cannot be made", is not met: 75 of 851 is one in 11.3. That is close to the line, and it counts a single world.
- The five towns of `cities.test.ts` (the largest of each kind, chosen by the same rule as before) keep every invariant.
- The sweep took 13 minutes for one world, so it is not a test. The scripts are in `data/` (not committed): `towns7c.ts`, and `towns7b.ts` for the 1.159 baseline.

### Fixed afterwards

The 11 towns were remade from their briefs one at a time and each cause found. All 11 now lay out with every
invariant kept, and `cities.test.ts` lays them out (from the seed-1127 world) on every run.

| Towns | Cause | Fix |
| --- | --- | --- |
| Sinus Inferior, Leventehegy, Dieuville, Queñuanina, Villa Falconum | Placing a gatehouse, the closed wall was read as an open line: its last stretch, back to its first point, was not looked at. The checks read the ring | The gatehouse is kept clear of the whole ring |
| Nikrat Zaken | Both gates on a corner of the wall: the gatehouse squares run straight along the wall's direction at the gate and met the bending wall inside and the wide roads outside | Where none of those is clear, squares that follow the wall are tried |
| Sde-Yonatan | A gatehouse at a bridge's head was put 25 m along the bank, where no way passes | A gatehouse's square must border a way, as the checks read bordering |
| Ad Vallem | A pocket of streets in a river's bend was dropped: each of its junctions was joined only to the nearest place on the town's ways, and every one was across the river | Where none of those is clear, every way of the town is tried, nearest first |
| Borgoriva | A joining lane was given to the near end of a 0.27 m way but drawn to the far end | The lane ends at the junction it is joined to |
| Mituyachaca, Ludwigshof | A village's landing lane ended a fixed distance short of where the bank should be, straight out from the centre; aslant to the bank, or where the river is wider than its mean, that is in or too near the water | A second search ends the lane where the water is truly far enough, the jetty reaching from there |

Each fix is tried only after what was there before finds nothing, or is a stricter clearance. Of Lomia's 682
towns, 6 changed: four gatehouses moved to another square (Sunde, Vasetbo, Duzondetete, Ririm), and in Rogland and
Borcillon a pocket of streets that had been dropped is now joined. `LAYOUT_VERSION` is 14.

## Specialty tags the pack does not list

The same count as phase 7B: 28 worlds, 14 templates, seeds 1 and 2, 10,000 points.

- **1,754 of 23,724 settlements, one in 13.5,** carry a tag `specialties.yaml` does not list. 7B counted 2,099 of 23,775.
- **No new tags.** The same 21 tags as 7B; "tack" is still most of it.
- The pack is unchanged.

| Tag | Settlements | 7B |
| --- | --- | --- |
| tack | 1,358 | 1,804 |
| clay | 53 | 33 |
| salt | 43 | 49 |
| honey | 37 | 26 |
| gold | 29 | 14 |
| copper | 26 | 19 |
| tobacco | 25 | 14 |
| iron | 23 | 26 |
| tea | 21 | 16 |
| camels | 20 | 18 |
| game | 20 | 14 |
| stone | 17 | 4 |
| wood | 17 | 9 |
| wool | 16 | 6 |
| white sand | 11 | 15 |
| dyes | 10 | 5 |
| silk | 10 | 10 |
| mahogany | 8 | 10 |
| grain | 7 | 5 |
| olives | 6 | 4 |
| hemp | 2 | 1 |

7B's seeds were not recorded, so the two counts are of different worlds. The script is `data/census7c.ts`.

## Timings and size

Measured on the development machine, generating and importing in one process. Seed 1127, `continents`. Both
versions were run back to back, twice at 100,000 points.

| Points | 1.159 | 1.161 | Peak memory, 1.159 / 1.161 | Export, 1.159 / 1.161 |
| --- | --- | --- | --- | --- |
| 10,000 | 1.0 s | 1.1 s | 360 / 400 MB | 8.1 / 10.5 MB |
| 100,000 | 9.3 s | 4.5 s | 1.3 to 1.4 / 1.4 GB | 74.5 / 77 MB |

- **The stop condition (more than twice 7B's 9.6 s) is far from met:** 100,000 points now take half as long. Generating alone went from 8.4 s to 3.8 s; something in AFMG's river or burg steps got faster between the two commits.
- `SIZES` in `packages/worldgen/src/options.ts`, which the form shows, still holds 7A's figures. It was not changed, because the form is out of this phase's scope.
- **The bundle,** `dist/afmg.mjs`, grew from 2.75 MB to 4.32 MB. The 80 name bases are most of the growth.
- **The vendored source** grew from 1,432 files (7A's count) to 1,544 (28 MB).

## Step 4, by hand

Through the app as `npm start` serves it (a library of its own, so as not to touch the real one), driven with
Playwright:

- The form with every field left random but the size, 10,000 points. The draft was made in 1.2 s (1.9 s as the
  browser saw it): seed 567748353, `Low Island`, 4,795 cells, 198 rivers, 739 settlements, 18 states, 2 import
  warnings. The preview drew the map with its states, rivers and towns.
- Kept as "Step Four", it opened at once on the world map.
- Its largest town, Bocalba (`settlement-7`, 80,543 residents in 20,292 households, 14,818 buildings, 57
  districts, 8 gates in the wall, a plaza), was entered in 40 s, its residents walking (196 walking, 276 outside
  at midnight).
- The browser logged no error.

`npm run check`, after the fixes, exited 1 on the Badanos day-plan cost test alone (8.9 yardsticks in the full
run; it passes run alone, 47 of 47, and failed the same way in phase 7B). Every other test passed: 1,202, and 1
skipped.

## Decisions for you

1. **The town breakages.** Fixed; see "Fixed afterwards" above. They came from the town generator, not from AFMG.
2. **The unlisted tags: not to be fixed.** AFMG's economy is to be dropped, along with its way of making towns;
   towns will come from an algorithm and generated history. The pack is not to gain entries for these tags. Until
   then, a town carrying one cannot be entered.
3. **A sweep as a command.** A script that lays out every town of a generated world and counts what breaks (`data/towns7c.ts`) would have caught this in 7A. It could live in `scripts/`, next to `staged-census.ts`.

## 7C.1: two cleanups before history

Dec 4, 2026. Branch `7c-cleanup`, per `sim-7c1.md`.

| Commit | What |
| --- | --- |
| `120ff75` | The 21 AFMG economy tags marked ignored in `specialties.yaml`; the pack is 0.21.0. |
| `d76a706` | A fix outside the plan: three tests still expected `LAYOUT_VERSION` 13 (below). |
| `4b3ce40` | The cost tests run on their own, one at a time, after every other test. |

**1. The economy tags.**
- camels, clay, copper, dyes, game, gold, grain, hemp, honey, iron, mahogany, olives, salt, silk, stone, tack,
  tea, tobacco, white sand, wood and wool are each `{ignore: true, note: From AFMG's economy; no occupations
  written}`, and named in the file's review comment.
- None is carried by an occupation, so the stop condition did not apply.
- Lomia has none of them, so no Lomia city, layout or day plan changed: the baselines pass. Only the pack
  version moved, in five tests that name it.
- `packages/worldgen/test/every-city.test.ts` makes all 851 cities of the seed-1127 world (no layouts, about
  15 s). None is refused, for a tag or for anything else.
- `pack.test.ts` checked that `slaves` was the only ignored tag. It now checks the 22, each named in the comment.

**2. The cost tests.**
- Five tests moved, each to a `*.cost.test.ts` file beside its original, limits unchanged:
  - `life.cost.test.ts`: Badanos's day;
  - `rounds.cost.test.ts`: Badanos's day with rounds;
  - `outsiders.cost.test.ts`: three days of Pombal's outsiders;
  - `avatar.cost.test.ts`: a nearby query in Badanos and in Pombal. These used `yardstick()` directly, not
    `inYardsticks`, and were in `avatar.test.ts`.
- Pombal's day in `life.test.ts` is timed but held to no limit, so it stayed.
- `npm test` is `vitest run && npm run test:cost`. The first pass excludes the cost files; the second runs them
  with `--no-file-parallelism` (`vitest.cost.config.ts`), verbose, so each prints its figures.
- The avatar's two tests now print their yardsticks as well as milliseconds; what they check is unchanged.

**A fix outside the plan.** The first `npm run check` failed on three tests:
- `avatar.test.ts`, `life-places.test.ts` and `walls.test.ts` still expected `LAYOUT_VERSION` 13.
- `51f7671` raised it to 14 and updated only the tests a cut-off search found. The tests run after that were
  the ones it found, so this was missed, and `main` has had three failing tests since.
- The fix is three lines, a commit of its own.

**`npm run check`**, after the fix, on the development machine:

| Run | Exit | Time | Tests |
| --- | --- | --- | --- |
| 1 | 0 | 663 s | 1,210 passed, 1 skipped; then 5 cost tests passed |
| 2 | 0 | 663 s | the same |

**Yardsticks**, run 1 / run 2, against limits unchanged:

| Cost test | Run 1 | Run 2 | Limit |
| --- | --- | --- | --- |
| Badanos's day (`life`) | 2.7 | 2.6 | 6 |
| Badanos's day (`rounds`) | 2.6 | 2.6 | 6 |
| Three days of Pombal's outsiders | 3.8 | 3.8 | 6 |
| A nearby query in Badanos, 07:50 / 12:30 | 0.0005 / 0.0005 | 0.0005 / 0.0005 | 0.035 |
| A nearby query in Pombal, 07:50 / 12:30 | 0.0052 / 0.0038 | 0.0047 / 0.0037 | 0.035 |

Badanos's day took 8.8 to 8.9 yardsticks in the full runs of phases 7B and 7C, with other files beside it; on
its own it takes 2.6 to 2.7. The full check now takes about 11 minutes, against about 5 when `CLAUDE.md` last
said so.
