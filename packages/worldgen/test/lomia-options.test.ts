/**
 * Phase 7C: Lomia's saved `map` and `generation` options still make a world on AFMG 1.161, with Lomia's land.
 *
 * Up to phase 7B this test made Lomia again, every cell and burg as `fixtures/afmg/lomia.json` was exported from
 * AFMG 1.158. AFMG's river, culture and burg generators changed between 1.159 and 1.161, so the same options now
 * make the same land with nearly the same rivers and different towns (`FINDINGS-7C.md` has the counts). The
 * fixture stays as the imported reference world; nothing here asks for its towns.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { importAfmg } from '@worldsim/core';
import { buildBundle } from '../scripts/build.ts';
import { type Generated, loadGenerator } from '../src/generator.ts';

const lomia = JSON.parse(readFileSync(new URL('../../../fixtures/afmg/lomia.json', import.meta.url), 'utf8'));
const lomiaOptions = { map: lomia.settings.options.map, generation: lomia.settings.options.generation };

/** An export with what changes from run to run taken out: when it was exported, and a clock-made id. */
const steady = (json: string) => {
  const { info, ...rest } = JSON.parse(json);
  const { exportedAt: _at, mapId: _id, ...kept } = info;
  return JSON.stringify({ info: kept, ...rest });
};

/** For each field, how many cells of the fixture's list the generated column matches. */
const equalCells = (columns: Record<string, ArrayLike<unknown>>, cells: any[], fields: string[]) =>
  Object.fromEntries(fields.map((field) => [field, cells.filter((cell, index) => columns[field]?.[index] === cell[field]).length]));

let made: Generated;

beforeAll(async () => {
  await buildBundle();
  made = await (await loadGenerator()).generate(lomiaOptions);
});

describe("a world from Lomia's options", () => {
  it('has every raw cell as exported: height, temperature, rainfall', () => {
    expect(made.grid.cells.h.length).toBe(9936);
    expect(equalCells(made.grid.cells, lomia.grid.cells, ['h', 'temp', 'prec'])).toEqual({ h: 9936, temp: 9936, prec: 9936 });
  });

  it("has the fixture's 4,605 refined cells, each of the same height and landmass", () => {
    expect(made.pack.cells.h.length).toBe(4605);
    expect(equalCells(made.pack.cells, lomia.pack.cells, ['h', 'f'])).toEqual({ h: 4605, f: 4605 });
  });

  it("keeps Lomia's name and era, which AFMG 1.161 would otherwise roll anew", () => {
    expect(made.options.map.lore.name).toBe('Lomia');
    expect(made.options.map.lore.calendar.era).toBe(lomia.settings.options.map.lore.calendar.era);
  });

  it('is made the same on a second run, and passes through the importer', async () => {
    const again = await (await loadGenerator()).generate(lomiaOptions);
    expect(steady(again.json)).toBe(steady(made.json));
    const { world } = importAfmg(JSON.parse(made.json));
    expect(world.info.name).toBe('Lomia');
    expect(world.settlements.length).toBeGreaterThan(0);
    expect(world.cultures.every((culture) => culture.nameBase.id !== undefined)).toBe(true);
  });
});
