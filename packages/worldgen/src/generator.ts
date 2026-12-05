/**
 * Loads AFMG's generator: the bundle `dist/afmg.mjs`, built from `vendor/afmg/` and `src/entry.ts` when it is
 * missing or older than the wrapper (`scripts/build.ts`) or than AFMG's version file, which a new pin replaces. The bundle is built, never committed.
 */
import { existsSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildBundle, bundlePath, root } from '../scripts/build.ts';

/** What AFMG made: its `grid`, `pack` and `options`, in its own shapes. */
export interface Generated {
  grid: any;
  pack: any;
  options: any;
  /** The world as AFMG's "Full" JSON export, the text a downloaded `.json` file holds. */
  json: string;
}

/** AFMG's options, any part of them: objects merge over the defaults key by key; anything else replaces. */
export type AfmgOptions = { [key: string]: unknown };

/**
 * `roll`: roll what AFMG rolls for a new map from `map.seed` first (`Options.randomize`), then merge the options
 * over that. Without it the options merge over AFMG's bare defaults, which suits saved settings such as an export's.
 */
export interface Settings {
  roll?: boolean;
  /**
   * Make the towns, cultures and states from a history in place of AFMG's (phase H1): called once AFMG's terrain
   * steps are done, with its `pack`, `grid` and `options`, it returns what to hand over.
   */
  history?: HistoryHook;
}

/**
 * History's result in AFMG's numbering, 0 being none: culture `k + 1` is `cultures[k]`, and state `k + 1` is culture
 * `k + 1`'s. Towns are capitals first, in their states' order, with whole people.
 */
export interface Handover {
  cultures: Array<{ base: string; center: number }>;
  towns: Array<{ cell: number; population: number; state: number; capital: boolean }>;
  cellState: ArrayLike<number>;
}

export type HistoryHook = (made: { pack: any; grid: any; options: any }) => Handover | Promise<Handover>;

export type GenerateWorld = (options?: AfmgOptions, settings?: Settings) => Promise<Generated>;

export interface Generator {
  /** Makes one world. A call made while another runs waits for it: AFMG's state is global. */
  generate: GenerateWorld;
  /** The ids of AFMG's 14 procedural heightmap templates. */
  templateIds: () => Promise<string[]>;
  /** The same templates, each with its English name. */
  templates: () => Promise<Array<{ id: string; name: string }>>;
  /** The step IDs of AFMG's generation pipeline, and of the history run, each in its order. */
  afmgStepIds: () => Promise<string[]>;
  historyStepIds: () => Promise<string[]>;
  /** AFMG's steps the history run replaces, and the steps it adds. */
  replacedSteps: readonly string[];
  addedSteps: readonly string[];
}

let loading: Promise<Generator> | undefined;

const stale = () => {
  if (!existsSync(bundlePath)) return true;
  const built = statSync(bundlePath).mtimeMs;
  return [`${root}src/entry.ts`, `${root}src/headless/dialog.ts`, `${root}scripts/build.ts`, `${root}vendor/afmg/services/versioning.ts`].some((source) => statSync(source).mtimeMs > built);
};

/** AFMG's generator, loaded once. */
export function loadGenerator(): Promise<Generator> {
  return (loading ??= (async () => {
    if (stale()) await buildBundle();
    const bundle = (await import(pathToFileURL(bundlePath).href)) as { generateWorld: GenerateWorld; REPLACED_STEPS: string[]; ADDED_STEPS: string[] } & Omit<Generator, 'generate' | 'replacedSteps' | 'addedSteps'>;
    return {
      generate: bundle.generateWorld,
      templateIds: bundle.templateIds,
      templates: bundle.templates,
      afmgStepIds: bundle.afmgStepIds,
      historyStepIds: bundle.historyStepIds,
      replacedSteps: bundle.REPLACED_STEPS,
      addedSteps: bundle.ADDED_STEPS,
    };
  })());
}
