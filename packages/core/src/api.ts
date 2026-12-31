/**
 * Shapes of the server's HTTP responses, shared so the client can type them.
 */
import type { Building, District, Household, Person } from './city/records.ts';
import type { AvatarState } from './avatar/records.ts';
import type { DayPlan, Nearby, Occupant, OpenSpan, OutsideStay, Trip, Whereabouts } from './life/records.ts';
import type { Draw } from './outsiders/draw.ts';
import type { Outsider, Party, Traveller, Vagrant } from './outsiders/records.ts';
import type { AvatarSettings, Calendar } from './pack/schema.ts';
import type { CategoryId } from './pack/schema.ts';
import type { ImportReport, Point, RouteKind, SizeGroup, WorldInfo } from './schema.ts';
import type { ResolvedWorldOptions } from './worldgen-options.ts';
import type { LoggedEdit } from './edit/records.ts';

export interface WorldSummary {
  info: WorldInfo;
  counts: ImportReport['counts'];
  /** For a world made with a run-to year: what the year slider needs. */
  history?: HistoryOverview;
}

export interface SettlementListItem {
  id: string;
  name: string;
  position: Point;
  sizeGroup: SizeGroup;
  isCapital: boolean;
  population: number;
  stateId: string;
}

/** Everything the viewer needs to draw the world map. */
export interface MapGeometry {
  width: number;
  height: number;
  cells: Array<{ id: string; polygon: Point[]; isLand: boolean; stateId: string }>;
  states: Array<{ id: string; name: string; colour?: string; isPlaceholder: boolean }>;
  rivers: Array<{ id: string; name: string; points: Point[] }>;
  routes: Array<{ id: string; kind: RouteKind; points: Point[] }>;
  settlements: SettlementListItem[];
}

export interface ApiError {
  error: string;
}

// ---- The library of worlds (phase 7B) ----------------------------------------------------------

/** How a world came to be: made from options, every one of them as used, or imported from a file. */
export type WorldOrigin = { kind: 'generated'; options: ResolvedWorldOptions } | { kind: 'imported'; file: string };

/** One world in the library or the trash, read without loading the world. */
export interface WorldListItem {
  id: string;
  name: string;
  /** Absent for a file written before phase 7B. */
  origin?: WorldOrigin;
  settlements: number;
  cells: number;
  width: number;
  height: number;
  /** ISO times, kept by the server. */
  created?: string;
  opened?: string;
  trashed?: string;
  /** The file's size on disk. */
  bytes: number;
}

export interface WorldList {
  worlds: WorldListItem[];
  /** The world open for everyone, if any. */
  openId: string | null;
}

/** A world's edit log, newest first (`/api/worlds/:id/edits`). */
export interface WorldEditLog {
  worldId: string;
  items: LoggedEdit[];
  total: number;
}

/** Something that can be renamed, with its name. */
export interface NamedEntity {
  id: string;
  name: string;
  fullName?: string;
}

/** A world's details and everything in it that can be renamed, for the edit screen (`/api/worlds/:id/names`). */
export interface WorldNames {
  worldId: string;
  info: { name: string; currentYear: number; eraName: string };
  settlements: NamedEntity[];
  states: NamedEntity[];
  provinces: NamedEntity[];
  religions: NamedEntity[];
  rivers: NamedEntity[];
}

/** A world being made, not yet kept (`/api/drafts/current`). One at a time. */
export interface DraftStatus {
  draftId: string;
  state: 'generating' | 'importing' | 'ready' | 'failed';
  /** Why it failed, naming the option at fault where it can. */
  error?: string;
  /** Since it was asked for, or how long it took once ready or failed. */
  seconds: number;
}

/** A ready draft, for deciding whether to keep it. */
export interface DraftSummary {
  draftId: string;
  name: string;
  options: ResolvedWorldOptions;
  counts: ImportReport['counts'];
  warnings: ImportReport['warnings'];
  seconds: number;
  /** What history came to, for a draft made with a run-to year. */
  history?: HistoryPreview;
}

