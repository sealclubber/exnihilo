/** The check run on the bundle of `afmg-our-towns-steps.ts` (phase 7B prototype; not run by the repository). */
import { importAfmg } from '../../packages/core/src/index.ts';
const { generateWorld } = await import(new URL('./proto.mjs', import.meta.url).href);
const made = await generateWorld({ map: { seed: '1127', graph: { points: 10000 } }, generation: { template: 'continents' } }, { roll: true });
const ours = (globalThis as any).ourTowns as any[];
const burgs = made.pack.burgs.filter((b: any) => b && b.i && !b.removed);
console.log('placed', ours.length, 'after the pipeline', burgs.length, 'burgs');
let kept = 0, moved = 0, changed: string[] = [];
for (const o of ours) {
  const b = made.pack.burgs[o.i];
  if (!b || b.cell !== o.cell) { moved++; continue; }
  kept++;
  for (const k of ['name', 'population', 'walls', 'capital']) if (b[k] !== o[k]) changed.push(`${o.i}.${k}: ${o[k]} -> ${b[k]}`);
}
console.log('same id and cell', kept, 'moved or gone', moved, 'fields changed', changed.length, changed.slice(0, 6));
const states = made.pack.states.filter((s: any) => s.i && !s.removed);
console.log('states', states.length, 'capitals are ours:', states.every((s: any) => ours.find((o) => o.i === s.capital && o.capital === 1)));
console.log('burgs with a state', burgs.filter((b: any) => b.state).length, 'ports', burgs.filter((b: any) => b.port).length);
console.log('routes', made.pack.routes.length, 'provinces', made.pack.provinces.filter((p: any) => p.i && !p.removed).length, 'religions', made.pack.religions.length, 'rivers named', made.pack.rivers.filter((r: any) => r.name).length, '/', made.pack.rivers.length);
const connected = new Set(made.pack.routes.flatMap((r: any) => r.points.map((p: any) => p[2])));
console.log('our towns on a route', ours.filter((o) => connected.has(o.cell)).length, '/', ours.length);
console.log('groups', JSON.stringify(Object.fromEntries(Object.entries(burgs.reduce((a: any, b: any) => ((a[b.group] = (a[b.group] ?? 0) + 1), a), {})))));
const { world, report } = importAfmg(JSON.parse(made.json));
console.log('imported settlements', world.settlements.length, 'warnings', report.warnings.length, 'sample', JSON.stringify(world.settlements.slice(0, 2).map((s) => ({ name: s.name, pop: s.population, size: s.sizeGroup, flags: s.flags, state: s.state.name, routes: s.routes.length, tags: s.specialtyTags }))));
