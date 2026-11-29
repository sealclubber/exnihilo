/**
 * Worlds from a seed (phase 7A): AFMG's generator, run headless, turned into AFMG's export shape in memory and
 * read by the importer like any export. `core` never depends on this package; the server does.
 */
import {
  type ImportReport,
  type ResolvedWorldOptions,
  type World,
  type WorldOptions,
  type WorldOptionsForm,
  WORLD_OPTION_RANGES,
  WorldOptionsSchema,
  importAfmg,
} from '@worldsim/core';
import { type AfmgOptions, type Settings, loadGenerator } from './generator.ts';
import { DEFAULT_POINTS, DEFAULT_SIZE, SIZES, makeSeed, resolvedOptions, toAfmgOptions, unknownTemplate } from './options.ts';

export type { AfmgOptions, Generated, Generator, Settings } from './generator.ts';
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

/** Makes a world from our options. Fields left out are rolled from the seed; `options` in the result has them all. */
export async function makeWorld(given: unknown): Promise<MadeWorld> {
  const options = await checkWorldOptions(given);
  const generated = await (await loadGenerator()).generate(...toAfmgOptions(options));
  const exported = JSON.parse(generated.json);
  const { world, report } = importAfmg(exported);
  return { exported, world, report, options: resolvedOptions(generated.options) };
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
