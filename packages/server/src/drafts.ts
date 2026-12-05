/**
 * Drafts (phase 7B): a world being made from options, not yet kept. One at a time: asking for another discards the
 * one there is, stopping its worker. A draft is made in a worker thread of its own (`draft-worker.ts`) that ends
 * when the draft is ready or failed, and is held in memory until it is kept or discarded.
 */
import { Worker } from 'node:worker_threads';
import { type DraftStatus, type DraftSummary, type HistorySettings, type ImportReport, type ResolvedWorldOptions, type World, type WorldOptionsForm, RUN_TO_PRESETS } from '@worldsim/core';
import { checkHistoryOptions, parseWorldOptions } from '@worldsim/worldgen';
import type { WorkerMessage, WorkerTask } from './draft-worker.ts';
import type { WorldHost } from './host.ts';
import { LibraryError } from './library.ts';
import { historyPreview, mapGeometry } from './views.ts';

const WORKER = new URL('./draft-worker.ts', import.meta.url);

interface Draft {
  id: string;
  state: DraftStatus['state'];
  error?: string;
  started: number;
  finished?: number;
  worker?: Worker;
  made?: { world: World; report: ImportReport; options: ResolvedWorldOptions; geometry: string };
}

export interface DraftsOptions {
  /** Real time in milliseconds. */
  now?: () => number;
  /** The worker's script; tests give one of their own. */
  worker?: URL;
  /** The pack's history file: without it, the form offers no run-to year. */
  history?: HistorySettings;
}

/** Runs one task in a worker of its own, which ends after it. */
function runWorker(url: URL, task: WorkerTask, onMessage: (message: WorkerMessage) => void): Worker {
  const worker = new Worker(url, { workerData: task });
  let answered = false;
  worker.on('message', (message: WorkerMessage) => {
    if (message.kind !== 'importing') answered = true;
    onMessage(message);
    if (answered) void worker.terminate();
  });
  worker.on('error', (error: Error) => {
    answered = true;
    onMessage({ kind: 'failed', message: error.message });
  });
  worker.on('exit', (code) => {
    if (!answered) onMessage({ kind: 'failed', message: `the generator stopped without an answer (exit code ${code})` });
  });
  return worker;
}

export class Drafts {
  private readonly host: WorldHost;
  private readonly now: () => number;
  private readonly workerUrl: URL;
  private readonly history: HistorySettings | undefined;
  private draft: Draft | undefined;
  private count = 0;
  private form: Promise<WorldOptionsForm> | undefined;
  private alive = 0;

  constructor(host: WorldHost, options: DraftsOptions = {}) {
    this.host = host;
    this.now = options.now ?? (() => Date.now());
    this.workerUrl = options.worker ?? WORKER;
    this.history = options.history;
  }

  /** What the new-world form offers, read once from a worker (the generator is never loaded on this thread). */
  options(): Promise<WorldOptionsForm> {
    this.form ??= new Promise<WorldOptionsForm>((resolve, reject) => {
      this.track(
        runWorker(WORKER, { kind: 'form' }, (message) => {
          if (message.kind === 'form') resolve(this.history ? { ...message.form, history: { peoples: Object.entries(this.history.peoples).map(([id, people]) => ({ id, name: people.name })), presets: RUN_TO_PRESETS } } : message.form);
          else if (message.kind === 'failed') reject(new Error(message.message));
        }),
      );
    }).catch((error: unknown) => {
      this.form = undefined;
      throw error;
    });
    return this.form;
  }

  /** How many draft workers are running: none once a draft is ready, failed or discarded. */
  workersRunning(): number {
    return this.alive;
  }

  private track(worker: Worker): Worker {
    this.alive++;
    worker.on('exit', () => this.alive--);
    return worker;
  }

