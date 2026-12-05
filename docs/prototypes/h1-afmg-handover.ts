/**
 * Prototype, phase H1 (Dec 5, 2026): history's towns, cultures and states handed to AFMG 1.161's later steps.
 *
 * Not built or tested by the repository. To run it: copy `packages/worldgen/src/entry.ts`, replace its
 * `await GenerationPipeline.run({});` with `await runWithHistory();`, append this function, and bundle it with the
 * options of `packages/worldgen/scripts/build.ts`. It reads a history made by `h1_settling.py` for the same seed
 * (`H1_HISTORY`, a JSON file: `{n, hsum, cultures: [{base, capital_cell}], towns: [{cell, pop, state, capital}],
 * cellState: number[]}`, towns with capitals first, states numbered from 1 in capital order).
 *
 * What it showed, on seed 1127, `continents`, 10,000 points, 600 years, four peoples (371 towns, 13 states):
 * every town kept its cell, population and state; every town ended on a route; every cell kept history's state;
 * names came from each culture's name base; our importer read the export with no warning and every population
 * exactly; all 371 cities were made and six layouts kept every invariant. See `sim-h1.md`.
 */
async function runWithHistory(): Promise<void> {
  const fs = await import('node:fs');
  const H = JSON.parse(fs.readFileSync(process.env.H1_HISTORY as string, 'utf8'));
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
  const { NameBases } = await import('@/model/society/names/name-bases');
  const { Lore } = await import('@/model/story/lore');
  const { Toponyms } = await import('@/model/society/names/toponyms-generator');
  const { AddedLabels } = await import('@/model/annotations/added-labels');
  const { Legends } = await import('@/model/annotations/legends');
  const { Journeys } = await import('@/model/story/journeys/journeys-generator');
  const skip = new Set((process.env.H1_SKIP ?? '').split(',').filter(Boolean));
  const step = async (id: string, run: () => unknown) => {
    if (skip.has(id)) return;
    try { await run(); } catch (error) { throw new Error(`step ${id}: ${(error as Error).stack}`); }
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

  const pack = (globalThis as any).pack; const { cells } = pack;
  let hsum = 0; for (const h of cells.h) hsum += h;
  if (cells.i.length !== H.n || hsum !== H.hsum) throw new Error(`terrain differs from history's: ${cells.i.length}/${hsum} vs ${H.n}/${H.hsum}`);

  // Cultures: ours, one per capital, in place of Cultures.generate and Cultures.expand.
  const colours = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#800000', '#aaffc3'];
  pack.cultures = [{ name: 'Wildlands', i: 0, base: 'english', shield: 'round', type: 'Generic', tags: [] },
    ...H.cultures.map((c: any, k: number) => ({ name: '', i: k + 1, base: c.base, shield: 'round', type: 'Generic', center: c.capital_cell, color: colours[k % colours.length], expansionism: 1, origins: [0], tags: [] }))];
  cells.culture = new Uint16Array(cells.i.length);
  for (let i = 0; i < cells.i.length; i++) cells.culture[i] = H.cellState[i];
  await step('nameBases', () => NameBases.loadUsed());
  await step('cultureNames', () => Cultures.defineNames());
  await step('lore', () => Lore.generate());
  await step('riversSpecify', () => Rivers.specify());
  await step('featureNames', () => Features.defineNames());

  // Burgs: history's, capitals first, in place of Burgs.generate.
  const o = (globalThis as any).options; const unit = o.map.units.population.scale * o.map.units.population.urbanization.rate;
  (globalThis as any).h1Unit = unit;
  const burgs: any[] = [0];
  cells.burg = new Uint16Array(cells.i.length);
  for (const t of H.towns) {
    const [x, y] = cells.p[t.cell]; const i = burgs.length;
    burgs.push({ cell: t.cell, x, y, i, state: t.state, culture: t.state, feature: cells.f[t.cell], capital: t.capital, tags: [], population: t.pop / unit });
    cells.burg[t.cell] = i;
  }
  pack.burgs = burgs;
  await step('assignPorts', () => Burgs.assignPorts());
  await step('capitalNames', () => Toponyms.nameBurgs(burgs, '', (b: any) => Boolean(b.capital)));

  await step('states', () => States.generate());
  // States: history's borders in place of what AFMG grew.
  const afmgState = Uint16Array.from(cells.state);
  let moved = 0;
  for (let i = 0; i < cells.i.length; i++) { if (cells.h[i] >= 20 && afmgState[i] !== H.cellState[i]) moved++; cells.state[i] = H.cellState[i]; }
  for (const b of burgs.slice(1)) b.state = H.towns[b.i - 1].state;
  (globalThis as any).h1Report = { cellsWhereAfmgStatesDiffered: moved, landCells: Array.from(cells.h as Uint8Array).filter((h: number) => h >= 20).length };
  await step('statePoles', () => States.getPoles());
  await step('stateNeighbors', () => States.findNeighbors());

  await step('routes', () => Routes.generate());
  await step('development', () => Development.generate());
  await step('religions', () => Religions.generate());
  // AFMG's own rules for walls, plaza and the rest, on history's population; then locked, so `specify` only groups and names.
  for (const b of burgs.slice(1)) { (Burgs as any).defineEmblem(b); (Burgs as any).defineFeatures(b); b.lock = true; }
  await step('burgsSpecify', () => Burgs.specify());
  await step('routeNames', () => Routes.defineNames());
  await step('stateStatistics', () => States.collectStatistics());
  await step('stateForms', () => States.defineStateForms());
  await step('provinces', () => Provinces.generate());
  await step('provincePoles', () => Provinces.getPoles());
  await step('markets', () => Markets.generate());
  await step('production', () => Production.produce());
  await step('taxes', () => Taxes.collect());
  await step('military', () => Military.generate());
  await step('markers', () => Markers.generate());
  await step('zones', () => Zones.generate());
  await step('addedLabels', () => AddedLabels.initiate());
  await step('journeys', () => Journeys.generate());
  await step('legends', () => Legends.initiate());
}
