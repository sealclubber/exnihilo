/**
 * Phase 7B, step 3: drafts. A world is made from options in a worker thread of its own, one draft at a time, and is
 * held in memory until it is kept into the library or discarded. Options are refused by name before any worker
 * starts, a worker that fails says why, and the server answers other requests while a draft is being made.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type DraftStatus, type DraftSummary, type HistoryFrame, type MapGeometry, type SessionEvent, type WorldList, type WorldOptionsForm, type WorldSummary, importAfmg } from '@worldsim/core';
import { loadLomia } from '../../core/test/fixture.ts';
import { medievalPack } from '../../core/test/pack.ts';
import { buildApp, buildServer } from '../src/app.ts';
import { WorldHost } from '../src/host.ts';
import { WorldLibrary } from '../src/library.ts';

const pack = medievalPack();
let root: string;
let app: FastifyInstance;
let host: WorldHost;
type Answer<T> = { status: number; body: T };
let call: <T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown) => Promise<Answer<T>>;

const caller = (on: FastifyInstance) => async <T>(method: 'GET' | 'POST' | 'DELETE', url: string, payload?: unknown): Promise<Answer<T>> => {
  const response = await on.inject({ method, url, ...(payload !== undefined && { payload: payload as object }) });
  return { status: response.statusCode, body: response.json() as T };
};

/** Waits for the current draft to be ready or failed. */
async function settled(on = call): Promise<DraftStatus> {
  for (let tries = 0; tries < 1_200; tries++) {
    const { body } = await on<DraftStatus>('GET', '/api/drafts/current');
    if (body.state === 'ready' || body.state === 'failed') return body;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('the draft did not settle within a minute');
}

/** Waits until the drafts' workers have all ended. */
async function workersEnded(drafts = draftsOf(app)): Promise<number> {
  for (let tries = 0; tries < 200 && drafts.workersRunning() > 0; tries++) await new Promise((resolve) => setTimeout(resolve, 25));
  return drafts.workersRunning();
}
const draftsOf = (on: FastifyInstance) => (on as unknown as { drafts: { workersRunning(): number } }).drafts;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'worldsim-drafts-'));
  const library = new WorldLibrary(join(root, 'library'));
  host = WorldHost.ofLibrary(library, pack);
  app = buildServer(host, pack);
  call = caller(app);
  // The form is read once, from a worker of its own.
  await call('GET', '/api/worldgen/options');
});
afterAll(async () => {
  await app.close();
  rmSync(root, { recursive: true, force: true });
});

describe('the new-world form', () => {
  it('offers the templates, ranges, usual size and sizes', async () => {
    const { status, body } = await call<WorldOptionsForm>('GET', '/api/worldgen/options');
    expect(status).toBe(200);
    expect(body.templates).toHaveLength(14);
    expect(body.templates[0]).toEqual({ id: 'volcano', name: 'Volcano' });
    expect(body.ranges.points).toEqual({ min: 1_000, max: 100_000 });
    expect(body.defaults).toEqual({ width: 1280, height: 800, points: 10_000 });
  });
});

