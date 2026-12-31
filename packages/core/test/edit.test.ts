/**
 * Phase 7B, step 5: edits of a kept world. Each kind applies to Lomia and changes only what it names, every copy of a
 * renamed name included; a bad edit is refused naming its field or entity; several edits apply all or nothing; and a
 * renamed settlement's city has the same people in the same households, jobs and buildings.
 */
import { describe, expect, it } from 'vitest';
import { type World, EditError, RENAMEABLE, applyEdit, applyEdits, changedEntities, generateCity, importAfmg } from '../src/index.ts';
import { loadLomia } from './fixture.ts';
import { medievalPack } from './pack.ts';

const lomia: World = importAfmg(loadLomia()).world;
const frozen = JSON.stringify(lomia);
const brief = (world: World, id: string) => world.settlements.find((entry) => entry.id === id)!;

/** Every entity of `after` that differs from `before`, by ID. */
const differing = (before: World, after: World) => changedEntities(before, after).map(({ entity }) => entity.id).sort();

describe('a world-info edit', () => {
  it('changes the name, year and era, and nothing else', () => {
    const edited = applyEdit(lomia, { kind: 'world-info', name: 'New Lomia', currentYear: 900, eraName: 'Second Era' });
    expect(edited.info).toEqual({ ...lomia.info, name: 'New Lomia', currentYear: 900, eraName: 'Second Era' });
    expect(differing(lomia, edited)).toEqual([]);
    expect(edited.settlements).toBe(lomia.settlements);
    expect(applyEdit(lomia, { kind: 'world-info', currentYear: 1 }).info).toEqual({ ...lomia.info, currentYear: 1 });
    expect(JSON.stringify(lomia)).toBe(frozen);
  });
});

describe('a rename', () => {
  it('renames a settlement, and where routes say they lead to it', () => {
    const id = 'settlement-641';
    const edited = applyEdit(lomia, { kind: 'rename', entityId: id, name: 'New Badanos' });
    expect(brief(edited, id).name).toBe('New Badanos');
    const leading = lomia.settlements.filter((entry) => entry.routes.some((exit) => exit.leadsTo?.settlementId === id)).map((entry) => entry.id);
    expect(leading.length).toBeGreaterThan(0);
    expect(differing(lomia, edited)).toEqual([id, ...leading].sort());
    for (const other of leading) {
      for (const exit of brief(edited, other).routes) if (exit.leadsTo?.settlementId === id) expect(exit.leadsTo.name).toBe('New Badanos');
    }
    // Apart from the names, the briefs are as they were.
    const unnamed = (world: World) => JSON.stringify(world.settlements).replaceAll('"New Badanos"', `"${brief(lomia, id).name}"`);
    expect(unnamed(edited)).toBe(JSON.stringify(lomia.settlements));
    expect(JSON.stringify(lomia)).toBe(frozen);
  });

  it('renames a state, its full name if given, in every brief of it, and in every route lead to one of its towns', () => {
    const state = lomia.states[5]!;
    const edited = applyEdit(lomia, { kind: 'rename', entityId: state.id, name: 'Freeland', fullName: 'Free Republic of Freeland' });
    expect(edited.states[5]).toEqual({ ...state, name: 'Freeland', fullName: 'Free Republic of Freeland' });
    const members = new Set(lomia.settlements.filter((entry) => entry.state.id === state.id).map((entry) => entry.id));
    for (const entry of edited.settlements) {
      if (members.has(entry.id)) expect(entry.state).toEqual({ id: state.id, name: 'Freeland', fullName: 'Free Republic of Freeland' });
      for (const exit of entry.routes) if (exit.leadsTo && members.has(exit.leadsTo.settlementId)) expect(exit.leadsTo.state).toBe('Freeland');
    }
    // A name alone keeps the full name.
    expect(applyEdit(lomia, { kind: 'rename', entityId: state.id, name: 'Freeland' }).states[5]!.fullName).toBe(state.fullName);
  });

  it('renames a province, a religion and a river, in every brief that names them', () => {
    const province = lomia.settlements.find((entry) => entry.province)!.province!;
    const religion = lomia.religions[1]!;
    const river = lomia.settlements.find((entry) => entry.river)!.river!;
    const edited = applyEdits(lomia, [
      { kind: 'rename', entityId: province.id, name: 'Lowmarch' },
      { kind: 'rename', entityId: religion.id, name: 'The Old Way' },
      { kind: 'rename', entityId: river.id, name: 'Greywater' },
    ]);
    expect(edited.provinces.find((entry) => entry.id === province.id)!.name).toBe('Lowmarch');
    expect(edited.religions.find((entry) => entry.id === religion.id)!.name).toBe('The Old Way');
    expect(edited.rivers.find((entry) => entry.id === river.id)!.name).toBe('Greywater');
    for (const entry of edited.settlements) {
      if (entry.province?.id === province.id) expect(entry.province).toEqual({ ...province, name: 'Lowmarch' });
      if (entry.religion.id === religion.id) expect(entry.religion.name).toBe('The Old Way');
      if (entry.river?.id === river.id) expect(entry.river.name).toBe('Greywater');
    }
    expect(JSON.stringify(lomia)).toBe(frozen);
  });

  it('leaves the same people in the same households, jobs and buildings in a renamed settlement', () => {
    // Vereceldo: a village of 253, quick to make.
    const id = 'settlement-455';
    const pack = medievalPack();
    const before = generateCity(brief(lomia, id), pack);
    const after = generateCity(brief(applyEdit(lomia, { kind: 'rename', entityId: id, name: 'Newcastle' }), id), pack);
    expect(after.people).toEqual(before.people);
    expect(after.households).toEqual(before.households);
    expect(after.buildings).toEqual(before.buildings);
    expect(after.districts.map(({ name: _name, ...rest }) => rest)).toEqual(before.districts.map(({ name: _name, ...rest }) => rest));
    expect(after.summary.settlementName).toBe('Newcastle');
    expect({ ...after.summary, settlementName: before.summary.settlementName }).toEqual(before.summary);
  });
});

