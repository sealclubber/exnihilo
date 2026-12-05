/**
 * The rules every history must keep (phase H1). `runHistory`'s callers run them on every result; the tests on every
 * history they make.
 */
import type { HistorySettings } from '../pack/history.ts';
import type { HistoryResult } from './records.ts';
import { cultureViews, landMask } from './simulate.ts';
import type { Terrain } from './terrain.ts';

/** Each rule a history breaks, in words that name the town or cell; empty when it keeps them all. */
export function historyProblems(result: HistoryResult, terrain: Terrain, settings: HistorySettings): string[] {
  const problems: string[] = [];
  const land = landMask(terrain);
  const views = cultureViews(terrain, settings, result.cultures);
  const seen = new Map<number, number>();
  let capitalsDone = false;
  result.towns.forEach((town, index) => {
    const where = `history: town ${index}`;
    const view = views[town.culture];
    if (!view) problems.push(`${where} is of culture ${town.culture}, which is not one of the ${views.length}`);
    else if (!land[town.cell]) problems.push(`${where} stands on cell ${town.cell}, which is water`);
    else if (view.land.score[town.cell]! < view.land.leastScore) problems.push(`${where} stands on cell ${town.cell}, whose score is below the least its people can stand on`);
    const other = seen.get(town.cell);
    if (other !== undefined) problems.push(`${where} stands on cell ${town.cell}, as town ${other} does`);
    seen.set(town.cell, index);
    if (town.population < settings.smallestTown) problems.push(`${where} has ${town.population} people, fewer than the smallest town's ${settings.smallestTown}`);
    if (town.capital) {
      if (capitalsDone) problems.push(`${where} is a capital after towns that are not: capitals come first`);
      if (town.parent !== undefined) problems.push(`${where} is a capital with a parent`);
    } else {
      capitalsDone = true;
      const parent = town.parent === undefined ? undefined : result.towns[town.parent];
      if (!parent || town.parent! >= index) problems.push(`${where} has no earlier parent town`);
      else if (parent.state !== town.state) problems.push(`${where} is of state ${town.state}, but its parent town ${town.parent} of state ${parent.state}`);
    }
  });
  const capitalOf = new Map(result.towns.flatMap((town) => (town.capital ? [[town.state, town] as const] : [])));
  result.towns.forEach((town, index) => {
    if (!capitalOf.has(town.state)) problems.push(`history: town ${index} is of state ${town.state}, which has no capital`);
  });
  result.cellState.forEach((state, cell) => {
    if (state >= 0 && !capitalOf.has(state)) problems.push(`history: cell ${cell} is held by state ${state}, which has no towns`);
    if (state >= 0 && !land[cell]) problems.push(`history: cell ${cell} is water but held by state ${state}`);
  });
  return problems;
}
