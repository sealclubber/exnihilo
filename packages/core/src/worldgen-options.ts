/**
 * The options of a new world, in our own words (phase 7B). The client and the API speak this shape; only
 * `packages/worldgen` turns it into the options of whatever generator makes the terrain, today AFMG's.
 *
 * Every field may be left out, and is then rolled from the seed as the generator rolls it. A kept world stores
 * its options resolved: every field filled with the value the generator used, so the same world can be made again.
 */
import { z } from 'zod';

/** The range of each number a new world's options may hold. */
export const WORLD_OPTION_RANGES = {
  points: { min: 1_000, max: 100_000 },
  width: { min: 320, max: 4_096 },
  height: { min: 320, max: 4_096 },
  /** Degrees Celsius, for the equator and each pole. */
  temperature: { min: -50, max: 50 },
  /** The generator's percentage of its usual rainfall. */
  precipitation: { min: 0, max: 500 },
  states: { min: 1, max: 99 },
  cultures: { min: 1, max: 30 },
  /** Towns besides the states' capitals: the most the generator is asked for. Its largest value means as many as the land supports. */
  towns: { min: 1, max: 1_000 },
  /** The year history runs to (phase H1). */
  runTo: { min: 0, max: 5_000 },
  /** Cultures of one people. */
  culturesPerPeople: { min: 0, max: 30 },
} as const;

/** The run-to years the form offers as presets: a young world and an old one. */
export const RUN_TO_PRESETS = [300, 1_000] as const;

type Range = { min: number; max: number };
const R = WORLD_OPTION_RANGES;
const whole = (range: Range) => z.int().min(range.min).max(range.max);
const number = (range: Range) => z.number().min(range.min).max(range.max);
const text = z.string().trim().min(1).max(200);

const TemperatureSchema = z.strictObject({
  equator: number(R.temperature),
  northPole: number(R.temperature),
  southPole: number(R.temperature),
});

const fields = {
  name: text,
  seed: text,
  /** A heightmap template's ID, one of those `/api/worldgen/options` lists. */
  template: text,
  points: whole(R.points),
  width: whole(R.width),
  height: whole(R.height),
  temperature: TemperatureSchema,
  precipitation: number(R.precipitation),
  states: whole(R.states),
  cultures: whole(R.cultures),
  towns: whole(R.towns),
  /** With a run-to year, history makes the towns, states and cultures in place of the generator (phase H1). */
  runTo: whole(R.runTo),
  /** How many cultures each people of the pack's history gets, by people ID. Left out: humans only, as many as states. */
  peoples: z.record(z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'must be a people ID such as "human"'), whole(R.culturesPerPeople)),
};

/** A request for a new world: any field left out is rolled from the seed, and a missing seed is made up. */
export const WorldOptionsSchema = z.strictObject({
  name: fields.name.optional(),
  seed: fields.seed.optional(),
  template: fields.template.optional(),
  points: fields.points.optional(),
  width: fields.width.optional(),
  height: fields.height.optional(),
  /** Each of the three may be left out on its own. */
  temperature: TemperatureSchema.partial().optional(),
  precipitation: fields.precipitation.optional(),
  states: fields.states.optional(),
  cultures: fields.cultures.optional(),
  towns: fields.towns.optional(),
  runTo: fields.runTo.optional(),
  peoples: fields.peoples.optional(),
});
export type WorldOptions = z.infer<typeof WorldOptionsSchema>;

/** Options with every field filled: what a world was made with, and makes it again. */
export const ResolvedWorldOptionsSchema = z.strictObject({ ...fields, runTo: fields.runTo.optional(), peoples: fields.peoples.optional() });
export type ResolvedWorldOptions = z.infer<typeof ResolvedWorldOptionsSchema>;

/** What the new-world form needs: the templates to offer, and each number's range and usual value. */
export interface WorldOptionsForm {
  templates: Array<{ id: string; name: string }>;
  ranges: typeof WORLD_OPTION_RANGES;
  /** Fields that are not rolled but have a usual value when left out. */
  defaults: { width: number; height: number; points: number };
  /** Sizes to offer, with what each cost when measured (phase 7A). */
  sizes: Array<{ points: number; seconds: number; megabytes: number }>;
  /** The peoples of the pack's history, for a run-to year; absent when the pack has no history. */
  history?: { peoples: Array<{ id: string; name: string }>; presets: readonly number[] };
}
