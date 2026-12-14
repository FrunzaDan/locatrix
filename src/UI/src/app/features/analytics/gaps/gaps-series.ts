import { DatasetInfo } from '../../../interfaces/catalog';
import {
  GapsSeriesArtifact,
  GapsSeriesFile,
  GapsSeriesIndex,
} from '../../../interfaces/gaps-series';
import { valueFlag } from '../../../shared/analytics/flags';
import { summarise } from '../../../shared/analytics/inequality';
import { GapsLeftOut, PeriodRow, PeriodValues } from './gaps-report';

/**
 * The Gaps tab's measures over time from the pipeline's file (wave F3, plan question 4): `gaps/<CC>/index.json` names,
 * per dataset published per year and level, a file of each ranked indicator's spread at every period, so the line over
 * time, the chips, the table, the notes and the CSV need not load every yearly file. A file is used only for the
 * catalog's dataset version and when it holds exactly the periods the tab lists; otherwise the tab loads every year as
 * before. Pure, no Angular.
 */

/** The index's file of a dataset at a level, for the dataset's version; null when it lists none. */
export function seriesFile(
  index: GapsSeriesIndex | null | undefined,
  dataset: Pick<DatasetInfo, 'id' | 'version'> | null | undefined,
  level: string | null,
): GapsSeriesFile | null {
  if (!index || !dataset || !level) {
    return null;
  }
  return (
    index.files.find(
      (f) =>
        f.datasetId === dataset.id && f.level === level && f.datasetVersion === dataset.version,
    ) ?? null
  );
}

/** One indicator's rows and the coverage gaps it left out, as the file gives them. */
export interface SeriesRows {
  readonly rows: readonly PeriodRow[];
  readonly gaps: GapsLeftOut;
}

/**
 * An indicator's rows from the file, for exactly `periods` (earliest first, as the tab lists them); null when the file
 * is of another dataset, version or level, lacks the indicator, or its periods differ.
 */
export function seriesRows(
  artifact: GapsSeriesArtifact | null | undefined,
  dataset: Pick<DatasetInfo, 'id' | 'version' | 'flags'> | null | undefined,
  indicatorId: string | null | undefined,
  level: string | null,
  periods: readonly string[],
): SeriesRows | null {
  if (
    !artifact ||
    !dataset ||
    artifact.datasetId !== dataset.id ||
    artifact.datasetVersion !== dataset.version ||
    artifact.level !== level ||
    periods.length === 0
  ) {
    return null;
  }
  const indicator = artifact.indicators.find((i) => i.indicatorId === indicatorId);
  if (
    !indicator ||
    indicator.periods.length !== periods.length ||
    indicator.periods.some((p, i) => p.period !== periods[i])
  ) {
    return null;
  }
  return {
    rows: indicator.periods.map(({ breakFlag, ...summary }) => {
      const flag = valueFlag(dataset, breakFlag);
      return {
        summary,
        seriesBreak: !!flag?.seriesBreak,
        breakFlag: flag?.seriesBreak ? flag : null,
      };
    }),
    gaps: {
      places: indicator.gapPlaces ?? 0,
      labels: [
        ...new Set(
          (indicator.gapFlags ?? []).map((c) => valueFlag(dataset, c)?.label).filter((l) => !!l),
        ),
      ].sort() as string[],
    },
  };
}

/** The rows the tab computes itself from every period's loaded values (no file, or weighted). */
export function loadedRows(periods: readonly PeriodValues[]): SeriesRows {
  const places = new Set(periods.flatMap((p) => [...p.gaps]));
  return {
    rows: periods.map((p) => ({
      summary: summarise(p.period, p.values),
      seriesBreak: p.seriesBreak,
      breakFlag: p.breakFlag,
    })),
    gaps: {
      places: places.size,
      labels: [...new Set(periods.flatMap((p) => p.gapLabels))].sort(),
    },
  };
}

/** The periods whose values the tab loads while it reads the file: the Lorenz curve's, and catching up's start and end. */
export function shownPeriods(
  period: string | null,
  catchUp: { readonly from: string | null; readonly end: string | null } | null,
): string[] {
  return [
    ...new Set([period, catchUp?.from ?? null, catchUp?.end ?? null].filter((p) => !!p)),
  ] as string[];
}
