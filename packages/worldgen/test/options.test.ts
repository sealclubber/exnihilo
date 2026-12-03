/**
 * Phase 7B, step 1: a new world's options in our own words. Options given in full make the fixture worlds again;
 * options left to be rolled resolve to values that, given back in full, make the same world; and a field out of
 * range, or a template that is not offered, is refused by name before anything is generated.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WORLD_OPTION_RANGES } from '@worldsim/core';
import { type Fingerprint, fingerprint } from '../src/fingerprint.ts';
import { WorldOptionsError, checkWorldOptions, makeWorld, worldOptionsForm } from '../src/index.ts';

const saved = (name: string): { options: { seed: string; template: string; points: number }; fingerprint: Fingerprint } =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/worlds/${name}.json`, import.meta.url), 'utf8'));

describe.each(['continents-20000', 'archipelago-5000'])('the %s world, from our options', (name) => {
  it('is made again from its seed, template and points, and again from every option as resolved', async () => {
    const fixture = saved(name);
    const first = await makeWorld(fixture.options);
    expect(fingerprint(first.exported)).toEqual(fixture.fingerprint);
    expect(first.options).toMatchObject(fixture.options);
    // Everything else was rolled from the seed; given back in full, it makes the same world.
    const again = await makeWorld(first.options);
    expect(fingerprint(again.exported)).toEqual(fixture.fingerprint);
    expect(again.options).toEqual(first.options);
    expect(again.world).toEqual(first.world);
  });
});

describe('options that change the world', () => {
  it('names the world, and takes the size, climate and counts it is given', async () => {
    const made = await makeWorld({
      name: 'Testland',
      seed: '42',
      template: 'pangea',
      points: 2_000,
      width: 1_000,
      height: 600,
      temperature: { equator: 30 },
      precipitation: 150,
      states: 5,
      cultures: 4,
      towns: 50,
    });
    expect(made.world.info.name).toBe('Testland');
    expect([made.world.info.width, made.world.info.height]).toEqual([1_000, 600]);
    expect(made.options).toMatchObject({ name: 'Testland', seed: '42', template: 'pangea', points: 2_000, width: 1_000, height: 600, precipitation: 150, states: 5, cultures: 4, towns: 50 });
    expect(made.options.temperature.equator).toBe(30);
    // AFMG's states are the ones asked for and its neutral lands, imported as a state of their own (Lomia: 23 and 1).
    expect(made.world.states.length).toBeLessThanOrEqual(5 + 1);
    // Towns are asked for besides the capitals, one to a state (`burgs-generator.ts`).
    expect(made.world.settlements.length).toBeLessThanOrEqual(50 + 5);
    expect(made.world.settlements.length).toBeGreaterThan(50);
  });

  it('makes up a seed when none is given', async () => {
    const a = await checkWorldOptions({});
    const b = await checkWorldOptions({});
    expect(a.seed).toMatch(/^\d+$/);
    expect(a.seed).not.toBe(b.seed);
    expect((await checkWorldOptions({ seed: 'given' })).seed).toBe('given');
  });
});

describe('options refused', () => {
  const refused = async (options: unknown, field: RegExp) => {
    const failure = await checkWorldOptions(options).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(WorldOptionsError);
    expect((failure as Error).message).toMatch(field);
  };

  it.each([
    [{ points: WORLD_OPTION_RANGES.points.min - 1 }, /^world options: points:/],
    [{ points: WORLD_OPTION_RANGES.points.max + 1 }, /^world options: points:/],
    [{ points: 2_000.5 }, /^world options: points:/],
    [{ width: 100 }, /^world options: width:/],
    [{ height: 10_000 }, /^world options: height:/],
    [{ temperature: { northPole: -80 } }, /^world options: temperature\.northPole:/],
    [{ precipitation: -1 }, /^world options: precipitation:/],
    [{ states: 0 }, /^world options: states:/],
    [{ cultures: 31 }, /^world options: cultures:/],
    [{ towns: 1_001 }, /^world options: towns:/],
    [{ seed: '' }, /^world options: seed:/],
    [{ name: '   ' }, /^world options: name:/],
    [{ colour: 'red' }, /^world options: the options:.*colour/],
  ])('refuses %j', async (options, field) => refused(options, field));

  it('refuses a template that is not offered, naming those that are', async () => {
    await refused({ template: 'heightmap.png' }, /template must be one of volcano, .*continents.*, but is "heightmap.png"/);
  });
});

describe('the form', () => {
  it('offers the 14 templates by name, the ranges, the usual size and the sizes to pick from', async () => {
    const form = await worldOptionsForm();
    expect(form.templates).toHaveLength(14);
    expect(form.templates).toContainEqual({ id: 'oldWorld', name: 'Old World' });
    expect(form.ranges).toBe(WORLD_OPTION_RANGES);
    expect(form.defaults).toEqual({ width: 1280, height: 800, points: 10_000 });
    expect(form.sizes.map((size) => size.points)).toEqual([5_000, 10_000, 20_000, 50_000, 100_000]);
  });
});
