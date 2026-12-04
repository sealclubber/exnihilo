/**
 * The cost of daily life, from `life.test.ts`: a day planned for Badanos, measured in yardsticks (`cost.ts`). Cost
 * tests run on their own, one file at a time, after every other test (`npm test`): a yardstick allows for a slow
 * machine, not for a busy one.
 */
import { describe, expect, it } from 'vitest';
import { type DayPlan, createLife, generateCity, generateLayout } from '../src/index.ts';
import { inYardsticks } from './cost.ts';
import { medievalPack, settlement } from './pack.ts';

const SLOW = 60_000;
const WORK_DAY = 2;
const pack = medievalPack();

describe('cost', () => {
  it('plans one day for all 9,607 residents of Badanos within a few times a fixed piece of work timed alongside it', { timeout: SLOW }, () => {
    const brief = settlement('settlement-641');
    const city = generateCity(brief, pack);
    const layout = generateLayout(city, brief, pack);
    let plans: DayPlan[] = [];
    // A limit in seconds fails on a slow or busy machine, so the work is measured in yardsticks: see cost.ts.
    const { seconds, yardsticks } = inYardsticks(() => (plans = createLife({ city, layout, pack }).plansForDay(WORK_DAY)));
    console.log(`Planned one day for Badanos's ${plans.length.toLocaleString('en-US')} residents in ${seconds.toFixed(2)} s, ${yardsticks.toFixed(1)} yardsticks`);
    expect(plans).toHaveLength(9607);
    expect(yardsticks).toBeLessThan(6);
  });
});
