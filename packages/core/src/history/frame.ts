/**
 * The year slider (phase H1): a world's history as it stood in a year, for the world map. Worked out from the world
 * alone: its cells for the claim search, and its history's snapshots.
 */
import type { World } from '../schema.ts';
import { claimedAt } from './claimed.ts';
import type { ClaimTerrain } from './land.ts';

/** The world format's shore: a cell below this height is water (`CellSchema`). */
const SHORE = 20;

/** What the claim search reads of a world's cells. Cell `k` of the result is `cell-k`. */
export function claimTerrainOf(world: World): ClaimTerrain {
  const biomeNames: string[] = [];
  const biomeIndex = new Map<string, number>();
  const position = new Map(world.cells.map((cell, index) => [cell.id, index]));
  world.cells.forEach((cell, index) => {
    if (cell.id !== `cell-${index}`) throw new RangeError(`the world's cells are not numbered from 0 in order: ${cell.id} is at ${index}`);
  });
  return {
    seaLevel: SHORE,
    biomeNames,
    cells: {
      neighbours: world.cells.map((cell) => cell.neighbourIds.flatMap((id) => position.get(id) ?? [])),
      height: world.cells.map((cell) => cell.height),
      biome: world.cells.map((cell) => {
        let index = biomeIndex.get(cell.biome);
        if (index === undefined) {
          biomeIndex.set(cell.biome, (index = biomeNames.length));
          biomeNames.push(cell.biome);
        }
        return index;
      }),
    },
  };
}

/** The world as it stood in a year: the snapshot at or before it, each cell's state, and the towns that existed. */
export interface HistoryFrame {
  /** The year asked for, and the snapshot's year, at or before it. */
  asked: number;
  year: number;
  /** Each cell's state by number, in the order of the world's cells: 1 is `state-1`, 0 none. */
  cellStates: number[];
  /** The settlements that existed, with their people then. */
  settlements: Array<{ id: string; population: number }>;
}

/** The world's history in a year, or `undefined` for a world without one. `terrain` may be given to save making it. */
export function historyFrame(world: World, asked: number, terrain: ClaimTerrain = claimTerrainOf(world)): HistoryFrame | undefined {
  const history = world.history;
  if (!history) return undefined;
  const snapshot = history.snapshots.findLast((entry) => entry.year <= asked) ?? history.snapshots[0]!;
  const states = claimedAt(terrain, history.settings, history.cultures, history.towns, snapshot);
  return {
    asked,
    year: snapshot.year,
    cellStates: states.map((state) => state + 1),
    settlements: snapshot.populations.map((population, index) => ({ id: `settlement-${index + 1}`, population })),
  };
}
