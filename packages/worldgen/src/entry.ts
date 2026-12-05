/**
 * AFMG's generator, run headless: its whole generation pipeline as one function.
 *
 * Bundled with AFMG's source (`vendor/afmg/`, untouched) into `dist/afmg.mjs` by `scripts/build.ts`. Ported from
 * `docs/prototypes/afmg-headless-entry.ts`. The generator keeps its state in globals (`grid`, `pack`,
 * `options`) and replaces `Math.random` with a seeded generator, so one world is made at a time and
 * `Math.random` is put back afterwards, whether or not the run succeeds. AFMG's modules are imported only once
 * the browser stubs below are in place, as some of them read `window` or `document` when they load.
 */
// 1. The three things AFMG expects of a browser.
const g = globalThis as Record<string, unknown>;
if (typeof g.window === 'undefined') g.window = globalThis;
if (typeof g.Node === 'undefined')
  g.Node = class {
    addEventListener() {}
    removeEventListener() {}
  };
// AFMG reads its page's address: `?options=default` asks for the map a fresh browser would make, ignoring the
// values a user pinned in `localStorage` (`model/options/pins.ts`).
if (typeof g.location === 'undefined') g.location = { href: 'http://localhost/?options=default' };
if (typeof g.document === 'undefined')
  g.document = { readyState: 'complete', addEventListener: () => {}, getElementById: () => null, querySelector: () => null };
Object.assign(globalThis, { grid: undefined, pack: {} });

/** Any part of AFMG's options: objects are merged over the defaults key by key; anything else replaces. */
export type PartialOptions = { [key: string]: unknown };

export interface Generated {
  grid: any;
  pack: any;
  options: any;
  /** The world as AFMG's "Full" JSON export, the text a downloaded `.json` file holds. */
  json: string;
}

const isPlain = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;

function mergeInto(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(source)) {
    if (isPlain(value) && isPlain(target[key])) mergeInto(target[key] as Record<string, unknown>, value);
    else target[key] = structuredClone(value);
  }
}

/**
 * History's result, as the wrapper hands it to AFMG's later steps (phase H1). Cultures and states are numbered from 1
 * in AFMG's way, 0 being none: culture `k + 1` is `cultures[k]`, and in H1 state `k + 1` is culture `k + 1`'s.
 */
export interface Handover {
  /** A name base's ID, and the cell of the culture's capital. */
  cultures: Array<{ base: string; center: number }>;
  /** Capitals first, in their states' order; whole people. */
  towns: Array<{ cell: number; population: number; state: number; capital: boolean }>;
  /** Each cell's state, 0 for none. */
  cellState: ArrayLike<number>;
}

/**
 * Called once AFMG's terrain steps are done, with its `pack`, `grid` and `options` as they stand: returns the history
 * to hand over. The wrapper's caller supplies it; the bundle knows nothing of history.
 */
export type HistoryHook = (made: { pack: any; grid: any; options: any }) => Handover | Promise<Handover>;

/** How the options are made: AFMG's defaults, or what a new map in AFMG rolls from the seed. */
export interface Settings {
  /**
   * Roll what AFMG rolls for a new map (`Options.randomize`: the template, cultures, states, climate, the map's
   * name and more) from `map.seed` before the caller's options are merged over it. Without it the caller's
   * options are merged over AFMG's bare defaults, which is right for saved settings, such as an export's.
   */
  roll?: boolean;
  /**
   * Make the towns, cultures and states from a history in place of AFMG's (`runWithHistory`). Without it AFMG's whole
   * pipeline runs, as before.
   */
  history?: HistoryHook;
}

