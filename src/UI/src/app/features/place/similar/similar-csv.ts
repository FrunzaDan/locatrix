import { creditLines, credits, datasetCredit } from '../../../core/data/download-credits';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeoLevel } from '../../../interfaces/geography';
import { CsvValue } from '../../../shared/export/export';
import { PeerFigure } from './similar';

/** A place of the table: its position in the file's list and its names. */
export interface CsvPlace {
  readonly at: number;
  readonly id: string;
  readonly name: string;
  readonly parent: string;
}

export const SIMILAR_CSV_HEADER = [
  'order',
  'place_id',
  'place',
  'parent',
  'role',
  'figure',
  'dataset',
  'indicator',
  'from_period',
  'period',
  'value',
  'unit',
] as const;

/** One line per place and figure: the page's place first (order 0), then the similar ones, nearest first. */
export function similarCsvRows(
  places: readonly CsvPlace[],
  traits: readonly PeerFigure[],
  kept: ReadonlySet<string>,
  measures: readonly PeerFigure[],
): CsvValue[][] {
  const figures = [
    ...traits.map((f) => ({ f, role: kept.has(f.id) ? 'trait' : 'trait left out' })),
    ...measures.map((f) => ({ f, role: 'measure' })),
  ];
  return places.flatMap((p, order) =>
    figures.map(({ f, role }) => [
      order,
      p.id,
      p.name,
      p.parent,
      role,
      f.label,
      f.ref.datasetId,
      f.ref.indicatorId,
      f.series.fromPeriod ?? f.series.period,
      f.series.period,
      f.values[p.at] ?? null,
      f.indicator.unit,
    ]),
  );
}

/** What the file says under its table: how the places were found, what is a mean, then the credits of every dataset. */
export function similarCsvNotes(
  figures: readonly PeerFigure[],
  kept: readonly PeerFigure[],
  level: GeoLevel,
  catalog: CatalogStore,
  appName: string,
): string[] {
  const traits = kept.map((f) => f.label).join('; ');
  const means = figures.filter((f) => f.series.fromPeriod).map((f) => `${f.label} (${f.period})`);
  return [
    $localize`:Note in the CSV of the Similar places tab; APP is the app's name, TRAITS a list of labels@@similar.csv.how:The places were found by ${appName}:app:, nearest first, by where they stand among all places on these figures, each with the same weight: ${traits}:traits:. Order 0 is the place itself.`,
    ...(means.length > 0
      ? [
          $localize`:Note in the CSV of the Similar places tab; APP is the app's name, FIGURES a list of labels with their years@@similar.csv.means:Means of several years, computed by ${appName}:app:: ${means.join('; ')}:figures:.`,
        ]
      : []),
    ...creditLines(
      credits(
        figures.map((f) =>
          datasetCredit(f.dataset, catalog.sources(f.dataset.sourceIds), {
            appName,
            indicatorIds: [f.indicator.id],
            levels: [level],
            levelName: (l) => catalog.levelName(l),
          }),
        ),
        appName,
      ),
    ),
  ];
}
