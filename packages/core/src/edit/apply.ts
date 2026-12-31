/**
 * Applies an edit to a world. Pure: it returns a new world and changes nothing it was given. Every entity the edit
 * does not touch is the very object it was, so that what to store again can be told by identity.
 *
 * A name is copied into other records (a brief carries its state's, province's, religion's and river's names, and a
 * route exit the name, culture and state of the settlement it leads to), and a rename changes every copy.
 */
import { type EntityKind, type World, WorldSchema } from '../schema.ts';
import { placeTown } from './place.ts';
import { type PlacedTown, PlaceTownEditSchema, RENAMEABLE, RENAME_REFUSED, RenameEditSchema, type Renameable, type WorldEdit, WorldInfoEditSchema } from './records.ts';

import { EditError } from './error.ts';

export { EditError };

const SCHEMAS = { 'world-info': WorldInfoEditSchema, rename: RenameEditSchema, 'place-town': PlaceTownEditSchema } as const;

const LIST: Record<Renameable, 'settlements' | 'states' | 'provinces' | 'religions' | 'rivers'> = {
  settlement: 'settlements',
  state: 'states',
  province: 'provinces',
  religion: 'religions',
  river: 'rivers',
};

/** Checks an edit's shape, or throws an `EditError` naming the field at fault. */
export function parseEdit(given: unknown): WorldEdit {
  const kind = typeof given === 'object' && given !== null ? (given as { kind?: unknown }).kind : undefined;
  if (typeof kind !== 'string' || !Object.hasOwn(SCHEMAS, kind)) throw new EditError(`an edit's kind must be world-info, rename or place-town, but is ${JSON.stringify(kind)}`);
  const parsed = SCHEMAS[kind as keyof typeof SCHEMAS].safeParse(given);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  throw new EditError(`${kind} edit: ${issue.path.join('.') || 'the edit'}: ${issue.message}`);
}

export function applyEdit(world: World, given: unknown): World {
  const edit = parseEdit(given);
  const next = edit.kind === 'world-info' ? editInfo(world, edit) : edit.kind === 'rename' ? rename(world, edit) : place(world, edit);
  const checked = WorldSchema.safeParse(next);
  if (!checked.success) throw new EditError(`the edit would leave the world outside the world format: ${checked.error.issues[0]?.message}`);
  return next;
}

/** Applies several edits in order, all or nothing. */
export function applyEdits(world: World, edits: readonly unknown[]): World {
  return edits.reduce<World>((changed, edit, index) => {
    try {
      return applyEdit(changed, edit);
    } catch (error) {
      if (error instanceof EditError && edits.length > 1) throw new EditError(`edit ${index + 1} of ${edits.length}: ${error.message}`);
      throw error;
    }
  }, world);
}

/** The towns that edits applied in order put into a world, by settlement, with what did not meet: to be stored beside it. */
export function placedTowns(world: World, edits: readonly unknown[]): Map<string, { town: PlacedTown; notes: string[] }> {
  const placed = new Map<string, { town: PlacedTown; notes: string[] }>();
  let changed = world;
  for (const given of edits) {
    if ((given as { kind?: unknown } | null)?.kind === 'place-town') {
      const { settlementId, town } = parseEdit(given) as Extract<WorldEdit, { kind: 'place-town' }>;
      const made = placeTown(changed, settlementId, town);
      placed.set(settlementId, { town: made.town, notes: made.notes });
    }
    changed = applyEdit(changed, given);
  }
  return placed;
}

/** The settlement's brief becomes the placed town's, and the routes that lead to it say its new name and size. */
function place(world: World, edit: Extract<WorldEdit, { kind: 'place-town' }>): World {
  const { brief } = placeTown(world, edit.settlementId, edit.town);
  const { name, population, sizeGroup } = brief;
  return {
    ...world,
    settlements: world.settlements.map((other) => {
      if (other.id === brief.id) return brief;
      const routes = mapSome(other.routes, (exit) => (exit.leadsTo?.settlementId === brief.id ? { ...exit, leadsTo: { ...exit.leadsTo, name, population, sizeGroup } } : exit));
      return routes === other.routes ? other : { ...other, routes };
    }),
  };
}