async function run(given: PartialOptions, { roll = false, history }: Settings): Promise<Generated> {
  const original = Math.random;
  try {
    // 2. Nothing of the last world is left.
    Object.assign(globalThis, { grid: undefined, pack: {} });
    const { Options } = await import('@/model/options/options-model');
    const { GenerationPipeline } = await import('@/model/generation-pipeline');
    const { log } = await import('@/utils/logger');
    // AFMG times every step on the console; warnings and errors still show.
    log.enabled.time = false;
    log.enabled.info = false;
    // 3. Fresh defaults for every world, or one world's settings leak into the next.
    g.options = Options.getDefaultOptions();
    if (roll) {
      // As AFMG's `generate` in `app/lifecycle.ts` does for a new map with a given seed. `setSeed` (`app/seed.ts`)
      // is its two lines for a given seed, copied: importing it brings the whole app.
      const seed = (given.map as { seed?: unknown } | undefined)?.seed;
      if (typeof seed !== 'string' || seed === '') throw new Error('AFMG options: map.seed is missing');
      const { default: Alea } = await import('alea');
      Options.setGraphSize();
      (g.options as { map: { seed: string } }).map.seed = seed;
      Math.random = Alea(seed);
      Options.randomize();
    }
    // 4. The caller's options. AFMG's interface fills in the seed and the template; without it both are empty, and
    // a template that is not one of the procedural ones is taken for an image heightmap, which needs a canvas.
    mergeInto(g.options as Record<string, unknown>, given);
    const { heightmapTemplates } = await import('@/data/heightmap-templates');
    const chosen = g.options as { map: { seed: unknown }; generation: { template: unknown } };
    if (typeof chosen.generation.template !== 'string' || !(chosen.generation.template in heightmapTemplates)) {
      throw new Error(
        `AFMG options: generation.template must be one of ${Object.keys(heightmapTemplates).join(', ')}, but is ${JSON.stringify(chosen.generation.template)} (image heightmaps are not supported)`,
      );
    }
    if (chosen.map.seed === '' || chosen.map.seed === undefined) throw new Error('AFMG options: map.seed is missing');
    // AFMG never finishes with no points at all.
    const points = (g.options as { map: { graph: { points?: unknown } } }).map.graph?.points;
    if (typeof points === 'number' && points <= 0) throw new Error(`AFMG options: map.graph.points must be above 0, but is ${points}`);
    // 5. Every name base, as AFMG's `regenerateMap` (`app/lifecycle.ts`) loads them before generating. The pipeline
    // loads only those the map uses, but the catalog keeps whatever any world loaded, and the export lists what is
    // loaded: without this, an export would list the bases of every world made before it in this process.
    const { NameBases } = await import('@/model/society/names/name-bases');
    await NameBases.loadAll();
    // 6. The whole pipeline, or with history's towns in place of AFMG's.
    if (history) await runWithHistory(history);
    else await GenerationPipeline.run({});
    // 6a. From AFMG 1.160 the pipeline names the map and its era (`model/story/lore.ts`), after the options are set,
    // keeping them only where a user pinned them, and pins are ignored here. A name or an era given is kept, as a
    // pinned one is in AFMG. The step works out both either way, in a random stream of its own, so nothing else moves.
    const lore = (given.map as { lore?: { name?: unknown; calendar?: { era?: unknown; eraShort?: unknown } } } | undefined)?.lore;
    if (lore?.name !== undefined || lore?.calendar?.era !== undefined) {
      const { Lore } = await import('@/model/story/lore');
      if (typeof lore.name === 'string') Lore.rename(lore.name);
      const era = lore.calendar?.era;
      const eraShort = lore.calendar?.eraShort;
      if (typeof era === 'string') Lore.setEra(era, typeof eraShort === 'string' ? eraShort : undefined);
    }
    // 7. What it made, and the same as AFMG's export, built while the generator's globals are still this world's.
    return { grid: g.grid, pack: g.pack, options: g.options, json: await fullDataJson() };
  } finally {
    // 8. The seeded generator must not outlive the call.
    Math.random = original;
  }
}

/** AFMG's steps that the history run replaces with its own. */
export const REPLACED_STEPS = ['cultures', 'culturesExpand', 'burgs'] as const;
/** The history run's own steps, besides AFMG's. */
export const ADDED_STEPS = ['history', 'historyCultures', 'historyBurgs', 'assignPorts', 'capitalNames', 'historyStates', 'statePoles', 'stateNeighbors', 'burgFeatures', 'handoverCheck'] as const;

/** The step IDs of AFMG's generation pipeline, in its order. `steps` is private in its TypeScript; it is read, not changed. */
export async function afmgStepIds(): Promise<string[]> {
  const { GenerationPipeline } = await import('@/model/generation-pipeline');
  return (GenerationPipeline as unknown as { steps: Array<{ id: string }> }).steps.map((step) => step.id);
}

/** The step IDs of the history run, in its order. */
export async function historyStepIds(): Promise<string[]> {
  return (await historySteps(async () => ({ cultures: [], towns: [], cellState: [] }))).map((step) => step.id);
}

/**
 * AFMG's pipeline with history's towns, cultures and states in place of its own (phase H1), ported from
 * `docs/prototypes/h1-afmg-handover.ts`: its steps to `rankCells`, then history's cultures, its name steps, history's
 * towns as burgs, its states with history's borders laid over them, and the rest of its pipeline, every town locked
 * so that AFMG leaves its population and features alone. A step AFMG adds in a later version fails the test that
 * compares this list with its own (`worldgen/test/history.test.ts`), not a world.
 */
