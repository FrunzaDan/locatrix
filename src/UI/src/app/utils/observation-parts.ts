import { GeoLevel } from '../interfaces/geography';
import {
  ObservationPart,
  ObservationsArtifact,
  ObservationsManifest,
} from '../interfaces/observations';

/** Whether an observations file is a manifest of yearly parts (ADR-0009, 2026-12-03 amendment). */
export function isManifest(
  artifact: ObservationsArtifact | ObservationsManifest,
): artifact is ObservationsManifest {
  return 'parts' in artifact && Array.isArray(artifact.parts);
}

/** The year a period belongs to: its first four characters ("2024-Q1" → "2024"), as the pipeline splits them. */
export function yearOf(period: string): string {
  return period.slice(0, 4);
}

/** The manifest's parts of the given years, in manifest order; a year the dataset does not have is skipped. */
export function partsOf(
  manifest: ObservationsManifest,
  years: Iterable<string>,
): ObservationPart[] {
  const wanted = new Set(years);
  return manifest.parts.filter((p) => wanted.has(p.year));
}

/**
 * Joins yearly parts into one artifact: all the manifest's parts, or some of them (`selected`). A file from another
 * dataset, with other columns, or with a different row count than the manifest lists is an error: mixing files of two
 * builds would show wrong numbers.
 */
export function joinParts(
  manifest: ObservationsManifest,
  selected: readonly ObservationPart[],
  files: readonly ObservationsArtifact[],
): ObservationsArtifact {
  if (files.length !== selected.length) {
    throw new Error(`${manifest.datasetId}: ${files.length} of ${selected.length} yearly files`);
  }
  files.forEach((file, i) => {
    const expected = selected[i];
    if (
      file.datasetId !== manifest.datasetId ||
      file.columns.join() !== manifest.columns.join() ||
      file.rows.length !== expected.observationCount
    ) {
      throw new Error(
        `${manifest.datasetId}: the file for ${expected.year} does not match its manifest`,
      );
    }
  });
  return {
    datasetId: manifest.datasetId,
    version: manifest.version,
    ...(manifest.licence ? { licence: manifest.licence } : {}),
    columns: manifest.columns,
    rows: files.flatMap((p) => p.rows),
  };
}

/** Sorted periods of an indicator at a level, as the manifest lists them. */
export function coveragePeriods(
  manifest: ObservationsManifest,
  indicatorId: string,
  level: GeoLevel,
): readonly string[] {
  return manifest.coverage[indicatorId]?.[level] ?? [];
}
