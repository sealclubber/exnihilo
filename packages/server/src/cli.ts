/**
 * Usage: npm run import -- <export.json> [--name <name>] [--db <world.sqlite>]
 *
 * Without --db (or WORLDSIM_DB), the world goes into the library as a new world.
 */
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { libraryPathFromEnv, singleStoreFromEnv } from './config.ts';
import { formatReport, importFile, importIntoLibrary } from './import-command.ts';

const USAGE = 'Usage: npm run import -- <export.json> [--name <name>] [--db <world.sqlite>]';

function main(): number {
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: { db: { type: 'string' }, name: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (error) {
    console.error(`${(error as Error).message}\n${USAGE}`);
    return 2;
  }
  if (args.values.help) {
    console.log(USAGE);
    return 0;
  }
  const [exportPath, ...extra] = args.positionals;
  if (!exportPath || extra.length > 0) {
    console.error(USAGE);
    return 2;
  }
  const storePath = args.values.db ?? singleStoreFromEnv();
  try {
    if (storePath !== undefined) {
      if (args.values.name !== undefined) {
        console.error('--name is for a world imported into the library; leave out --db and WORLDSIM_DB');
        return 2;
      }
      const report = importFile(exportPath, storePath);
      console.log(formatReport(report));
      console.log(`\nStored in ${storePath}`);
    } else {
      const { id, report } = importIntoLibrary(exportPath, libraryPathFromEnv(), args.values.name);
      console.log(formatReport(report));
      console.log(`\nStored in the library (${libraryPathFromEnv()}) as ${id}, from ${basename(exportPath)}`);
    }
    return 0;
  } catch (error) {
    console.error(`Import failed: ${(error as Error).message}`);
    return 1;
  }
}

process.exitCode = main();
