/**
 * Editing a world: its details, the names of what is in it, and the history of its edits. Each section is a group
 * of edit kinds; a later phase adds a Terrain section, with the map as its canvas, beside these.
 *
 * Every change is sent as an edit (`POST /api/worlds/:id/edits`); nothing here writes a world any other way.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NamedEntity, TownBundle, WorldEdit, WorldEditLog, WorldListItem, WorldNames } from '@worldsim/core';
import { editWorld, fetchEditLog, fetchWorldItem, fetchWorldNames } from '../api.ts';
import { describeDate, describeEdit, number } from './format.ts';
import type { Notify } from './types.ts';

const KINDS = [
  { key: 'settlements', label: 'Settlements', full: false },
  { key: 'states', label: 'States', full: true },
  { key: 'provinces', label: 'Provinces', full: true },
  { key: 'religions', label: 'Religions', full: false },
  { key: 'rivers', label: 'Rivers', full: false },
] as const;
type KindKey = (typeof KINDS)[number]['key'];
/** The most rows a names table shows at once; a search narrows it. */
const SHOWN = 200;

export function EditScreen({ worldId, notify }: { worldId: string; notify: Notify }) {
  const [item, setItem] = useState<WorldListItem | undefined>();
  const [names, setNames] = useState<WorldNames | undefined>();
  const [log, setLog] = useState<WorldEditLog | undefined>();
  const [error, setError] = useState<string | undefined>();

  const reload = useCallback(() => {
    Promise.all([fetchWorldItem(worldId), fetchWorldNames(worldId), fetchEditLog(worldId)]).then(
      ([nextItem, nextNames, nextLog]) => {
        setItem(nextItem);
        setNames(nextNames);
        setLog(nextLog);
        setError(undefined);
      },
      (failure: Error) => setError(failure.message),
    );
  }, [worldId]);
  useEffect(reload, [reload]);

  /** Sends edits; on success the screen is read again, on refusal the server's reason is shown. */
  const send = useCallback(
    (edits: WorldEdit | WorldEdit[], done?: string) =>
      editWorld(worldId, edits).then(
        () => {
          if (done) notify(done);
          reload();
          return true;
        },
        (failure: Error) => {
          notify(failure.message, { kind: 'error' });
          return false;
        },
      ),
    [worldId, notify, reload],
  );

  if (error) {
    return (
      <section className="screen edit">
        <p className="error">{error}</p>
        <a href="#/">← Library</a>
      </section>
    );
  }
  if (!item || !names || !log) return <p className="screen-message">Loading the world…</p>;

  return (
    <section className="screen edit" aria-label={`Edit ${item.name}`}>
      <header className="screen-head">
        <h2>Edit {item.name}</h2>
        <div className="actions">
          <a href="#/">← Library</a>
        </div>
      </header>
      <Details names={names} send={send} />
      <Names names={names} send={send} />
      <PlaceTown names={names} send={send} />
      <History log={log} />
    </section>
  );
}

type Send = (edits: WorldEdit | WorldEdit[], done?: string) => Promise<boolean>;

function Details({ names, send }: { names: WorldNames; send: Send }) {
  const [name, setName] = useState(names.info.name);
  const [year, setYear] = useState(String(names.info.currentYear));
  const [era, setEra] = useState(names.info.eraName);
  useEffect(() => {
    setName(names.info.name);
    setYear(String(names.info.currentYear));
    setEra(names.info.eraName);
  }, [names]);
  const yearNumber = Number(year);
  const edit: WorldEdit = {
    kind: 'world-info',
    ...(name.trim() !== names.info.name && { name: name.trim() }),
    ...(year.trim() !== '' && yearNumber !== names.info.currentYear && { currentYear: yearNumber }),
    ...(era.trim() !== names.info.eraName && { eraName: era.trim() }),
  };
  const changed = Object.keys(edit).length > 1;
  return (
    <section className="edit-section" aria-label="Details">
      <h3>Details</h3>
      <form
        className="details"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) void send(edit, 'Saved the details.');
        }}
      >
        <label>
          Name <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label>
          Current year <input value={year} inputMode="numeric" onChange={(event) => setYear(event.target.value)} />
        </label>
        <label>
          Era <input value={era} onChange={(event) => setEra(event.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={!changed}>
          Save details
        </button>
      </form>
      <p className="hint">The year and the era are shown with the world; nothing generated reads them yet.</p>
    </section>
  );
}

function Names({ names, send }: { names: WorldNames; send: Send }) {
  const [kind, setKind] = useState<KindKey>('settlements');
  const [query, setQuery] = useState('');
  const full = KINDS.find((entry) => entry.key === kind)!.full;
  const all = names[kind];
  const matching = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    return wanted === '' ? all : all.filter((entity) => entity.name.toLowerCase().includes(wanted) || entity.id.includes(wanted) || entity.fullName?.toLowerCase().includes(wanted));
  }, [all, query]);
  return (
    <section className="edit-section" aria-label="Names">
      <h3>Names</h3>
      <div className="names-tools">
        <div className="tabs" role="tablist">
          {KINDS.map((entry) => (
            <button key={entry.key} type="button" role="tab" aria-selected={entry.key === kind} className={entry.key === kind ? 'active' : undefined} onClick={() => setKind(entry.key)}>
              {entry.label} ({number(names[entry.key].length)})
            </button>
          ))}
        </div>
        <input type="search" placeholder="Search by name or ID" aria-label="Search names" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <p className="hint">Cultures are not renamed here: a culture's name is how the setting pack finds its people, so renaming it would change who lives in its towns.</p>
      <table className="names">
        <thead>
          <tr>
            <th>ID</th>
            <th>Name</th>
            {full && <th>Full name</th>}
          </tr>
        </thead>
        <tbody>
          {matching.slice(0, SHOWN).map((entity) => (
            <NameRow key={entity.id} entity={entity} full={full} send={send} />
          ))}
        </tbody>
      </table>
      {matching.length > SHOWN && <p className="hint">Showing {SHOWN} of {number(matching.length)}; search to narrow the list.</p>}
    </section>
  );
}

