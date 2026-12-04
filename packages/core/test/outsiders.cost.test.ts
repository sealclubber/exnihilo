/**
 * The cost of outsiders, from `outsiders.test.ts`: three days of Pombal's outsiders, measured in yardsticks
 * (`cost.ts`). Cost tests run on their own, one file at a time, after every other test (`npm test`).
 */
import { describe, expect, it } from 'vitest';
import { createOutsiders, generateCity, generateLayout } from '../src/index.ts';
import { inYardsticks } from './cost.ts';
import { medievalPack, settlement } from './pack.ts';

const SLOW = 240_000;
const pack = medievalPack();

describe('cost', () => {
  it('works out a day of Pombal\'s outsiders in a small part of what its residents take', { timeout: SLOW }, () => {
    const brief = settlement('settlement-5');
    const city = generateCity(brief, pack);
    const layout = generateLayout(city, brief, pack);
    const outsiders = createOutsiders({ brief, city, layout, pack });
    const cost = inYardsticks(() => {
      for (const day of [9, 10, 11]) outsiders.plansForDay(day);
    });
    console.log(`Three days of Pombal's outsiders (${outsiders.inTown(9).length} in town on day 9): ${cost.seconds.toFixed(2)} s, ${cost.yardsticks.toFixed(1)} yardsticks`);
    expect(cost.yardsticks).toBeLessThan(6);
  });
});
