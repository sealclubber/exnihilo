/**
 * Phase 7B: the app in a browser, against a server over a library of worlds.
 *
 * Step 4: the world screen is the world view of before, mounted by React. Mounting and unmounting it leaves no
 * stream, timer, window listener or size observer behind.
 * Step 6: the library, the trash and the edit screen.
 * Step 7: a new world, from the form to its towns.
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
import { handMade } from '../../core/test/hand-made.ts';
import { medievalPack } from '../../core/test/pack.ts';
import { buildServer } from '../../server/src/app.ts';
import { WorldHost } from '../../server/src/host.ts';
import { WorldLibrary } from '../../server/src/library.ts';
import { WorldStore } from '../../server/src/storage.ts';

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
 * The smallest settlement whose city can be made: AFMG gives some settlements specialty tags the pack does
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

const LOMIA_FILE = fileURLToPath(new URL('../../../fixtures/afmg/lomia.json', import.meta.url));
const row = (id: string, on = page) => on.locator(`tr[data-world="${id}"]`);
const notice = (text: string | RegExp) => page.locator('.notice', { hasText: text });

describe('the library', () => {
  it('lists the worlds, the open one marked, with where each came from', async () => {
    await page.goto(at('#/'));
    await row(worldId).waitFor();
    await expect.poll(() => row(worldId).locator('.badge').textContent()).toBe('open');
    expect(await row(worldId).locator('td').nth(1).textContent()).toBe('Archipelago · seed 5005 · 5,000 points');
    expect(await row(worldId).locator('td').nth(2).textContent()).toBe(world.settlements.length.toLocaleString('en-US'));
    expect(await row(worldId).getByRole('button', { name: 'Delete' }).isDisabled()).toBe(true);
  });

  it('imports an AFMG export as a new world, and renames it in place', async () => {
    await page.locator('input[type=file]').setInputFiles(LOMIA_FILE);
    await notice(/Imported Lomia as world-2/).waitFor({ timeout: 60_000 });
    await row('world-2').waitFor();
    expect(await row('world-2').locator('td').nth(1).textContent()).toBe('imported from an upload');
    await row('world-2').getByRole('button', { name: 'Lomia' }).click();
    const input = row('world-2').getByRole('textbox');
    await input.fill('Lomia Prime');
    await input.press('Enter');
    await expect.poll(() => row('world-2').locator('td.name button').textContent()).toBe('Lomia Prime');
  });

  it('copies a world, deletes the copy to the trash, and undoes the delete', async () => {
    await row('world-2').getByRole('button', { name: 'Copy' }).click();
    await row('world-3').waitFor();
    expect(await row('world-3').locator('td.name button').textContent()).toBe('Lomia Prime');
    await row('world-3').getByRole('button', { name: 'Delete' }).click();
    await notice(/Moved Lomia Prime to the trash/).waitFor();
    await row('world-3').waitFor({ state: 'detached' });
    expect(await page.locator('a.trash-link').textContent()).toBe('Trash (1)');
    await notice(/Moved Lomia Prime to the trash/).getByRole('button', { name: 'Undo' }).click();
    await row('world-3').waitFor();
  });

  it('restores a world from the trash, and deletes one for good after asking', async () => {
    await row('world-3').getByRole('button', { name: 'Delete' }).click();
    await row('world-3').waitFor({ state: 'detached' });
    await page.locator('a.trash-link').click();
    await row('world-3').waitFor();
    await row('world-3').getByRole('button', { name: 'Restore' }).click();
    await notice(/Restored Lomia Prime/).waitFor();
    await row('world-3').waitFor({ state: 'detached' });
    await page.goto(at('#/'));
    await row('world-3').getByRole('button', { name: 'Delete' }).click();
    await row('world-3').waitFor({ state: 'detached' });
    await page.goto(at('#/trash'));
    await row('world-3').waitFor();
    // Asked first, naming the world; declined, nothing goes.
    const asked: string[] = [];
    const answer = (accept: boolean) => page.once('dialog', (dialog) => void (asked.push(dialog.message()), accept ? dialog.accept() : dialog.dismiss()));
    answer(false);
    await row('world-3').getByRole('button', { name: 'Delete for good' }).click();
    expect(asked[0]).toBe('Delete “Lomia Prime” (world-3) for good? This cannot be undone.');
    expect(await row('world-3').count()).toBe(1);
    answer(true);
    await row('world-3').getByRole('button', { name: 'Delete for good' }).click();
    await row('world-3').waitFor({ state: 'detached' });
    expect(library.has('world-3', { trash: true })).toBe(false);
    expect(await page.locator('p.empty').textContent()).toBe('The trash is empty.');
  });
});

describe('editing a world', () => {
  it('renames a settlement, which the world map then shows, and lists the edit in its history', async () => {
    await page.goto(at('#/worlds/world-2/edit'));
    await page.getByRole('searchbox', { name: 'Search names' }).fill('Badanos');
    const name = page.getByRole('textbox', { name: 'Name of settlement-641' });
    await name.fill('Badanos Nova');
    await name.press('Enter');
    await page.locator('ol.history li', { hasText: 'Renamed settlement-641 to “Badanos Nova”' }).waitFor();
    expect(await page.locator('ol.history li').allTextContents()).toEqual([expect.stringContaining('Renamed settlement-641 to “Badanos Nova”'), expect.stringContaining('Set the world\'s name to “Lomia Prime”')]);
    // Open it, and look at Badanos on its map.
    await page.goto(at('#/'));
    await row('world-2').getByRole('button', { name: 'Open' }).click();
    await worldShown();
    expect(await page.locator('#world-name').textContent()).toBe('Lomia Prime');
    await page.evaluate(() => (location.hash = '#/world/settlement-641'));
    await page.waitForFunction(() => document.querySelector('#panel h2')?.textContent === 'Badanos Nova', null, { timeout: 30_000 });
  });

  it('puts a town made by hand in place of a settlement, from its file', async () => {
    const source = library.openStore('world-2');
    const town = handMade(source.loadWorld().settlements.find((brief) => brief.id === 'settlement-455')!, medievalPack());
    source.close();
    await page.goto(at('#/worlds/world-2/edit'));
    const form = page.getByRole('region', { name: 'Place a town' });
    await form.getByLabel('Town file').setInputFiles({ name: 'sandhaven.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await form.getByText('sandhaven.json is not a city exported for exnihilo').waitFor();
    await form.getByLabel('Town file').setInputFiles({ name: 'sandhaven.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(town)) });
    await form.getByLabel('Settlement to replace').fill('settlement-455');
    await form.getByRole('button', { name: /^Put Sandhaven in place of/ }).click();
    await page.locator('ol.history li', { hasText: /Put Sandhaven \(\d+ people\) at settlement-455/ }).waitFor();
    await page.evaluate(() => (location.hash = '#/world/settlement-455'));
    await page.waitForFunction(() => document.querySelector('#panel h2')?.textContent === 'Sandhaven', null, { timeout: 30_000 });
  });

  it('sends an edit of the open world to the world screen at once', async () => {
    await page.goto(at('#/world'));
    await worldShown();
    await fetch(`${api}/api/worlds/world-2/edits`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'world-info', name: 'Lomia, Edited Elsewhere' }) });
    await page.waitForFunction(() => document.querySelector('#world-name')?.textContent === 'Lomia, Edited Elsewhere', null, { timeout: 30_000 });
    expect(errors).toEqual([]);
  });
});

describe('a new world', () => {
  it('refuses an option by name, before anything is made', async () => {
    await page.goto(at('#/new'));
    await page.getByRole('textbox', { name: 'States' }).fill('many');
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.locator('form.world-options .error', { hasText: /^world options: states: / }).waitFor();
    await page.getByRole('button', { name: 'States: back to random' }).click();
    expect(await page.getByRole('textbox', { name: 'States' }).inputValue()).toBe('');
    // The browser reports the refusal it was meant to get.
    expect(errors).toEqual(['Failed to load resource: the server responded with a status of 400 (Bad Request)']);
    errors.length = 0;
  });

  it('is generated from the form, previewed, pinned, kept under a name, opened, and its towns entered', async () => {
    await page.goto(at('#/new'));
    await page.getByRole('textbox', { name: 'Seed' }).fill('2024');
    await page.getByRole('combobox', { name: 'Heightmap' }).selectOption('atoll');
    await page.getByRole('combobox', { name: 'Size' }).selectOption('5000');
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.locator('.map-preview canvas').waitFor({ timeout: 60_000 });
    expect(await page.locator('.draft-counts').textContent()).toMatch(/^Made in \d+\.\d s: [\d,]+ cells, [\d,]+ rivers, [\d,]+ settlements, [\d,]+ states/);
    expect(await page.locator('table.resolved tr', { hasText: 'Seed' }).locator('td').first().textContent()).toBe('2024');
    expect(await page.locator('table.resolved tr', { hasText: 'Heightmap' }).locator('td').first().textContent()).toBe('Atoll');
    // A rolled value pinned goes into the form.
    const rainfall = (await page.locator('table.resolved tr', { hasText: 'Rainfall' }).locator('td').first().textContent())!.replace('%', '');
    await page.getByRole('button', { name: 'Pin Rainfall' }).click();
    expect(await page.getByRole('textbox', { name: 'Rainfall (%)' }).inputValue()).toBe(rainfall);
    // Leaving and coming back finds the draft still there.
    await page.goto(at('#/'));
    await page.goto(at('#/new'));
    await page.locator('.map-preview canvas').waitFor({ timeout: 30_000 });
    await page.getByRole('textbox', { name: 'Name to keep it under' }).fill('Coral Sea');
    await page.getByRole('button', { name: 'Keep' }).click();
    await worldShown();
    expect(await page.locator('#world-name').textContent()).toBe('Coral Sea');
    expect(await page.evaluate(() => location.hash)).toBe('#/world');
    // Its largest town whose city can be made, with its people walking.
    const kept = library.list().find((item) => item.name === 'Coral Sea')!;
    expect(kept.origin).toMatchObject({ kind: 'generated', options: { seed: '2024', template: 'atoll', points: 5_000, name: 'Coral Sea' } });
    const store = new WorldStore(library.pathOf(kept.id));
    const made = store.loadWorld();
    store.close();
    const listed = new Set(Object.keys(medievalPack().specialties.tags));
    const largest = [...made.settlements].sort((a, b) => b.population - a.population).find((brief) => brief.specialtyTags.every((tag) => listed.has(tag)))!;
    await page.evaluate((id) => (location.hash = `#/world/${id}/city`), largest.id);
    await page.waitForFunction(() => /walking/.test(document.querySelector('#inspector .street-count')?.textContent ?? ''), null, { timeout: 90_000 });
    expect(errors).toEqual([]);
  });
});

/** Phase H1, step 6: a world made with a run-to year, its preview, and the year slider on its map. */
describe('a new world with a history', () => {
  it('is made to a year with two peoples, previewed, kept, and its history played on the map', async () => {
    await page.goto(at('#/new'));
    await page.getByRole('textbox', { name: 'Seed' }).fill('1127');
    await page.getByRole('combobox', { name: 'Heightmap' }).selectOption('continents');
    await page.getByRole('combobox', { name: 'Size' }).selectOption('5000');
    await page.getByRole('button', { name: 'Run to year 300' }).click();
    expect(await page.getByRole('textbox', { name: 'Run to year' }).inputValue()).toBe('300');
    await page.getByRole('textbox', { name: 'Human cultures' }).fill('3');
    await page.getByRole('textbox', { name: 'Elf cultures' }).fill('2');
    await page.getByRole('button', { name: 'Generate' }).click();
    await page.locator('.history-summary').waitFor({ timeout: 60_000 });
    expect(await page.locator('.history-summary p').textContent()).toMatch(/^History to year 300: [\d,]+ towns in 5 states, \d+\.\d% of habitable land claimed\. Largest town: .+, [\d,]+ people\.$/);
    expect(await page.locator('.history-summary tbody th').allTextContents()).toEqual(['Human', 'Elf']);
    expect(await page.locator('table.resolved tr', { hasText: 'Cultures by people' }).locator('td').first().textContent()).toBe('Human 3, Elf 2');
    await page.getByRole('textbox', { name: 'Name to keep it under' }).fill('Storied Lands');
    await page.getByRole('button', { name: 'Keep' }).click();
    await worldShown();
    const label = page.locator('#history-label');
    await label.waitFor();
    expect(await label.textContent()).toBe('Year 300, as it is');
    // A year between snapshots shows the one before it, worked out by the server.
    await page.locator('#history-year').evaluate((input: HTMLInputElement) => {
      input.value = '125';
      input.dispatchEvent(new Event('input'));
    });
    expect(await label.textContent()).toBe('Year 120');
    // Played from the start, it comes back to the world as it is.
    await page.locator('#history-year').evaluate((input: HTMLInputElement) => {
      input.value = '0';
      input.dispatchEvent(new Event('input'));
    });
    await page.getByRole('button', { name: 'Play the history' }).click();
    await page.waitForFunction(() => document.querySelector('#history-label')?.textContent === 'Year 300, as it is', null, { timeout: 30_000 });
    expect(await page.getByRole('button', { name: 'Play the history' }).textContent()).toBe('Play');
    expect(errors).toEqual([]);
  });
});
