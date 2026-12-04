/**
 * The cost of rounds, errands and walks, from `rounds.test.ts`: a day planned for Badanos, measured in yardsticks
 * (`cost.ts`). Cost tests run on their own, one file at a time, after every other test (`npm test`).
 */
import { describe, expect, it } from 'vitest';
import { createLife, generateCity, generateLayout } from '../src/index.ts';
import { inYardsticks } from './cost.ts';
import { medievalPack, settlement } from './pack.ts';

const SLOW = 120_000;
const pack = medievalPack();

describe('cost', () => {
  it('plans a day for Badanos within a few times a fixed piece of work timed alongside it', { timeout: SLOW }, () => {
    const brief = settlement('settlement-641');
    const city = generateCity(brief, pack);
    const layout = generateLayout(city, brief, pack);
    const { seconds, yardsticks } = inYardsticks(() => createLife({ city, layout, pack }).plansForDay(2));
    console.log(`Planned one day for Badanos in ${seconds.toFixed(2)} s, ${yardsticks.toFixed(1)} yardsticks`);
    // About 1.5 on the machine this was written on; four times that is a regression, not a slow day.
    expect(yardsticks).toBeLessThan(6);
  });
});
