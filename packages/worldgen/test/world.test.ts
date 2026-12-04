/**
 * Phase 7A, steps 2 and 3, and the wrapper's own promises: AFMG's export is built in memory with the sections of
 * AFMG's own, and `createWorld` gives the world the importer makes of that export. Two runs give the same world,
 * one world does not leak into the next, `Math.random` is put back, and overlapping calls wait their turn.
 *
 * Up to phase 7B the export was held against `fixtures/afmg/lomia.json`, field by field. Since the pin moved to
 * AFMG 1.161 (phase 7C) Lomia's options make different towns, so that comparison is in `lomia-options.test.ts`,
 * as counts.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { importAfmg } from '@worldsim/core';
import { loadGenerator } from '../src/generator.ts';
import { createWorld, generateExport } from '../src/index.ts';

const text = readFileSync(new URL('../../../fixtures/afmg/lomia.json', import.meta.url), 'utf8');
const lomia = JSON.parse(text);
const lomiaOptions = { map: lomia.settings.options.map, generation: lomia.settings.options.generation };
const smallWorld = { map: { seed: '7', graph: { points: 2000 } }, generation: { template: 'archipelago' } };

/** An export with what changes from run to run taken out: when it was exported, and a clock-made id. */
const steady = (exported: any) => {
  const { exportedAt: _at, mapId: _id, ...info } = exported.info;
  return JSON.stringify({ ...exported, info });
};

let exported: any;

beforeAll(async () => {
  exported = await generateExport(lomiaOptions);
});

describe('the export built in memory (step 2)', () => {
  it("has the sections of AFMG's export, and every name base, whatever was made before", () => {
    expect(Object.keys(exported)).toEqual(Object.keys(lomia));
    expect(exported.info.version).toBe('1.161.0');
    // AFMG's app loads every base before it generates (`app/lifecycle.ts`), and so does the wrapper.
    expect(exported.nameBases).toHaveLength(80);
    const used = new Set(exported.pack.cultures.map((culture: { base: string }) => culture.base));
    expect([...used].every((id) => exported.nameBases.some((base: { id: string }) => base.id === id))).toBe(true);
  });
});

describe('createWorld (step 3)', () => {
  it('gives the world the importer makes of the export', async () => {
    const made = await createWorld(lomiaOptions);
    expect(made).toEqual(importAfmg(structuredClone(exported)).world);
    expect(made.info.source.version).toBe('1.161.0');
    // AFMG keeps wars in `pack.events`, which the importer does not read.
    expect(made.states.every((state) => state.wars.length === 0)).toBe(true);
  });
});

describe('the wrapper', () => {
  it('gives the same world for the same options', async () => {
    expect(steady(await generateExport(lomiaOptions))).toBe(steady(exported));
  });

  it('lets nothing of one world leak into the next', async () => {
    await generateExport(smallWorld);
    expect(steady(await generateExport(lomiaOptions))).toBe(steady(exported));
  });

  it('puts Math.random back after a run, and after a run that throws', async () => {
    const { generate } = await loadGenerator();
    const original = Math.random;
    await generate(smallWorld);
    expect(Math.random).toBe(original);
    // No climate: AFMG itself fails in its temperatures step, long after it has seeded Math.random.
    await expect(generate({ ...smallWorld, map: { ...smallWorld.map, climate: null } })).rejects.toThrow(/temperatures/);
    expect(Math.random).toBe(original);
  });

  it('runs overlapping calls one at a time, each correct', async () => {
    const [first, second, third] = await Promise.all([generateExport(lomiaOptions), generateExport(smallWorld), generateExport(lomiaOptions)]);
    expect(steady(first)).toBe(steady(exported));
    expect(steady(third)).toBe(steady(exported));
    expect(steady(second)).toBe(steady(await generateExport(smallWorld)));
  });

  it('refuses a template that is not procedural, a missing seed and no points, naming what to change', async () => {
    await expect(generateExport({ map: { seed: '7' }, generation: { template: 'europe' } })).rejects.toThrow(/generation\.template must be one of volcano, .*fractious/);
    await expect(generateExport({ generation: { template: 'continents' } })).rejects.toThrow(/map\.seed is missing/);
    await expect(generateExport({ map: { seed: '7', graph: { points: 0 } }, generation: { template: 'continents' } })).rejects.toThrow(/points must be above 0/);
  });

  it('knows the 14 procedural templates', async () => {
    expect(await (await loadGenerator()).templateIds()).toHaveLength(14);
  });
});
