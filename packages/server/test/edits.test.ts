/**
 * Phase 7B, step 5: edits through the API. An edit applies to a world of the library, open or not, and is kept in its
 * log; a refused edit leaves the file as it was; an edit of the open world is served at once, the viewers are told,
 * and the clock and the avatar are untouched.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BuildingDetail, type ImportResult, type Layout, type SessionEvent, type SettlementBrief, type WorldEditLog, type WorldListItem, type WorldNames, type WorldSummary, importAfmg } from '@worldsim/core';
import { loadLomia } from '../../core/test/fixture.ts';
import { handMade } from '../../core/test/hand-made.ts';
import { medievalPack } from '../../core/test/pack.ts';
import { buildServer } from '../src/app.ts';
import { WorldHost } from '../src/host.ts';
import { WorldLibrary } from '../src/library.ts';
import { WorldStore } from '../src/storage.ts';

const pack = medievalPack();
let lomia: ImportResult;
let root: string;
let library: WorldLibrary;
let app: FastifyInstance;
let openId: string;
let closedId: string;
const call = async <T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => {
  const response = await app.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) });
  return { status: response.statusCode, body: response.json() as T };
};
const dumpOf = (id: string) => {
  const store = new WorldStore(library.pathOf(id));
  try {
    return store.dump();
  } finally {
    store.close();
  }
};

beforeAll(() => {
  lomia = importAfmg(loadLomia());
  root = mkdtempSync(join(tmpdir(), 'worldsim-edits-'));
  library = new WorldLibrary(join(root, 'library'));
  openId = library.create(lomia.world, lomia.report, { kind: 'imported', file: 'lomia.json' });
  closedId = library.create(lomia.world, lomia.report, { kind: 'imported', file: 'lomia.json' });
  const host = WorldHost.ofLibrary(library, pack);
  host.open(openId);
  app = buildServer(host, pack);
});
afterAll(async () => {
  await app.close();
  rmSync(root, { recursive: true, force: true });
});

describe('edits through the API', () => {
  it('edit a world that is not open, keep them in its log, and survive reopening the file', async () => {
    const { status, body } = await call<WorldListItem>('POST', `/api/worlds/${closedId}/edits`, [
      { kind: 'world-info', name: 'Lomia Reborn', currentYear: 900 },
      { kind: 'rename', entityId: 'settlement-641', name: 'New Badanos' },
    ]);
    expect(status).toBe(200);
    expect(body).toMatchObject({ id: closedId, name: 'Lomia Reborn' });
    const store = new WorldStore(library.pathOf(closedId));
    const world = store.loadWorld();
    store.close();
    expect(world.info).toMatchObject({ name: 'Lomia Reborn', currentYear: 900 });
    expect(world.settlements.find((brief) => brief.id === 'settlement-641')!.name).toBe('New Badanos');
    const log = (await call<WorldEditLog>('GET', `/api/worlds/${closedId}/edits`)).body;
    expect(log.total).toBe(2);
    expect(log.items.map((item) => [item.number, item.edit.kind])).toEqual([
      [2, 'rename'],
      [1, 'world-info'],
    ]);
    expect(log.items[0]!.at).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect((await call<WorldEditLog>('GET', `/api/worlds/${closedId}/edits?limit=1&offset=1`)).body.items.map((item) => item.number)).toEqual([1]);
  });

  it('refuse a bad edit, naming it, and leave the file as it was', async () => {
    const before = dumpOf(closedId);
    for (const edits of [
      { kind: 'rename', entityId: 'culture-1', name: 'X' },
      [{ kind: 'world-info', name: 'Fine' }, { kind: 'rename', entityId: 'settlement-99999', name: 'X' }],
      [],
    ]) {
      const { status, body } = await call<{ error: string }>('POST', `/api/worlds/${closedId}/edits`, edits);
      expect(status).toBe(400);
      expect(body.error).toMatch(/culture-1 cannot be renamed|edit 2 of 2: rename edit: the world has no settlement "settlement-99999"|needs at least one edit/);
    }
    expect(dumpOf(closedId)).toBe(before);
    expect((await call<{ error: string }>('POST', '/api/worlds/world-99/edits', { kind: 'world-info', name: 'X' })).status).toBe(404);
  });

  it('serve an edit of the open world at once, tell the viewers, and leave the clock and the avatar as they were', async () => {
    await call('POST', '/api/clock/time', { gameTime: 4_242 });
    const spawned = await call('POST', '/api/avatar/spawn', { settlementId: 'settlement-455', point: [0, 0] });
    expect(spawned.status).toBe(200);
    const avatarBefore = (await call<{ avatar: unknown }>('GET', '/api/avatar')).body;
    const heard: SessionEvent[] = [];
    let waiting: (() => void) | undefined;
    const stream = await app.injectWS('/api/session/stream', {}, {
      onInit(ws) {
        ws.on('message', (data: Buffer) => {
          heard.push(JSON.parse(data.toString()) as SessionEvent);
          waiting?.();
        });
      },
    });
    const next = () => new Promise<void>((resolve) => (waiting = resolve));
    if (heard.length === 0) await next();
    const wait = next();
    await call('POST', `/api/worlds/${openId}/edits`, [
      { kind: 'world-info', name: 'Lomia, Edited' },
      { kind: 'rename', entityId: 'settlement-455', name: 'Vereceldo Nova' },
    ]);
    await wait;
    expect(heard[1]).toEqual({ worldId: openId, name: 'Lomia, Edited', library: true, edited: true });
    expect((await call<WorldSummary>('GET', '/api/world')).body.info.name).toBe('Lomia, Edited');
    expect((await call<SettlementBrief>('GET', '/api/settlements/settlement-455')).body.name).toBe('Vereceldo Nova');
    // The city is made again from the new brief.
    expect((await call<{ settlementName: string }>('GET', '/api/settlements/settlement-455/city')).body.settlementName).toBe('Vereceldo Nova');
    expect((await call<{ gameTime: number }>('GET', '/api/clock')).body.gameTime).toBe(4_242);
    expect((await call<{ avatar: unknown }>('GET', '/api/avatar')).body).toEqual(avatarBefore);
    stream.terminate();
  });

  it('put a town made by hand in the open world, serve it as it is, and keep it in the file but not in the log', async () => {
    const town = handMade(lomia.world.settlements.find((brief) => brief.id === 'settlement-641')!, pack);
    const at = (settlementId: string, given: unknown = town) => call<WorldListItem & { error: string }>('POST', `/api/worlds/${openId}/edits`, { kind: 'place-town', settlementId, town: given });
    // Not under the avatar's feet, and not a town that breaks the rules.
    expect((await at('settlement-455')).body.error).toMatch(/the avatar is in settlement-455|cannot stand/);
    const broken = structuredClone(town);
    broken.city.people.pop();
    const refused = await at('settlement-641', broken);
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/Sandhaven breaks the rules of a town: there are \d+ people/);

    expect((await at('settlement-641')).status).toBe(200);
    expect((await call<SettlementBrief>('GET', '/api/settlements/settlement-641')).body.name).toBe('Sandhaven');
    const layout = (await call<Layout>('GET', '/api/settlements/settlement-641/layout')).body;
    expect(layout.lots.map((lot) => lot.polygon)).toEqual(town.layout.lots.map((lot) => lot.polygon));
    const named = town.places[0]!.buildingId!.replace('building-1-', 'building-641-');
    expect((await call<BuildingDetail>('GET', `/api/settlements/settlement-641/city/buildings/${named}`)).body).toMatchObject({ name: 'The Drowned Bell', building: { type: 'tavern' } });
    const { items } = (await call<WorldEditLog>('GET', `/api/worlds/${openId}/edits`)).body;
    expect(items[0]!.edit).toEqual({ kind: 'place-town', settlementId: 'settlement-641', name: 'Sandhaven', population: town.brief.population, notes: [] });
    // A copy of the world has the town too.
    const copy = (await call<WorldListItem>('POST', `/api/worlds/${openId}/copy`)).body.id;
    const store = new WorldStore(library.pathOf(copy));
    expect(store.loadTown('settlement-641')!.places[0]!.name).toBe('The Drowned Bell');
    expect(store.loadTown('settlement-455')).toBeUndefined();
    store.close();
  });

  it('list a world\'s details and what can be renamed in it', async () => {
    const { body } = await call<WorldNames>('GET', `/api/worlds/${closedId}/names`);
    expect(body.info).toEqual({ name: 'Lomia Reborn', currentYear: 900, eraName: lomia.world.info.eraName });
    expect(body.settlements).toHaveLength(682);
    expect(body.settlements.find((entry) => entry.id === 'settlement-641')).toEqual({ id: 'settlement-641', name: 'New Badanos' });
    expect(body.states.length).toBe(lomia.world.states.length);
    expect(body.provinces[0]).toHaveProperty('fullName');
  });

  it('name a copy through an edit of the copy', async () => {
    const { body } = await call<WorldListItem>('POST', `/api/worlds/${closedId}/copy`, { name: 'Lomia Copy' });
    expect(body.name).toBe('Lomia Copy');
    const log = (await call<WorldEditLog>('GET', `/api/worlds/${body.id}/edits`)).body;
    expect(log.items[0]!.edit).toEqual({ kind: 'world-info', name: 'Lomia Copy' });
    expect(log.total).toBe(3);
  });
});
