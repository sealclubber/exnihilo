/**
 * What land is worth to a people and what it costs them to cross it, worked out once per settling block.
 */
import type { Settling } from '../pack/history.ts';
import type { Terrain } from './terrain.ts';

export interface LandView {
  /** Each cell's site score; 0 on water and on land never settled. */
  score: Float64Array;
  /** The cost of entering each land cell. Water costs `water`. */
  cost: Float64Array;
  water: number;
  leastScore: number;
}

/** A biome's entry in a table by biome name, or an error naming the block, the table and the biome. */
function byBiome(table: Record<string, number>, name: string, where: string): number {
  const value = table[name];
  if (value === undefined) throw new RangeError(`history: ${where} has no entry for the biome "${name}"; add one`);
  return value;
}

/** What the claim reads of a terrain: which cells touch, their heights and biomes. */
export type ClaimTerrain = Pick<Terrain, 'seaLevel' | 'biomeNames'> & { cells: Pick<Terrain['cells'], 'neighbours' | 'height' | 'biome'> };

/** The cost of entering each cell, for a people of this settling block; water cells cost `settling.crossing.water`. */
export function crossingCosts(terrain: ClaimTerrain, settling: Settling, blockName: string): Float64Array {
  const { cells, seaLevel } = terrain;
  const crossing = terrain.biomeNames.map((name) => byBiome(settling.crossing.biomes, name, `settling.${blockName}.crossing.biomes`));
  return Float64Array.from(cells.height, (height, cell) => crossing[cells.biome[cell]!]! + Math.max(0, height - seaLevel) * settling.crossing.perHeight);
}

export function landView(terrain: Terrain, settling: Settling, blockName: string): LandView {
  const { cells, seaLevel } = terrain;
  const count = cells.x.length;
  const score = new Float64Array(count);
  const cost = crossingCosts(terrain, settling, blockName);
  const habitability = terrain.biomeNames.map((name) => byBiome(settling.habitability, name, `settling.${blockName}.habitability`));
  const { best, falloff } = settling.temperature;
  for (let cell = 0; cell < count; cell++) {
    const height = cells.height[cell]!;
    const biome = cells.biome[cell]!;
    if (height < seaLevel) continue;
    const temperature = cells.temperature[cell]!;
    const warmth =
      temperature < best.min ? clamp01(1 - (best.min - temperature) / falloff) : temperature > best.max ? clamp01(1 - (temperature - best.max) / falloff) : 1;
    let value = habitability[biome]! * warmth;
    if (cells.river[cell]) value *= 1 + (settling.river.multiplier - 1) * Math.min(1, Math.max(settling.river.leastShare, cells.flux[cell]! / settling.river.fullFlux));
    if (cells.coast[cell]) value *= settling.coast;
    if (height >= settling.mountains.from) value *= settling.mountains.multiplier;
    else if (height >= settling.hills.from) value *= settling.hills.multiplier;
    score[cell] = value;
  }
  return { score, cost, water: settling.crossing.water, leastScore: settling.leastScore };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