/** Puts a town from the city editor where a settlement is. The server checks it; what did not meet is told in the history. */
function PlaceTown({ names, send }: { names: WorldNames; send: Send }) {
  const [town, setTown] = useState<TownBundle | undefined>();
  const [problem, setProblem] = useState<string | undefined>();
  const [at, setAt] = useState('');
  const [busy, setBusy] = useState(false);
  const target = names.settlements.find((entity) => entity.id === at.trim().split(' ')[0]);
  const read = (file: File | undefined) => {
    setTown(undefined);
    setProblem(undefined);
    if (!file) return;
    file.text().then(
      (text) => {
        try {
          const given = JSON.parse(text) as TownBundle;
          if (given?.format !== 'exnihilo-bespoke-city') throw new Error();
          setTown(given);
        } catch {
          setProblem(`${file.name} is not a city exported for exnihilo by the city editor.`);
        }
      },
      (failure: Error) => setProblem(failure.message),
    );
  };
  return (
    <section className="edit-section" aria-label="Place a town">
      <h3>Place a town</h3>
      <p className="hint">
        Puts a town made in the city editor where a settlement is. The settlement keeps its state, culture and routes, and takes the town's name, people and streets. This cannot be undone: copy the world
        first to keep it as it is.
      </p>
      <form
        className="details"
        onSubmit={(event) => {
          event.preventDefault();
          if (!town || !target || busy) return;
          setBusy(true);
          void send({ kind: 'place-town', settlementId: target.id, town }, `${town.brief.name} now stands at ${target.id}.`).then(() => setBusy(false));
        }}
      >
        <label>
          Town file <input type="file" accept=".json,application/json" onChange={(event) => read(event.target.files?.[0])} />
        </label>
        <label>
          Settlement to replace <input list="place-town-settlements" placeholder="settlement-641" value={at} onChange={(event) => setAt(event.target.value)} />
        </label>
        <datalist id="place-town-settlements">
          {names.settlements.map((entity) => (
            <option key={entity.id} value={`${entity.id} ${entity.name}`} />
          ))}
        </datalist>
        <button type="submit" className="primary" disabled={!town || !target || busy}>
          {town && target ? `Put ${town.brief.name} in place of ${target.name}` : 'Place the town'}
        </button>
      </form>
      {problem && <p className="error">{problem}</p>}
    </section>
  );
}

/** One row of names, each editable in place: a change is sent when the field is left or Enter is pressed. */
function NameRow({ entity, full, send }: { entity: NamedEntity; full: boolean; send: Send }) {
  const [name, setName] = useState(entity.name);
  const [fullName, setFullName] = useState(entity.fullName ?? '');
  useEffect(() => {
    setName(entity.name);
    setFullName(entity.fullName ?? '');
  }, [entity]);
  const commit = () => {
    const edit: WorldEdit = { kind: 'rename', entityId: entity.id, name: name.trim() };
    const fullChanged = full && fullName.trim() !== (entity.fullName ?? '') && fullName.trim() !== '';
    if (fullChanged) edit.fullName = fullName.trim();
    if (edit.name === entity.name && !fullChanged) return;
    void send(edit).then((ok) => {
      if (!ok) {
        setName(entity.name);
        setFullName(entity.fullName ?? '');
      }
    });
  };
  const keys = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur();
    if (event.key === 'Escape') {
      setName(entity.name);
      setFullName(entity.fullName ?? '');
    }
  };
  return (
    <tr data-entity={entity.id}>
      <td className="id">{entity.id}</td>
      <td>
        <input aria-label={`Name of ${entity.id}`} value={name} onChange={(event) => setName(event.target.value)} onBlur={commit} onKeyDown={keys} />
      </td>
      {full && (
        <td>
          <input aria-label={`Full name of ${entity.id}`} value={fullName} onChange={(event) => setFullName(event.target.value)} onBlur={commit} onKeyDown={keys} />
        </td>
      )}
    </tr>
  );
}

function History({ log }: { log: WorldEditLog }) {
  return (
    <section className="edit-section" aria-label="History">
      <h3>History</h3>
      {log.total === 0 ? (
        <p className="hint">No edits yet.</p>
      ) : (
        <ol className="history" reversed>
          {log.items.map((logged) => (
            <li key={logged.number} data-edit={logged.number}>
              <span className="when">{describeDate(logged.at)}</span> {describeEdit(logged)}
            </li>
          ))}
        </ol>
      )}
      {log.total > log.items.length && <p className="hint">The {number(log.items.length)} most recent of {number(log.total)} edits.</p>}
    </section>
  );
}
