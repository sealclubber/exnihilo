# Phase 7B Findings — The App

Nov 29, 2026 · branch `7b-app`

The gameplan is `sim-7b.md`. All eight steps are done: one commit per step, plus one fix to the boundaries test. This file has:

- what was built;
- where the build departs from the plan;
- what was found on the way;
- what the checks say.

## What was built

| Step | Commit | Result |
| --- | --- | --- |
| 1. Options | `8183d12` | `WorldOptionsSchema` in core. `toAfmgOptions`, `resolvedOptions` and `makeWorld` in worldgen. Both fixture worlds come out again from their options, and again from every option as resolved. A field out of range, or a template that is not offered, is refused by name. |
| 2. Library and session | `58fa1dd` | A library folder holds one SQLite file per world, plus a trash. The server opens one world for everyone and switches while it runs. `/api/session/stream` tells viewers. Each world keeps its own clock and avatar. `WORLDSIM_DB` still serves one file. All 117 server tests that existed before pass unchanged. |
| 3. Drafts | `7ec3a3d` | A world is made in a worker thread of its own, which ends when the world is made. There is one draft at a time. Options are checked before any worker starts. |
| 4. React shell | `3671f65` | React 19.3.1. Routes are kept in the address after `#`, and the old addresses still work. `mountWorldView` mounts and unmounts today's viewer. `viewer.e2e.ts` and `new-world.e2e.ts` pass unedited. Ten mounts and unmounts leave nothing alive. |
| (fix) | `f2ca77d` | The boundaries test now reads `.tsx` files as well. Step 3 had broken it with a comment; that is fixed. |
| 5. Edits | `3dfc327` | `WorldEdit` with two kinds, `world-info` and `rename`. `applyEdit` is pure. Each world file gets an edit table, and the open world is rebuilt after an edit. A renamed settlement keeps its people. |
| 6. Screens | `a6a3f49` | The library, the trash and the edit screen, plus importing an export. |
| 7. New world | `4208dc6` | The form, a preview, pinning a rolled value, Keep, Regenerate and Discard. |
| 8. One command | this commit | `npm start`, the README, `CLAUDE.md` and these findings. |

**Timings**, on the development machine, generating and importing in the worker:

| Points | Time | Memory |
| --- | --- | --- |
| 5,000 | 0.6 s | 320 MB peak |
| 50,000 | 4.4 s | 770 MB peak |
| 100,000 | 9.6 s | about 1.1 GB |

- The 5,000- and 50,000-point peaks were measured in a separate process.
- The 100,000-point figure is the server's own memory afterwards: it was holding the draft, and the worker had exited.
- During the 100,000-point draft, the server answered its slowest status request in 1 ms.
- Phase 7A measured 8.4 s for generating alone, on the main thread. The stop condition was twice that, so 9.6 s is well inside it.

## Departures from the plan

1. **Cultures cannot be renamed.**
   - The city generator finds a culture's species by the culture's name: `pack.cultures.cultures[brief.culture.name]` (`city/generate.ts:65`, `cultures.yaml`).
   - A renamed culture would fall back to the pack's default species, so the residents of its towns would change.
   - A rename of a culture is refused, and the reason is given. The edit screen says so too.
   - **For review:** should cultures be found by ID, or by a key of their own, so that their names can change freely?
2. **Towns are counted besides capitals.**
   - AFMG's `burgs.limit` leaves out the capitals, one per state (`burgs-generator.ts`).
   - The form's field therefore reads "Towns besides capitals". Its highest value, 1,000, means as many as the land supports.
3. **The usual map size is 1,280 × 800, not 1,920 × 1,080.** That is AFMG's size when it has no window to measure. The plan's number was a guess; the gameplan has been corrected.
4. **The seed's dice asks the server.**
   - No shipped code may call an unseeded random generator; the boundaries test checks this.
   - The client therefore gets a seed from `GET /api/worldgen/seed`, which makes it as a new world's seed is made.
   - The button is labelled **Roll**: the headless browser has no emoji font.
