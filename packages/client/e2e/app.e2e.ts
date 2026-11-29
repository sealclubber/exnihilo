/**
 * Phase 7B: the app in a browser, against a server over a library of worlds.
 *
 * Step 4: the world screen is the world view of before, mounted by React. Mounting and unmounting it leaves no
 * stream, timer, window listener or size observer behind.
 *
 * Run with `npm run test:viewer`. It needs a browser: `npx playwright install chromium`.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { type Browser, type Page, chromium } from 'playwright';
import { type ViteDevServer, createServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { World } from '@worldsim/core';
import { makeWorld } from '@worldsim/worldgen';
import { medievalPack } from '../../core/test/pack.ts';
import { buildServer } from '../../server/src/app.ts';
import { WorldHost } from '../../server/src/host.ts';
import { WorldLibrary } from '../../server/src/library.ts';

let folder: string;
let library: WorldLibrary;
let host: WorldHost;
let world: World;
let worldId: string;
let app: FastifyInstance;
let api: string;
let vite: ViteDevServer;
let viewer: string;
/**
 * The smallest settlement whose city can be made: AFMG 1.159 gives some settlements specialty tags the pack does
 * not list yet (such as "tack"), and their cities refuse to be made until the pack lists them.
 */
let town: World['settlements'][number];
let browser: Browser;
let page: Page;
const errors: string[] = [];

/**
 * Put in the page before its own scripts: counts the streams, timers, window listeners and size observers alive,
 * so that what a screen leaves behind can be seen.
 */
const COUNT_WHAT_IS_ALIVE = () => {
  const live = { sockets: new Set<WebSocket>(), intervals: new Set<number>(), listeners: new Map<string, Set<unknown>>(), observers: new Set<ResizeObserver>() };
  (window as unknown as { live: typeof live }).live = live;
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...args: ConstructorParameters<typeof WebSocket>) {
      super(...args);
      live.sockets.add(this);
      this.addEventListener('close', () => live.sockets.delete(this));
    }
    override close(...args: Parameters<WebSocket['close']>) {
      live.sockets.delete(this);
      super.close(...args);
    }
  } as typeof WebSocket;
  const setInterval = window.setInterval.bind(window);
  const clearInterval = window.clearInterval.bind(window);
  window.setInterval = ((handler: TimerHandler, timeout?: number, ...rest: unknown[]) => {
    const id = setInterval(handler, timeout, ...rest);
    live.intervals.add(id);
    return id;
  }) as typeof window.setInterval;
  window.clearInterval = ((id?: number) => {
    if (id !== undefined) live.intervals.delete(id);
    clearInterval(id);
  }) as typeof window.clearInterval;
  const add = window.addEventListener.bind(window);
  const remove = window.removeEventListener.bind(window);
  window.addEventListener = ((type: string, listener: unknown, options?: unknown) => {
    if (!live.listeners.has(type)) live.listeners.set(type, new Set());
    live.listeners.get(type)!.add(listener);
    add(type, listener as EventListener, options as AddEventListenerOptions);
  }) as typeof window.addEventListener;
  window.removeEventListener = ((type: string, listener: unknown, options?: unknown) => {
    live.listeners.get(type)?.delete(listener);
    remove(type, listener as EventListener, options as EventListenerOptions);
  }) as typeof window.removeEventListener;
  const Observer = window.ResizeObserver;
  window.ResizeObserver = class extends Observer {
    override observe(...args: Parameters<ResizeObserver['observe']>) {
      live.observers.add(this);
      super.observe(...args);
    }
    override disconnect() {
      live.observers.delete(this);
      super.disconnect();
    }
  };
};

/** What is alive in the page now. */
const alive = () =>
  page.evaluate(() => {
    const live = (window as unknown as { live: { sockets: Set<WebSocket>; intervals: Set<number>; listeners: Map<string, Set<unknown>>; observers: Set<unknown> } }).live;
    return {
      // The server's streams; Vite's own socket, for reloading on edits, is not the app's.
      sockets: [...live.sockets].map((socket) => new URL(socket.url).pathname).filter((path) => path.startsWith('/api/')).sort(),
      intervals: live.intervals.size,
      listeners: Object.fromEntries([...live.listeners].map(([type, set]) => [type, set.size]).filter(([, size]) => size !== 0)),
      observers: live.observers.size,
    };
  });

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), 'worldsim-app-'));
  const made = await makeWorld({ seed: '5005', template: 'archipelago', points: 5_000, name: 'Islands' });
  world = made.world;
  library = new WorldLibrary(join(folder, 'library'));
  worldId = library.create(made.world, made.report, { kind: 'generated', options: made.options });
  const pack = medievalPack();
  const listed = new Set(Object.keys(pack.specialties.tags));
  town = [...world.settlements].sort((a, b) => a.population - b.population).find((brief) => brief.specialtyTags.every((tag) => listed.has(tag)))!;
  host = WorldHost.ofLibrary(library, pack);
  host.open(worldId);
  app = buildServer(host, pack);
  api = await app.listen({ host: '127.0.0.1', port: 0 });
  vite = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'silent', server: { host: '127.0.0.1', port: 0, strictPort: false } });
  await vite.listen();
  viewer = vite.resolvedUrls!.local[0]!.replace(/\/$/, '');
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.addInitScript(COUNT_WHAT_IS_ALIVE);
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
});

afterAll(async () => {
  await browser?.close();
  await vite?.close();
  await app?.close();
  host?.shutDown();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const at = (hash: string) => `${viewer}/?api=${encodeURIComponent(api)}${hash}`;
const worldShown = () => page.waitForFunction(() => /settlements/.test(document.querySelector('#status')?.textContent ?? ''), null, { timeout: 60_000 });

describe('the world screen', () => {
  it('shows the open world at #/world, and at the addresses of before the app', async () => {
    await page.goto(at('#/world'));
    await worldShown();
    expect(await page.locator('#world-name').textContent()).toBe('Islands');
    await page.goto(at(`#${town.id}`));
    await page.waitForFunction((id) => location.hash === `#/world/${id}`, town.id, { timeout: 10_000 });
    await page.waitForFunction(() => (document.querySelector('#panel h2')?.textContent ?? '') !== '', null, { timeout: 30_000 });
    expect(await page.locator('#panel h2').textContent()).toBe(town.name);
    expect(errors).toEqual([]);
  });

  it('leaves nothing alive when it is left, however many times it is opened', async () => {
    await page.goto(at('#/'));
    await page.waitForSelector('nav.app-bar');
    const before = await alive();
    // Only the stream that says which world is open.
    expect(before.sockets).toEqual(['/api/session/stream']);
    for (let time = 0; time < 10; time++) {
      await page.evaluate((id) => (location.hash = `#/world/${id}/city`), town.id);
      // The town is open, its people walking, with the clock's and the avatar's streams.
      await page.waitForFunction(() => /walking/.test(document.querySelector('#inspector .street-count')?.textContent ?? ''), null, { timeout: 60_000 });
      // ... and the clock's and the avatar's streams beside the session's.
      await page.waitForFunction(() => [...(window as unknown as { live: { sockets: Set<WebSocket> } }).live.sockets].filter((socket) => socket.url.includes('/api/')).length >= 3, null, { timeout: 10_000 });
      await page.evaluate(() => (location.hash = '#/'));
      await page.waitForFunction(() => document.querySelector('.world-view') === null, null, { timeout: 10_000 });
    }
    expect(await alive()).toEqual(before);
    expect(errors).toEqual([]);
  });
});
