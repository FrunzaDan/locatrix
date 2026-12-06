import { GeoLevel } from '../../interfaces/geography';
import { ObservationsManifest } from '../../interfaces/observations';
import { ObservationIndex } from './observation-index';
import { coveragePeriods, yearOf } from '../../core/data/observation-parts';

/**
 * Which periods a dataset has, known before its rows are loaded when it is published per year (ADR-0009, 2026-12-03
 * amendment). A view lists its periods from the outline, then loads only the years it shows.
 */
export interface DatasetOutline {
  readonly datasetId: string;
  /** Whether the dataset is published per year; when false, asking for any year loads the whole dataset. */
  readonly perYear: boolean;
  /** Sorted periods in which the indicator has a value at one of `places`, all of them places of `level`. */
  periods(indicatorId: string, level: GeoLevel, places: ReadonlySet<string>): readonly string[];
}

/** The outline of a dataset published as one file: read from its rows. */
export function indexOutline(index: ObservationIndex): DatasetOutline {
  return {
    datasetId: index.datasetId,
    perYear: false,
    periods: (indicatorId, _level, places) => index.periods(indicatorId, places),
  };
}

/** The outline of a dataset published per year: read from its manifest's coverage. */
export function manifestOutline(manifest: ObservationsManifest): DatasetOutline {
  return {
    datasetId: manifest.datasetId,
    perYear: true,
    periods: (indicatorId, level) => coveragePeriods(manifest, indicatorId, level),
  };
}

/**
 * The years holding each indicator's latest row of `placeId`, a place of `level`: the year the manifest's `earlier`
 * lists the place under, else the indicator's last year when the level has rows in it. A year may hold no row of the
 * place (it has none); no year is left out that holds its latest.
 */
export function placeYears(
  manifest: ObservationsManifest,
  level: GeoLevel,
  placeId: string,
): string[] {
  const years = new Set<string>();
  for (const [indicatorId, byLevel] of Object.entries(manifest.coverage)) {
    const atLevel = byLevel[level];
    if (!atLevel?.length) {
      continue;
    }
    const listed = Object.entries(manifest.earlier[indicatorId] ?? {}).find(([, places]) =>
      places.includes(placeId),
    );
    if (listed) {
      years.add(listed[0]);
      continue;
    }
    const last = Object.values(byLevel)
      .map((periods) => yearOf(periods.at(-1) ?? ''))
      .reduce((a, b) => (b > a ? b : a), '');
    if (atLevel.some((p) => yearOf(p) === last)) {
      years.add(last);
    }
  }
  return [...years].sort();
}

/** The observations a view asks for: the years it shows of a dataset published per year (`years`), else all (null). */
export interface YearsRequest {
  readonly datasetId: string;
  readonly years: readonly string[] | null;
}

/**
 * The request for a view showing `periods` of a dataset, once its outline is loaded (undefined before). A dataset
 * published as one file is asked for whole, so changing the period does not reload it.
 */
export function yearsRequest(
  outline: DatasetOutline | undefined,
  datasetId: string | undefined,
  periods: readonly (string | null | undefined)[],
): YearsRequest | undefined {
  if (!datasetId || !outline || outline.datasetId !== datasetId) {
    return undefined;
  }
  return {
    datasetId,
    years: outline.perYear
      ? [...new Set(periods.filter((p): p is string => !!p).map(yearOf))].sort()
      : null,
  };
}

/** Equality for `computed` requests, so a resource reloads only when the dataset or the years change. */
export function sameYearsRequest(
  a: YearsRequest | undefined,
  b: YearsRequest | undefined,
): boolean {
  return (
    a === b || (!!a && !!b && a.datasetId === b.datasetId && a.years?.join() === b.years?.join())
  );
}
