/**
 * Phase 7B, step 2: the library of worlds and the open world. Worlds are files in one folder; deleting moves one to
 * the trash, from which it can be restored, and only deleting it from the trash or emptying the trash removes it.
 * The server opens one world for everyone and can switch to another while it runs; each world keeps its own clock
 * and avatar in its own file.
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ImportResult, type SessionEvent, type WorldList, type WorldListItem, type WorldSummary, importAfmg } from '@worldsim/core';
import { makeWorld } from '@worldsim/worldgen';
import { loadLomia } from '../../core/test/fixture.ts';
import { medievalPack } from '../../core/test/pack.ts';
import { buildApp, buildServer } from '../src/app.ts';
import { WorldHost } from '../src/host.ts';
import { importFile, importIntoLibrary } from '../src/import-command.ts';
import { WorldLibrary } from '../src/library.ts';
import { WORLD_CLOSED } from '../src/session.ts';
import { WorldStore } from '../src/storage.ts';

const pack = medievalPack();
let lomia: ImportResult;
let islands: Awaited<ReturnType<typeof makeWorld>>;
let root: string;
let tick = 0;
/** A clock for the library that moves on a second each time it is read, so that times sort. */
const now = () => new Date(Date.UTC(2026, 10, 29, 12, 0, tick++));

