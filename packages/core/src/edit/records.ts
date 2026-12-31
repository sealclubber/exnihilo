/**
 * Edits of a kept world (phase 7B): every change to a world is one of these records, applied by `applyEdit`, stored
 * in the world's file and kept in its edit log. A later kind of edit, such as raising a cell's height, is a new
 * member of the union and a new branch of `applyEdit`; nothing else needs to change.
 */
import { z } from 'zod';
import { BuildingIdSchema, CitySchema } from '../city/records.ts';
import { LayoutSchema } from '../layout/records.ts';
import { PointSchema, SettlementBriefSchema } from '../schema.ts';

const text = z.string().trim().min(1).max(200);

/** The kinds of entity a `rename` may name. Cultures are not among them: see `RENAME_REFUSED`. */
export const RENAMEABLE = ['settlement', 'state', 'province', 'religion', 'river'] as const;
export type Renameable = (typeof RENAMEABLE)[number];

/**
 * Kinds that cannot be renamed yet, and why. A culture's name is how the pack finds its species
 * (`cultures.yaml`), so renaming one would change who lives in its towns.
 */
export const RENAME_REFUSED: Record<string, string> = {
  culture: "a culture's name is how the setting pack finds its species (cultures.yaml), so renaming it would change the residents of its towns",
};

export const WorldInfoEditSchema = z
  .strictObject({
    kind: z.literal('world-info'),
    name: text.optional(),
    currentYear: z.int().min(-100_000).max(100_000).optional(),
    eraName: text.optional(),
  })
  .refine((edit) => edit.name !== undefined || edit.currentYear !== undefined || edit.eraName !== undefined, {
    message: 'a world-info edit needs at least one of name, currentYear and eraName',
  });

export const RenameEditSchema = z.strictObject({
  kind: z.literal('rename'),
  /** A settlement, state, province, religion or river. */
  entityId: z.string().regex(/^[a-z]+-\d+$/, 'entityId must be an ID such as settlement-641'),
  name: text,
  /** A state's or province's full name, such as "Republic of Porjandia". Left out, it is kept as it was. */
  fullName: text.optional(),
});

/** A named place of a town made by hand: a building, or a spot that is none. */
export const NamedPlaceSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  note: z.string().optional(),
  at: PointSchema,
  buildingType: z.string().min(1).optional(),
  buildingId: BuildingIdSchema.optional(),
});
export type NamedPlace = z.infer<typeof NamedPlaceSchema>;

/** A town made by hand, as the city editor (exnihilo-ce) exports it: made for a brief of its own, not yet for any world. */
export const TownBundleSchema = z.strictObject({
  format: z.literal('exnihilo-bespoke-city'),
  version: z.literal(1),
  /** The commit of this repository whose formats the editor wrote. */
  exnihilo: z.string(),
  brief: SettlementBriefSchema,
  city: CitySchema,
  layout: LayoutSchema,
  places: z.array(NamedPlaceSchema),
  /** What it was drawn as. The editor's own; nothing here reads it, and it is not kept. */
  drawing: z.unknown().optional(),
});
export type TownBundle = z.infer<typeof TownBundleSchema>;

/** Puts a town made by hand where a settlement of the world is. The settlement keeps its place in the world; see `placeTown`. */
export const PlaceTownEditSchema = z.strictObject({
  kind: z.literal('place-town'),
  settlementId: z.string().regex(/^settlement-\d+$/, 'settlementId must be an ID such as settlement-641'),
  town: TownBundleSchema,
});

/** A placed town as the world keeps it: the one city and layout that are stored, since no generator can make them again. */
export const PlacedTownSchema = z.strictObject({ city: CitySchema, layout: LayoutSchema, places: z.array(NamedPlaceSchema) });
export type PlacedTown = z.infer<typeof PlacedTownSchema>;

export const WorldEditSchema = z.union([WorldInfoEditSchema, RenameEditSchema, PlaceTownEditSchema]);
export type WorldEdit = z.infer<typeof WorldEditSchema>;

/** What the log keeps of a `place-town` edit: not the town, which is stored once beside the world. */
export interface PlacedTownNote {
  kind: 'place-town';
  settlementId: string;
  name: string;
  population: number;
  /** What of the drawing and of the world did not meet. */
  notes: string[];
}

/** One edit as the world's log keeps it. */
export interface LoggedEdit {
  number: number;
  /** ISO time, kept by the server. */
  at: string;
  edit: Exclude<WorldEdit, { kind: 'place-town' }> | PlacedTownNote;
}
