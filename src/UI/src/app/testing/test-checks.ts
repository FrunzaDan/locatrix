import { Observable, of, throwError } from 'rxjs';
import { Provider } from '@angular/core';
import { ChecksArtifact } from '../interfaces/checks';
import { LocatrixDataSource } from '../services/data-source.service';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/**
 * A `checks.json` for specs (ADR-0042): one finding in Testland's regions (XX1 North, XX2 South), the official count
 * against a second source with an added indicator, and a translation of its title.
 */
export const TEST_CHECKS: ChecksArtifact = {
  schemaVersion: 1,
  generatedAt: '2026-01-01T00:00:00Z',
  findings: [
    {
      id: 'xx-schools',
      countryCode: 'XX',
      title: 'Schools: the register and the map',
      description: 'The two sources differ here: scope and date.',
      level: 'nuts3',
      a: { datasetId: 'xx-population', indicatorId: 'population', period: '2024' },
      b: { datasetId: 'xx-map', indicatorId: 'schools', period: '2026', plus: ['kindergartens'] },
      summary: { totalA: 12, totalB: 9, placesWithBoth: 2, placesAgreeing: 0, pearsonR: 0.5 },
      tests: [
        { test: 'b-above-a', count: 1, places: [{ geoId: 'XX2', a: 0, b: 4 }] },
        { test: 'a-only', count: 0, places: [] },
        { test: 'b-only', count: 1, places: [{ geoId: 'XX2', a: 0, b: 4 }] },
      ],
    },
    {
      id: 'yy-other',
      countryCode: 'YY',
      title: 'Another country',
      description: 'Not shown in Testland.',
      level: 'nuts3',
      a: { datasetId: 'yy-a', indicatorId: 'a', period: '2024' },
      b: { datasetId: 'yy-b', indicatorId: 'b', period: '2024' },
      summary: { totalA: 0, totalB: 0, placesWithBoth: 0, placesAgreeing: 0 },
      tests: [],
    },
  ],
  texts: { ro: { 'Schools: the register and the map': 'Școli: registrul și harta' } },
};

/** The second side's dataset, with its two indicators. */
export function testMapDataset() {
  return testDataset({
    id: 'xx-map',
    title: 'Mapped schools',
    sourceIds: ['src'],
    indicators: [
      {
        id: 'schools',
        name: 'Schools mapped',
        description: '',
        unit: 'schools',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
      },
      {
        id: 'kindergartens',
        name: 'Kindergartens mapped',
        description: '',
        unit: 'kindergartens',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
      },
    ],
  });
}

/** The fake data source with {@link TEST_CHECKS} (or an error loading `checks.json`). */
export class ChecksDataSource extends FakeDataSource {
  constructor(private readonly checksValue: ChecksArtifact | null = TEST_CHECKS) {
    super(testCatalog([testDataset(), testMapDataset()]));
  }

  override checks(): Observable<ChecksArtifact> {
    return this.checksValue
      ? of(this.checksValue)
      : throwError(() => new Error('checks.json missing'));
  }
}

export function provideChecks(checks: ChecksArtifact | null = TEST_CHECKS): Provider {
  return { provide: LocatrixDataSource, useValue: new ChecksDataSource(checks) };
}
