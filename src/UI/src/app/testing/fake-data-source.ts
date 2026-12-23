import { Provider } from '@angular/core';
import { map, Observable, of, throwError } from 'rxjs';
import { AppConfig, APP_CONFIG } from '../core/config/app-config.constants';
import { LocatrixDataSource } from '../core/data/data-source.service';
import { BuildFreshness, BuildReport, BuildStepIssues } from '../interfaces/build-report';
import {
  Catalog,
  CatalogDetails,
  DatasetInfo,
  FeaturedIndicators,
  IndicatorDescriptions,
  OverlayCollection,
  OverlayInfo,
} from '../interfaces/catalog';
import { Changelog } from '../interfaces/changelog';
import { ContentExamplesArtifact, CountryContentArtifact } from '../interfaces/content';
import { CorrelationTemplate, GroupsTemplate } from '../core/config/country-content.constants';
import { ChecksArtifact } from '../interfaces/checks';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
} from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { PlaceArtifact, WholePlace } from '../interfaces/place';
import { RepresentationArtifact } from '../interfaces/representation';
import { TEST_REPRESENTATION } from './test-representation';
import { TimetableArtifact, TimetableTracks } from '../interfaces/timetable';
import { TEST_TIMETABLE, TEST_TRACKS } from './test-timetable';
import { TransitFeed, TransitIndexArtifact } from '../interfaces/transit';
import { TEST_TRANSIT_FEED, TEST_TRANSIT_INDEX } from './test-transit';
import { KnowledgeArtifact } from '../interfaces/knowledge';
import { SearchIndexArtifact } from '../interfaces/search-index';
import { TEST_SEARCH_INDEX } from './test-search-index';
import { testPlaceContents, testPlaceFile } from './place-fixture';
import { wholePlace } from '../core/data/place-parts';

/** Test-only configuration for a fictional country, so tests never depend on the published Romanian data. */
export const TEST_CONFIG: AppConfig = {
  appName: 'Clar',
  dataBaseUrl: 'data',
  defaultCountry: 'XX',
  basemaps: [],
};

/** Test-only content of the fictional country (`content/XX.json`, ADR-0063), English texts only. */
export const TEST_CONTENT: CountryContentArtifact = {
  schemaVersion: 5,
  version: '20260101-abcdef12',
  countryCode: 'XX',
  levelPlurals: { nuts3: { en: 'Regions' } },
  kpis: [
    {
      ref: { datasetId: 'xx-population', indicatorId: 'population' },
      label: { en: 'Population' },
      icon: 'group',
      lag: 10,
    },
  ],
  rankings: [
    {
      ref: { datasetId: 'xx-income', indicatorId: 'income' },
      title: { en: 'Highest income' },
      mode: 'value',
    },
    {
      ref: { datasetId: 'xx-population', indicatorId: 'population' },
      title: { en: 'Fastest population growth' },
      mode: 'growth',
      lag: 10,
    },
  ],
  examples: { en: 'content/XX.examples.en.json' },
};

/** Test-only example questions of the fictional country in English (`content/XX.examples.en.json`, ADR-0065). */
export const TEST_EXAMPLES: ContentExamplesArtifact = {
  schemaVersion: 5,
  version: '20260101-abcdef12',
  countryCode: 'XX',
  language: 'en',
  correlations: [
    {
      id: 'doctors-and-people',
      title: 'Doctors where people live',
      question: 'Do towns with more people have more doctors?',
      x: { ref: { datasetId: 'xx-population', indicatorId: 'population' }, period: '2023' },
      y: { ref: { datasetId: 'xx-doctors', indicatorId: 'doctors' }, period: '2024' },
      level: 'lau',
      lookFor: 'The towns far from the line.',
      caveats: ['Doctors are counted where they work.'],
    },
    // Three indicators: offered on the 3D tab only.
    {
      id: 'doctors-people-and-gdp',
      title: 'Doctors, people and GDP',
      question: 'Does GDP explain why populous regions have more doctors?',
      x: { ref: { datasetId: 'xx-population', indicatorId: 'population' }, period: '2023' },
      y: { ref: { datasetId: 'xx-doctors', indicatorId: 'doctors' }, period: '2024' },
      z: { ref: { datasetId: 'xx-gdp', indicatorId: 'gdp' }, period: '2023' },
      level: 'nuts3',
      lookFor: 'The partial correlation.',
    },
    // Its dataset is not in any test catalog: never shown.
    {
      id: 'unpublished',
      title: 'Rain and roads',
      question: 'Does rain wear the roads?',
      x: { ref: { datasetId: 'xx-rain', indicatorId: 'rain' }, period: '2024' },
      y: { ref: { datasetId: 'xx-population', indicatorId: 'population' }, period: '2024' },
      level: 'nuts3',
      lookFor: 'Nothing.',
    },
  ],
  groups: [],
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
      retrievedAt: '2026-01-01T00:00:00Z',
      sourceUpdatedAt: null,
      geographyEdition: 'test',
    },
    ...overrides,
  };
}

