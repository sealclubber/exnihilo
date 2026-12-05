/**
 * The pack's history file (phase H1): the peoples a world's cultures belong to, how each scores and crosses land,
 * and the numbers of the yearly loop. Optional: a pack without it has no history.
 */
import { z } from 'zod';

const id = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'must be a lower-case ID such as "human-generic"');
const text = z.string().min(1);
const positive = z.number().positive();
const nonNegative = z.number().nonnegative();
const share = z.number().min(0).max(1);
const wholeNumber = z.int().nonnegative();
const shareRange = z
  .strictObject({ min: share, max: share })
  .refine((value) => value.min <= value.max, 'min must not be greater than max');

const PeopleSchema = z.strictObject({
  name: text,
  /** The species of the pack whose households its towns are made with. */
  species: id,
  /** AFMG's name bases, by ID, that this people's cultures may be named from. */
  nameBases: z.array(id).min(1),
  /** Yearly growth of a town far below its capacity. */
  growth: nonNegative,
  /** Chance in a year of a strife for a state of `strife.towns` towns. */
  strife: share,
  /** Which settling block this people uses. */
  settling: id,
});
export type People = z.infer<typeof PeopleSchema>;

const MultiplierFromSchema = z.strictObject({ from: z.number().min(0).max(100), multiplier: nonNegative });

const SettlingSchema = z.strictObject({
  /** By biome name. */
  habitability: z.record(text, nonNegative),
  temperature: z.strictObject({
    best: z.strictObject({ min: z.number(), max: z.number() }).refine((value) => value.min <= value.max, 'min must not be greater than max'),
    falloff: positive,
  }),
  river: z.strictObject({ multiplier: nonNegative, fullFlux: positive, leastShare: share }),
  coast: nonNegative,
  hills: MultiplierFromSchema,
  mountains: MultiplierFromSchema,
  leastScore: nonNegative,
  crossing: z.strictObject({
    /** By biome name. */
    biomes: z.record(text, nonNegative),
    perHeight: nonNegative,
    water: positive,
  }),
});
export type Settling = z.infer<typeof SettlingSchema>;

export const HistorySettingsSchema = z.strictObject({
  peoples: z.record(id, PeopleSchema),
  settling: z.record(id, SettlingSchema),
  density: positive,
  smallestTown: positive,
  leastCapacity: positive,
  capitals: z.strictObject({ startShare: share, spacing: share }),
  claim: z.strictObject({ base: nonNegative, perSqrtPopulation: nonNegative, leastPopulation: nonNegative, most: positive }),
  founding: z.strictObject({
    crowded: share,
    leastTown: nonNegative,
    settlers: z.strictObject({ share, least: positive }),
    wait: z.strictObject({ years: z.int().positive(), most: z.int().positive() }),
    reach: positive,
    distance: positive,
  }),
  seaRelief: z.strictObject({ perYear: share, floor: share }),
  strife: z.strictObject({ towns: z.int().positive(), most: share, radius: share, loss: shareRange, pauseYears: wholeNumber }),
  snapshotEvery: z.int().positive(),
});
export type HistorySettings = z.infer<typeof HistorySettingsSchema>;

/** What a pack's history file must agree with in the rest of the pack. */
export function checkHistory(history: HistorySettings, species: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  if (Object.keys(history.peoples).length === 0) problems.push('history: peoples must list at least one people');
  for (const [peopleId, people] of Object.entries(history.peoples)) {
    const where = `history: the people "${peopleId}"`;
    if (!species.has(people.species)) problems.push(`${where} names the species "${people.species}", which species does not define`);
    if (!(people.settling in history.settling)) problems.push(`${where} names the settling block "${people.settling}", which history.settling does not define`);
    if (new Set(people.nameBases).size !== people.nameBases.length) problems.push(`${where} lists a name base more than once`);
  }
  for (const [name, settling] of Object.entries(history.settling)) {
    const where = `history: the settling block "${name}"`;
    if (settling.mountains.from < settling.hills.from) problems.push(`${where} has mountains from a lower height than hills`);
  }
  if (history.founding.wait.most < history.founding.wait.years) problems.push('history: founding.wait.most must not be less than founding.wait.years');
  return problems;
}
