/**
 * Founding: a crowded town sends settlers to the best unclaimed land within reach. Its chronicle entry is `founded`;
 * a capital's is written at year 0 with no parent.
 */
import { z } from 'zod';

const index = z.int().nonnegative();

export const FoundedSchema = z.strictObject({
  kind: z.literal('founded'),
  year: index,
  town: index,
  /** Absent for a capital. */
  parent: index.optional(),
  state: index,
});
export type Founded = z.infer<typeof FoundedSchema>;

/** How settlers score a site they can reach: its score, less the further it is. */
export function siteValue(score: number, cost: number, distance: number): number {
  return score / (1 + cost / distance);
}
