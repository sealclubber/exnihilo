/**
 * Generated cities, made on request and kept in memory for a while. Nothing
 * here is written to the world store: a city is recomputed from its brief,
 * the pack and the seed whenever it is needed again.
 */
import {
  type Building,
  type BuildingDetail,
  type CategoryId,
  type City,
  type District,
  type DistrictRef,
  type Household,
  type HouseholdDetail,
  type HouseholdListItem,
  type Layout,
  type LayoutPath,
  type Page,
  type PathFinder,
  type PlacedTown,
  type AvatarTown,
  type BuildingTypes,
  type Anyone,
  type Occupation,
  type OutsiderDetail,
  type OutsidersToday,
  type Outsider,
  type Seen,
  type Traveller,
  VAGRANT_ROLE,
  dayOf,
  isOutsiderId,
  travellerRole,
  type SettlementLife,
  type Person,
  type SettingPack,
  type SettlementBrief,
  allOccupations,
  avatarTown,
  roleOf,
  createLife,
  createPathFinder,
  generateCity,
  generateLayout,
} from '@worldsim/core';

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 500;
const CITIES_KEPT = 6;

export interface PageRequest {
  offset: number;
  limit: number;
}

export interface CityFilters {
  district?: string;
  occupation?: string;
  category?: string;
  household?: string;
  workplace?: string;
  status?: string;
  kind?: string;
  type?: string;
  /** Text to find in a name, in any letter case. */
  q?: string;
}

/** A generated city with the lookups the API needs. */
export class CityView {
  readonly city: City;
  private readonly people: Map<string, Person>;
  private readonly households: Map<string, Household>;
  private readonly buildings: Map<string, Building>;
  private readonly districts: Map<string, District>;
  private readonly categoryOf: Map<string, CategoryId>;
  /** The people each household employs, by household ID. */
  private readonly staff = new Map<string, Person[]>();
  private readonly brief: SettlementBrief;
  private readonly pack: SettingPack;
  private madeLayout: Layout | undefined;
  private standing: Map<string, string> | undefined;
  private pathFinder: PathFinder | undefined;
  private livedLife: SettlementLife | undefined;
  private townForAvatar: AvatarTown | undefined;
  private typeOfBuilding: BuildingTypes | undefined;
  private readonly seenAs = new Map<string, Seen>();
  private readonly occupations: Map<string, Occupation>;

  /** What a town made by hand calls its buildings, by building ID. */
  private readonly nameOf: Map<string, string>;

  constructor(city: City, pack: SettingPack, brief: SettlementBrief, placed?: PlacedTown) {
    this.city = city;
    this.madeLayout = placed?.layout;
    this.nameOf = new Map((placed?.places ?? []).flatMap((place) => (place.buildingId === undefined ? [] : [[place.buildingId, place.name] as const])));
    this.brief = brief;
    this.pack = pack;
    this.people = new Map(city.people.map((person) => [person.id, person]));
    this.households = new Map(city.households.map((household) => [household.id, household]));
    this.buildings = new Map(city.buildings.map((building) => [building.id, building]));
    this.districts = new Map(city.districts.map((district) => [district.id, district]));
    this.occupations = new Map(allOccupations(pack).map((occupation) => [occupation.id, occupation]));
    this.categoryOf = new Map(allOccupations(pack).map((occupation) => [occupation.id, occupation.category]));
    for (const person of city.people) {
      if (person.employerHouseholdId === undefined) continue;
      const list = this.staff.get(person.employerHouseholdId);
      if (list) list.push(person);
      else this.staff.set(person.employerHouseholdId, [person]);
    }
  }

  /**
   * The district a building stands in: its lot's in the layout. That is the city's own for every building but a
   * landmark with ground of its own, which belongs to the district whose ground it stands in.
   */
  districtOfBuilding(building: Building): string {
    this.standing ??= new Map(this.layout.lots.map((lot) => [lot.buildingId, lot.districtId]));
    return this.standing.get(building.id) ?? building.districtId;
  }

