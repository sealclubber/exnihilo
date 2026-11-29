# Phase 7B Gameplan — The App: Worlds Made, Kept and Opened From the Interface

Nov 29, 2026 · drafted by Claude for review

## Summary

Today a world comes from the command line (`npm run import`, `npm run world`) into one SQLite file, and the server serves that one world from start to stop. The viewer is a single page of hand-built DOM that assumes a world is already there.

This phase turns that into an app you open and use. It starts on a list of your worlds. From there you make a new world from a seed and options, look at it before keeping it, open any kept world, and edit, copy or delete one, with a trash to undo a delete. The world map and the town views you have now become one screen of that app.

It also lays the framework later screens will be built on:

- a React shell with routing;
- a server that keeps a library of worlds and can switch between them while it runs;
- world generation run apart from the server, in a worker thread;
- one command that starts the whole thing.

**Decisions taken** (Nov 29, 2026):

- **React** for the interface. The two canvas maps (world and town) and the inspector stay as they are. React mounts them; it does not rewrite them in this phase.
- **Browser plus local server**, as today. One command builds the client and starts a server that serves both the API and the page. It can still be reached from another machine on the network. A desktop wrapper can come later without rework.
- **The new-world form** has these fields:
  - **Terrain:** name, seed (with a dice button), heightmap template, size (points), map width and height, and temperature and rainfall.
  - **AFMG's stopgap people layer:** how many states, cultures and towns it makes.
  - Each field can be left on **random**, as AFMG's own form allows.

**Decisions this plan assumes.** Say so before starting if any is wrong.

- **No Save button.** A kept world is a file in the library from the moment it is kept. The clock and the avatar already save themselves into it whenever they change, and nothing else about a world changes yet. A Save button would have nothing to save. "Save a copy" duplicates the file. The only thing that can be lost is a **draft**: a world generated but not yet kept.
- **One open world per server.** Everyone viewing the server sees the same world, as everyone sees the same clock today. Opening another world switches it for every viewer, and each one is told.
- **Worlds are files** in one folder, `data/worlds/`, one SQLite file each, in the existing storage layout plus a few new keys. Copying a world elsewhere means copying its file.
- **Deleting moves a world to the trash**, `data/worlds/trash/`. It can be restored from there. A world is gone for good only when it is deleted from the trash or the trash is emptied, each after a confirmation that names what will go. Nothing empties the trash on its own.
- **A kept world can be edited**, through one path that every later kind of edit will use. Each edit is a typed record, applied by a pure function in core, stored in the world file, and kept in the file's edit log. This phase exposes only:
  - the world's name, current year and era;
  - the names of its settlements, states, provinces, cultures, religions and rivers.
  Terrain, heightmap, cell and water edits come in a later phase, as new kinds of edit on the same path.
- AFMG's towns and states stay in new worlds until the history simulation replaces them. The form says so in a line under those counts.

## What to build

### 1. The world's options, in our own words

A new-world request is our own shape, not AFMG's, so the client and the API never learn AFMG's option names. That follows rule 2 in spirit: AFMG is known only inside `packages/worldgen` and the importer.

`WorldOptionsSchema` (Zod, in `packages/core/src/worldgen-options.ts`, with the type derived from it). The API needs it and the client types it, and core must not depend on worldgen. It holds:

| Field | Meaning | Random when left out |
| --- | --- | --- |
| `name` | The world's name | AFMG's generated name |
| `seed` | Any non-empty text | A fresh seed |
| `template` | One of the 14 template IDs | AFMG's weighted pick |
| `points` | Grid size, 1,000 to 100,000 | AFMG's default density |
| `width`, `height` | Map size in pixels, 320 to 4,096 | 1,280 × 800, AFMG's size when it has no window |
| `temperature` | `{ equator, northPole, southPole }`, °C | AFMG's defaults |
| `precipitation` | 0 to 500, AFMG's percentage | AFMG's default |
| `states`, `cultures`, `towns` | Counts for the stopgap people layer; towns are besides the states' capitals | AFMG's gauss rolls; towns as many as the land supports |

`packages/worldgen` gains:

- `toAfmgOptions(options)`: our shape to AFMG's `map` and `generation`, always in roll mode, so that a missing field is rolled exactly as AFMG rolls it.
- `resolvedOptions(generated)`: the same shape with **every field filled** from what AFMG actually used.

A kept world stores its resolved options, so the same world can be made again: same resolved options, same fingerprint. The form's **"Make again"** uses them.

