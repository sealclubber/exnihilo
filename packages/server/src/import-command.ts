/**
 * The import command: reads a map-generator export from disk, runs the pure
 * importer from core, and stores the result.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { type ImportReport, importAfmg } from '@worldsim/core';
import { WorldLibrary } from './library.ts';
import { WorldStore } from './storage.ts';

function readExport(exportPath: string): unknown {
  try {
    return JSON.parse(readFileSync(exportPath, 'utf8'));
  } catch (error) {
    throw new Error(`cannot read ${exportPath}: ${(error as Error).message}`);
  }
}

/** Imports an export into the library as a new world. */
export function importIntoLibrary(exportPath: string, libraryPath: string, name?: string): { id: string; report: ImportReport } {
  const { world, report } = importAfmg(readExport(exportPath));
  const library = new WorldLibrary(libraryPath);
  const id = library.create(world, report, { kind: 'imported', file: basename(exportPath) });
  if (name !== undefined) {
    // A name of our own is an edit of the imported world, as every change to a world is.
    const store = new WorldStore(library.pathOf(id));
    try {
      store.edit([{ kind: 'world-info', name }], new Date().toISOString());
    } finally {
      store.close();
    }
  }
  return { id, report };
}

/** Imports an export into one world file, replacing what it held. */
export function importFile(exportPath: string, storePath: string): ImportReport {
  const { world, report } = importAfmg(readExport(exportPath));
  const store = new WorldStore(storePath);
  try {
    store.save(world, report);
  } finally {
    store.close();
  }
  return report;
}

export function formatReport(report: ImportReport): string {
  const lines = [`Imported from ${report.source.tool} ${report.source.version}`, ''];
  for (const [kind, count] of Object.entries(report.counts)) {
    lines.push(`  ${kind.padEnd(12)}${String(count).padStart(6)}`);
  }
  lines.push('', report.warnings.length === 0 ? 'No warnings.' : `Warnings (${report.warnings.length}):`);
  for (const warning of report.warnings) {
    lines.push(`  [${warning.code}] ${warning.entity} ${warning.message}`);
  }
  if (report.ignoredSections.length > 0) {
    lines.push('', `Not read: ${report.ignoredSections.join(', ')}`);
  }
  return lines.join('\n');
}
