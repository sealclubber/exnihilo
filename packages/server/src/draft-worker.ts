/**
 * A worker thread that makes one draft world, or reads the new-world form, and exits (phase 7B). AFMG's generator
 * keeps global state and swaps in a seeded random number generator while it runs, and a large world takes seconds and
 * over a gigabyte: none of that touches the server's own thread, and the memory goes back when the worker ends.
 *
 * Its task comes in `workerData`; it posts `WorkerMessage`s back.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { type ImportReport, type ResolvedWorldOptions, type World, type WorldOptions, type WorldOptionsForm, importAfmg } from '@worldsim/core';
import { loadGenerator, resolvedOptions, toAfmgOptions, worldOptionsForm } from '@worldsim/worldgen';

export type WorkerTask = { kind: 'draft'; options: WorldOptions & { seed: string } } | { kind: 'form' };

export type WorkerMessage =
  | { kind: 'importing' }
  | { kind: 'done'; world: World; report: ImportReport; options: ResolvedWorldOptions }
  | { kind: 'form'; form: WorldOptionsForm }
  | { kind: 'failed'; message: string };

const post = (message: WorkerMessage) => parentPort!.postMessage(message);
const task = workerData as WorkerTask;

try {
  if (task.kind === 'form') {
    post({ kind: 'form', form: await worldOptionsForm() });
  } else {
    const generated = await (await loadGenerator()).generate(...toAfmgOptions(task.options));
    post({ kind: 'importing' });
    const { world, report } = importAfmg(JSON.parse(generated.json));
    post({ kind: 'done', world, report, options: resolvedOptions(generated.options) });
  }
} catch (error) {
  post({ kind: 'failed', message: (error as Error).message });
}
