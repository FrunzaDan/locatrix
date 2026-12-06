import { IndicatorDirection } from '../../interfaces/catalog';
import { ObservationIndex } from './observation-index';
import { percentChange } from './stats';
import { isPercentUnit } from './value-view-difference';

export interface RankedValue {
  readonly geoId: string;
  readonly value: number;
}

/**
 * Entities ranked by value for one period: best first when the indicator has a direction (lowest first for
 * lower-is-better, ADR-0015), otherwise highest first. Values flagged with one of `gapCodes` (coverage gaps,
 * ADR-0027: "none mapped", not a measured value) are left out: they get no rank.
 */
export function rankAt(
  index: ObservationIndex,
  indicatorId: string,
  period: string,
  geoIds: Iterable<string>,
  direction?: IndicatorDirection,
  gapCodes?: ReadonlySet<string>,
): RankedValue[] {
  const isGap = (geoId: string) =>
    !!gapCodes?.size && gapCodes.has(index.flag(indicatorId, geoId, period) ?? '');
  return rankValues(
    new Map([...index.valuesAt(indicatorId, period, geoIds)].filter(([geoId]) => !isGap(geoId))),
    direction,
  );
}

/** Values ranked as {@link rankAt} ranks them (best or highest first); the caller has left coverage gaps out. */
export function rankValues(
  values: ReadonlyMap<string, number>,
  direction?: IndicatorDirection,
): RankedValue[] {
  const sign = direction === 'lower-is-better' ? -1 : 1;
  return [...values]
    .map(([geoId, value]) => ({ geoId, value }))
    .sort((a, b) => sign * (b.value - a.value));
}

/**
 * Each place's rank in a `rankAt` list, tied values sharing the better rank (1, 2, 2, 4), as the place files rank
 * (ADR-0037) and `positionOf` (utils/distribution.ts) does.
 */
export function rankMap(ranked: readonly RankedValue[]): Map<string, number> {
  const ranks = new Map<string, number>();
  ranked.forEach((r, i) => {
    const previous = i > 0 ? ranked[i - 1] : undefined;
    ranks.set(r.geoId, previous && previous.value === r.value ? ranks.get(previous.geoId)! : i + 1);
  });
  return ranks;
}

/** What rank 1 means: the best place for an indicator with a direction, else the highest value. */
export function rankOrder(direction: IndicatorDirection | undefined): 'best' | 'highest' {
  return direction ? 'best' : 'highest';
}

/** What rank 1 means, in words for the screen: "best" or "highest" (downloads keep the English word). */
export function rankOrderLabel(order: 'best' | 'highest'): string {
  return order === 'best'
    ? $localize`:What rank 1 means in a ranking with a direction, e.g. Rank (1 = best)@@places.insights.rankBest:best`
    : $localize`:What rank 1 means in a ranking by value, e.g. Rank (1 = highest)@@places.insights.rankHighest:highest`;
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
  const deltaKind = isPercentUnit(unit) ? 'pp' : '%';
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