`GET /api/worldgen/options` describes the form: the template IDs with display names, each field's range and default. The form is built from that response, so adding a field later is a server change.

### 2. The server keeps a library and an open world

**`WorldLibrary`** (`packages/server/src/library.ts`) owns `data/worlds/` (or `WORLDSIM_WORLDS`).

- It lists, opens, copies, trashes, restores and purges world files.
- A world's ID is `world-<n>`, its file `world-<n>.sqlite`.
- `WorldStore` gains a few meta keys:
  - `origin`: `{ kind: 'generated', options }` with the resolved options, or `{ kind: 'imported', file }`.
  - `created`, and `opened` (ISO times; the server, not core, reads the clock).
- `STORAGE_VERSION` stays at 3 if the new keys are optional. A world file from before this phase opens with no origin, and the list shows "origin unknown".

**`WorldSession`** (`packages/server/src/session.ts`) is everything `buildApp` builds today for one world:

- the store;
- the prepared bodies (summary, map, settlements, briefs);
- the `CityCache`;
- the clock and the avatar.

`buildApp(library, pack)` routes every `/api/world…`, `/api/settlements…`, `/api/clock…` and `/api/avatar…` request to the open session. With no world open, those routes answer `409` with `{ error: 'no world is open; open one from /api/worlds' }`.

Opening a world:

1. Stops the old session's clock.
2. Closes its store.
3. Builds the new session.
4. Records it as last opened.

The server opens the last-opened world at start. A world's clock and avatar live in its own file, so each world resumes where it was left.

**Library endpoints:**

| Endpoint | Does |
| --- | --- |
| `GET /api/worlds` | Every world: ID, name, origin, settlements, size, created, last opened, file size; and which is open |
| `POST /api/worlds/:id/open` | Opens it for everyone |
| `POST /api/worlds/close` | Closes the open world |
| `POST /api/worlds/:id/copy` `{ name }` | Copies the file to a new ID. The edit log is copied with it |
| `DELETE /api/worlds/:id` | Moves it to the trash. Refused with 409 for the open world |
| `GET /api/trash` | The worlds in the trash, as `GET /api/worlds` lists them, plus when each was trashed |
| `POST /api/trash/:id/restore` | Moves it back to the library under the same ID. If that ID has been taken since, it gets a new one, and the answer says so |
| `DELETE /api/trash/:id` | Deletes that file for good |
| `DELETE /api/trash` | Empties the trash for good |

**The trash.**

- Moving a world to the trash is a file rename within `data/worlds/`, so it is instant. It is safe for a large world.
- The trashed time is written into the file's meta (`trashed`), so the trash list does not depend on file dates.
- World IDs are never reused while a world with that ID sits in the trash.
- `npm run world` and `npm run import` never write into the trash.
| `POST /api/worlds/import` | An AFMG export as the body. Imported as `npm run import` does, into a new world; the import report is in the answer |

**`/api/session/stream`** (websocket) announces the open world's ID now and whenever it changes. Every viewer listens. When the world changes under it, a viewer returns to the library with a notice: "Opened elsewhere: Castilia". The clock and avatar streams of the old world are closed by the server when it switches.

### 2a. Editing a world

Every change to a kept world goes one way, so that terrain edits can join later without a second mechanism.

**`WorldEditSchema`** (Zod, `packages/core/src/edit/records.ts`) is a discriminated union on `kind`. This phase has two kinds:

| Kind | Fields | Changes |
| --- | --- | --- |
| `world-info` | any of `name`, `currentYear`, `eraName` | `world.info` |
| `rename` | `entityId` (a settlement, state, province, culture, religion or river ID), `name` | That entity's `name` |

**`applyEdit(world, edit)`** (`packages/core/src/edit/apply.ts`) is pure:

- It returns a new `World` that still passes `WorldSchema`, or throws an `EditError` that names the field or entity at fault.
- It never changes anything the edit does not name.
- It is tested on Lomia for every kind. A later kind, such as raising a cell's height, is a new branch of the union and of `applyEdit`, with its own checks. The endpoint, the log and the client do not change.

**In the world file:**

- A new table `edit (number INTEGER PRIMARY KEY, at TEXT, data TEXT)` is the **edit log**, in order.
- The entities an edit changes are rewritten in the same transaction. The stored world is always the edited world, so opening a world never replays the log.
- The log is a record for later undo, history and debugging. This phase does not read it back except to list it.

**Endpoints:**

