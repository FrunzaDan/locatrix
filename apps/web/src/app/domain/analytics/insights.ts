import { ObservationIndex } from './observation-index';
import { percentChange } from './stats';

export interface RankedValue {
  readonly geoId: string;
  readonly value: number;
}

/** Entities ranked by value for one period (descending). */
export function rankAt(
  index: ObservationIndex,
  indicatorId: string,
  period: string,
  geoIds: Iterable<string>,
): RankedValue[] {
  return [...index.valuesAt(indicatorId, period, geoIds)]
    .map(([geoId, value]) => ({ geoId, value }))
    .sort((a, b) => b.value - a.value);
}

/** The period `lag` steps before `period` in the indicator's period list (e.g. lag 12 on monthly data = a year earlier). */
export function laggedPeriod(
  index: ObservationIndex,
  indicatorId: string,
  period: string,
  lag: number,
): string | undefined {
  const periods = index.periods(indicatorId);
  const i = periods.indexOf(period);
  return i - lag >= 0 ? periods[i - lag] : undefined;
}

/** Percent change per entity between two periods, ranked descending. Entities missing either value are skipped. */
export function rankChange(
  index: ObservationIndex,
  indicatorId: string,
  from: string,
  to: string,
  geoIds: Iterable<string>,
): RankedValue[] {
  const result: RankedValue[] = [];
  for (const geoId of geoIds) {
    const change = percentChange(
      index.value(indicatorId, geoId, from),
      index.value(indicatorId, geoId, to),
    );
    if (change !== null) {
      result.push({ geoId, value: change });
    }
  }
  return result.sort((a, b) => b.value - a.value);
}

export interface Headline {
  readonly period: string;
  readonly value: number;
  readonly comparePeriod?: string;
  /** Percent change, or percentage-point difference when the unit is a percentage. */
  readonly delta?: number;
  readonly deltaKind: '%' | 'pp';
}

/** Latest value of an entity plus its change versus `lag` periods earlier. */
export function headline(
  index: ObservationIndex,
  indicatorId: string,
  geoId: string,
  lag: number,
  unit: string,
): Headline | undefined {
  const series = index.series(indicatorId, geoId);
  const latest = series.at(-1);
  if (!latest) {
    return undefined;
  }
  const deltaKind = unit === 'percent' ? 'pp' : '%';
  const comparePeriod = laggedPeriod(index, indicatorId, latest.period, lag);
  const previous = comparePeriod ? index.value(indicatorId, geoId, comparePeriod) : undefined;
  const delta =
    previous === undefined
      ? undefined
      : deltaKind === 'pp'
        ? latest.value - previous
        : (percentChange(previous, latest.value) ?? undefined);
  return { period: latest.period, value: latest.value, comparePeriod, delta, deltaKind };
}
