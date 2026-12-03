import { existsSync } from 'node:fs';
import { WorldLibrary } from './library.ts';

/** Where the world file lived before phase 7B, and where commands given no library still write by default. */
export const DEFAULT_STORE_PATH = 'data/world.sqlite';

/** The library of worlds, unless WORLDSIM_WORLDS says otherwise (phase 7B). */
export const DEFAULT_LIBRARY_PATH = 'data/worlds';

/** The setting pack used unless WORLDSIM_PACK or a flag says otherwise. */
export const DEFAULT_PACK_PATH = 'packs/medieval';

/** Where the generate command writes unless told otherwise. */
export const DEFAULT_CITIES_FOLDER = 'data/cities';

/**
 * The world file a command reads when not given one: WORLDSIM_DB, else the library's last-opened world (its first,
 * if none was opened yet), else the file of before phase 7B.
 */
export function storePathFromEnv(): string {
  if (process.env.WORLDSIM_DB) return process.env.WORLDSIM_DB;
  const folder = libraryPathFromEnv();
  if (existsSync(folder)) {
    const library = new WorldLibrary(folder);
    const id = library.lastOpened() ?? library.list()[0]?.id;
    if (id !== undefined) return library.pathOf(id);
  }
  return DEFAULT_STORE_PATH;
}

export function packPathFromEnv(): string {
  return process.env.WORLDSIM_PACK || DEFAULT_PACK_PATH;
}

export function libraryPathFromEnv(): string {
  return process.env.WORLDSIM_WORLDS || DEFAULT_LIBRARY_PATH;
}

/** The one world file to serve or write instead of the library, if WORLDSIM_DB names one. */
export function singleStoreFromEnv(): string | undefined {
  return process.env.WORLDSIM_DB || undefined;
}

/** The built client the server serves at `/` when it is there (`npm start` builds it). */
export function clientPathFromEnv(): string {
  return process.env.WORLDSIM_CLIENT || 'packages/client/dist';
}
