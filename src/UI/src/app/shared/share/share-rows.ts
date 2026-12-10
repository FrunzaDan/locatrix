import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';

/** One published value of an indicator for the place; `flag` is the source's status flag, null when none. */
export interface SharePoint {
  readonly period: string;
  readonly value: number;
  readonly flag: string | null;
}

/** An indicator of a place's file joined to the catalog: its latest value and its series, oldest first. */
export interface ShareRow {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  readonly latest: PlaceLatest | undefined;
  readonly series: readonly SharePoint[];
}

/**
 * The rows of a place file (ADR-0037) in the catalog's order of datasets and indicators. A dataset or indicator the
 * catalog does not list has no name or unit to show and is left out; periods without a value are left out of the
 * series. Values are taken as the file publishes them. (A small reader of its own: `shared/` cannot import the place
 * page's `place-file.ts`, ADR-0062.)
 */
export function shareRows(
  file: Pick<PlaceArtifact, 'datasets'>,
  datasets: readonly DatasetInfo[],
): ShareRow[] {
  const entries = new Map(file.datasets.map((d) => [d.id, d] as const));
  return datasets.flatMap((dataset) => {
    const entry = entries.get(dataset.id);
    if (!entry) {
      return [];
    }
    const found = new Map(entry.indicators.map((i) => [i.id, i] as const));
    return dataset.indicators.flatMap((indicator) => {
      const values = found.get(indicator.id);
      if (!values) {
        return [];
      }
      const series = entry.periods.flatMap((period, i) => {
        const value = values.values[i];
        return value === null || value === undefined
          ? []
          : [{ period, value, flag: values.flags?.[i] ?? null }];
      });
      return [{ dataset, indicator, latest: values.latest, series }];
    });
  });
}
