/**
 * Prototype, phase 7B (Nov 29, 2026): can AFMG take towns it did not place?
 *
 * Not built or tested by the repository. To run it: copy `packages/worldgen/src/entry.ts`, replace its
 * `await GenerationPipeline.run({});` with `await runWithOurTowns();`, append this function, bundle it with the options
 * of `packages/worldgen/scripts/build.ts`, and call its `generateWorld` in roll mode. `afmg-our-towns-run.ts` is the
 * check that was run on it. Results are in FINDINGS-7B.md, "Can AFMG take towns it did not place?".
 */
/**
 * PROTOTYPE (not committed): AFMG's pipeline step by step, with AFMG's own burgs replaced, between
 * culturesExpand and states, by towns "history" placed: every 40th populated land cell by score, the first eight
 * capitals, each locked with a population and features of its own.
 */
async function runWithOurTowns(): Promise<void> {
  const { Grid } = await import('@/model/graph/grid-generator');
  const { HeightmapGenerator } = await import('@/model/physical/heightmap-generator');
  const { Features } = await import('@/model/physical/features-generator');
  const { Coordinates } = await import('@/model/physical/coordinates');
  const { Temperature } = await import('@/model/physical/temperature-generator');
  const { Precipitation } = await import('@/model/physical/precipitation-generator');
  const { Pack } = await import('@/model/graph/pack-generator');
  const { GraphOverride } = await import('@/model/graph/graph-override');
  const { Measurers } = await import('@/model/annotations/measurers-generator');
  const { Rivers } = await import('@/model/physical/river-generator');
  const { Biomes } = await import('@/model/physical/biomes-generator');
  const { Ice } = await import('@/model/physical/ice-generator');
  const { Goods } = await import('@/model/economy/goods-generator');
  const { Population } = await import('@/model/society/population-generator');
  const { Cultures } = await import('@/model/society/cultures-generator');
  const { Burgs } = await import('@/model/political/burgs-generator');
  const { States } = await import('@/model/political/states-generator');
  const { Routes } = await import('@/model/economy/routes-generator');
  const { Development } = await import('@/model/society/development-generator');
  const { Religions } = await import('@/model/society/religions-generator');
  const { Provinces } = await import('@/model/political/provinces-generator');
  const { Markets } = await import('@/model/economy/markets-generator');
  const { Production } = await import('@/model/economy/production-generator');
  const { Taxes } = await import('@/model/economy/taxes');
  const { Military } = await import('@/model/political/military-generator');
  const { Markers } = await import('@/model/story/markers-generator');
  const { Zones } = await import('@/model/political/zones-generator');
  const { Names } = await import('@/model/society/names-generator');
  const step = async (id: string, run: () => unknown) => {
    try {
      await run();
    } catch (error) {
      throw new Error(`step ${id}: ${(error as Error).message}`);
    }
  };
  await step('grid', () => Grid.prepare(undefined));
  await step('heightmap', () => HeightmapGenerator.generate());
  await step('markupGrid', () => Features.markupGrid());
  await step('depressionLakes', () => Grid.addDeepDepressionLakes());
  await step('nearSeaLakes', () => Grid.openNearSeaLakes());
  await step('mapSize', () => Coordinates.generate());
  await step('temperatures', () => Temperature.generate());
  await step('precipitation', () => Precipitation.generate());
  await step('clearPack', () => Pack.clear());
  await step('clearGraphOverride', () => GraphOverride.clear());
  await step('regraph', () => Pack.generate());
  await step('markupPack', () => Features.markupPack());
  await step('defaultRuler', () => Measurers.createDefaultRuler());
  await step('rivers', () => Rivers.generate());
  await step('biomes', () => Biomes.generate());
  await step('featureGroups', () => Features.defineGroups());
  await step('ice', () => Ice.generate());
  await step('goods', () => Goods.generate());
  await step('rankCells', () => Population.rankCells());
  await step('cultures', () => Cultures.generate());
  await step('culturesExpand', () => Cultures.expand());

  // "History": towns of our own, placed without AFMG's Burgs.generate.
  const { cells } = pack;
  const populated = Array.from(cells.i as Uint32Array).filter((i) => cells.s[i] > 0 && cells.culture[i] && cells.h[i] >= 20).sort((a, b) => cells.s[b] - cells.s[a]);
  const chosen = populated.filter((_, index) => index % 40 === 0);
  const burgs: any[] = [0];
  cells.burg = new Uint16Array(cells.i.length);
  chosen.forEach((cell, index) => {
    const [x, y] = cells.p[cell];
    const i = burgs.length;
    const capital = index < 8 ? 1 : 0;
    const culture = cells.culture[cell];
    burgs.push({
      cell, x, y, i,
      state: capital ? i : 0,
      culture,
      name: `Hist${i}`,
      feature: cells.f[cell],
      capital,
      tags: [],
      lock: false,
      population: capital ? 20 + index : 1 + (index % 7),
      walls: capital ? 1 : 0,
      citadel: capital ? 1 : 0,
      plaza: index % 3 === 0 ? 1 : 0,
      temple: index % 4 === 0 ? 1 : 0,
      shanty: 0,
    });
    cells.burg[cell] = i;
  });
  pack.burgs = burgs;
  void Names;
  await step('assignPorts', () => Burgs.assignPorts());
  for (const burg of burgs.slice(1)) burg.lock = true;
  (globalThis as any).ourTowns = burgs.slice(1).map((b: any) => ({ i: b.i, cell: b.cell, name: b.name, population: b.population, walls: b.walls, capital: b.capital, port: b.port }));

  await step('states', () => States.generate());
  await step('routes', () => Routes.generate());
  await step('development', () => Development.generate());
  await step('religions', () => Religions.generate());
  await step('burgsSpecify', () => Burgs.specify());
  await step('stateStatistics', () => States.collectStatistics());
  await step('stateForms', () => States.defineStateForms());
  await step('provinces', () => Provinces.generate());
  await step('provincePoles', () => Provinces.getPoles());
  await step('riversSpecify', () => Rivers.specify());
  await step('featureNames', () => Features.defineNames());
  await step('markets', () => Markets.generate());
  await step('production', () => Production.produce());
  await step('taxes', () => Taxes.collect());
  await step('military', () => Military.generate());
  await step('markers', () => Markers.generate());
  await step('zones', () => Zones.generate());
}
