import { Provider } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { AppConfig, APP_CONFIG } from '../constants/app-config.constants';
import { LocatrixDataSource } from '../services/data-source.service';
import { BuildReport } from '../interfaces/build-report';
import { Catalog, DatasetInfo, OverlayCollection, OverlayInfo } from '../interfaces/catalog';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
} from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';

/** Test-only configuration for a fictional country, so tests never depend on the published Romanian data. */
export const TEST_CONFIG: AppConfig = {
  appName: 'Locatrix',
  dataBaseUrl: 'data',
  defaultCountry: 'XX',
  basemaps: [],
  countryContent: {
    levelPlurals: { nuts3: 'Regions' },
    dashboard: {
      kpis: [
        {
          ref: { datasetId: 'xx-population', indicatorId: 'population' },
          label: 'Population',
          icon: 'group',
          lag: 10,
        },
      ],
      rankings: [
        {
          ref: { datasetId: 'xx-income', indicatorId: 'income' },
          title: 'Highest income',
          mode: 'value',
        },
        {
          ref: { datasetId: 'xx-population', indicatorId: 'population' },
          title: 'Fastest population growth',
          mode: 'growth',
          lag: 10,
        },
      ],
    },
  },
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

export function testOverlay(overrides: Partial<OverlayInfo> = {}): OverlayInfo {
  return {
    id: 'xx-stations',
    title: 'Weather stations',
    description: 'Stations with their yearly climate.',
    category: 'environment',
    countryCode: 'XX',
    geometry: 'point',
    sourceIds: ['src'],
    period: '2025',
    featureCount: 2,
    status: 'published',
    version: '20260101-abcdef12',
    path: 'overlays/xx-stations/features.geojson',
    properties: [
      { id: 'kind', name: 'Station type', kind: 'text' },
      { id: 'meanTemp', name: 'Mean temperature', kind: 'number', unit: '°C', decimals: 1 },
      { id: 'since', name: 'Operating since', kind: 'date' },
      { id: 'url', name: 'Station page', kind: 'url' },
    ],
    style: {
      colorBy: 'kind',
      categories: [
        { value: 'synoptic', label: 'Synoptic' },
        { value: 'climate', label: 'Climate' },
      ],
    },
    provenance: {
      sourceUrls: [],
      retrievedAt: '2026-01-01T00:00:00Z',
      sourceUpdatedAt: null,
      geographyEdition: 'test',
      notes: ['Computed by the test from daily values.'],
    },
    ...overrides,
  };
}

export const TEST_OVERLAY_FEATURES: OverlayCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 's1',
      properties: {
        id: 's1',
        name: 'Hilltop',
        kind: 'synoptic',
        meanTemp: 9.84,
        since: '1961-01-01',
        url: 'https://example.org/s1',
      },
      geometry: { type: 'Point', coordinates: [0.2, 0.8] },
    },
    {
      type: 'Feature',
      id: 's2',
      properties: { id: 's2', name: 'Valley', kind: null, meanTemp: null, since: null, url: null },
      geometry: { type: 'Point', coordinates: [0.6, 0.3] },
    },
  ],
};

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

  boundaryBounds(_countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    return of({ level, bounds: {} });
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

  overlay(overlayId: string): Observable<OverlayCollection> {
    return this.catalogValue?.overlays?.some((o) => o.id === overlayId)
      ? of(TEST_OVERLAY_FEATURES)
      : throwError(() => new Error(`Unknown overlay ${overlayId}`));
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
