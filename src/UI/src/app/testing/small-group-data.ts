import { Observable, of } from 'rxjs';
import { ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/** Testland where North was a small group (ADR-0103) in 2022 only: a change that starts there is never ranked. */
export class SmallGroupAtStart extends FakeDataSource {
  constructor() {
    super(
      testCatalog([
        testDataset({
          periods: ['2022', '2023', '2024'],
          flags: [{ code: 's', label: 'small group', count: 1, smallGroup: true }],
        }),
      ]),
    );
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX1', '2022', 80, 's'],
        ['population', 'XX2', '2022', 170, null],
        ['population', 'XX1', '2023', 95, null],
        ['population', 'XX2', '2023', 185, null],
        ['population', 'XX1', '2024', 100, null],
        ['population', 'XX2', '2024', 200, null],
      ],
    });
  }
}
