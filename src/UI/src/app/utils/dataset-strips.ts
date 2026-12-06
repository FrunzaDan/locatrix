/** One tick of a dataset's periods strip. */
export interface PeriodTick {
  readonly period: string;
  /** True for the latest few periods (drawn stronger). */
  readonly recent: boolean;
}

/** One segment of a dataset's level strip: a level of the country, and whether the dataset has values at it. */
export interface LevelSegment {
  readonly id: string;
  readonly name: string;
  readonly covered: boolean;
}

/** Ticks for a periods strip, oldest first (as published); the last `recent` periods are marked recent. */
export function periodTicks(periods: readonly string[], recent = 3): PeriodTick[] {
  const from = Math.max(0, periods.length - recent);
  return periods.map((period, i) => ({ period, recent: i >= from }));
}

/**
 * The country's levels as segments, covered where the dataset lists them (the catalog's `geoLevels`, nothing
 * computed): "3 of 5 levels" at a glance. Order is the country's.
 */
export function levelSegments(
  allLevels: readonly { readonly id: string; readonly name: string }[],
  covered: readonly string[],
): LevelSegment[] {
  const has = new Set(covered);
  return allLevels.map((l) => ({ id: l.id, name: l.name, covered: has.has(l.id) }));
}
