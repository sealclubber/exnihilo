/**
 * Fits a town made by hand to a settlement of a world. Pure.
 *
 * The world keeps what is the world's: the settlement's ID, where it lies, its state, province, culture, religion,
 * whether it is the capital, and its routes. The town brings what is the town's: its name, size, flags, specialties,
 * people, streets, and the bearings its roads and water have in the drawing.
 */
import { checkCity } from '../city/invariants.ts';
import { idNumber } from '../ids.ts';
import { checkLayout } from '../layout/invariants.ts';
import type { Exit, Layout } from '../layout/records.ts';
import type { SettingPack } from '../pack/schema.ts';
import type { RouteExit, SettlementBrief, World } from '../schema.ts';
import { EditError } from './error.ts';
import type { PlacedTown, TownBundle } from './records.ts';

export interface PlacedResult {
  brief: SettlementBrief;
  town: PlacedTown;
  /** What of the drawing and of the world did not meet, in words. */
  notes: string[];
}

export function placeTown(world: World, settlementId: string, bundle: TownBundle): PlacedResult {
  const target = world.settlements.find((brief) => brief.id === settlementId);
  if (!target) throw new EditError(`place-town edit: the world has no settlement "${settlementId}"`);
  const drawn = bundle.brief;
  const refuse = (why: string): never => {
    throw new EditError(`place-town edit: ${drawn.name} cannot stand at ${settlementId} (${target.name}): ${why}`);
  };
  // The town may leave out water the world has there, but not bring water the world has not.
  if (drawn.coast.isCoastal && !target.coast.isCoastal) refuse('it has a sea coast, and the settlement is not on the coast; choose one that is');
  if (drawn.river && !target.river) refuse('it has a river, and no river passes the settlement; choose one with a river');
  const notes: string[] = [];
  if (target.coast.isCoastal && !drawn.coast.isCoastal) notes.push('The settlement is on the coast, but no sea is drawn.');
  if (target.river && !drawn.river) notes.push(`${target.river.name} passes the settlement, but no river is drawn.`);
  if (drawn.flags.capital !== target.flags.capital) notes.push(target.flags.capital ? 'The settlement is a capital, which the town was not made as.' : 'The town was made as a capital, which the settlement is not.');

  const { routes, layoutExits } = matchRoutes(target.routes, bundle.layout.exits, idNumber(settlementId), notes);
  const river = drawn.river && target.river;
  const brief: SettlementBrief = {
    ...target,
    name: drawn.name,
    population: drawn.population,
    sizeGroup: drawn.sizeGroup,
    flags: { ...drawn.flags, capital: target.flags.capital },
    specialtyTags: drawn.specialtyTags,
    routes,
    coast: drawn.coast,
    seed: drawn.seed,
  };
  delete brief.river;
  if (river && drawn.river) {
    const { arrivesFrom, leavesToward } = drawn.river;
    brief.river = {
      id: river.id,
      name: river.name,
      ...(arrivesFrom && { arrivesFrom: { cellId: river.arrivesFrom?.cellId ?? target.cellId, bearing: arrivesFrom.bearing } }),
      ...(leavesToward && { leavesToward: { cellId: river.leavesToward?.cellId ?? target.cellId, bearing: leavesToward.bearing } }),
    };
  }
  const { city, layout, places } = renumbered({ city: bundle.city, layout: bundle.layout, places: bundle.places }, idNumber(drawn.id), idNumber(settlementId));
  city.summary.settlementId = settlementId;
  city.summary.settlementName = drawn.name;
  for (const person of city.people) person.cultureId = target.culture.id;
  layout.summary.settlementId = settlementId;
  leaveBy(layout, layoutExits);
  return { brief, town: { city, layout, places }, notes };
}

/** Every rule of the city and its layout that a placed town breaks under a pack, as for a generated one. */
export function placedTownProblems(town: PlacedTown, brief: SettlementBrief, pack: SettingPack): string[] {
  return [...checkCity(town.city, brief, pack), ...checkLayout(town.layout, town.city, brief, pack)];
}

