/**
 * Joins a history to the world made from it (phase H1). The importer knows nothing of history: the world it read from
 * the generator's export has one settlement per town, numbered as history numbered them (town `k` is
 * `settlement-(k + 1)`), and one culture per history culture (`culture-(k + 1)`). This adds what history decided that
 * the export does not carry: each settlement's founding year, each culture's people and species, and the history.
 */
import type { HistorySettings } from '../pack/history.ts';
import type { World } from '../schema.ts';
import type { HistoryResult, WorldHistory } from './records.ts';

/** Raised when a world does not match the history it is said to come from. Names the settlement or culture. */
export class HistoryJoinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryJoinError';
  }
}

const numberOf = (id: string) => Number(id.slice(id.lastIndexOf('-') + 1));

/** The world with its history: settlements and cultures checked against history's, and given what history decided. */
export function joinHistory(world: World, result: HistoryResult, settings: HistorySettings): World {
  if (world.settlements.length !== result.towns.length) {
    throw new HistoryJoinError(`the world has ${world.settlements.length} settlements, but its history ${result.towns.length} towns`);
  }
  const peopleOf = (culture: number) => {
    const people = result.cultures[culture]!.people;
    return { people, species: settings.peoples[people]!.species };
  };
  const settlements = world.settlements.map((brief) => {
    const index = numberOf(brief.id) - 1;
    const town = result.towns[index];
    if (!town) throw new HistoryJoinError(`${brief.id} (${brief.name}) has no town in the history`);
    const where = `${brief.id} (${brief.name})`;
    if (brief.cellId !== `cell-${town.cell}`) throw new HistoryJoinError(`${where} stands on ${brief.cellId}, but history placed it on cell-${town.cell}`);
    if (brief.population !== town.population) throw new HistoryJoinError(`${where} has ${brief.population} people, but history gave it ${town.population}`);
    if (brief.state.id !== `state-${town.state + 1}`) throw new HistoryJoinError(`${where} is of ${brief.state.id}, but history put it in state-${town.state + 1}`);
    if (brief.culture.id !== `culture-${town.culture + 1}`) throw new HistoryJoinError(`${where} is of ${brief.culture.id}, but history gave it culture-${town.culture + 1}`);
    return { ...brief, culture: { ...brief.culture, ...peopleOf(town.culture) }, founded: town.founded };
  });
  const cultures = world.cultures.map((culture) => {
    const index = numberOf(culture.id) - 1;
    return index >= 0 && index < result.cultures.length ? { ...culture, ...peopleOf(index) } : culture;
  });
  const history: WorldHistory = {
    runTo: result.runTo,
    settings,
    cultures: result.cultures,
    towns: result.towns,
    chronicle: result.chronicle,
    snapshots: result.snapshots,
    shares: result.shares,
  };
  return { ...world, settlements, cultures, history };
}
