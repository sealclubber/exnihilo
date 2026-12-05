/**
 * Who held which cell in a snapshot's year, worked out from its towns by the claim search: snapshots keep towns, not
 * cells. The same search as the yearly loop's, so the cells are those the loop saw that year; but for year 0, which the
 * loop claimed before its capitals had people, so with the least population (`claim.leastPopulation`).
 */
import type { HistorySettings } from '../pack/history.ts';
import type { HistoryCulture, HistoryTown, Snapshot } from './records.ts';
import { makeSearcher } from './search.ts';
import { claimBudget, cultureViews, landMask } from './simulate.ts';
import type { Terrain } from './terrain.ts';

/** Each cell's state in the snapshot's year, or -1 for water and unclaimed land. */
export function claimedAt(terrain: Terrain, settings: HistorySettings, cultures: readonly HistoryCulture[], towns: readonly HistoryTown[], snapshot: Snapshot): number[] {
  const land = landMask(terrain);
  const views = cultureViews(terrain, settings, cultures);
  const standing = snapshot.populations.map((population, index) => ({ town: towns[index]!, population }));
  const searcher = makeSearcher(terrain.cells.neighbours, land);
  searcher.search(
    standing.map(({ town }) => town.cell),
    standing.map(({ population }) => claimBudget(settings, population)),
    standing.map(({ town }) => views[town.culture]!.land.cost),
    standing.map(({ town }) => views[town.culture]!.land.water),
  );
  const state = new Array<number>(land.length).fill(-1);
  for (const cell of searcher.reached) if (land[cell]) state[cell] = snapshot.states[searcher.owner[cell]!]!;
  return state;
}