describe('a draft', () => {
  it('goes from generating to ready, is kept into the library under its name, and opens', async () => {
    const started = await call<DraftStatus>('POST', '/api/drafts', { seed: '2024', template: 'atoll', points: 2_000 });
    expect(started.status).toBe(202);
    expect(started.body).toMatchObject({ draftId: expect.stringMatching(/^draft-\d+$/), state: 'generating' });
    const { draftId } = started.body;
    // Not ready yet: its map and summary are refused.
    const early = await call<{ error: string }>('GET', `/api/drafts/${draftId}/map`);
    if (early.status !== 200) expect([early.status, early.body.error]).toEqual([409, `${draftId} is generating, not ready`]);
    const done = await settled();
    expect(done).toMatchObject({ draftId, state: 'ready' });
    expect(done.seconds).toBeGreaterThan(0);
    const summary = (await call<DraftSummary>('GET', `/api/drafts/${draftId}/summary`)).body;
    expect(summary.options).toMatchObject({ seed: '2024', template: 'atoll', points: 2_000 });
    expect(summary.counts.settlements).toBeGreaterThan(0);
    const map = (await call<MapGeometry>('GET', `/api/drafts/${draftId}/map`)).body;
    expect(map.cells.length).toBe(summary.counts.cells);
    expect(map.settlements.length).toBe(summary.counts.settlements);
    expect(await workersEnded()).toBe(0);

    const kept = await call<{ worldId: string }>('POST', `/api/drafts/${draftId}/keep`, { name: 'Coral' });
    expect(kept.status).toBe(200);
    const list = (await call<WorldList>('GET', '/api/worlds')).body;
    expect(list.openId).toBe(kept.body.worldId);
    expect(list.worlds.find((item) => item.id === kept.body.worldId)).toMatchObject({ name: 'Coral', origin: { kind: 'generated', options: { ...summary.options, name: 'Coral' } } });
    expect((await call<WorldSummary>('GET', '/api/world')).body.info.name).toBe('Coral');
    expect((await call<SessionEvent>('GET', '/api/session')).body).toMatchObject({ worldId: kept.body.worldId, name: 'Coral' });
    expect((await call<DraftStatus | null>('GET', '/api/drafts/current')).body).toBeNull();
  });

  it('is kept without opening when asked', async () => {
    const before = (await call<SessionEvent>('GET', '/api/session')).body.worldId;
    const { draftId } = (await call<DraftStatus>('POST', '/api/drafts', { seed: '7', template: 'volcano', points: 1_000 })).body;
    await settled();
    const { worldId } = (await call<{ worldId: string }>('POST', `/api/drafts/${draftId}/keep`, { open: false })).body;
    expect((await call<SessionEvent>('GET', '/api/session')).body.worldId).toBe(before);
    expect((await call<WorldList>('GET', '/api/worlds')).body.worlds.map((item) => item.id)).toContain(worldId);
  });

  it('is discarded by a second request, whose draft is made instead, and by asking', async () => {
    const first = (await call<DraftStatus>('POST', '/api/drafts', { seed: '1', template: 'continents', points: 20_000 })).body;
    const second = (await call<DraftStatus>('POST', '/api/drafts', { seed: '2', template: 'volcano', points: 1_000 })).body;
    expect(second.draftId).not.toBe(first.draftId);
    expect((await settled()).draftId).toBe(second.draftId);
    expect((await call<{ error: string }>('GET', `/api/drafts/${first.draftId}/summary`)).status).toBe(404);
    expect(await workersEnded()).toBe(0);
    expect((await call('DELETE', `/api/drafts/${second.draftId}`)).status).toBe(200);
    expect((await call<DraftStatus | null>('GET', '/api/drafts/current')).body).toBeNull();
  });

  it('refuses bad options by name before any worker starts', async () => {
    for (const [options, message] of [
      [{ points: 50 }, /^world options: points: /],
      [{ template: 'europe' }, /^world options: template must be one of volcano, /],
      [{ temperature: { equator: 'hot' } }, /^world options: temperature\.equator: /],
    ] as const) {
      const { status, body } = await call<{ error: string }>('POST', '/api/drafts', options);
      expect(status).toBe(400);
      expect(body.error).toMatch(message);
      expect(draftsOf(app).workersRunning()).toBe(0);
    }
  });

  it('answers other requests while a 20,000-point draft is being made', async () => {
    await call('POST', '/api/drafts', { seed: '3', template: 'continents', points: 20_000 });
    const asked = performance.now();
    const list = await call<WorldList>('GET', '/api/worlds');
    const took = performance.now() - asked;
    expect(list.status).toBe(200);
    // Answered while the draft was still being made, and quickly.
    expect((await call<DraftStatus>('GET', '/api/drafts/current')).body.state).toBe('generating');
    expect(took).toBeLessThan(500);
    expect((await settled()).state).toBe('ready');
    expect(await workersEnded()).toBe(0);
  });

  it('says why when its worker fails', async () => {
    const other = buildServer(WorldHost.ofLibrary(new WorldLibrary(join(root, 'failing')), pack), pack, { drafts: { worker: new URL('./workers/throwing-worker.ts', import.meta.url) } });
    const on = caller(other);
    await on('POST', '/api/drafts', { seed: '4' });
    const failed = await settled(on);
    expect(failed).toMatchObject({ state: 'failed', error: 'the terrain could not be made: this worker always throws' });
    expect((await on<{ error: string }>('GET', `/api/drafts/${failed.draftId}/summary`)).body.error).toBe(`${failed.draftId} is failed, not ready`);
    await other.close();
  });

  it('cannot be made on a server serving one file', async () => {
    const lomia = importAfmg(loadLomia());
    const single = buildApp(lomia.world, lomia.report, pack);
    const response = await single.inject({ method: 'POST', url: '/api/drafts', payload: {} });
    expect(response.statusCode).toBe(409);
    await single.close();
  });
});