  /** The town's layout: a placed town's own, or else made the first time it is asked for and kept with the city. */
  get layout(): Layout {
    return (this.madeLayout ??= generateLayout(this.city, this.brief, this.pack));
  }

  /** The settlement's daily life: plans and whereabouts, derived on demand and never stored. */
  get life(): SettlementLife {
    return (this.livedLife ??= createLife({ city: this.city, layout: this.layout, pack: this.pack, brief: this.brief }));
  }

  /** An outsider of this town by ID: a traveller, whenever they came, or a vagrant. */
  outsider(id: string): Outsider | undefined {
    return isOutsiderId(id) ? this.life.outsiders?.outsider(id) : undefined;
  }

  /** A resident or an outsider by ID. */
  anyone(id: string): Anyone | undefined {
    return this.people.get(id) ?? this.outsider(id);
  }

  /** Where a traveller is from, as text: the settlement their route leads from, or the route itself. */
  private static from(traveller: Traveller): string {
    return traveller.origin.settlement?.name ?? traveller.origin.routeName ?? traveller.origin.routeId;
  }

  /** The outsiders in town on a day. */
  outsidersOn(day: number): OutsidersToday {
    const inTown = this.life.outsiders?.inTown(day) ?? [];
    const travellers = inTown.filter((outsider) => outsider.group === 'traveller');
    const byKind: Record<string, number> = {};
    for (const traveller of travellers) byKind[traveller.kindId] = (byKind[traveller.kindId] ?? 0) + 1;
    return { day, travellers, byKind, vagrants: inTown.filter((outsider) => outsider.group === 'vagrant'), buildings: this.buildingTypes(travellers.map((traveller) => traveller.lodgingId)) };
  }

  /** The travellers who lodge at a building on a day. */
  guestsOf(buildingId: string, day: number): Traveller[] {
    return (this.life.outsiders?.inTown(day) ?? []).filter((outsider): outsider is Traveller => outsider.group === 'traveller' && outsider.lodgingId === buildingId);
  }

  /** One outsider at a moment, with their party and their plan for the day. */
  outsiderDetail(id: string, time: number): OutsiderDetail | undefined {
    const outsider = this.outsider(id);
    const outsiders = this.life.outsiders;
    if (!outsider || !outsiders) return undefined;
    const party = outsider.group === 'traveller' ? outsiders.party(outsider.partyId) : undefined;
    const whereabouts = this.life.whereabouts(id, time);
    const plan = this.life.plan(id, dayOf(time));
    const named = plan.activities.flatMap((activity) => (activity.kind === 'travel' ? [activity.fromBuildingId, activity.toBuildingId] : activity.kind === 'street' ? [] : [activity.buildingId]));
    return {
      time,
      outsider,
      ...(party && { party, companions: party.memberIds.map((member) => outsiders.outsider(member) as Traveller) }),
      whereabouts,
      plan,
      buildings: this.buildingTypes([...named, outsider.group === 'traveller' ? outsider.lodgingId : undefined]),
    };
  }

  /** What a viewer needs to draw and name a resident it can see: their name, and the role that gives them their colour. */
  seen(personId: string): Seen {
    // An outsider is named, and coloured by the kind of traveller they are; they are not kept, as they come and go.
    const outsider = this.outsider(personId);
    if (outsider) {
      const name = `${outsider.givenName} ${outsider.familyName}`;
      return outsider.group === 'vagrant' ? { name, role: VAGRANT_ROLE } : { name, role: travellerRole(outsider.kindId), kindId: outsider.kindId, origin: CityView.from(outsider) };
    }
    let seen = this.seenAs.get(personId);
    if (!seen) {
      const person = this.people.get(personId) as Person;
      seen = {
        name: `${person.givenName} ${person.familyName}`,
        role: roleOf(person, this.pack, this.occupations),
        ...(person.occupationId !== undefined && { occupationId: person.occupationId }),
        ...(person.apprentice && { apprentice: true as const }),
      };
      this.seenAs.set(personId, seen);
    }
    return seen;
  }

