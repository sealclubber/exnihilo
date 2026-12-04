# Phase 7C Gameplan — Rebasing on AFMG 1.161

Dec 3, 2026 · drafted by Claude for review

## Summary

Move the vendored copy of AFMG from commit `2d95440` (version 1.159.0) to commit
`2f7c7742e2bb2058bb58a3535bc195c5acc32412` (Dec 4, 2026, version 1.161.0), and get every check passing on it.

The reason is AFMG's new name bases. Version 1.160 replaced the single name-base file with 76 bases, one file
each, with generation rules that give believable names for a people. The history design
(`docs/history-design.md`) defines a culture as a pack paired with one of those bases, so they have to be in the
vendored copy before history starts. 1.161 is the newest commit and adds fixes to culture names and burgs on top
of 1.160.

This phase changes no behaviour of our own. It is done when a world made from a seed opens and can be walked as
before, on the new AFMG.

## Already tried, outside the repo

The rebase was tried in a scratch copy on Dec 3: AFMG's `src/` at `2f7c774` copied over `vendor/afmg/`, and
`npx vitest run packages/worldgen` run after each fix. Three things broke, in this order. The first two have
fixes that were tried and work; the third was found and not fixed.

1. **A moved module.** `src/entry.ts` imports `@/model/society/names-generator`. It is now
   `@/model/society/names/names-generator`. With that one path changed, the bundle builds.
2. **No name base loads.** AFMG now loads its name bases with Vite's `import.meta.glob`, in
   `data/name-bases/index.ts`. Our build stubs that function to return nothing, so every base fails with
   "Name base english is not shipped" and generation stops at the `lore` step with "No name base is loaded".
   The fix that worked is a build plugin that replaces that one call, as the file is read, with the map of
   loaders Vite would have made. The vendored file is not edited. The plugin as tried is
   `docs/prototypes/7c-build-name-bases.diff`.
3. **The export's shape changed.** With the first two fixed, the generator runs and worlds are made, but our
   importer refuses them: `AfmgImportError: export: field "nameBases" is missing`. The export no longer has a
   top-level `nameBases` section; the comparison showed `settings.options.map.nameBases` and
   `settings.options.map.names` (`{"mode":"semantic"}`) in its place, and a new `meaning` field on states,
   provinces, rivers and features (`pattern`, `tokens`, `origin`, where `origin` is a name base's ID such as
   `finnic`). This was not fixed in the trial.

**What the trial showed about Lomia.** With Lomia's saved options on the new AFMG:

| Compared with the fixture | Result |
| --- | --- |
| Refined cells: height | 4,605 of 4,605 equal |
| Refined cells: biome | 4,601 of 4,605 equal |
| Refined cells: river | 4,467 of 4,605 equal |
| Rivers | 155, against 156 |
| States, routes | 24 and 639, against 24 and 606 |
| Burgs | 681 of 682 differ in cell or position |

So the land is the same, the rivers are nearly the same, and the towns are different towns. That is expected:
AFMG's heightmap, river and culture generators were all edited between the two commits.

## Decisions this plan assumes

Say so before starting if either is wrong.

- **The pin is the newest commit, 1.161.0, not 1.160.0.** It is what was tried. It has the name bases of 1.160
  and two days of fixes on top.
- **Lomia stops being reproduced from its seed.** The project has no goal of matching AFMG's old exports
  (`CLAUDE.md`, "AFMG is a quarry, not a format"). `fixtures/afmg/lomia.json` stays as the imported reference
  world that the town tests run on; it is an old export, and the importer must still read it.

## What to build

### 1. The new vendored copy

- Replace `packages/worldgen/vendor/afmg/` with AFMG's `src/` at `2f7c7742e2bb2058bb58a3535bc195c5acc32412`,
  as it is, keeping AFMG's `LICENSE` beside it.
- Update `vendor/VENDORED.md`: the commit, its date, the version, and the date copied.
- Update the commit named in `CLAUDE.md` (the Layout table and rule 2) and the README.
- Nothing under `vendor/afmg/` is edited, as before.

### 2. The wrapper and the build

- The moved import in `src/entry.ts` (`docs/prototypes/7c-entry-moved-import.diff`).
- The name-bases plugin in `scripts/build.ts`, from `docs/prototypes/7c-build-name-bases.diff`. It must fail
  the build with a message naming this file if AFMG ever stops loading its bases with `import.meta.glob`, so
  that a later rebase cannot ship a bundle with no names without anyone noticing.