describe('edits refused', () => {
  const refused = (edit: unknown, message: RegExp) => {
    expect(() => applyEdit(lomia, edit)).toThrow(EditError);
    expect(() => applyEdit(lomia, edit)).toThrow(message);
  };

  it.each([
    [{ kind: 'paint' }, /^an edit's kind must be world-info, rename or place-town, but is "paint"/],
    [{ kind: 'world-info' }, /^world-info edit: the edit: a world-info edit needs at least one of name, currentYear and eraName/],
    [{ kind: 'world-info', name: '  ' }, /^world-info edit: name: /],
    [{ kind: 'world-info', currentYear: 1.5 }, /^world-info edit: currentYear: /],
    [{ kind: 'world-info', colour: 'red' }, /^world-info edit: /],
    [{ kind: 'rename', entityId: 'settlement-641' }, /^rename edit: name: /],
    [{ kind: 'rename', entityId: 'Badanos', name: 'X' }, /^rename edit: entityId: entityId must be an ID such as settlement-641/],
    [{ kind: 'rename', entityId: 'settlement-99999', name: 'X' }, /^rename edit: the world has no settlement "settlement-99999"/],
    [{ kind: 'rename', entityId: 'cell-1', name: 'X' }, new RegExp(`^rename edit: entityId must name one of ${RENAMEABLE.join(', ')}; cell-1 is a cell`)],
    [{ kind: 'rename', entityId: 'culture-1', name: 'X' }, /^rename edit: culture-1 cannot be renamed: a culture's name is how the setting pack finds its species/],
    [{ kind: 'rename', entityId: 'settlement-641', name: 'X', fullName: 'Y' }, /^rename edit: fullName is for a state or a province, not a settlement/],
  ])('refuses %j', (edit, message) => refused(edit, message));

  it('applies several edits all or nothing, saying which one failed', () => {
    expect(() => applyEdits(lomia, [{ kind: 'world-info', name: 'Fine' }, { kind: 'rename', entityId: 'settlement-99999', name: 'X' }])).toThrow(
      /^edit 2 of 2: rename edit: the world has no settlement "settlement-99999"/,
    );
    expect(JSON.stringify(lomia)).toBe(frozen);
  });
});
