/**
 * Which world the server has open, for everyone, and the changes to it that viewers are told of. One world is open
 * at a time, or none. A server serving one file (`WORLDSIM_DB`) has no library: its one world is always open.
 */
import type { SessionEvent, SettingPack } from '@worldsim/core';
import { LibraryError, type WorldLibrary } from './library.ts';
import { WorldSession } from './session.ts';

export class WorldHost {
  readonly library: WorldLibrary | undefined;
  private readonly pack: SettingPack;
  private session: WorldSession | undefined;
  private readonly listeners = new Set<(event: SessionEvent) => void>();

  private constructor(pack: SettingPack, library: WorldLibrary | undefined, session: WorldSession | undefined) {
    this.pack = pack;
    this.library = library;
    this.session = session;
  }

  /** A host over a library, with nothing open yet. */
  static ofLibrary(library: WorldLibrary, pack: SettingPack): WorldHost {
    return new WorldHost(pack, library, undefined);
  }

  /** A host with one world that is always open, and no library. */
  static single(session: WorldSession, pack: SettingPack): WorldHost {
    return new WorldHost(pack, undefined, session);
  }

  current(): WorldSession | undefined {
    return this.session;
  }

  event(): SessionEvent {
    return { worldId: this.session?.worldId ?? null, name: this.session?.name ?? null, library: this.library !== undefined };
  }

  /** Calls the listener after every change of world. Returns a function that stops it. */
  subscribe(listener: (event: SessionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private tell(event: SessionEvent): void {
    for (const listener of this.listeners) listener(event);
  }

  requireLibrary(): WorldLibrary {
    if (!this.library) throw new LibraryError('this server serves one world file (WORLDSIM_DB), not a library; start it without WORLDSIM_DB to use the library', 409);
    return this.library;
  }

  /** Opens a world for everyone, closing the one open before. Opening the open world changes nothing. */
  open(id: string): WorldSession {
    const library = this.requireLibrary();
    if (this.session?.worldId === id) return this.session;
    const store = library.openStore(id);
    let next: WorldSession;
    try {
      next = WorldSession.open(store, id, this.pack);
    } catch (error) {
      store.close();
      throw error;
    }
    this.session?.close();
    this.session = next;
    this.tell(this.event());
    return next;
  }

  /** Closes the open world, if any. */
  close(): void {
    this.requireLibrary();
    if (!this.session) return;
    this.session.close();
    this.session = undefined;
    this.tell(this.event());
  }

  /** Moves a world to the trash; the open world is refused. */
  trash(id: string): void {
    const library = this.requireLibrary();
    if (this.session?.worldId === id) throw new LibraryError(`${id} is open; open another world, or close it, before deleting it`, 409);
    library.trash(id);
  }

  /** Copies a world, the open one through its open file. */
  copy(id: string): string {
    const library = this.requireLibrary();
    return library.copy(id, this.session?.worldId === id ? this.session.store : undefined);
  }

  /** Closes the open world for shutdown. */
  shutDown(): void {
    this.session?.close();
    this.session = undefined;
  }
}
