import { DatasetInfo, IndicatorRef } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { populationsAt } from '../../../shared/indicators/indicator-concepts';
import { yearOf } from '../../../core/data/observation-parts';
import { pearson, spearman } from '../../../shared/analytics/stats';

/**
 * Options of the correlation tabs beyond two indicators (ADR-0028): log axes, a lag between X's and Y's periods and the
 * dot size by population. Pure functions; the panel resolves the URL with them and shows why an option is off.
 */

/** How many of the values are 0 or below: a log axis needs none. */
export function nonPositiveCount(values: Iterable<number>): number {
  let count = 0;
  for (const v of values) {
    if (!(v > 0)) {
      count++;
    }
  }
  return count;
}

// ---- Lag ----

/** The largest lag offered, in years either way: enough for slow effects, without loading decades of files. */
export const MAX_LAG = 10;

/** A period that is a calendar year ("2024"), the only kind a lag in years can shift. */
export function isYear(period: string | null | undefined): period is string {
  return !!period && /^\d{4}$/.test(period);
}

/** The period k years after a year ("2020" + 3 → "2023"). */
export function shiftYear(period: string, k: number): string {
  return String(Number(period) + k);
}

/**
 * The lags (in years, ascending) for which Y has a period: Y's period = X's period + k, |k| ≤ {@link MAX_LAG}. Empty
 * when X's period is not a year.
 */
export function feasibleLags(
  xPeriod: string | null | undefined,
  yPeriods: readonly string[],
  max: number = MAX_LAG,
): number[] {
  if (!isYear(xPeriod)) {
    return [];
  }
  return yPeriods
    .filter(isYear)
    .map((p) => Number(p) - Number(xPeriod))
    .filter((k) => Math.abs(k) <= max)
    .sort((a, b) => a - b);
}

/**
 * The lag a link asks for, if Y has its period; otherwise the feasible lag nearest to 0 (0 when it is feasible), with
 * the request named as rejected. No request → no lag.
 */
export function resolveLag(
  requested: number | null,
  raw: string | null | undefined,
  feasible: readonly number[],
): { readonly value: number | null; readonly rejected: string | null } {
  if (!raw) {
    return { value: null, rejected: null };
  }
  if (requested !== null && feasible.includes(requested)) {
    return { value: requested, rejected: null };
  }
  const nearest = [...feasible].sort((a, b) => Math.abs(a) - Math.abs(b) || b - a)[0];
  return { value: nearest ?? null, rejected: raw };
}

/** One row of the lag table: r and ρ between X at its period and Y k years later, over the n places with both. */
export interface LagRow {
  readonly k: number;
  readonly period: string;
  readonly n: number;
  /** null when fewer than 3 places or no variation. */
  readonly r: number | null;
  readonly rho: number | null;
}

/**
 * r and ρ for each lag: X's values (of its own period) against Y's values `k` years later, over the places with both.
 * `transform` maps both values as plotted (log10 on a log axis), so the table matches the chart's r.
 */
export function lagRows(
  xs: ReadonlyMap<string, number>,
  yAt: (period: string) => ReadonlyMap<string, number>,
  xPeriod: string,
  lags: readonly number[],
  transform: (x: number, y: number) => readonly [number, number] = (x, y) => [x, y],
): LagRow[] {
  return lags.map((k) => {
    const period = shiftYear(xPeriod, k);
    const ys = yAt(period);
    // A pair a log axis cannot show (0 or below) is left out, as on the chart.
    const pairs = [...xs].flatMap(([id, x]) => {
      const y = ys.get(id);
      const pair = y === undefined ? null : transform(x, y);
      return pair && Number.isFinite(pair[0]) && Number.isFinite(pair[1]) ? [pair] : [];
    });
    const a = pairs.map((p) => p[0]);
    const b = pairs.map((p) => p[1]);
    return {
      k,
      period,
      n: pairs.length,
      r: pearson(a, b)?.r ?? null,
      rho: pairs.length >= 3 ? spearman(a, b) : null,
    };
  });
}

// ---- Dot size by population ----

/** Diameters of the dots sized by population, in px: the largest place, the floor, and a place without a value. */
export const BUBBLE_MAX = 36;
export const BUBBLE_MIN = 4;
export const BUBBLE_DEFAULT = 10;

/**
 * The population indicator to size dots by at a level (ADR-0057): the country's best population published at the level
 * for X's period (`populationsAt`: the one holding that year, else the latest earlier; resident before domicile),
 * found from the catalog's concepts. Never a dataset id in code; null when the level publishes none.
 */
export function populationIndicator(
  datasets: readonly DatasetInfo[],
  countryCode: string | undefined,
  level: GeoLevel | null,
  period?: string | null,
): IndicatorRef | null {
  return level && countryCode
    ? (populationsAt(datasets, countryCode, level, period)[0]?.ref ?? null)
    : null;
}

/**
 * The population period to size dots by: the latest one in or before the year of `target` (X's period), else the
 * earliest; null when there is none. `periods` ascending.
 */
export function populationPeriod(
  periods: readonly string[],
  target: string | null | undefined,
): string | null {
  if (periods.length === 0) {
    return null;
  }
  const year = target ? yearOf(target) : null;
  const before = year ? periods.filter((p) => yearOf(p) <= year) : periods;
  return before.at(-1) ?? periods[0];
}

/**
 * Dot diameter for a population, so that the dot's area is proportional to it (square-root scale), the largest
 * population at {@link BUBBLE_MAX}; never below {@link BUBBLE_MIN} so the smallest places stay visible.
 */
export function bubbleDiameter(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) {
    return BUBBLE_MIN;
  }
  return Math.max(BUBBLE_MIN, BUBBLE_MAX * Math.sqrt(value / max));
}

/**
 * Round populations for the size key (1, 2 or 5 × 10ᵏ, at most `max`), one to two orders of magnitude apart, largest
 * first; only those drawn above the floor.
 */
export function sizeKeyValues(max: number): number[] {
  if (!(max > 0)) {
    return [];
  }
  const power = 10 ** Math.floor(Math.log10(max));
  const top = [5, 2, 1].map((m) => m * power).find((v) => v <= max) ?? power;
  return [top, top / 10, top / 100].filter((v) => bubbleDiameter(v, max) > BUBBLE_MIN);
}
