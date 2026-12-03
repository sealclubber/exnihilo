/**
 * The app (phase 7B): a bar along the top, the screen the address names, and notices. Screens are the library, a
 * new world, the trash, editing a world, and the open world itself.
 *
 * On a server serving one world file (`WORLDSIM_DB`) there is no library: the app is the world view, as the
 * viewer was before.
 */
import { Component, type ReactNode, useCallback } from 'react';
import type { SessionEvent } from '@worldsim/core';
import { closeWorld, copyWorld } from '../api.ts';
import { Notices, useNotices } from './Notices.tsx';
import { go, useRoute } from './router.ts';
import { expectWorld, useSession } from './session.ts';
import { WorldScreen } from './WorldScreen.tsx';
import { LibraryScreen } from './LibraryScreen.tsx';
import { NewWorldScreen } from './NewWorldScreen.tsx';
import { TrashScreen } from './TrashScreen.tsx';
import { EditScreen } from './EditScreen.tsx';

export function App() {
  const route = useRoute();
  const { notices, notify, dismiss } = useNotices();
  const elsewhere = useCallback(
    (event: SessionEvent) => {
      notify(event.worldId === null ? 'The world was closed elsewhere.' : `Opened elsewhere: ${event.name}`);
      if (location.hash.startsWith('#/world')) go({ screen: 'home' });
    },
    [notify],
  );
  const session = useSession(elsewhere);
  const event = session.event;

  let screen: ReactNode;
  if (event === undefined) {
    screen = <p className={session.error ? 'screen-message error' : 'screen-message'}>{session.error ?? 'Connecting to the server…'}</p>;
  } else if (!event.library || route.screen === 'world') {
    // A server serving one file shows its world at every address; with a library, the world is shown when open.
    screen =
      event.worldId === null && event.library ? (
        <div className="screen-message">
          <p>No world is open.</p>
          <button type="button" onClick={() => go({ screen: 'home' })}>
            Go to the library
          </button>
        </div>
      ) : (
        <WorldScreen worldKey={`${event.worldId ?? 'file'}:${session.edits}`} />
      );
  } else if (route.screen === 'home') {
    screen = <LibraryScreen openId={event.worldId} notify={notify} />;
  } else if (route.screen === 'new') {
    screen = <NewWorldScreen notify={notify} />;
  } else if (route.screen === 'trash') {
    screen = <TrashScreen notify={notify} />;
  } else if (route.screen === 'edit') {
    screen = <EditScreen worldId={route.worldId} notify={notify} />;
  } else {
    screen = (
      <div className="screen-message">
        <p>Nothing is at this address.</p>
        <button type="button" onClick={() => go({ screen: 'home' })}>
          Go to the library
        </button>
      </div>
    );
  }

  return (
    <>
      {event?.library && (
        <nav className="app-bar" aria-label="App">
          <a className="brand" href="#/">
            World Sim
          </a>
          <a href="#/">Library</a>
          <a href="#/new">New world</a>
          {event.worldId !== null && (
            <>
              <a href="#/world">Open world: {event.name}</a>
              <a href={`#/worlds/${event.worldId}/edit`}>Edit</a>
              <button
                type="button"
                onClick={() =>
                  copyWorld(event.worldId!).then(
                    (copy) => notify(`Saved a copy: ${copy.name} (${copy.id})`),
                    (error: Error) => notify(error.message, { kind: 'error' }),
                  )
                }
              >
                Save a copy
              </button>
              <button
                type="button"
                onClick={() => {
                  expectWorld(null);
                  closeWorld().then(() => go({ screen: 'home' }), (error: Error) => notify(error.message, { kind: 'error' }));
                }}
              >
                Close world
              </button>
            </>
          )}
        </nav>
      )}
      <ErrorBoundary>{screen}</ErrorBoundary>
      <Notices notices={notices} dismiss={dismiss} />
    </>
  );
}

/** Shows a screen's failure, and a way back to the library, instead of a blank page. */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | undefined }> {
  override state = { error: undefined as Error | undefined };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen-message error">
        <p>Something went wrong: {this.state.error.message}</p>
        <button
          type="button"
          onClick={() => {
            this.setState({ error: undefined });
            go({ screen: 'home' });
          }}
        >
          Back to the library
        </button>
      </div>
    );
  }
}