/** Phase H1, step 6: a draft made with a run-to year, its preview, and the year slider's endpoints. */
describe('a draft with a run-to year', () => {
  it("offers the pack's peoples and the two presets in the form", async () => {
    const form = (await call<WorldOptionsForm>('GET', '/api/worldgen/options')).body;
    expect(form.history).toEqual({
      peoples: [
        { id: 'human', name: 'Human' },
        { id: 'orc', name: 'Orc' },
        { id: 'dwarf', name: 'Dwarf' },
        { id: 'gnome', name: 'Gnome' },
        { id: 'elf', name: 'Elf' },
        { id: 'drow', name: 'Drow' },
      ],
      presets: [300, 1_000],
    });
  });

  it('refuses a people the pack does not have, and peoples without a year, before any worker starts', async () => {
    for (const [options, message] of [
      [{ runTo: 100, peoples: { giant: 2 } }, /^world options: peoples: "giant" is not one of the pack's peoples/],
      [{ peoples: { human: 2 } }, /^world options: peoples: give a run-to year too/],
    ] as const) {
      const { status, body } = await call<{ error: string }>('POST', '/api/drafts', options);
      expect([status, body.error]).toEqual([400, expect.stringMatching(message)]);
      expect(draftsOf(app).workersRunning()).toBe(0);
    }
  });

  it('previews what history came to, and once kept serves the world as it stood in any year', async () => {
    await call<DraftStatus>('POST', '/api/drafts', { seed: '77', template: 'continents', points: 5_000, runTo: 200, peoples: { human: 2, elf: 1 } });
    const done = await settled();
    expect(done.state).toBe('ready');
    const summary = (await call<DraftSummary>('GET', `/api/drafts/${done.draftId}/summary`)).body;
    expect(summary.options).toMatchObject({ runTo: 200, peoples: { human: 2, elf: 1 } });
    const preview = summary.history!;
    expect(preview).toMatchObject({ runTo: 200, states: 3, towns: summary.counts.settlements });
    expect(preview.peoples.map((people) => [people.id, people.cultures])).toEqual([
      ['human', 2],
      ['elf', 1],
    ]);
    expect(preview.peoples.reduce((sum, people) => sum + people.towns, 0)).toBe(preview.towns);
    expect(preview.claimed).toBeGreaterThan(0);

    await call('POST', `/api/drafts/${done.draftId}/keep`, { name: 'Storied' });
    const overview = (await call<{ runTo: number; years: number[] }>('GET', '/api/history')).body;
    expect(overview).toEqual({ runTo: 200, years: Array.from({ length: 21 }, (_, index) => index * 10) });
    const map = (await call<MapGeometry>('GET', '/api/map')).body;
    // At its last year the slider shows the world as it is.
    const last = (await call<HistoryFrame>('GET', '/api/history/200')).body;
    expect(last.cellStates.map((state, index) => (map.cells[index]!.isLand && state > 0 ? `state-${state}` : undefined))).toEqual(
      map.cells.map((cell) => (cell.isLand && cell.stateId !== 'state-0' ? cell.stateId : undefined)),
    );
    expect(last.settlements.map((item) => item.id)).toEqual(map.settlements.map((item) => item.id));
    // A year between snapshots shows the one before it, with fewer towns and less land than at the end.
    const early = (await call<HistoryFrame>('GET', '/api/history/45')).body;
    expect([early.asked, early.year]).toEqual([45, 40]);
    expect(early.settlements.length).toBeLessThanOrEqual(last.settlements.length);
    expect(early.cellStates.filter((state) => state > 0).length).toBeLessThan(last.cellStates.filter((state) => state > 0).length);
    expect((await call<{ error: string }>('GET', '/api/history/soon')).status).toBe(400);
  });

  it('says a world made without one has no history', async () => {
    const lomia = importAfmg(loadLomia());
    const single = buildApp(lomia.world, lomia.report, pack);
    const response = await single.inject({ method: 'GET', url: '/api/history/10' });
    expect([response.statusCode, response.json().error]).toEqual([404, 'this world has no history: it was made without a run-to year']);
    await single.close();
  });
});
