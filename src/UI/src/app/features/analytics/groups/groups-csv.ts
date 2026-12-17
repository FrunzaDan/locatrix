import { IndicatorOption } from '../../../core/stores/catalog-store.service';
import { formatPeriod } from '../../../core/i18n/format';
import { BandCell, SizeBanding } from '../../../shared/analytics/groups';
import { ViewedValues } from '../../../shared/analytics/value-view';
import { GroupRow } from './groups-grouping';
import { MatchView } from './groups-match-view';
import { overlapText } from './groups-texts';

/** What the CSV download is written from. */
export interface GroupsCsvInput {
  readonly levelNoun: string;
  readonly names: ReadonlyMap<string, string>;
  readonly rows: readonly GroupRow[];
  readonly values: ReadonlyMap<string, number>;
  readonly axis: { readonly label: string; readonly unit: string };
  /** The per-inhabitant values (their extra columns), when shown. */
  readonly viewed: ViewedValues | null;
  /** The population that sizes the places, when it is used. */
  readonly size: {
    readonly option: IndicatorOption;
    readonly period: string | undefined;
    readonly values: ReadonlyMap<string, number>;
    readonly banding: SizeBanding | null;
  } | null;
  /** The similar-places reading, when on: its columns are added to every place's row. */
  readonly match?: MatchView | null;
  /** The within-size-band table's rows. */
  readonly within: readonly {
    readonly label: string;
    readonly cells: readonly BandCell[];
  }[];
}

/** The header, rows and note lines of the CSV: the groups' summary, the within-band medians, then the caller's notes. */
export function groupsCsv(input: GroupsCsvInput): {
  header: string[];
  rows: (string | number | null)[][];
  summary: string[];
} {
  const { viewed, size, names, values } = input;
  const header = [
    'geo_id',
    input.levelNoun || 'name',
    'group',
    `${input.axis.label} [${input.axis.unit}]`,
    ...(viewed?.csvColumns.map((c) => c.header) ?? []),
    ...(size
      ? [
          `${size.option.indicator.name} (${formatPeriod(size.period)}) [${size.option.indicator.unit}]`,
          'size_band',
        ]
      : []),
    ...(input.match
      ? ['reference_similar_places', 'difference_from_similar_places', 'similar_places_n']
      : []),
  ];
  const rows = input.rows.flatMap((r) =>
    r.ids.map((id) => [
      id,
      names.get(id) ?? id,
      r.label,
      values.get(id) ?? null,
      ...(viewed?.csvColumns.map((c) => c.value(id)) ?? []),
      ...(size
        ? [
            size.values.get(id) ?? null,
            size.banding?.bandOf.has(id) ? size.banding.bandOf.get(id)! + 1 : null,
          ]
        : []),
      ...(input.match
        ? [
            input.match.result.places.get(id)?.reference ?? null,
            input.match.result.places.get(id)?.difference ?? null,
            input.match.result.places.get(id)?.references ?? null,
          ]
        : []),
    ]),
  );
  const groupLines = input.rows.map(
    (r) =>
      `${r.label}; n = ${r.stats.n}; median = ${r.stats.median}; q1 = ${r.stats.q1}; q3 = ${r.stats.q3}; ${overlapText(r.overlap)}`,
  );
  const withinLines = input.within.map(
    (r) =>
      `${r.label}: ${r.cells.map((c) => `band ${c.band + 1} n = ${c.n} median = ${c.median ?? ''}`).join('; ')}`,
  );
  const matchLines =
    input.match?.rows.map(
      (r) =>
        `${r.label}: similar places n = ${r.n}; median difference = ${r.median ?? ''}; above = ${r.aboveShare ?? ''}; higher in ${r.higherParents} of ${r.parents} parents`,
    ) ?? [];
  return { header, rows, summary: [...groupLines, ...withinLines, ...matchLines] };
}
