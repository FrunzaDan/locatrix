import { IndicatorDirection } from '../../interfaces/catalog';
import { PlaceLatest, PopulationBand } from '../../interfaces/place';
import { upperFirst } from './coverage-gaps';
import { formatNumber, formatPercent, formatPeriod, ordinal } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';

/**
 * Where a value sits among the places shown (roadmap D3): its rank and percentile with the place files' rule
 * (ADR-0037), so a rank worked out in the browser equals the published one:
 * - rank 1 is the best place when the indicator has a direction, otherwise the highest value (ADR-0015);
 * - coverage gaps (ADR-0027) are left out of rank, `of` and percentile;
 * - tied values share the better rank;
 * - percentile = (of − rank − tied) ÷ (of − 1) × 100, one decimal: the share of the other places strictly worse (or
 *   lower); places with the same value count as neither (2026-12-15), so a value most places share is never "better
 *   than 100 %".
 */
export interface Position {
  readonly rank: number;
  readonly of: number;
  /** The other places with the same value; absent = none. */
  readonly tied?: number | null;
  /** Null when fewer than two places rank. */
  readonly percentile: number | null;
}

/** The ids of `ids` whose flag (`flagOf`) is one of the coverage-gap codes; empty without codes. */
export function coverageGapIds(
  ids: Iterable<string>,
  flagOf: (id: string) => string | null | undefined,
  gapCodes: ReadonlySet<string>,
): Set<string> {
  const gaps = new Set<string>();
  if (gapCodes.size === 0) {
    return gaps;
  }
  for (const id of ids) {
    if (gapCodes.has(flagOf(id) ?? '')) {
      gaps.add(id);
    }
  }
  return gaps;
}

/**
 * The share of the other places strictly below `rank` (`tied` of them hold the same value and count as neither), 0–100
 * with one decimal; null with fewer than two places.
 */
export function percentileOf(rank: number, of: number, tied = 0): number | null {
  // (of − rank − tied) × 1000 is an exact integer, so only the one division rounds.
  return of < 2 ? null : Math.round(((of - rank - tied) * 1000) / (of - 1)) / 10;
}

/** Share of all places that hold a tied value before it is no longer a stand-out (owner, 2026-12-15). */
export const SHARED_VALUE_SHARE = 25;

/** True when more than `SHARED_VALUE_SHARE` % of the places hold the place's value (itself included). */
export function isWidelyShared(position: Pick<Position, 'of' | 'tied'>): boolean {
  return ((position.tied ?? 0) + 1) * 100 > SHARED_VALUE_SHARE * position.of;
}

/** The share of the places (percent) at each end of an indicator that counts as its top or bottom. */
export const END_SHARE = 10;

/**
 * The end of its indicator a published position sits at: `top` when at least 90 % of the places are strictly worse (or
 * lower, without a better side), `bottom` when at most 10 % are; null between, and for a value more than a quarter of
 * the places hold (`isWidelyShared`): 40 counties at 0 are not each at the bottom.
 */
export function endOf(
  position: Pick<Position, 'of' | 'tied'> & { readonly percentile?: number | null },
): 'top' | 'bottom' | null {
  const { percentile } = position;
  if (percentile === undefined || percentile === null || isWidelyShared(position)) {
    return null;
  }
  return percentile >= 100 - END_SHARE ? 'top' : percentile <= END_SHARE ? 'bottom' : null;
}

/**
 * The rank of `id` among `values` (place id → value), coverage gaps (`gaps`) left out; null when the place has no
 * measured value.
 */
export function positionOf(
  values: ReadonlyMap<string, number>,
  id: string | null | undefined,
  direction?: IndicatorDirection,
  gaps?: ReadonlySet<string>,
): Position | null {
  const value = id ? values.get(id) : undefined;
  if (id === null || id === undefined || value === undefined || gaps?.has(id)) {
    return null;
  }
  const sign = direction === 'lower-is-better' ? -1 : 1;
  let better = 0;
  let same = 0;
  let of = 0;
  for (const [other, v] of values) {
    if (gaps?.has(other)) {
      continue;
    }
    of++;
    if (sign * (v - value) > 0) {
      better++;
    } else if (v === value) {
      same++;
    }
  }
  const rank = better + 1;
  // `same` counts the place itself.
  const tied = same - 1;
  return { rank, of, tied, percentile: percentileOf(rank, of, tied) };
}

/** The measured values (coverage gaps left out), ascending. */
export function sortedValues(
  values: ReadonlyMap<string, number>,
  gaps?: ReadonlySet<string>,
): number[] {
  return [...values]
    .filter(([id]) => !gaps?.has(id))
    .map(([, v]) => v)
    .sort((a, b) => a - b);
}

