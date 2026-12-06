/**
 * The Analytics "Groups" tab's arithmetic (wave 19, agent G): one indicator's values split into groups of places,
 * with each group's spread (quartiles), size bands from a population, the folding of small categories, how a group's
 * middle half sits against the largest group's, and the medians of each group inside each size band. Pure functions;
 * the panel words the results. Nothing here orders groups by their values (ADR-0048: no ranking of sensitive data).
 */

/** A group's spread: its places' count, extremes, quartiles (linear interpolation) and median. */
export interface GroupStats {
  readonly n: number;
  readonly min: number;
  readonly q1: number;
  readonly median: number;
  readonly q3: number;
  readonly max: number;
}

/**
 * The p-quantile (0 ≤ p ≤ 1) of values sorted ascending, by linear interpolation between the closest ranks (the
 * spreadsheet `QUARTILE.INC` rule, "type 7"); NaN for none.
 */
export function quantile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) {
    return NaN;
  }
  const at = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const low = Math.floor(at);
  const high = Math.min(low + 1, sorted.length - 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

/** The spread of a group's values; null for no value. */
export function groupStats(values: Iterable<number>): GroupStats | null {
  const sorted = [...values].filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return null;
  }
  return {
    n: sorted.length,
    min: sorted[0],
    q1: quantile(sorted, 0.25),
    median: quantile(sorted, 0.5),
    q3: quantile(sorted, 0.75),
    max: sorted[sorted.length - 1],
  };
}

// ---- Size bands ----

/** How many population bands "size" splits the places into: quintiles. */
export const SIZE_BANDS = 5;

/** One population band: its index (0 = the smallest places), its places and the smallest and largest population. */
export interface SizeBand {
  readonly index: number;
  readonly ids: readonly string[];
  readonly from: number;
  readonly to: number;
}

/** The places split by population, and those left out because they have none. */
export interface SizeBanding {
  readonly bands: readonly SizeBand[];
  /** Place id → band index. */
  readonly bandOf: ReadonlyMap<string, number>;
  /** Places without a population (or with one of 0 or below), left out and counted. */
  readonly missing: readonly string[];
}

/**
 * Equal-count population bands of `ids` (quintiles by default): the places in order of population (ties by id, so the
 * split never depends on the input order), the i-th of n in band ⌊i × bands ÷ n⌋. A band is never empty: with fewer
 * places than bands, there are as many bands as places. Two places of the same population can fall either side of a
 * band edge; the bands' bounds then touch.
 */
