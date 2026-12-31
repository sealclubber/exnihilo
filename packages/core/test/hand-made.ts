/** A town as the city editor exports one, made here from a settlement of Lomia: for tests of placing it in a world. */
import { type SettingPack, type SettlementBrief, type TownBundle, generateCity, generateLayout } from '../src/index.ts';

export function handMade(source: SettlementBrief, pack: SettingPack, changes: Partial<SettlementBrief> = {}): TownBundle {
  const brief: SettlementBrief = { ...source, id: 'settlement-1', name: 'Sandhaven', ...changes };
  const city = generateCity(brief, pack);
  const layout = generateLayout(city, brief, pack);
  const tavern = city.buildings.find((building) => building.type === 'tavern')!;
  const at = layout.lots.find((lot) => lot.buildingId === tavern.id)!.polygon[0]!;
  return JSON.parse(
    JSON.stringify({ format: 'exnihilo-bespoke-city', version: 1, exnihilo: 'test', brief, city, layout, places: [{ id: 'place-a', name: 'The Drowned Bell', at, buildingType: 'tavern', buildingId: tavern.id }], drawing: { anything: true } }),
  ) as TownBundle;
}
