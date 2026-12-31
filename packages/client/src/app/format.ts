/** Words for the app's screens: where a world came from, sizes, dates, and what an edit did. Pure. */
import type { LoggedEdit, WorldListItem } from '@worldsim/core';

export const number = (value: number) => value.toLocaleString('en-US');

export function describeOrigin(item: WorldListItem, templateName: (id: string) => string = (id) => id): string {
  if (!item.origin) return 'origin unknown';
  if (item.origin.kind === 'imported') return `imported from ${item.origin.file}`;
  const { template, seed, points } = item.origin.options;
  return `${templateName(template)} · seed ${seed} · ${number(points)} points`;
}

export function describeBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** A date as the lists show it, such as "29 Nov 2026, 14:05". */
export function describeDate(iso: string | undefined): string {
  if (iso === undefined) return '—';
  const date = new Date(iso);
  return `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** What an edit did, in a line. `nameOf` gives the current name of an entity, where it can. */
export function describeEdit(logged: LoggedEdit): string {
  const { edit } = logged;
  if (edit.kind === 'world-info') {
    const parts = [
      edit.name !== undefined ? `name to “${edit.name}”` : undefined,
      edit.currentYear !== undefined ? `year to ${edit.currentYear}` : undefined,
      edit.eraName !== undefined ? `era to “${edit.eraName}”` : undefined,
    ].filter((part) => part !== undefined);
    return `Set the world's ${parts.join(', ')}`;
  }
  if (edit.kind === 'place-town') return `Put ${edit.name} (${number(edit.population)} people) at ${edit.settlementId}${edit.notes.length > 0 ? `. ${edit.notes.join(' ')}` : ''}`;
  return `Renamed ${edit.entityId} to “${edit.name}”${edit.fullName !== undefined ? ` (${edit.fullName})` : ''}`;
}