beforeAll(async () => {
  lomia = importAfmg(loadLomia());
  islands = await makeWorld({ seed: '5005', template: 'archipelago', points: 5_000, name: 'Islands' });
  root = mkdtempSync(join(tmpdir(), 'worldsim-library-'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

let folders = 0;
const newLibrary = () => new WorldLibrary(join(root, `library-${++folders}`), { now });
const dumpOf = (path: string) => {
  const store = new WorldStore(path);
  try {
    return store.dump();
  } finally {
    store.close();
  }
};

describe('the library', () => {
  it('lists the worlds it holds without loading them, with where each came from', () => {
    const library = newLibrary();
    expect(library.list()).toEqual([]);
    const a = library.create(lomia.world, lomia.report, { kind: 'imported', file: 'lomia.json' });
    const b = library.create(islands.world, islands.report, { kind: 'generated', options: islands.options });
    expect([a, b]).toEqual(['world-1', 'world-2']);
    const [first, second] = library.list();
    // Never opened: newest first.
    expect(first).toMatchObject({ id: 'world-2', name: 'Islands', origin: { kind: 'generated', options: islands.options }, settlements: islands.world.settlements.length, cells: islands.world.cells.length });
    expect(second).toMatchObject({ id: 'world-1', name: 'Lomia', origin: { kind: 'imported', file: 'lomia.json' }, settlements: 682, cells: 4605, width: lomia.world.info.width });
    expect(first!.bytes).toBeGreaterThan(0);
    expect(first!.created).toMatch(/^2026-11-29T12:00:\d\d\.000Z$/);
    // Opened most recently first.
    library.openStore('world-1').close();
    expect(library.list().map((item) => item.id)).toEqual(['world-1', 'world-2']);
    expect(library.lastOpened()).toBe('world-1');
  });

  it('lists a file written before phase 7B with no origin', () => {
    const library = newLibrary();
    importFile(fileURLOfLomia(), library.pathOf('world-1'));
    const [item] = library.list();
    expect(item).toMatchObject({ id: 'world-1', name: 'Lomia', settlements: 682 });
    expect(item!.origin).toBeUndefined();
    expect(item!.created).toBeUndefined();
  });

  it('copies a world to a new ID, with its clock and origin, as never opened', () => {
    const library = newLibrary();
    const id = library.create(islands.world, islands.report, { kind: 'generated', options: islands.options });
    const store = library.openStore(id);
    store.saveClock({ gameTime: 5_000, rate: 60 });
    store.close();
    const copy = library.copy(id);
    expect(copy).toBe('world-2');
    const copied = new WorldStore(library.pathOf(copy));
    expect(copied.loadWorld()).toEqual(islands.world);
    expect(copied.loadClock()).toEqual({ gameTime: 5_000, rate: 60 });
    expect(copied.readExtra('origin')).toEqual({ kind: 'generated', options: islands.options });
    expect(copied.readExtra('opened')).toBeUndefined();
    copied.close();
  });

  it('moves a deleted world to the trash, and brings it back as it was', () => {
    const library = newLibrary();
    const id = library.create(islands.world, islands.report, { kind: 'generated', options: islands.options });
    const before = dumpOf(library.pathOf(id));
    library.trash(id);
    expect(library.list()).toEqual([]);
    const [trashed] = library.list({ trash: true });
    expect(trashed).toMatchObject({ id, name: 'Islands' });
    expect(trashed!.trashed).toMatch(/^2026-11-29T/);
    expect(library.restore(id)).toBe(id);
    expect(library.list({ trash: true })).toEqual([]);
    expect(dumpOf(library.pathOf(id))).toBe(before);
  });

  it('never gives a new world the ID of one in the trash, and restores under a new ID one whose ID was taken', () => {
    const library = newLibrary();
    library.create(lomia.world, lomia.report, { kind: 'imported', file: 'lomia.json' });
    const second = library.create(islands.world, islands.report, { kind: 'generated', options: islands.options });
    library.trash(second);
    expect(library.create(islands.world, islands.report, { kind: 'generated', options: islands.options })).toBe('world-3');
    // A file put in the library by hand under the trashed world's ID.
    copyFileSync(library.pathOf('world-1'), library.pathOf(second));
    expect(library.restore(second)).toBe('world-4');
    expect(library.list().map((item) => item.id).sort()).toEqual(['world-1', 'world-2', 'world-3', 'world-4']);
  });

  it('deletes a world for good only from the trash, one or all', () => {
    const library = newLibrary();
    const ids = [0, 1, 2].map(() => library.create(islands.world, islands.report, { kind: 'generated', options: islands.options }));
    for (const id of ids) library.trash(id);
    library.purge(ids[0]!);
    expect(existsSync(library.pathOf(ids[0]!, { trash: true }))).toBe(false);
    expect(library.list({ trash: true }).map((item) => item.id).sort()).toEqual([ids[1], ids[2]]);
    expect(library.emptyTrash().sort()).toEqual([ids[1], ids[2]]);
    expect(readdirSync(library.trashFolder)).toEqual([]);
    expect(() => library.purge('world-9')).toThrow(/the trash holds no world "world-9"/);
  });

  it('names an imported world with an edit, when given a name', () => {
    const folder = join(root, `import-${folders}`);
    const { id } = importIntoLibrary(fileURLOfLomia(), folder, 'My Lomia');
    const store = new WorldStore(new WorldLibrary(folder).pathOf(id));
    expect(store.loadInfo().name).toBe('My Lomia');
    expect(store.loadEdits().items.map((item) => item.edit)).toEqual([{ kind: 'world-info', name: 'My Lomia' }]);
    expect(store.readExtra('origin')).toEqual({ kind: 'imported', file: 'lomia.json' });
    store.close();
  });

  it('takes in the world file of before phase 7B once, as world-1, and only into an empty library', () => {
    const library = newLibrary();
    const old = join(root, `old-${folders}.sqlite`);
    importFile(fileURLOfLomia(), old);
    expect(library.adopt(join(root, 'missing.sqlite'))).toBe(false);
    expect(library.adopt(old)).toBe(true);
    expect(existsSync(old)).toBe(false);
    expect(library.list().map((item) => [item.id, item.name])).toEqual([['world-1', 'Lomia']]);
    importFile(fileURLOfLomia(), old);
    expect(library.adopt(old)).toBe(false);
    expect(existsSync(old)).toBe(true);
  });

  it('refuses what is not a world ID', () => {
    const library = newLibrary();
    expect(() => library.describe('../secrets')).toThrow(/"..\/secrets" is not a world ID/);
    expect(() => library.trash('world-1')).toThrow(/the library holds no world "world-1"/);
  });
});

function fileURLOfLomia(): string {
  return new URL('../../../fixtures/afmg/lomia.json', import.meta.url).pathname;
}

describe('the server over a library', () => {
  let app: FastifyInstance;
  let library: WorldLibrary;
  let lomiaId: string;
  let islandsId: string;
  const call = async <T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => {
    const response = await app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) });
    return { status: response.statusCode, body: response.json() as T };
  };

  beforeAll(() => {
    library = newLibrary();
    lomiaId = library.create(lomia.world, lomia.report, { kind: 'imported', file: 'lomia.json' });
    islandsId = library.create(islands.world, islands.report, { kind: 'generated', options: islands.options });
    app = buildServer(WorldHost.ofLibrary(library, pack), pack);
  });
  afterAll(() => app.close());

  it('answers 409 for the world, the clock and the avatar while no world is open, and lists the worlds', async () => {
    for (const url of ['/api/world', '/api/map', '/api/settlements', '/api/settlements/settlement-1', '/api/clock', '/api/avatar']) {
      const { status, body } = await call<{ error: string }>('GET', url);
      expect([url, status, body.error]).toEqual([url, 409, 'no world is open; open one from /api/worlds']);
    }
    const { body } = await call<WorldList>('GET', '/api/worlds');
    expect(body.openId).toBeNull();
    expect(body.worlds.map((item) => item.id)).toEqual([islandsId, lomiaId]);
    expect((await call<SessionEvent>('GET', '/api/session')).body).toEqual({ worldId: null, name: null, library: true });
  });

  it('serves the world it opens, and the other at once when that is opened', async () => {
    expect((await call<SessionEvent>('POST', `/api/worlds/${lomiaId}/open`)).body).toEqual({ worldId: lomiaId, name: 'Lomia', library: true });
    expect((await call<WorldSummary>('GET', '/api/world')).body.info.name).toBe('Lomia');
    expect((await call<unknown[]>('GET', '/api/settlements')).body).toHaveLength(682);
    await call('POST', `/api/worlds/${islandsId}/open`);
    expect((await call<WorldSummary>('GET', '/api/world')).body.info.name).toBe('Islands');
    expect((await call<unknown[]>('GET', '/api/settlements')).body).toHaveLength(islands.world.settlements.length);
    expect((await call<WorldList>('GET', '/api/worlds')).body.openId).toBe(islandsId);
  });

  it('keeps each world its own clock and avatar, where they were when it is opened again', async () => {
    await call('POST', `/api/worlds/${lomiaId}/open`);
    await call('POST', '/api/clock/time', { gameTime: 123_456 });
    // Vereceldo: a village of 253, quick to make.
    const spawned = await call<{ avatar: { settlementId: string } }>('POST', '/api/avatar/spawn', { settlementId: 'settlement-455', point: [0, 0] });
    expect(spawned.status).toBe(200);
    await call('POST', `/api/worlds/${islandsId}/open`);
    expect((await call<{ gameTime: number }>('GET', '/api/clock')).body.gameTime).not.toBe(123_456);
    expect((await call<{ avatar: unknown }>('GET', '/api/avatar')).body.avatar).toBeNull();
    await call('POST', '/api/clock/time', { gameTime: 7 });
    await call('POST', `/api/worlds/${lomiaId}/open`);
    expect((await call<{ gameTime: number }>('GET', '/api/clock')).body.gameTime).toBe(123_456);
    expect((await call<{ avatar: { settlementId: string } }>('GET', '/api/avatar')).body.avatar?.settlementId).toBe('settlement-455');
    await call('POST', `/api/worlds/${islandsId}/open`);
    expect((await call<{ gameTime: number }>('GET', '/api/clock')).body.gameTime).toBe(7);
  });

  it('tells every viewer which world is open, and closes the old world\'s streams when it changes', async () => {
    await call('POST', `/api/worlds/${islandsId}/open`);
    const heard: SessionEvent[] = [];
    let waiting: (() => void) | undefined;
    const session = await app.injectWS('/api/session/stream', {}, {
      onInit(ws) {
        ws.on('message', (data: Buffer) => {
          heard.push(JSON.parse(data.toString()) as SessionEvent);
          waiting?.();
        });
      },
    });
    const next = () => new Promise<void>((resolve) => (waiting = resolve));
    if (heard.length === 0) await next();
    expect(heard[0]).toEqual({ worldId: islandsId, name: 'Islands', library: true });
    const clock = await app.injectWS('/api/clock/stream');
    const closed = new Promise<number>((resolve) => clock.on('close', (code: number) => resolve(code)));
    const wait = next();
    await call('POST', `/api/worlds/${lomiaId}/open`);
    await wait;
    expect(heard[1]).toEqual({ worldId: lomiaId, name: 'Lomia', library: true });
    expect(await closed).toBe(WORLD_CLOSED);
    session.terminate();
  });

  it('refuses to delete the open world, and moves another to the trash and back', async () => {
    await call('POST', `/api/worlds/${lomiaId}/open`);
    const refused = await call<{ error: string }>('DELETE', `/api/worlds/${lomiaId}`);
    expect([refused.status, refused.body.error]).toEqual([409, `${lomiaId} is open; open another world, or close it, before deleting it`]);
    const after = await call<WorldList>('DELETE', `/api/worlds/${islandsId}`);
    expect(after.body.worlds.map((item) => item.id)).toEqual([lomiaId]);
    expect((await call<WorldList>('GET', '/api/trash')).body.worlds.map((item) => item.id)).toEqual([islandsId]);
    expect((await call<WorldListItem>('POST', `/api/trash/${islandsId}/restore`)).body).toMatchObject({ id: islandsId, name: 'Islands' });
    expect((await call<WorldList>('GET', '/api/trash')).body.worlds).toEqual([]);
  });

  it('copies the open world through its open file', async () => {
    await call('POST', `/api/worlds/${lomiaId}/open`);
    await call('POST', '/api/clock/time', { gameTime: 999 });
    const { body } = await call<WorldListItem>('POST', `/api/worlds/${lomiaId}/copy`);
    expect(body).toMatchObject({ name: 'Lomia', settlements: 682 });
    const copy = new WorldStore(library.pathOf(body.id));
    expect(copy.loadClock()?.gameTime).toBe(999);
    copy.close();
    await call('DELETE', `/api/worlds/${body.id}`);
    expect((await call<WorldList>('DELETE', `/api/trash/${body.id}`)).body.worlds).toEqual([]);
  });

  it('imports an AFMG export posted to it as a new world, and refuses what is not one', async () => {
    const { status, body } = await call<{ world: WorldListItem; report: ImportResult['report'] }>('POST', '/api/worlds/import', loadLomia());
    expect(status).toBe(200);
    expect(body.world).toMatchObject({ name: 'Lomia', settlements: 682, origin: { kind: 'imported', file: 'an upload' } });
    expect(body.report.counts.settlements).toBe(682);
    const refused = await call<{ error: string }>('POST', '/api/worlds/import', { hello: 'world' });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/^the file is not an AFMG export the importer can read: /);
  });

  it('closes the open world', async () => {
    await call('POST', `/api/worlds/${lomiaId}/open`);
    expect((await call<SessionEvent>('POST', '/api/worlds/close')).body.worldId).toBeNull();
    expect((await call<{ error: string }>('GET', '/api/world')).status).toBe(409);
  });

  it('answers 404 for a world it does not hold', async () => {
    const { status, body } = await call<{ error: string }>('POST', '/api/worlds/world-99/open');
    expect([status, body.error]).toEqual([404, 'the library holds no world "world-99"']);
  });
});

