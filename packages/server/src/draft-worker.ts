/**
 * A worker thread that makes one draft world, or reads the new-world form, and exits (phase 7B). AFMG's generator
 * keeps global state and swaps in a seeded random number generator while it runs, and a large world takes seconds and
 * over a gigabyte: none of that touches the server's own thread, and the memory goes back when the worker ends.
 *
 * Its task comes in `workerData`; it posts `WorkerMessage`s back.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { type HistorySettings, type ImportReport, type ResolvedWorldOptions, type World, type WorldOptions, type WorldOptionsForm, importAfmg, joinHistory } from '@worldsim/core';
import { historyHook, loadGenerator, resolvedOptions, toAfmgOptions, worldOptionsForm } from '@worldsim/worldgen';

/** A draft with a run-to year carries the pack's history file, which the worker cannot read for itself. */
export type WorkerTask = { kind: 'draft'; options: WorldOptions & { seed: string }; history?: HistorySettings } | { kind: 'form' };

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
    const { options, history } = task;
    if (options.runTo !== undefined && !history) throw new Error('a draft with a run-to year needs the pack\'s history file');
    const run = options.runTo !== undefined ? historyHook({ ...options, runTo: options.runTo }, history!) : undefined;
    const [afmgOptions, settings] = toAfmgOptions(options);
    const generated = await (await loadGenerator()).generate(afmgOptions, { ...settings, ...(run && { history: run.hook }) });
    post({ kind: 'importing' });
    const { world, report } = importAfmg(JSON.parse(generated.json));
    const resolved = resolvedOptions(generated.options);
    if (!run) post({ kind: 'done', world, report, options: resolved });
    else post({ kind: 'done', world: joinHistory(world, run.result(), history!), report, options: { ...resolved, runTo: options.runTo!, peoples: run.peoples() } });
  }
} catch (error) {
  post({ kind: 'failed', message: (error as Error).message });
}
