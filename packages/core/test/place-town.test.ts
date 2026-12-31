/**
 * Towns made by hand: put where a settlement of a world is, they keep what is the world's and bring what is the
 * town's; and what a resort, which only such a town can be, changes.
 */
import { describe, expect, it } from 'vitest';
import {
  type SettlementBrief,
  BEACH_REACH,
  WorldSchema,
  applyEdit,
  checkLayout,
  createOutsiderChecker,
  createLife,
  drawOf,
  expectedTravellers,
  findDanglingReferences,
  generateCity,
  geometry,
  outsideGrounds,
  parseEdit,
  parsePack,
  placeTown,
  placedTownProblems,
  placedTowns,
} from '../src/index.ts';
import { handMade } from './hand-made.ts';
import { lomiaWorld, medievalPack, rawMedievalPack, settlement, stripResort } from './pack.ts';

const pack = medievalPack();
const lomia = lomiaWorld();
const frozen = JSON.stringify(lomia);
const port = settlement('settlement-4');
const bundle = handMade(port, pack);
const inland = lomia.settlements.find((brief) => !brief.coast.isCoastal && !brief.river && brief.routes.length > 0)!;
const place = (settlementId: string, town = bundle) => ({ kind: 'place-town', settlementId, town });

describe('placing a town made by hand', () => {
  it('puts it where it was made for, sound, with every ID renumbered', () => {
    const { brief, town, notes } = placeTown(lomia, port.id, bundle);
    expect(notes).toEqual([]);
    expect(placedTownProblems(town, brief, pack)).toEqual([]);
    expect(brief).toEqual({ ...port, name: 'Sandhaven' });
    expect(JSON.stringify(town)).not.toMatch(/"[a-z]+-1-\d{3,6}"/);
    // It is the very city that the settlement's own number would have made.
    expect(town.city).toEqual(generateCity(brief, pack));
    expect(town.places[0]).toMatchObject({ name: 'The Drowned Bell' });
    expect(town.city.buildings.find((building) => building.id === town.places[0]!.buildingId)!.type).toBe('tavern');
  });

  it('keeps what is the world\'s at another settlement, and matches the ways out to its routes', () => {
    let tried = 0;
    for (const target of lomia.settlements.filter((brief) => brief.coast.isCoastal && (!port.river || brief.river) && brief.id !== port.id && brief.routes.length > 0).slice(0, 12)) {
      const { brief, town, notes } = placeTown(lomia, target.id, bundle);
      expect(placedTownProblems(town, brief, pack), target.id).toEqual([]);
      for (const key of ['id', 'position', 'cellId', 'state', 'province', 'culture', 'religion', 'isProvinceSeat', 'climate'] as const) expect(brief[key]).toEqual(target[key]);
      expect(brief.flags.capital).toBe(target.flags.capital);
      expect(brief.population).toBe(bundle.brief.population);
      // Every route kept is one of the settlement's, and every one left out, on either side, is told of.
      const known = new Set(target.routes.map((route) => route.routeId));
      for (const route of brief.routes) expect(known.has(route.routeId)).toBe(true);
      const lost = target.routes.length - brief.routes.length + (bundle.layout.exits.length - brief.routes.length);
      expect(notes.filter((note) => /no drawn way|no route of the world/.test(note))).toHaveLength(lost);
      expect(town.layout.junctions.filter((junction) => junction.kind === 'exit')).toHaveLength(brief.routes.length);
      tried++;
    }
    expect(tried).toBeGreaterThan(5);
  });

  it('changes the world as an edit: the brief, and what routes say of the settlement', () => {
    const edited = applyEdit(lomia, place(port.id, { ...bundle, brief: { ...bundle.brief, name: 'Zebrano' } }));
    expect(WorldSchema.safeParse(edited).success).toBe(true);
    expect(findDanglingReferences(edited)).toEqual(findDanglingReferences(lomia));
    const leads = edited.settlements.flatMap((brief) => brief.routes).filter((exit) => exit.leadsTo?.settlementId === port.id);
    expect(leads.length).toBeGreaterThan(0);
    for (const exit of leads) expect(exit.leadsTo!.name).toBe('Zebrano');
    expect(JSON.stringify(lomia)).toBe(frozen);
    expect([...placedTowns(lomia, [place(port.id), { kind: 'world-info', name: 'X' }]).keys()]).toEqual([port.id]);
  });

  it('is refused, saying why, where the town cannot stand', () => {
    expect(() => applyEdit(lomia, place(inland.id))).toThrow(/Sandhaven cannot stand at settlement-\d+ .*not on the coast/);
    expect(() => applyEdit(lomia, place('settlement-99999'))).toThrow(/no settlement "settlement-99999"/);
    expect(() => parseEdit({ ...place(port.id), town: { ...bundle, format: 'something' } })).toThrow(/place-town edit: town.format/);
    const { brief, town } = placeTown(lomia, port.id, bundle);
    town.city.people.pop();
    expect(placedTownProblems(town, brief, pack).join()).toMatch(/people but the brief's population/);
  });
});

describe('a resort', () => {
  const resort: SettlementBrief = { ...port, population: 9000, flags: { ...port.flags, resort: true } };
  const plain: SettlementBrief = { ...port, population: 9000 };
  const count = (brief: SettlementBrief, type: string) => generateCity(brief, pack).buildings.filter((building) => building.type === type).length;

  it('is no settlement of an imported world, and changes nothing in one that is not', () => {
    expect(lomia.settlements.some((brief) => brief.flags.resort)).toBe(false);
    const raw = rawMedievalPack();
    stripResort(raw);
    const before = parsePack(raw);
    for (const id of ['settlement-641', 'settlement-455', 'settlement-5']) {
      const brief = settlement(id);
      expect(generateCity(brief, pack)).toEqual(generateCity(brief, before));
      expect(expectedTravellers(brief, pack)).toBe(expectedTravellers(brief, before));
      expect(drawOf(brief, pack)).toEqual(drawOf(brief, before));
    }
  });

  it('draws many more people, who come to stay, and has somewhere for them', () => {
    expect(drawOf(resort, pack).total).toBeGreaterThan(drawOf(plain, pack).total);
    expect(expectedTravellers(resort, pack)).toBeGreaterThan(2 * expectedTravellers(plain, pack));
    for (const type of ['guest-house', 'bathing-station']) {
      expect(count(resort, type)).toBeGreaterThan(1);
      expect(count(plain, type)).toBe(0);
    }
  });

  it('sends the visitors of a bathing station onto the beach it keeps', () => {
    const made = handMade({ ...port, flags: { ...port.flags, resort: true } }, pack);
    const { brief, town } = placeTown(lomia, port.id, made);
    const station = town.city.buildings.find((building) => building.type === 'bathing-station')!;
    // A stretch of sand far out, where nothing is built, and the station given to it: refused as too far off.
    const lot = town.layout.lots.find((entry) => entry.buildingId === station.id)!;
    const box = geometry.boxOf(lot.polygon);
    const [x, y] = [box.maxX + BEACH_REACH / 2, box.minY];
    const sand = (left: number) => ({ id: `place-4-${String(town.layout.places.length + 1).padStart(3, '0')}`, kind: 'beach' as const, buildingId: station.id, polygon: [[left, y], [left + 80, y], [left + 80, y + 30], [left, y + 30]] as Array<[number, number]> });
    const far = { ...town.layout, places: [...town.layout.places, sand(x + 5000)] };
    expect(checkLayout(far, town.city, brief, pack).join()).toMatch(/stands more than 60 m from it/);
    const layout = { ...town.layout, places: [...town.layout.places, sand(x)] };
    expect(outsideGrounds(layout)(lot).kind).toBe('beach');

    const life = createLife({ city: town.city, layout, pack, brief });
    const check = createOutsiderChecker({ city: town.city, layout, pack, outsiders: life.outsiders! });
    let bathing = 0;
    for (let day = 1; day <= 3; day++) {
      const plans = life.outsiders!.plansForDay(day);
      for (const plan of plans) {
        expect(check.check(plan)).toEqual([]);
        for (const activity of plan.activities) {
          if (activity.kind !== 'visit' || activity.buildingId !== station.id) continue;
          bathing++;
          for (const point of activity.wander!.points) expect(geometry.pointInPolygon(point, layout.places.at(-1)!.polygon)).toBe(true);
        }
      }
    }
    expect(bathing).toBeGreaterThan(0);
  });
});