/** What a history came to (phase H1): for the draft preview. */
export interface HistoryPreview {
  runTo: number;
  towns: number;
  states: number;
  /** Share of habitable land claimed. */
  claimed: number;
  largest: { id: string; name: string; population: number; people: string };
  /** Each people asked for, in the pack's order: its cultures, its towns and its share of habitable land. */
  peoples: Array<{ id: string; name: string; cultures: number; towns: number; share: number }>;
}

/** A world's history, for the year slider: the year it ran to and the years it kept a snapshot of. */
export interface HistoryOverview {
  runTo: number;
  years: number[];
}

/**
 * What `/api/session/stream` says, on connecting and whenever it changes: which world is open, and whether it was
 * just edited. `library: false` is a server serving one file (`WORLDSIM_DB`), whose library cannot be used.
 */
export interface SessionEvent {
  worldId: string | null;
  name: string | null;
  library: boolean;
  edited?: boolean;
}

/** Display names for everything a city's records refer to by ID. */
export interface PackLabels {
  name: string;
  version: string;
  categories: Array<{ id: CategoryId; name: string }>;
  /** Lowest tier first. */
  statusTiers: Array<{ id: string; name: string }>;
  occupations: Record<string, { name: string; category: CategoryId }>;
  /** How an apprentice's occupation is shown; {occupation} stands for the occupation's name. */
  apprenticeLabel?: string;
  /** How a building that is both a home and a workplace is named; {workplace} stands for the building type's name. */
  homeAndWorkLabel?: string;
  /** The week, the year and the daylight, for showing game time. */
  calendar: Calendar;
  /** The avatar's walking speed and how far it perceives, for drawing it. */
  avatar: AvatarSettings;
  /** The colour each role is drawn in: by category ID, `keeping-house`, `not-working`, and any occupation with a colour of its own. */
  roleColours: Record<string, string>;
  /** The names of the pack's visits, by ID: the residents', and those outsiders make. */
  visits: Record<string, string>;
  /** The names of the kinds of traveller, by ID, and what a vagrant is called. A traveller's colour is under `traveller:<kind>`, a vagrant's under `vagrant`. */
  travellerKinds: Record<string, string>;
  vagrantName?: string;
  buildingTypes: Record<string, string>;
  districtKinds: Record<string, string>;
}

/** One page of a longer list. */
export interface Page<T> {
  /** How many records match in all. */
  total: number;
  offset: number;
  limit: number;
  items: T[];
}

/** A household as shown in a list: the record plus what identifies it at a glance. */
export interface HouseholdListItem extends Household {
  size: number;
  /**
   * The member a list row shows: the head, or under a category or occupation
   * filter the first member who matches it.
   */
  member: Pick<Person, 'id' | 'role' | 'occupationId' | 'apprentice'> & { name: string };
  districtId: string;
}

export type DistrictRef = Pick<District, 'id' | 'name' | 'kind'>;

export interface HouseholdDetail {
  household: Household;
  members: Person[];
  dwelling: Building;
  district: DistrictRef;
  /**
   * Where each working member works, by building ID: the building's type, and
   * the employing household when the work is done in its home.
   */
  workplaces: Record<string, { type: string; employer?: { householdId: string; familyName: string } }>;
  /** People employed by this household, who work in its home. */
  staff: Person[];
}

/** What every building of a town is, by building ID: its type, and whether it is a dwelling, a workplace, both or a landmark. */
export type BuildingTypes = Record<string, Pick<Building, 'type' | 'kind'>>;

export interface BuildingDetail {
  building: Building;
  /** What the building is called, where a town made by hand names it. */
  name?: string;
  district: DistrictRef;
  workers: Person[];
  households: HouseholdListItem[];
}

/** The world clock as the server reports it. */
export interface ClockState {
  /** Game seconds since the start of day 1, at the moment of the report. */
  gameTime: number;
  /** Game seconds per real second. */
  rate: number;
  running: boolean;
  /** The rates on offer. */
  rates: number[];
}