5. **Leaving the new-world screen does not ask first.**
   - The draft lives on the server until it is kept, discarded or replaced.
   - Leaving loses nothing, and coming back shows the draft again; the e2e test does exactly that.
   - `GET /api/drafts/current` answers `null`, not 404, when there is no draft.
6. **The bar along the top sits above the world view's own header.** It does not replace it. The two show different things: the app's menu, and the world's name, date and status. The world view is unchanged, as the plan required.
7. **There is no `@vitejs/plugin-react`.**
   - Vite 8 compiles TSX itself, and `tsc` checks it with `"jsx": "react-jsx"`.
   - The plugin would only add hot reloading of components.
   - Dependencies added:
     - `react` and `react-dom` 19.3.1;
     - `@types/react` and `@types/react-dom` 19.3.0;
     - `@fastify/static` 10.1.11.
   - The newer `@types/react` and `@fastify/static` releases were under two weeks old, so the versions before them were taken.

## Found on the way

1. **One town in eleven in a generated world cannot be made yet.**
   - AFMG 1.159 gives settlements specialty tags that `specialties.yaml` does not list. A city whose brief carries an unlisted tag refuses to be made, with the error "give it occupations or mark it ignored".
   - The count was 2,099 of 23,775 settlements, across 28 generated worlds (14 templates, 2 seeds, 10,000 points).
   - The missing tags, with how many settlements carry each:

     | Tag | Settlements |
     | --- | --- |
     | tack | 1,804 |
     | salt | 49 |
     | clay | 33 |
     | iron | 26 |
     | honey | 26 |
     | copper | 19 |
     | camels | 18 |
     | tea | 16 |
     | white sand | 15 |
     | gold | 14 |
     | tobacco | 14 |
     | game | 14 |
     | mahogany | 10 |
     | silk | 10 |
     | wood | 9 |
     | wool | 6 |
     | dyes | 5 |
     | grain | 5 |
     | olives | 4 |
     | stone | 4 |
     | hemp | 1 |

   - The pack is setting content, so it is left as it is, for your decision. Each tag could be given occupations, or marked `ignore`.
   - Meanwhile the e2e tests enter only towns whose tags are all listed.
2. **Two viewer tests are timing-sensitive.**
   - "Marks on the map the person whose entry is hovered in the around-you panel" failed once in four full runs and passed alone. People move under the cursor.
   - The watchman-colour test failed once in phase 6G's wrap-up, and has passed every run since.
   - Neither was changed.
3. **The life cost test fails when the machine is busy.**
   - "Plans one day for Badanos within a few times a fixed piece of work" measured 8.8 and 6.5 yardsticks against a limit of 6. Both times, browser tests were running alongside it.
   - It passes alone, and in a check on a quiet machine.
4. **A rename changes every copy of a name.**
   - Briefs carry the names of their state, province, religion and river.
   - Each route exit carries the name, culture and state of the town it leads to.
   - A rename of a settlement or a state updates the route exits that lead to it. The tests check every copy.
   - A renamed settlement's city keeps its people, households, jobs and buildings. Only its `settlementName` changes, and any district named after the settlement.

## Towns are load-bearing: what cutting AFMG's burgs would take

This is for planning the history phase, and for the culture question above. The plan "generate world >
generate history > history creates the population centres" is right. But AFMG's towns (its *burgs*) are not
an extra layer laid over the map. Most of what is on the map besides terrain comes from them. So does every
input our town generator has.

### Inside AFMG

The order of AFMG's pipeline (`vendor/afmg/model/generation-pipeline.ts`), with what each step needs:

| Steps | Needs burgs? | What they make |
| --- | --- | --- |
| `grid` … `ice` (heightmap, lakes, temperature, rainfall, the refined cells, rivers, biomes, ice) | No | The terrain. Everything up to here stands without a single town. |
| `goods`, `rankCells` | No | What each cell yields, and how good each cell is to live on: its population score |
| `cultures`, `culturesExpand` | No, but burgs need them | Culture centres placed on well-ranked cells and spread over the land. `Burgs.generate` only places towns on populated cells that have a culture (`burgs-generator.ts`: "There is no populated cells with culture assigned. Cannot generate states") |
| `burgs` | (makes them) | Capitals first, then towns, placed by cell rank and culture |
| `states` | Yes | Each state grows outward from a capital burg (`states-generator.ts`) |
| `routes` | Yes | Roads, trails and sea routes are drawn between burgs (`routes-generator.ts`). With no burgs there are no routes. |
| `religions` | Yes | Religions spread from origins among the burgs |
| `burgsSpecify` | Yes | A town's port, walls, citadel, plaza, temple and shanty town; its size group |
| `provinces` | Yes | Provinces are formed around burgs, capitals first, then by population (`provinces-generator.ts`) |
| `markets`, `production` | Yes | The goods a town is known for, which become our specialty tags |
| `riversSpecify`, `featureNames` | Cultures | Names for rivers and features, from the cultures' name bases |

So "cut the pipeline after the terrain" means stopping after `ice` (or `rankCells`). Everything from
`cultures` onward then goes: no towns, but also no states, provinces, religions, routes or specialties, and no
names for rivers.

### Inside this project

A settlement brief is the only world input the town generator has (rule 3). Almost every field of a brief
comes from a burg or from something a burg made:

| Brief field | Comes from |
| --- | --- |
| `population`, `sizeGroup` | The burg's population and AFMG's size group |
| `flags`: capital, port, citadel, walls, plaza, temple, shanty town | `burgsSpecify` |
| `state`, `province`, `isProvinceSeat` | States and provinces, which are grown from burgs |
| `culture`, with its name base | The culture the burg's cell belongs to |
| `religion` | The religion of the burg's cell |
| `specialtyTags` | AFMG's goods and production for the burg |
| `routes`, with `leadsTo` for each exit | AFMG's routes, which run between burgs, and the next burg along each one |
| `river`, `coast`, `climate` | The terrain: these would survive the cut |
| `seed` | Derived from the settlement's ID |

From the brief come the city, its layout, its daily life and its outsiders. Travellers arrive along the routes
and say which town they came from, using `leadsTo`.

### What this means for the history phase

Whatever founds the towns has to hand over everything a brief holds, or the brief has to change. Concretely,
the history step (or AFMG steps run after it) must supply:

1. **Towns:** where they are, how many people they have, and what they are (port, walls, temple and so on).
2. **Who they belong to:** a state, a province and a seat of each, a culture with a name base, and a religion.
3. **Routes between them.** AFMG draws routes from the towns. Without AFMG's step there are no roads, and no
   exits at the edge of a town.
4. **Specialties**, or a decision that history supplies them some other way (rule 9: specialty tags are the only
   trace of an economy).
5. **Names**, for towns and for rivers. AFMG names rivers after the burgs are placed.

There are three ways to get there:

- **(a)** Keep AFMG's culture and burg steps as history's starting point. History then rewrites or prunes towns
  and states. This is the least work, but the map still begins as AFMG imagined it.
- **(b)** History places its own towns, then AFMG's later steps run on them: states, routes, provinces,
  religions and `burgsSpecify`. Checked and working; see below.
- **(c)** Our own steps replace AFMG's from `cultures` onward. This is the most work, and nothing of AFMG's
  people layer is left.

### Can AFMG take towns it did not place? Yes, checked

**Method.** I read the code, then ran a prototype: `docs/prototypes/afmg-our-towns-steps.ts`, with the check in
`afmg-our-towns-run.ts`. It runs AFMG's steps one by one from our own wrapper (nothing under `vendor/afmg/` is
edited). After `culturesExpand` it skips `Burgs.generate` and puts in towns of its own:

- 104 towns, on every 40th populated cell by score;
- the first 8 are capitals;
- each has its own name, population, walls, citadel, plaza and temple.

Then AFMG's remaining steps run as usual. The test world: seed 1127, continents, 10,000 points.

