import { IndicatorDefinition } from '../../../interfaces/catalog';
import { PlaceDataset } from '../../../interfaces/place';
import { StripLayout } from '../../../shared/analytics/distribution';
import { isBandBound, isRanked } from '../../../shared/indicators/indicator-traits';

/**
 * Pure helpers of the dataset page's Overview (UX wave 3, ADR-0079). Every number they return is a published value
 * picked from the data, or a count of places; nothing is computed into a new figure. No country, level or dataset id.
 */

/** A place with its published value. */
export interface PlaceValue {
  readonly id: string;
  readonly value: number;
}

/**
 * The indicator the Overview opens on: the first that may be ranked and has a better side, else the first that may be
 * ranked (not sensitive or categorical), else the first that is not a band's bound, else the first.
 */
export function keyIndicator<
  T extends Pick<IndicatorDefinition, 'id' | 'direction' | 'band' | 'sensitivity' | 'categories'>,
>(indicators: readonly T[]): T | undefined {
  const offered = indicators.filter((i) => !isBandBound(indicators, i.id));
  return (
    offered.find((i) => isRanked(i) && !!i.direction) ??
    offered.find((i) => isRanked(i)) ??
    offered[0] ??
    indicators[0]
  );
}

/** Values sorted from the highest down (ties by id, so the order never moves), coverage gaps left out. */
export function sortedPlaces(
  values: ReadonlyMap<string, number>,
  gaps?: ReadonlySet<string>,
): PlaceValue[] {
  return [...values]
    .filter(([id]) => !gaps?.has(id))
    .map(([id, value]) => ({ id, value }))
    .sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
}

/**
 * The highest and the lowest `count` places (the lowest listed lowest first). When there are no more than twice
 * `count` places, every place is in `top` and `bottom` is empty, so no place is listed twice.
 */
export function placeEnds(
  sorted: readonly PlaceValue[],
  count = 5,
): { readonly top: PlaceValue[]; readonly bottom: PlaceValue[] } {
  if (sorted.length <= 2 * count) {
    return { top: [...sorted], bottom: [] };
  }
  return { top: sorted.slice(0, count), bottom: sorted.slice(-count).reverse() };
}

/** One column of the spread: the places whose value falls in it, lowest first, and its lowest and highest value. */
export interface SpreadBin {
  readonly index: number;
  readonly places: readonly PlaceValue[];
  /** The lowest and highest published value in the bin; undefined when empty. */
  readonly low?: number;
  readonly high?: number;
  /** In the compressed end zone of far-out values (`stripLayout`). */
  readonly farOut: boolean;
}

/**
 * The places in `bins` equal columns along the strip's layout (`stripLayout`: linear between the fences, far-out
 * values compressed at the ends), so one huge value does not squeeze every other place into one column. A count of
 * places per column; the edges are positions, never shown as numbers.
 */
export function spreadBins(
  sorted: readonly PlaceValue[],
  layout: Pick<StripLayout, 'x' | 'lo' | 'hi'> | null,
  bins = 12,
): SpreadBin[] {
  if (!layout || sorted.length === 0) {
    return [];
  }
  const columns: PlaceValue[][] = Array.from({ length: bins }, () => []);
  for (const p of sorted) {
    const at = Math.min(bins - 1, Math.max(0, Math.floor(layout.x(p.value) * bins)));
    columns[at].push(p);
  }
  return columns.map((places, index) => {
    const ascending = [...places].sort((a, b) => a.value - b.value || a.id.localeCompare(b.id));
    const low = ascending[0]?.value;
    const high = ascending.at(-1)?.value;
    return {
      index,
      places: ascending,
      ...(low === undefined ? {} : { low, high }),
      farOut:
        ascending.length > 0 && ascending.every((p) => p.value < layout.lo || p.value > layout.hi),
    };
  });
}

