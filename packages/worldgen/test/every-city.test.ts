/**
 * Phase 7C.1: every city of a 10,000-point world made from a seed (1127, `continents`) can be made. AFMG gives
 * generated towns specialty tags from its economy that Lomia does not have; the pack marks them ignored
 * (`specialties.yaml`), so no town is refused for one. Cities only, no layouts: `cities.test.ts` lays towns out.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { type World, generateCity } from '@worldsim/core';
import { medievalPack } from '../../core/test/pack.ts';
import { createWorld, newWorldOptions } from '../src/index.ts';

const pack = medievalPack();
let world: World;

beforeAll(async () => {
  world = await createWorld(...newWorldOptions({ seed: '1127', template: 'continents', points: 10_000 }));
});

describe('every city of a world made from a seed', () => {
  it('is made, none refused for a specialty tag or anything else', () => {
    const listed = new Set(Object.keys(pack.specialties.tags));
    expect(world.settlements.flatMap((brief) => brief.specialtyTags.filter((tag) => !listed.has(tag)).map((tag) => `${brief.id}: ${tag}`))).toEqual([]);
    const failed: string[] = [];
    for (const brief of world.settlements) {
      try {
        generateCity(brief, pack);
      } catch (error) {
        failed.push(`${brief.name} (${brief.id}): ${(error as Error).message}`);
      }
    }
    expect(failed).toEqual([]);
    expect(world.settlements.length).toBe(851);
  });
});
