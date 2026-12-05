/**
 * Worlds from a seed (phase 7A): AFMG's generator, run headless, turned into AFMG's export shape in memory and
 * read by the importer like any export. `core` never depends on this package; the server does.
 */
import {
  type HistoryCulture,
  type HistoryResult,
  type HistorySettings,
  type ImportReport,
  type ResolvedWorldOptions,
  type World,
  type WorldOptions,
  type WorldOptionsForm,
  WORLD_OPTION_RANGES,
  WorldOptionsSchema,
  historyProblems,
  importAfmg,
  joinHistory,
  runHistory,
} from '@worldsim/core';
import { type AfmgOptions, type Handover, type HistoryHook, type Settings, loadGenerator } from './generator.ts';
import { terrainOf } from './terrain.ts';
import { DEFAULT_POINTS, DEFAULT_SIZE, SIZES, makeSeed, resolvedOptions, toAfmgOptions, unknownTemplate } from './options.ts';

export type { AfmgOptions, Generated, Generator, Handover, HistoryHook, Settings } from './generator.ts';
export { terrainOf } from './terrain.ts';
export { loadGenerator } from './generator.ts';

/** AFMG's export of a world made from `options`, as the object a downloaded `.json` file parses to. */
export async function generateExport(options: AfmgOptions, settings: Settings = {}): Promise<unknown> {
  const { generate } = await loadGenerator();
  return JSON.parse((await generate(options, settings)).json);
}

/**
 * A world made from AFMG's options: any part of them, merged over AFMG's defaults, or with `roll` over what AFMG
 * rolls for a new map from `map.seed`.
 */
export async function createWorld(options: AfmgOptions, settings: Settings = {}): Promise<World> {
  return importAfmg(await generateExport(options, settings)).world;
}

/** The options of a new world: a seed, one of AFMG's 14 procedural templates, and how many points. */
export interface NewWorld {
  seed: string;
  template: string;
  points: number;
}

/** A new world as AFMG would make it from a seed, with the template and the number of points chosen. */
export function newWorldOptions({ seed, template, points }: NewWorld): [AfmgOptions, Settings] {
  return toAfmgOptions({ seed, template, points });
}

export { makeSeed, resolvedOptions, toAfmgOptions } from './options.ts';

/** Raised when a new world's options are refused, before anything is generated. Names the field at fault. */
export class WorldOptionsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorldOptionsError';
  }
}

/** A world made from our options: AFMG's export of it, the imported world and report, and every option as used. */
export interface MadeWorld {
  exported: unknown;
  world: World;
  report: ImportReport;
  options: ResolvedWorldOptions;
  /** History's result, for a world made with a run-to year. The world holds it too, as `world.history`. */
  history?: HistoryResult;
}

/**
 * The cultures a history is asked for: each people's count, in the order the pack lists its peoples, dealt out one
 * people at a time so that no people takes every best site before the next places its first capital. A people's
 * cultures take its name bases in turn. Throws a `WorldOptionsError` naming a people the pack does not have.
 */
export function culturesFor(peoples: Record<string, number>, settings: HistorySettings): HistoryCulture[] {
  for (const people of Object.keys(peoples)) {
    if (!(people in settings.peoples)) throw new WorldOptionsError(`world options: peoples: "${people}" is not one of the pack's peoples (${Object.keys(settings.peoples).join(', ')})`);
  }
  const queues = Object.entries(settings.peoples).map(([people, entry]) => ({ people, names: entry.names, count: peoples[people] ?? 0, made: 0 }));
  const cultures: HistoryCulture[] = [];
  while (queues.some((queue) => queue.made < queue.count)) {
    for (const queue of queues) {
      if (queue.made >= queue.count) continue;
      cultures.push({ people: queue.people, nameBase: queue.names[queue.made % queue.names.length]! });
      queue.made++;
    }
  }
  if (cultures.length === 0) throw new WorldOptionsError('world options: peoples: a history needs at least one culture');
  return cultures;
}

/** Checks the history part of a world's options against the pack's history, or throws a `WorldOptionsError`. */
export function checkHistoryOptions(options: WorldOptions, settings: HistorySettings | undefined): void {
  if (options.runTo === undefined) {
    if (options.peoples !== undefined) throw new WorldOptionsError('world options: peoples: give a run-to year too, or leave peoples out');
    return;
  }
  if (!settings) throw new WorldOptionsError('world options: runTo: the setting pack has no history file, so a world cannot be made with a run-to year');
  if (options.peoples !== undefined) culturesFor(options.peoples, settings);
}

