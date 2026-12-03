import { Observable, of } from 'rxjs';
import { GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, testCatalog, testDataset } from './fake-data-source';

/**
 * Testland mapped by levels other than Romania's: provinces (`nuts2`) and parishes (`lau`, "Parish (local)"), so specs
 * prove that no level id or level word is hard-coded in the app.
 */
export class ProvincesAndParishes extends FakeDataSource {
  constructor() {
    const base = testCatalog([testDataset({ geoLevels: ['country', 'nuts2', 'lau'] })]);
    const country = base.countries[0];
    super({
      ...base,
      countries: [
        {
          ...country,
          levels: [
            { id: 'country', name: 'Country', hasBoundaries: false },
            { id: 'nuts2', name: 'Province', hasBoundaries: true },
            { id: 'lau', name: 'Parish (local)', hasBoundaries: true },
          ],
          boundaries: {
            nuts2: 'geo/XX/boundaries-nuts2.geojson',
            lau: 'geo/XX/boundaries-lau.geojson',
          },
          boundarySources: { nuts2: 'src', lau: 'src' },
        },
      ],
    });
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: {} },
        { id: 'P1', countryCode, name: 'Upland', level: 'nuts2', parentId: 'XX', codes: {} },
        { id: 'P2', countryCode, name: 'Lowland', level: 'nuts2', parentId: 'XX', codes: {} },
        { id: 'X_1', countryCode, name: 'Ash', level: 'lau', parentId: 'P1', codes: {} },
        { id: 'X_2', countryCode, name: 'Elm', level: 'lau', parentId: 'P1', codes: {} },
        { id: 'X_3', countryCode, name: 'Ash', level: 'lau', parentId: 'P2', codes: {} },
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const years = ['2014', '2024'];
    const places: [string, number][] = [
      ['XX', 300],
      ['P1', 100],
      ['P2', 200],
      ['X_1', 40],
      ['X_2', 60],
      ['X_3', 200],
    ];
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: years.flatMap((y, i) =>
        places.map(([id, v]): ObservationsArtifact['rows'][number] => [
          'population',
          id,
          y,
          v + i * (id === 'P1' ? 50 : 10),
        ]),
      ),
    });
  }
}
