/**
 * Builds the API's response bodies from a world. Pure: no storage, no HTTP.
 */
import type { HistoryOverview, HistoryPreview, ImportReport, MapGeometry, Point, SettlementListItem, World, WorldSummary } from '@worldsim/core';

export function worldSummary(world: World, report: ImportReport): WorldSummary {
  const history = historyOverview(world);
  return { info: world.info, counts: report.counts, ...(history && { history }) };
}

export function settlementList(world: World): SettlementListItem[] {
  return world.settlements.map((brief) => ({
    id: brief.id,
    name: brief.name,
    position: brief.position,
    sizeGroup: brief.sizeGroup,
    isCapital: brief.flags.capital,
    population: brief.population,
    stateId: brief.state.id,
  }));
}

export function mapGeometry(world: World): MapGeometry {
  const centres = new Map<string, Point>(world.cells.map((cell) => [cell.id, cell.center]));
  return {
    width: world.info.width,
    height: world.info.height,
    cells: world.cells.map((cell) => ({
      id: cell.id,
      polygon: cell.polygon,
      isLand: cell.isLand,
      stateId: cell.stateId,
    })),
    states: world.states.map((state) => ({
      id: state.id,
      name: state.name,
      ...(state.colour !== undefined && { colour: state.colour }),
      isPlaceholder: state.isPlaceholder,
    })),
    rivers: world.rivers.map((river) => ({
      id: river.id,
      name: river.name,
      points: river.cellIds.map((id) => centres.get(id) as Point),
    })),
    routes: world.routes.map((route) => ({
      id: route.id,
      kind: route.kind,
      points: route.points.map((point) => point.position),
    })),
    settlements: settlementList(world),
  };
}

/** What a world's history came to, for the draft preview; `undefined` for a world without one. */
export function historyPreview(world: World): HistoryPreview | undefined {
  const history = world.history;
  if (!history) return undefined;
  const largest = world.settlements.reduce((best, brief) => (brief.population > best.population ? brief : best), world.settlements[0]!);
  const peoples = Object.entries(history.settings.peoples).flatMap(([id, people]) => {
    const cultures = history.cultures.filter((culture) => culture.people === id).length;
    if (cultures === 0) return [];
    const towns = history.towns.filter((town) => history.cultures[town.culture]!.people === id).length;
    return [{ id, name: people.name, cultures, towns, share: history.shares.byPeople[id] ?? 0 }];
  });
  return {
    runTo: history.runTo,
    towns: history.towns.length,
    states: history.cultures.length,
    claimed: history.shares.claimed,
    largest: { id: largest.id, name: largest.name, population: largest.population, people: largest.culture.people ?? '' },
    peoples,
  };
}

/** A world's history for the year slider; `undefined` for a world without one. */
export function historyOverview(world: World): HistoryOverview | undefined {
  return world.history && { runTo: world.history.runTo, years: world.history.snapshots.map((snapshot) => snapshot.year) };
}
