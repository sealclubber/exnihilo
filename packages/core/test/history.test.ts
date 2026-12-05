/**
 * History, phase H1: the yearly loop on the terrain of seed 1127, `continents`, 10,000 points, saved as a fixture so
 * that AFMG is not needed (`fixtures/terrain`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type HistoryCulture,
  type HistoryResult,
  type HistorySettings,
  type Terrain,
  ChronicleEntrySchema,
  HistoryError,
  SnapshotSchema,
  TerrainSchema,
  claimedAt,
  historyProblems,
  runHistory,
} from '../src/index.ts';
import { medievalPack } from './pack.ts';

const terrain: Terrain = TerrainSchema.parse(JSON.parse(readFileSync(new URL('../../../fixtures/terrain/1127-continents-10000.json', import.meta.url), 'utf8')));
const settings = (): HistorySettings => structuredClone(medievalPack().history!);
const withoutStrife = (): HistorySettings => {
  const edited = settings();
  for (const people of Object.values(edited.peoples)) people.strife = 0;
  return edited;
};
const humans = (count: number): HistoryCulture[] => Array.from({ length: count }, (_, index) => ({ people: 'human', nameBase: ['english', 'gothic', 'roman', 'human-generic'][index % 4]! }));
/** As the prototype's mixed worlds: culture k is of people k mod 4. */
const mixed = (count: number): HistoryCulture[] =>
  Array.from({ length: count }, (_, index) => {
    const people = ['orc', 'human', 'dwarf', 'elf'][index % 4]!;
    return { people, nameBase: medievalPack().history!.peoples[people]!.names[0]! };
  });
const habitable = 4290;
const atCenturies = (result: HistoryResult) =>
  result.snapshots.filter((snapshot) => snapshot.year % 100 === 0).map((snapshot) => [snapshot.year, snapshot.populations.length, Math.round(snapshot.claimed * habitable)]);