  /** Starts a draft, discarding any there is. Options are checked first, by name, before any worker starts. */
  async start(given: unknown): Promise<DraftStatus> {
    this.host.requireLibrary();
    const options = parseWorldOptions(given, (await this.options()).templates.map((template) => template.id));
    checkHistoryOptions(options, this.history);
    this.discard();
    const draft: Draft = { id: `draft-${++this.count}`, state: 'generating', started: this.now() };
    this.draft = draft;
    draft.worker = this.track(
      runWorker(this.workerUrl, { kind: 'draft', options, ...(options.runTo !== undefined && this.history && { history: this.history }) }, (message) => {
        if (this.draft !== draft) return;
        if (message.kind === 'importing') draft.state = 'importing';
        else if (message.kind === 'done') {
          draft.made = { world: message.world, report: message.report, options: message.options, geometry: JSON.stringify(mapGeometry(message.world)) };
          this.finish(draft, 'ready');
        } else if (message.kind === 'failed') {
          draft.error = message.message;
          this.finish(draft, 'failed');
        }
      }),
    );
    return this.status(draft);
  }

  private finish(draft: Draft, state: 'ready' | 'failed'): void {
    draft.state = state;
    draft.finished = this.now();
    delete draft.worker;
  }

  private status(draft: Draft): DraftStatus {
    return {
      draftId: draft.id,
      state: draft.state,
      ...(draft.error !== undefined && { error: draft.error }),
      seconds: Math.round(((draft.finished ?? this.now()) - draft.started) / 100) / 10,
    };
  }

  /** The draft there is, or null: having none is no error. */
  current(): DraftStatus | null {
    return this.draft ? this.status(this.draft) : null;
  }

  private ready(id: string): Draft & { made: NonNullable<Draft['made']> } {
    const draft = this.draft;
    if (!draft || draft.id !== id) throw new LibraryError(`there is no draft "${id}"; the current one is ${draft?.id ?? 'none'}`, 404);
    if (draft.state !== 'ready' || !draft.made) throw new LibraryError(`${id} is ${draft.state}, not ready`, 409);
    return draft as Draft & { made: NonNullable<Draft['made']> };
  }

  /** The draft's map, as `/api/map` serves the open world's. */
  map(id: string): string {
    return this.ready(id).made.geometry;
  }

  summary(id: string): DraftSummary {
    const draft = this.ready(id);
    const { world, report, options } = draft.made;
    const history = historyPreview(world);
    return { draftId: id, name: world.info.name, options, counts: report.counts, warnings: report.warnings, seconds: this.status(draft).seconds, ...(history && { history }) };
  }

  /**
   * Keeps the draft as a new world of the library, named `name` if given, and opens it unless asked not to. A name
   * given here is the world's name option: the world made again from its options is the same world.
   */
  keep(id: string, body: unknown): { worldId: string } {
    const library = this.host.requireLibrary();
    const draft = this.ready(id);
    const { name, open = true } = (typeof body === 'object' && body !== null ? body : {}) as { name?: unknown; open?: unknown };
    if (name !== undefined && (typeof name !== 'string' || name.trim() === '')) throw new LibraryError('keeping a draft: name must be text, not empty');
    if (typeof open !== 'boolean') throw new LibraryError('keeping a draft: open must be true or false');
    const { world, report, options } = draft.made;
    const named = typeof name === 'string' ? name.trim() : world.info.name;
    const worldId = library.create({ ...world, info: { ...world.info, name: named } }, report, { kind: 'generated', options: { ...options, name: named } });
    this.draft = undefined;
    if (open) this.host.open(worldId);
    return { worldId };
  }

  /** Discards the draft there is, stopping its worker. */
  discard(id?: string): void {
    if (id !== undefined && this.draft?.id !== id) throw new LibraryError(`there is no draft "${id}"`, 404);
    void this.draft?.worker?.terminate();
    this.draft = undefined;
  }

  /** Stops any worker, for shutdown. */
  shutDown(): void {
    this.discard();
  }
}