  /** The type and kind of every building, by ID, for naming and marking lots on the map. */
  get allBuildingTypes(): BuildingTypes {
    return (this.typeOfBuilding ??= Object.fromEntries(this.city.buildings.map((building) => [building.id, { type: building.type, kind: building.kind }])));
  }

  /** A resident by ID. */
  person(id: string): Person | undefined {
    return this.people.get(id);
  }

  /** The types of some buildings, by ID, for naming them. */
  buildingTypes(ids: Iterable<string | undefined>): Record<string, string> {
    const types: Record<string, string> = {};
    for (const id of ids) {
      const building = id === undefined ? undefined : this.buildings.get(id);
      if (building) types[building.id] = building.type;
    }
    return types;
  }

  /** A household's record by ID. */
  householdRecord(id: string): Household | undefined {
    return this.households.get(id);
  }

  /** The shortest walking path between two lots. Throws LayoutPathError for a lot that does not exist. */
  path(fromLotId: string, toLotId: string): LayoutPath {
    return this.finder.path(fromLotId, toLotId);
  }

  private get finder(): PathFinder {
    return (this.pathFinder ??= createPathFinder(this.layout));
  }

  /** What the avatar's actions need to know of this town. */
  get avatarTown(): AvatarTown {
    return (this.townForAvatar ??= avatarTown(this.city, this.layout, this.finder));
  }

  private districtOfHousehold(household: Household): string {
    return (this.buildings.get(household.dwellingId) as Building).districtId;
  }

  private membersOf(household: Household): Person[] {
    return household.memberIds.map((id) => this.people.get(id) as Person);
  }

  private worksAs(person: Person, filters: CityFilters): boolean {
    if (filters.occupation !== undefined && person.occupationId !== filters.occupation) return false;
    if (filters.category !== undefined) {
      if (person.occupationId === undefined || this.categoryOf.get(person.occupationId) !== filters.category) return false;
    }
    return true;
  }

  /** A list row for a household, showing the given member, or its head. */
  private listItem(household: Household, shown?: Person): HouseholdListItem {
    const member = shown ?? (this.people.get(household.headId) as Person);
    return {
      ...household,
      size: household.memberIds.length,
      member: {
        id: member.id,
        name: `${member.givenName} ${member.familyName}`,
        role: member.role,
        ...(member.occupationId !== undefined && { occupationId: member.occupationId }),
        ...(member.apprentice && { apprentice: true as const }),
      },
      districtId: this.districtOfHousehold(household),
    };
  }

  private districtRef(id: string): DistrictRef {
    const { name, kind } = this.districts.get(id) as District;
    return { id, name, kind };
  }

  listPeople(filters: CityFilters, page: PageRequest): Page<Person> {
    const text = filters.q?.toLowerCase();
    return paged(
      this.city.people.filter((person) => {
        if (filters.household !== undefined && person.householdId !== filters.household) return false;
        if (filters.workplace !== undefined && person.workplaceId !== filters.workplace) return false;
        if (!this.worksAs(person, filters)) return false;
        if (filters.district !== undefined) {
          if (this.districtOfHousehold(this.households.get(person.householdId) as Household) !== filters.district) return false;
        }
        return text === undefined || `${person.givenName} ${person.familyName}`.toLowerCase().includes(text);
      }),
      page,
    );
  }