/**
 * Everyone who can be seen at some point in a window of game time: the trips
 * under way, and the stays out of doors. A viewer moves a dot along each trip
 * and shows each stay at its point from `from` until `to`.
 */
export interface TripsWindow {
  from: number;
  to: number;
  trips: Array<Trip & Seen>;
  outside: Array<OutsideStay & Seen>;
}

/** What a viewer needs to draw and name someone it can see, without asking who they are. */
export interface Seen {
  name: string;
  /** The key of their colour in the pack's role colours. */
  role: string;
  occupationId?: string;
  apprentice?: true;
  /** For an outsider: the kind of traveller, by ID, or nothing for a vagrant; and where they came from, as text. */
  kindId?: string;
  origin?: string;
}

/** Whoever an answer is about: a resident, or an outsider, who has a `group`. */
export type Anyone = Person | Outsider;

/** A person at a moment: who they are and where. */
export interface PersonNow {
  time: number;
  person: Anyone;
  whereabouts: Whereabouts;
  /** The type of each building the answer names, by building ID. */
  buildings: Record<string, string>;
}

/** A person's plan for a day. */
export interface PersonPlan {
  person: Anyone;
  plan: DayPlan;
  /** The type of each building the plan names, by building ID. */
  buildings: Record<string, string>;
}

/** Who is at a building at a moment, inside or outside on its lot, and whether it is open. */
export interface OccupantsNow {
  time: number;
  buildingId: string;
  /** Whether the building is open at the moment: someone who works there is on shift, or it never closes. */
  open: boolean;
  /** The stretches of the moment's day during which it is open. */
  hours: OpenSpan[];
  occupants: Array<Occupant & { person: Anyone }>;
  /** The travellers who lodge here that day, whether or not they are in at the moment. */
  guests: Traveller[];
}

/** The outsiders in town on a day. */
export interface OutsidersToday {
  day: number;
  /** The travellers, in the order their parties arrived, and how many there are of each kind. */
  travellers: Traveller[];
  byKind: Record<string, number>;
  vagrants: Vagrant[];
  /** The type of each building someone lodges at, by building ID. */
  buildings: Record<string, string>;
}

/** One outsider: who they are, their party, where they are at a moment and their plan for that moment's day. */
export interface OutsiderDetail {
  time: number;
  outsider: Outsider;
  /** For a traveller: the party, and everyone in it. */
  party?: Party;
  companions?: Traveller[];
  whereabouts: Whereabouts;
  plan: DayPlan;
  /** The type of each building the answer names, by building ID. */
  buildings: Record<string, string>;
}

/** Why visitors come to a settlement, and what the town has for them. */
export interface SettlementDraw {
  draw: Draw;
  /** How many travellers the pack's rules expect to arrive in a day. */
  expectedTravellers: number;
  /** The draw at which a settlement has a visitors' quarter, where the pack has such a quarter, and whether this one reaches it. */
  quarterAt?: number;
  hasQuarter: boolean;
}

/** The avatar as the server reports it: its state, or nothing until it has been spawned. */
export interface AvatarReport {
  avatar: AvatarState | null;
}

/** What the avatar perceives at a moment, with who each person is. */
export type AvatarPerception =
  | {
      where: 'street';
      time: number;
      settlementId: string;
      point: Point;
      radius: number;
      /** Residents and outsiders walking or out of doors within the radius, nearest first. */
      nearby: Array<Nearby & { person: Anyone }>;
      /** The type of each building the answer names, by building ID. */
      buildings: Record<string, string>;
    }
  | {
      where: 'building';
      time: number;
      settlementId: string;
      buildingId: string;
      buildingType: string;
      /** Everyone at the building, inside it or outside on its lot. */
      occupants: Array<Occupant & { person: Anyone }>;
    };

/** What each member of a household is doing at a moment. */
export interface HouseholdNow {
  time: number;
  householdId: string;
  members: Whereabouts[];
}
