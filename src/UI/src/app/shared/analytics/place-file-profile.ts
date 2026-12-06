import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceDataset, PlaceIndicator } from '../../interfaces/place';
import { FlaggedPoint, valueFlag } from './flags';
import { ProfileGroup, ProfileRow } from './place-profile';

/**
 * A place's profile read from its place file (ADR-0037) instead of every dataset's observations: the same
 * `ProfileGroup`s `placeProfile()` builds, with the ranks the pipeline worked out. The file holds each indicator's
 * latest rank only, so a dataset it cannot speak for is left to the caller, who loads its observations as before:
 * - a dataset missing from the file or copied from another version than the catalog's (a newer build);
 * - an indicator whose period to show (the map's, when the place has a value there) is not its latest.
 */

/** The file's entry for a dataset: its values, `'none'` when the place has none, null when the file cannot tell. */
export function placeFileDataset(
  file: PlaceArtifact,
  dataset: Pick<DatasetInfo, 'id' | 'version'>,
): PlaceDataset | 'none' | null {
  const entry = file.datasets.find((d) => d.id === dataset.id);
  if (entry) {
    return entry.version === dataset.version ? entry : null;
  }
  return file.missing.includes(dataset.id) ? 'none' : null;
}

/** The indicator's value in `period` in the file's series; null when the place has none then. */
function valueAt(entry: PlaceDataset, indicator: PlaceIndicator, period: string): number | null {
  const i = entry.periods.indexOf(period);
  return i >= 0 ? (indicator.values[i] ?? null) : null;
}

/** The latest period the indicator has a value in; null when none. */
function lastPeriod(entry: PlaceDataset, indicator: PlaceIndicator): string | null {
  for (let i = entry.periods.length - 1; i >= 0; i--) {
    if (indicator.values[i] !== null && indicator.values[i] !== undefined) {
      return entry.periods[i];
    }
  }
  return null;
}

function emptyRow(indicator: IndicatorDefinition): ProfileRow {
  return {
    indicator,
    period: null,
    value: null,
    rank: null,
    of: 0,
    countryValue: null,
    flag: null,
    countryFlag: null,
  };
}

/**
 * One dataset's group from the place file, as `placeProfile()` would build it from the observations; null when the
 * file cannot give it (see above). `preferredPeriod` is the period to show for an indicator (the map's).
 */
export function placeFileGroup(
  file: PlaceArtifact,
  dataset: DatasetInfo,
  preferredPeriod?: (datasetId: string, indicatorId: string) => string | undefined,
): ProfileGroup | null {
  const entry = placeFileDataset(file, dataset);
  if (entry === null) {
    return null;
  }
  if (entry === 'none') {
    return { dataset, rows: dataset.indicators.map(emptyRow) };
  }
  const rows: ProfileRow[] = [];
  for (const indicator of dataset.indicators) {
    const own = entry.indicators.find((i) => i.id === indicator.id);
    if (!own) {
      rows.push(emptyRow(indicator));
      continue;
    }
    const preferred = preferredPeriod?.(dataset.id, indicator.id);
    const period =
      preferred !== undefined && valueAt(entry, own, preferred) !== null
        ? preferred
        : lastPeriod(entry, own);
    if (period === null) {
      rows.push(emptyRow(indicator));
      continue;
    }
    const latest = own.latest;
    // Ranks, the average and the country value are in the file for the latest period only.
    if (!latest || latest.period !== period) {
      return null;
    }
    rows.push({
      indicator,
      period,
      value: latest.value,
      rank: latest.rank ?? null,
      of: latest.of,
      countryValue: latest.countryValue ?? null,
      average: latest.average ?? null,
      flag: valueFlag(dataset, latest.flag),
      countryFlag: valueFlag(dataset, latest.countryFlag),
    });
  }
  return { dataset, rows };
}

export interface PlaceFileProfileInput {
  readonly file: PlaceArtifact;
  /** The datasets published at the place's level, in catalog order. */
  readonly datasets: readonly DatasetInfo[];
  readonly preferredPeriod?: (datasetId: string, indicatorId: string) => string | undefined;
}

/** The groups the file can give, in the datasets' order; the others are left out (see `placeFileGaps`). */
export function placeFileProfile(input: PlaceFileProfileInput): ProfileGroup[] {
  return input.datasets.flatMap((d) => placeFileGroup(input.file, d, input.preferredPeriod) ?? []);
}

/** The datasets the file cannot give: the caller loads their observations as it did without place files. */
export function placeFileGaps(input: PlaceFileProfileInput): DatasetInfo[] {
  return input.datasets.filter((d) => !placeFileGroup(input.file, d, input.preferredPeriod));
}

/**
 * One indicator's series for the place, as `flaggedSeries()` reads it from the observations; null when the file
 * cannot tell (the dataset is missing from it or of another version).
 */
export function placeFileSeries(
  file: PlaceArtifact,
  dataset: DatasetInfo,
  indicatorId: string,
): FlaggedPoint[] | null {
  const entry = placeFileDataset(file, dataset);
  if (entry === null) {
    return null;
  }
  const own = entry === 'none' ? undefined : entry.indicators.find((i) => i.id === indicatorId);
  if (entry === 'none' || !own) {
    return [];
  }
  return entry.periods.flatMap((period, i) => {
    const value = own.values[i];
    return value === null || value === undefined
      ? []
      : [{ period, value, flag: valueFlag(dataset, own.flags?.[i]) }];
  });
}

/**
 * Each place's series from its file (`placeFileSeries`), by place id; null when one of them has no file (null: the
 * catalog lists none for its level) or a file cannot tell, so the caller reads the dataset instead.
 */
export function placeFilesSeries(
  files: ReadonlyMap<string, PlaceArtifact | null>,
  placeIds: readonly string[],
  dataset: DatasetInfo,
  indicatorId: string,
): ReadonlyMap<string, FlaggedPoint[]> | null {
  const series = new Map<string, FlaggedPoint[]>();
  for (const id of placeIds) {
    const file = files.get(id);
    const points = file ? placeFileSeries(file, dataset, indicatorId) : null;
    if (!points) {
      return null;
    }
    series.set(id, points);
  }
  return series;
}
