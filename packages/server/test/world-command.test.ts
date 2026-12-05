/**
 * Phase 7A, step 6: the world command makes a world from a seed, a template and a number of points and stores
 * it as the import command stores an export, replacing what the store held. Since phase 7B it takes our world
 * options, records them resolved as the world's origin, and stores into the library when given no file.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WorldLibrary } from '../src/library.ts';
import { WorldStore } from '../src/storage.ts';
import { createWorldFile, formatHistory, parsePeoples } from '../src/world-command.ts';
import { medievalPack } from '../../core/test/pack.ts';
import { importFile } from '../src/import-command.ts';
import { LOMIA_PATH } from '../../core/test/fixture.ts';

const saved = JSON.parse(readFileSync(new URL('../../../fixtures/worlds/archipelago-5000.json', import.meta.url), 'utf8'));
let folder: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'worldsim-world-'));
});
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

describe('the world command', () => {
  it('stores a world made from a seed, in place of the one the store held', async () => {
    const path = join(folder, 'made.sqlite');
    importFile(LOMIA_PATH, path);
    const { report, options } = await createWorldFile(saved.options, { file: path });
    expect(options).toMatchObject(saved.options);
    expect(report.counts.settlements).toBe(saved.fingerprint.burgs);
    expect(report.source.version).toBe('1.161.0');
    const store = new WorldStore(path);
    const world = store.loadWorld();
    expect(world.info.name).not.toBe('Lomia');
    expect(world.settlements).toHaveLength(saved.fingerprint.burgs);
    expect(store.loadReport()).toEqual(report);
    expect(store.readExtra('origin')).toEqual({ kind: 'generated', options });
    store.close();
  });

  it('stores into the library as a new world when given no file', async () => {
    const library = join(folder, 'library');
    const made = await createWorldFile({ ...saved.options, name: 'Islands' }, { library });
    expect(made.id).toBe('world-1');
    const listed = new WorldLibrary(library).list();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: 'world-1', name: 'Islands', settlements: saved.fingerprint.burgs, origin: { kind: 'generated', options: made.options } });
    expect((await createWorldFile({ ...saved.options, name: 'Islands again' }, { library })).id).toBe('world-2');
  });

  it('refuses a template that is not procedural, storing nothing', async () => {
    const path = join(folder, 'refused.sqlite');
    await expect(createWorldFile({ ...saved.options, template: 'europe' }, { file: path })).rejects.toThrow(/template must be one of .*, but is "europe"/);
    const store = new WorldStore(path);
    expect(store.hasWorld()).toBe(false);
    store.close();
  });
});

/** Phase H1, step 5: a world made with a run-to year keeps its history through closing and reopening. */
describe('the world command with a run-to year', () => {
  const history = medievalPack().history!;

  it('keeps the history: the same chronicle, snapshots and towns after the file is closed and opened again', async () => {
    const path = join(folder, 'history.sqlite');
    const made = await createWorldFile({ ...saved.options, runTo: 200, peoples: { human: 2, dwarf: 1 } }, { file: path }, history);
    expect(made.options).toMatchObject({ runTo: 200, peoples: { human: 2, dwarf: 1 } });
    const store = new WorldStore(path);
    const world = store.loadWorld();
    store.close();
    expect(world.history).toEqual(made.history);
    expect(world.history!.snapshots.map((snapshot) => snapshot.year)).toEqual(Array.from({ length: 21 }, (_, index) => index * 10));
    expect(world.settlements.map((brief) => brief.founded)).toEqual(made.history!.towns.map((town) => town.founded));
    const again = new WorldStore(path);
    expect(again.loadWorld()).toEqual(world);
    again.close();
  });

  it('keeps the history in the library, and through an edit', async () => {
    const library = join(folder, 'history-library');
    const made = await createWorldFile({ ...saved.options, runTo: 100 }, { library }, history);
    const store = new WorldLibrary(library).openStore(made.id!);
    store.edit([{ kind: 'world-info', name: 'Renamed' }], '2026-12-05T00:00:00Z');
    expect(store.loadWorld().history).toEqual(made.history);
    expect(store.loadWorld().history!.cultures.every((culture) => culture.people === 'human')).toBe(true);
    store.close();
  });

  it('reads --peoples, and says what history came to', () => {
    expect(parsePeoples('human:6, orc:3')).toEqual({ human: 6, orc: 3 });
    expect(parsePeoples('human=6')).toMatch(/--peoples must be written people:count/);
    const text = formatHistory({ runTo: 50, settings: history, cultures: [{ people: 'human', nameBase: 'english' }], towns: [{ cell: 4, population: 900, state: 0, culture: 0, founded: 0, capital: true }], chronicle: [], snapshots: [], shares: { byPeople: { human: 0.25 }, claimed: 0.25 } });
    expect(text).toBe('History to year 50: 1 towns in 1 states, 25.0% of habitable land claimed\nLargest town: settlement-1, 900 people\nLand held by people: human 25.0%');
  });
});
