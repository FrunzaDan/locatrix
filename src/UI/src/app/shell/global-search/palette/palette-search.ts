import { entryRank, normaliseQuery, SearchEntry } from '../../../shared/indicators/search';
import { PaletteHit } from './palette-hits';

/**
 * Ranking and grouping of the command palette (UX wave 3, ADR-0079). Matching is `shared/indicators/search.ts`'s
 * (`fold()`: case and diacritics ignored; exact > prefix > word start > contains); here each group is capped, and the
 * groups are ordered by their best match, ties in {@link GROUP_ORDER}.
 */

/** A group of results; `recent` is shown only while the query is empty. */
export type GroupKind =
  'recent' | 'tab' | 'place' | 'concept' | 'indicator' | 'dataset' | 'category' | 'page';

/** The groups' order when their best matches tie (and with an empty query). */
export const GROUP_ORDER: readonly GroupKind[] = [
  'recent',
  'tab',
  'place',
  'concept',
  'indicator',
  'dataset',
  'category',
  'page',
];

/** Results per group while searching. */
export const GROUP_LIMITS: Readonly<Record<Exclude<GroupKind, 'recent'>, number>> = {
  tab: 6,
  place: 6,
  concept: 3,
  indicator: 6,
  dataset: 5,
  category: 4,
  page: 4,
};

export interface PaletteGroup {
  readonly kind: GroupKind;
  readonly label: string;
  readonly hits: readonly PaletteHit[];
}

/** A group's results with the rank of its best one (lower is better; null with no match). */
export interface RankedGroup extends PaletteGroup {
  readonly best: number | null;
}

/** The best `limit` entries for `query` with the best rank: by rank, then `order`, then name (`collator`). */
export function rankedSearch<T>(
  entries: readonly SearchEntry<T>[],
  query: string,
  limit: number,
  collator: Intl.Collator,
): { readonly items: readonly T[]; readonly best: number | null } {
  const q = normaliseQuery(query);
  if (!q) {
    return { items: [], best: null };
  }
  const found: { entry: SearchEntry<T>; rank: number }[] = [];
  for (const entry of entries) {
    const rank = entryRank(entry, q);
    if (rank !== null) {
      found.push({ entry, rank });
    }
  }
  found.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.entry.order - b.entry.order ||
      collator.compare(a.entry.name, b.entry.name),
  );
  return {
    items: found.slice(0, limit).map((f) => f.entry.item),
    best: found.length > 0 ? found[0].rank : null,
  };
}

/** The groups that hold results, best match first; ties (and groups without a rank) keep {@link GROUP_ORDER}. */
export function orderGroups(groups: readonly RankedGroup[]): PaletteGroup[] {
  const at = (g: RankedGroup) => GROUP_ORDER.indexOf(g.kind);
  return groups
    .filter((g) => g.hits.length > 0)
    .sort(
      (a, b) =>
        (a.best ?? Number.MAX_SAFE_INTEGER) - (b.best ?? Number.MAX_SAFE_INTEGER) || at(a) - at(b),
    )
    .map(({ kind, label, hits }) => ({ kind, label, hits }));
}

/** Every result in the order shown. */
export function flatten(groups: readonly PaletteGroup[]): PaletteHit[] {
  return groups.flatMap((g) => g.hits);
}

/** The index after moving `delta` from `index` among `count` results, wrapping at both ends; 0 when there are none. */
export function moveActive(index: number, count: number, delta: number): number {
  if (count <= 0) {
    return 0;
  }
  return (((index + delta) % count) + count) % count;
}

/**
 * The first result of the next group (`direction` 1) or of the group before (-1; from inside a group, its own first
 * result), wrapping: Page Down and Page Up.
 */
export function groupStep(
  groups: readonly PaletteGroup[],
  index: number,
  direction: 1 | -1,
): number {
  const starts: number[] = [];
  let at = 0;
  for (const g of groups) {
    starts.push(at);
    at += g.hits.length;
  }
  if (starts.length === 0) {
    return 0;
  }
  let current = 0;
  starts.forEach((start, i) => {
    if (start <= index) {
      current = i;
    }
  });
  if (direction === 1) {
    return starts[(current + 1) % starts.length];
  }
  if (index > starts[current]) {
    return starts[current];
  }
  return starts[(current - 1 + starts.length) % starts.length];
}
