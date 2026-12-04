import { Observable, of, throwError } from 'rxjs';
import {
  ObservationPart,
  ObservationRow,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/** Rows of the fictional dataset published per year: North has no value in 2024. */
const ROWS: Readonly<Record<string, readonly ObservationRow[]>> = {
  '2022': [
    ['population', 'XX', '2022', 280],
    ['population', 'XX1', '2022', 90],
    ['population', 'XX2', '2022', 190],
  ],
  '2023': [
    ['population', 'XX', '2023', 290],
    ['population', 'XX1', '2023', 95],
    ['population', 'XX2', '2023', 195],
  ],
  '2024': [
    ['population', 'XX', '2024', 300],
    ['population', 'XX2', '2024', 200],
  ],
};

export const PER_YEAR_MANIFEST: ObservationsManifest = {
  datasetId: 'xx-population',
  version: 'test',
  columns: ['indicator', 'geo', 'period', 'value'],
  parts: Object.entries(ROWS).map(([year, rows]) => ({
    year,
    path: `datasets/xx-population/years/${year}.json`,
    observationCount: rows.length,
    hash: year,
  })),
  coverage: {
    population: { country: ['2022', '2023', '2024'], nuts3: ['2022', '2023', '2024'] },
  },
  earlier: { population: { '2023': ['XX1'] } },
};

/** A data source whose dataset is published per year (ADR-0009, 2026-12-03 amendment); it counts the years fetched. */
export class PerYearDataSource extends FakeDataSource {
  readonly fetchedYears: string[] = [];

  constructor() {
    super(testCatalog([testDataset({ periods: ['2022', '2023', '2024'] })]));
  }

  override observationsFile(): Observable<ObservationsArtifact | ObservationsManifest> {
    return of(PER_YEAR_MANIFEST);
  }

  override observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    const rows = ROWS[part.year];
    if (!rows) {
      return throwError(() => new Error(`No file for ${part.year}`));
    }
    this.fetchedYears.push(part.year);
    return of({ datasetId: manifest.datasetId, year: part.year, columns: manifest.columns, rows });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    this.fetchedYears.push(...Object.keys(ROWS));
    return of({
      datasetId,
      version: 'test',
      columns: PER_YEAR_MANIFEST.columns,
      rows: Object.values(ROWS).flat(),
    });
  }
}
