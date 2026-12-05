/**
 * Phase H1, step 4: history's towns, cultures and states handed to AFMG's later steps. A 600-year history of four
 * peoples on seed 1127, `continents`, 10,000 points: the world imports with no warning, every town keeps history's
 * cell, population and state, every town is on a route, and every city is made. The largest town of each people, a
 * port, a walled town and the two smallest villages are laid out and keep every layout invariant.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { type SettlementBrief, checkLayout, generateCity, generateLayout, historyFrame } from '@worldsim/core';
import { medievalPack } from '../../core/test/pack.ts';
import { type MadeWorld, WorldOptionsError, culturesFor, loadGenerator, makeWorld } from '../src/index.ts';

const pack = medievalPack();
const history = pack.history!;
const below = pack.layout.village?.below ?? 0;
let made: MadeWorld;

beforeAll(async () => {
  made = await makeWorld({ seed: '1127', template: 'continents', points: 10_000, runTo: 600, peoples: { orc: 3, human: 4, dwarf: 3, elf: 3 } }, history);
});

describe("the history run's steps", () => {
  it("are AFMG's, less those it replaces and plus its own, in AFMG's order", async () => {
    const generator = await loadGenerator();
    const ours = (await generator.historyStepIds()).filter((id) => !generator.addedSteps.includes(id));
    const afmg = (await generator.afmgStepIds()).filter((id) => !generator.replacedSteps.includes(id));
    expect(ours).toEqual(afmg);
  });
});

describe('a world made with a run-to year', () => {
  it('imports with no warning, one settlement per town of its history', () => {
    expect(made.report.warnings).toEqual([]);
    expect(made.world.settlements).toHaveLength(made.history!.towns.length);
    expect(made.world.history?.runTo).toBe(600);
    expect(made.options).toMatchObject({ runTo: 600, peoples: { orc: 3, human: 4, dwarf: 3, elf: 3 } });
  });

  it("gives every town history's cell, population, state, culture and founding year", () => {
    const { towns } = made.history!;
    made.world.settlements.forEach((brief, index) => {
      const town = towns[index]!;
      expect(brief.id).toBe(`settlement-${index + 1}`);
      expect([brief.cellId, brief.population, brief.state.id, brief.culture.id, brief.founded, brief.flags.capital]).toEqual([
        `cell-${town.cell}`,
        town.population,
        `state-${town.state + 1}`,
        `culture-${town.culture + 1}`,
        town.founded,
        town.capital,
      ]);
    });
  });

  it("gives every cell history's state", () => {
    const { cellState } = made.history!;
    for (const cell of made.world.cells) {
      const state = cellState[Number(cell.id.slice(5))]!;
      expect(cell.stateId, cell.id).toBe(`state-${state + 1}`);
    }
  });

  it("names each culture from its name base, and gives it its people's species", () => {
    const cultures = made.world.cultures.filter((culture) => !culture.isPlaceholder);
    expect(cultures.map((culture) => [culture.nameBase.id, culture.people, culture.species])).toEqual(
      made.history!.cultures.map((culture) => [culture.nameBase, culture.people, history.peoples[culture.people]!.species]),
    );
  });

  it("works out the year slider's last frame from the world's own cells as the history's last claim", () => {
    const frame = historyFrame(made.world, 600)!;
    expect(frame.cellStates).toEqual(made.history!.cellState.map((state) => state + 1));
    expect(frame.settlements.map((item) => item.population)).toEqual(made.world.settlements.map((brief) => brief.population));
  });

  it('puts every town on a route', () => {
    expect(made.world.settlements.filter((brief) => brief.routes.length === 0).map((brief) => brief.id)).toEqual([]);
  });

  it('makes every city', () => {
    const failed: string[] = [];
    for (const brief of made.world.settlements) {
      try {
        generateCity(brief, pack);
      } catch (error) {
        failed.push(`${brief.name} (${brief.id}): ${(error as Error).message}`);
      }
    }
    expect(failed).toEqual([]);
  });

  it('lays out the largest town of each people, a port, a walled town and the two smallest villages, keeping every invariant', () => {
    const largestFirst = [...made.world.settlements].sort((a, b) => b.population - a.population || a.id.localeCompare(b.id));
    const chosen = new Set<SettlementBrief>();
    for (const people of Object.keys(made.options.peoples!)) chosen.add(largestFirst.find((brief) => brief.culture.people === people)!);
    chosen.add(largestFirst.find((brief) => brief.flags.port && !chosen.has(brief))!);
    chosen.add(largestFirst.find((brief) => brief.flags.walls && !brief.flags.capital && !chosen.has(brief))!);
    for (const brief of largestFirst.filter((entry) => entry.population < below).slice(-2)) chosen.add(brief);
    expect(chosen.size).toBe(8);
    for (const brief of chosen) {
      const city = generateCity(brief, pack);
      const layout = generateLayout(city, brief, pack, { check: false });
      expect(checkLayout(layout, city, brief, pack), `${brief.name} (${brief.id}, ${brief.population})`).toEqual([]);
    }
  });
});

describe('the options of a history', () => {
  it('deals the cultures out one people at a time, each taking its name bases in turn', () => {
    expect(culturesFor({ human: 5, elf: 2 }, history)).toEqual([
      { people: 'human', nameBase: 'english' },
      { people: 'elf', nameBase: 'quenya' },
      { people: 'human', nameBase: 'gothic' },
      { people: 'elf', nameBase: 'sindarin' },
      { people: 'human', nameBase: 'roman' },
      { people: 'human', nameBase: 'human-generic' },
      { people: 'human', nameBase: 'english' },
    ]);
  });

  it('refuses a people the pack does not have, peoples without a run-to year, and a run-to year without a history file', async () => {
    expect(() => culturesFor({ giant: 2 }, history)).toThrow(new WorldOptionsError('world options: peoples: "giant" is not one of the pack\'s peoples (human, orc, dwarf, gnome, elf, drow)'));
    await expect(makeWorld({ seed: '1', peoples: { human: 2 } }, history)).rejects.toThrow(/peoples: give a run-to year too/);
    await expect(makeWorld({ seed: '1', runTo: 10 })).rejects.toThrow(/runTo: the setting pack has no history file/);
  });
});
