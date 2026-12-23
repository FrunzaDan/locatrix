import { DashboardContent } from '../../core/config/country-content.constants';
import { DatasetInfo } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { DatasetOutline } from '../../shared/analytics/dataset-outline';
import { ObservationIndex } from '../../shared/analytics/observation-index';
import { spanPeriods } from '../../shared/analytics/series-breaks';

/** What a key figure or a ranking reads of its dataset. */
export interface TileSpec {
  readonly indicatorId: string;
  /** The level whose latest period it shows. */
  readonly level: GeoLevel;
  /** How far back it compares, in the indicator's own periods (`periodBefore`); null when it compares nothing. */
  readonly lag: number | null;
}

/**
 * What the key figures (at the country's level) and the rankings (at `rankedLevel`) read, by dataset; those of a dataset
 * the catalog does not have (`published`) are left out.
 */
export function tileSpecs(
  { kpis, rankings }: Pick<DashboardContent, 'kpis' | 'rankings'>,
  national: GeoLevel | null,
  rankedLevel: (datasetId: string) => GeoLevel | null,
  published: (datasetId: string) => boolean,
): ReadonlyMap<string, readonly TileSpec[]> {
  const byDataset = new Map<string, TileSpec[]>();
  const add = (datasetId: string, spec: TileSpec) => {
    byDataset.set(datasetId, [...(byDataset.get(datasetId) ?? []), spec]);
  };
  for (const { ref, lag } of kpis) {
    if (national && published(ref.datasetId)) {
      add(ref.datasetId, { indicatorId: ref.indicatorId, level: national, lag });
    }
  }
  for (const { ref, mode, lag } of rankings) {
    const level = rankedLevel(ref.datasetId);
    if (level && published(ref.datasetId)) {
      const compared = mode === 'value' ? null : (lag ?? 1);
      add(ref.datasetId, { indicatorId: ref.indicatorId, level, lag: compared });
    }
  }
  return byDataset;
}

/** The observations a tile was given, and every period of its indicators: `index` may hold only some years. */
export interface TileData {
  readonly index: ObservationIndex;
  periods(indicatorId: string): readonly string[];
}

/** Everywhere a dataset published per year has values of the indicator: its periods at any level, sorted. */
export function periodsAtAnyLevel(
  outline: DatasetOutline,
  indicatorId: string,
  levels: readonly GeoLevel[],
): string[] {
  // The outline of a dataset published per year reads its manifest, not the places.
  const anywhere: ReadonlySet<string> = new Set();
  return [...new Set(levels.flatMap((l) => outline.periods(indicatorId, l, anywhere)))].sort();
}

/**
 * The period `lag` before `period`. Months and quarters are counted on the calendar, so 12 months back is the same month
 * even when the source skipped one; any other period (a year, a school year) by its place in the list. Undefined when
 * that period is not published.
 */
export function periodBefore(
  periods: readonly string[],
  period: string,
  lag: number,
): string | undefined {
  const [, year, quarter, part] = /^(\d{4})-(Q?)(\d{1,2})$/.exec(period) ?? [];
  if (!year) {
    const at = periods.indexOf(period) - lag;
    return at >= 0 ? periods[at] : undefined;
  }
  const perYear = quarter ? 4 : 12;
  const at = Number(year) * perYear + Number(part) - 1 - lag;
  const step = String((at % perYear) + 1).padStart(quarter ? 1 : 2, '0');
  const before = `${Math.floor(at / perYear)}-${quarter}${step}`;
  return periods.includes(before) ? before : undefined;
}

/** The periods the tiles of a dataset published per year show: each one's latest and the one it is compared with. */
export function tilePeriods(
  outline: DatasetOutline,
  specs: readonly TileSpec[],
  levels: readonly GeoLevel[],
  dataset?: Pick<DatasetInfo, 'flags'>,
): string[] {
  const shown = new Set<string>();
  for (const { indicatorId, level, lag } of specs) {
    const latest = outline.periods(indicatorId, level, new Set<string>()).at(-1);
    if (!latest) {
      continue;
    }
    shown.add(latest);
    const periods = periodsAtAnyLevel(outline, indicatorId, levels);
    const compared = lag === null ? undefined : periodBefore(periods, latest, lag);
    if (compared) {
      // Of a series that breaks, the periods between too: the break's flag may sit there (ADR-0106).
      spanPeriods(dataset, periods, compared, latest).forEach((p) => shown.add(p));
    }
  }
  return [...shown].sort();
}
