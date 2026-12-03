/**
 * The trash: worlds deleted from the library, with when each was deleted. One can be restored, or deleted for good;
 * the trash can be emptied. Deleting for good asks first, naming what will go.
 */
import { useCallback, useEffect, useState } from 'react';
import type { WorldList, WorldListItem } from '@worldsim/core';
import { emptyTrash, fetchTrash, purgeWorld, restoreWorld } from '../api.ts';
import { describeBytes, describeDate, number } from './format.ts';
import type { Notify } from './types.ts';

export function TrashScreen({ notify }: { notify: Notify }) {
  const [list, setList] = useState<WorldList | undefined>();
  const [error, setError] = useState<string | undefined>();
  const reload = useCallback(() => {
    fetchTrash().then(setList, (failure: Error) => setError(failure.message));
  }, []);
  useEffect(reload, [reload]);

  const act = (action: () => Promise<unknown>) =>
    void action()
      .catch((failure: Error) => notify(failure.message, { kind: 'error' }))
      .finally(reload);

  const restore = (item: WorldListItem) =>
    act(async () => {
      const back = await restoreWorld(item.id);
      notify(back.id === item.id ? `Restored ${item.name}.` : `Restored ${item.name} as ${back.id}: its ID had been taken.`);
    });
  const purge = (item: WorldListItem) => {
    if (!window.confirm(`Delete “${item.name}” (${item.id}) for good? This cannot be undone.`)) return;
    act(async () => {
      await purgeWorld(item.id);
      notify(`Deleted ${item.name} for good.`);
    });
  };
  const empty = (worlds: WorldListItem[]) => {
    const names = worlds.map((item) => `“${item.name}”`).join(', ');
    if (!window.confirm(`Delete ${worlds.length === 1 ? 'this world' : `these ${worlds.length} worlds`} for good: ${names}? This cannot be undone.`)) return;
    act(async () => {
      await emptyTrash();
      notify(`Emptied the trash: ${worlds.length} world${worlds.length === 1 ? '' : 's'} deleted for good.`);
    });
  };

  return (
    <section className="screen trash" aria-label="Trash">
      <header className="screen-head">
        <h2>Trash</h2>
        <div className="actions">
          <a href="#/">← Library</a>
          {list && list.worlds.length > 0 && (
            <button type="button" className="danger" onClick={() => empty(list.worlds)}>
              Empty trash
            </button>
          )}
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      {list && list.worlds.length === 0 && <p className="empty">The trash is empty.</p>}
      {list && list.worlds.length > 0 && (
        <table className="worlds">
          <thead>
            <tr>
              <th>Name</th>
              <th className="number">Settlements</th>
              <th>Deleted</th>
              <th className="number">Size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.worlds.map((item) => (
              <tr key={item.id} data-world={item.id}>
                <td className="name">{item.name}</td>
                <td className="number">{number(item.settlements)}</td>
                <td>{describeDate(item.trashed)}</td>
                <td className="number">{describeBytes(item.bytes)}</td>
                <td className="row-actions">
                  <button type="button" onClick={() => restore(item)}>
                    Restore
                  </button>
                  <button type="button" className="danger" onClick={() => purge(item)}>
                    Delete for good
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
