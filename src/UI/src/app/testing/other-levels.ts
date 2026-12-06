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
    // Another deployment's catalog that publishes no headline indicators: the dashboard uses its configured ones.
    const country = { ...base.countries[0], featured: undefined };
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
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        { id: 'P1', countryCode, name: 'Upland', level: 'nuts2', parentId: 'XX', codes: [] },
        { id: 'P2', countryCode, name: 'Lowland', level: 'nuts2', parentId: 'XX', codes: [] },
        { id: 'X_1', countryCode, name: 'Ash', level: 'lau', parentId: 'P1', codes: [] },
        { id: 'X_2', countryCode, name: 'Elm', level: 'lau', parentId: 'P1', codes: [] },
        { id: 'X_3', countryCode, name: 'Ash', level: 'lau', parentId: 'P2', codes: [] },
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

/**
 * Testland with a level above its drill-down pair (ADR-0035): areas (`nuts2`), provinces (`nuts3`) and parishes
 * (`lau`). `xx-population` is published by province and parish, `xx-area-income` by area only.
 */
export class AreasProvincesParishes extends FakeDataSource {
  constructor() {
    const base = testCatalog([
      testDataset({ geoLevels: ['country', 'nuts3', 'lau'] }),
      testDataset({
        id: 'xx-area-income',
        title: 'Income by area',
        geoLevels: ['country', 'nuts2'],
        indicators: [
          {
            ...testDataset().indicators[0],
            id: 'income',
            name: 'Income',
            unit: 'EUR',
            aggregation: 'none',
          },
        ],
        observationsPath: 'datasets/xx-area-income/observations.json',
      }),
    ]);
    const country = { ...base.countries[0], featured: undefined };
    super({
      ...base,
      countries: [
        {
          ...country,
          levels: [
            { id: 'country', name: 'Country', hasBoundaries: false },
            { id: 'nuts2', name: 'Area', hasBoundaries: true },
            { id: 'nuts3', name: 'Province', hasBoundaries: true },
            { id: 'lau', name: 'Parish (local)', hasBoundaries: true },
          ],
          boundaries: {
            nuts2: 'geo/XX/boundaries-nuts2.geojson',
            nuts3: 'geo/XX/boundaries-nuts3.geojson',
            lau: 'geo/XX/boundaries-lau.geojson',
          },
          boundarySources: { nuts2: 'src', nuts3: 'src', lau: 'src' },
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
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        { id: 'A1', countryCode, name: 'Eastern area', level: 'nuts2', parentId: 'XX', codes: [] },
        { id: 'A2', countryCode, name: 'Western area', level: 'nuts2', parentId: 'XX', codes: [] },
        { id: 'P1', countryCode, name: 'Upland', level: 'nuts3', parentId: 'XX', codes: [] },
        { id: 'P2', countryCode, name: 'Lowland', level: 'nuts3', parentId: 'XX', codes: [] },
        { id: 'P3', countryCode, name: 'Midland', level: 'nuts3', parentId: 'XX', codes: [] },
        { id: 'X_1', countryCode, name: 'Ash', level: 'lau', parentId: 'P1', codes: [] },
        { id: 'X_2', countryCode, name: 'Elm', level: 'lau', parentId: 'P1', codes: [] },
        { id: 'X_3', countryCode, name: 'Oak', level: 'lau', parentId: 'P2', codes: [] },
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: [string, number][] =
      datasetId === 'xx-area-income'
        ? [
            ['XX', 900],
            ['A1', 800],
            ['A2', 1000],
          ]
        : [
            ['XX', 300],
            ['P1', 100],
            ['P2', 150],
            ['P3', 50],
            ['X_1', 40],
            ['X_2', 60],
            ['X_3', 150],
          ];
    const indicator = datasetId === 'xx-area-income' ? 'income' : 'population';
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: ['2023', '2024'].flatMap((y, i) =>
        rows.map(([id, v]): ObservationsArtifact['rows'][number] => [indicator, id, y, v + i * 10]),
      ),
    });
  }
}
