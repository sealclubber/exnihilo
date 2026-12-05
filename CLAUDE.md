# World Sim

A persistent world explored from a world map down to a street. Each settlement
is turned into a city of simulated residents who will later follow daily
routines, have generated histories, and be talked to through an LLM.

Work is done in phases, one gameplan per phase. Read the gameplan for the
current phase before starting, and the README for how things run today.

## Direction

The project is an app (phase 7B, `sim-7b.md`). You create a world from a seed and
options, keep it in a library, open it, edit it and explore it, all from the
browser (`npm start`).

**Where worlds come from.** The flow being built toward runs in three steps,
each decoupled from the next as the town generator is from the world:

1. **Generate the world:** terrain, climate, rivers and biomes.
2. **Generate its history.**
3. **History creates the population centres:** settlements, states and cultures.

Phase H1 (`sim-h1.md`, `docs/history-design.md`) built the first version of
steps 2 and 3: a world made with a run-to year gets its towns, states and
cultures from history (`packages/core/src/history`, by the pack's
`history.yaml`), and AFMG's later steps lay routes, provinces and religions
around them. A world made without one is made by AFMG alone, as before.

**AFMG is a quarry, not a format.** The terrain generator is lifted from Azgaar's
Fantasy Map Generator (AFMG) because it is open source and the work is done. It is
vendored in `packages/worldgen` and run headless (phase 7A).

- There is **no goal of compatibility** with AFMG exports. Other parts of AFMG may
  be lifted later, when there is a reason to.
- AFMG's towns, states, cultures and names are a **stopgap** until the history
  simulation exists, so map them simply. AFMG's wars, campaigns and coats of arms
  are not wanted.
- A later phase cuts AFMG's pipeline after its terrain steps, and lets the world
  format hold a world with no settlements yet.
