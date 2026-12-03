import { Observable, of } from 'rxjs';
import { Catalog } from '../interfaces/catalog';
import { GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/**
 * Testland data whose source flags some values (ADR-0009 amendment): North's 2024 value is provisional, the country
 * value is estimated, and South's carries a code the source did not describe.
 */
export function flaggedCatalog(): Catalog {
  const flags = [
    { code: 'e', label: 'estimated', count: 1 },
    { code: 'p', label: 'provisional', count: 1 },
    { code: 'x', count: 1 },
  ];
  // A second flagged dataset (same rows) for the bivariate map.
  return testCatalog([
    testDataset({ flags }),
    testDataset({ id: 'xx-households', title: 'Households by region', flags }),
  ]);
}

export class FlaggedDataSource extends FakeDataSource {
  constructor() {
    super(flaggedCatalog());
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX', '2024', 300, 'e'],
        ['population', 'XX1', '2024', 100, 'p'],
        ['population', 'XX2', '2024', 200, 'x'],
        ['population', 'XX1', '2023', 90, null],
      ],
    });
  }
}

/**
 * A Testland time series with a break: the source flags North's and South's 2023 values "b" (marked in the catalog as a
 * break in the time series) and the 2024 values "p".
 */
export function seriesBreakCatalog(): Catalog {
  return testCatalog([
    testDataset({
      periods: ['2022', '2023', '2024'],
      flags: [
        { code: 'b', label: 'break in time series', count: 2, seriesBreak: true },
        { code: 'p', label: 'provisional', count: 3 },
      ],
    }),
  ]);
}

export class SeriesBreakDataSource extends FakeDataSource {
  constructor() {
    super(seriesBreakCatalog());
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX', '2022', 290, null],
        ['population', 'XX', '2023', 295, null],
        ['population', 'XX', '2024', 300, 'p'],
        ['population', 'XX1', '2023', 95, 'b'],
        ['population', 'XX1', '2024', 100, 'p'],
        ['population', 'XX2', '2023', 190, 'b'],
        ['population', 'XX2', '2024', 200, 'p'],
      ],
    });
  }
}

/**
 * Testland with five regions where a volunteer-mapped count is 0 in South and West: the catalog flags those zeros as
 * coverage gaps ("none recorded in the volunteer map", ADR-0027). The code and label are fictional on purpose: the
 * app reacts to `coverageGap`, never to a code or a source.
 */
export function coverageGapCatalog(): Catalog {
  return testCatalog([
    testDataset({
      flags: [
        { code: 'gap', label: 'none recorded in the volunteer map', count: 2, coverageGap: true },
      ],
    }),
  ]);
}

export class CoverageGapDataSource extends FakeDataSource {
  constructor() {
    super(coverageGapCatalog());
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    const region = (id: string, name: string) => ({
      id,
      countryCode,
      name,
      level: 'nuts3' as const,
      parentId: 'XX',
      codes: {},
    });
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: {} },
        region('XX1', 'North'),
        region('XX2', 'South'),
        region('XX3', 'East'),
        region('XX4', 'West'),
        region('XX5', 'Centre'),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX', '2024', 9, null],
        ['population', 'XX1', '2024', 3, null],
        ['population', 'XX2', '2024', 0, 'gap'],
        ['population', 'XX3', '2024', 5, null],
        ['population', 'XX4', '2024', 0, 'gap'],
        ['population', 'XX5', '2024', 1, null],
      ],
    });
  }
}
