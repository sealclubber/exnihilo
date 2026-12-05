/**
 * The world command: makes a new world from our world options (`@worldsim/worldgen`), and stores it in the library,
 * or in one world file, as the import command does for an export.
 */
import type { HistorySettings, ImportReport, ResolvedWorldOptions, WorldHistory } from '@worldsim/core';
import { makeWorld } from '@worldsim/worldgen';
import { WorldLibrary } from './library.ts';
import { WorldStore } from './storage.ts';

export interface MadeWorldFile {
  report: ImportReport;
  options: ResolvedWorldOptions;
  /** The library's ID for it, when it went into the library. */
  id?: string;
  /** Its history, when it was made with a run-to year. */
  history?: WorldHistory;
}

/**
 * Makes a world and stores it: in `target.file` (or `target`, a path), replacing what it held, or as a new world of
 * `target.library`. A run-to year in the options needs the pack's history file (`history`).
 */
export async function createWorldFile(options: unknown, target: string | { file: string } | { library: string }, history?: HistorySettings): Promise<MadeWorldFile> {
  if (typeof target === 'string') target = { file: target };
  const made = await makeWorld(options, history);
  const kept = { report: made.report, options: made.options, ...(made.world.history && { history: made.world.history }) };
  if ('library' in target) {
    const id = new WorldLibrary(target.library).create(made.world, made.report, { kind: 'generated', options: made.options });
    return { ...kept, id };
  }
  const store = new WorldStore(target.file);
  try {
    store.save(made.world, made.report);
    store.writeExtra('origin', { kind: 'generated', options: made.options });
  } finally {
    store.close();
  }
  return kept;
}

/** `human:6,orc:3` as `{ human: 6, orc: 3 }`, or a message saying what is wrong. */
export function parsePeoples(text: string): Record<string, number> | string {
  const peoples: Record<string, number> = {};
  for (const part of text.split(',')) {
    const match = /^\s*([a-z][a-z0-9-]*)\s*:\s*(\d+)\s*$/.exec(part);
    if (!match) return `--peoples must be written people:count, separated by commas, such as human:6,orc:3, but has "${part}"`;
    peoples[match[1]!] = Number(match[2]);
  }
  return peoples;
}

/** What a history came to: towns, states, land claimed, the largest town, and each people's share. */
export function formatHistory(history: WorldHistory): string {
  const largest = history.towns.reduce((best, town) => (town.population > best.population ? town : best), history.towns[0]!);
  const peoples = Object.entries(history.shares.byPeople).map(([people, share]) => `${people} ${(share * 100).toFixed(1)}%`);
  return [
    `History to year ${history.runTo}: ${history.towns.length} towns in ${history.cultures.length} states, ${(history.shares.claimed * 100).toFixed(1)}% of habitable land claimed`,
    `Largest town: settlement-${history.towns.indexOf(largest) + 1}, ${largest.population.toLocaleString('en')} people`,
    `Land held by people: ${peoples.join(', ')}`,
  ].join('\n');
}
