import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceDataset, PlaceIndicator, PlaceLatest } from '../../interfaces/place';
import { CsvValue } from '../../shared/export/export';
import { valueFlag } from '../../shared/analytics/flags';
import { isWidelyShared } from '../../shared/analytics/distribution';
import { isSmallCount } from '../../shared/analytics/small-groups';
import { isModelled } from '../../core/data/indicator-kind';
import { categoryLabel, isRanked, traitNotes } from '../../shared/indicators/indicator-traits';

/**
 * Reading one place's file (ADR-0037) for the place page: its datasets joined to the catalog, the series of an
 * indicator, what stands out and the rank words' inputs. Values are taken as the file publishes them; nothing is
 * estimated.
 */

/** One published value of an indicator for the place. */
export interface PlacePoint {
  readonly period: string;
  readonly value: number;
  /** The source's status flag; null when none. */
  readonly flag: string | null;
}

/** An indicator of the file with its catalog definition. */
export interface PlaceIndicatorRow {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  readonly entry: PlaceIndicator;
  /** Every value, oldest first. */
  readonly series: readonly PlacePoint[];
}

export interface PlaceDatasetGroup {
  readonly dataset: DatasetInfo;
  readonly entry: PlaceDataset;
  readonly rows: readonly PlaceIndicatorRow[];
}

export interface PlaceCategory {
  readonly id: string;
  readonly datasets: readonly PlaceDatasetGroup[];
}

/** The indicator's values for the place, oldest first; periods without a value are left out. */
export function placeSeries(
  dataset: Pick<PlaceDataset, 'periods'>,
  indicator: Pick<PlaceIndicator, 'values' | 'flags'>,
): PlacePoint[] {
  return dataset.periods.flatMap((period, i) => {
    const value = indicator.values[i];
    return value === null || value === undefined
      ? []
      : [{ period, value, flag: indicator.flags?.[i] ?? null }];
  });
}

/**
 * The file's datasets joined to the catalog and grouped by category: categories in the catalog's order (any other
 * after them, by id), datasets and indicators in catalog order. A dataset or indicator the catalog does not list (a
 * failed dataset) has no name or unit to show and is left out.
 */
export function placeCategories(
  file: Pick<PlaceArtifact, 'datasets'>,
  datasets: readonly DatasetInfo[],
  categoryOrder: readonly string[],
): PlaceCategory[] {
  const entries = new Map(file.datasets.map((d) => [d.id, d] as const));
  const byCategory = new Map<string, PlaceDatasetGroup[]>();
  for (const dataset of datasets) {
    const entry = entries.get(dataset.id);
    if (!entry) {
      continue;
    }
    const values = new Map(entry.indicators.map((i) => [i.id, i] as const));
    const rows = dataset.indicators.flatMap((indicator) => {
      const found = values.get(indicator.id);
      return found ? [{ dataset, indicator, entry: found, series: placeSeries(entry, found) }] : [];
    });
    if (rows.length > 0) {
      const group = byCategory.get(dataset.category) ?? [];
      group.push({ dataset, entry, rows });
      byCategory.set(dataset.category, group);
    }
  }
  const rank = (id: string): number => {
    const i = categoryOrder.indexOf(id);
    return i < 0 ? categoryOrder.length : i;
  };
  return [...byCategory]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([id, groups]) => ({ id, datasets: groups }));
}

/** Every row of the categories, in page order. */
export function placeRows(categories: readonly PlaceCategory[]): PlaceIndicatorRow[] {
  return categories.flatMap((c) => c.datasets.flatMap((d) => d.rows));
}

/** A headline indicator (the catalog's `featured` KPIs) with the place's latest value. */
export interface PlaceHeadline {
  readonly label: string;
  readonly row: PlaceIndicatorRow;
  readonly latest: PlaceLatest;
}

/**
 * The headline indicators the place has a latest value of, in the catalog's order; none when it has none. Modelled
 * indicators are left out (ADR-0041).
 */
