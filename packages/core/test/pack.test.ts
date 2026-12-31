import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATEGORY_IDS, PackError, allOccupations, parsePack } from '../src/index.ts';
import { loadPack, readPackFiles } from '../../server/src/pack-loader.ts';
import { lomiaWorld, medievalPack, rawMedievalPack } from './pack.ts';

describe('the medieval pack', () => {
  const pack = medievalPack();

  it('loads and names itself', () => {
    expect(pack.pack.name).toBe('medieval');
    expect(pack.pack.version).toBe('0.23.0');
  });

  it('has the seven categories with the base shares', () => {
    expect(Object.fromEntries(pack.categories.map((category) => [category.id, category.share]))).toEqual({
      food: 15,
      utilities: 10,
      services: 20,
      construction: 10,
      military: 5,
      luxury: 5,
      trade: 35,
    });
  });

  it('has the starting modifiers', () => {
    expect(pack.modifiers).toEqual({
      sizeGroups: {
        village: { food: 4, trade: 0.4, services: 0.6, luxury: 0.2 },
        fort: { military: 6, trade: 0.3, luxury: 0.2 },
      },
      conditions: {
        citadel: { military: 2 },
        walls: { military: 1.3, construction: 1.2 },
        temple: { services: 1.2 },
        port: { trade: 1.3 },
        capital: { services: 1.5, luxury: 2, military: 1.5 },
        provinceSeat: { services: 1.2 },
        resort: { services: 1.3, food: 1.2 },
      },
    });
  });

  it('is roughly the intended size', () => {
    expect(allOccupations(pack).length).toBeGreaterThanOrEqual(80);
    expect(allOccupations(pack).length).toBeLessThanOrEqual(140);
    expect(pack.workplaces.length).toBeGreaterThanOrEqual(30);
    expect(pack.workplaces.length).toBeLessThanOrEqual(55);
  });

  it('has occupations in every category', () => {
    for (const category of CATEGORY_IDS) {
      expect(pack.occupations.filter((occupation) => occupation.category === category).length, category).toBeGreaterThan(2);
    }
  });

  it('handles every specialty tag found in Lomia, with occupations or by ignoring it', () => {
    const tags = new Set(lomiaWorld().settlements.flatMap((brief) => brief.specialtyTags));
    expect(tags.size).toBe(49);
    for (const tag of tags) {
      const treatment = pack.specialties.tags[tag];
      expect(treatment, tag).toBeDefined();
      const carried = pack.occupations.some((occupation) => occupation.specialties?.includes(tag));
      expect(Boolean(treatment?.ignore) || carried, tag).toBe(true);
    }
  });

  it('ignores only the tags its comment lists for review', () => {
    const ignored = Object.entries(pack.specialties.tags)
      .filter(([, treatment]) => treatment.ignore)
      .map(([tag]) => tag);
    // Phase 7C.1: AFMG's economy tags, which Lomia does not have, are ignored until history replaces AFMG's towns.
    const economy = ['camels', 'clay', 'copper', 'dyes', 'game', 'gold', 'grain', 'hemp', 'honey', 'iron', 'mahogany', 'olives', 'salt', 'silk', 'stone', 'tack', 'tea', 'tobacco', 'white sand', 'wood', 'wool'];
    expect(ignored.sort()).toEqual([...economy, 'slaves'].sort());
    // Each is named in the file's review comment.
    const comment = readFileSync(new URL('../../../packs/medieval/specialties.yaml', import.meta.url), 'utf8').split('\ntags:')[0]!;
    expect(ignored.filter((tag) => !comment.includes(tag))).toEqual([]);
  });

  it('includes the dwarf test species, with a runesmith nobody else has', () => {
    expect(Object.keys(pack.species)).toEqual(['human', 'dwarf']);
    const dwarf = pack.species.dwarf!;
    expect(dwarf.occupations?.map((occupation) => occupation.id)).toEqual(['runesmith']);
    expect(dwarf.multipliers.occupations).toMatchObject({ mason: expect.any(Number), miner: expect.any(Number) });
    expect(dwarf.multipliers.occupations!.mason).toBeGreaterThan(1);
    expect(pack.occupations.some((occupation) => occupation.id === 'runesmith')).toBe(false);
  });

  it('gives the pack the dials for apprentices and eligibility, as placeholders', () => {
    expect(pack.pack.apprenticeUntil).toBeGreaterThan(0);
    expect(pack.pack.apprenticeLabel).toBe('Apprentice {occupation}');
    const of = (id: string) => allOccupations(pack).find((occupation) => occupation.id === id)!;
    // Unskilled jobs have no apprenticeship.
    for (const id of ['servant', 'farmhand', 'porter', 'builders-labourer', 'carter']) expect(of(id).apprenticeUntil, id).toBe(0);
    expect(of('tanner').apprenticeUntil).toBeUndefined();
    // Posts of authority, learned professions and the military have a minimum age.
    for (const id of ['castellan', 'high-priest', 'provincial-official', 'physician', 'priest', 'clerk']) {
      expect(of(id).minAge, id).toBeGreaterThan(0);
    }
    for (const occupation of allOccupations(pack).filter((entry) => entry.category === 'military')) {
      expect(occupation.minAge, occupation.id).toBeGreaterThan(0);
    }
    expect(of('tanner').minAge).toBeUndefined();
  });

  it('sets a sex limit on no occupation', () => {
    expect(allOccupations(pack).filter((occupation) => occupation.sexes !== undefined)).toEqual([]);
  });

  it('has servants work in the homes of households that employ them, with no great house', () => {
    const servant = pack.occupations.find((occupation) => occupation.id === 'servant')!;
    expect(servant.workplace).toBeUndefined();
    expect(Object.keys(servant.employer!.tiers)).toEqual(['comfortable', 'wealthy', 'noble']);
    expect(pack.workplaces.some((type) => type.id === 'great-house')).toBe(false);
    expect(allOccupations(pack).filter((occupation) => occupation.employer).map((occupation) => occupation.id)).toEqual(['servant']);
  });

  it('holds every layout number, and places every district kind', () => {
    const { layout } = pack;
    expect(Object.keys(layout.streetWidths)).toEqual(['arterial', 'street', 'lane', 'bridge']);
    expect(layout.block).toEqual({ length: 80, depth: 44 });
    expect(layout.defaultLot).toEqual({ frontage: 8, depth: 20 });
    expect(layout.riverWidth).toBeGreaterThan(0);
    expect(layout.density.min).toBeLessThan(layout.density.max);
    const types = new Set([...pack.workplaces, ...pack.dwellings, ...pack.landmarks].map((type) => type.id));
    for (const type of Object.keys(layout.lots)) expect(types.has(type), type).toBe(true);
    // A dwelling that holds several households has a larger lot than one that holds a single household.
    const area = (type: string) => layout.lots[type]!.frontage * layout.lots[type]!.depth;
    for (const shared of pack.dwellings.filter((type) => type.households > 1)) {
      for (const single of pack.dwellings.filter((type) => type.households === 1 && type.status === shared.status)) {
        expect(area(shared.id), `${shared.id} against ${single.id}`).toBeGreaterThan(area(single.id));
      }
    }
    expect(Object.fromEntries(pack.districts.kinds.map((kind) => [kind.id, kind.placement]))).toEqual({
      centre: 'centre',
      visitors: 'middle',
      craft: 'middle',
      common: 'middle',
      upper: 'middle',
      lower: 'edge',
      outskirts: 'edge',
      harbour: 'waterside',
      shanty: 'edge',
    });
    expect(layout.atExits).toEqual(['gatehouse']);
  });

  it('has a calendar, clock rates, shifts and visits, as placeholders', () => {
    expect(pack.calendar.week).toHaveLength(7);
    expect(pack.calendar.week.filter((day) => day.rest).map((day) => day.name)).toEqual(['Restday']);
    expect(pack.calendar).toMatchObject({ daysPerYear: 364, sunrise: 6 * 3600, sunset: 19 * 3600 });
    // The default rate is real time, and 30 gives a game day in 48 real minutes.
    expect(pack.time.defaultRate).toBe(1);
    expect(pack.time.rates).toContain(30);
    expect(86_400 / 30 / 60).toBe(48);
    expect(pack.time.rates.every((rate, index) => index === 0 || rate > pack.time.rates[index - 1]!)).toBe(true);

    const { shifts } = pack.shifts;
    expect(pack.shifts.default).toBe('day');
    expect(shifts.day).toMatchObject({ start: 8 * 3600, end: 17 * 3600, restDays: false });
    expect(shifts.early!.start).toBeLessThan(shifts.day!.start);
    expect(shifts.evening!.end).toBeGreaterThan(shifts.day!.end);
    expect(shifts.night).toMatchObject({ start: 22 * 3600, end: 6 * 3600, crossesMidnight: true, restDays: true });
    const shiftFor = (id: string) => allOccupations(pack).find((occupation) => occupation.id === id)!.shift;
    expect(shiftFor('baker')).toBe('early');
    expect(shiftFor('tavern-keeper')).toBe('evening');
    expect(shiftFor('watchman')).toEqual([{ shift: 'watch-day', share: 0.4 }, { shift: 'watch-evening', share: 0.3 }, { shift: 'night', share: 0.3 }]);
    expect(shiftFor('tanner')).toBeUndefined();
    // Rest-day duty for the watch, the taverns and the clergy.
    for (const id of ['tavern-keeper', 'tapster', 'priest']) expect(shifts[shiftFor(id) as string]!.restDays, id).toBe(true);
    for (const id of ['watch-day', 'watch-evening', 'night']) expect(shifts[id]!.restDays, id).toBe(true);
    // The three watches meet end to end round the clock.
    expect([shifts['watch-day']!.start, shifts['watch-day']!.end, shifts['watch-evening']!.end, shifts.night!.end]).toEqual([6 * 3600, 14 * 3600, 22 * 3600, 6 * 3600]);

    const visits = Object.fromEntries(pack.visits.visits.map((visit) => [visit.id, visit]));
    expect(visits.market).toMatchObject({ who: { states: ['keeping-house'] }, when: { from: 8 * 3600, to: 12 * 3600 } });
    expect(visits.tavern).toMatchObject({ who: { states: ['working'] }, when: 'after-work', destinations: ['tavern'] });
    expect(visits.worship).toMatchObject({ days: 'rest', destinations: ['chapel', 'temple'] });
    expect(pack.visits.nearness).toBeGreaterThanOrEqual(1);

    const { life } = pack.species.human!;
    expect(life.sleep).toEqual({ from: 22 * 3600, to: 6 * 3600 });
    expect(life.walkingSpeed.map((band) => band.upToAge)).toEqual([12, 59, undefined]);
    expect(life.variation.dailyMinutes).toBeLessThan(life.variation.personalMinutes);
  });

  it('maps every Lomia culture to human by default', () => {
    expect(pack.cultures.default).toBe('human');
    for (const culture of lomiaWorld().cultures.filter((entry) => !entry.isPlaceholder)) {
      expect(pack.cultures.cultures[culture.name], culture.name).toBe('human');
    }
  });
});

