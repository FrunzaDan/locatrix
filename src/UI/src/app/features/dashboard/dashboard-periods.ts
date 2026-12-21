import { DashboardContent } from '../../core/config/country-content.constants';
import { GeoLevel } from '../../interfaces/geography';
import { DatasetOutline } from '../../shared/analytics/dataset-outline';
import { ObservationIndex } from '../../shared/analytics/observation-index';

/** What a key figure or a ranking reads of its dataset. */
export interface TileSpec {
  readonly indicatorId: string;
  /** The level whose latest period it shows. */
  readonly level: GeoLevel;
  /** How many of the indicator's periods back it compares with; null when it compares nothing. */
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

/** The period `lag` steps before `period`; undefined when the list does not go back that far. */
export function periodBefore(
  periods: readonly string[],
  period: string,
  lag: number,
): string | undefined {
  const at = periods.indexOf(period) - lag;
  return at >= 0 ? periods[at] : undefined;
}

/** The periods the tiles of a dataset published per year show: each one's latest and the one it is compared with. */
export function tilePeriods(
  outline: DatasetOutline,
  specs: readonly TileSpec[],
  levels: readonly GeoLevel[],
): string[] {
  const shown = new Set<string>();
  for (const { indicatorId, level, lag } of specs) {
    const latest = outline.periods(indicatorId, level, new Set<string>()).at(-1);
    if (!latest) {
      continue;
    }
    shown.add(latest);
    const compared =
      lag === null
        ? undefined
        : periodBefore(periodsAtAnyLevel(outline, indicatorId, levels), latest, lag);
    if (compared) {
      shown.add(compared);
    }
  }
  return [...shown].sort();
}

/**
 * `lag` counted in the periods loaded: how many of them lie between the place's latest period and the one `lag`
 * published periods before it. Infinity when there is none, so nothing is compared.
 */
export function loadedLag(data: TileData, indicatorId: string, geoId: string, lag: number): number {
  const latest = data.index.series(indicatorId, geoId).at(-1)?.period;
  const compared = latest && periodBefore(data.periods(indicatorId), latest, lag);
  const loaded = data.index.periods(indicatorId);
  return latest && compared && loaded.includes(compared)
    ? loaded.indexOf(latest) - loaded.indexOf(compared)
    : Infinity;
}