/** A copy with the settlement number changed in every generated ID, such as building-1-000123. */
function renumbered<T>(records: T, from: number, to: number): T {
  return JSON.parse(JSON.stringify(records).replace(new RegExp(`"([a-z]+)-${from}-([0-9]{3,6})"`, 'g'), `"$1-${to}-$2"`)) as T;
}

const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** A road taken for a trail, or the other way about, counts as so many degrees out. */
const OTHER_KIND = 45;

/**
 * Gives each of the world's routes a drawn way out: land routes the drawn roads, sea routes the berths at the quay,
 * those that lie closest first. The brief takes the drawn bearing, since that is how the town lies.
 */
function matchRoutes(routes: readonly RouteExit[], exits: readonly Exit[], number: number, notes: string[]): { routes: RouteExit[]; layoutExits: Array<{ was: string; exit: Exit }> } {
  const bySea = (kind: string) => kind === 'sea-route';
  const pairs = routes.flatMap((route, at) =>
    exits.flatMap((exit) => (bySea(route.kind) === bySea(exit.kind) ? [{ at, exit, away: apart(route.bearing, exit.bearing) + (route.kind === exit.kind ? 0 : OTHER_KIND) }] : [])),
  );
  // Array sorting is stable, so equal pairs keep the brief's order.
  pairs.sort((a, b) => a.away - b.away);
  const given = new Map<number, Exit>();
  const used = new Set<string>();
  for (const { at, exit } of pairs) {
    if (given.has(at) || used.has(exit.id)) continue;
    given.set(at, exit);
    used.add(exit.id);
  }
  const kept: RouteExit[] = [];
  const layoutExits: Array<{ was: string; exit: Exit }> = [];
  routes.forEach((route, at) => {
    const label = `${route.name ?? route.routeId} (${route.kind}, toward ${route.bearing}°)`;
    const drawn = given.get(at);
    if (!drawn) {
      notes.push(`${label} has no drawn way into the town, so the town is not on it.`);
      return;
    }
    const name = route.name ?? drawn.name;
    const exit = { ...route, bearing: drawn.bearing, ...(name !== undefined && { name }) };
    kept.push(exit);
    layoutExits.push({
      was: drawn.id,
      exit: {
        id: `exit-${number}-${String(kept.length).padStart(3, '0')}`,
        junctionId: drawn.junctionId,
        routeId: route.routeId,
        kind: route.kind,
        bearing: drawn.bearing,
        ...(name !== undefined && { name }),
        ...(drawn.atQuay !== undefined && { atQuay: drawn.atQuay }),
      },
    });
  });
  for (const exit of exits) if (!used.has(exit.id)) notes.push(`${exit.name ?? 'A drawn way out'} (${exit.kind}, toward ${exit.bearing}°) leads to no route of the world, and ends outside the town.`);
  return { routes: kept, layoutExits };
}

/** Gives a renumbered layout its new exits. A drawn way out that no route takes is a dead end. */
function leaveBy(layout: Layout, exits: ReadonlyArray<{ was: string; exit: Exit }>): void {
  const position = (id: string) => id.slice(id.lastIndexOf('-') + 1);
  const routeOf = new Map<string, string>();
  const junctionOf = new Map(layout.exits.map((exit) => [position(exit.id), exit]));
  const next = exits.map(({ was, exit }) => {
    const old = junctionOf.get(position(was)) as Exit;
    routeOf.set(old.routeId, exit.routeId);
    return { ...exit, junctionId: old.junctionId };
  });
  const leaving = new Set(next.map((exit) => exit.junctionId));
  for (const junction of layout.junctions) if (junction.kind === 'exit' && !leaving.has(junction.id)) junction.kind = 'dead-end';
  for (const segment of layout.segments) {
    if (segment.routeId === undefined) continue;
    const route = routeOf.get(segment.routeId);
    if (route === undefined) delete segment.routeId;
    else segment.routeId = route;
  }
  layout.exits = next;
  layout.summary.counts.exits = next.length;
}