| Endpoint | Does |
| --- | --- |
| `POST /api/worlds/:id/edits` | Body: one `WorldEdit`, or a list of them, applied all or nothing. Answers the new summary. Works on any world in the library, open or not |
| `GET /api/worlds/:id/edits` | The edit log, newest first, paged as the city lists are |

**What an edit means for an open world.**

- When the open world is edited, its session is rebuilt from the stored world. That means new prepared bodies and a new `CityCache`; the clock and avatar are kept.
- `/api/session/stream` then announces `{ worldId, edited: true }`. A viewer reloads the world map, and the town it is showing.
- A city or layout generated before the edit is never patched; it is generated again from the new brief, as rule 8 already requires.
- An edit that would leave the avatar somewhere that no longer exists is refused, naming the avatar. No edit in this phase can do that; the check is there for later kinds.

**The rules still hold.** An edit is not an import, so rule 10 is untouched. A settlement renamed by an edit keeps its ID and its seed, so its residents are the same people in the same households, jobs and buildings. Only the names built from the settlement's name change: the city's `settlementName`, and district names that use the `settlement` word (`city/generate.ts`). `GENERATOR_VERSION` does not change, because the same brief still gives the same city. The year and the era are only displayed today; nothing generated reads them.

**The command line stays.**

- `npm run import` and `npm run world` write a **new world into the library**, taking `--name`, and print its ID.
- `--db <file>` still writes that one file, for tests and scripts.
- `WORLDSIM_DB` still makes the server serve one file. That is the single-world mode the existing tests use, and in it the library endpoints answer 409.
- On first start, if the library is empty and `data/world.sqlite` exists, it is moved into the library as `world-1`, and the server says so.

### 3. Generation in a worker

AFMG's generator keeps global state and replaces `Math.random` while it runs. A 100,000-point world takes about 8 seconds and 1.4 GB of memory. It does not belong on the server's thread.

`packages/server/src/drafts.ts`:

- It runs `generateExport` and `importAfmg` in a `worker_threads` worker, **one new worker per draft**, which exits afterwards so its memory goes back.
- **One draft at a time.** Asking for another discards the running or waiting one, and terminates its worker.
- A draft holds the imported `World`, its import report, its resolved options, and the map geometry for a preview, all in memory.

| Endpoint | Does |
| --- | --- |
| `POST /api/drafts` | Body: `WorldOptions`, validated by the schema before any work. Answers `202 { draftId }` |
| `GET /api/drafts/current` | `{ draftId, state: 'generating' \| 'importing' \| 'ready' \| 'failed', error?, seconds }`. A failure names the option at fault where it can |
| `GET /api/drafts/:id/map` | The draft's `MapGeometry`, the same shape as `/api/map`, for the preview |
| `GET /api/drafts/:id/summary` | Name, resolved options, counts (cells, rivers, settlements, states), the import report's warnings |
| `POST /api/drafts/:id/keep` | Body: `{ name?, open?: boolean }`. Writes it to the library; answers its world ID. `open` defaults to true |
| `DELETE /api/drafts/:id` | Discards it |

Progress is the state above, not a percentage. AFMG's pipeline gives no hook to report its steps without editing `vendor/afmg/`, which is still not allowed. The client shows the state and the seconds so far.

### 4. The React shell

**Client setup:**

- Add `react`, `react-dom`, their types and `@vitejs/plugin-react` to `packages/client`, at exact versions.
- In `tsconfig`: `"jsx": "react-jsx"`. TSX is checked by the existing `tsc -p` in `npm run check`; nothing new joins the check.

**Routes** are kept in the hash, as today, so the client stays a static page:

| Route | Screen |
| --- | --- |
| `#/` | The library |
| `#/new` | New world: form, then preview |
| `#/world` | The open world's map (today's page) |
| `#/world/settlement-641` | The map with a settlement chosen |
| `#/world/settlement-641/city` | Its town, as today's `/city` suffix |
| `#/worlds/world-3/edit` | Edit a world: its details and names |
| `#/trash` | The trash |

The old form, `#settlement-641` and `#settlement-641/city`, is redirected to the new one. The existing e2e tests use it and must keep passing unchanged. A small router of our own (a hook over `hashchange`) does this; no router library is needed for five routes.

**The world screen wraps what exists.**

- Today's `main.ts` becomes `mountWorldView(element, api)`, returning a function that unmounts it: it stops its listeners, observers and animation frames, and closes its sockets.
- A `WorldScreen` component calls it in an effect.
- The inspector, town map, clock bar and avatar code are moved, not rewritten. Their behaviour must not change.

