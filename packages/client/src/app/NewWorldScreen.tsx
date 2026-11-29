/**
 * A new world: the form, then a preview of the draft. Every field is random until it is set, and can be put back to
 * random. A ready draft shows its map, its counts and every option as it was used; any rolled value can be pinned
 * before regenerating. Keeping the draft writes it into the library and opens it.
 *
 * The draft lives on the server until it is kept, discarded or replaced, so leaving this screen loses nothing:
 * coming back shows it again.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { DraftStatus, DraftSummary, MapGeometry, ResolvedWorldOptions, WorldOptions, WorldOptionsForm } from '@worldsim/core';
import { discardDraft, fetchDraft, fetchDraftMap, fetchDraftSummary, fetchSeed, keepDraft, startDraft } from '../api.ts';
import { number } from './format.ts';
import { MapPreview } from './MapPreview.tsx';
import { go } from './router.ts';
import { expectWorld } from './session.ts';
import { useWorldOptionsForm } from './templates.ts';
import type { Notify } from './types.ts';

/** How often a draft being made is asked after, in milliseconds. */
const POLL_EVERY = 250;

/** The form's fields as typed: an empty field is random. */
type Fields = Record<'name' | 'seed' | 'template' | 'points' | 'width' | 'height' | 'equator' | 'northPole' | 'southPole' | 'precipitation' | 'states' | 'cultures' | 'towns', string>;
const EMPTY: Fields = { name: '', seed: '', template: '', points: '', width: '', height: '', equator: '', northPole: '', southPole: '', precipitation: '', states: '', cultures: '', towns: '' };

/** The options the fields ask for. A number field that does not read as a number is sent as typed, for the server to refuse by name. */
export function optionsOf(fields: Fields): WorldOptions {
  const value = (text: string) => (text.trim() === '' ? undefined : Number.isFinite(Number(text)) ? Number(text) : (text as unknown as number));
  const options: Record<string, unknown> = {};
  if (fields.name.trim() !== '') options.name = fields.name.trim();
  if (fields.seed.trim() !== '') options.seed = fields.seed.trim();
  if (fields.template !== '') options.template = fields.template;
  for (const key of ['points', 'width', 'height', 'precipitation', 'states', 'cultures', 'towns'] as const) {
    const given = value(fields[key]);
    if (given !== undefined) options[key] = given;
  }
  const temperature: Record<string, unknown> = {};
  for (const key of ['equator', 'northPole', 'southPole'] as const) {
    const given = value(fields[key]);
    if (given !== undefined) temperature[key] = given;
  }
  if (Object.keys(temperature).length > 0) options.temperature = temperature;
  return options as WorldOptions;
}

/** The fields that pin a resolved option. */
function pinned(fields: Fields, key: keyof ResolvedWorldOptions | 'equator' | 'northPole' | 'southPole', options: ResolvedWorldOptions): Fields {
  if (key === 'equator' || key === 'northPole' || key === 'southPole') return { ...fields, [key]: String(options.temperature[key]) };
  return { ...fields, [key]: String(options[key as Exclude<keyof ResolvedWorldOptions, 'temperature'>]) };
}

type Stage =
  | { kind: 'form' }
  | { kind: 'making'; status: DraftStatus }
  | { kind: 'failed'; status: DraftStatus }
  | { kind: 'ready'; status: DraftStatus; summary: DraftSummary; map: MapGeometry };

