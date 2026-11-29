/**
 * The world command: makes a new world from our world options (`@worldsim/worldgen`), and stores it in the library,
 * or in one world file, as the import command does for an export.
 */
import type { ImportReport, ResolvedWorldOptions } from '@worldsim/core';
import { makeWorld } from '@worldsim/worldgen';
import { WorldLibrary } from './library.ts';
import { WorldStore } from './storage.ts';

export interface MadeWorldFile {
  report: ImportReport;
  options: ResolvedWorldOptions;
  /** The library's ID for it, when it went into the library. */
  id?: string;
}

/**
 * Makes a world and stores it: in `target.file` (or `target`, a path), replacing what it held, or as a new world of
 * `target.library`.
 */
export async function createWorldFile(options: unknown, target: string | { file: string } | { library: string }): Promise<MadeWorldFile> {
  if (typeof target === 'string') target = { file: target };
  const made = await makeWorld(options);
  if ('library' in target) {
    const id = new WorldLibrary(target.library).create(made.world, made.report, { kind: 'generated', options: made.options });
    return { report: made.report, options: made.options, id };
  }
  const store = new WorldStore(target.file);
  try {
    store.save(made.world, made.report);
    store.writeExtra('origin', { kind: 'generated', options: made.options });
  } finally {
    store.close();
  }
  return { report: made.report, options: made.options };
}