/**
 * Where a place sits, in words: in the upper half "Higher than 87 % of counties" (the percentile), in the lower half
 * "Lower than 80 % of counties" (the share of the other places ranked above it), so the last place never reads "higher
 * than 0 %". With ties the largest of the shares below, above and tied names the position; tied largest: "Same value
 * as 95 % of counties". With a direction, "Better" / "Worse" (ADR-0015: never better or worse
 * without one). "100 %" only when it is every other place. `places` is the level's plural in a sentence (lower case). Null without a percentile.
 */
export function percentileWords(
  position: Pick<Position, 'rank' | 'of' | 'percentile' | 'tied'> | null | undefined,
  direction: IndicatorDirection | undefined,
  places: string,
): string | null {
  const p = position?.percentile;
  if (!position || p === null || p === undefined) {
    return null;
  }
  // The shares of the other places above and tied: ties share the better rank, so they count as neither above nor
  // below. The largest of below, above and tied names the place's position.
  const above = percentileOf(position.of - position.rank + 1, position.of) ?? 0;
  const tied = position.tied ? Math.round((position.tied * 1000) / (position.of - 1)) / 10 : 0;
  const others = position.of - 1;
  // Rounded, 3,179 of 3,180 others is 100 %; only every one of them is.
  const percent = (value: number, places: number) => {
    const share = places < others ? Math.min(value, 99.9) : value;
    return formatPercent(share / 100, Number.isInteger(share) ? 0 : 1);
  };
  if (tied > p && tied > above) {
    const same = percent(tied, position.tied ?? 0);
    return $localize`:Where a place's value sits among the places of its level when most of them hold the same value, e.g. "Same value as 95 % of counties"@@position.distribution.sameAs:Same value as ${same}:share: of ${places}:places:`;
  }
  if (p >= 50 || p >= above) {
    const share = percent(p, position.of - position.rank - (position.tied ?? 0));
    return direction
      ? $localize`:Where a place's value sits among the places of its level, upper half, indicator with a better side, e.g. "Better than 87 % of counties"@@position.distribution.betterThan:Better than ${share}:share: of ${places}:places:`
      : $localize`:Where a place's value sits among the places of its level, upper half, indicator without a better side, e.g. "Higher than 87 % of counties"@@position.distribution.higherThan:Higher than ${share}:share: of ${places}:places:`;
  }
  const share = percent(above, position.rank - 1);
  return direction
    ? $localize`:Where a place's value sits among the places of its level, lower half, indicator with a better side, e.g. "Worse than 80 % of counties"@@position.distribution.worseThan:Worse than ${share}:share: of ${places}:places:`
    : $localize`:Where a place's value sits among the places of its level, lower half, indicator without a better side, e.g. "Lower than 80 % of counties"@@position.distribution.lowerThan:Lower than ${share}:share: of ${places}:places:`;
}

/**
 * A rank with its count of places, saying what rank 1 is: "4th highest of 636 UATs", "Best of 636 UATs". `count` is
 * the counted places in words (`CatalogStore.levelCount`), so the level's own count forms apply.
 */
function rankOfCount(
  rank: number,
  count: string,
  direction: IndicatorDirection | undefined,
): string {
  if (rank === 1) {
    return direction
      ? $localize`:Rank 1 among a counted set of places, ordered best first, e.g. "Best of 636 UATs"@@position.distribution.firstBest:Best of ${count}:count:`
      : $localize`:Rank 1 among a counted set of places, ordered highest first, e.g. "Highest of 636 UATs"@@position.distribution.firstHighest:Highest of ${count}:count:`;
  }
  const position = ordinal(rank);
  return upperFirst(
    direction
      ? $localize`:A rank among a counted set of places, ordered best first, e.g. "4th best of 636 UATs"@@position.distribution.rankBest:${position}:position: best of ${count}:count:`
      : $localize`:A rank among a counted set of places, ordered highest first, e.g. "4th highest of 636 UATs"@@position.distribution.rankHighest:${position}:position: highest of ${count}:count:`,
  );
}

/** "with 1,512–2,480 inhabitants", the plural form chosen by the upper bound (ro: "cu 1.512–2.480 de locuitori"). */
function bandPeople(band: Pick<PopulationBand, 'from' | 'to'>): string {
  const from = formatNumber(band.from);
  const to = formatNumber(band.to);
  switch (pluralCategory(band.to)) {
    case 'one':
      return $localize`:A population band, plural form "one" (the upper bound is 1)@@position.distribution.bandPeopleOne:with ${from}:from:–${to}:to: inhabitant`;
    case 'few':
      return $localize`:A population band, plural form "few" (Romanian upper bound 0, 2–19, 101–119…; unused in English)@@position.distribution.bandPeopleFew:with ${from}:from:–${to}:to: inhabitants`;
    default:
      return $localize`:A population band, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@position.distribution.bandPeopleOther:with ${from}:from:–${to}:to: inhabitants`;
  }
}

