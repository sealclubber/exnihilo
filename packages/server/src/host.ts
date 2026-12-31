/**
 * Which world the server has open, for everyone, and the changes to it that viewers are told of. One world is open
 * at a time, or none. A server serving one file (`WORLDSIM_DB`) has no library: its one world is always open.
 */
import { type SessionEvent, type SettingPack, type WorldEditLog, type WorldNames, EditError, applyEdits, placedTownProblems } from '@worldsim/core';
import { LibraryError, type WorldLibrary } from './library.ts';
import { WorldSession } from './session.ts';
import { WorldStore } from './storage.ts';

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

  /**
   * Applies edits to a world of the library, open or not, all or nothing, and stores them with the log. The open
   * world is served edited at once: its session is built again, keeping its clock and its avatar, and viewers are
   * told.
   */
  edit(id: string, given: unknown, at: string): void {
    const library = this.requireLibrary();
    const edits = Array.isArray(given) ? given : [given];
    if (edits.length === 0) throw new LibraryError('an edit request needs at least one edit');
    const open = this.session?.worldId === id ? this.session : undefined;
    // Checked before the file is opened, which would make an empty one.
    if (!open && !library.has(id)) throw new LibraryError(`the library holds no world "${id}"`, 404);
    const store = open?.store ?? new WorldStore(library.pathOf(id));
    try {
      const before = open?.world ?? store.loadWorld();
      const avatar = open?.avatar.read();
      if (avatar && !applyEdits(before, edits).settlements.some((brief) => brief.id === avatar.settlementId)) {
        throw new EditError(`the avatar is in ${avatar.settlementId}, which the edit would take away; move the avatar first`);
      }
      if (avatar && edits.some((edit) => (edit as { kind?: unknown; settlementId?: unknown } | null)?.kind === 'place-town' && (edit as { settlementId?: unknown }).settlementId === avatar.settlementId)) {
        throw new EditError(`the avatar is in ${avatar.settlementId}, whose streets the edit would replace; move the avatar first`);
      }
      const after = store.edit(edits, at, before, (town, brief) => {
        const problems = placedTownProblems(town, brief, this.pack);
        if (problems.length > 0) throw new EditError(`place-town edit: ${brief.name} breaks the rules of a town: ${problems.slice(0, 3).join('; ')}${problems.length > 3 ? `; and ${problems.length - 3} more` : ''}`);
      });
      if (open) {
        const next = new WorldSession({ worldId: id, world: after, report: open.report, pack: this.pack, clock: open.clock, avatar: open.avatar, store });
        open.close({ keepStore: true });
        this.session = next;
        this.tell({ ...this.event(), edited: true });
      }
    } finally {
      if (!open) store.close();
    }
  }

  /** A world's file, open for reading: the open world's own, or opened for the call. */
  private reading<T>(id: string, read: (store: WorldStore) => T): T {
    const library = this.requireLibrary();
    const open = this.session?.worldId === id ? this.session.store : undefined;
    if (!open && !library.has(id)) throw new LibraryError(`the library holds no world "${id}"`, 404);
    const store = open ?? new WorldStore(library.pathOf(id));
    try {
      return read(store);
    } finally {
      if (!open) store.close();
    }
  }

  /** A world's edit log, newest first. */
  editLog(id: string, page: { offset: number; limit: number }): WorldEditLog {
    return this.reading(id, (store) => ({ worldId: id, ...store.loadEdits(page) }));
  }

  /** What may be renamed in a world, by kind, with each one's name, for the edit screen. */
  names(id: string): WorldNames {
    return this.reading(id, (store) => {
      const world = this.session?.worldId === id ? this.session.world : store.loadWorld();
      const plain = (entity: { id: string; name: string; fullName?: string }) => ({ id: entity.id, name: entity.name, ...(entity.fullName !== undefined && { fullName: entity.fullName }) });
      return {
        worldId: id,
        info: { name: world.info.name, currentYear: world.info.currentYear, eraName: world.info.eraName },
        settlements: world.settlements.map(plain),
        states: world.states.map(plain),
        provinces: world.provinces.map(plain),
        religions: world.religions.map(plain),
        rivers: world.rivers.map(plain),
      };
    });
  }

  /** Closes the open world for shutdown. */
  shutDown(): void {
    this.session?.close();
    this.session = undefined;
  }
}