function editInfo(world: World, edit: Extract<WorldEdit, { kind: 'world-info' }>): World {
  return {
    ...world,
    info: {
      ...world.info,
      ...(edit.name !== undefined && { name: edit.name }),
      ...(edit.currentYear !== undefined && { currentYear: edit.currentYear }),
      ...(edit.eraName !== undefined && { eraName: edit.eraName }),
    },
  };
}

/** Maps a list, keeping the list itself when nothing in it changed. */
function mapSome<T>(items: T[], change: (item: T) => T): T[] {
  let changed = false;
  const mapped = items.map((item) => {
    const next = change(item);
    if (next !== item) changed = true;
    return next;
  });
  return changed ? mapped : items;
}

function rename(world: World, edit: Extract<WorldEdit, { kind: 'rename' }>): World {
  const kind = edit.entityId.replace(/-\d+$/, '');
  if (RENAME_REFUSED[kind]) throw new EditError(`rename edit: ${edit.entityId} cannot be renamed: ${RENAME_REFUSED[kind]}`);
  if (!(RENAMEABLE as readonly string[]).includes(kind)) throw new EditError(`rename edit: entityId must name one of ${RENAMEABLE.join(', ')}; ${edit.entityId} is a ${kind}`);
  const list = LIST[kind as Renameable];
  const found = (world[list] as Array<{ id: string }>).some((entity) => entity.id === edit.entityId);
  if (!found) throw new EditError(`rename edit: the world has no ${kind} "${edit.entityId}"`);
  const { entityId: id, name } = edit;
  const hasFull = kind === 'state' || kind === 'province';
  if (edit.fullName !== undefined && !hasFull) throw new EditError(`rename edit: fullName is for a state or a province, not a ${kind}`);
  const named = <T extends { id: string; name: string; fullName?: string }>(entity: T): T =>
    entity.id === id ? { ...entity, name, ...(edit.fullName !== undefined && { fullName: edit.fullName }) } : entity;

  const next: World = { ...world, [list]: mapSome(world[list] as Array<{ id: string; name: string }>, named) };
  // The copies in the briefs, and in the route exits that lead to a settlement of the renamed thing.
  const stateOf = new Map(world.settlements.map((brief) => [brief.id, brief.state.id]));
  next.settlements = mapSome(next.settlements, (brief) => {
    let changed = brief;
    const set = (patch: Partial<typeof brief>) => (changed = { ...changed, ...patch });
    if (kind === 'settlement' && brief.id === id) set({ name });
    if (kind === 'state' && brief.state.id === id) set({ state: named(brief.state) });
    if (kind === 'province' && brief.province?.id === id) set({ province: named(brief.province) });
    if (kind === 'religion' && brief.religion.id === id) set({ religion: named(brief.religion) });
    if (kind === 'river' && brief.river?.id === id) set({ river: { ...brief.river, name } });
    if (kind === 'settlement' || kind === 'state') {
      const routes = mapSome(brief.routes, (exit) => {
        const lead = exit.leadsTo;
        if (!lead) return exit;
        if (kind === 'settlement' && lead.settlementId === id) return { ...exit, leadsTo: { ...lead, name } };
        if (kind === 'state' && stateOf.get(lead.settlementId) === id) return { ...exit, leadsTo: { ...lead, state: name } };
        return exit;
      });
      if (routes !== brief.routes) set({ routes });
    }
    return changed;
  });
  return next;
}

/** The entities of `after` that are not the very objects of `before`: what an edit changed, to be stored again. */
export function changedEntities(before: World, after: World): Array<{ kind: EntityKind; entity: { id: string } }> {
  const kinds: Array<[EntityKind, keyof World]> = [
    ['cell', 'cells'],
    ['state', 'states'],
    ['province', 'provinces'],
    ['culture', 'cultures'],
    ['religion', 'religions'],
    ['river', 'rivers'],
    ['route', 'routes'],
    ['settlement', 'settlements'],
  ];
  return kinds.flatMap(([kind, list]) => {
    const old = before[list] as Array<{ id: string }>;
    const now = after[list] as Array<{ id: string }>;
    if (old === now) return [];
    return now.flatMap((entity, index) => (entity === old[index] ? [] : [{ kind, entity }]));
  });
}
