/**
 * What history leaves: its towns, cultures, chronicle and snapshots (phase H1). Towns, states and cultures are
 * numbered from 0 here, in the order they came about; a world names them `settlement-1`, `state-1` and `culture-1`
 * onward, in the same order.
 */
import { z } from 'zod';
import { HistorySettingsSchema } from '../pack/history.ts';
import { FoundedSchema } from './founding.ts';
import { StrifeSchema } from './strife.ts';

const index = z.int().nonnegative();
const id = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);

/** A culture asked for: a people of the pack and one of its name bases. */
export const HistoryCultureSchema = z.strictObject({ people: id, nameBase: id });
export type HistoryCulture = z.infer<typeof HistoryCultureSchema>;

export const HistoryTownSchema = z.strictObject({
  cell: index,
  /** Whole people. */
  population: z.int().positive(),
  /** One state per culture in H1: the state's number is its culture's. */
  state: index,
  culture: index,
  /** The year it was founded: 0 for a capital. */
  founded: index,
  /** The town whose settlers founded it; absent for a capital. */
  parent: index.optional(),
  capital: z.boolean(),
});
export type HistoryTown = z.infer<typeof HistoryTownSchema>;

export const ChronicleEntrySchema = z.discriminatedUnion('kind', [FoundedSchema, StrifeSchema]);
export type ChronicleEntry = z.infer<typeof ChronicleEntrySchema>;

/**
 * Who stood where in a year: each town's population and state, by town number, for the towns that existed. Who held
 * which cell is not kept; it follows from the towns by the claim search (`claimedAt`).
 */
export const SnapshotSchema = z.strictObject({
  year: index,
  populations: z.array(z.int().nonnegative()),
  states: z.array(index),
  /** Share of habitable land claimed. */
  claimed: z.number().min(0).max(1),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;

export interface HistoryResult {
  runTo: number;
  cultures: HistoryCulture[];
  towns: HistoryTown[];
  /** Each cell's state at the end, or -1 for water and unclaimed land. */
  cellState: number[];
  chronicle: ChronicleEntry[];
  /** Every `snapshotEvery` years, and the last year. */
  snapshots: Snapshot[];
  /** Share of habitable land each people holds at the end, by people ID; and in all. */
  shares: { byPeople: Record<string, number>; claimed: number };
  /** Milliseconds spent in the claim and in founding, when a clock was given. */
  timing?: { claim: number; found: number };
}

/**
 * A world's history, kept with it: what it was run with, its towns in their own numbering, the chronicle and the
 * snapshots. Absent in a world made without one. The towns are the world's settlements: town `k` is
 * `settlement-(k + 1)`, its state `state-(state + 1)` and its culture `culture-(culture + 1)`.
 */
export const WorldHistorySchema = z.strictObject({
  runTo: index,
  /** The pack's history file as it was when the world was made: the year slider claims cells by it. */
  settings: HistorySettingsSchema,
  cultures: z.array(HistoryCultureSchema),
  towns: z.array(HistoryTownSchema),
  chronicle: z.array(ChronicleEntrySchema),
  snapshots: z.array(SnapshotSchema),
  shares: z.strictObject({ byPeople: z.record(id, z.number().min(0).max(1)), claimed: z.number().min(0).max(1) }),
});
export type WorldHistory = z.infer<typeof WorldHistorySchema>;
