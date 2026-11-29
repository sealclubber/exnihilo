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
import { createWorldFile } from '../src/world-command.ts';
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
    expect(report.source.version).toBe('1.159.0');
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
