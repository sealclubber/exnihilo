/**
 * The HTTP API. The server owns the world and the browser views it; the only
 * things a browser can change are the clock and the avatar.
 */
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { WorldOptionsError, makeSeed } from '@worldsim/worldgen';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import {
  type ApiError,
  type AvatarPerception,
  type AvatarReport,
  type AvatarState,
  AvatarError,
  GRID_GENERATOR,
  STAGED_GENERATOR,
  generateLayout,
  leaveBuilding,
  perceive,
  spawnAvatar,
  stopAvatar,
  walkToBuilding,
  walkToPoint,
  type HouseholdNow,
  LayoutPathError,
  LifeError,
  type ImportReport,
  type OccupantsNow,
  type OutsiderDetail,
  type OutsidersToday,
  type PersonNow,
  type PersonPlan,
  type Region,
  type TripsWindow,
  dayOf,
  type SettingPack,
  type SettlementBrief,
  type SettlementDraw,
  type World,
  type WorldList,
  AfmgImportError,
  EditError,
  importAfmg,
  drawOf,
  expectedTravellers,
  packLabels,
} from '@worldsim/core';
import { type CityFilters, type CityView, type PageRequest, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './cities.ts';
import { AvatarKeeper } from './avatar.ts';
import { ClockError, WorldClock } from './clock.ts';
import { Drafts, type DraftsOptions } from './drafts.ts';
import { WorldHost } from './host.ts';
import { LibraryError } from './library.ts';
import { WorldSession } from './session.ts';
import { historyOverview } from './views.ts';

type Query = Record<string, string | string[] | undefined>;

const FILTERS = ['district', 'occupation', 'category', 'household', 'workplace', 'status', 'kind', 'type', 'q'] as const;

function send(reply: FastifyReply, status: number, error: string) {
  const body: ApiError = { error };
  return reply.code(status).send(body);
}

/** Reads offset and limit from a query, or says what is wrong with them. */
function pageOf(query: Query): PageRequest | string {
  const read = (name: string, fallback: number, min: number, max: number): number | string => {
    const text = query[name];
    if (text === undefined) return fallback;
    const value = Number(text);
    if (typeof text !== 'string' || !/^\d+$/.test(text) || value < min || value > max) {
      return `${name} must be a whole number from ${min} to ${max}`;
    }
    return value;
  };
  const offset = read('offset', 0, 0, Number.MAX_SAFE_INTEGER);
  if (typeof offset === 'string') return offset;
  const limit = read('limit', DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if (typeof limit === 'string') return limit;
  return { offset, limit };
}

function filtersOf(query: Query): CityFilters {
  const filters: CityFilters = {};
  for (const name of FILTERS) {
    const value = query[name];
    if (typeof value === 'string' && value !== '') filters[name] = value;
  }
  return filters;
}

export interface AppOptions {
  /** The world clock. Left out, a clock of its own is made that starts paused at day 1 and is not stored. */
  clock?: WorldClock;
  /** The avatar. Left out, there is none until one is spawned, and it is not stored. */
  avatar?: AvatarKeeper;
}

/** The largest body accepted: an AFMG export posted to the library (Lomia's is 7 MB; one of 100,000 points, 75 MB). */
export const MAX_UPLOAD = 200 * 1024 * 1024;

/** The layout generators a request may name. */
const LAYOUT_GENERATORS = [GRID_GENERATOR, STAGED_GENERATOR] as const;

/** The longest window of game time one request for trips may cover. */
export const MAX_TRIP_WINDOW = 2 * 86_400;

/** Reads a number from a query, or gives the fallback when it is absent. Returns a message when it is not a number. */
function numberOf(query: Query, name: string, fallback: number): number | string {
  const text = query[name];
  if (text === undefined || text === '') return fallback;
  const value = Number(text);
  return typeof text === 'string' && Number.isFinite(value) ? value : `${name} must be a number`;
}

export function buildApp(world: World, report: ImportReport, pack: SettingPack, options: AppOptions = {}): FastifyInstance {
  const clock = options.clock ?? new WorldClock({ now: () => Date.now(), rates: pack.time.rates, defaultRate: pack.time.defaultRate });
  const avatar = options.avatar ?? new AvatarKeeper();
  return buildServer(WorldHost.single(new WorldSession({ worldId: null, world, report, pack, clock, avatar }), pack), pack);
}

export interface ServerOptions {
  drafts?: DraftsOptions;
  /** The built client (`packages/client/dist`), served at `/` beside the API, for `npm start`. */
  client?: string;
}

/** Routes that serve the open world, and answer 409 when none is open. */
const WORLD_ROUTES = /^\/api\/(world|map|history|settlements|clock|avatar)(\/|\?|$)/;
const NO_WORLD = 'no world is open; open one from /api/worlds';

/**
 * The API over a host: the library's routes, and the open world's. Every world route reads the session open when the
 * request comes in, so opening another world takes effect at once.
 */
export function buildServer(host: WorldHost, pack: SettingPack, options: ServerOptions = {}): FastifyInstance {
  const app = Fastify({ bodyLimit: MAX_UPLOAD });
  if (options.client !== undefined) void app.register(fastifyStatic, { root: options.client, prefix: '/' });
  const drafts = new Drafts(host, { ...(pack.history && { history: pack.history }), ...options.drafts });
  app.addHook('onClose', async () => drafts.shutDown());
  // For tests: how many draft workers are running.
  app.decorate('drafts', drafts);
  const s = () => host.current() as WorldSession;
  const labels = JSON.stringify(packLabels(pack));

  // The viewer is served from another origin, often another machine. A browser asks leave
  // before it posts from one; the clock's controls are the only things that can be posted to.
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Access-Control-Allow-Origin', '*');
    if (request.method === 'OPTIONS') {
      return reply.header('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE').header('Access-Control-Allow-Headers', 'Content-Type').code(204).send();
    }
    if (WORLD_ROUTES.test(request.url) && host.current() === undefined) return send(reply, 409, NO_WORLD);
  });

  // ---- The clock ----------------------------------------------------------------------
  app.get('/api/clock', (_request, reply) => reply.send(s().clock.read()));
  const control = (path: string, change: (body: Record<string, unknown>) => unknown) => {
    app.post<{ Body: unknown }>(`/api/clock/${path}`, (request, reply) => {
      try {
        const body = typeof request.body === 'object' && request.body !== null ? (request.body as Record<string, unknown>) : {};
        return reply.send(change(body));
      } catch (error) {
        if (error instanceof ClockError) return send(reply, 400, error.message);
        throw error;
      }
    });
  };
  control('run', () => s().clock.run());
  control('pause', () => s().clock.pause());
  control('rate', (body) => s().clock.setRate(typeof body.rate === 'number' ? body.rate : NaN));
  control('time', (body) => s().clock.setTime(typeof body.gameTime === 'number' ? body.gameTime : NaN));
  // Viewers hear of every change at once over a socket: the state on connecting, then each new state.
  void app.register(websocket);
  void app.register(async (scope) => {
    scope.get('/api/clock/stream', { websocket: true }, (socket) => {
      s().track(socket);
      socket.send(JSON.stringify(s().clock.read()));
      const stop = s().clock.subscribe((state) => socket.send(JSON.stringify(state)));
      socket.on('close', stop);
    });
  });

  // ---- The avatar ---------------------------------------------------------------------
  // The avatar is never stepped: the server keeps its state and the viewer is sent that state,
  // a resting place or a trip, and works out the position itself as it does for residents.
  const reportAvatar = (): AvatarReport => ({ avatar: s().avatar.read() ?? null });
  const NO_AVATAR = 'there is no avatar yet: spawn one first, with POST /api/avatar/spawn';
  app.get('/api/avatar', (_request, reply) => reply.send(reportAvatar()));
  const pointOf = (value: unknown): [number, number] | undefined =>
    Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'number' && Number.isFinite(part)) ? [value[0] as number, value[1] as number] : undefined;
  /** An action on the avatar: given what was posted and the game time, the new state, or a message saying what was wrong with the request. */
  const act = (path: string, change: (body: Record<string, unknown>, time: number) => AvatarState | string) => {
    app.post<{ Body: unknown }>(`/api/avatar/${path}`, (request, reply) => {
      try {
        const body = typeof request.body === 'object' && request.body !== null ? (request.body as Record<string, unknown>) : {};
        const result = change(body, s().clock.read().gameTime);
        if (typeof result === 'string') return send(reply, 400, result);
        s().avatar.set(result);
        return reply.send(reportAvatar());
      } catch (error) {
        // An action that makes no sense as things stand is refused, with the reason.
        if (error instanceof AvatarError) return send(reply, 409, error.message);
        throw error;
      }
    });
  };
  /** An action that needs an avatar to act on, and the town it is in. */
  const actOn = (path: string, change: (state: AvatarState, view: CityView, body: Record<string, unknown>, time: number) => AvatarState | string) => {
    act(path, (body, time) => {
      const state = s().avatar.read();
      if (!state) throw new AvatarError(NO_AVATAR);
      return change(state, s().cities.get(s().briefs.get(state.settlementId) as SettlementBrief), body, time);
    });
  };
  act('spawn', (body) => {
    const brief = typeof body.settlementId === 'string' ? s().briefs.get(body.settlementId) : undefined;
    if (!brief) return `spawning needs a settlementId that exists; "${String(body.settlementId)}" does not`;
    const point = pointOf(body.point);
    if (!point) return 'spawning needs a point: [x, y] in metres on the town map';
    return spawnAvatar(s().cities.get(brief).avatarTown, point);
  });
  actOn('walk-to-point', (state, view, body, time) => {
    const point = pointOf(body.point);
    if (!point) return 'walking to a street point needs a point: [x, y] in metres on the town map';
    return walkToPoint(state, view.avatarTown, point, time, pack.avatar.walkingSpeed);
  });
  actOn('walk-to-building', (state, view, body, time) => {
    if (typeof body.buildingId !== 'string') return 'walking to a building needs a buildingId';
    return walkToBuilding(state, view.avatarTown, body.buildingId, time, pack.avatar.walkingSpeed);
  });
  actOn('stop', (state, _view, _body, time) => stopAvatar(state, time));
  actOn('leave', (state, view, _body, time) => leaveBuilding(state, view.avatarTown, time));
  app.get<{ Querystring: Query }>('/api/avatar/perception', (request, reply) => {
    const state = s().avatar.read();
    if (!state) return send(reply, 409, NO_AVATAR);
    const time = numberOf(request.query, 'time', s().clock.read().gameTime);
    if (typeof time === 'string') return send(reply, 400, time);
    const view = s().cities.get(s().briefs.get(state.settlementId) as SettlementBrief);
    const seen = perceive(state, view.life, pack.avatar.perceptionRadius, time);
    const { settlementId } = state;
    const body: AvatarPerception =
      seen.where === 'building'
        ? {
            where: 'building',
            time,
            settlementId,
            buildingId: seen.buildingId,
            buildingType: view.buildingTypes([seen.buildingId])[seen.buildingId] as string,
            occupants: seen.occupants.map((occupant) => ({ ...occupant, person: view.anyone(occupant.personId)! })),
          }
        : {
            where: 'street',
            time,
            settlementId,
            point: seen.point,
            radius: seen.radius,
            nearby: seen.nearby.map((entry) => ({ ...entry, person: view.anyone(entry.personId)! })),
            buildings: view.buildingTypes(seen.nearby.flatMap((entry) => (entry.kind === 'walking' ? [entry.fromBuildingId, entry.toBuildingId] : [entry.buildingId]))),
          };
    return reply.send(body);
  });
  // Viewers hear of avatar changes the way they hear of clock changes.
  void app.register(async (scope) => {
    scope.get('/api/avatar/stream', { websocket: true }, (socket) => {
      s().track(socket);
      socket.send(JSON.stringify(reportAvatar()));
      const stop = s().avatar.subscribe(() => socket.send(JSON.stringify(reportAvatar())));
      socket.on('close', stop);
    });
  });

  const json = 'application/json; charset=utf-8';
  app.get('/api/world', (_request, reply) => reply.type(json).send(s().summary));
  app.get('/api/map', (_request, reply) => reply.type(json).send(s().geometry));
  app.get('/api/pack', (_request, reply) => reply.type(json).send(labels));
  // The year slider (phase H1): the years a world's history kept, and the world as it stood in one of them.
  const NO_HISTORY = 'this world has no history: it was made without a run-to year';
  app.get('/api/history', (_request, reply) => {
    const overview = historyOverview(s().world);
    return overview ? reply.send(overview) : send(reply, 404, NO_HISTORY);
  });
  app.get<{ Params: { year: string } }>('/api/history/:year', (request, reply) => {
    const year = Number(request.params.year);
    if (!Number.isInteger(year) || year < 0) return send(reply, 400, `the year must be a whole number of 0 or more, but is "${request.params.year}"`);
    const frame = s().historyAt(year);
    return frame ? reply.send(frame) : send(reply, 404, NO_HISTORY);
  });
  app.get('/api/settlements', (_request, reply) => reply.type(json).send(s().settlements));
  app.get<{ Params: { id: string } }>('/api/settlements/:id', (request, reply) => {
    const brief = s().briefs.get(request.params.id);
    if (!brief) return send(reply, 404, `no settlement has the ID "${request.params.id}"`);
    return reply.send(brief);
  });

  // Why visitors come here: the draw with its terms, worked out from the brief and the pack.
  app.get<{ Params: { id: string } }>('/api/settlements/:id/draw', (request, reply) => {
    const brief = s().briefs.get(request.params.id);
    if (!brief) return send(reply, 404, `no settlement has the ID "${request.params.id}"`);
    const quarter = pack.districts.kinds.find((kind) => kind.whenDraw !== undefined);
    const draw = drawOf(brief, pack);
    const body: SettlementDraw = {
      draw,
      expectedTravellers: expectedTravellers(brief, pack),
      ...(quarter?.whenDraw !== undefined && { quarterAt: quarter.whenDraw }),
      hasQuarter: quarter?.whenDraw !== undefined && draw.total >= quarter.whenDraw,
    };
    return reply.send(body);
  });

  // Cities are generated when first asked for. Each handler below receives the city already made.
  type CityRoute = { Params: { id: string; record?: string }; Querystring: Query };
  const city = (path: string, handle: (view: CityView, query: Query, record: string) => unknown | string) => {
    app.get<CityRoute>(`/api/settlements/:id/city${path}`, (request, reply) => {
      const brief = s().briefs.get(request.params.id);
      if (!brief) return send(reply, 404, `no settlement has the ID "${request.params.id}"`);
      const page = pageOf(request.query);
      if (typeof page === 'string') return send(reply, 400, page);
      const result = handle(s().cities.get(brief), request.query, request.params.record ?? '');
      if (result === undefined) return send(reply, 404, `${brief.id} has no record with the ID "${request.params.record}"`);
      return reply.send(result);
    });
  };
  city('', (view) => view.city.summary);
  city('/people', (view, query) => view.listPeople(filtersOf(query), pageOf(query) as PageRequest));
  city('/households', (view, query) => view.listHouseholds(filtersOf(query), pageOf(query) as PageRequest));
  city('/buildings', (view, query) => view.listBuildings(filtersOf(query), pageOf(query) as PageRequest));
  city('/districts', (view, query) => view.listDistricts(pageOf(query) as PageRequest));
  city('/building-types', (view) => view.allBuildingTypes);
  city('/households/:record', (view, _query, record) => view.household(record));
  city('/buildings/:record', (view, _query, record) => view.building(record));

  // The town's layout, generated with the city and kept in memory beside it.
  // Asked for by generator, it is that generator's layout of the same town, made for the asking and not kept:
  // a way to compare the two. Residents walk the pack's layout whatever is asked for here.
  app.get<{ Params: { id: string }; Querystring: Query }>('/api/settlements/:id/layout', (request, reply) => {
    const brief = s().briefs.get(request.params.id);
    if (!brief) return send(reply, 404, `no settlement has the ID "${request.params.id}"`);
    const { generator } = request.query;
    if (generator === undefined) return reply.send(s().cities.get(brief).layout);
    const wanted = LAYOUT_GENERATORS.find((name) => name === generator);
    if (wanted === undefined) return send(reply, 400, `generator must be one of ${LAYOUT_GENERATORS.join(', ')}; "${String(generator)}" is not`);
    const view = s().cities.get(brief);
    // A layout made for comparing is sent unchecked: the staged generator does not yet keep every rule about
    // district ground in every town, and the town is worth seeing all the same. Nobody walks it.
    return reply.send(view.layout.summary.generator === wanted ? view.layout : generateLayout(view.city, brief, pack, { generator: wanted, check: false }));
  });
  app.get<{ Params: { id: string }; Querystring: Query }>('/api/settlements/:id/layout/path', (request, reply) => {
    const brief = s().briefs.get(request.params.id);
    if (!brief) return send(reply, 404, `no settlement has the ID "${request.params.id}"`);
    const { from, to } = request.query;
    if (typeof from !== 'string' || typeof to !== 'string' || from === '' || to === '') {
      return send(reply, 400, 'a path needs two lots: from and to');
    }
    try {
      return reply.send(s().cities.get(brief).path(from, to));
    } catch (error) {
      if (error instanceof LayoutPathError) return send(reply, 404, `${brief.id}: ${error.message}`);
      throw error;
    }
  });

  // ---- Daily life ---------------------------------------------------------------------------
  // Plans and whereabouts are derived when asked for. A request may name a game time; left out, it is the clock's.
  type LifeRoute = { Params: { id: string; record?: string }; Querystring: Query };
  const life = (path: string, handle: (view: CityView, query: Query, record: string) => unknown) => {
    app.get<LifeRoute>(`/api/settlements/:id/life${path}`, (request, reply) => {
      const brief = s().briefs.get(request.params.id);
      if (!brief) return send(reply, 404, `no settlement has the ID "${request.params.id}"`);
      try {
        const result = handle(s().cities.get(brief), request.query, request.params.record ?? '');
        return typeof result === 'string' ? send(reply, 400, result) : reply.send(result);
      } catch (error) {
        if (error instanceof LifeError) return send(reply, 404, `${brief.id}: ${error.message}`);
        throw error;
      }
    });
  };
  const timeOf = (query: Query) => numberOf(query, 'time', s().clock.read().gameTime);
  const round = (value: number) => Math.round(value * 10) / 10;

  life('/trips', (view, query): TripsWindow | string => {
    const from = numberOf(query, 'from', NaN);
    const to = numberOf(query, 'to', NaN);
    if (typeof from === 'string' || typeof to === 'string') return typeof from === 'string' ? from : (to as string);
    if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return 'a window of trips needs from and to, with to after from';
    if (to - from > MAX_TRIP_WINDOW) return `a window of trips may cover at most ${MAX_TRIP_WINDOW} game seconds`;
    const edges = ['minX', 'minY', 'maxX', 'maxY'].map((name) => numberOf(query, name, NaN));
    const bad = edges.find((edge) => typeof edge === 'string');
    if (bad !== undefined) return bad as string;
    const given = edges.filter((edge) => !Number.isNaN(edge)).length;
    if (given !== 0 && given !== 4) return 'a region needs all of minX, minY, maxX and maxY';
    const [minX, minY, maxX, maxY] = edges as number[];
    const region: Region | undefined = given === 4 ? { minX: minX as number, minY: minY as number, maxX: maxX as number, maxY: maxY as number } : undefined;
    // Coordinates are sent to the nearest tenth of a metre, which is plenty for a dot on a map.
    // Each comes with the person's name and the role that colours them, so the viewer need not ask who anyone is.
    const trips = view.life.trips(from, to, region).map((trip) => ({ ...trip, ...view.seen(trip.personId), length: round(trip.length), points: trip.points.map(([x, y]): [number, number] => [round(x), round(y)]) }));
    // The wander, not positions: whoever is out of doors in the window, and the points and times of their moving about
    // in it. Points are sent to the nearest centimetre, so that someone beside a wall is not shown inside it.
    const exact = (value: number) => Math.round(value * 100) / 100;
    const outside = view.life.outsideStays(from, to, region).map((stay) => ({
      ...stay,
      ...view.seen(stay.personId),
      wander: { times: stay.wander.times, points: stay.wander.points.map(([x, y]): [number, number] => [exact(x), exact(y)]) },
    }));
    return { from, to, trips, outside };
  });
  life('/summary', (view, query) => {
    const day = numberOf(query, 'day', dayOf(s().clock.read().gameTime));
    return typeof day === 'string' ? day : Number.isInteger(day) ? view.life.daySummary(day) : 'day must be a whole number';
  });
  life('/people/:record/plan', (view, query, record): PersonPlan | string => {
    const day = numberOf(query, 'day', dayOf(s().clock.read().gameTime));
    if (typeof day === 'string' || !Number.isInteger(day)) return 'day must be a whole number';
    const plan = view.life.plan(record, day);
    const named = plan.activities.flatMap((activity) => (activity.kind === 'travel' ? [activity.fromBuildingId, activity.toBuildingId] : activity.kind === 'street' ? [] : [activity.buildingId]));
    return { person: view.anyone(record)!, plan, buildings: view.buildingTypes(named) };
  });
  life('/people/:record/now', (view, query, record): PersonNow | string => {
    const time = timeOf(query);
    if (typeof time === 'string') return time;
    const whereabouts = view.life.whereabouts(record, time);
    const named = whereabouts.kind === 'travel' ? [whereabouts.fromBuildingId, whereabouts.toBuildingId] : whereabouts.kind === 'street' || whereabouts.kind === 'away' ? [] : [whereabouts.buildingId];
    return { time, person: view.anyone(record)!, whereabouts, buildings: view.buildingTypes(named) };
  });
  life('/buildings/:record/occupants', (view, query, record): OccupantsNow | string => {
    const time = timeOf(query);
    if (typeof time === 'string') return time;
    const occupants = view.life.occupants(record, time).map((occupant) => ({ ...occupant, person: view.anyone(occupant.personId)! }));
    return { time, buildingId: record, open: view.life.isOpen(record, time), hours: view.life.openingHours(record, dayOf(time)), occupants, guests: view.guestsOf(record, dayOf(time)) };
  });
  // Outsiders: who is in town on a day, and one of them at a moment.
  life('/outsiders', (view, query): OutsidersToday | string => {
    const day = numberOf(query, 'day', dayOf(s().clock.read().gameTime));
    return typeof day === 'string' || !Number.isInteger(day) ? 'day must be a whole number' : view.outsidersOn(day);
  });
  life('/outsiders/:record', (view, query, record): OutsiderDetail | string => {
    const time = timeOf(query);
    if (typeof time === 'string') return time;
    const detail = view.outsiderDetail(record, time);
    if (!detail) throw new LifeError(`there is no outsider with the ID "${record}"`);
    return detail;
  });
  life('/households/:record/now', (view, query, record): HouseholdNow | string => {
    const time = timeOf(query);
    if (typeof time === 'string') return time;
    const household = view.householdRecord(record);
    if (!household) throw new LifeError(`there is no household with the ID "${record}"`);
    return { time, householdId: record, members: household.memberIds.map((id) => view.life.whereabouts(id, time)) };
  });

  // ---- The library -------------------------------------------------------------------------
  // Which world is open, for everyone, and the worlds there are. A server serving one file answers 409 to all but
  // the stream.
  void app.register(async (scope) => {
    scope.get('/api/session/stream', { websocket: true }, (socket) => {
      socket.send(JSON.stringify(host.event()));
      const stop = host.subscribe((event) => socket.send(JSON.stringify(event)));
      socket.on('close', stop);
    });
  });
  app.get('/api/session', (_request, reply) => reply.send(host.event()));
  /** A library route: its handler's answer, or the library's refusal with its status. */
  const library = <P extends Record<string, string>>(method: 'GET' | 'POST' | 'DELETE', path: string, handle: (params: P, body: unknown, query: Query) => unknown, status = 200) => {
    app.route<{ Params: P; Body: unknown; Querystring: Query }>({
      method,
      url: path,
      handler: async (request, reply) => {
        try {
          const answer = await handle(request.params as P, request.body, request.query);
          return reply.code(status).type(json).send(typeof answer === 'string' ? answer : JSON.stringify(answer));
        } catch (error) {
          if (error instanceof LibraryError) return send(reply, error.status, error.message);
          if (error instanceof WorldOptionsError || error instanceof EditError) return send(reply, 400, error.message);
          if (error instanceof AfmgImportError) return send(reply, 400, `the file is not an AFMG export the importer can read: ${error.message}`);
          throw error;
        }
      },
    });
  };
  const list = (trash: boolean): WorldList => ({ worlds: host.requireLibrary().list({ trash }), openId: host.current()?.worldId ?? null });
  library('GET', '/api/worlds', () => list(false));
  library<{ id: string }>('GET', '/api/worlds/:id', ({ id }) => host.requireLibrary().describe(id));
  library<{ id: string }>('POST', '/api/worlds/:id/open', ({ id }) => {
    host.open(id);
    return host.event();
  });
  library('POST', '/api/worlds/close', () => {
    host.close();
    return host.event();
  });
  library<{ id: string }>('POST', '/api/worlds/:id/copy', ({ id }, body) => {
    const copyId = host.copy(id);
    // A name for the copy is an edit of it, as every change to a world is.
    const name = typeof body === 'object' && body !== null ? (body as { name?: unknown }).name : undefined;
    if (name !== undefined) host.edit(copyId, { kind: 'world-info', name }, new Date().toISOString());
    return host.requireLibrary().describe(copyId);
  });
  // ---- Edits: every change to a kept world -------------------------------------------------
  library<{ id: string }>('POST', '/api/worlds/:id/edits', ({ id }, body) => {
    host.edit(id, body, new Date().toISOString());
    return host.requireLibrary().describe(id);
  });
  library<{ id: string }>('GET', '/api/worlds/:id/edits', ({ id }, _body, query) => {
    const page = pageOf(query);
    if (typeof page === 'string') throw new LibraryError(page);
    return host.editLog(id, page);
  });
  library<{ id: string }>('GET', '/api/worlds/:id/names', ({ id }) => host.names(id));
  library<{ id: string }>('DELETE', '/api/worlds/:id', ({ id }) => {
    host.trash(id);
    return list(false);
  });
  library('POST', '/api/worlds/import', (_params, body) => {
    const { world, report } = importAfmg(body);
    const id = host.requireLibrary().create(world, report, { kind: 'imported', file: 'an upload' });
    return { world: host.requireLibrary().describe(id), report };
  });
  // ---- Drafts: worlds being made, one at a time ---------------------------------------------
  library('GET', '/api/worldgen/options', () => drafts.options());
  // A fresh seed for the form's dice, made as a new world's seed is made when none is given.
  library('GET', '/api/worldgen/seed', () => ({ seed: makeSeed() }));
  library('POST', '/api/drafts', (_params, body) => drafts.start(body ?? {}), 202);
  library('GET', '/api/drafts/current', () => drafts.current());
  library<{ id: string }>('GET', '/api/drafts/:id/map', ({ id }) => drafts.map(id));
  library<{ id: string }>('GET', '/api/drafts/:id/summary', ({ id }) => drafts.summary(id));
  library<{ id: string }>('POST', '/api/drafts/:id/keep', ({ id }, body) => drafts.keep(id, body));
  library<{ id: string }>('DELETE', '/api/drafts/:id', ({ id }) => {
    drafts.discard(id);
    return {};
  });

  library('GET', '/api/trash', () => list(true));
  library<{ id: string }>('POST', '/api/trash/:id/restore', ({ id }) => host.requireLibrary().describe(host.requireLibrary().restore(id)));
  library<{ id: string }>('DELETE', '/api/trash/:id', ({ id }) => {
    host.requireLibrary().purge(id);
    return list(true);
  });
  library('DELETE', '/api/trash', () => {
    host.requireLibrary().emptyTrash();
    return list(true);
  });

  app.setNotFoundHandler((request, reply) => send(reply, 404, `nothing is served at ${request.method} ${request.url}`));

  return app;
}
