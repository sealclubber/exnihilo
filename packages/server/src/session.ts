/**
 * One open world: everything the API serves about it, built once when it is opened. The world does not change while
 * it is open, except by an edit, after which a new session is built from the stored world and takes this one's
 * clock and avatar.
 */
import { type ClaimTerrain, type HistoryFrame, type ImportReport, type SettingPack, type SettlementBrief, type World, claimTerrainOf, historyFrame } from '@worldsim/core';
import type { WebSocket } from 'ws';
import { AvatarKeeper, fromStore, toStore } from './avatar.ts';
import { CityCache } from './cities.ts';
import { WorldClock } from './clock.ts';
import type { WorldStore } from './storage.ts';
import { mapGeometry, settlementList, worldSummary } from './views.ts';

/** The code a socket of a session is closed with when another world is opened, or this one closed. */
export const WORLD_CLOSED = 4000;

export interface SessionParts {
  /** The library's ID for the world; `null` for a server serving one file. */
  worldId: string | null;
  world: World;
  report: ImportReport;
  pack: SettingPack;
  clock: WorldClock;
  avatar: AvatarKeeper;
  /** The world's file, closed with the session. None for a world served from memory, as tests do. */
  store?: WorldStore;
}

export class WorldSession {
  readonly worldId: string | null;
  readonly world: World;
  readonly report: ImportReport;
  readonly clock: WorldClock;
  readonly avatar: AvatarKeeper;
  readonly store: WorldStore | undefined;
  /** Response bodies, as text. */
  readonly summary: string;
  readonly geometry: string;
  readonly settlements: string;
  readonly briefs: Map<string, SettlementBrief>;
  readonly cities: CityCache;
  private readonly sockets = new Set<WebSocket>();
  /** What the claim search reads of the world's cells, made the first time the year slider asks. */
  private claimTerrain: ClaimTerrain | undefined;

  constructor(parts: SessionParts) {
    this.worldId = parts.worldId;
    this.world = parts.world;
    this.report = parts.report;
    this.clock = parts.clock;
    this.avatar = parts.avatar;
    this.store = parts.store;
    this.summary = JSON.stringify(worldSummary(parts.world, parts.report));
    this.geometry = JSON.stringify(mapGeometry(parts.world));
    this.settlements = JSON.stringify(settlementList(parts.world));
    this.briefs = new Map(parts.world.settlements.map((brief) => [brief.id, brief]));
    this.cities = new CityCache(parts.pack, (id) => parts.store?.loadTown(id));
  }

  /**
   * Opens a stored world: the clock paused where it was left, and the avatar where it was, each written back to the
   * file whenever it changes.
   */
  static open(store: WorldStore, worldId: string | null, pack: SettingPack): WorldSession {
    const clock = new WorldClock({
      now: () => Date.now(),
      rates: pack.time.rates,
      defaultRate: pack.time.defaultRate,
      stored: store.loadClock(),
      save: (state) => store.saveClock(state),
    });
    const avatar = new AvatarKeeper({ stored: fromStore(store.loadAvatar(), pack), save: (state) => store.saveAvatar(toStore(state, pack)) });
    return new WorldSession({ worldId, world: store.loadWorld(), report: store.loadReport(), pack, clock, avatar, store });
  }

  get name(): string {
    return this.world.info.name;
  }

  /** The world's history as it stood in a year, for the year slider; `undefined` for a world without one. */
  historyAt(year: number): HistoryFrame | undefined {
    if (!this.world.history) return undefined;
    return historyFrame(this.world, year, (this.claimTerrain ??= claimTerrainOf(this.world)));
  }

  /** A socket that streams something of this world, closed when the session is. */
  track(socket: WebSocket): void {
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
  }

  /** Stops the clock and closes the streams, and the file unless it is to be kept open. */
  close({ keepStore = false }: { keepStore?: boolean } = {}): void {
    this.clock.stop();
    for (const socket of this.sockets) socket.close(WORLD_CLOSED, 'the world was closed');
    this.sockets.clear();
    if (!keepStore) this.store?.close();
  }
}
