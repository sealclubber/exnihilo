/**
 * History's yearly loop (phase H1), ported from `docs/prototypes/h1_settling.py`. Year 0: each culture founds a
 * capital on the best land for its people. Then each year: claim, grow, strife, found; and the next year's claim.
 *
 * Pure: the terrain, the pack's history, the cultures, a run-to year and a seed in; towns, the chronicle and snapshots
 * out. Only strife draws randomness, from a stream named by the seed and the year, so that no year depends on how
 * many draws an earlier one made. History is stepped, once, when a world is made: each year follows from the last.
 */
import type { HistorySettings, People } from '../pack/history.ts';
import { createRng } from '../city/random.ts';
import { deriveSeed } from '../seed.ts';
import { siteValue } from './founding.ts';
import { type LandView, landView } from './land.ts';
import type { ChronicleEntry, HistoryCulture, HistoryResult, HistoryTown, Snapshot } from './records.ts';
import { makeSearcher } from './search.ts';
import { strife } from './strife.ts';
import { type Terrain, checkTerrain } from './terrain.ts';

export interface HistoryInput {
  terrain: Terrain;
  settings: HistorySettings;
  /** One state and one capital per culture, in this order. */
  cultures: HistoryCulture[];
  runTo: number;
  seed: string;
  /** Milliseconds from any fixed point, for measuring the claim and founding apart. Leave out; history reads no clock. */
  clock?: () => number;
}

/** Raised when history cannot run with what it was given. Names the culture, people or setting at fault. */
export class HistoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryError';
  }
}

interface Town {
  cell: number;
  x: number;
  y: number;
  population: number;
  state: number;
  culture: number;
  founded: number;
  parent: number | undefined;
  lastFound: number;
  wait: number;
  capacity: number;
}

/** What history needs of each culture's people, worked out once. */
interface CultureView {
  people: People;
  peopleId: string;
  land: LandView;
}

export function cultureViews(terrain: Terrain, settings: HistorySettings, cultures: readonly HistoryCulture[]): CultureView[] {
  const blocks = new Map<string, LandView>();
  return cultures.map((culture, index) => {
    const people = settings.peoples[culture.people];
    if (!people) throw new HistoryError(`history: culture ${index + 1} is of the people "${culture.people}", which the pack's history does not define`);
    if (!people.names.includes(culture.nameBase)) {
      throw new HistoryError(`history: culture ${index + 1} has the name base "${culture.nameBase}", which the people "${culture.people}" does not list`);
    }
    const settling = settings.settling[people.settling]!;
    let land = blocks.get(people.settling);
    if (!land) blocks.set(people.settling, (land = landView(terrain, settling, people.settling)));
    return { people, peopleId: culture.people, land };
  });
}

/** Each town's reach in crossing cost, by its population. */
export function claimBudget(settings: HistorySettings, population: number): number {
  const { base, perSqrtPopulation, leastPopulation, most } = settings.claim;
  return Math.min(most, base + perSqrtPopulation * Math.sqrt(Math.max(population, leastPopulation)));
}

export function landMask(terrain: Pick<Terrain, 'seaLevel'> & { cells: Pick<Terrain['cells'], 'height'> }): Uint8Array {
  return Uint8Array.from(terrain.cells.height, (height) => (height >= terrain.seaLevel ? 1 : 0));
}

/** Land some people present could settle: what shares of land claimed are shares of. */
function habitableMask(land: Uint8Array, views: readonly CultureView[]): Uint8Array {
  const mask = new Uint8Array(land.length);
  for (const view of views) for (let cell = 0; cell < land.length; cell++) if (land[cell] && view.land.score[cell]! > 0) mask[cell] = 1;
  return mask;
}

