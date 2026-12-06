import { ArtifactCredits } from './catalog';
import { GeoLevel } from './geography';

/**
 * Visualization-ready observations artifact (datasets/<id>/observations.json). A fifth column, `flag`, is present
 * only when some value carries a source status flag (ADR-0009, 2026-12-02 amendment); its meaning is in the
 * dataset's catalog `flags`. Older artifacts have four columns. Credits (sources, attributions, own licence such as
 * ODbL (ADR-0018), computed-value notes, disclaimer) are top-level members since the ADR-0025 amendment of 2026-12-04;
 * older files have only `licence`, or nothing.
 */
export interface ObservationsArtifact extends Partial<ArtifactCredits> {
  /** The contract's version (ADR-0063): 4; absent in files of contract 3, which the data source still reads. */
  readonly schemaVersion?: number;
  readonly datasetId: string;
  readonly version: string;
  readonly columns:
    | readonly ['indicator', 'geo', 'period', 'value']
    | readonly ['indicator', 'geo', 'period', 'value', 'flag'];
  readonly rows: readonly ObservationRow[];
}

/**
 * A dataset published in parts (ADR-0009, 2026-12-03 amendment): its observations file lists one file per year instead
 * of holding the rows. Each part is an observations artifact of that year's rows, without the dataset's version.
 */
export interface ObservationsManifest extends Partial<ArtifactCredits> {
  /** The contract's version (ADR-0063): 4; absent in files of contract 3, which the data source still reads. */
  readonly schemaVersion?: number;
  readonly datasetId: string;
  readonly version: string;
  readonly columns: ObservationsArtifact['columns'];
  readonly parts: readonly ObservationPart[];
  /** Indicator id → level → sorted periods with at least one value, so a view loads only the years it shows. */
  readonly coverage: Readonly<
    Record<string, Readonly<Partial<Record<GeoLevel, readonly string[]>>>>
  >;
  /**
   * Indicator id → year → sorted ids of the places whose last row is in that year, before the indicator's last year.
   * Every other place with a row has its last one in the indicator's last year. Indicators with none are left out.
   */
  readonly earlier: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
}

/**
 * One year's file of a dataset published per year (`datasets/<id>/years/<yyyy>.json`): that year's rows, without the
 * dataset's version, so a year whose rows did not change keeps its bytes (ADR-0009, 2026-12-03 amendment).
 */
export interface ObservationsYearPart extends Partial<ArtifactCredits> {
  /** The contract's version (ADR-0063): 4; absent in files of contract 3, which the data source still reads. */
  readonly schemaVersion?: number;
  readonly datasetId: string;
  /** Every period in the file starts with this four-digit year. */
  readonly year: string;
  readonly columns: ObservationsArtifact['columns'];
  readonly rows: readonly ObservationRow[];
}

export interface ObservationPart {
  /** Every period in the part starts with this four-digit year ("2024" holds "2024-Q1" and "2024-06"). */
  readonly year: string;
  readonly path: string;
  readonly observationCount: number;
  /** First 8 hex digits of the SHA-256 of the part's bytes. */
  readonly hash: string;
}

export type ObservationRow = readonly [
  indicator: string,
  geo: string,
  period: string,
  value: number,
  flag?: string | null,
];

export interface SeriesPoint {
  readonly period: string;
  readonly value: number;
}
