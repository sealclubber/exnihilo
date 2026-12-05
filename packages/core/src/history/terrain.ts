/**
 * The terrain history runs on: one column per field, one entry per cell, in our own words. `packages/worldgen` makes
 * it from whatever generator made the terrain (rule 2); a fixture holds one, so that history is tested without it.
 */
import { z } from 'zod';

export const TerrainSchema = z.strictObject({
  /** The map's size, in the units of the cells' positions. */
  width: z.number().positive(),
  height: z.number().positive(),
  /** Heights run from 0 to 100; a cell at or above this is land. */
  seaLevel: z.number(),
  /** The biome names that `biome` indexes. */
  biomeNames: z.array(z.string().min(1)),
  cells: z.strictObject({
    /** Each cell's neighbours, by index. */
    neighbours: z.array(z.array(z.int().nonnegative())),
    x: z.array(z.number()),
    y: z.array(z.number()),
    area: z.array(z.number().nonnegative()),
    height: z.array(z.number()),
    biome: z.array(z.int().nonnegative()),
    /** Whether a river runs through the cell, and how much water flows through it. */
    river: z.array(z.boolean()),
    flux: z.array(z.number().nonnegative()),
    /** Degrees Celsius. */
    temperature: z.array(z.number()),
    /** Land next to the sea or a lake. */
    coast: z.array(z.boolean()),
  }),
});
export type Terrain = z.infer<typeof TerrainSchema>;

/** Throws, naming the column, when a terrain's columns are not all one length or name a cell or biome it lacks. */
export function checkTerrain(terrain: Terrain): void {
  const { cells } = terrain;
  const count = cells.x.length;
  for (const [name, column] of Object.entries(cells)) {
    if (column.length !== count) throw new RangeError(`terrain: ${name} has ${column.length} entries, but there are ${count} cells`);
  }
  cells.neighbours.forEach((list, cell) => {
    for (const other of list) if (other >= count) throw new RangeError(`terrain: cell ${cell} has neighbour ${other}, which is not a cell`);
  });
  cells.biome.forEach((biome, cell) => {
    if (biome >= terrain.biomeNames.length) throw new RangeError(`terrain: cell ${cell} has biome ${biome}, which biomeNames does not name`);
  });
}
