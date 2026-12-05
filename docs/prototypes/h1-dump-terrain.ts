import { writeFileSync } from 'node:fs';
import { loadGenerator } from '../../packages/worldgen/src/generator.ts';
const [seed, template, points, out] = process.argv.slice(2);
const g = await loadGenerator();
const t0 = Date.now();
const { pack, grid, options } = await g.generate({ map: { seed, graph: { points: Number(points) } }, generation: { template } } as any, { roll: true });
console.log('generated in', Date.now() - t0, 'ms');
const c = pack.cells;
console.log('cell keys', Object.keys(c).join(' '));
console.log('grid cell keys', Object.keys(grid.cells).join(' '));
console.log('pack keys', Object.keys(pack).join(' '));
console.log('biomes', JSON.stringify(Object.keys((globalThis as any).biomesData ?? {})));
const arr = (a: any) => Array.from(a ?? []);
const n = c.i.length;
writeFileSync(out, JSON.stringify({
  n, w: options?.map?.width ?? (globalThis as any).graphWidth, hgt: options?.map?.height ?? (globalThis as any).graphHeight,
  p: c.p, c: c.c.map((x: any) => arr(x)), h: arr(c.h), biome: arr(c.biome), r: arr(c.r), fl: arr(c.fl), s: arr(c.s), area: arr(c.area),
  t: arr(c.t), haven: arr(c.haven), harbor: arr(c.harbor), f: arr(c.f), g: arr(c.g), pop: arr(c.pop), conf: arr(c.conf),
  temp: arr(c.g).map((gi: any) => grid.cells.temp[gi]), prec: arr(c.g).map((gi: any) => grid.cells.prec[gi]),
  burg: arr(c.burg), state: arr(c.state), culture: arr(c.culture),
  burgs: pack.burgs.filter((b: any) => b && b.i && !b.removed).map((b: any) => ({ i: b.i, cell: b.cell, x: b.x, y: b.y, pop: b.population, capital: b.capital, state: b.state, port: b.port, name: b.name })),
  features: pack.features.map((f: any) => f && ({ i: f.i, type: f.type, land: f.land, group: f.group, cells: f.cells })),
  optMap: options?.map,
}));
console.log('n', n, 'burgs', pack.burgs.length - 1, 'states', pack.states.length - 1);
