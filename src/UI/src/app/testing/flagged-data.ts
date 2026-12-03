import { Observable, of } from 'rxjs';
import { Catalog } from '../interfaces/catalog';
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
