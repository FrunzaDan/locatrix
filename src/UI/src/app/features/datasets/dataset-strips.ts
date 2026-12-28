import { formatPeriod } from '../../core/i18n/format';
import { TemporalResolution } from '../../interfaces/catalog';

/** One tick of a dataset's periods strip. */
export interface PeriodTick {
  readonly period: string;
  /** True for the latest few periods (drawn stronger). */
  readonly recent: boolean;
}

/** The first and last period of a dataset ("2010 – 2024", one period alone); a dash for none. */
export function periodSpan(periods: readonly string[]): string {
  const first = periods.at(0);
  const last = periods.at(-1);
  if (!first || !last) {
    return '–';
  }
  return first === last ? formatPeriod(first) : `${formatPeriod(first)} – ${formatPeriod(last)}`;
}

/** A dataset's data frequency in words; a code this build does not know is shown as published. */
export function frequencyName(resolution: TemporalResolution): string {
  switch (resolution) {
    case 'annual':
      return $localize`:How often a dataset has a value, under Data frequency@@datasets.datasetDetail.resolutionAnnual:Yearly`;
    case 'quarterly':
      return $localize`:How often a dataset has a value, under Data frequency@@datasets.datasetDetail.resolutionQuarterly:Quarterly`;
    case 'monthly':
      return $localize`:How often a dataset has a value, under Data frequency@@datasets.datasetDetail.resolutionMonthly:Monthly`;
    case 'snapshot':
      return $localize`:Under Data frequency, a dataset that says how things stood on a date, such as a register, and has no regular series@@datasets.datasetDetail.resolutionSnapshot:State at one date`;
    default:
      return resolution;
  }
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