/** Test-only headline indicators as a catalog of contract 3 carries them (`countries[].featured`), like {@link TEST_CONTENT}'s. */
export const TEST_FEATURED: FeaturedIndicators = {
  kpis: [{ datasetId: 'xx-population', indicatorId: 'population', label: 'Population', lag: 10 }],
  rankings: [
    { datasetId: 'xx-income', indicatorId: 'income', title: 'Highest income', mode: 'value' },
    {
      datasetId: 'xx-population',
      indicatorId: 'population',
      title: 'Fastest population growth',
      mode: 'growth',
      lag: 10,
    },
  ],
};

/**
 * A catalog as contract 3 published it (the pinned bundle, ADR-0065): its headline indicators in the catalog
 * (`featured`, default {@link TEST_FEATURED}) and no content file. Pair it with `withContent(source, null)`.
 */
export function contract3Catalog(
  catalog: Catalog = testCatalog(),
  featured: FeaturedIndicators = TEST_FEATURED,
): Catalog {
  return {
    ...catalog,
    schemaVersion: 5,
    // No content file: `content` absent.
    countries: catalog.countries.map((country) => ({ ...country, content: undefined, featured })),
  };
}

export function testCatalog(datasets: DatasetInfo[] = [testDataset()]): Catalog {
  return {
    schemaVersion: 5,
    generatedAt: '2026-01-01T00:00:00Z',
    countries: [
      {
        code: 'XX',
        name: 'Testland',
        geographyEdition: 'test',
        levels: [
          { id: 'country', name: 'Country', hasBoundaries: false },
          {
            id: 'nuts3',
            name: 'Region',
            hasBoundaries: true,
            plural: 'Regions',
            counts: {
              en: { one: '{n} region', other: '{n} regions' },
              ro: { one: '{n} regiune', few: '{n} regiuni', other: '{n} de regiuni' },
            },
          },
        ],
        entitiesPath: 'geo/XX/entities.json',
        boundaries: { nuts3: 'geo/XX/boundaries-nuts3.geojson' },
        boundarySources: { nuts3: 'src' },
        bbox: [0, 0, 1, 1],
        content: 'content/XX.json',
      },
    ],
    categories: [{ id: 'environment', name: 'Environment' }],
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
      retrievedAt: '2026-01-01T00:00:00Z',
      sourceUpdatedAt: null,
      geographyEdition: 'test',
    },
    ...overrides,
  };
}

/** The notes of the test entries by id: what `catalog-details.json` holds (ADR-0044). */
export const TEST_NOTES: Readonly<Record<string, readonly string[]>> = {
  'xx-stations': ['Computed by the test from daily values.'],
};

/** The indicators' descriptions of the test datasets by `<dataset>/<indicator>` (ADR-0044, 2026-12-04 amendment). */
export const TEST_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'xx-population/population': 'Residents on 1 January.',
  'xx-climate/hot_days_rcp45':
    'Days above 30 °C a year under RCP4.5, projected by a climate model.',
  'xx-climate/hot_days_rcp85':
    'Days above 30 °C a year under RCP8.5, projected by a climate model.',
};

/**
 * The details of a test catalog (ADR-0044): an entry per dataset and overlay, notes from `notes`, no source URLs, each
 * dataset's indicators with their description from `descriptions` (empty without one).
 */