function placeCapitals(terrain: Terrain, settings: HistorySettings, views: readonly CultureView[]): number[] {
  const { x, y } = terrain.cells;
  const placed: number[] = [];
  let spacing = settings.capitals.spacing * Math.hypot(terrain.width, terrain.height);
  const orders = new Map<LandView, number[]>();
  views.forEach((view, culture) => {
    let order = orders.get(view.land);
    if (!order) {
      const score = view.land.score;
      order = Array.from(score.keys()).filter((cell) => score[cell]! >= view.land.leastScore);
      order.sort((a, b) => score[b]! - score[a]! || a - b);
      orders.set(view.land, order);
    }
    const free = order.filter((cell) => !placed.includes(cell));
    if (free.length === 0) throw new HistoryError(`history: there is no land left for the capital of culture ${culture + 1} (${view.peopleId}); ask for fewer cultures`);
    for (;;) {
      const cell = free.find((candidate) => placed.every((other) => Math.hypot(x[candidate]! - x[other]!, y[candidate]! - y[other]!) > spacing));
      if (cell !== undefined) {
        placed.push(cell);
        return;
      }
      spacing /= 2;
    }
  });
  return placed;
}

export function runHistory(input: HistoryInput): HistoryResult {
  const { terrain, settings, cultures, runTo, seed, clock } = input;
  checkTerrain(terrain);
  if (!Number.isInteger(runTo) || runTo < 0) throw new HistoryError(`history: the run-to year must be a whole number of 0 or more, but is ${runTo}`);
  if (cultures.length === 0) throw new HistoryError('history: at least one culture is needed');
  const { cells } = terrain;
  const count = cells.x.length;
  const land = landMask(terrain);
  const views = cultureViews(terrain, settings, cultures);
  const habitable = habitableMask(land, views);
  let habitableCount = 0;
  for (const value of habitable) habitableCount += value;
  const diagonal = Math.hypot(terrain.width, terrain.height);
  const { founding } = settings;

  const towns: Town[] = placeCapitals(terrain, settings, views).map((cell, culture) => ({
    cell,
    x: cells.x[cell]!,
    y: cells.y[cell]!,
    population: -1,
    state: culture,
    culture,
    founded: 0,
    parent: undefined,
    lastFound: -Infinity,
    wait: founding.wait.years,
    capacity: 0,
  }));
  const capitals = towns.length;
  const chronicle: ChronicleEntry[] = towns.map((town, index) => ({ kind: 'founded', year: 0, town: index, state: town.state }));
  const pressure = new Array<number>(cultures.length).fill(0);
  const snapshots: Snapshot[] = [];
  const timing = { claim: 0, found: 0 };

  const claimer = makeSearcher(cells.neighbours, land);
  const reacher = makeSearcher(cells.neighbours, land);
  const owner = new Int32Array(count).fill(-1);
  const capacity: number[] = [];

  for (let year = 0; ; year++) {
    // Claim.
    let started = clock?.() ?? 0;
    claimer.search(
      towns.map((town) => town.cell),
      towns.map((town) => claimBudget(settings, town.population)),
      towns.map((town) => views[town.culture]!.land.cost),
      towns.map((town) => views[town.culture]!.land.water),
    );
    owner.fill(-1);
    capacity.length = 0;
    for (let index = 0; index < towns.length; index++) capacity.push(0);
    let claimed = 0;
    for (const cell of claimer.reached) {
      const holder = claimer.owner[cell]!;
      owner[cell] = holder;
      if (!land[cell]) continue;
      capacity[holder]! += views[towns[holder]!.culture]!.land.score[cell]! * cells.area[cell]! * settings.density;
      if (habitable[cell]) claimed++;
    }
    towns.forEach((town, index) => {
      town.capacity = Math.max(capacity[index]!, settings.leastCapacity);
      if (town.population < 0) town.population = settings.capitals.startShare * town.capacity;
    });
    if (clock) timing.claim += clock() - started;
    if (year % settings.snapshotEvery === 0 || year === runTo) {
      snapshots.push({
        year,
        populations: towns.map((town) => Math.round(town.population)),
        states: towns.map((town) => town.state),
        claimed: habitableCount > 0 ? claimed / habitableCount : 0,
      });
    }
    if (year === runTo) break;

    // Grow.
    for (const town of towns) {
      const growth = views[town.culture]!.people.growth;
      town.population = Math.max(settings.smallestTown, town.population + growth * town.population * (1 - town.population / town.capacity));
    }

    // Strife, state by state.
    const rng = createRng(deriveSeed(seed, 'history-strife', String(year)));
    const members: number[][] = cultures.map(() => []);
    towns.forEach((town, index) => members[town.state]!.push(index));
    members.forEach((list, state) => {
      if (list.length === 0) return;
      const entry = strife(rng, year, state, list, towns, {
        chance: views[state]!.people.strife,
        ...settings.strife,
        radius: settings.strife.radius * diagonal,
        smallestTown: settings.smallestTown,
      });
      if (entry) chronicle.push(entry);
    });

    // Found, town by town in order: founding draws no randomness.
    started = clock?.() ?? 0;
    const failed = new Set<number>();
    const succeeded = new Set<number>();
    const before = towns.length;
    for (let index = 0; index < before; index++) {
      const town = towns[index]!;
      if (town.population < founding.crowded * town.capacity || year - town.lastFound < town.wait || town.population < founding.leastTown) continue;
      const view = views[town.culture]!.land;
      const water = view.water * Math.max(settings.seaRelief.floor, 1 - settings.seaRelief.perYear * pressure[town.state]!);
      reacher.search([town.cell], [founding.reach], [view.cost], [water]);
      let best = -1;
      let bestValue = -Infinity;
      for (const cell of reacher.reached) {
        if (!land[cell] || owner[cell] !== -1 || view.score[cell]! < view.leastScore) continue;
        const value = siteValue(view.score[cell]!, reacher.cost[cell]!, founding.distance);
        if (value > bestValue || (value === bestValue && cell < best)) {
          best = cell;
          bestValue = value;
        }
      }
      if (best < 0) {
        failed.add(town.state);
        town.wait = Math.min(founding.wait.most, town.wait * 2);
        town.lastFound = year;
        continue;
      }
      town.wait = founding.wait.years;
      const settlers = Math.max(founding.settlers.least, settings.smallestTown, founding.settlers.share * town.population);
      town.population -= settlers;
      town.lastFound = year;
      const number = towns.length;
      towns.push({
        cell: best,
        x: cells.x[best]!,
        y: cells.y[best]!,
        population: settlers,
        state: town.state,
        culture: town.culture,
        founded: year + 1,
        parent: index,
        lastFound: year,
        wait: founding.wait.years,
        capacity: 0,
      });
      chronicle.push({ kind: 'founded', year: year + 1, town: number, parent: index, state: town.state });
      succeeded.add(town.state);
      // Its doorstep is held for it until the next claim.
      owner[best] = number;
      for (const next of cells.neighbours[best]!) if (owner[next] === -1) owner[next] = number;
    }
    for (const state of failed) if (!succeeded.has(state)) pressure[state]!++;
    if (clock) timing.found += clock() - started;
  }

  const cellState = Array.from(owner, (holder, cell) => (holder >= 0 && land[cell] ? towns[holder]!.state : -1));
  const byPeople: Record<string, number> = {};
  for (const view of views) byPeople[view.peopleId] ??= 0;
  let claimedAtEnd = 0;
  for (let cell = 0; cell < count; cell++) {
    if (!habitable[cell] || cellState[cell]! < 0) continue;
    claimedAtEnd++;
    byPeople[views[cellState[cell]!]!.peopleId]! += 1;
  }
  for (const people of Object.keys(byPeople)) byPeople[people] = habitableCount > 0 ? byPeople[people]! / habitableCount : 0;
  const result: HistoryResult = {
    runTo,
    cultures: cultures.map((culture) => ({ ...culture })),
    towns: towns.map(
      (town, index): HistoryTown => ({
        cell: town.cell,
        population: Math.round(town.population),
        state: town.state,
        culture: town.culture,
        founded: town.founded,
        ...(town.parent !== undefined && { parent: town.parent }),
        capital: index < capitals,
      }),
    ),
    cellState,
    chronicle,
    snapshots,
    shares: { byPeople, claimed: habitableCount > 0 ? claimedAtEnd / habitableCount : 0 },
    ...(clock && { timing }),
  };
  return result;
}
