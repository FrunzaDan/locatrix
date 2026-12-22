import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { ItemsArtifact } from '../../interfaces/items';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';
import { hasItems } from '../items/items-select';

/**
 * What a "Details" button hands its dialog (ADR-0084): one published value of one indicator for one place and period.
 * The dialog reads everything else (rank, description, notes, records, sources) from the published files.
 */
export interface ValueDetailsData {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly placeId: string;
  readonly period: string;
  /** The published value (never a value view's computed one: per inhabitant, change). */
  readonly value: number;
  /** Its source status flag code; null when none. */
  readonly flag?: string | null;
  /** The part the dialog opens at; none: the top. */
  readonly openAt?: 'connected';
}

/**
 * The data of a value's "Details" button, or null when there is no published value to detail (no value, no period,
 * no place): the button then shows nothing, so it can sit beside any value.
 */
export function valueDetailsData(
  ref: { readonly datasetId: string; readonly indicatorId: string },
  placeId: string | null | undefined,
  period: string | null | undefined,
  value: number | null | undefined,
  flag?: string | null,
): ValueDetailsData | null {
  return placeId && period && typeof value === 'number' && Number.isFinite(value)
    ? { ...ref, placeId, period, value, flag: flag ?? null }
    : null;
}

/**
 * Who made the value (the indicator's `formula`, `derivedLevels`): `formula` Clar computed it from other
 * datasets, `sum` Clar added it up from smaller areas at this level, `source` the source published it.
 */
export type ValueMaker = 'formula' | 'sum' | 'source';

export function valueMaker(
  indicator: Pick<IndicatorDefinition, 'formula' | 'derivedLevels'>,
  level: GeoLevel | null | undefined,
): ValueMaker {
  if (indicator.formula) {
    return 'formula';
  }
  return level && indicator.derivedLevels.includes(level) ? 'sum' : 'source';
}

/**
 * Which records the dialog can show behind a value (ADR-0083, ADR-0084): `own` the dataset lists them; `related`
 * another dataset's register lists the same kind of thing (shown as that source's, never as this number's records);
 * `totals` the source gives only totals (with its table link); null for anything that is not a count.
 */
export type WhichOnes =
  | { readonly kind: 'own' }
  | {
      readonly kind: 'related';
      readonly dataset: DatasetInfo;
      readonly indicator: IndicatorDefinition;
    }
  | { readonly kind: 'totals' }
  | null;

export function whichOnes(
  dataset: Pick<DatasetInfo, 'items'>,
  indicator: Pick<IndicatorDefinition, 'id' | 'listing'>,
  datasetById: (id: string) => DatasetInfo | undefined,
): WhichOnes {
  if (hasItems(dataset, indicator.id)) {
    return { kind: 'own' };
  }
  const listing = indicator.listing;
  if (!listing) {
    return null;
  }
  const related = listing.related;
  const other = related ? datasetById(related.dataset) : undefined;
  const otherIndicator = other?.indicators.find((i) => i.id === related?.indicator);
  return other && otherIndicator && hasItems(other, otherIndicator.id)
    ? { kind: 'related', dataset: other, indicator: otherIndicator }
    : { kind: 'totals' };
}

/**
 * The period of a related register's list for a place (ADR-0084): the value's own period when the register has
 * records of the place (or of a place inside it) then, else the register's latest such period; null when it lists
 * nothing there. Periods compare as text (`2024` < `2025`, `2024-Q1` < `2024-Q2`).
 */
export function relatedPeriod(
  file: Pick<ItemsArtifact, 'entries'>,
  indicator: string,
  places: ReadonlySet<string>,
  period: string,
): string | null {
  let latest: string | null = null;
  for (const entry of file.entries) {
    if (entry.indicator !== indicator || !places.has(entry.place) || entry.items.length === 0) {
      continue;
    }
    if (entry.period === period) {
      return period;
    }
    if (latest === null || entry.period > latest) {
      latest = entry.period;
    }
  }
  return latest;
}

/** The place file's rank of the value: only for the file's latest period, the same value, and two places or more. */
export function placeRank(
  place: Pick<PlaceArtifact, 'datasets'> | null | undefined,
  data: Pick<ValueDetailsData, 'datasetId' | 'indicatorId' | 'period' | 'value'>,
): (Pick<PlaceLatest, 'rank' | 'of' | 'tied' | 'percentile'> & { readonly rank: number }) | null {
  const latest = place?.datasets
    .find((d) => d.id === data.datasetId)
    ?.indicators.find((i) => i.id === data.indicatorId)?.latest;
  return latest &&
    latest.period === data.period &&
    latest.value === data.value &&
    typeof latest.rank === 'number' &&
    latest.of >= 2
    ? { rank: latest.rank, of: latest.of, tied: latest.tied, percentile: latest.percentile }
    : null;
}

/** Which side is better, in words (ADR-0015); without a direction, that higher is not better. */
export function directionWords(direction: IndicatorDefinition['direction']): string {
  switch (direction) {
    case 'higher-is-better':
      return $localize`:In a value's details, what the indicator's direction is@@valueDetails.direction.higher:Higher is better.`;
    case 'lower-is-better':
      return $localize`:In a value's details, what the indicator's direction is@@valueDetails.direction.lower:Lower is better.`;
    default:
      return $localize`:In a value's details, for an indicator without a direction (ADR-0015)@@valueDetails.direction.none:Neither side is better: a higher value is only higher.`;
  }
}
