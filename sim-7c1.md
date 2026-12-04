# Phase 7C.1 Gameplan — Two cleanups before history

Dec 4, 2026 · drafted by Claude for review

Two small changes, one commit each, on branch `7c-cleanup`. Neither changes behaviour for Lomia.

## 1. Ignore the 21 specialty tags the pack does not list

**Why.** One generated town in 13.5 carries a tag `specialties.yaml` does not list, and such a town cannot be
entered (`FINDINGS-7C.md`). The tags come from AFMG's economy, which is going, so the pack is not to gain
occupations for them. Marking them ignored adds no content and lets every town be made while history is built.

**What.** In `packs/medieval/specialties.yaml`, add each of these under `tags`, in alphabetical place, as
`{ignore: true, note: From AFMG's economy; no occupations written}`:

camels, clay, copper, dyes, game, gold, grain, hemp, honey, iron, mahogany, olives, salt, silk, stone, tack, tea,
tobacco, white sand, wood, wool

- Add one line to the file's "IGNORED TAGS, for review" comment saying these 21 are AFMG economy tags, ignored
  until history replaces AFMG's towns.
- Raise the pack's `version` to 0.21.0 and refresh whatever holds it. `GENERATOR_VERSION` does not change.
- If any of the 21 is already carried by an occupation in `occupations.yaml`, stop and report: the pack check
  may refuse an ignored tag that is in use, and which wins is the user's decision.

**Done when:**
- No Lomia city, layout or day plan changes (Lomia has none of these tags; only the pack version in a
  fingerprint may).
- In the seed-1127 world (`continents`, 10,000 points), no settlement fails for an unlisted tag. A test in
  `packages/worldgen/test` makes every city of that world (cities only, no layouts, so it is quick) and expects
  none to throw. If any still throws for another reason, list it in the findings; do not fix it here.

## 2. Cost tests run on their own, one at a time

**Why.** The Badanos day-plan cost test has failed in the full run for three phases and passes alone. It measures
work in yardsticks, which allows for a slow machine but not for a busy one: other test files run beside it.
`npm run check` therefore exits 1 on a correct build, and a check that is always red gets ignored.

**What.**
- Move every test that calls `inYardsticks` (in `life`, `avatar`, `rounds` and `outsiders` tests, and anywhere
  else `cost.ts` is imported) into files named `*.cost.test.ts` beside the originals, with whatever setup each
  needs. Do not change any limit.
- `npm test` runs two passes: every other test as today, then the cost files with no file parallelism
  (`vitest run --no-file-parallelism` over `**/*.cost.test.ts`). The first pass excludes the cost files. Both
  must pass for `npm test` to pass.
- Update the Commands table and "How long things take" in `CLAUDE.md`, and the README.

**Done when:** `npm run check` exits 0 on the development machine, twice in a row. Report each cost test's
yardsticks from both runs. If one still fails run serially, stop and report the figures; do not raise its limit.

## Rules

- No change to the town generator, the layout, daily life or the importer.
- No limit, threshold or invariant is loosened.
- Append a short "7C.1" section to `FINDINGS-7C.md`: what changed, the two `npm run check` results, the
  yardsticks.
