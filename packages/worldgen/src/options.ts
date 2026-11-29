/**
 * Our world options (`WorldOptions` in core) to AFMG's, and back. This is the only place that knows which of
 * AFMG's option paths each of ours stands for.
 *
 * A new world is made as AFMG makes a new map: everything AFMG rolls is rolled from the seed first, then the fields
 * given are merged over it. A field left out therefore takes the value AFMG rolls for that seed, and giving back
 * every field as resolved makes the same world.
 */
import { randomInt } from 'node:crypto';
import { type ResolvedWorldOptions, type WorldOptions, WORLD_OPTION_RANGES } from '@worldsim/core';
import type { AfmgOptions, Settings } from './generator.ts';

/** The map size AFMG uses when it has no window to measure (`Options.setGraphSize`). */
export const DEFAULT_SIZE = { width: 1280, height: 800 } as const;
/** AFMG's default density step stands for this many points (`data/graph-density.ts`). */
export const DEFAULT_POINTS = 10_000;

/** A seed as AFMG makes one for a new map: a whole number below a billion, as text. */
export function makeSeed(): string {
  return String(randomInt(1, 1_000_000_000));
}

/** AFMG's options for a world, given a seed and any of our other fields. Merged in roll mode. */
export function toAfmgOptions(options: WorldOptions & { seed: string }): [AfmgOptions, Settings] {
  const map: Record<string, unknown> = { seed: options.seed };
  const generation: Record<string, unknown> = {};
  const graph: Record<string, number> = {};
  if (options.points !== undefined) graph.points = options.points;
  if (options.width !== undefined) graph.width = options.width;
  if (options.height !== undefined) graph.height = options.height;
  if (Object.keys(graph).length > 0) map.graph = graph;
  // AFMG keeps the size it was asked for under `generation` too, and derives `map.graph` from it when it rolls.
  const size = { ...(options.width !== undefined && { width: options.width }), ...(options.height !== undefined && { height: options.height }) };
  if (Object.keys(size).length > 0) generation.graph = size;
  if (options.name !== undefined) map.lore = { name: options.name };
  const climate: Record<string, unknown> = {};
  if (options.temperature !== undefined && Object.keys(options.temperature).length > 0) climate.temperature = { ...options.temperature };
  if (options.precipitation !== undefined) climate.precipitation = options.precipitation;
  if (Object.keys(climate).length > 0) map.climate = climate;
  if (options.template !== undefined) generation.template = options.template;
  if (options.states !== undefined) generation.states = { limit: options.states };
  if (options.cultures !== undefined) generation.cultures = { limit: options.cultures };
  if (options.towns !== undefined) generation.burgs = { limit: options.towns };
  return [{ map, generation }, { roll: true }];
}

/** Every one of our fields, as AFMG used it: read from the options of a finished run. */
export function resolvedOptions(afmg: any): ResolvedWorldOptions {
  const { map, generation } = afmg;
  return {
    name: map.lore.name,
    seed: map.seed,
    template: generation.template,
    points: map.graph.points,
    width: map.graph.width,
    height: map.graph.height,
    temperature: { equator: map.climate.temperature.equator, northPole: map.climate.temperature.northPole, southPole: map.climate.temperature.southPole },
    precipitation: map.climate.precipitation,
    states: generation.states.limit,
    cultures: generation.cultures.limit,
    towns: generation.burgs.limit,
  };
}

/** Says which of a world's options are not among the templates offered, or `undefined` when all are. */
export function unknownTemplate(options: WorldOptions, templateIds: readonly string[]): string | undefined {
  if (options.template === undefined || templateIds.includes(options.template)) return undefined;
  return `template must be one of ${templateIds.join(', ')}, but is ${JSON.stringify(options.template)}`;
}

/**
 * The sizes the form offers, with what each cost on the development machine: 10,000, 20,000 and 100,000 points as
 * measured in phase 7A (generating), 5,000 and 50,000 on 2026-11-29 (generating and importing, `continents`).
 */
export const SIZES = [
  { points: 5_000, seconds: 0.6, megabytes: 320 },
  { points: 10_000, seconds: 0.9, megabytes: 365 },
  { points: 20_000, seconds: 1.5, megabytes: 514 },
  { points: 50_000, seconds: 4.4, megabytes: 770 },
  { points: 100_000, seconds: 8.4, megabytes: 1_400 },
];

export { WORLD_OPTION_RANGES };
