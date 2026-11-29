/**
 * Which world the server has open, as React state, kept up to date over `/api/session/stream`. Each change says
 * whether this viewer asked for it, so that a change made elsewhere can be told to the viewer.
 */
import { useEffect, useState } from 'react';
import type { SessionEvent } from '@worldsim/core';
import { fetchSession, watchSession } from '../api.ts';

export interface Session {
  /** What the server said last; undefined until it has answered. */
  event: SessionEvent | undefined;
  /** Counts edits of the open world, so that its views can be built again. */
  edits: number;
  /** Why the server cannot be reached, if it cannot. */
  error: string | undefined;
}

/** World IDs this viewer has just asked to open or close (null), so that the change is not reported as made elsewhere. */
const expected = new Set<string | null>();

/** Says that this viewer asked for the open world to become `worldId`. */
export function expectWorld(worldId: string | null): void {
  expected.add(worldId);
}

export function useSession(onElsewhere: (event: SessionEvent, before: SessionEvent) => void): Session {
  const [session, setSession] = useState<Session>({ event: undefined, edits: 0, error: undefined });
  useEffect(() => {
    let stopped = false;
    let last: SessionEvent | undefined;
    const heard = (event: SessionEvent) => {
      if (stopped) return;
      const before = last;
      last = event;
      if (before !== undefined && before.worldId !== event.worldId) {
        if (expected.has(event.worldId)) expected.delete(event.worldId);
        else onElsewhere(event, before);
      }
      setSession((now) => ({ event, edits: now.edits + (event.edited ? 1 : 0), error: undefined }));
    };
    fetchSession().then(heard, (error: Error) => !stopped && setSession((now) => ({ ...now, error: error.message })));
    const stop = watchSession(heard);
    return () => {
      stopped = true;
      stop();
    };
    // The callback is read once: it only routes and shows a notice.
  }, []);
  return session;
}