- **AFMG's towns (burgs) are load-bearing.** Its states grow from capitals, its
  routes run between burgs, and its provinces, religions and town features come
  after them. Almost every field of a settlement brief comes from a burg. Cutting
  the pipeline after the terrain removes all of that, not just the towns. See
  "Towns are load-bearing" in `FINDINGS-7B.md` before planning the history phase.
  AFMG does accept towns it did not place, put in between `culturesExpand` and
  `states` (capitals first, locked to keep history's values): checked by the
  prototype in `docs/prototypes/afmg-our-towns-steps.ts`.
- `fixtures/afmg/lomia.json` remains the reference world that the tests run on.

## Commands

| Task | Command |
| --- | --- |
| Type-check and run every test | `npm run check` |
| The viewer in a headless browser | `npm run test:viewer` |
| Tests only: every test, then the cost tests one at a time | `npm test` |
| The cost tests alone, one at a time | `npm run test:cost` |
| Type-check only | `npm run typecheck` |
| Build the client and start the app on one port | `npm start` |
| Import an AFMG export into the library | `npm run import -- fixtures/afmg/lomia.json [--name <name>]` |
| Make a world from a seed into the library | `npm run world -- [--seed <seed>] [--template <id>] [--points <number>] [--name <name>] [--run-to <year> [--peoples human:6,orc:3]]` |
| Start the API server | `npm run server` |
| Start the client, reloading on edits | `npm run client` |
| Generate one city | `npm run generate -- <settlement id>` |
| Print a settlement's day | `npm run day -- <settlement id> --day <number>` |
| Draw a town's layout to SVG | `npm run render -- <settlement id>` |
| Draw the staged generator's plan of a town | `node scripts/render-stages.ts <out folder> <suffix> [--kinds] [--as flag,flag] <name>...` |
| Count what the staged generator breaks across Lomia | `node scripts/staged-census.ts [every] [--towns]` |
| Draw the village generator's plan of a village | `node scripts/render-village.ts <out folder> <suffix> [--as flag,flag] <name>...` |

**How long things take** (measured 2026-11-23 on the development machine,
with the grid laying every town out). Run a single test file with
`npx vitest run <file>` while working, and the full check once at the end.

| Task | Time |
| --- | --- |
| `npm run check` (type-check, every test, then the cost tests one at a time) | about 11 minutes |
| `npm run test:cost` (the cost tests alone) | about 35 seconds |
| `npm run test:viewer` | about 2 minutes |
| `packages/core/test/staged-roads.test.ts` (stages 1 to 3 for all 682 settlements) | about 10 seconds |
| `packages/core/test/staged-wall.test.ts` (stages 4 and 5 for all 682 settlements) | about 10 seconds |
| `packages/core/test/staged-mesh.test.ts` (stages 6 to 9 for all 682 settlements) | about 30 seconds |
| `packages/core/test/staged-layout.test.ts` (staged layouts for a sample of 57 settlements, and life on them) | about 1 minute |
| `packages/core/test/staged-town.test.ts` (blocks, houses, landmarks, districts, selection and fitting for all 682 settlements, planned once) | about 3 minutes |
| `packages/core/test/village.test.ts` (the village generator's eight steps and layouts for all 136 villages, and life on two) | about 3 minutes |

Node.js 24 or newer runs the TypeScript directly; there is no build step for
the server. Run `npm run check` before calling any task done.

## Layout

| Path | Holds | May depend on |
| --- | --- | --- |
| `packages/core` | World format, AFMG importer, setting pack format, history (`history/`, phase H1), city generator, layout format and generators, daily life, outsiders, the avatar | Nothing in this repository; `d3-delaunay` and `clipper2-ts` |
| `packages/worldgen` | AFMG's generator, vendored untouched in `vendor/afmg/` at commit `2f7c774` (1.161.0), the headless wrapper and its bundle; makes a world from a seed and options | `core` |
| `packages/server` | The library of worlds and its trash, the open world, drafts in a worker thread, edits, SQLite storage, pack loader, commands, world clock, the avatar's state, HTTP API | `core`, `worldgen` |
| `packages/client` | The app (React): library, trash, new world, editing, and the world view (world map, city inspector, living town map) | `core`, for types only; `react` |
| `packs/medieval` | The first setting pack, as YAML | n/a |
| `fixtures/afmg/lomia.json` | The Lomia export used by every test | n/a |
| `fixtures/worlds` | Options and fingerprints of generated test worlds | n/a |

## Rules that always hold

These are enforced by `packages/core/test/boundaries.test.ts` where a test can
enforce them. Do not weaken that test to make a change pass.

1. **`core` is pure.** No disk, network, clock or unseeded randomness. It
   receives parsed data and returns data.
2. **AFMG stops at worldgen and the importer.** Only `packages/worldgen` and
   `packages/core/src/afmg` may know AFMG's structures, field names or option
   names. Everything else reads our own world format and option shapes, so
   that AFMG can be replaced piece by piece. Nothing under
   `packages/worldgen/vendor/afmg/` is edited, and the pinned commit changes
   only when a gameplan says so.
3. **The brief is the generator's only world input.** The city generator
   takes a settlement brief, a setting pack and a seed, and reads nothing else.
4. **No setting knowledge in code.** Code knows the seven workforce
   categories, the brief's flags and the shapes of records. Every occupation,
   building type and district kind lives in the pack. If code needs to know
   that a tanner exists, the design is wrong.
5. **No hard-coded numbers.** Every share, weight, capacity, age, rate and
   probability comes from the pack.
6. **Determinism.** The same inputs give byte-identical output. Each pipeline
   step draws randomness only from its own stream (`stepRng(seed, step)`).
   Lists are output in ID order.
7. **Exact totals.** A city has exactly the brief's population, and category
   and occupation counts sum exactly. Where realism and an exact total
   conflict, keep the total.
8. **Generated data is derived, not stored.** Nothing the city generator
   produces is written to the world store.
9. **No economy.** There are no goods, prices, stock or trade deals. A
   settlement's specialty tags are the only trace of AFMG's economy.
10. **Nothing invented on import.** If the export lacks a value, the field is
    absent. No guessed defaults.
11. **Layout is a separate module that reads a finished city.**
    `packages/core/src/layout` takes a city, its brief, the pack and a seed,
    and never reaches back to change the city. Its random streams are named
    apart from the city generator's (`layout-…` for the grid, `staged-…` for
    the staged generator).
12. **Consumers read the layout format, never the generator.** The viewer,
    the API, the path function and anything built later may use only what
    `layout/records.ts` guarantees. A segment is a polyline and a lot is a
    polygon: nothing that reads a layout may assume straight streets, right
    angles, rectangles or a grid. `layout/grid.ts`, deliberately regular,
    is still there by name; `layout/staged/`, the generator of phases 6E
    and 6F (`sim-6e.md`, `sim-6f.md`), makes every town. A generator may be
    replaced; the format will not.

13. **Nothing is stepped.** (History is the exception: it is stepped once, a
    year at a time, when a world is made, and its result is stored with the
    world. This rule is about residents, outsiders and the avatar.) A
    resident's whereabouts are a pure function of game time: a day plan is derived from the person, the day number, the
    city, the layout, the pack and a seed, and a position is a plan plus a
    game time. There is no tick that moves people. If you find yourself
    updating a position from the previous position, stop.
14. **No day-to-day state.** Nothing about a resident accumulates. A plan's
    random stream comes from the seed, the person's ID and the day number, so
    it never depends on which other plans were computed, or in what order.
15. **`core` never reads a clock.** Game time is always an argument. The
    world clock lives in `server`. The clock and the avatar are the only
    state stored besides the world itself (imported or generated, then
    changed only by edits) and its edit log. A world's history, if it has one,
    is part of the world: written once when it is made, never edited.
16. **The client stays thin.** It moves dots along the trips it was sent,
    shows the outside stays it was sent at their points, moves the avatar
    along the path it was sent, and shows a clock. It does not plan, choose,
    find paths or decide who is nearby.
17. **`life` reads the layout format and the path function**, and nothing
    from the layout generator.
18. **Openness comes from shifts, not plans.** A building is open when
    someone who works there is on shift, worked out in `life/hours.ts` from
    shifts and rest-day duty alone. One person's plan must never depend on
    another person's plan.
19. **Place flags live in the pack.** Code must not know which building
    types are open-air or always open, or which visits are spent outside. An
    outside stay's point is derived from the person, the building and the
    stay, never remembered.
20. **The avatar is never stepped.** Its state is a resting place or a trip,
    in `packages/core/src/avatar`, and its position comes from that state and
    a game time. No timer moves it. It is always on a segment or in a
    building, never at a free point.
21. **Residents are untouched by the avatar.** Nothing in `life` or `layout`
    may read it, and a resident's plan must never depend on it. The avatar
    module reads `life`; never the other way. If a change would make a plan
    depend on the avatar, stop and ask.
22. **Inspecting is not moving.** In the viewer, clicking to look at
    something never moves the avatar; only a button that says so does.
    Hovering changes nothing at all.
23. **A wander is derived, not stepped.** Someone outside moves about the
    lot's open ground along a wander drawn from the person, the building and
    the stay; a building whose lot has none uses its courtyard, then the
    plaza or the street in front (`outsideGrounds`). A wander stays on the
    ground it starts on. The server sends the wander; the client interpolates.
24. **Footprints are format, not decoration.** They go through the layout
    format and its invariants, so that a later generator can supply better
    ones. Whatever reads them may not assume one rectangle per lot.
25. **Colours live in the pack.** Code knows categories and workforce states,
    not which one is red. Add nothing to the map that does not carry
    information.
26. **Crowds are consequences.** Never place, spawn or steer people to make
    somewhere look busy. If a place is busy, it is because many plans led
    there, each sensible on its own. Probabilities must be ones you would
    defend for a town like this; a target is a check on the design, not a
    quota.
27. **No plan reads another plan.** Rounds, errands and strolls are derived
    from the person, the day and the town, never from where others are. A
    round has a random stream of its own.
28. **Rounds, chains and strolls are code; who does them is pack.** Code
    knows that rounds exist. Which occupations patrol, and who fetches
    water, are pack entries. The watch leaves everyone alone.

29. **Move, never make.** How a town is divided into districts, and which
    building holds which lot, may be rearranged without adding, removing or
    changing any person, household, job or building. Where a tier lives,
    which types are everyday buildings and how much housing stands near work
    are pack data: code must not know that the wealthy like the centre.

30. **Outsiders are never residents.** Travellers and vagrants are not in
    the city's people, households or counts, and a town holds exactly the
    brief's population whatever else is in it. A resident's plan must never
    read an outsider: plans are identical with outsiders computed and
    without. Outsiders live in `packages/core/src/outsiders`; of that folder
    the city generator may read only `draw.ts`, and the layout nothing.
31. **A visit is derived from its arrival day.** Who arrives on a day, and
    each party's whole visit, is a pure function of the settlement, the day
    and a seed. No list of who is in town is kept anywhere: asking about day
    40 must not need days 1 to 39. A traveller's ID says when they came. A
    party walking in from an exit is a trip like any other, and its members
    share one plan.
32. **Only the importer learns where routes lead.** A brief says for each
    route exit which settlement is next along it; the generators still read
    nothing but the brief.
33. **Vagrants are never indoors, and the watch leaves them alone.** Where
    they may sleep, and everything they do, is pack data.

34. **Every change to a kept world is an edit.** It is a `WorldEdit` record,
    applied by the pure `applyEdit` in `packages/core/src/edit`, stored with
    the world and kept in its edit log. No endpoint, command or screen writes
    a world's entities any other way. A new kind of change, terrain included,
    is a new kind of edit. An edit that would change residents without saying
    so is refused: that is why cultures are not renamed.
35. **Only the trash deletes a world.** Deleting moves a world's file to the
    trash; a file is removed only by deleting it from the trash or emptying
    it, after a confirmation. Nothing empties the trash on its own.
36. **One open world, for everyone.** The server has at most one world open;
    opening another switches every viewer, and each is told. A world's clock
    and avatar live in its own file.
37. **The generator runs apart.** AFMG's generator keeps global state and
    swaps in its own random number generator; it runs in a worker thread of
    its own (`draft-worker.ts`), never on the server's thread.

## The layout format

A layout belongs to one settlement. Coordinates are metres, origin at the town
centre, x east and y south; bearings are degrees clockwise from north.

- **One lot per building**, and every building has one.
- **The graph is the truth for movement.** A lot is reached through its
  entrance point on its segment. Lots do not connect to each other directly.
- **The brief's bearings are facts.** Exits and water honour them, within
  `BEARING_TOLERANCE` as seen from the centre.
- **District ground** is one or more polygons per district, and no two
  districts' overlap. That is the only rule. A district's ground may be in
  several pieces, and a lot may stand in a neighbour's ground; the census
  (`node scripts/staged-census.ts`) measures both (`measureDistrictGround`).
  A layout's `bridgeLinks` name each bridge with a district's ground at
  each end.
- **Footprints** are the outlines of a lot's buildings: they lie inside the
  lot and do not overlap each other, and the rest of the lot is open ground.
- **Courtyards** are open ground inside a block that belongs to no lot,
  each with the lots that back onto it (a lot onto one at most), clear of
  every lot and roadway.
- **Walls and places.** A town has at most one wall: one closed line, or open
  lines that end at the banks where water parts it, with gates on them, each a junction
  kept by a gatehouse; no segment crosses a wall but at a gate. A plaza is a
  place: open ground that is also the lot of its building. Only a brief
  flagged for either has one.
- **Water has its real shape.** A river may vary in width along its line
  (`widths`, with `width` the mean), and nothing may assume a bank or a
  shore is straight.
- **The summary names the generator** that made the layout, so generators can
  coexist, and carries `ringShare`: the share of street length that runs
  around or toward the centre. An undirected town scores 44%; a town of rings
  and spokes nearly 100%.
- Every length, width and density limit comes from `packs/medieval/layout.yaml`;
  the staged generator's numbers are in its `staged` block.

## The staged generator (phases 6E and 6F)

- **Stages, each final.** Water, then highways and bridges, the harbour, the
  wall, special wards, the mesh, and so on. A later stage never moves what an
  earlier one placed, and nothing is repaired afterwards. Each stage is a
  pure function of the stages before it.
- **One shared mesh.** After stage 7 the town is a mesh of cells with shared
  corners; move a corner and every cell that has it moves. Only main streets
  move corners, and nothing after them does.
- **Polygon arithmetic goes through `staged/shapes.ts`**, which wraps
  `clipper2-ts`. Do not call the library elsewhere, and do not call it once
  per house: rows of rectangles in a block are tested directly.
- **Houses are rectangles.** A house is a rectangle or an L of rectangles on
  its block's edge. It is never clipped to fit: one that does not fit is
  made narrower or shallower, or not built. Test fit with `staged/rects.ts`.
- **A stream per ward.** A ward's blocks draw only on
  `wardRng(seed, ward, step)`, named by the ward's seed point, and each
  block's rows on a stream named by the ward and the block's place in it.
  Never draw a ward's randomness from a stream shared with another ward.
- **Reserve, then fill.** Landmarks claim a ward, a block, a slot or a gate
  before ordinary houses are laid, and are never clipped. Which building
  types are landmarks, what each reserves and its footprint template are
  pack data (`layout.staged.landmarks`): code must not name a temple.
- **Make too many, keep the best.** More houses are made than the town has;
  the town keeps exactly its number, chosen as one town. That choice decides
  which houses exist: making each district's count exact never drops, adds,
  cuts or remakes one. A district is a group of wards; blocks, then single
  houses, change district only across a border where the two grounds
  touch, and the non-touching fallback is counted. A district grows only
  from its body, the largest piece of its blocks that touch; a block that
  holds its district together is never taken, nor emptied house by house;
  a thin district is passed through by being made thicker first.
- **No loops.** The only loop allowed anywhere is "take more ground", at most
  three times.
- **It makes the pack's layouts.** `staged/layout.ts` writes the plan
  (`staged/plan.ts`) in the layout format; the pack names it
  (`generator: staged`), and the grid is made only when asked for by name.
  A settlement under `village.below` residents goes to the village
  generator, `layout/village/` (the Villages section of `sim-6e.md`): no
  mesh, wards or wall ring; the road leads, plots are placed one at a time
  outward from the centre, and lanes are added until every building has one.
  `check: false` returns a layout unchecked, for measuring what a town
  breaks; the API's `?generator=` and the render command use it, to compare.
- **Open ground.** An open-air building's lot is its whole house rectangle,
  built over only as far as the pack's `footprints` coverage for its type.
  Other houses fill their lots; their open ground is the block's courtyard.
- **Its own checks run on every town** (`staged/checks.ts`): overlap,
  houses outside their block or in a passage, clipped landmarks, wards
  without blocks. A count above zero fails the layout.
- **Pins first.** A block pin reserves its block before any rule chooses;
  no pins and an empty list give the same bytes. `redraw` draws named
  wards afresh and must change no other ward's houses.
- **The prototype is a sketch to port, not code to keep.** Where
  `docs/prototypes/proto_wards9.py` and `sim-6e.md` disagree, the document
  wins; where the brief's facts and either disagree, report it.

## Conventions

- **Schemas first.** Records and pack files are Zod schemas with types derived
  from them. Add the schema before the code that uses it.
- **IDs** are strings of the form `kind-number`, such as `settlement-641`.
  Generated records carry the settlement's number and are zero-padded:
  `person-641-000123`.
- **Generator version.** Raise `GENERATOR_VERSION` in
  `packages/core/src/city/generate.ts` whenever output for the same inputs
  would change, and raise the pack's `version` when the pack's data changes.
  Layouts have their own `LAYOUT_VERSION` in
  `packages/core/src/layout/records.ts`, raised whenever a layout for the same
  inputs would change. Daily life has its own `LIFE_VERSION` in
  `packages/core/src/life/records.ts`, raised whenever the plans for the same
  inputs would change. Today they are 6, 14 and 6.
- **New pack fields are optional.** A pack without a field behaves as it did
  before the field existed; `packages/core/test/baselines` holds the
  fingerprints that prove it. A whole pack file may be optional too
  (`OPTIONAL_PACK_FILES`): without `travellers.yaml` a pack has no outsiders.
  `packages/core/test/pack.ts` has a function per phase that takes out of
  the pack what the phase added; tests that hold exact figures from an
  earlier phase run on the pack as it was then.
- **Invariants.** Every rule a generated city must satisfy goes in
  `packages/core/src/city/invariants.ts`, and every rule a layout must satisfy
  in `packages/core/src/layout/invariants.ts`. Each generator runs them on its
  own output; tests run them on every settlement in Lomia. Every rule a day
  plan must satisfy goes in `packages/core/src/life/invariants.ts`.
- **Game time** is a number of game seconds since the start of day 1; day
  numbers count from 1. Times of day in pack files are written `"HH:MM"`.
- **Errors name their subject.** A failure says which settlement, field or
  pack entry caused it and what to change.
- **Tests come with the code**, in the same change. The default limit for a
  test is generous and set once, in `vitest.config.ts`; a test that measures
  cost compares against the yardstick in `packages/core/test/cost.ts`, not
  against a number of seconds, and lives in a `*.cost.test.ts` file of its
  own: those run after every other test, one file at a time, with nothing
  beside them (`vitest.cost.config.ts`), since a yardstick allows for a slow
  machine but not a busy one.
- **Pack files are for people.** Keep the explanatory comments at the top of
  each YAML file accurate when the format changes.
- **Imports** use explicit `.ts` extensions (`.tsx` for React components); the
  client imports types only from `@worldsim/core`.
- **The client's screens are React; the world view is not.** Library, trash,
  new world and editing are components in `packages/client/src/app`. The world
  map, inspector and town map are the imperative code of before, mounted by
  `mountWorldView`, which must take down every stream, timer, listener and
  observer it started (`app.e2e.ts` counts them). Routes live in the hash
  (`address.ts`); the old `#settlement-641` addresses still work.

## Working agreement

- **Stay inside the gameplan's scope.** If something on its "Do not build"
  list seems necessary, stop and ask.
- **Ask, don't guess.** If the data, the code and the gameplan disagree,
  report the disagreement with evidence before working around it.
- **Keep names the code already uses.** Where a gameplan names something
  differently from existing code, follow the code and say so.
- **Setting content is the user's decision.** The pack describes a
  pre-modern fantasy world and may include harsh institutions. Do not remove,
  soften or ignore pack content on your own judgement; if something is unclear,
  list it for review as `specialties.yaml` does for ignored tags. The kinds
  of traveller and the visitors' quarter ship with neutral placeholders that
  the user will replace: do not add, name or omit entertainment types.
- **Update the README** when commands, endpoints or pack files change.

## Later phases, for orientation

Terrain-only world generation, a history simulation that founds the
settlements, states and cultures in place of AFMG's, residents reacting to the
avatar or to outsiders, travel between settlements, goods and trade, lodging
that fills up, encounters and conversation between residents, needs and state
that carry from day to day, persistence of changes, and LLM conversations. Do not build ahead for
these, but do not make choices that block them: records need stable IDs, and
anything a later generator derives must come from the brief, the pack and a
seed.

