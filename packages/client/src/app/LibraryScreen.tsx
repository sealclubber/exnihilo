/**
 * The library: every world kept, last opened first, the open one marked. A world can be opened, edited, renamed in
 * place, copied or moved to the trash, which can be undone; an AFMG export can be imported as a new world.
 */
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { WorldList, WorldListItem } from '@worldsim/core';
import { copyWorld, editWorld, fetchTrash, fetchWorlds, importWorld, openWorld, restoreWorld, trashWorld } from '../api.ts';
import { describeBytes, describeDate, describeOrigin, number } from './format.ts';
import { go } from './router.ts';
import { expectWorld } from './session.ts';
import type { Notify } from './types.ts';
import { useTemplateNames } from './templates.ts';

export function LibraryScreen({ openId, notify }: { openId: string | null; notify: Notify }) {
  const [list, setList] = useState<WorldList | undefined>();
  const [trashed, setTrashed] = useState(0);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | undefined>();
  const templateName = useTemplateNames();
  const file = useRef<HTMLInputElement>(null);

  const reload = useCallback(() => {
    fetchWorlds().then(
      (next) => {
        setList(next);
        setError(undefined);
      },
      (failure: Error) => setError(failure.message),
    );
    fetchTrash().then((trash) => setTrashed(trash.worlds.length), () => undefined);
  }, []);
  useEffect(reload, [reload, openId]);

  /** Runs an action on a world, showing its failure, and reloads the list. */
  const act = (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    action()
      .catch((failure: Error) => notify(failure.message, { kind: 'error' }))
      .finally(() => {
        setBusy(undefined);
        reload();
      });
  };

  const open = (item: WorldListItem) =>
    act(item.id, async () => {
      expectWorld(item.id);
      await openWorld(item.id);
      go({ screen: 'world', address: '' });
    });
  const trash = (item: WorldListItem) =>
    act(item.id, async () => {
      await trashWorld(item.id);
      notify(`Moved ${item.name} to the trash.`, {
        action: { label: 'Undo', run: () => act(item.id, () => restoreWorld(item.id)) },
        seconds: 12,
      });
    });
  const copy = (item: WorldListItem) =>
    act(item.id, async () => {
      const made = await copyWorld(item.id);
      notify(`Copied ${item.name} as ${made.id}.`);
    });
  const rename = (item: WorldListItem, name: string) => act(item.id, () => editWorld(item.id, { kind: 'world-info', name }));

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    setBusy('import');
    try {
      const exported = JSON.parse(await chosen.text()) as unknown;
      const { world, report } = await importWorld(exported);
      const warnings = report.warnings.length;
      notify(`Imported ${world.name} as ${world.id}${warnings > 0 ? `, with ${number(warnings)} warning${warnings === 1 ? '' : 's'}` : ''}.`, { seconds: 12 });
    } catch (failure) {
      notify(failure instanceof SyntaxError ? `${chosen.name} is not JSON: ${failure.message}` : (failure as Error).message, { kind: 'error' });
    } finally {
      setBusy(undefined);
      reload();
    }
  };

  return (
    <section className="screen library" aria-label="Library">
      <header className="screen-head">
        <h2>Your worlds</h2>
        <div className="actions">
          <button type="button" className="primary" onClick={() => go({ screen: 'new' })}>
            New world
          </button>
          <button type="button" onClick={() => file.current?.click()} disabled={busy === 'import'}>
            {busy === 'import' ? 'Importing…' : 'Import AFMG export…'}
          </button>
          <input ref={file} type="file" accept=".json,application/json" hidden aria-label="AFMG export" onChange={(event) => void importFile(event)} />
          <a className="trash-link" href="#/trash">
            Trash{trashed > 0 ? ` (${trashed})` : ''}
          </a>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      {list && list.worlds.length === 0 && (
        <div className="empty">
          <p>There are no worlds yet. Make one from a seed, or import an export from Azgaar's Fantasy Map Generator.</p>
        </div>
      )}
      {list && list.worlds.length > 0 && (
        <table className="worlds">
          <thead>
            <tr>
              <th>Name</th>
              <th>Made from</th>
              <th className="number">Settlements</th>
              <th>Created</th>
              <th>Last opened</th>
              <th className="number">Size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.worlds.map((item) => (
              <WorldRow
                key={item.id}
                item={item}
                isOpen={item.id === list.openId}
                busy={busy === item.id}
                origin={describeOrigin(item, templateName)}
                onOpen={() => open(item)}
                onRename={(name) => rename(item, name)}
                onCopy={() => copy(item)}
                onTrash={() => trash(item)}
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function WorldRow(props: {
  item: WorldListItem;
  isOpen: boolean;
  busy: boolean;
  origin: string;
  onOpen: () => void;
  onRename: (name: string) => void;
  onCopy: () => void;
  onTrash: () => void;
}) {
  const { item, isOpen, busy } = props;
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(item.name);
  useEffect(() => setName(item.name), [item.name]);
  const finish = (save: boolean) => {
    setRenaming(false);
    const trimmed = name.trim();
    if (save && trimmed !== '' && trimmed !== item.name) props.onRename(trimmed);
    else setName(item.name);
  };
  return (
    <tr data-world={item.id} className={isOpen ? 'open' : undefined}>
      <td className="name">
        {renaming ? (
          <input
            aria-label={`New name for ${item.name}`}
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            onBlur={() => finish(true)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') finish(true);
              if (event.key === 'Escape') finish(false);
            }}
          />
        ) : (
          <button type="button" className="link" title="Rename" onClick={() => setRenaming(true)}>
            {item.name}
          </button>
        )}
        {isOpen && <span className="badge">open</span>}
      </td>
      <td>{props.origin}</td>
      <td className="number">{number(item.settlements)}</td>
      <td>{describeDate(item.created)}</td>
      <td>{describeDate(item.opened)}</td>
      <td className="number">{describeBytes(item.bytes)}</td>
      <td className="row-actions">
        <button type="button" onClick={props.onOpen} disabled={busy}>
          {isOpen ? 'Show' : 'Open'}
        </button>
        <a href={`#/worlds/${item.id}/edit`}>Edit</a>
        <button type="button" onClick={props.onCopy} disabled={busy}>
          Copy
        </button>
        <button type="button" onClick={props.onTrash} disabled={busy || isOpen} title={isOpen ? 'Close or switch worlds before deleting the open one' : 'Move to the trash'}>
          Delete
        </button>
      </td>
    </tr>
  );
}
