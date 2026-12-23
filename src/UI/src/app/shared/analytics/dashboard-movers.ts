import { DatasetInfo, IndicatorDirection } from '../../interfaces/catalog';
import { percentChanges } from './computed-values';
import { unrankedCodes } from './coverage-gaps';
import { ObservationIndex } from './observation-index';
import { breaksInSpan } from './series-breaks';
import { KindOf, isModelled } from '../../core/data/indicator-kind';
import { isRanked, TraitsOf } from '../indicators/indicator-traits';

/** One place's % change between two periods (ADR-0030), with the published values it was computed from. */
export interface Mover {
  readonly geoId: string;
  readonly change: number;
  readonly from: number;
  readonly to: number;
}

/** The biggest risers and fallers of one indicator, and what was left out of the comparison. */
export interface Movers {
  /** Largest rises first (change above 0). */
  readonly up: readonly Mover[];
  /** Largest falls first (change below 0). */
  readonly down: readonly Mover[];
  /** Places compared (value in both periods, base above 0, not a coverage gap). */
  readonly compared: number;
  /** Places with a value in only one of the two periods. */
  readonly missing: number;
  /** Places whose earlier value is 0 or below (a percentage has no meaning). */
  readonly nonPositiveBase: number;
}

/**
 * The two periods a movers card compares, from a dataset's periods (ascending): the latest, and for a monthly or
 * quarterly period ("2026-06", "2026-Q2") the same month or quarter a year earlier when the dataset has it, so a
 * season is never read as a change (owner, 2026-12-04); else the period before the latest. Null with fewer than two.
 */
export function moverPeriods(periods: readonly string[]): { from: string; to: string } | null {
  const to = periods.at(-1);
  if (!to || periods.length < 2) {
    return null;
  }
  const part = /^(\d{4})-(\d{2}|Q\d)$/.exec(to);
  const yearEarlier = part ? `${Number(part[1]) - 1}-${part[2]}` : null;
  return {
    from: yearEarlier && periods.includes(yearEarlier) ? yearEarlier : periods[periods.length - 2],
    to,
  };
}

/**
 * Whether the movers and KPIs may show an indicator: observed ones only. A modelled indicator (a projection, ADR-0041)
 * has no "news": its later periods are scenarios, not changes that happened. Sensitive and categorical indicators
 * (ADR-0048) are never listed as movers or headline figures either.
 */
export function showsMovers(indicator: KindOf & TraitsOf): boolean {
  return !isModelled(indicator) && isRanked(indicator);
}

/** Places whose value at either period carries a coverage-gap flag (ADR-0027): left out, not counted as missing. */
export function gapPlaces(
  geoIds: Iterable<string>,
  periods: readonly string[],
  flagAt: (geoId: string, period: string) => string | undefined,
  gapCodes: ReadonlySet<string>,
): Set<string> {
  const gaps = new Set<string>();
  if (gapCodes.size === 0) {
    return gaps;
  }
  for (const id of geoIds) {
    if (periods.some((p) => gapCodes.has(flagAt(id, p) ?? ''))) {
      gaps.add(id);
    }
  }
  return gaps;
}

/**
 * The places a movers card does not compare: a value that is never ranked at either period (a coverage gap, a small
 * group), or a break in the series between the two (ADR-0106).
 */
export function notCompared(
  index: ObservationIndex,
  dataset: Pick<DatasetInfo, 'id' | 'flags'>,
  indicatorId: string,
  geoIds: ReadonlySet<string>,
  from: string,
  to: string,
): Set<string> {
  const places = gapPlaces(
    geoIds,
    [from, to],
    (id, period) => index.flag(indicatorId, id, period),
    unrankedCodes(dataset),
  );
  const crossed = breaksInSpan([index], dataset, indicatorId, from, to, geoIds);
  if (crossed.breaks.length > 0) {
    [...geoIds].filter((id) => crossed.of(id)).forEach((id) => places.add(id));
  }
  return places;
}

/** The `limit` biggest risers and fallers between two periods' published values, by % change. */
export function biggestMovers(
  from: ReadonlyMap<string, number>,
  to: ReadonlyMap<string, number>,
  skip: ReadonlySet<string>,
  limit: number,
): Movers {
  const { values, missing, nonPositiveBase } = percentChanges(from, to, skip);
  const all: Mover[] = [...values].map(([geoId, change]) => ({
    geoId,
    change,
    from: from.get(geoId) ?? 0,
    to: to.get(geoId) ?? 0,
  }));
  const count = Math.max(0, limit);
  const order = (a: Mover, b: Mover) => a.geoId.localeCompare(b.geoId);
  return {
    up: all
      .filter((m) => m.change > 0)
      .sort((a, b) => b.change - a.change || order(a, b))
      .slice(0, count),
    down: all
      .filter((m) => m.change < 0)
      .sort((a, b) => a.change - b.change || order(a, b))
      .slice(0, count),
    compared: all.length,
    missing,
    nonPositiveBase,
  };
}

/**
 * How a change is worded: `better` / `worse` only for an indicator with a direction (ADR-0015); without one, `up` /
 * `down`. No change is `same`.
 */
export type MoverWord = 'better' | 'worse' | 'up' | 'down' | 'same';

export function moverWord(change: number, direction: IndicatorDirection | undefined): MoverWord {
  if (change === 0) {
    return 'same';
  }
  if (!direction) {
    return change > 0 ? 'up' : 'down';
  }
  return change > 0 === (direction === 'higher-is-better') ? 'better' : 'worse';
}
