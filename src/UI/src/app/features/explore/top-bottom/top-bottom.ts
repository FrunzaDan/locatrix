import { SeriesBreak } from '../../../shared/analytics/flags';
import { GeoValueRow } from '../../../shared/ui/geo-value-table/geo-value-table.component';

/** How many places each end of the ranking shows. */
export const TOP_BOTTOM_COUNT = 5;

/** One bar: a ranked place, its value's share of the bar scale and how many ranks it moved. */
export interface TopBottomBar {
  readonly id: string;
  readonly name: string;
  readonly rank: number;
  readonly value: number;
  /** 0–1: the bar's length on the scale shared by both lists. */
  readonly share: number;
  /** Ranks gained (+) or lost (−) since the period shown before; null when it was not ranked then. */
  readonly move: number | null;
}

/** The two ends of a ranking. `bottom` is empty when every ranked place fits in `top`. */
export interface TopBottom {
  readonly top: readonly TopBottomBar[];
  readonly bottom: readonly TopBottomBar[];
  /** How many places are ranked. */
  readonly total: number;
  /** True when bars start at zero; false when some value is negative and bars start at the lowest value. */
  readonly fromZero: boolean;
}

/**
 * The highest (or best) and lowest (or worst) ranked places of a table, for a bar chart. Only places with a rank
 * and a value count (coverage gaps, sensitive and categorical values have no rank). Bars share one scale: from zero
 * when no value is negative, else from the lowest value. `before` holds the ranks of the period shown before, to
 * say who moved; null gives no moves. Null when fewer than two places are ranked.
 */
export function topBottom(
  rows: readonly GeoValueRow[],
  before: ReadonlyMap<string, number> | null = null,
  count = TOP_BOTTOM_COUNT,
): TopBottom | null {
  const ranked = rows
    .filter(
      (r): r is GeoValueRow & { rank: number; value: number } =>
        r.rank !== null &&
        r.rank !== undefined &&
        typeof r.value === 'number' &&
        Number.isFinite(r.value),
    )
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  if (ranked.length < 2) {
    return null;
  }
  const values = ranked.map((r) => r.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const fromZero = min >= 0;
  const share = (v: number): number => {
    if (fromZero) {
      return max > 0 ? v / max : 0;
    }
    return max > min ? (v - min) / (max - min) : 0;
  };
  const bar = (r: GeoValueRow & { rank: number; value: number }): TopBottomBar => {
    const was = before?.get(r.id);
    return {
      id: r.id,
      name: r.name,
      rank: r.rank,
      value: r.value,
      share: share(r.value),
      move: was === undefined ? null : was - r.rank,
    };
  };
  const split = ranked.length > 2 * count;
  return {
    top: (split ? ranked.slice(0, count) : ranked).map(bar),
    bottom: split ? ranked.slice(-count).map(bar) : [],
    total: ranked.length,
    fromZero,
  };
}

/** The ranks of a table's rows by place id (only ranked rows with a value). */
export function ranksOf(rows: readonly GeoValueRow[]): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const r of rows) {
    if (r.rank !== null && r.rank !== undefined && typeof r.value === 'number') {
      ranks.set(r.id, r.rank);
    }
  }
  return ranks;
}

/** What the ranking is of, and when: moves are only counted between two periods of the same `key`. */
export interface RankSnapshot {
  readonly key: string;
  readonly period: string | null;
  readonly ranks: ReadonlyMap<string, number>;
}

/** The ranks moves are counted from: kept while the period stays, taken from the snapshot before when it changes. */
export interface RankSince {
  readonly period: string;
  readonly ranks: ReadonlyMap<string, number>;
}

/** What the chart says about moves: from which period, and the breaks in the series (ADR-0106) that rule them out. */
export interface RankMoves extends RankSince {
  /** The method changed between that period and the one shown: the two rankings are not of the same thing. */
  readonly breaks: readonly SeriesBreak[];
}

/**
 * The next "since" after a snapshot change: another key forgets it; the same period (values still arriving) keeps
 * it; a new period takes the snapshot before, unless that one had no ranks yet (its values never arrived).
 */
export function nextSince(
  now: RankSnapshot,
  before: RankSnapshot | undefined,
  since: RankSince | null,
): RankSince | null {
  if (!before || before.key !== now.key) {
    return null;
  }
  if (before.period === now.period || before.ranks.size === 0 || before.period === null) {
    return since;
  }
  return { period: before.period, ranks: before.ranks };
}