**The shell:**

- A top bar with the open world's name and a menu: Library, New world, Save a copy, Close world.
- An error boundary that shows a failure and a way back to the library.
- A notice area for messages such as "Opened elsewhere".

`api.ts` gains typed functions for the library and draft endpoints. The types come from `@worldsim/core`, types only, as now.

### 5. The library screen

- A list of worlds, the open one marked, last opened first. Each row shows:
  - the name;
  - the origin: template and seed, or "imported";
  - the number of settlements;
  - the date created and the date last opened.
- **Actions on a row:** Open, Edit, Copy, Delete.
  - Delete moves the world to the trash without asking, and shows a notice with **Undo**, which restores it. It is disabled on the open world.
  - Rename in place is an edit of kind `world-info`.
- A **Trash** link shows how many worlds are in it. The trash screen lists them with when each was trashed, and offers **Restore**, **Delete for good** and **Empty trash**. Each of the last two asks first, naming the worlds and saying it cannot be undone.
- **New world** goes to `#/new`. **Import AFMG export…** takes a `.json` file and shows the import report's warnings afterwards.
- An empty library says so and offers both.

### 6. The new-world screen

**The form** is built from `/api/worldgen/options`.

- Every field shows **random** until it is set. A field can be put back to random.
- The seed has a dice button.
- Size is offered as presets with their measured cost: 5,000 points (about 0.6 s), 10,000 (about 1 s), 20,000 (about 2 s), 50,000 (about 4.4 s), and 100,000 (about 8 s, 1.4 GB).
- The people-layer counts sit under a line saying they are AFMG's placeholders until history exists.

**Generate** shows the state and the seconds while it runs. When the draft is ready, the screen shows:

- a preview of the map, drawn with the same `buildScene` and `draw` as the world map;
- the summary and its warnings;
- the resolved options. Each rolled value is shown, and can be kept by pinning it before regenerating.

**Actions:**

- **Keep** (with the name, editable) opens the world.
- **Regenerate** makes another draft with the same pins and a new seed.
- **Discard** drops the draft.

Leaving the screen with a ready draft asks first.

### 6a. The edit screen

`#/worlds/:id/edit`, reached from the library, and from the top bar's menu for the open world.

- **Details:** name, current year, era. Saved with one button, as one `world-info` edit.
- **Names:** a searchable table of the world's settlements, states, provinces, cultures, religions and rivers, by kind. Each name can be edited in place, and each change is a `rename` edit.
- **History:** the edit log, newest first, with what each edit changed.
- The screen is built as sections, one per group of edit kinds. A later phase adds a **Terrain** section, with the map as its canvas, beside these two.

### 7. One command

`npm start`:

1. Builds the client (`vite build`).
2. Starts the server.
3. The server serves `packages/client/dist` at `/` through `@fastify/static`, beside the API under `/api`.

`npm run server` and `npm run client` remain for development. In production the client calls the API on its own origin; `VITE_API_URL` still overrides that.

## Order of work

Commit after each step. Branch `7b-app` from `7a-worldgen` (or from `main` once 7A is merged).

1. **Options.**
   - Do: `WorldOptionsSchema` in core; `toAfmgOptions` and `resolvedOptions` in worldgen.
   - **Done when:** for both fixture worlds, options given in full reproduce their fingerprints. Options left random resolve to values that, given back in full, reproduce the same world. An out-of-range field is refused naming the field.
2. **Library and session.**
   - Do: `WorldLibrary`, `WorldSession`, the meta keys, the endpoints, the trash, the session stream, the first-start move, and the command-line changes.
   - **Done when:** the server tests pass on an in-memory or temporary library. Every existing API test passes in `WORLDSIM_DB` mode unchanged. Switching worlds gives each its own clock and avatar.
3. **Drafts.**
   - Do: the worker and the draft endpoints.
   - **Done when:** a 2,000-point draft goes from generating to ready, keeps into the library and opens. A second request discards the first. A bad option is refused before any worker starts. A worker that throws reports `failed` with its message. The server answers `/api/worlds` while a 20,000-point draft is generating.
4. **React shell.**
   - Do: React added, the router, `mountWorldView`, the world screen.
   - **Done when:** `npm run test:viewer` passes with **no change** to `viewer.e2e.ts` or `new-world.e2e.ts`. Mounting and unmounting the world screen ten times leaves no listeners or sockets behind; a test counts them.