export function NewWorldScreen({ notify }: { notify: Notify }) {
  const { form, error: formError } = useWorldOptionsForm();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [stage, setStage] = useState<Stage | undefined>();
  const [refused, setRefused] = useState<string | undefined>();
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  /** Follows a draft until it is ready or failed. */
  const follow = useCallback((status: DraftStatus | null) => {
    if (!live.current) return;
    if (status === null) return setStage({ kind: 'form' });
    if (status.state === 'failed') return setStage({ kind: 'failed', status });
    if (status.state !== 'ready') {
      setStage({ kind: 'making', status });
      setTimeout(() => {
        if (live.current) fetchDraft().then(follow, () => setStage({ kind: 'form' }));
      }, POLL_EVERY);
      return;
    }
    Promise.all([fetchDraftSummary(status.draftId), fetchDraftMap(status.draftId)]).then(
      ([summary, map]) => live.current && setStage({ kind: 'ready', status, summary, map }),
      () => live.current && setStage({ kind: 'form' }),
    );
  }, []);

  // A draft there already is, from before this screen was left, is shown again.
  useEffect(() => {
    fetchDraft().then(follow, () => live.current && setStage({ kind: 'form' }));
  }, [follow]);

  const generate = (options: WorldOptions) => {
    setRefused(undefined);
    startDraft(options).then(follow, (failure: Error) => setRefused(failure.message));
  };
  const keep = (draftId: string, name: string) =>
    keepDraft(draftId, { name }).then(
      ({ worldId }) => {
        expectWorld(worldId);
        notify(`Kept ${name} as ${worldId}.`);
        go({ screen: 'world', address: '' });
      },
      (failure: Error) => notify(failure.message, { kind: 'error' }),
    );
  const discard = (draftId: string) =>
    discardDraft(draftId).then(
      () => setStage({ kind: 'form' }),
      () => setStage({ kind: 'form' }),
    );

  if (formError) return <p className="screen-message error">{formError}</p>;
  if (!form || !stage) return <p className="screen-message">Loading the new-world form…</p>;

  return (
    <section className="screen new-world" aria-label="New world">
      <header className="screen-head">
        <h2>New world</h2>
        <div className="actions">
          <a href="#/">← Library</a>
        </div>
      </header>
      <div className="new-world-columns">
        <OptionsForm form={form} fields={fields} setFields={setFields} busy={stage.kind === 'making'} onGenerate={() => generate(optionsOf(fields))} refused={refused} />
        <div className="draft">
          {stage.kind === 'form' && <p className="hint">Set what you want, leave the rest random, and generate. The world is shown here before it is kept.</p>}
          {stage.kind === 'making' && (
            <p className="making" role="status">
              {stage.status.state === 'generating' ? 'Generating the terrain…' : 'Reading it in…'} {stage.status.seconds.toFixed(1)} s
            </p>
          )}
          {stage.kind === 'failed' && (
            <div className="failed">
              <p className="error">The world could not be made: {stage.status.error}</p>
              <button type="button" onClick={() => discard(stage.status.draftId)}>
                Back to the form
              </button>
            </div>
          )}
          {stage.kind === 'ready' && (
            <Ready
              stage={stage}
              form={form}
              onKeep={(name) => void keep(stage.status.draftId, name)}
              onRegenerate={() => {
                // The same pins, and a new seed.
                const { seed: _seed, ...rest } = optionsOf(fields);
                setFields({ ...fields, seed: '' });
                generate(rest);
              }}
              onDiscard={() => void discard(stage.status.draftId)}
              onPin={(key) => setFields(pinned(fields, key, stage.summary.options))}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function Field({ label, children, random, onRandom }: { label: string; children: ReactNode; random: boolean; onRandom: () => void }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <span className="control">
        {children}
        {!random && (
          <button type="button" className="to-random" title="Back to random" aria-label={`${label}: back to random`} onClick={onRandom}>
            ×
          </button>
        )}
      </span>
    </label>
  );
}

function OptionsForm(props: { form: WorldOptionsForm; fields: Fields; setFields: (fields: Fields) => void; busy: boolean; onGenerate: () => void; refused: string | undefined }) {
  const { form, fields, setFields } = props;
  const set = (key: keyof Fields) => (value: string) => setFields({ ...fields, [key]: value });
  const text = (key: keyof Fields, label: string, placeholder = 'random', range?: { min: number; max: number }) => (
    <Field label={label} random={fields[key] === ''} onRandom={() => set(key)('')}>
      <input
        aria-label={label}
        value={fields[key]}
        placeholder={placeholder}
        {...(range && { inputMode: 'decimal' as const, title: `${number(range.min)} to ${number(range.max)}` })}
        onChange={(event) => set(key)(event.target.value)}
      />
    </Field>
  );
  const { ranges, defaults } = form;
  return (
    <form
      className="world-options"
      onSubmit={(event) => {
        event.preventDefault();
        props.onGenerate();
      }}
    >
      <fieldset>
        <legend>The world</legend>
        {text('name', 'Name')}
        <Field label="Seed" random={fields.seed === ''} onRandom={() => set('seed')('')}>
          <input aria-label="Seed" value={fields.seed} placeholder="random" onChange={(event) => set('seed')(event.target.value)} />
          <button type="button" className="dice" title="A new seed" aria-label="A new seed" onClick={() => fetchSeed().then(({ seed }) => set('seed')(seed), () => undefined)}>
            Roll
          </button>
        </Field>
        <Field label="Heightmap" random={fields.template === ''} onRandom={() => set('template')('')}>
          <select aria-label="Heightmap" value={fields.template} onChange={(event) => set('template')(event.target.value)}>
            <option value="">random</option>
            {form.templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Size" random={fields.points === ''} onRandom={() => set('points')('')}>
          <select aria-label="Size" value={fields.points} onChange={(event) => set('points')(event.target.value)}>
            <option value="">usual ({number(defaults.points)} points)</option>
            {form.sizes.map((size) => (
              <option key={size.points} value={String(size.points)}>
                {number(size.points)} points · about {size.seconds} s, {number(size.megabytes)} MB
              </option>
            ))}
          </select>
        </Field>
        {text('width', 'Width (pixels)', `usual (${number(defaults.width)})`, ranges.width)}
        {text('height', 'Height (pixels)', `usual (${number(defaults.height)})`, ranges.height)}
      </fieldset>
      <fieldset>
        <legend>Climate</legend>
        {text('equator', 'Equator (°C)', 'random', ranges.temperature)}
        {text('northPole', 'North pole (°C)', 'random', ranges.temperature)}
        {text('southPole', 'South pole (°C)', 'random', ranges.temperature)}
        {text('precipitation', 'Rainfall (%)', 'random', ranges.precipitation)}
      </fieldset>
      <fieldset>
        <legend>People</legend>
        <p className="hint">States, cultures and towns are AFMG's placeholders until the world's history is generated.</p>
        {text('states', 'States', 'random', ranges.states)}
        {text('cultures', 'Cultures', 'random', ranges.cultures)}
        {text('towns', 'Towns besides capitals', 'as many as the land supports', ranges.towns)}
      </fieldset>
      {props.refused && <p className="error">{props.refused}</p>}
      <div className="form-actions">
        <button type="submit" className="primary" disabled={props.busy}>
          Generate
        </button>
        <button type="button" onClick={() => setFields(EMPTY)} disabled={props.busy}>
          All random
        </button>
      </div>
    </form>
  );
}

function Ready(props: {
  stage: Extract<Stage, { kind: 'ready' }>;
  form: WorldOptionsForm;
  onKeep: (name: string) => void;
  onRegenerate: () => void;
  onDiscard: () => void;
  onPin: (key: keyof ResolvedWorldOptions | 'equator' | 'northPole' | 'southPole') => void;
}) {
  const { summary, map, status } = props.stage;
  const [name, setName] = useState(summary.name);
  useEffect(() => setName(summary.name), [summary.name]);
  const { options, counts } = summary;
  const templateName = props.form.templates.find((template) => template.id === options.template)?.name ?? options.template;
  const rows: Array<[keyof ResolvedWorldOptions | 'equator' | 'northPole' | 'southPole', string, string]> = [
    ['seed', 'Seed', options.seed],
    ['template', 'Heightmap', templateName],
    ['points', 'Size', `${number(options.points)} points`],
    ['width', 'Width', `${number(options.width)} px`],
    ['height', 'Height', `${number(options.height)} px`],
    ['equator', 'Equator', `${options.temperature.equator} °C`],
    ['northPole', 'North pole', `${options.temperature.northPole} °C`],
    ['southPole', 'South pole', `${options.temperature.southPole} °C`],
    ['precipitation', 'Rainfall', `${options.precipitation}%`],
    ['states', 'States', number(options.states)],
    ['cultures', 'Cultures', number(options.cultures)],
    ['towns', 'Towns besides capitals', options.towns === props.form.ranges.towns.max ? 'as many as the land supports' : number(options.towns)],
  ];
  return (
    <div className="ready">
      <MapPreview map={map} />
      <p className="draft-counts">
        Made in {status.seconds.toFixed(1)} s: {number(counts.cells)} cells, {number(counts.rivers)} rivers, {number(counts.settlements)} settlements, {number(counts.states)} states
        {summary.warnings.length > 0 && `, ${number(summary.warnings.length)} import warnings`}.
      </p>
      <div className="keep">
        <label>
          Name <input aria-label="Name to keep it under" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="button" className="primary" disabled={name.trim() === ''} onClick={() => props.onKeep(name.trim())}>
          Keep
        </button>
        <button type="button" onClick={props.onRegenerate}>
          Regenerate
        </button>
        <button type="button" onClick={props.onDiscard}>
          Discard
        </button>
      </div>
      <table className="resolved">
        <caption>As made. Pin a value to keep it when regenerating.</caption>
        <tbody>
          {rows.map(([key, label, value]) => (
            <tr key={key}>
              <th>{label}</th>
              <td>{value}</td>
              <td>
                <button type="button" aria-label={`Pin ${label}`} onClick={() => props.onPin(key)}>
                  Pin
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
