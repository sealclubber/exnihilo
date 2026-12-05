/**
 * Usage: npm run world -- [--seed <seed>] [--template <id>] [--points <number>] [--name <name>]
 *                         [--run-to <year> [--peoples human:6,orc:3]] [--pack <folder>] [--db <world.sqlite>]
 *
 * Anything left out is rolled from the seed, and a missing seed is made up. With --run-to, history makes the towns,
 * states and cultures by the pack's history file; without --peoples, its first people gets as many cultures as AFMG
 * rolls states. Without --db (or WORLDSIM_DB), the world goes into the library as a new world.
 */
import { parseArgs } from 'node:util';
import { loadGenerator } from '@worldsim/worldgen';
import { libraryPathFromEnv, packPathFromEnv, singleStoreFromEnv } from './config.ts';
import { formatReport } from './import-command.ts';
import { loadPack } from './pack-loader.ts';
import { createWorldFile, formatHistory, parsePeoples } from './world-command.ts';

const USAGE =
  'Usage: npm run world -- [--seed <seed>] [--template <id>] [--points <number>] [--name <name>] [--run-to <year> [--peoples human:6,orc:3]] [--pack <folder>] [--db <world.sqlite>]';


async function main(): Promise<number> {
  let args;
  try {
    args = parseArgs({
      options: {
        seed: { type: 'string' },
        template: { type: 'string' },
        points: { type: 'string' },
        name: { type: 'string' },
        'run-to': { type: 'string' },
        peoples: { type: 'string' },
        pack: { type: 'string' },
        db: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    console.error(`${(error as Error).message}\n${USAGE}`);
    return 2;
  }
  const { seed, template, points, name, db, help, peoples } = args.values;
  const runToText = args.values['run-to'];
  if (help) {
    console.log(`${USAGE}\nTemplates: ${(await (await loadGenerator()).templateIds()).join(', ')}`);
    return 0;
  }
  const count = points === undefined ? undefined : Number(points);
  if (count !== undefined && !Number.isInteger(count)) {
    console.error(`--points must be a whole number, but is "${points}"\n${USAGE}`);
    return 2;
  }
  const runTo = runToText === undefined ? undefined : Number(runToText);
  if (runTo !== undefined && !Number.isInteger(runTo)) {
    console.error(`--run-to must be a whole number of years, but is "${runToText}"\n${USAGE}`);
    return 2;
  }
  const peopleCounts = peoples === undefined ? undefined : parsePeoples(peoples);
  if (typeof peopleCounts === 'string') {
    console.error(`${peopleCounts}\n${USAGE}`);
    return 2;
  }
  const file = db ?? singleStoreFromEnv();
  try {
    const started = performance.now();
    const options = {
      ...(seed !== undefined && { seed }),
      ...(template !== undefined && { template }),
      ...(count !== undefined && { points: count }),
      ...(name !== undefined && { name }),
      ...(runTo !== undefined && { runTo }),
      ...(peopleCounts !== undefined && { peoples: peopleCounts }),
    };
    const history = runTo !== undefined ? loadPack(args.values.pack ?? packPathFromEnv()).history : undefined;
    const made = await createWorldFile(options, file !== undefined ? { file } : { library: libraryPathFromEnv() }, history);
    console.log(formatReport(made.report));
    const used = made.options;
    console.log(`\nMade ${used.name} from seed ${used.seed}, template ${used.template}, ${used.points} points in ${((performance.now() - started) / 1000).toFixed(1)} s`);
    if (made.history) console.log(formatHistory(made.history));
    console.log(made.id !== undefined ? `Stored in the library (${libraryPathFromEnv()}) as ${made.id}` : `Stored in ${file}`);
    return 0;
  } catch (error) {
    console.error(`Making the world failed: ${(error as Error).message}`);
    return 1;
  }
}

process.exitCode = await main();
