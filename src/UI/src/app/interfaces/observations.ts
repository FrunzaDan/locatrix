/** Visualization-ready observations artifact (datasets/<id>/observations.json). */
export interface ObservationsArtifact {
  readonly datasetId: string;
  readonly version: string;
  readonly columns: readonly ['indicator', 'geo', 'period', 'value'];
  readonly rows: readonly ObservationRow[];
}

export type ObservationRow = readonly [
  indicator: string,
  geo: string,
  period: string,
  value: number,
];

export interface SeriesPoint {
  readonly period: string;
  readonly value: number;
}
