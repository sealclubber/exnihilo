/**
 * AFMG's terrain in history's words (`Terrain` in core): its pack cells after the terrain steps, one column per field.
 * The only place that knows which of AFMG's fields history reads.
 */
import type { Terrain } from '@worldsim/core';

/** AFMG's `pack`, `grid` and `options` after its `rankCells` step, or later, as history's terrain. */
export function terrainOf(pack: any, grid: any, options: any): Terrain {
  const cells = pack.cells;
  const count = cells.i.length;
  const column = <T>(read: (cell: number) => T): T[] => Array.from({ length: count }, (_, cell) => read(cell));
  return {
    width: options.map.graph.width,
    height: options.map.graph.height,
    // AFMG's land starts at height 20 (`cells.h >= 20` throughout its source).
    seaLevel: 20,
    biomeNames: (pack.biomes as Array<{ name: string }>).map((biome) => biome.name),
    cells: {
      neighbours: column((cell) => Array.from(cells.c[cell] as ArrayLike<number>).filter((other) => other < count)),
      x: column((cell) => cells.p[cell][0]),
      y: column((cell) => cells.p[cell][1]),
      area: column((cell) => cells.area[cell]),
      height: column((cell) => cells.h[cell]),
      biome: column((cell) => cells.biome[cell]),
      river: column((cell) => cells.r[cell] > 0),
      flux: column((cell) => cells.fl[cell]),
      temperature: column((cell) => grid.cells.temp[cells.g[cell]]),
      coast: column((cell) => cells.t[cell] === 1),
    },
  };
}
