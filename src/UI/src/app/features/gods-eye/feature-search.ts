import { fold } from '../../core/i18n/text';
import { SearchIndexArtifact } from '../../interfaces/search-index';

/** The most overlay features the search lists, after the places. */
export const MAX_FEATURE_SUGGESTIONS = 8;

/** One named overlay feature the search can find (from `search/<CC>/features.json`, ADR-0075). */
export interface FeatureEntry {
  readonly layerId: string;
  readonly id: string;
  readonly name: string;
  /** The name folded (no diacritics, lower case), as the query is. */
  readonly key: string;
  /** [longitude, latitude]. */
  readonly position: readonly [number, number];
  readonly place?: string;
  /** How many features its layer has: on a tie, a rarer layer's feature (a station) comes before a common one's (a stop). */
  readonly layerSize: number;
}

/** The entries of the index's layers that the catalog still lists (an overlay no longer published is left out). */
export function featureEntries(
  index: SearchIndexArtifact,
  known: ReadonlySet<string>,
): readonly FeatureEntry[] {
  const entries: FeatureEntry[] = [];
  for (const layer of index.layers) {
    if (!known.has(layer.overlayId)) {
      continue;
    }
    for (const f of layer.features) {
      entries.push({
        layerId: layer.overlayId,
        id: f.id,
        name: f.name,
        key: fold(f.name),
        position: f.position,
        place: f.place,
        layerSize: layer.features.length,
      });
    }
  }
  return entries;
}

/**
 * The entries matching a query, best first: names starting with it, then names with a word starting with it, then
 * names containing it; within a rank the shorter name first, then the smaller layer's, then `byName`. Diacritics and
 * case are ignored; a second feature of the same layer, name and place (a stop on each side of a street) is left out.
 * At most `limit`.
 */
export function matchFeatures(
  entries: readonly FeatureEntry[],
  query: string,
  byName: (a: string, b: string) => number,
  limit = MAX_FEATURE_SUGGESTIONS,
): readonly FeatureEntry[] {
  const q = fold(query.trim());
  if (!q || limit <= 0) {
    return [];
  }
  // The best `limit` kept in order as the entries go by: a short query matches most of ~40,000 names.
  const best: { entry: FeatureEntry; rank: number }[] = [];
  const before = (a: (typeof best)[number], b: (typeof best)[number]) =>
    a.rank - b.rank ||
    a.entry.name.length - b.entry.name.length ||
    a.entry.layerSize - b.entry.layerSize ||
    byName(a.entry.name, b.entry.name);
  for (const entry of entries) {
    const at = entry.key.indexOf(q);
    if (at < 0) {
      continue;
    }
    const item = { entry, rank: at === 0 ? 0 : wordStart(entry.key, q) ? 1 : 2 };
    if (
      (best.length === limit && before(item, best[limit - 1]) >= 0) ||
      best.some((b) => sameLine(b.entry, entry))
    ) {
      continue;
    }
    let i = Math.min(best.length, limit - 1);
    best[i] = item;
    while (i > 0 && before(best[i], best[i - 1]) < 0) {
      [best[i], best[i - 1]] = [best[i - 1], best[i]];
      i--;
    }
  }
  return best.map((b) => b.entry);
}

/** Two features the search would show as the same line: one layer, one name, one place. */
function sameLine(a: FeatureEntry, b: FeatureEntry): boolean {
  return a.layerId === b.layerId && a.name === b.name && a.place === b.place;
}

/** Whether a word of `key` (after a space, hyphen, dot, quote or bracket) starts with `q`. */
function wordStart(key: string, q: string): boolean {
  for (let at = key.indexOf(q, 1); at > 0; at = key.indexOf(q, at + 1)) {
    if (/[\s\-.,'"„“”(/]/u.test(key[at - 1])) {
      return true;
    }
  }
  return false;
}