/** How many places of each value a categorical indicator has: one entry per catalog category, in its order. */
export function categoryCounts(
  values: ReadonlyMap<string, number>,
  categories: readonly { readonly code: number; readonly label: string }[],
): { readonly code: number; readonly label: string; readonly ids: readonly string[] }[] {
  return categories.map((c) => ({
    code: c.code,
    label: c.label,
    ids: [...values].filter(([, v]) => v === c.code).map(([id]) => id),
  }));
}

/** One cell of the coverage grid: a level in a period. */
export interface CoverageCell {
  readonly period: string;
  /** `count`: the places with a value are counted; `present`: values published, their year not loaded; `none`. */
  readonly state: 'count' | 'present' | 'none';
  readonly count: number;
  /** count ÷ the level's places (0–1), for the shade; 0 unless counted. */
  readonly share: number;
}

/** One row of the coverage grid: a level of the dataset. */
export interface CoverageRow<L extends string = string> {
  readonly level: L;
  readonly name: string;
  readonly places: number;
  readonly cells: readonly CoverageCell[];
  /** How many periods have values at this level. */
  readonly periodCount: number;
  /** The level's latest period with values and how many places have one then (null when not loaded). */
  readonly latest: { readonly period: string; readonly count: number | null } | null;
}

/**
 * The coverage grid: one row per level, one column per period any level has (sorted). A cell is counted when its
 * year is loaded (`countAt` returns a number), else marked present when the outline lists the period for the level.
 */
export function coverageGrid<L extends string>(
  levels: readonly { readonly level: L; readonly name: string; readonly places: number }[],
  periodsOf: (level: L) => readonly string[],
  countAt: (level: L, period: string) => number | null,
): { readonly periods: readonly string[]; readonly rows: readonly CoverageRow<L>[] } {
  const byLevel = new Map(levels.map((l) => [l.level, new Set(periodsOf(l.level))] as const));
  const periods = [...new Set([...byLevel.values()].flatMap((s) => [...s]))].sort();
  const rows = levels.map((l) => {
    const has = byLevel.get(l.level) ?? new Set<string>();
    const cells = periods.map((period): CoverageCell => {
      if (!has.has(period)) {
        return { period, state: 'none', count: 0, share: 0 };
      }
      const count = countAt(l.level, period);
      return count === null
        ? { period, state: 'present', count: 0, share: 0 }
        : {
            period,
            state: 'count',
            count,
            share: l.places > 0 ? Math.min(1, count / l.places) : 0,
          };
    });
    const last = [...has].sort().at(-1);
    return {
      ...l,
      cells,
      periodCount: has.size,
      latest: last ? { period: last, count: countAt(l.level, last) } : null,
    };
  });
  return { periods, rows };
}

/** A point of a sparkline. */
export interface SeriesPoint {
  readonly period: string;
  readonly value: number;
}

/** An indicator's series in a place file's dataset entry, oldest first, periods without a value left out. */
export function placeFileSeries(
  entry: Pick<PlaceDataset, 'periods' | 'indicators'> | undefined,
  indicatorId: string,
): SeriesPoint[] {
  const indicator = entry?.indicators.find((i) => i.id === indicatorId);
  if (!entry || !indicator) {
    return [];
  }
  return entry.periods.flatMap((period, i) => {
    const value = indicator.values[i];
    return value === null || value === undefined ? [] : [{ period, value }];
  });
}

/** Points of a sparkline in a `width` × `height` box (padding `pad`): equal steps across, the range up the height. */
export function sparkPath(
  points: readonly SeriesPoint[],
  width: number,
  height: number,
  pad = 3,
): { readonly line: string; readonly last: { readonly x: number; readonly y: number } | null } {
  if (points.length === 0) {
    return { line: '', last: null };
  }
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const w = width - 2 * pad;
  const h = height - 2 * pad;
  const step = points.length > 1 ? w / (points.length - 1) : 0;
  const coords = points.map((p, i) => ({
    x: round(pad + (points.length > 1 ? i * step : w / 2)),
    y: round(pad + (max === min ? h / 2 : h - ((p.value - min) / (max - min)) * h)),
  }));
  return { line: coords.map((c) => `${c.x},${c.y}`).join(' '), last: coords.at(-1) ?? null };
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