export function sizeBands(
  ids: Iterable<string>,
  population: (id: string) => number | undefined,
  bands: number = SIZE_BANDS,
): SizeBanding {
  const sized: { id: string; p: number }[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const p = population(id);
    if (p !== undefined && Number.isFinite(p) && p > 0) {
      sized.push({ id, p });
    } else {
      missing.push(id);
    }
  }
  sized.sort((a, b) => a.p - b.p || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const count = Math.min(Math.max(1, Math.floor(bands)), sized.length);
  const members: { id: string; p: number }[][] = Array.from({ length: count }, () => []);
  sized.forEach((s, i) => members[Math.floor((i * count) / sized.length)].push(s));
  const bandOf = new Map<string, number>();
  const result = members.map((list, index) => {
    for (const s of list) {
      bandOf.set(s.id, index);
    }
    return {
      index,
      ids: list.map((s) => s.id),
      from: list[0].p,
      to: list[list.length - 1].p,
    };
  });
  return { bands: result, bandOf, missing };
}

// ---- Groups ----

/** The key of the group that collects the categories with too few places. */
export const OTHER_GROUP = '__other__';

/** Categories with fewer places than this are shown together as "Other" (and counted). */
export const MIN_GROUP_PLACES = 5;

/** Groups as shown: the kept ones by size, largest first, then "Other"; with what was folded into it. */
export interface FoldedGroups<K> {
  readonly groups: readonly {
    readonly key: K | typeof OTHER_GROUP;
    readonly ids: readonly string[];
  }[];
  /** How many groups were folded into "Other". */
  readonly folded: number;
}

/**
 * Orders groups by their number of places, largest first (ties keep the given order), and folds those with fewer than
 * `min` places into one "Other" group, shown last. With `keepOrder` (size bands, which are ordered by population) the
 * given order is kept. Empty groups are dropped. Never orders by the values.
 */
export function foldGroups<K>(
  groups: Iterable<readonly [K, readonly string[]]>,
  min: number = MIN_GROUP_PLACES,
  keepOrder = false,
): FoldedGroups<K> {
  const list = [...groups].filter(([, ids]) => ids.length > 0);
  const ordered = keepOrder
    ? list
    : list
        .map((g, i) => ({ g, i }))
        .sort((a, b) => b.g[1].length - a.g[1].length || a.i - b.i)
        .map((x) => x.g);
  const kept = ordered.filter(([, ids]) => ids.length >= min);
  const small = ordered.filter(([, ids]) => ids.length < min);
  const other = small.flatMap(([, ids]) => ids);
  return {
    groups: [
      ...kept.map(([key, ids]) => ({ key, ids })),
      ...(other.length > 0 ? [{ key: OTHER_GROUP as typeof OTHER_GROUP, ids: other }] : []),
    ],
    folded: small.length,
  };
}

// ---- Overlap ----

/**
 * How a group's middle half (q1–q3, the box) sits against the reference group's: `same` (it is the reference), `overlap`
 * (the boxes share some values), `above` or `below` (no value in common). Words of position only, never of effect.
 */
export type BoxOverlap = 'same' | 'overlap' | 'above' | 'below';

export function boxOverlap(
  box: Pick<GroupStats, 'q1' | 'q3'>,
  reference: Pick<GroupStats, 'q1' | 'q3'>,
  isReference = false,
): BoxOverlap {
  if (isReference) {
    return 'same';
  }
  if (box.q1 > reference.q3) {
    return 'above';
  }
  if (box.q3 < reference.q1) {
    return 'below';
  }
  return 'overlap';
}

/**
 * The share of the narrower box that the two boxes have in common (0–1): 1 when one holds the other, 0 when they do not
 * meet. Two boxes of no width at the same value share all.
 */
export function overlapShare(
  a: Pick<GroupStats, 'q1' | 'q3'>,
  b: Pick<GroupStats, 'q1' | 'q3'>,
): number {
  const common = Math.min(a.q3, b.q3) - Math.max(a.q1, b.q1);
  if (common < 0) {
    return 0;
  }
  const narrower = Math.min(a.q3 - a.q1, b.q3 - b.q1);
  return narrower > 0 ? Math.min(1, common / narrower) : 1;
}

// ---- Within the same size band ----

/** One cell of the "within the same size band" table: the group's places in the band and their median. */
export interface BandCell {
  readonly band: number;
  readonly n: number;
  /** null when the group has no place in the band. */
  readonly median: number | null;
}

/**
 * For each group, its places' median inside each size band (in band order), so a difference between groups can be
 * seen among places of the same size. Places without a band or a value are left out.
 */
export function withinBandMedians(
  groups: readonly { readonly ids: readonly string[] }[],
  bandOf: ReadonlyMap<string, number>,
  value: (id: string) => number | undefined,
  bandCount: number,
): BandCell[][] {
  return groups.map((g) => {
    const byBand: number[][] = Array.from({ length: bandCount }, () => []);
    for (const id of g.ids) {
      const band = bandOf.get(id);
      const v = value(id);
      if (band !== undefined && band < bandCount && v !== undefined && Number.isFinite(v)) {
        byBand[band].push(v);
      }
    }
    return byBand.map((values, band) => ({
      band,
      n: values.length,
      median: values.length > 0 ? groupStats(values)!.median : null,
    }));
  });
}

/**
 * A place's horizontal offset inside its row of a strip chart, in (−spread, spread): from its id, so a place keeps its
 * position from one view to the next and the chart never moves by chance.
 */
export function jitter(id: string, spread = 0.3): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (((h >>> 0) % 10000) / 10000 - 0.5) * 2 * spread;
}
