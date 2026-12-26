import { isModelled } from '../../../core/data/indicator-kind';
import {
  FeaturedIndicators,
  indicatorKey,
  IndicatorOption,
  IndicatorRef,
} from '../../../interfaces/catalog';
import { GeoEntity } from '../../../interfaces/geography';
import { RankedValue } from '../../../shared/analytics/insights';
import { isRanked } from '../../../shared/indicators/indicator-traits';

/** Pairs offered at most while no place is chosen. */
export const MAX_PAIRS = 3;

export type PlacePair = readonly [string, string];

/** Pairs of the reader's pinned places: within each level, the first pinned with each of the others, in their order. */
export function pinnedPairs(places: readonly Pick<GeoEntity, 'id' | 'level'>[]): PlacePair[] {
  const firsts = new Map<string, string>();
  const pairs: PlacePair[] = [];
  for (const { id, level } of places) {
    const first = firsts.get(level);
    if (first === undefined) {
      firsts.set(level, id);
    } else if (first !== id) {
      pairs.push([first, id]);
    }
  }
  return pairs.slice(0, MAX_PAIRS);
}

/**
 * The featured indicators whose two highest values may suggest a pair, each once, rankings first. Left out: sensitive,
 * categorical and modelled ones, never ranked here, and those where a high value is the worse side: a suggestion points
 * at no place's trouble.
 */
export function suggesting(
  featured: FeaturedIndicators | undefined,
  option: (ref: IndicatorRef) => IndicatorOption | undefined,
): IndicatorOption[] {
  const byKey = new Map<string, IndicatorOption>();
  for (const ref of [...(featured?.rankings ?? []), ...(featured?.kpis ?? [])]) {
    const o = option(ref);
    if (
      o &&
      isRanked(o.indicator) &&
      !isModelled(o.indicator) &&
      o.indicator.direction !== 'lower-is-better'
    ) {
      byKey.set(indicatorKey(o.ref), o);
    }
  }
  return [...byKey.values()].slice(0, MAX_PAIRS);
}

/** The two highest of ranked values; null when a third ties with the second, so two would not be "the two highest". */
export function twoHighest(ranked: readonly RankedValue[]): PlacePair | null {
  const [first, second, third] = ranked;
  return second && third?.value !== second.value ? [first.geoId, second.geoId] : null;
}

/** Each pair once, whichever of its places comes first. */
export function distinctPairs<T extends { readonly pair: PlacePair }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter(({ pair }) => {
    const key = [...pair].sort().join(',');
    return !seen.has(key) && !!seen.add(key);
  });
}
