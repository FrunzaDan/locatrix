import { DatasetInfo } from '../../../interfaces/catalog';
import {
  GapsSeriesArtifact,
  GapsSeriesFile,
  GapsSeriesIndex,
} from '../../../interfaces/gaps-series';
import { valueFlag } from '../../../shared/analytics/flags';
import { summarise } from '../../../shared/analytics/inequality';
import { GapsLeftOut, PeriodRow, PeriodValues } from './gaps-report';
import { PeriodWeighting, WeightSource } from './gaps-weights';

/**
 * The Gaps tab's measures over time from the pipeline's file (wave F3, plan question 4): `gaps/<CC>/index.json` names,
 * per dataset published per year and level, a file of each ranked indicator's spread at every period, so the line over
 * time, the chips, the table, the notes and the CSV need not load every yearly file. A file is used only for the
 * catalog's dataset version and when it holds exactly the periods the tab lists; otherwise the tab loads every year as
 * before. Weighted by population, the file's weighted measures are used only when every period names the population,
 * version and period the tab picks itself (`weightSources`); otherwise the weighted view loads every year. Pure, no
 * Angular.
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

/** The weighted measures of every period from the file, and the places left out for want of a population (counted once). */
export interface SeriesWeighting {
  readonly periods: readonly PeriodWeighting[];
  readonly withoutWeight: number;
}

/**
 * An indicator's weighted measures from the file, for exactly `periods`: null unless the file is the catalog's dataset
 * version at the level with those periods (as {@link seriesRows}) and each period is weighted by the population the tab
 * picks (`sources`: same dataset, version, indicator and period) or, where the tab finds none, by none. A period without a
 * population counts every place with a value as left out, as `periodWeighting` does.
 */
export function seriesWeighting(
  artifact: GapsSeriesArtifact | null | undefined,
  dataset: Pick<DatasetInfo, 'id' | 'version' | 'flags'> | null | undefined,
  indicatorId: string | null | undefined,
  level: string | null,
  periods: readonly string[],
  sources: ReadonlyMap<string, WeightSource>,
): SeriesWeighting | null {
  if (!seriesRows(artifact, dataset, indicatorId, level, periods)) {
    return null;
  }
  const indicator = artifact!.indicators.find((i) => i.indicatorId === indicatorId)!;
  if (indicator.withoutWeight === undefined) {
    return null;
  }
  const weightings: PeriodWeighting[] = [];
  for (const p of indicator.periods) {
    const source = sources.get(p.period);
    const w = p.weighted;
    if (!source || !w) {
      if (source || w) {
        return null;
      }
      weightings.push({
        period: p.period,
        hasPopulation: false,
        n: 0,
        withoutWeight: p.n,
        mean: null,
        cv: null,
        gini: null,
      });
      continue;
    }
    const population = artifact!.populations?.[w.population];
    if (
      !population ||
      population.datasetId !== source.population.dataset.id ||
      population.datasetVersion !== source.population.dataset.version ||
      population.indicatorId !== source.population.indicator.id ||
      w.populationPeriod !== source.period
    ) {
      return null;
    }
    weightings.push({
      period: p.period,
      hasPopulation: true,
      n: w.n,
      withoutWeight: w.withoutWeight,
      mean: w.mean ?? null,
      cv: w.cv ?? null,
      gini: w.gini ?? null,
    });
  }
  return { periods: weightings, withoutWeight: indicator.withoutWeight };
}
