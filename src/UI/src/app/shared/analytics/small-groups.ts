import { formatNumber, formatPeriod, formatValue } from '../../core/i18n/format';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';
import { endOf } from './distribution';

/**
 * Small groups (ADR-0103): a share or rate of fewer than {@link SMALL_GROUP} people or firms moves a lot when one more
 * or one fewer is counted. The pipeline marks such values with a flag the catalog calls `smallGroup`; they are shown and
 * coloured as any other, but have no rank, verdict or stand-out. The app reacts to the catalog's mark, never to a code.
 */

/** The fewest people or firms a value is ranked with; the pipeline's `SmallGroups.Least`. */
export const SMALL_GROUP = 20;

/**
 * The end of its indicator a place's latest value sits at (`endOf`), except that a count below {@link SMALL_GROUP} never
 * stands out as low: "1 firm" says that the place is small, not that it lacks firms.
 */
export function standOutEnd(
  indicator: Pick<IndicatorDefinition, 'aggregation' | 'decimals'>,
  latest: Pick<PlaceLatest, 'value' | 'of' | 'tied' | 'percentile'>,
): 'top' | 'bottom' | null {
  const end = endOf(latest);
  return end === 'bottom' && isSmallCount(indicator, latest.value) ? null : end;
}

/** Whether the value is a whole-number count below {@link SMALL_GROUP}; a balance below 0 is no count. */
export function isSmallCount(
  indicator: Pick<IndicatorDefinition, 'aggregation' | 'decimals'>,
  value: number,
): boolean {
  return (
    indicator.aggregation === 'sum' && indicator.decimals === 0 && value >= 0 && value < SMALL_GROUP
  );
}

/** How many of how many: the counts a share is made of. */
export interface CountOf {
  readonly count: number;
  readonly of: number;
}

/** The counts of several years added up, with the share they give. */
export interface PooledCount extends CountOf {
  readonly from: string;
  readonly to: string;
  readonly value: number;
}

/** How many years a small group's counts are added up over. */
export const POOLED_YEARS = 3;

/**
 * The published counts behind a share or rate in one period ("3 of 11"), from the place's own file; null when the
 * catalog names none or the file lacks one of them.
 */
export function countsBehind(
  place: Pick<PlaceArtifact, 'datasets'> | null | undefined,
  indicator: Pick<IndicatorDefinition, 'counts'>,
  period: string | null | undefined,
): CountOf | null {
  const { counts } = indicator;
  if (!place || !counts || !period) {
    return null;
  }
  const at = (ref: { readonly dataset: string; readonly indicator: string }) => {
    const dataset = place.datasets.find((d) => d.id === ref.dataset);
    const i = dataset?.periods.indexOf(period) ?? -1;
    return i < 0 ? undefined : dataset?.indicators.find((x) => x.id === ref.indicator)?.values[i];
  };
  const count = at(counts.count);
  const of = at(counts.of);
  return typeof count === 'number' && typeof of === 'number' && of > 0 ? { count, of } : null;
}

/**
 * The same counts added up over the latest {@link POOLED_YEARS} years, and the share of the sums (never a mean of the
 * yearly shares). Null unless every one of those years has both counts: a gap is not filled from an older year.
 */
export function pooledCounts(
  place: Pick<PlaceArtifact, 'datasets'> | null | undefined,
  indicator: Pick<IndicatorDefinition, 'counts'>,
  period: string | null | undefined,
): PooledCount | null {
  if (!indicator.counts || !period || !/^\d{4}$/.test(period)) {
    return null;
  }
  const years = Array.from({ length: POOLED_YEARS }, (_, i) =>
    String(Number(period) - (POOLED_YEARS - 1) + i),
  );
  let count = 0;
  let of = 0;
  for (const year of years) {
    const own = countsBehind(place, indicator, year);
    if (!own) {
      return null;
    }
    count += own.count;
    of += own.of;
  }
  return {
    count,
    of,
    from: years[0],
    to: period,
    value: (count / of) * indicator.counts.scale,
  };
}

/** What the second count of a share counts: the catalog's own word for it, else its indicator's unit. */
export function countUnit(
  catalog: Pick<CatalogStore, 'indicatorOption'>,
  { counts }: Pick<IndicatorDefinition, 'counts'>,
): string {
  return (
    counts?.unit ??
    (counts &&
      catalog.indicatorOption({ datasetId: counts.of.dataset, indicatorId: counts.of.indicator })
        ?.indicator.unit) ??
    ''
  );
}

/** "3 of 11 candidates": the counts behind a share; `unit` is what the second one counts, as the catalog words it. */
export function countOfText({ count, of }: CountOf, unit: string): string {
  const n = formatNumber(count);
  const all = formatValue(of, unit);
  return $localize`:The counts behind a percentage, e.g. "3 of 11 candidates"; N a number, ALL a number with what it counts@@smallGroups.counts.of:${n}:n: of ${all}:all:`;
}

/** "2024–2026 together: 12 of 34 candidates (35.3 %)": the counts of several years added up, with their share. */
export function pooledText(
  pooled: PooledCount,
  unit: string,
  indicator: Pick<IndicatorDefinition, 'unit' | 'decimals'>,
): string {
  const from = formatPeriod(pooled.from);
  const to = formatPeriod(pooled.to);
  const counts = countOfText(pooled, unit);
  const share = formatValue(pooled.value, indicator.unit, indicator.decimals);
  return $localize`:Under a percentage of few people, the same counts added up over several years; FROM and TO are years, COUNTS e.g. "12 of 34 candidates", SHARE the percentage they give@@smallGroups.counts.pooled:${from}:from:–${to}:to: together: ${counts}:counts: (${share}:share:)`;
}