async function historySteps(hook: HistoryHook): Promise<Array<{ id: string; run: () => unknown }>> {
  const { GenerationPipeline } = await import('@/model/generation-pipeline');
  const afmg = new Map((GenerationPipeline as unknown as { steps: Array<{ id: string; run: (context: object) => unknown }> }).steps.map((step) => [step.id, step]));
  const { Cultures } = await import('@/model/society/cultures-generator');
  const { Burgs } = await import('@/model/political/burgs-generator');
  const { States } = await import('@/model/political/states-generator');
  const { Toponyms } = await import('@/model/society/names/toponyms-generator');
  const { getColors } = await import('@/utils/color-utils');
  const afmgStep = (id: string) => {
    const step = afmg.get(id);
    if (!step) throw new Error(`AFMG's pipeline has no step "${id}"; the history run needs revising for this version`);
    return { id, run: () => step.run({}) };
  };
  let handed: Handover | undefined;
  const given = () => handed as Handover;
  const ids = [...afmg.keys()];
  const upTo = (last: string) => ids.slice(0, ids.indexOf(last) + 1).map(afmgStep);
  const from = (first: string) => ids.slice(ids.indexOf(first)).map(afmgStep);
  return [
    // 1. The terrain, as AFMG makes it.
    ...upTo('rankCells'),
    // 2. History, run by the caller on the terrain as it stands.
    { id: 'history', run: async () => (handed = await hook({ pack: g.pack, grid: g.grid, options: g.options })) },
    // 3. History's cultures in place of `Cultures.generate` and `Cultures.expand`: named by `cultureNames`, with
    // AFMG's "Wildlands" at 0. Each cell's culture is its state's; unclaimed land has none.
    {
      id: 'historyCultures',
      run: () => {
        const pack = g.pack as any;
        const colours = getColors(given().cultures.length);
        pack.cultures = [
          { name: 'Wildlands', i: 0, base: 'english', shield: 'round', type: 'Generic', tags: [] },
          ...given().cultures.map((culture, k) => ({ name: '', i: k + 1, base: culture.base, shield: 'round', type: 'Generic', center: culture.center, color: colours[k], expansionism: 1, origins: [0], tags: [] })),
        ];
        pack.cells.culture = Uint16Array.from(given().cellState);
      },
    },
    ...['nameBases', 'cultureNames', 'lore', 'riversSpecify', 'featureNames'].map(afmgStep),
    // 4. History's towns in place of `Burgs.generate`, capitals first, population in AFMG's units; then the rest of
    // what that step does: ports, and names for the capitals, which states are named after.
    {
      id: 'historyBurgs',
      run: () => {
        const { pack, options } = g as any;
        const unit = options.map.units.population.scale * options.map.units.population.urbanization.rate;
        pack.cells.burg = new Uint16Array(pack.cells.i.length);
        pack.burgs = [
          0,
          ...given().towns.map((town, k) => {
            const [x, y] = pack.cells.p[town.cell];
            pack.cells.burg[town.cell] = k + 1;
            return { cell: town.cell, x, y, i: k + 1, state: town.state, culture: town.state, feature: pack.cells.f[town.cell], capital: town.capital ? 1 : 0, tags: [], population: town.population / unit };
          }),
        ];
      },
    },
    { id: 'assignPorts', run: () => Burgs.assignPorts() },
    { id: 'capitalNames', run: () => Toponyms.nameBurgs((g.pack as any).burgs, '', (burg: { capital: number }) => Boolean(burg.capital)) },
    // 5. AFMG grows its states from the capitals; history's borders then replace what it grew, for cells and burgs.
    afmgStep('states'),
    {
      id: 'historyStates',
      run: () => {
        const pack = g.pack as any;
        pack.cells.state = Uint16Array.from(given().cellState);
        given().towns.forEach((town, k) => (pack.burgs[k + 1].state = town.state));
      },
    },
    { id: 'statePoles', run: () => States.getPoles() },
    { id: 'stateNeighbors', run: () => States.findNeighbors() },
    ...['routes', 'development', 'religions'].map(afmgStep),
    // 6. AFMG's own rules for walls, plaza and the rest, on history's population, then each town locked, so that
    // `burgsSpecify` only groups and names them. `defineEmblem` and `defineFeatures` are private in AFMG's TypeScript;
    // calling them is allowed here, and only here.
    {
      id: 'burgFeatures',
      run: () => {
        for (const burg of (g.pack as any).burgs.slice(1)) {
          (Burgs as any).defineEmblem(burg);
          (Burgs as any).defineFeatures(burg);
          burg.lock = true;
        }
      },
    },
    // 7. The rest of AFMG's pipeline, in its order.
    ...from('burgsSpecify'),
    // 8. Nothing history placed was moved, dropped or given another state.
    { id: 'handoverCheck', run: () => checkHandover(given()) },
  ];
}