- Check the other two `import.meta.glob` calls (`utils/i18n.ts`, `model/icon-sets.ts`) still do no harm
  stubbed, and that there are no new ones the generator reaches. At this commit there are four in all; the
  fourth, `services/assistant/provider/knowledge.ts`, is not reached by the generator.
- Check the wrapper's stubs (`window`, `Node`, `document`) and its two modes, saved settings and `roll`, still
  work. `Options.randomize` and `options-model.ts` changed by about a hundred lines between the commits.

### 3. The export builder and the importer

- The export builder in `src/entry.ts` is copied from AFMG's `services/io/export-json.ts`. Bring it in line
  with that file at the new commit.
- The importer (`packages/core/src/afmg/importer.ts`) reads a top-level `nameBases` section, numbered, and a
  culture's base by number. It must read the new shape for exports made by the new AFMG, and still read the
  old shape, because Lomia's fixture is an old export. Tell them apart by what the export holds, not by its
  version string.
- **Carry a culture's name base through as its ID** (`english`, `gothic`, `human-generic`) in our world
  format, where today there is a number and a list of sample names. History will pair packs with bases by
  that ID. For an old export, keep what is done today.
- The new `meaning` fields are not imported in this phase. List them in the findings; history may want them.

### 4. The tests

| Test | What to do |
| --- | --- |
| `reproduce-lomia.test.ts` | It can no longer pass as written. Replace it with a test that Lomia's saved options still make a world on the new AFMG, that the heights are the 4,605 the fixture has, and that the result is the same on two runs. Record in the findings what differs from the fixture, with counts |
| `new-worlds.test.ts`, `options.test.ts` | The fixture worlds' fingerprints change. Confirm each is stable across two runs, then refresh them in `fixtures/worlds/` |
| `cities.test.ts` | Five towns of a generated world must keep every layout invariant, as in phase 7A. The towns will be different ones; choose again by the same rule |
| `world.test.ts` | `createWorld(lomiaOptions)` no longer equals the imported fixture. Keep the parts that test our own code (determinism, no leak between worlds, the random function put back, one at a time) and drop the equality |
| Specialty tags | Phase 7B found tags the pack does not list. Run the same count on the new AFMG (28 worlds, 14 templates, 2 seeds, 10,000 points) and report the tags and how many settlements carry each. Do not change the pack |
| Server and viewer tests | Must pass. Those that make a world from a seed may need a town chosen again |

## Order of work

Commit after each step. Branch `7c-rebase` from `main`.

1. **Vendor.** The new copy, `VENDORED.md`, the moved import, the build plugin.
   **Done when:** the bundle builds and `npm run world -- --seed 1127 --template continents --points 10000`
   gets as far as the importer.
2. **Export builder and importer.**
   **Done when:** that command stores a world, the old Lomia fixture still imports with the same result as
   before (its tests pass unchanged), and a culture in a new world carries its name base's ID.
3. **Tests**, as in the table.
   **Done when:** `npm run check` and `npm run test:viewer` pass.
4. **By hand.** `npm start`, make a 10,000-point world from the form, open it, enter its largest town.
5. **`FINDINGS-7C.md`:** what differed from 1.159 (terrain, towns, the export's shape), the new fields not
   imported, the specialty-tag count, timings for 10,000 and 100,000 points against phase 7B's, and the
   bundle's size.

## Rules and stop conditions

**Rules.**

- Nothing under `vendor/afmg/` is edited. If AFMG's code has to change for something to work, stop and report.
- The pin is `2f7c774`. Do not move it again in this phase, even if AFMG has newer commits by the time you
  start.
- AFMG's own `CLAUDE.md` and `AGENTS.md` are instructions for working on AFMG. Do not follow them and do not
  copy them in.
- No change to the pack, the town generator or the viewer beyond what a test needs to pick a town.

**Stop and report if:**

- The generator needs a browser feature the wrapper cannot stub, or a new `import.meta.glob` call it reaches
  needs real files.
- The old Lomia fixture cannot be imported unchanged alongside the new shape.
- More than one town in eleven of a generated world cannot be made (phase 7B's figure), or a town of a
  generated world breaks a layout invariant.
- A 100,000-point world takes more than twice phase 7B's 9.6 seconds, or fails.

**Out of scope.**

- Anything in `docs/history-design.md`: packs paired with name bases, the history simulation, cutting AFMG's
  people steps.
- Using the name bases anywhere but through AFMG's own generator.
- Pruning the vendored code.
