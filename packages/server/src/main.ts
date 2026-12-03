/**
 * Starts the server. Environment: WORLDSIM_WORLDS (the library folder), WORLDSIM_DB (one world file to serve
 * instead of the library), WORLDSIM_PACK (setting pack folder), WORLDSIM_CLIENT (the built client, served at /
 * when it is there), HOST, PORT.
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PackError } from '@worldsim/core';
import { buildServer } from './app.ts';
import { DEFAULT_STORE_PATH, clientPathFromEnv, libraryPathFromEnv, packPathFromEnv, singleStoreFromEnv } from './config.ts';
import { WorldHost } from './host.ts';
import { WorldLibrary } from './library.ts';
import { loadPack } from './pack-loader.ts';
import { WorldSession } from './session.ts';
import { WorldStore, WorldStoreError } from './storage.ts';

const singlePath = singleStoreFromEnv();
const libraryPath = libraryPathFromEnv();
const packPath = packPathFromEnv();
const host = process.env.HOST || '0.0.0.0';
const port = Number(process.env.PORT || 3001);

try {
  // The pack is read once, here. Restart the server to pick up edits to it.
  const pack = loadPack(packPath);
  let worlds: WorldHost;
  if (singlePath !== undefined) {
    // One file, always open: the clock and the avatar are written to it whenever they change.
    worlds = WorldHost.single(WorldSession.open(new WorldStore(singlePath), null, pack), pack);
    console.log(`Serving one world file, ${singlePath}; the library is not used`);
  } else {
    const library = new WorldLibrary(libraryPath);
    if (library.adopt(DEFAULT_STORE_PATH)) console.log(`Moved ${DEFAULT_STORE_PATH} into the library as world-1`);
    worlds = WorldHost.ofLibrary(library, pack);
    const last = library.lastOpened() ?? library.list()[0]?.id;
    if (last !== undefined) {
      try {
        worlds.open(last);
      } catch (error) {
        console.error(`Could not open ${last}: ${(error as Error).message}`);
      }
    }
    console.log(`Library of ${library.list().length} worlds in ${libraryPath}`);
  }

  // Built by `npm start`, the client is served beside the API; `npm run client` serves it on its own instead.
  const client = clientPathFromEnv();
  const app = buildServer(worlds, pack, existsSync(join(client, 'index.html')) ? { client: resolve(client) } : {});
  await app.listen({ host, port });
  const open = worlds.current();
  console.log(open ? `Serving ${open.name} (${open.world.settlements.length} settlements)` : 'No world is open');
  console.log(`Setting pack ${pack.pack.name} ${pack.pack.version} from ${packPath}`);
  if (open) {
    console.log(`The clock is paused at game time ${Math.floor(open.clock.read().gameTime)}, rate ${open.clock.read().rate}`);
    const present = open.avatar.read();
    console.log(present ? `The avatar is in ${present.settlementId}` : 'There is no avatar yet');
  }
  console.log(`API at http://${host}:${port}/api/worlds`);
  if (existsSync(join(client, 'index.html'))) console.log(`The app at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/`);

  let stopping = false;
  const shutDown = () => {
    if (stopping) return;
    stopping = true;
    void app.close().finally(() => {
      worlds.shutDown();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutDown);
  process.on('SIGTERM', shutDown);
} catch (error) {
  console.error(`Cannot start: ${(error as Error).message}`);
  if (error instanceof WorldStoreError) {
    console.error('Import the world again: npm run import -- fixtures/afmg/lomia.json');
  } else if (error instanceof PackError) {
    console.error(`Fix the setting pack in ${packPath} and start again.`);
  }
  process.exitCode = 1;
}