/** Throws, naming the town or cell, if AFMG's later steps moved, dropped or re-stated anything history placed. */
function checkHandover(handed: Handover): void {
  const { pack, options } = g as any;
  const unit = options.map.units.population.scale * options.map.units.population.urbanization.rate;
  const burgs = pack.burgs.slice(1).filter((burg: any) => burg && !burg.removed);
  if (burgs.length !== handed.towns.length) throw new Error(`the handover: history placed ${handed.towns.length} towns, but AFMG left ${burgs.length}`);
  handed.towns.forEach((town, k) => {
    const burg = pack.burgs[k + 1];
    if (burg.cell !== town.cell || burg.state !== town.state || burg.population !== town.population / unit) {
      throw new Error(`the handover: town ${k + 1} was placed on cell ${town.cell} in state ${town.state}, but AFMG left it on cell ${burg.cell} in state ${burg.state} with population ${burg.population * unit}`);
    }
  });
  for (let cell = 0; cell < pack.cells.i.length; cell++) {
    if (pack.cells.state[cell] !== handed.cellState[cell]) throw new Error(`the handover: cell ${cell} was given state ${handed.cellState[cell]}, but AFMG left it in state ${pack.cells.state[cell]}`);
  }
}

async function runWithHistory(hook: HistoryHook): Promise<void> {
  for (const step of await historySteps(hook)) {
    try {
      await step.run();
    } catch (error) {
      throw new Error(`the history run failed at step "${step.id}": ${(error as Error).message}`, { cause: error });
    }
  }
}

/** The ids of AFMG's procedural heightmap templates. */
export async function templateIds(): Promise<string[]> {
  const { heightmapTemplates } = await import('@/data/heightmap-templates');
  return Object.keys(heightmapTemplates);
}

/** AFMG's procedural heightmap templates: each one's id and its English name. */
export async function templates(): Promise<Array<{ id: string; name: string }>> {
  const { heightmapTemplates } = await import('@/data/heightmap-templates');
  return Object.entries(heightmapTemplates as Record<string, { name: string }>).map(([id, template]) => ({ id, name: template.name }));
}

let queue: Promise<unknown> = Promise.resolve();

/** Makes one world. A call made while another is running waits for it: the generator's state is global. */
export function generateWorld(options: PartialOptions = {}, settings: Settings = {}): Promise<Generated> {
  const result = queue.then(() => run(options, settings));
  queue = result.catch(() => undefined);
  return result;
}

/*
 * AFMG's "Full" JSON export, built in memory. The four builders below are copied word for word from AFMG's
 * `services/io/export-json.ts` (`getFullDataJson`, `getMapInfo`, `getSettings`, `getPackCellsData`,
 * `getGridCellsData`), with types added: that module exports only `exportToJson`, which needs a browser to
 * download a file, and nothing under `vendor/afmg/` may be edited to export the builders themselves.
 */
declare const options: any;
declare const pack: any;
declare const grid: any;
/** AFMG's `VERSION`, from `services/versioning.ts`, put in by the build. */
declare const AFMG_VERSION: string;