/**
 * The rank among places of a similar size from a place file (ADR-0037): "4th highest of 636 UATs with 1,512–2,480
 * inhabitants (2026)", the year being the populations' the band is cut from. `count` is `bandOf` in words
 * (`CatalogStore.levelCount(level, bandOf)`). Null when the place has no band rank, or when many places of its level
 * hold its value (`isWidelyShared`): ties share the better rank, so every one of them would be "highest of 637".
 */
export function bandRankWords(
  latest: Pick<PlaceLatest, 'bandRank' | 'bandOf' | 'of' | 'tied'>,
  band: Pick<PopulationBand, 'from' | 'to' | 'period'> | null | undefined,
  direction: IndicatorDirection | undefined,
  count: string,
): string | null {
  const rank = latest.bandRank;
  const sharedByMany = !!latest.tied && isWidelyShared(latest);
  if (!band || rank === null || rank === undefined || !latest.bandOf || sharedByMany) {
    return null;
  }
  const ranked = rankOfCount(rank, count, direction);
  const people = bandPeople(band);
  const period = formatPeriod(band.period);
  return $localize`:A rank among places of a similar population, e.g. "4th highest of 636 UATs" + "with 1,512–2,480 inhabitants" + the population's year@@position.distribution.bandRank:${ranked}:rank: ${people}:people: (${period}:period:)`;
}

/** Share of the strip each compressed "beyond" end takes, and the gap that breaks the axis before it. */
export const BEYOND_ZONE = 0.08;
export const BREAK_GAP = 0.04;
/** Tukey's "far out" fences: values beyond Q1 − 3 × IQR or Q3 + 3 × IQR are drawn in a compressed end zone. */
export const FENCE_IQR = 3;
/** Below this many values nothing is called an outlier. */
const MIN_FOR_FENCES = 5;

/**
 * How a strip of values is drawn: linear between `lo` and `hi`; values below `lo` or above `hi` (far-out outliers,
 * Tukey's fences at 3 × IQR) are drawn in compressed zones at the ends, after a visible break, so one huge city
 * does not squash every other place into one pixel. Without outliers the whole strip is linear from min to max.
 */
export interface StripLayout {
  readonly min: number;
  readonly max: number;
  /** The linear part's bounds. */
  readonly lo: number;
  readonly hi: number;
  /** Values below `lo` / above `hi`, drawn compressed. */
  readonly below: number;
  readonly above: number;
  /** Position 0–1 along the strip. */
  x(value: number): number;
}

/** Linear-interpolated quantile (type 7) of ascending values. */
function quantile(sorted: readonly number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const i = Math.floor(at);
  return sorted[i] + (at - i) * ((sorted[i + 1] ?? sorted[i]) - sorted[i]);
}

/**
 * The layout of ascending `sorted` values; the reference (national value or mean) is kept inside the linear part.
 * Null without values.
 */
export function stripLayout(sorted: readonly number[], reference?: number): StripLayout | null {
  if (sorted.length === 0) {
    return null;
  }
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  let lo = min;
  let hi = max;
  if (sorted.length >= MIN_FOR_FENCES) {
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    if (iqr > 0) {
      // The linear part runs from the smallest to the largest value inside the fences.
      const low = q1 - FENCE_IQR * iqr;
      const high = q3 + FENCE_IQR * iqr;
      lo = sorted.find((v) => v >= low) ?? min;
      hi = [...sorted].reverse().find((v) => v <= high) ?? max;
    }
  }
  if (reference !== undefined && Number.isFinite(reference)) {
    lo = Math.min(lo, reference);
    hi = Math.max(hi, reference);
  }
  // A compressed end only where values lie beyond the linear part.
  const below = sorted.filter((v) => v < lo).length;
  const above = sorted.filter((v) => v > hi).length;
  const start = below > 0 ? BEYOND_ZONE + BREAK_GAP : 0;
  const end = above > 0 ? 1 - BEYOND_ZONE - BREAK_GAP : 1;
  const linear = (v: number, from: number, to: number, a: number, b: number) =>
    to === from ? (a + b) / 2 : a + ((v - from) / (to - from)) * (b - a);
  return {
    min,
    max,
    lo,
    hi,
    below,
    above,
    x: (v) => {
      if (v < lo) {
        return linear(Math.max(v, min), min, lo, 0, BEYOND_ZONE);
      }
      if (v > hi) {
        return linear(Math.min(v, max), hi, max, 1 - BEYOND_ZONE, 1);
      }
      return linear(v, lo, hi, start, end);
    },
  };
}
