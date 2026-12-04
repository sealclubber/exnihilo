/**
 * The cost of perception, from `avatar.test.ts`: a nearby query in Badanos and in Pombal, measured against the
 * yardstick (`cost.ts`). Cost tests run on their own, one file at a time, after every other test (`npm test`).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { type Layout, type Point, createLife, createPathFinder, createRng, generateCity, generateLayout, startOfDay } from '../src/index.ts';
import { yardstick } from './cost.ts';
import { medievalPack, settlement } from './pack.ts';

/** A limit for the tests that plan whole towns, with headroom for a slower machine. */
const SLOW = 60_000;
/**
 * A nearby query is quick: under 10 milliseconds on the development machine, whose yardstick (cost.ts) is about a
 * third of a second. Measured against the yardstick, not the clock, so that a busy machine cannot fail it.
 */
const QUICK = 0.035;

const pack = medievalPack();
const RADIUS = pack.avatar.perceptionRadius;
const at = (day: number, hours: number, minutes = 0) => startOfDay(day) + hours * 3600 + minutes * 60;
const make = (id: string) => {
  const brief = settlement(id);
  const city = generateCity(brief, pack);
  const layout = generateLayout(city, brief, pack);
  return { layout, finder: createPathFinder(layout), life: createLife({ city, layout, pack }) };
};
/** Seeded points scattered over a layout's bounds. */
const scattered = (layout: Layout, count: number, seed: number): Point[] => {
  const rng = createRng(seed);
  const { minX, minY, maxX, maxY } = layout.summary.bounds;
  return Array.from({ length: count }, (): Point => [minX + rng.next() * (maxX - minX), minY + rng.next() * (maxY - minY)]);
};

let badanos: ReturnType<typeof make>;
beforeAll(() => {
  badanos = make('settlement-641');
}, SLOW);

describe('perception', () => {
  it('answers in under 10 milliseconds in Badanos once its index is built', () => {
    const { layout, life } = badanos;
    const points = scattered(layout, 200, 77).map((point) => badanos.finder.nearestPosition(point).point);
    const report: string[] = [];
    for (const [hours, minutes] of [[7, 50], [12, 30]] as const) {
      const time = at(2, hours, minutes);
      life.nearby([0, 0], RADIUS, time);
      const before = yardstick();
      const started = performance.now();
      for (const point of points) life.nearby(point, RADIUS, time);
      const each = (performance.now() - started) / points.length;
      const yardsticks = each / 1000 / Math.min(before, yardstick());
      report.push(`${String(hours).padStart(2, '0')}:${minutes} ${each.toFixed(3)} ms, ${yardsticks.toFixed(4)} yardsticks`);
      expect(yardsticks).toBeLessThan(QUICK);
    }
    console.log(`A nearby query in Badanos: ${report.join(', ')}`);
  });

  it('answers quickly in Pombal too', { timeout: SLOW }, () => {
    const pombal = make('settlement-5');
    const points = scattered(pombal.layout, 200, 78).map((point) => pombal.finder.nearestPosition(point).point);
    const report: string[] = [];
    for (const [hours, minutes] of [[7, 50], [12, 30]] as const) {
      const time = at(2, hours, minutes);
      const building = performance.now();
      pombal.life.nearby([0, 0], RADIUS, time);
      const built = performance.now() - building;
      const before = yardstick();
      const started = performance.now();
      for (const point of points) pombal.life.nearby(point, RADIUS, time);
      const each = (performance.now() - started) / points.length;
      const yardsticks = each / 1000 / Math.min(before, yardstick());
      report.push(`${String(hours).padStart(2, '0')}:${minutes} ${each.toFixed(3)} ms, ${yardsticks.toFixed(4)} yardsticks (first ${built.toFixed(0)} ms)`);
      expect(yardsticks).toBeLessThan(QUICK);
    }
    console.log(`A nearby query in Pombal: ${report.join(', ')}`);
  });
});