async function fullDataJson(): Promise<string> {
  const { mapHistory } = await import('@/model/map-history');
  const { NameBases } = await import('@/model/society/names/name-bases');
  // `services/versioning.ts` brings AFMG's whole interface with it; the build reads its `VERSION` instead.
  const VERSION = AFMG_VERSION;

  function getMapInfo() {
    return {
      version: VERSION,
      description: "Azgaar's Fantasy Map Generator output: azgaar.github.io/Fantasy-map-generator",
      exportedAt: new Date().toISOString(),
      mapName: options.map.lore.name,
      width: options.map.graph.width,
      height: options.map.graph.height,
      seed: options.map.seed,
      mapId: mapHistory.at(-1)?.created ?? Date.now(),
    };
  }

  function getSettings() {
    return {
      distanceUnit: options.map.units.distance.unit,
      distanceScale: options.map.units.distance.scale,
      areaUnit: options.map.units.area.unit,
      heightUnit: options.map.units.height.unit,
      heightExponent: options.map.units.height.exponent,
      temperatureScale: options.map.units.temperature.unit,
      moneyUnit: options.map.units.money.unit,
      populationRate: options.map.units.population.scale,
      urbanization: options.map.units.population.urbanization.rate,
      urbanDensity: options.map.units.population.urbanization.density,
      options,
      mapName: options.map.lore.name,
      stylePreset: options.map.style.preset,
    };
  }

  function getPackCellsData() {
    const data = {
      v: pack.cells.v,
      c: pack.cells.c,
      p: pack.cells.p,
      g: Array.from(pack.cells.g),
      h: Array.from(pack.cells.h),
      area: Array.from(pack.cells.area),
      f: Array.from(pack.cells.f),
      t: Array.from(pack.cells.t),
      haven: Array.from(pack.cells.haven),
      harbor: Array.from(pack.cells.harbor),
      fl: Array.from(pack.cells.fl),
      r: Array.from(pack.cells.r),
      conf: Array.from(pack.cells.conf),
      biome: Array.from(pack.cells.biome),
      s: Array.from(pack.cells.s),
      pop: Array.from(pack.cells.pop),
      culture: Array.from(pack.cells.culture),
      burg: Array.from(pack.cells.burg),
      routes: pack.cells.routes,
      state: Array.from(pack.cells.state),
      religion: Array.from(pack.cells.religion),
      province: Array.from(pack.cells.province),
      good: Array.from(pack.cells.good),
      market: Array.from(pack.cells.market),
      development: Array.from(pack.cells.development),
      prosperity: Array.from(pack.cells.prosperity),
    };

    return {
      cells: Array.from(pack.cells.i as ArrayLike<number>).map((cellId) => ({
        i: cellId,
        v: data.v[cellId],
        c: data.c[cellId],
        p: data.p[cellId],
        g: data.g[cellId],
        h: data.h[cellId],
        area: data.area[cellId],
        f: data.f[cellId],
        t: data.t[cellId],
        haven: data.haven[cellId],
        harbor: data.harbor[cellId],
        fl: data.fl[cellId],
        r: data.r[cellId],
        conf: data.conf[cellId],
        biome: data.biome[cellId],
        s: data.s[cellId],
        pop: data.pop[cellId],
        culture: data.culture[cellId],
        burg: data.burg[cellId],
        routes: data.routes[cellId],
        state: data.state[cellId],
        religion: data.religion[cellId],
        province: data.province[cellId],
        good: data.good[cellId],
        market: data.market[cellId],
        development: data.development[cellId],
        prosperity: data.prosperity[cellId],
      })),
      vertices: Array.from(pack.vertices.p as ArrayLike<unknown>).map((_, vertexId) => ({
        i: vertexId,
        p: pack.vertices.p[vertexId],
        v: pack.vertices.v[vertexId],
        c: pack.vertices.c[vertexId],
      })),
      features: pack.features,
      biomes: pack.biomes,
      cultures: pack.cultures,
      burgs: pack.burgs,
      states: pack.states,
      provinces: pack.provinces,
      religions: pack.religions,
      rivers: pack.rivers,
      goods: options.map.goods,
      markers: pack.markers,
      events: pack.events,
      markets: pack.markets,
      deals: pack.deals,
      routes: pack.routes,
      zones: pack.zones,
      measurers: pack.measurers,
      journeys: pack.journeys,
    };
  }

  function getGridCellsData() {
    const dataArrays = {
      v: grid.cells.v,
      c: grid.cells.c,
      b: grid.cells.b,
      f: Array.from(grid.cells.f),
      t: Array.from(grid.cells.t),
      h: Array.from(grid.cells.h),
      temp: Array.from(grid.cells.temp),
      prec: Array.from(grid.cells.prec),
    };

    return {
      cells: (Array.from(grid.cells.i) as number[]).map((cellId: number) => ({
        i: cellId,
        v: dataArrays.v[cellId],
        c: dataArrays.c[cellId],
        b: dataArrays.b[cellId],
        f: dataArrays.f[cellId],
        t: dataArrays.t[cellId],
        h: dataArrays.h[cellId],
        temp: dataArrays.temp[cellId],
        prec: dataArrays.prec[cellId],
      })),
      vertices: Array.from(grid.vertices.p as ArrayLike<unknown>).map((_: unknown, vertexId: number) => ({
        i: vertexId,
        p: grid.vertices.p[vertexId],
        v: grid.vertices.v[vertexId],
        c: grid.vertices.c[vertexId],
      })),
      sampling: grid.sampling,
      spacing: grid.spacing,
      cellsY: grid.cellsY,
      cellsX: grid.cellsX,
      points: grid.points,
      boundary: grid.boundary,
      seed: options.map.seed,
      features: pack.features,
    };
  }

  // getFullDataJson
  return JSON.stringify({
    info: getMapInfo(),
    settings: getSettings(),
    mapCoordinates: options.map.geography.coordinates,
    pack: getPackCellsData(),
    grid: getGridCellsData(),
    nameBases: NameBases.loaded(),
  });
}
