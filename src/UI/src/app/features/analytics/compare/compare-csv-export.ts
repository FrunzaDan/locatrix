import { IndicatorOption, SourceInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { creditLines, credits, datasetCredit } from '../../../core/data/download-credits';
import { downloadCsv, slug } from '../../../shared/export/export';
import { ValueFlag } from '../../../shared/analytics/flags';
import { rankOrder } from '../../../shared/analytics/insights';
import { RankPoint } from '../../../shared/analytics/rank-history';
import { LineSeries } from '../../../shared/charts/line-chart/line-chart.component';
import { RankSeries } from '../../../shared/charts/rank-chart/rank-chart.component';
import { rankDirection } from '../../../shared/indicators/indicator-traits';

/** What the notes under a compared table (and its CSV) are made of. */
export interface CompareCsvNotes {
  readonly option: IndicatorOption;
  readonly appName: string;
  /** Levels of the compared places, for the licence credits. */
  readonly levels: readonly GeoLevel[];
  readonly levelName: (level: GeoLevel) => string;
  readonly sources: readonly SourceInfo[];
  /** The sensitivity note and money basis of the values. */
  readonly traitNotes: readonly string[];
}

/** Sources, licences (the dataset's own one included, e.g. ODbL) and computed values of the places compared. */
export function compareCsvNotes(n: CompareCsvNotes): string[] {
  const { option: o, appName } = n;
  return [
    `${o.dataset.title}; ${o.indicator.name} (${o.indicator.unit})`,
    ...n.traitNotes,
    ...creditLines(
      credits(
        [
          datasetCredit(o.dataset, n.sources, {
            appName,
            indicatorIds: [o.indicator.id],
            levels: n.levels,
            levelName: n.levelName,
          }),
        ],
        appName,
      ),
    ),
  ];
}

/** The rank table as a CSV: per place its rank, the places ranked and the published value, per period. */
export function exportRanksCsv(
  o: IndicatorOption,
  series: readonly RankSeries[],
  periods: readonly string[],
  rankPoint: (id: string, period: string) => RankPoint | undefined,
  notes: readonly string[],
): void {
  const rows = periods.map((p) => [
    p,
    ...series.flatMap((s) => {
      const point = rankPoint(s.id, p);
      return [point?.rank ?? null, point?.of ?? null, point?.value ?? null];
    }),
  ]);
  const meaning = rankOrder(rankDirection(o.indicator));
  downloadCsv(
    `${slug(o.indicator.id)}-ranks.csv`,
    [
      'period',
      ...series.flatMap((s) => [
        `${s.name} (${s.id}) rank`,
        `${s.name} (${s.id}) places ranked`,
        `${s.name} (${s.id}) value`,
      ]),
    ],
    rows,
    [
      ...notes,
      `Rank 1 = ${meaning}; places with the same value share the better rank; places whose value is a coverage gap are not ranked; each place is ranked among the places of its level that have a value in the period.`,
    ],
  );
}

/** The comparison table as a CSV: one value column per place, and a flag column after it when any value is flagged. */
export function exportComparisonCsv(
  o: IndicatorOption,
  series: readonly LineSeries[],
  periods: readonly string[],
  values: ReadonlyMap<string, ReadonlyMap<string, number>>,
  flags: ReadonlyMap<string, ReadonlyMap<string, ValueFlag>>,
  notes: readonly string[],
): void {
  const flagged = [...flags.values()].some((m) => m.size > 0);
  const rows = periods.map((p) => [
    p,
    ...series.flatMap((s) => {
      const value = values.get(s.id)?.get(p) ?? null;
      return flagged ? [value, flags.get(s.id)?.get(p)?.label ?? null] : [value];
    }),
  ]);
  downloadCsv(
    `${slug(o.indicator.id)}-comparison.csv`,
    [
      'period',
      ...series.flatMap((s) =>
        flagged ? [`${s.name} (${s.id})`, `${s.name} (${s.id}) flag`] : [`${s.name} (${s.id})`],
      ),
    ],
    rows,
    notes,
  );
}