export function testDetails(
  catalog: Catalog = testCatalog(),
  notes: Readonly<Record<string, readonly string[]>> = TEST_NOTES,
  sourceUrls: Readonly<Record<string, readonly string[]>> = {},
  descriptions: Readonly<Record<string, string>> = TEST_DESCRIPTIONS,
): CatalogDetails {
  const entry = (id: string) => ({ id, sourceUrls: sourceUrls[id] ?? [], notes: notes[id] ?? [] });
  return {
    schemaVersion: catalog.schemaVersion,
    generatedAt: catalog.generatedAt,
    datasets: catalog.datasets.map((d) => ({
      ...entry(d.id),
      indicators: d.indicators.map((i) => ({
        id: i.id,
        description: descriptions[`${d.id}/${i.id}`] ?? '',
      })),
    })),
    overlays: (catalog.overlays ?? []).map((o) => entry(o.id)),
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

/** A small changelog of the test catalog: the dataset got a new version, the overlay was added (seeded). */
export const TEST_CHANGELOG: Changelog = {
  schemaVersion: 5,
  entries: [
    {
      date: '2026-01-01',
      kind: 'dataset',
      id: 'xx-population',
      change: 'changed',
      version: '20260101-abcdef12',
      previousVersion: '20251201-01234567',
      observationCount: 3,
      previousObservationCount: 2,
    },
    {
      date: '2026-01-01',
      kind: 'overlay',
      id: 'xx-stations',
      change: 'added',
      version: '20260101-abcdef12',
      featureCount: 2,
      seeded: true,
    },
  ],
};

/**
 * In-memory {@link LocatrixDataSource}; pass `catalog: null` to simulate a failed catalog request, `details: null` a
 * failed details request. The details default to {@link testDetails} of the catalog.
 */
export class FakeDataSource extends LocatrixDataSource {
  constructor(
    private readonly catalogValue: Catalog | null = testCatalog(),
    private readonly detailsValue?: CatalogDetails | null,
  ) {
    super();
  }

  catalog(): Observable<Catalog> {
    return this.catalogValue
      ? of(this.catalogValue)
      : throwError(() => new Error('catalog unavailable'));
  }

  catalogDetails(): Observable<CatalogDetails> {
    return this.catalogValue && this.detailsValue !== null
      ? of(this.detailsValue ?? testDetails(this.catalogValue))
      : throwError(() => new Error('catalog details unavailable'));
  }

  /** The descriptions of the details' dataset entry (none for a dataset they lack); fails with the details. */
  descriptions(datasetId: string): Observable<IndicatorDescriptions> {
    return this.catalogDetails().pipe(
      map((details) =>
        Object.fromEntries(
          (details.datasets.find((d) => d.id === datasetId)?.indicators ?? []).map((i) => [
            i.id,
            i.description,
          ]),
        ),
      ),
    );
  }

  geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        { id: 'XX1', countryCode, name: 'North', level: 'nuts3', parentId: 'XX' },
        { id: 'XX2', countryCode, name: 'South', level: 'nuts3', parentId: 'XX' },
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

  /** The place files of `testing/place-fixture.ts` (XX, XX1, XX2); any other place or level fails like a missing file. */
  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    const file = testPlaceFile(placeId);
    return file && file.level === level && file.countryCode === countryCode
      ? of(file)
      : throwError(() => new Error(`No place file ${countryCode}/${level}/${placeId}`));
  }

  override wholePlace(file: PlaceArtifact): Observable<WholePlace> {
    return of(wholePlace(file, testPlaceContents()));
  }

  overlay(overlayId: string): Observable<OverlayCollection> {
    return this.catalogValue?.overlays?.some((o) => o.id === overlayId)
      ? of(TEST_OVERLAY_FEATURES)
      : throwError(() => new Error(`Unknown overlay ${overlayId}`));
  }

  /** The build report: an empty one unless a test sets its own. */
  reportValue: BuildReport = { generatedAt: '2026-01-01T00:00:00Z', steps: [] };
  /** The issues files of the build report's steps, by URL as asked (`issuesFile` with the build's query). */
  stepIssuesValue: Readonly<Record<string, BuildStepIssues>> = {};
  /** The URLs of the issues files asked for, in order. */
  readonly stepIssuesAsked: string[] = [];

  buildReport(): Observable<BuildReport> {
    return of(this.reportValue);
  }

  /** When the steps' sources were last checked: never, unless a test sets it. */
  freshnessValue: BuildFreshness = { schemaVersion: 5, checkedAt: {} };

  freshness(): Observable<BuildFreshness> {
    return of(this.freshnessValue);
  }

  buildStepIssues(url: string): Observable<BuildStepIssues> {
    this.stepIssuesAsked.push(url);
    const file = this.stepIssuesValue[url];
    return file ? of(file) : throwError(() => new Error(`No issues file ${url}`));
  }

  changelog(): Observable<Changelog> {
    return of(TEST_CHANGELOG);
  }

  override checks(): Observable<ChecksArtifact> {
    return of({ schemaVersion: 5, generatedAt: '2026-01-01T00:00:00Z', findings: [] });
  }

  override representation(countryCode: string): Observable<RepresentationArtifact> {
    return countryCode === TEST_REPRESENTATION.countryCode
      ? of(TEST_REPRESENTATION)
      : throwError(() => new Error(`No representation for `));
  }

  override timetable(countryCode: string): Observable<TimetableArtifact> {
    return countryCode === TEST_TIMETABLE.countryCode
      ? of(TEST_TIMETABLE)
      : throwError(() => new Error(`No timetable for ${countryCode}`));
  }

  override timetableTracks(): Observable<TimetableTracks> {
    return of(TEST_TRACKS);
  }

  override transitIndex(countryCode: string): Observable<TransitIndexArtifact> {
    return countryCode === TEST_TRANSIT_INDEX.countryCode
      ? of(TEST_TRANSIT_INDEX)
      : throwError(() => new Error(`No city transit for ${countryCode}`));
  }

  override transitFeed(path: string): Observable<TransitFeed> {
    return path === TEST_TRANSIT_INDEX.feeds[0].path
      ? of(TEST_TRANSIT_FEED)
      : throwError(() => new Error(`No city transit file ${path}`));
  }

  /** The test search index (ADR-0075) for Testland; the app asks only when the catalog's country names one. */
  override searchIndex(countryCode: string): Observable<SearchIndexArtifact> {
    return countryCode === TEST_SEARCH_INDEX.countryCode
      ? of(TEST_SEARCH_INDEX)
      : throwError(() => new Error(`No search index for ${countryCode}`));
  }

  /** The knowledge (ADR-0100) a test publishes; null: none, as in a catalog built before it. */
  knowledgeValue: KnowledgeArtifact | null = null;

  override knowledge(countryCode: string): Observable<KnowledgeArtifact> {
    return this.knowledgeValue && countryCode === this.knowledgeValue.countryCode
      ? of(this.knowledgeValue)
      : throwError(() => new Error(`No knowledge for ${countryCode}`));
  }

  /**
   * The country content (ADR-0063): {@link TEST_CONTENT} unless a test sets its own (null: none published, the pages
   * then use the catalog's words and headline indicators).
   */
  contentValue: CountryContentArtifact | null = TEST_CONTENT;
  /** The example questions: {@link TEST_EXAMPLES} unless a test sets its own (null: none published). */
  examplesValue: ContentExamplesArtifact | null = TEST_EXAMPLES;

  override content(countryCode: string): Observable<CountryContentArtifact> {
    return this.contentValue && countryCode === this.contentValue.countryCode
      ? of(this.contentValue)
      : throwError(() => new Error(`No content for ${countryCode}`));
  }

  /** The languages the example files were asked in, in order. */
  readonly examplesLanguages: string[] = [];

  override contentExamples(
    countryCode: string,
    language: string,
  ): Observable<ContentExamplesArtifact> {
    this.examplesLanguages.push(language);
    return this.examplesValue && countryCode === this.examplesValue.countryCode
      ? of(this.examplesValue)
      : throwError(() => new Error(`No example questions for ${countryCode}`));
  }

  artifactUrl(relativePath: string): string {
    return `data/${relativePath}`;
  }
}

export function provideFakeData(
  catalog: Catalog | null = testCatalog(),
  details?: CatalogDetails | null,
): Provider[] {
  return [
    { provide: APP_CONFIG, useValue: TEST_CONFIG },
    { provide: LocatrixDataSource, useValue: new FakeDataSource(catalog, details) },
  ];
}

/** A fake data source whose country content is `content` (merged over {@link TEST_CONTENT}) and examples `examples`. */
export function withContent(
  source: FakeDataSource,
  content: Partial<CountryContentArtifact> | null,
  examples?: Partial<ContentExamplesArtifact> | null,
): FakeDataSource {
  source.contentValue = content === null ? null : { ...TEST_CONTENT, ...content };
  if (examples !== undefined) {
    source.examplesValue = examples === null ? null : { ...TEST_EXAMPLES, ...examples };
  }
  return source;
}

/** The published form (one language's file, ADR-0065) of app-shaped examples, for a test that writes its examples as the pages read them. */
export function publishedExamples(examples: {
  readonly correlations?: readonly CorrelationTemplate[];
  readonly groups?: readonly GroupsTemplate[];
}): Partial<ContentExamplesArtifact> {
  return {
    correlations: examples.correlations ?? [],
    groups: (examples.groups ?? []).map(({ by, ...rest }) =>
      typeof by === 'string'
        ? { ...rest, by }
        : { ...rest, by: 'indicator' as const, byIndicator: by },
    ),
  };
}