5. **Edits.**
   - Do: `WorldEditSchema`, `applyEdit`, the edit table and log, the edit endpoints, and rebuilding the open session.
   - **Done when:** each kind applies to Lomia and changes only what it names. A bad edit is refused, naming its field or entity, and leaves the file byte for byte as it was. An edit of the open world is served at once. A renamed settlement's city has the same people as before.
6. **Library, trash and edit screens**, with import.
   - **Done when:** an e2e test does the following on worlds: opens, renames, copies and deletes one; undoes a delete; restores one from the trash; deletes one for good; renames a settlement on the edit screen and sees the new name on the world map; and imports Lomia from the fixture file.
7. **New-world screen.**
   - **Done when:** an e2e test does the following: sets a seed, a template and 5,000 points; generates; sees the preview; keeps the world; lands on its map; and enters its largest town with people walking.
8. **One command and documents.**
   - Do: `npm start`; the README (commands, endpoints, the library folder, the screens); `CLAUDE.md`'s commands table and its line on how worlds come to exist; `FINDINGS-7B.md`.
   - **Done when:** `npm run check` and `npm run test:viewer` pass.

## Tests and acceptance

| Test | Passes when |
| --- | --- |
| Options round trip | Resolved options, given back, make the same fingerprint |
| Options refused | Each out-of-range field is refused, naming it |
| Library | List, copy and delete work on files; deleting the open world is refused |
| Trash | Delete moves to the trash and restore brings it back, byte for byte. Purge and empty remove files. A restored world whose ID was taken gets a new one. IDs in the trash are not reused |
| Edits | Each kind applies and changes only what it names. A refused edit leaves the file unchanged. Several edits in one request apply all or nothing. The log lists them in order |
| Edits and the open world | An edit to the open world is served at once. The session stream announces it. The clock and the avatar are untouched |
| Same people after a rename | A renamed settlement's city has the same people, households, jobs and buildings; only its `settlementName` and the district names made from it differ |
| Switching | After opening world B, every world route serves B. A's clock and avatar are where they were when A is opened again |
| Old files | A file written before this phase opens and lists with "origin unknown" |
| Single-world mode | Every existing server test passes under `WORLDSIM_DB` unchanged |
| Drafts | Generating, ready, kept and opened; replaced; failed with a message; server responsive meanwhile |
| Worker memory | After a 20,000-point draft is kept, the worker has exited |
| Viewer unchanged | Both existing e2e files pass unedited |
| No leaks | Ten mounts and unmounts of the world screen leave no listeners or sockets |
| Library e2e | Open, rename, copy, delete, undo, restore, delete for good, import |
| Edit e2e | A settlement renamed on the edit screen is renamed on the world map |
| New world e2e | Form, generate, preview, keep, map, town |

## Rules, stop conditions, out of scope

**Rules.**

- Nothing under `vendor/afmg/` is edited, and the pinned commit stays `2d95440`.
- The client imports types only from `@worldsim/core`. AFMG's option names appear nowhere outside `packages/worldgen` and the importer.
- `core` stays pure. Times such as `created` and `opened` are read in the server.
- Existing behaviour of the world map, the inspector and the town map does not change. Moved code is moved, not improved.
- Every rule in `CLAUDE.md` still holds. In particular, the clock and the avatar remain the only stored state besides the world, now one of each per world file. The edit log is part of the world, and records how it came to be as it is.
- Nothing deletes a world file except an explicit delete from the trash, or emptying it.
- Every change to a world goes through `applyEdit`. No endpoint or command writes world entities any other way.

**Stop and report if:**

- AFMG's bundle will not run inside a `worker_threads` worker as it runs on the main thread, for instance because of a global it expects.
- A 100,000-point draft in a worker takes more than twice its main-thread time, or the server stops answering while it runs.
- The existing e2e tests cannot pass without editing them.
- Switching worlds would need a rule in `CLAUDE.md` changed, such as the clock living outside the world file.

**Out of scope.**

- A desktop wrapper (Electron, Tauri).
- More than one open world, users, permissions or login. Anyone who can reach the server can delete a world, as anyone can move the clock today; the README says so.
- Editing terrain, heightmaps, cells or water, and moving or adding settlements. The edit path is built so that these come later as new kinds of edit.
- Undo of edits. The log is kept so that undo can come later.
- Terrain-only generation and cutting AFMG's people steps. That is its own phase, before history.
- Rewriting the inspector, the town map or the clock bar in React. They are mounted as they are; porting them is later work, screen by screen.
- Versions of a world file, and exporting a world back to AFMG.
