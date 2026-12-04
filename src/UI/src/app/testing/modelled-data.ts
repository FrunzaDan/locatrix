import { Observable, of } from 'rxjs';
import { Catalog, DatasetInfo } from '../interfaces/catalog';
import { ObservationRow, ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/**
 * Testland climate projections (ADR-0041): one dataset with two scenarios as two modelled indicators over
 * 2021-2050 and 2071-2100, beside the observed population dataset. Real data has no modelled indicator yet (wave 15),
 * so specs of the kind rules use this.
 */
export function modelledDataset(overrides: Partial<DatasetInfo> = {}): DatasetInfo {
  const base = testDataset().indicators[0];
  return testDataset({
    id: 'xx-climate',
    title: 'Hot days, projected',
    description: 'Days above 30 °C, projected by a climate model.',
    category: 'Climate',
    tags: ['climate'],
    periods: ['2021-2050', '2071-2100'],
    indicators: [
      {
        ...base,
        id: 'hot_days_rcp45',
        name: 'Hot days (RCP4.5)',
        unit: 'days',
        aggregation: 'none',
        decimals: 1,
        kind: 'modelled',
        scenario: 'RCP4.5',
      },
      {
        ...base,
        id: 'hot_days_rcp85',
        name: 'Hot days (RCP8.5)',
        unit: 'days',
        aggregation: 'none',
        decimals: 1,
        kind: 'modelled',
        scenario: 'RCP8.5',
      },
    ],
    observationsPath: 'datasets/xx-climate/observations.json',
    ...overrides,
  });
}

/** The observed population dataset and the modelled climate dataset. */
export function modelledCatalog(): Catalog {
  return testCatalog([testDataset(), modelledDataset()]);
}

/** Values: RCP8.5 one day above RCP4.5; 2071-2100 ten days above 2021-2050. */
export class ModelledDataSource extends FakeDataSource {
  constructor() {
    super(modelledCatalog());
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    if (datasetId !== 'xx-climate') {
      return super.observations(datasetId);
    }
    const rows: ObservationRow[] = [];
    for (const [indicator, add] of [
      ['hot_days_rcp45', 0],
      ['hot_days_rcp85', 1],
    ] as const) {
      for (const [period, base] of [
        ['2021-2050', 10],
        ['2071-2100', 20],
      ] as const) {
        rows.push(
          [indicator, 'XX', period, base + add + 1.5],
          [indicator, 'XX1', period, base + add],
          [indicator, 'XX2', period, base + add + 3],
        );
      }
    }
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }
}
