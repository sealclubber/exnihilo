/**
 * The one search history makes: outward from one or more towns over crossing cost, each town stopping at its own
 * budget. A cell goes to whichever town reaches it most cheaply. The claim runs it from every town at once; settlers
 * run it from their own town alone.
 */
import { SearchHeap } from './heap.ts';

export interface Searcher {
  /** Each cell's cost from the town that reached it, `Infinity` where none did. */
  readonly cost: Float64Array;
  /** Which source reached each cell, by its place in the list of sources, or -1. */
  readonly owner: Int32Array;
  /** The cells reached by the last search. */
  readonly reached: number[];
  /**
   * Searches from `cells`; source `k` may spend up to `budgets[k]`, entering a land cell for `landCost[k][cell]` and a
   * water cell for `waterCost[k]`. Forgets the last search first.
   */
  search(cells: readonly number[], budgets: ArrayLike<number>, landCost: readonly Float64Array[], waterCost: ArrayLike<number>): void;
}

export function makeSearcher(neighbours: readonly (readonly number[])[], land: Uint8Array): Searcher {
  const count = neighbours.length;
  const cost = new Float64Array(count).fill(Infinity);
  const owner = new Int32Array(count).fill(-1);
  const reached: number[] = [];
  const entry: [number, number, number] = [0, 0, 0];
  return {
    cost,
    owner,
    reached,
    search(cells, budgets, landCost, waterCost) {
      for (const cell of reached) {
        cost[cell] = Infinity;
        owner[cell] = -1;
      }
      reached.length = 0;
      const heap = new SearchHeap();
      cells.forEach((cell, source) => {
        if (owner[cell] === -1) reached.push(cell);
        cost[cell] = 0;
        owner[cell] = source;
        heap.push(0, cell, source);
      });
      while (heap.size > 0) {
        heap.pop(entry);
        const [spent, cell, source] = entry;
        if (spent > cost[cell]! || owner[cell] !== source) continue;
        const budget = budgets[source]!;
        const onLand = landCost[source]!;
        const water = waterCost[source]!;
        for (const next of neighbours[cell]!) {
          const total = spent + (land[next] ? onLand[next]! : water);
          if (total < cost[next]! && total <= budget) {
            if (owner[next] === -1) reached.push(next);
            cost[next] = total;
            owner[next] = source;
            heap.push(total, next, source);
          }
        }
      }
    },
  };
}