| What was checked | Result |
| --- | --- |
| Our towns after the whole pipeline | All 104 kept: same IDs, same cells. No field we set was changed (name, population, walls, capital) |
| States | 8, each grown from one of our capitals. 103 towns belong to a state; one stands in neutral land |
| Routes | 82 routes; every one of our 104 towns is on a route |
| Ports | 12, assigned by AFMG (see below) |
| Provinces, religions | 37 provinces, 21 religions |
| River names, specialties | All 175 rivers named. Towns given goods, such as artillery, coins and jewelry for a capital |
| Size groups | Worked out by AFMG from our populations: 8 capitals, 69 towns, 27 villages |
| Through our importer | 104 settlements, 10 warnings. Briefs carry our flags, AFMG's state names, routes and specialty tags |

**What a town handed to AFMG must be:**

1. **Capitals first.** A state's ID is its capital's burg ID, and states are looked up by array position
   (`createStates` and `expandStates` in `states-generator.ts`). So the capitals must be burgs 1 to N, in order,
   before any other town. Checked: with the capitals placed last, the `states` step fails ("Cannot destructure
   property 'type' of 'states[s]'").
2. **The shape AFMG's own step makes.**
   - Each town needs: `i`, `cell`, `x`, `y`, `culture`, `feature` (`cells.f` of its cell), `capital` (1 or 0),
     `state` (its own ID for a capital, 0 otherwise), `name` and `tags`.
   - `cells.burg` must name the town on its cell.
   - Each culture's `center` and `type` must exist, so AFMG's culture steps, or a stand-in for them, still come
     first.
3. **`lock: true` keeps what history decided.**
   - `Burgs.specify` skips a locked town (`burgs-generator.ts`), so its population, walls, citadel, plaza,
     temple and shanty town stay as given. AFMG still works out its size group.
   - `assignPorts` also skips locked towns. Either history sets `port` itself (the ID of the body of water), or
     the towns are locked only after `Burgs.assignPorts()` has run, as the prototype did: that gave 12 ports,
     against none when they were locked before.
4. **Other hooks.**
   - `Routes.generate(lockedRoutes)` keeps routes it is given, so roads history made could be handed in.
   - `States.regenerate` picks capitals from towns that already exist, weighted by population. So history
     could place towns without saying which are capitals.
   - States, provinces and religions have locks of their own.
   - `Burgs.add(x, y)` is meant for a finished map: it reads `cells.state` and calls `Routes.connect`. It cannot
     be used before the `states` and `routes` steps.

So **way (b)**, where history places the towns and AFMG's later steps run on them, works with no change to
AFMG. It needs only that our wrapper run the steps itself rather than call `GenerationPipeline.run`. Two of the
later steps are random: state names and growth, and religions. They draw on AFMG's seeded generator, so the
result is deterministic for a given seed and set of towns.

**Cultures come before towns in AFMG.** That matters for the culture question. Today a culture is a territory
with a name base, and the setting pack keys a culture's species by its name (`cultures.yaml`). If history founds
the towns, it decides who lives where. The culture record would then naturally carry its people (species and
name base) itself, rather than the pack looking its species up by a name. That would also make the rename
question go away.

## Checks

Final runs, on a quiet machine, before the last commit:

| Run | Result |
| --- | --- |
| `npm run check` | Exit 0. 64 test files; 1,200 tests passed, 1 skipped, in 622 s |
| `npm run test:viewer` | Exit 0. 3 test files; 37 tests passed, in 122 s |

- 1 test is skipped: the rounds market test, left for review since phase 6G.
- `test:viewer` now has three files:
  - `viewer.e2e.ts`, with 25 tests, unedited;
  - `new-world.e2e.ts`, with 2 tests, unedited;
  - `app.e2e.ts`, with 10 tests, new.

## Not done, as the plan said

- A desktop wrapper.
- Users and permissions. Anyone who can reach the server can delete a world.
- Editing terrain.
- Undoing an edit. The log is kept so that undo can come later.
- Cutting AFMG's people steps out of generation.
- Porting the inspector and the town map to React.