export function placeHeadlines(
  rows: readonly PlaceIndicatorRow[],
  kpis: readonly {
    readonly datasetId: string;
    readonly indicatorId: string;
    readonly label: string;
  }[],
): PlaceHeadline[] {
  return kpis.flatMap((kpi) => {
    const row = rows.find(
      (r) => r.dataset.id === kpi.datasetId && r.indicator.id === kpi.indicatorId,
    );
    // A modelled indicator is never a headline value (ADR-0041), nor a sensitive or categorical one (ADR-0048).
    return row?.entry.latest && !isModelled(row.indicator) && isRanked(row.indicator)
      ? [{ label: kpi.label, row, latest: row.entry.latest }]
      : [];
  });
}

/**
 * Where a place stands out: its latest value is among the top or bottom tenth of enough peers, and not a value more
 * than a quarter of them hold (`isWidelyShared`: 40 counties at 0 do not each stand out).
 */
export const STAND_OUT_SHARE = 10;
export const STAND_OUT_MIN_PEERS = 20;

export interface StandOut {
  readonly row: PlaceIndicatorRow;
  readonly latest: PlaceLatest;
  readonly percentile: number;
  /** `top`: best (with a direction) or highest; `bottom`: worst or lowest. */
  readonly side: 'top' | 'bottom';
}

/**
 * The indicators whose latest value ranks the place in the top or bottom `share` % (percentile ≥ 100 − share or ≤
 * share) among at least `minPeers` places with a value, values more than a quarter of them share left out. Values without a percentile (coverage gaps, ADR-0027; small groups, ADR-0103), low counts below 20 and
 * modelled indicators (projections, ADR-0041) are left out. The most extreme come first; ties keep the page's order.
 */
export function standOuts(
  rows: readonly PlaceIndicatorRow[],
  share = STAND_OUT_SHARE,
  minPeers = STAND_OUT_MIN_PEERS,
): StandOut[] {
  return rows
    .flatMap((row) => {
      const latest = row.entry.latest;
      const percentile = latest?.percentile;
      if (
        isModelled(row.indicator) ||
        // Sensitive and categorical values never make a place stand out (ADR-0048).
        !isRanked(row.indicator) ||
        !latest ||
        percentile === undefined ||
        percentile === null ||
        latest.of < minPeers ||
        isWidelyShared(latest)
      ) {
        return [];
      }
      const side: StandOut['side'] | null =
        percentile >= 100 - share ? 'top' : percentile <= share ? 'bottom' : null;
      // "1 firm" says the place is small, not that it lacks firms (ADR-0103).
      const kept = side === 'bottom' && isSmallCount(row.indicator, latest.value) ? null : side;
      return kept ? [{ row, latest, percentile, side: kept }] : [];
    })
    .map((s, i) => ({ s, i }))
    .sort((a, b) => distance(b.s.percentile) - distance(a.s.percentile) || a.i - b.i)
    .map(({ s }) => s);
}

function distance(percentile: number): number {
  return Math.abs(percentile - 50);
}

/** The long-format CSV of a place file: one row per value, every period. Column names stay English (ADR-0026). */
export const PLACE_CSV_HEADER = [
  'place_id',
  'place',
  'dataset',
  'indicator',
  'period',
  'value',
  'unit',
  'flag',
  'flag_meaning',
  // A categorical value's label (ADR-0048); the sensitivity note and money basis of the indicator (ADR-0046).
  'value_label',
  'note',
] as const;

export function placeCsvRows(
  place: Pick<PlaceArtifact, 'id' | 'name'>,
  rows: readonly PlaceIndicatorRow[],
): CsvValue[][] {
  return rows.flatMap((r) =>
    r.series.map((p) => {
      const flag = valueFlag(r.dataset, p.flag);
      return [
        place.id,
        place.name,
        r.dataset.id,
        r.indicator.id,
        p.period,
        p.value,
        r.indicator.unit,
        p.flag,
        flag?.described ? flag.label : null,
        p.value === null ? null : categoryLabel(r.indicator, p.value),
        traitNotes(r.indicator).join(' | ') || null,
      ];
    }),
  );
}
