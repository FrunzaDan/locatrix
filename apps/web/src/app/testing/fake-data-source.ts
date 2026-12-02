import { Provider } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { AppConfig, APP_CONFIG } from '../core/config/app-config';
import { LocatrixDataSource } from '../data-access/data-source';
import { BuildReport } from '../domain/models/build-report';
import { Catalog, DatasetInfo } from '../domain/models/catalog';
import { BoundaryCollection, GeographyArtifact } from '../domain/models/geography';
import { ObservationsArtifact } from '../domain/models/observations';

/** Test-only configuration for a fictional country, so tests never depend on the published Romanian data. */
export const TEST_CONFIG: AppConfig = {
  appName: 'Locatrix',
  dataBaseUrl: 'data',
  defaultCountry: 'XX',
  basemapStyleUrl: null,
  basemaps: [],
};

export function testDataset(overrides: Partial<DatasetInfo> = {}): DatasetInfo {
  return {
    id: 'xx-population',
    title: 'Population by region',
    description: 'Resident population on 1 January.',
    category: 'Demography',
    tags: ['population'],
    sourceIds: ['src'],
    countryCode: 'XX',
    geoLevels: ['country', 'nuts3'],
    temporalResolution: 'annual',
    updateFrequency: 'annual',
    periods: ['2023', '2024'],
    indicators: [
      {
        id: 'population',
        name: 'Population',
        description: '',
        unit: 'persons',
        aggregation: 'sum',
        decimals: 0,
        derivedLevels: [],
      },
    ],
    entityCount: 3,
    observationCount: 6,
    status: 'published',
    version: '20260101-abcdef12',
    observationsPath: 'datasets/xx-population/observations.json',
    provenance: {
      sourceUrls: [],
      retrievedAt: '2026-01-01T00:00:00Z',
      sourceUpdatedAt: null,
      geographyEdition: 'test',
      notes: [],
    },
    ...overrides,
  };
}

export function testCatalog(datasets: DatasetInfo[] = [testDataset()]): Catalog {
  return {
    schemaVersion: 1,
    generatedAt: '2026-01-01T00:00:00Z',
    countries: [
      {
        code: 'XX',
        name: 'Testland',
        geographyEdition: 'test',
        levels: [
          { id: 'country', name: 'Country', hasBoundaries: false },
          { id: 'nuts3', name: 'Region', hasBoundaries: true },
        ],
        entitiesPath: 'geo/XX/entities.json',
        boundaries: { nuts3: 'geo/XX/boundaries-nuts3.geojson' },
        boundarySources: { nuts3: 'src' },
        bbox: [0, 0, 1, 1],
      },
    ],
    sources: [
      {
        id: 'src',
        name: 'Test statistics',
        publisher: 'Test office',
        url: 'https://example.org',
        licence: {
          id: 'cc-by-4.0',
          name: 'CC BY 4.0',
          url: 'https://creativecommons.org/licenses/by/4.0/',
          commercialUse: 'allowed',
        },
        attribution: 'Source: Test office',
      },
    ],
    datasets,
  };
}

/** In-memory {@link LocatrixDataSource}; pass `catalog: null` to simulate a failed catalog request. */
export class FakeDataSource extends LocatrixDataSource {
  constructor(private readonly catalogValue: Catalog | null = testCatalog()) {
    super();
  }

  catalog(): Observable<Catalog> {
    return this.catalogValue
      ? of(this.catalogValue)
      : throwError(() => new Error('catalog unavailable'));
  }

  geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: {} },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX', codes: {} },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX', codes: {} },
      ],
    });
  }

  boundaries(): Observable<BoundaryCollection> {
    return of({ type: 'FeatureCollection', features: [] });
  }

  observations(datasetId: string): Observable<ObservationsArtifact> {
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows: [
        ['population', 'XX', '2024', 300],
        ['population', 'XX1', '2024', 100],
        ['population', 'XX2', '2024', 200],
      ],
    });
  }

  buildReport(): Observable<BuildReport> {
    return of({ generatedAt: '2026-01-01T00:00:00Z', steps: [] });
  }

  artifactUrl(relativePath: string): string {
    return `data/${relativePath}`;
  }
}

export function provideFakeData(catalog: Catalog | null = testCatalog()): Provider[] {
  return [
    { provide: APP_CONFIG, useValue: TEST_CONFIG },
    { provide: LocatrixDataSource, useValue: new FakeDataSource(catalog) },
  ];
}
