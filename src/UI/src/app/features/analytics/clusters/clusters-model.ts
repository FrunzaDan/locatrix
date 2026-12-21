import type { IndicatorDirection } from '../../../interfaces/catalog';
import type { ClusterIndicator } from '../../../interfaces/clusters';
import { ABOVE_SAME, aboveArm, ratingArm, SEQUENTIAL_NEUTRAL } from '../../../core/theme/palette';
import {
  categoryOf,
  CLUSTER_CATEGORIES,
  ClusterCategory,
  LocalMoran,
} from '../../../shared/analytics/morans';
import { normaliseQuery } from '../../../shared/indicators/search';

/** What a category's colour says: better/worse (a direction), high/low (none), or nothing (sensitive, not significant). */
export type ClusterSense = 'better' | 'worse' | 'high' | 'low' | 'neutral';

/** One class of the clusters map and scatter: its category, colour and what the colour says. */
export interface ClusterClass {
  readonly category: ClusterCategory;
  readonly color: string;
  readonly sense: ClusterSense;
}

/**
 * The colours of the categories (ADR-0086, owner rule "colours say better or worse"): with a direction, clusters of
 * better values deep green and of worse values deep red, the outliers (a place unlike its neighbours) the lighter step
 * of the place's own side; without one, high green and low yellow (never red); identity and civic data (ADR-0048) the
 * neutral violet ramp, darker for higher, never better or worse. Not significant is pale for all. Light colours: the
 * drawing code passes them through `themedColor`.
 */
export function clusterClasses(options: {
  readonly direction?: IndicatorDirection;
  /** Identity or civic data (`hasNeutralColours`). */
  readonly neutral?: boolean;
}): readonly ClusterClass[] {
  if (options.neutral) {
    const ramp = SEQUENTIAL_NEUTRAL;
    return [
      { category: 'high-high', color: ramp[6], sense: 'neutral' },
      { category: 'low-low', color: ramp[1], sense: 'neutral' },
      { category: 'high-low', color: ramp[4], sense: 'neutral' },
      { category: 'low-high', color: ramp[3], sense: 'neutral' },
      { category: 'not-significant', color: ABOVE_SAME, sense: 'neutral' },
    ];
  }
  const direction = options.direction;
  const highSense: ClusterSense = direction
    ? direction === 'higher-is-better'
      ? 'better'
      : 'worse'
    : 'high';
  const lowSense: ClusterSense = direction
    ? direction === 'higher-is-better'
      ? 'worse'
      : 'better'
    : 'low';
  // Two steps per side: [the outlier's lighter step, the cluster's deep step].
  const arm = (sense: ClusterSense): string[] =>
    sense === 'better' || sense === 'worse'
      ? ratingArm(sense, 2)
      : aboveArm(sense === 'high' ? 'higher' : 'lower', 2);
  const high = arm(highSense);
  const low = arm(lowSense);
  return [
    { category: 'high-high', color: high[1], sense: highSense },
    { category: 'low-low', color: low[1], sense: lowSense },
    // An outlier takes the colour of its own value's side, lighter.
    { category: 'high-low', color: high[0], sense: highSense },
    { category: 'low-high', color: low[0], sense: lowSense },
    { category: 'not-significant', color: ABOVE_SAME, sense: 'neutral' },
  ];
}

/** The classes in {@link CLUSTER_CATEGORIES} order with a place in them. */
export function usedClasses(
  classes: readonly ClusterClass[],
  categories: readonly ClusterCategory[],
): ClusterClass[] {
  const used = new Set(categories);
  return CLUSTER_CATEGORIES.flatMap((c) => classes.filter((k) => k.category === c && used.has(c)));
}

/** One place of the table and the CSV. */
export interface ClusterRow {
  readonly id: string;
  readonly name: string;
  readonly value: number;
  /** The neighbours' mean value (the spatial lag in the indicator's unit: mean + lag of z). */
  readonly neighboursMean: number;
  /** Standardised value and lag (z / SD): the scatter's axes. */
  readonly x: number;
  readonly y: number;
  readonly localI: number;
  readonly pseudoP: number;
  readonly category: ClusterCategory;
  readonly neighbours: number;
}

/**
 * The rows of the table: by category (High–High, Low–Low, High–Low, Low–High, not significant), then by name, so no
 * place is put in an order of its values (sensitive or not).
 */
export function clusterRows(
  local: readonly LocalMoran[],
  options: {
    readonly mean: number;
    readonly m2: number;
    readonly alpha: number;
    readonly name: (id: string) => string;
    readonly locale?: string;
  },
): ClusterRow[] {
  const sd = Math.sqrt(options.m2);
  const order = new Map(CLUSTER_CATEGORIES.map((c, i) => [c, i] as const));
  return local
    .map((p): ClusterRow => ({
      id: p.id,
      name: options.name(p.id),
      value: p.value,
      neighboursMean: options.mean + p.lag,
      x: p.z / sd,
      y: p.lag / sd,
      localI: p.localI,
      pseudoP: p.pseudoP,
      category: categoryOf(p, options.alpha),
      neighbours: p.neighbours,
    }))
    .sort(
      (a, b) =>
        order.get(a.category)! - order.get(b.category)! ||
        a.name.localeCompare(b.name, options.locale),
    );
}

/** How many places of each category. */
export function categoryCounts(rows: readonly ClusterRow[]): ReadonlyMap<ClusterCategory, number> {
  const counts = new Map<ClusterCategory, number>();
  for (const r of rows) {
    counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
  }
  return counts;
}

/**
 * About how many of `n` places would come out at p ≤ `alpha` if the values were shuffled at random: the folded pseudo
 * p looks at the nearer tail of each place, so about 2 × alpha of them.
 */
export function expectedByChance(n: number, alpha: number): number {
  return Math.round(n * 2 * alpha);
}

/** The list's filters: words in the indicator's or dataset's name, and catalog categories (none: all). */
export interface ClusterListFilter {
  readonly query: string;
  readonly categories: readonly string[];
}

/** An entry of the build's list with what the filters and the rows need from the catalog. */
export interface ClusterListEntry {
  readonly entry: ClusterIndicator;
  readonly key: string;
  readonly name: string;
  readonly dataset: string;
  readonly category: string | null;
}

/** The entries the filters keep, in the file's order (most alike first). */
export function filterClusterList(
  entries: readonly ClusterListEntry[],
  filter: ClusterListFilter,
): ClusterListEntry[] {
  const query = normaliseQuery(filter.query);
  const categories = new Set(filter.categories);
  return entries.filter(
    (e) =>
      (categories.size === 0 || (e.category !== null && categories.has(e.category))) &&
      (!query ||
        normaliseQuery(e.name).includes(query) ||
        normaliseQuery(e.dataset).includes(query)),
  );
}