describe('a server serving one file', () => {
  it('serves its world and answers 409 to the library', async () => {
    const app = buildApp(lomia.world, lomia.report, pack);
    expect((await app.inject({ url: '/api/world' })).json().info.name).toBe('Lomia');
    for (const [method, url] of [['GET', '/api/worlds'], ['POST', '/api/worlds/world-1/open'], ['GET', '/api/trash'], ['DELETE', '/api/worlds/world-1']] as const) {
      const response = await app.inject({ method, url });
      expect([url, response.statusCode]).toEqual([url, 409]);
      expect(response.json().error).toMatch(/serves one world file \(WORLDSIM_DB\), not a library/);
    }
    expect((await app.inject({ url: '/api/session' })).json()).toEqual({ worldId: null, name: 'Lomia', library: false });
    await app.close();
  });
});

describe('the built client', () => {
  it('is served at / beside the API when given', async () => {
    const client = join(root, 'client');
    mkdirSync(join(client, 'assets'), { recursive: true });
    writeFileSync(join(client, 'index.html'), '<!doctype html><title>World Sim</title>');
    writeFileSync(join(client, 'assets', 'app.js'), 'export {};');
    const app = buildServer(WorldHost.ofLibrary(newLibrary(), pack), pack, { client });
    const page = await app.inject({ url: '/' });
    expect([page.statusCode, page.headers['content-type'], page.body]).toEqual([200, 'text/html; charset=utf-8', '<!doctype html><title>World Sim</title>']);
    expect((await app.inject({ url: '/assets/app.js' })).headers['content-type']).toMatch(/^(application|text)\/javascript/);
    expect((await app.inject({ url: '/api/worlds' })).json()).toEqual({ worlds: [], openId: null });
    const missing = await app.inject({ url: '/api/nothing' });
    expect([missing.statusCode, missing.json()]).toEqual([404, { error: 'nothing is served at GET /api/nothing' }]);
    await app.close();
  });
});