describe('history on the terrain of seed 1127', () => {
  it('reads the fixture: 6,190 cells, 4,416 of them land', () => {
    expect(terrain.cells.x).toHaveLength(6190);
    expect(terrain.cells.height.filter((height) => height >= terrain.seaLevel)).toHaveLength(4416);
  });

  it('is the prototype, town for town and cell for cell, when its capitals are placed as the prototype places them', () => {
    // `h1_settling.py` with one change, `np.argsort(-S, kind='stable')`: numpy's default sort leaves the order of
    // equal scores to the machine, and many cells share the best score. It measures distances against the furthest
    // cell, not the map's size, and asks for 14 cultures. Figures: year, towns, habitable cells claimed.
    const furthest = { ...terrain, width: Math.max(...terrain.cells.x), height: Math.max(...terrain.cells.y) };
    const result = runHistory({ terrain: furthest, settings: withoutStrife(), cultures: humans(14), runTo: 600, seed: '1' });
    expect(atCenturies(result)).toEqual([
      [0, 14, 250],
      [100, 14, 632],
      [200, 36, 964],
      [300, 111, 2019],
      [400, 406, 3364],
      [500, 591, 3884],
      [600, 612, 3933],
    ]);
    const people = result.snapshots.at(-1)!.populations.reduce((sum, population) => sum + population, 0);
    expect(Math.abs(people - 3_189_913) / 3_189_913).toBeLessThan(0.001);
  });

  it('as specified: 13 cultures, distances against the map, against the reference table of sim-h1.md', () => {
    // The table, from the prototype on the machine it was written on: towns 37, 383 and 632 at years 200, 400 and
    // 600, with 20.4%, 70.2% and 91.7% of habitable land claimed. Not reproduced: see FINDINGS-H1.md. These are the
    // port's figures, held so that a change shows.
    const result = runHistory({ terrain, settings: withoutStrife(), cultures: humans(13), runTo: 600, seed: '1' });
    expect(atCenturies(result)).toEqual([
      [0, 13, 237],
      [100, 14, 618],
      [200, 29, 912],
      [300, 101, 1950],
      [400, 418, 3381],
      [500, 580, 3858],
      [600, 617, 3939],
    ]);
    expect(historyProblems(result, terrain, withoutStrife())).toEqual([]);
  });

  it('gives the same bytes from the same seed, and another history from another', () => {
    const run = (seed: string) => JSON.stringify(runHistory({ terrain, settings: settings(), cultures: mixed(8), runTo: 300, seed }));
    expect(run('5')).toBe(run('5'));
    expect(run('6')).not.toBe(run('5'));
  });

  it('keeps its invariants, and its records fit their schemas', () => {
    const result = runHistory({ terrain, settings: settings(), cultures: mixed(14), runTo: 400, seed: '2' });
    expect(historyProblems(result, terrain, settings())).toEqual([]);
    for (const entry of result.chronicle) ChronicleEntrySchema.parse(entry);
    for (const snapshot of result.snapshots) SnapshotSchema.parse(snapshot);
    expect(result.snapshots.map((snapshot) => snapshot.year)).toEqual(Array.from({ length: 41 }, (_, index) => index * 10));
    expect(result.chronicle.filter((entry) => entry.kind === 'founded')).toHaveLength(result.towns.length);
  });

  it('works out from the last snapshot the cells the last claim gave', () => {
    const result = runHistory({ terrain, settings: settings(), cultures: mixed(6), runTo: 250, seed: '3' });
    expect(claimedAt(terrain, settings(), result.cultures, result.towns, result.snapshots.at(-1)!)).toEqual(result.cellState);
  });

  it('writes each founding and each strife to the chronicle', () => {
    const result = runHistory({ terrain, settings: settings(), cultures: mixed(8), runTo: 500, seed: '1' });
    const strife = result.chronicle.filter((entry) => entry.kind === 'strife');
    expect(strife.length).toBeGreaterThan(0);
    for (const entry of strife) {
      expect(entry.losses.map((loss) => loss.town)).toContain(entry.town);
      for (const loss of entry.losses) expect(result.towns[loss.town]!.state).toBe(entry.state);
    }
    const founded = result.chronicle.filter((entry) => entry.kind === 'founded' && entry.parent !== undefined);
    for (const entry of founded) if (entry.kind === 'founded') expect(result.towns[entry.town]).toMatchObject({ founded: entry.year, parent: entry.parent, state: entry.state });
  });

  it('places every capital even when the spacing has to be halved', () => {
    const result = runHistory({ terrain, settings: withoutStrife(), cultures: humans(30), runTo: 0, seed: '1' });
    expect(result.towns.filter((town) => town.capital)).toHaveLength(30);
  });

  it('refuses a culture whose people or name base the pack does not have, naming it', () => {
    expect(() => runHistory({ terrain, settings: settings(), cultures: [{ people: 'giant', nameBase: 'giant' }], runTo: 10, seed: '1' })).toThrow(
      new HistoryError('history: culture 1 is of the people "giant", which the pack\'s history does not define'),
    );
    expect(() => runHistory({ terrain, settings: settings(), cultures: [...humans(1), { people: 'orc', nameBase: 'english' }], runTo: 10, seed: '1' })).toThrow(
      /culture 2 has the name base "english", which the people "orc" does not list/,
    );
  });

  it('refuses a biome the settling block does not score', () => {
    const edited = settings();
    delete edited.settling.standard!.habitability.Taiga;
    expect(() => runHistory({ terrain, settings: edited, cultures: humans(2), runTo: 1, seed: '1' })).toThrow(/settling\.standard\.habitability has no entry for the biome "Taiga"/);
  });
});

describe('strife and several peoples (step 3)', () => {
  // Orc, human, dwarf and elf, as the prototype's mixed worlds, to year 1,000.
  const runs = ['1', '2', '3'].map((seed) => runHistory({ terrain, settings: settings(), cultures: mixed(14), runTo: 1000, seed }));

  it('leaves each people between 8% and 40% of habitable land, and 70% to 92% claimed', () => {
    for (const result of runs) {
      expect(result.shares.claimed).toBeGreaterThanOrEqual(0.7);
      expect(result.shares.claimed).toBeLessThanOrEqual(0.92);
      for (const share of Object.values(result.shares.byPeople)) {
        expect(share).toBeGreaterThanOrEqual(0.08);
        expect(share).toBeLessThanOrEqual(0.4);
      }
    }
    console.log(
      runs
        .map((result, index) => `seed ${index + 1}: ${result.towns.length} towns, ${(result.shares.claimed * 100).toFixed(1)}% claimed; ${Object.entries(result.shares.byPeople).map(([people, share]) => `${people} ${(share * 100).toFixed(1)}%`).join(', ')}`)
        .join('\n'),
    );
  });

  it('keeps its invariants', () => {
    for (const result of runs) expect(historyProblems(result, terrain, settings())).toEqual([]);
  });
});
