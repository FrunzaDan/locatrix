import { IndicatorDirection } from '../../interfaces/catalog';
import { formatRank } from '../../core/i18n/format';
import { rankOrder } from '../analytics/insights';

/** A place's rank among the mapped places, and what rank 1 means. */
export interface PlaceRank {
  readonly rank: number;
  readonly of: number;
  readonly order: 'best' | 'highest';
}

/**
 * Ids of the places with a value, rank 1 first: best first when the indicator has a direction (lowest first for
 * lower-is-better, ADR-0015), otherwise highest first. The same order as `rankAt` and the map's tables.
 */
export function rankedPlaceIds(
  values: ReadonlyMap<string, number>,
  direction?: IndicatorDirection,
): string[] {
  const sign = direction === 'lower-is-better' ? -1 : 1;
  return [...values].sort((a, b) => sign * (b[1] - a[1])).map(([id]) => id);
}

/**
 * A place's rank in `ranked` (from {@link rankedPlaceIds}); null when it has no value. Given the `values`, tied
 * places share the better rank (1, 2, 2, 4; ADR-0037).
 */
export function placeRank(
  ranked: readonly string[],
  id: string,
  direction?: IndicatorDirection,
  values?: ReadonlyMap<string, number>,
): PlaceRank | null {
  const i = ranked.indexOf(id);
  if (i < 0) {
    return null;
  }
  let first = i;
  const value = values?.get(id);
  while (value !== undefined && first > 0 && values?.get(ranked[first - 1]) === value) {
    first--;
  }
  return { rank: first + 1, of: ranked.length, order: rankOrder(direction) };
}

/**
 * The place `step` places after `current` in rank order, wrapping around; from no (or an unranked) selection, the
 * first place going forward and the last going back. Null when no place has a value.
 */
export function stepPlace(
  ranked: readonly string[],
  current: string | null,
  step: 1 | -1,
): string | null {
  if (ranked.length === 0) {
    return null;
  }
  const i = current === null ? -1 : ranked.indexOf(current);
  if (i < 0) {
    return step === 1 ? ranked[0] : ranked[ranked.length - 1];
  }
  return ranked[(i + step + ranked.length) % ranked.length];
}

/**
 * One sentence for a screen reader: the place, what the map says about it and its rank in words, e.g.
 * "North: 100 people; Worse than Testland (300 people); 2nd highest of 2."
 */
export function placeSummary(
  name: string,
  lines: readonly string[],
  rank: PlaceRank | null,
): string {
  const parts = [...lines];
  if (rank) {
    parts.push(formatRank(rank.rank, rank.of, rank.order));
  }
  return parts.length > 0 ? `${name}: ${parts.join('; ')}.` : `${name}.`;
}
