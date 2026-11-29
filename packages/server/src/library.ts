/**
 * The library of worlds (phase 7B): one folder, one SQLite file per world, named by the world's ID, and a trash
 * folder inside it. Deleting a world moves its file to the trash; a file is removed for good only by deleting it from
 * the trash, or by emptying the trash. Nothing empties the trash on its own.
 *
 * The library knows files, not what is open: opening, and refusing to trash the open world, are the server's
 * (`WorldHost`).
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ImportReport, World, WorldListItem, WorldOrigin } from '@worldsim/core';
import { type ExtraKey, WorldStore } from './storage.ts';

/** Raised for a request on the library that cannot be done; `status` is the HTTP status it answers with. */
export class LibraryError extends Error {
  readonly status: 400 | 404 | 409;
  constructor(message: string, status: 400 | 404 | 409 = 400) {
    super(message);
    this.name = 'LibraryError';
    this.status = status;
  }
}

const FILE = /^world-(\d+)\.sqlite$/;
const ID = /^world-(\d+)$/;

/** The time, as the library writes it. Read here, in the server: core never reads a clock. */
export type Now = () => Date;

export class WorldLibrary {
  readonly folder: string;
  readonly trashFolder: string;
  private readonly now: Now;

  constructor(folder: string, { now = () => new Date() }: { now?: Now } = {}) {
    this.folder = folder;
    this.trashFolder = join(folder, 'trash');
    this.now = now;
    mkdirSync(this.trashFolder, { recursive: true });
  }

  /** The file a world in the library has, whether or not it exists. Throws for a string that is not a world ID. */
  pathOf(id: string, { trash = false } = {}): string {
    if (!ID.test(id)) throw new LibraryError(`"${id}" is not a world ID; world IDs look like world-3`, 404);
    return join(trash ? this.trashFolder : this.folder, `${id}.sqlite`);
  }

  has(id: string, { trash = false } = {}): boolean {
    return ID.test(id) && existsSync(this.pathOf(id, { trash }));
  }

  private require(id: string, { trash = false } = {}): string {
    const path = this.pathOf(id, { trash });
    if (!existsSync(path)) throw new LibraryError(trash ? `the trash holds no world "${id}"` : `the library holds no world "${id}"`, 404);
    return path;
  }

  private ids(folder: string): number[] {
    return readdirSync(folder).flatMap((name) => {
      const match = FILE.exec(name);
      return match ? [Number(match[1])] : [];
    });
  }

  /** A new world ID: one more than any in the library or the trash, so no ID is reused while its world can come back. */
  private nextId(): string {
    return `world-${Math.max(0, ...this.ids(this.folder), ...this.ids(this.trashFolder)) + 1}`;
  }

  /**
   * Moves the one world file of before phase 7B into the library as `world-1`, if the library and its trash are empty
   * and the file holds a world. Answers whether it did.
   */
  adopt(oldPath: string): boolean {
    if (this.ids(this.folder).length > 0 || this.ids(this.trashFolder).length > 0 || !existsSync(oldPath)) return false;
    const store = new WorldStore(oldPath);
    const usable = store.hasWorld();
    store.close();
    if (!usable) return false;
    renameSync(oldPath, this.pathOf('world-1'));
    return true;
  }

  /** Every world in the library, or in the trash, last opened first, then newest first. */
  list({ trash = false } = {}): WorldListItem[] {
    const folder = trash ? this.trashFolder : this.folder;
    const items = this.ids(folder).map((number) => this.describe(`world-${number}`, { trash }));
    const when = (item: WorldListItem) => (trash ? item.trashed : item.opened) ?? item.created ?? '';
    return items.sort((a, b) => when(b).localeCompare(when(a)) || Number(ID.exec(b.id)![1]) - Number(ID.exec(a.id)![1]));
  }

  /** One world as the list shows it, read without loading the world. */
  describe(id: string, { trash = false } = {}): WorldListItem {
    const path = this.require(id, { trash });
    const store = new WorldStore(path);
    try {
      const info = store.loadInfo();
      const extra = (key: ExtraKey) => store.readExtra(key);
      const origin = extra('origin') as WorldOrigin | undefined;
      const [created, opened, trashed] = (['created', 'opened', 'trashed'] as const).map((key) => extra(key) as string | undefined);
      return {
        id,
        name: info.name,
        ...(origin !== undefined && { origin }),
        settlements: store.count('settlement'),
        cells: store.count('cell'),
        width: info.width,
        height: info.height,
        ...(created !== undefined && { created }),
        ...(opened !== undefined && { opened }),
        ...(trashed !== undefined && { trashed }),
        bytes: statSync(path).size,
      };
    } finally {
      store.close();
    }
  }

  /** Stores a new world under a new ID, with where it came from. */
  create(world: World, report: ImportReport, origin: WorldOrigin): string {
    const id = this.nextId();
    const store = new WorldStore(this.pathOf(id));
    try {
      store.save(world, report);
      store.writeExtra('origin', origin);
      store.writeExtra('created', this.now().toISOString());
    } finally {
      store.close();
    }
    return id;
  }

  /** Opens a world's file, and records that it was opened. The caller closes it. */
  openStore(id: string): WorldStore {
    const store = new WorldStore(this.require(id));
    store.writeExtra('opened', this.now().toISOString());
    return store;
  }

  /** The world most recently opened, if any world was ever opened. */
  lastOpened(): string | undefined {
    return this.list().find((item) => item.opened !== undefined)?.id;
  }

  /**
   * Copies a world to a new ID, with its clock, avatar and origin. `from` is the world's open store when it is
   * open, so that the copy is consistent; otherwise the file is opened for the copy.
   */
  copy(id: string, from?: WorldStore): string {
    const source = from ?? new WorldStore(this.require(id));
    const copyId = this.nextId();
    try {
      source.copyTo(this.pathOf(copyId));
    } finally {
      if (!from) source.close();
    }
    const copy = new WorldStore(this.pathOf(copyId));
    try {
      copy.writeExtra('created', this.now().toISOString());
      copy.removeExtra('opened', 'trashed');
    } finally {
      copy.close();
    }
    return copyId;
  }

  /** Moves a world to the trash. The server refuses this for the open world before it gets here. */
  trash(id: string): void {
    const path = this.require(id);
    const store = new WorldStore(path);
    try {
      store.writeExtra('trashed', this.now().toISOString());
    } finally {
      store.close();
    }
    renameSync(path, this.pathOf(id, { trash: true }));
  }

  /** Brings a world back from the trash. Answers its ID, which is a new one if its own was taken meanwhile. */
  restore(id: string): string {
    const path = this.require(id, { trash: true });
    const restoredId = this.has(id) ? this.nextId() : id;
    renameSync(path, this.pathOf(restoredId));
    const store = new WorldStore(this.pathOf(restoredId));
    try {
      store.removeExtra('trashed');
    } finally {
      store.close();
    }
    return restoredId;
  }

  /** Deletes a world in the trash for good. */
  purge(id: string): void {
    rmSync(this.require(id, { trash: true }));
  }

  /** Deletes every world in the trash for good. Answers their IDs. */
  emptyTrash(): string[] {
    const ids = this.ids(this.trashFolder).map((number) => `world-${number}`);
    for (const id of ids) this.purge(id);
    return ids;
  }
}