  listHouseholds(filters: CityFilters, page: PageRequest): Page<HouseholdListItem> {
    const text = filters.q?.toLowerCase();
    const byWork = filters.occupation !== undefined || filters.category !== undefined;
    // Under a category or occupation filter, the row shows the member who matched rather than the head.
    const matched = new Map<string, Person>();
    const matches = this.city.households.filter((household) => {
      if (filters.status !== undefined && household.statusTier !== filters.status) return false;
      if (filters.district !== undefined && this.districtOfHousehold(household) !== filters.district) return false;
      const members = byWork || text !== undefined ? this.membersOf(household) : [];
      if (byWork) {
        const worker = members.find((person) => person.occupationId !== undefined && this.worksAs(person, filters));
        if (!worker) return false;
        matched.set(household.id, worker);
      }
      if (text === undefined) return true;
      return (
        household.familyName.toLowerCase().includes(text) ||
        members.some((person) => `${person.givenName} ${person.familyName}`.toLowerCase().includes(text))
      );
    });
    const { items, ...rest } = paged(matches, page);
    return { ...rest, items: items.map((household) => this.listItem(household, matched.get(household.id))) };
  }

  listBuildings(filters: CityFilters, page: PageRequest): Page<Building> {
    const byWork = filters.occupation !== undefined || filters.category !== undefined;
    return paged(
      this.city.buildings.filter((building) => {
        if (filters.district !== undefined && this.districtOfBuilding(building) !== filters.district) return false;
        if (filters.kind !== undefined && building.kind !== filters.kind) return false;
        if (filters.type !== undefined && building.type !== filters.type) return false;
        return !byWork || building.workerIds.some((id) => this.worksAs(this.people.get(id) as Person, filters));
      }),
      page,
    );
  }

  listDistricts(page: PageRequest): Page<District> {
    return paged(this.city.districts, page);
  }

  household(id: string): HouseholdDetail | undefined {
    const household = this.households.get(id);
    if (!household) return undefined;
    const dwelling = this.buildings.get(household.dwellingId) as Building;
    const members = this.membersOf(household);
    const workplaces: HouseholdDetail['workplaces'] = {};
    for (const person of members) {
      if (person.workplaceId === undefined) continue;
      const employer = person.employerHouseholdId === undefined ? undefined : this.households.get(person.employerHouseholdId);
      workplaces[person.workplaceId] = {
        type: (this.buildings.get(person.workplaceId) as Building).type,
        ...(employer && { employer: { householdId: employer.id, familyName: employer.familyName } }),
      };
    }
    return {
      household,
      members,
      dwelling,
      district: this.districtRef(dwelling.districtId),
      workplaces,
      staff: this.staff.get(household.id) ?? [],
    };
  }

  building(id: string): BuildingDetail | undefined {
    const building = this.buildings.get(id);
    if (!building) return undefined;
    const name = this.nameOf.get(id);
    return {
      building,
      ...(name !== undefined && { name }),
      district: this.districtRef(this.districtOfBuilding(building)),
      workers: building.workerIds.map((worker) => this.people.get(worker) as Person),
      households: building.householdIds.map((household) => this.listItem(this.households.get(household) as Household)),
    };
  }
}

function paged<T>(matches: T[], page: PageRequest): Page<T> {
  return {
    total: matches.length,
    offset: page.offset,
    limit: page.limit,
    items: matches.slice(page.offset, page.offset + page.limit),
  };
}

/** Generates cities on request and keeps the most recently used few. */
export class CityCache {
  private readonly pack: SettingPack;
  private readonly placed: (settlementId: string) => PlacedTown | undefined;
  private readonly kept = new Map<string, CityView>();

  /** `placed` answers the town made by hand that stands at a settlement, which is served as it is. */
  constructor(pack: SettingPack, placed: (settlementId: string) => PlacedTown | undefined = () => undefined) {
    this.pack = pack;
    this.placed = placed;
  }

  get(brief: SettlementBrief): CityView {
    let view = this.kept.get(brief.id);
    if (view) {
      this.kept.delete(brief.id);
    } else {
      const placed = this.placed(brief.id);
      view = new CityView(placed?.city ?? generateCity(brief, this.pack), this.pack, brief, placed);
      if (this.kept.size >= CITIES_KEPT) this.kept.delete(this.kept.keys().next().value as string);
    }
    // Re-inserting moves the city to the back of the queue for removal.
    this.kept.set(brief.id, view);
    return view;
  }

  get size(): number {
    return this.kept.size;
  }
}
