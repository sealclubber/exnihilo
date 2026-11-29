/**
 * Edits of a kept world (phase 7B): every change to a world is one of these records, applied by `applyEdit`, stored
 * in the world's file and kept in its edit log. A later kind of edit, such as raising a cell's height, is a new
 * member of the union and a new branch of `applyEdit`; nothing else needs to change.
 */
import { z } from 'zod';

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

export const WorldEditSchema = z.union([WorldInfoEditSchema, RenameEditSchema]);
export type WorldEdit = z.infer<typeof WorldEditSchema>;

/** One edit as the world's log keeps it. */
export interface LoggedEdit {
  number: number;
  /** ISO time, kept by the server. */
  at: string;
  edit: WorldEdit;
}