describe('pack validation', () => {
  const problemsOf = (edit: (raw: any) => void): string[] => {
    const raw = rawMedievalPack();
    edit(raw);
    try {
      parsePack(raw);
    } catch (error) {
      expect(error).toBeInstanceOf(PackError);
      return (error as PackError).problems;
    }
    throw new Error('the pack was accepted');
  };

  it('accepts the unedited files', () => {
    expect(() => parsePack(rawMedievalPack())).not.toThrow();
  });

  it('rejects a share table that cannot be scaled to 100%', () => {
    const problems = problemsOf((raw) => raw.categories.forEach((category: any) => (category.share = 0)));
    expect(problems.join('\n')).toMatch(/categories: the shares cannot be scaled to 100%/);
  });

  it('rejects a negative share, naming the file and the entry', () => {
    const problems = problemsOf((raw) => (raw.categories[2].share = -5));
    expect(problems[0]).toMatch(/^categories at 2\.share/);
  });

  it('rejects an occupation naming a missing workplace type', () => {
    const problems = problemsOf((raw) => (raw.occupations.find((entry: any) => entry.id === 'baker').workplace = 'bakehouse'));
    expect(problems).toEqual(['occupations: "baker" names the workplace type "bakehouse", which does not exist']);
  });

  const cases: Array<[string, (raw: any) => void, RegExp]> = [
    ['a missing category', (raw) => raw.categories.splice(0, 1), /categories: "food" must be listed exactly once/],
    ['a category listed twice', (raw) => raw.categories.push({ ...raw.categories[0] }), /"food" must be listed exactly once, but is listed 2 times/],
    ['an unknown category on an occupation', (raw) => (raw.occupations[0].category = 'farming'), /^occupations at 0\.category/],
    ['an unknown status tier', (raw) => (raw.occupations[0].status = 'rich'), /"baker" names the status tier "rich"/],
    ['a duplicated occupation', (raw) => raw.occupations.push({ ...raw.occupations[0] }), /occupations: "baker" is defined more than once/],
    ['a building type defined twice', (raw) => raw.dwellings.push({ ...raw.dwellings[0], id: 'bakery' }), /building type "bakery" is defined more than once/],
    ['a workplace in an unknown district kind', (raw) => (raw.workplaces[0].district = 'suburb'), /workplaces: "bakery" names the district kind "suburb"/],
    ['a workplace with no capacity', (raw) => (raw.workplaces[0].capacity = 0), /^workplaces at 0\.capacity/],
    ['a tier with no dwelling', (raw) => (raw.dwellings = raw.dwellings.filter((type: any) => type.status !== 'noble')), /no dwelling type exists for the status tier "noble"/],
    ['a post for an occupation that does not exist', (raw) => (raw.landmarks[0].posts[0].occupation = 'warlord'), /"citadel" has a post for the occupation "warlord"/],
    ['a post occupation given a weight', (raw) => (raw.occupations.find((entry: any) => entry.id === 'castellan').weight = 2), /"castellan" works at the landmark "citadel".*weight must be 0/],
    ['a landmark with an unknown condition', (raw) => (raw.landmarks[0].when = 'harbour'), /^landmarks at 0\.when/],
    ['an occupation with a tag that is not listed', (raw) => (raw.occupations.find((entry: any) => entry.id === 'tanner').specialties = ['hides']), /"tanner" carries the specialty tag "hides"/],
    ['a used tag that no occupation carries', (raw) => (raw.specialties.tags.slaves = {}), /the tag "slaves" is not ignored, but no occupation/],
    ['too few rank weights', (raw) => (raw.specialties.maxTags = 5), /rankWeights has 3 entries but maxTags is 5/],
    ['a category left with no general occupation', (raw) => (raw.occupations = raw.occupations.filter((entry: any) => entry.category !== 'luxury')), /the category "luxury" has no occupation/],
    ['an occupation with both a workplace and an employer', (raw) => (raw.occupations.find((entry: any) => entry.id === 'servant').workplace = 'laundry'), /occupations: "servant" has both a workplace and an employer; it needs exactly one/],
    ['an occupation with neither a workplace nor an employer', (raw) => delete raw.occupations.find((entry: any) => entry.id === 'baker').workplace, /occupations: "baker" has neither a workplace nor an employer; it needs exactly one/],
    ['an employer in an unknown status tier', (raw) => (raw.occupations.find((entry: any) => entry.id === 'servant').employer = { tiers: { royal: 1 } }), /"servant" employer names the status tier "royal"/],
    ['an employer block with no tiers', (raw) => (raw.occupations.find((entry: any) => entry.id === 'servant').employer = { tiers: {} }), /"servant" has an employer block that lists no status tier/],
    ['a fixed post that works in an employer\'s home', (raw) => Object.assign(raw.occupations.find((entry: any) => entry.id === 'castellan'), { workplace: undefined, employer: { tiers: { noble: 1 } } }), /"castellan" is a landmark's fixed post/],
    ['a minimum age above the maximum', (raw) => Object.assign(raw.occupations[0], { minAge: 40, maxAge: 30 }), /"baker" has a minAge of 40 above its maxAge of 30/],
    ['a sex the format does not know', (raw) => (raw.occupations[0].sexes = ['other']), /^occupations at 0\.sexes/],
    ['an apprentice label without a place for the occupation', (raw) => (raw.pack.apprenticeLabel = 'Apprentice'), /apprenticeLabel "Apprentice" must contain \{occupation\}/],
    ['apprentices with no label to show them by', (raw) => delete raw.pack.apprenticeLabel, /apprenticeLabel is needed/],
    ['elders who could be younger than a parent may be', (raw) => (raw.species.human.ages.elderGap = { min: 10, max: 30 }), /"human" has an elderGap\.min of 10 below its parentMinAge of 18/],
    ['a lot size of zero', (raw) => (raw.layout.defaultLot = { frontage: 0, depth: 20 }), /^layout at defaultLot\.frontage/],
    ['a negative lot depth for a building type', (raw) => (raw.layout.lots.tenement = { frontage: 16, depth: -22 }), /^layout at lots\.tenement\.depth/],
    ['a street width of zero', (raw) => (raw.layout.streetWidths.lane = 0), /^layout at streetWidths\.lane/],
    ['a negative street width', (raw) => (raw.layout.streetWidths.arterial = -10), /^layout at streetWidths\.arterial/],
    ['a river with no width', (raw) => (raw.layout.riverWidth = 0), /^layout at riverWidth/],
    ['a block with no depth', (raw) => (raw.layout.block.depth = 0), /^layout at block\.depth/],
    ['density limits the wrong way round', (raw) => (raw.layout.density = { min: 500, max: 100 }), /^layout at density/],
    ['a lot size for something that is not a building type', (raw) => (raw.layout.lots.lighthouse = { frontage: 10, depth: 10 }), /layout: lots has a size for "lighthouse", which is not a building type/],
    ['a lot too deep for a block', (raw) => (raw.layout.lots.citadel = { frontage: 80, depth: 60 }), /the lot of "citadel" is 80 by 60, which does not fit in a block of 80 by 44/],
    ['a default lot too long for a block', (raw) => (raw.layout.defaultLot = { frontage: 90, depth: 20 }), /the default lot is 90 by 20, which does not fit in a block/],
    ['an exit building type that does not exist', (raw) => (raw.layout.atExits = ['tollbooth']), /layout: atExits lists "tollbooth", which is not a building type/],
    ['a district kind with no placement', (raw) => delete raw.districts.kinds[1].placement, /^districts at kinds\.1\.placement/],
    ['a district placement the layout does not know', (raw) => (raw.districts.kinds[1].placement = 'suburb'), /^districts at kinds\.1\.placement/],
    ['a missing layout file', (raw) => delete raw.layout, /^layout: /],
    ['a shift that ends before it starts without crossing midnight', (raw) => Object.assign(raw.shifts.shifts.day, { start: '22:00', end: '06:00' }), /shifts: "day" ends before it starts; if it runs past midnight, mark it crossesMidnight: true/],
    ['a shift marked as crossing midnight that does not', (raw) => (raw.shifts.shifts.day.crossesMidnight = true), /shifts: "day" is marked crossesMidnight but ends after it starts/],
    ['a rest-day shift with no duty share', (raw) => delete raw.shifts.shifts.night.dutyShare, /shifts: "night" is worked on rest days, so it needs a dutyShare/],
    ['a duty share on a shift that rests', (raw) => (raw.shifts.shifts.day.dutyShare = 0.5), /shifts: "day" has a dutyShare but is not worked on rest days/],
    ['a shift too long to sleep around', (raw) => Object.assign(raw.shifts.shifts.day, { start: '04:00', end: '23:00' }), /shifts: "day" is too long for the species "human"/],
    ['a default shift that is not defined', (raw) => (raw.shifts.default = 'dawn'), /shifts: the default shift "dawn" is not defined/],
    ['an occupation on a shift that is not defined', (raw) => (raw.occupations[0].shift = 'dawn'), /occupations: "baker" names the shift "dawn", which shifts does not define/],
    ['shift shares that do not add up to 1', (raw) => (raw.occupations.find((entry: any) => entry.id === 'watchman').shift = [{ shift: 'watch-day', share: 0.5 }, { shift: 'night', share: 0.4 }]), /occupations: "watchman" has shift shares that add up to 0\.9, not 1/],
    ['a split that lists a shift twice', (raw) => (raw.occupations[0].shift = [{ shift: 'day', share: 0.5 }, { shift: 'day', share: 0.5 }]), /occupations: "baker" lists the shift "day" more than once/],
    ['a split naming a shift that is not defined', (raw) => (raw.occupations[0].shift = [{ shift: 'day', share: 0.5 }, { shift: 'dusk', share: 0.5 }]), /occupations: "baker" names the shift "dusk", which shifts does not define/],
    ['a visit naming a weekday the calendar lacks', (raw) => (raw.visits.visits[0].weekdays = ['Marketday', 'Caturday']), /visits: "market" names the weekday "Caturday", which the calendar does not have/],
    ['a building type called home', (raw) => (raw.workplaces[0].id = 'home'), /a building type is called "home"/],
    ['an avatar walking speed of zero', (raw) => (raw.avatar.walkingSpeed = 0), /^avatar at walkingSpeed/],
    ['a negative avatar walking speed', (raw) => (raw.avatar.walkingSpeed = -1.4), /^avatar at walkingSpeed/],
    ['a perception radius of zero', (raw) => (raw.avatar.perceptionRadius = 0), /^avatar at perceptionRadius/],
    ['a negative perception radius', (raw) => (raw.avatar.perceptionRadius = -30), /^avatar at perceptionRadius/],
    ['a missing avatar file', (raw) => delete raw.avatar, /^avatar: /],
    ['a footprint coverage above the whole lot', (raw) => (raw.layout.footprints.coverage = 1.2), /^layout at footprints\.coverage/],
    ['a negative footprint coverage', (raw) => (raw.layout.footprints.types.shack = -0.1), /^layout at footprints\.types\.shack/],
    ['a footprint coverage for a type that does not exist', (raw) => (raw.layout.footprints.types.bazaar = 0.5), /layout: footprints has a coverage for "bazaar", which is not a building type/],
    ['a negative pace outside', (raw) => (raw.species.human.life.outside.pace = -0.5), /^species at human\.life\.outside\.pace/],
    ['pauses outside the wrong way round', (raw) => (raw.species.human.life.outside.pauseMinutes = { min: 10, max: 2 }), /species: "human" has a shortest pause outside above its longest/],
    ['a colour that is not one', (raw) => (raw.display.categories.military = 'red'), /^display at categories\.military: must be a colour written "#rrggbb"/],
    ['a category with no colour', (raw) => delete raw.display.categories.trade, /^display at categories\.trade/],
    ['a colour for an occupation that does not exist', (raw) => (raw.display.occupations = { jouster: '#112233' }), /display: occupations gives a colour to "jouster", which is not an occupation/],
    ['a missing display file', (raw) => delete raw.display, /^display: /],
    ['a round that stops at a building type that does not exist', (raw) => raw.rounds.deliveries.at.push('bazaar'), /rounds: "deliveries" stops at the building type "bazaar", which does not exist/],
    ['an occupation on a round that is not defined', (raw) => (raw.occupations.find((entry: any) => entry.id === 'carter').round = 'pilgrimage'), /occupations: "carter" names the round "pilgrimage", which rounds does not define/],
    ['a round with more stops at least than at most', (raw) => (raw.rounds.patrol.stops = { min: 9, max: 4 }), /rounds: "patrol" has a least number of stops above its most/],
    ['a round with a share above the whole shift', (raw) => (raw.rounds.patrol.share = 1.5), /^rounds at patrol\.share/],
    ['a chain with no stops', (raw) => (raw.visits.visits.find((entry: any) => entry.id === 'marketing').stops = []), /visits: "marketing" is a chain with no stops/],
    ['a chain stop at a building type that does not exist', (raw) => raw.visits.visits.find((entry: any) => entry.id === 'marketing').stops[0].destinations.push('bazaar'), /visits: "marketing" names the building type "bazaar", which does not exist/],
    ['a people of a species that does not exist', (raw) => (raw.history.peoples.orc.species = 'orc'), /history: the people "orc" names the species "orc", which species does not define/],
    ['a people with a settling block that does not exist', (raw) => (raw.history.peoples.dwarf.settling = 'mountain'), /history: the people "dwarf" names the settling block "mountain", which history.settling does not define/],
    ['a people with no name base', (raw) => (raw.history.peoples.elf.names = []), /^history at peoples\.elf\.names/],
    ['a strife chance above 1', (raw) => (raw.history.peoples.orc.strife = 1.5), /^history at peoples\.orc\.strife/],
    ['a strife loss the wrong way round', (raw) => (raw.history.strife.loss = { min: 0.4, max: 0.1 }), /^history at strife\.loss: min must not be greater than max/],
    ['mountains lower than hills', (raw) => (raw.history.settling.standard.mountains.from = 30), /history: the settling block "standard" has mountains from a lower height than hills/],
    ['a visit that is both a stop and a chain', (raw) => (raw.visits.visits.find((entry: any) => entry.id === 'marketing').destinations = ['tavern']), /visits: "marketing" must be exactly one of/],
    ['a chain after work', (raw) => (raw.visits.visits.find((entry: any) => entry.id === 'marketing').when = 'after-work'), /visits: "marketing" is a chain, which starts from home at a time of day/],
    ['a visit with neither stop nor stroll', (raw) => { const visit = raw.visits.visits.find((entry: any) => entry.id === 'bathhouse'); delete visit.destinations; delete visit.durationMinutes; }, /visits: "bathhouse" must be exactly one of/],
    ['a stroll that favours a building type that does not exist', (raw) => raw.visits.visits.find((entry: any) => entry.id === 'evening-walk').stroll.favour.push('promenade'), /visits: "evening-walk" favours the building type "promenade"/],
    ['a repeated visit with its times the wrong way round', (raw) => (raw.visits.visits.find((entry: any) => entry.id === 'water').timesPerDay = { min: 3, max: 1 }), /visits: "water" has a least number of times a day above its most/],
    ['people on the street with no reach given', (raw) => delete raw.visits.streetReach, /visits: "play-morning" puts people on the street, so visits needs a streetReach/],
    ['a visit on the street that is not outside', (raw) => delete raw.visits.visits.find((entry: any) => entry.id === 'doorstep').outside, /visits: "doorstep" is on the street, so it must be marked outside/],
    ['a landmark with nothing to say which settlements have it', (raw) => { const hall = raw.landmarks.find((entry: any) => entry.id === 'town-hall'); delete hall.minPopulation; }, /landmarks: "town-hall" needs a "when", a minPopulation, spread: true or a count by travellers/],
    ['a landmark with no district and no spread', (raw) => delete raw.landmarks.find((entry: any) => entry.id === 'granary').district, /landmarks: "granary" needs a district to prefer, or spread: true/],
    ['a tier list naming a district kind the pack lacks', (raw) => raw.districts.tierDistricts.wealthy.push('citadel-ward'), /districts: tierDistricts lists the district kind "citadel-ward" for "wealthy", which does not exist/],
    ['a tier list for a tier the pack lacks', (raw) => (raw.districts.tierDistricts.royal = ['upper']), /districts: tierDistricts names the status tier "royal"/],
    ['a tier list naming a kind twice', (raw) => (raw.districts.tierDistricts.poor = [['lower', 'common'], 'lower']), /districts: tierDistricts lists "lower" more than once for "poor"/],
    ['an empty tier list', (raw) => (raw.districts.tierDistricts.poor = []), /^districts at tierDistricts\.poor/],
    ['a housing share for a district kind the pack lacks', (raw) => (raw.districts.housingNearWork.kinds.suburb = 0.5), /districts: housingNearWork has a share for the district kind "suburb", which does not exist/],
    ['a housing share above everything', (raw) => (raw.districts.housingNearWork.share = 1.5), /^districts at housingNearWork\.share/],
    ['a name for homes that are workplaces with no place for the workplace', (raw) => (raw.pack.homeAndWorkLabel = 'Home and shop'), /pack: homeAndWorkLabel "Home and shop" must contain \{workplace\}/],
    ['a time of day that is not one', (raw) => (raw.shifts.shifts.day.start = '8am'), /^shifts at shifts\.day\.start: must be a time of day/],
    ['a visit naming a missing building type', (raw) => raw.visits.visits[0].destinations.push('bazaar'), /visits: "market" names the building type "bazaar", which does not exist/],
    ['a visit with its durations the wrong way round', (raw) => (raw.visits.visits[0].durationMinutes = { min: 60, max: 20 }), /visits: "market" has a shortest duration above its longest/],
    ['a visit whose window ends before it starts', (raw) => (raw.visits.visits[0].when = { from: '12:00', to: '08:00' }), /visits: "market" has a window that ends before it starts/],
    ['a visit defined twice', (raw) => raw.visits.visits.push({ ...raw.visits.visits[0] }), /visits: "market" is defined more than once/],
    ['a visit for a workforce state that does not exist', (raw) => (raw.visits.visits[0].who.states = ['retired']), /^visits at visits\.0\.who\.states/],
    ['a default clock rate that is not on offer', (raw) => (raw.time.defaultRate = 7), /time: defaultRate 7 is not one of the rates listed/],
    ['a clock rate of zero', (raw) => (raw.time.rates = [0, 1]), /^time at rates\.0/],
    ['a week with no days', (raw) => (raw.calendar.week = []), /^calendar at week/],
    ['sunset before sunrise', (raw) => Object.assign(raw.calendar, { sunrise: '19:00', sunset: '06:00' }), /^calendar: sunrise must be before sunset/],
    ['walking speeds out of order', (raw) => raw.species.human.life.walkingSpeed.reverse(), /species: "human" needs walking speeds in rising order of upToAge, the last with no upToAge/],
    ['a walking speed of zero', (raw) => (raw.species.human.life.walkingSpeed[0].metresPerSecond = 0), /^species at human\.life\.walkingSpeed\.0\.metresPerSecond/],
    ['a species with no life settings', (raw) => delete raw.species.dwarf.life, /^species at dwarf\.life/],
    ['a culture mapped to a missing species', (raw) => (raw.cultures.cultures.Norse = 'elf'), /cultures: "Norse" names the species "elf"/],
    ['a default species that is missing', (raw) => (raw.cultures.default = 'elf'), /the default names the species "elf"/],
    ['a multiplier for an unknown occupation', (raw) => (raw.species.dwarf.multipliers.occupations.wizard = 2), /"dwarf" has a multiplier for the occupation "wizard"/],
    ['a probability above one', (raw) => (raw.species.human.workforce.share = 1.4), /^species at human\.workforce\.share/],
    ['an inverted age range', (raw) => (raw.species.human.workforce.workingAges = { min: 60, max: 13 }), /^species at human\.workforce\.workingAges/],
    ['a district name pattern with an unknown word', (raw) => raw.districts.kinds[0].names.push('{colour} Gate'), /name pattern "\{colour\} Gate"/],
    ['a first district kind with a condition', (raw) => Object.assign(raw.districts.kinds[0], { when: 'port', weight: undefined }), /the first kind must have a weight and no condition/],
    ['a file that holds the wrong kind of thing', (raw) => (raw.workplaces = 'bakery'), /^workplaces: /],
    ['a missing file', (raw) => delete raw.districts, /^districts: /],
    ['a setting the format does not define', (raw) => (raw.pack.households.luck = 0.5), /^pack at households/],
  ];
  it.each(cases)('rejects %s', (_, edit, expected) => {
    expect(problemsOf(edit).join('\n')).toMatch(expected);
  });

  it('reports every problem at once, not just the first', () => {
    const problems = problemsOf((raw) => {
      raw.occupations[0].workplace = 'nowhere';
      raw.occupations[1].status = 'rich';
      raw.cultures.default = 'elf';
    });
    expect(problems).toHaveLength(3);
  });

  it('accepts a version written as a number', () => {
    const raw = rawMedievalPack();
    raw.pack.version = 2;
    expect(parsePack(raw).pack.version).toBe('2');
  });
});

describe('loading a pack from disk', () => {
  it('fails with a message naming the folder when a file is missing', () => {
    expect(() => loadPack('/nonexistent/pack')).toThrow(PackError);
    expect(() => readPackFiles('/nonexistent/pack')).toThrow(/\/nonexistent\/pack\/pack\.yaml cannot be read/);
  });
});

describe("the medieval pack's history file", () => {
  const history = medievalPack().history!;

  it('has the six peoples of the prototype, all made with human households for now', () => {
    expect(Object.fromEntries(Object.entries(history.peoples).map(([id, people]) => [id, [people.growth, people.strife, people.names.join(' ')]]))).toEqual({
      human: [0.01, 0.03, 'english gothic roman human-generic'],
      orc: [0.014, 0.075, 'orc'],
      dwarf: [0.008, 0.015, 'dwarven'],
      gnome: [0.008, 0.015, 'gnome'],
      elf: [0.006, 0.006, 'quenya sindarin'],
      drow: [0.006, 0.006, 'dark-elven'],
    });
    expect(new Set(Object.values(history.peoples).map((people) => people.species))).toEqual(new Set(['human']));
    expect(readFileSync(new URL('../../../packs/medieval/history.yaml', import.meta.url), 'utf8')).toMatch(/PEOPLES OTHER THAN HUMAN ARE PLACEHOLDERS, for review/);
  });

  it('scores and crosses the thirteen biomes, glacier a wall', () => {
    const standard = history.settling.standard!;
    expect(Object.keys(standard.habitability)).toHaveLength(13);
    expect(Object.keys(standard.crossing.biomes)).toEqual(Object.keys(standard.habitability));
    expect(standard.crossing.biomes.Glacier).toBe(5000);
  });

  it('may be left out', () => {
    const raw = rawMedievalPack();
    delete raw.history;
    expect(parsePack(raw).history).toBeUndefined();
  });
});
