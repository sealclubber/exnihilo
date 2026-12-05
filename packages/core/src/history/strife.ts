/**
 * Strife: a setback whose chance rises with a state's number of towns. One of the state's towns is drawn; every town
 * of the state near it loses a drawn share of its people and founds nothing for a while.
 */
import { z } from 'zod';
import type { Rng } from '../city/random.ts';

const index = z.int().nonnegative();

export const StrifeSchema = z.strictObject({
  kind: z.literal('strife'),
  year: index,
  state: index,
  /** The town drawn: the heart of it. */
  town: index,
  /** Each town hit, and how many people it lost. */
  losses: z.array(z.strictObject({ town: index, lost: z.int().nonnegative() })),
});
export type Strife = z.infer<typeof StrifeSchema>;

export interface StrifeTown {
  x: number;
  y: number;
  population: number;
  /** The year of its last founding, or the year until which it founds nothing. */
  lastFound: number;
}

export interface StrifeRules {
  /** The people's chance for a state of `towns` towns. */
  chance: number;
  towns: number;
  most: number;
  radius: number;
  loss: { min: number; max: number };
  pauseYears: number;
  smallestTown: number;
}

/** Checks one state for strife this year, and applies it. `members` are the state's towns, by number, in order. */
export function strife(rng: Rng, year: number, state: number, members: readonly number[], towns: StrifeTown[], rules: StrifeRules): Strife | undefined {
  const chance = Math.min(rules.most, (rules.chance * members.length) / rules.towns);
  if (!(chance > 0) || rng.next() >= chance) return undefined;
  const struck = members[Math.floor(rng.next() * members.length)]!;
  const centre = towns[struck]!;
  const losses: Strife['losses'] = [];
  for (const member of members) {
    const town = towns[member]!;
    if (Math.hypot(town.x - centre.x, town.y - centre.y) > rules.radius) continue;
    const share = rules.loss.min + rng.next() * (rules.loss.max - rules.loss.min);
    const before = town.population;
    town.population = Math.max(rules.smallestTown, before * (1 - share));
    town.lastFound = year + rules.pauseYears;
    losses.push({ town: member, lost: Math.round(before - town.population) });
  }
  return { kind: 'strife', year, state, town: struck, losses };
}
