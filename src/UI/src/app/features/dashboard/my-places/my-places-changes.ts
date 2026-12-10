import { Changelog } from '../../../interfaces/changelog';
import { DatasetInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';

/** A dataset that changed after the reader's last visit to a place. */
export interface ChangedDataset {
  readonly id: string;
  readonly title: string;
}

/**
 * The datasets the changelog says were added or got a new version on a build day after `seen` (both `yyyy-MM-dd`),
 * and that have values at the place's `level` (the catalog's dataset levels), each once, in the changelog's order.
 * Removals and overlays are left out: there is nothing to open for them at a place. Nothing is invented: a dataset
 * is listed only when a changelog entry names it.
 */
export function changedSince(
  changelog: Changelog | null | undefined,
  seen: string,
  level: GeoLevel | undefined,
  dataset: (id: string) => DatasetInfo | undefined,
): ChangedDataset[] {
  if (!changelog || !level) {
    return [];
  }
  const listed = new Set<string>();
  const result: ChangedDataset[] = [];
  for (const e of changelog.entries) {
    if (e.kind !== 'dataset' || e.change === 'removed' || e.date <= seen || listed.has(e.id)) {
      continue;
    }
    const info = dataset(e.id);
    if (info?.geoLevels.includes(level)) {
      listed.add(e.id);
      result.push({ id: info.id, title: info.title });
    }
  }
  return result;
}