/** History's result in AFMG's numbering, 0 being none. */
function handoverOf(result: HistoryResult): Handover {
  const capitalCell = new Map(result.towns.filter((town) => town.capital).map((town) => [town.culture, town.cell]));
  return {
    cultures: result.cultures.map((culture, index) => ({ base: culture.nameBase, center: capitalCell.get(index)! })),
    towns: result.towns.map((town) => ({ cell: town.cell, population: town.population, state: town.state + 1, capital: town.capital })),
    cellState: result.cellState.map((state) => state + 1),
  };
}

/**
 * Checks a new world's options, filling in a seed if none is given, or throws a `WorldOptionsError` naming the
 * first field at fault. Cheap: nothing is generated.
 */
export async function checkWorldOptions(given: unknown): Promise<WorldOptions & { seed: string }> {
  return parseWorldOptions(given, await (await loadGenerator()).templateIds());
}

/** As `checkWorldOptions`, given the template IDs, so that the generator need not be loaded to check options. */
export function parseWorldOptions(given: unknown, templateIds: readonly string[]): WorldOptions & { seed: string } {
  const parsed = WorldOptionsSchema.safeParse(given);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw new WorldOptionsError(`world options: ${issue.path.join('.') || 'the options'}: ${issue.message}`);
  }
  const bad = unknownTemplate(parsed.data, templateIds);
  if (bad) throw new WorldOptionsError(`world options: ${bad}`);
  return { ...parsed.data, seed: parsed.data.seed ?? makeSeed() };
}

/**
 * A hook that runs history on AFMG's terrain, for a world made with a run-to year, and the result once it has run.
 * Without `peoples`, the pack's first people gets as many cultures as AFMG rolled states.
 */
export function historyHook(options: WorldOptions & { seed: string; runTo: number }, settings: HistorySettings): { hook: HistoryHook; result: () => HistoryResult; peoples: () => Record<string, number> } {
  let result: HistoryResult | undefined;
  let peoples: Record<string, number> | undefined;
  const hook: HistoryHook = ({ pack, grid, options: afmg }) => {
    const terrain = terrainOf(pack, grid, afmg);
    peoples = options.peoples ?? { [Object.keys(settings.peoples)[0]!]: afmg.generation.states.limit as number };
    result = runHistory({ terrain, settings, cultures: culturesFor(peoples, settings), runTo: options.runTo, seed: options.seed });
    const problems = historyProblems(result, terrain, settings);
    if (problems.length > 0) throw new Error(`the history broke ${problems.length} rules:\n  ${problems.slice(0, 10).join('\n  ')}`);
    return handoverOf(result);
  };
  return {
    hook,
    result: () => {
      if (!result) throw new Error('the history did not run');
      return result;
    },
    peoples: () => peoples!,
  };
}

/**
 * Makes a world from our options. Fields left out are rolled from the seed; `options` in the result has them all. With
 * a run-to year, history makes the towns, states and cultures, by the pack's history file (`history`).
 */
export async function makeWorld(given: unknown, history?: HistorySettings): Promise<MadeWorld> {
  const options = await checkWorldOptions(given);
  checkHistoryOptions(options, history);
  const [afmgOptions, settings] = toAfmgOptions(options);
  const run = options.runTo !== undefined ? historyHook({ ...options, runTo: options.runTo }, history!) : undefined;
  const generated = await (await loadGenerator()).generate(afmgOptions, { ...settings, ...(run && { history: run.hook }) });
  const exported = JSON.parse(generated.json);
  const imported = importAfmg(exported);
  const resolved = resolvedOptions(generated.options);
  if (!run) return { exported, world: imported.world, report: imported.report, options: resolved };
  const result = run.result();
  return {
    exported,
    world: joinHistory(imported.world, result, history!),
    report: imported.report,
    options: { ...resolved, runTo: result.runTo, peoples: run.peoples() },
    history: result,
  };
}

/** What the new-world form offers: the templates, each number's range, the usual size, and the sizes to pick from. */
export async function worldOptionsForm(): Promise<WorldOptionsForm> {
  return {
    templates: await (await loadGenerator()).templates(),
    ranges: WORLD_OPTION_RANGES,
    defaults: { ...DEFAULT_SIZE, points: DEFAULT_POINTS },
    sizes: SIZES,
  };
}
