import { Provider } from '@angular/core';
import { Observable, of } from 'rxjs';
import { APP_CONFIG } from '../core/config/app-config.constants';
import { LocatrixDataSource } from '../core/data/data-source.service';
import { DatasetInfo, IndicatorDefinition } from '../interfaces/catalog';
import { ContentView, DistancesExample } from '../interfaces/content';
import { GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import {
  FakeDataSource,
  TEST_CONFIG,
  testCatalog,
  testDataset,
  withContent,
} from './fake-data-source';

/**
 * Testland by distance from a large city (ADR-0146), all fictional. Two large cities, Alba (code 1) and Brava (2), at 0 km.
 * Around Alba 6 communes at 5 km, 6 at 12 km and 3 (too few to draw) at 17 km, and a town at 12 km; around Brava 6
 * communes at 5 km. People: 100 in 2014 everywhere, in 2024 100 + the distance in km.
 * The rate has a break in 2020.
 */
interface Commune {
  readonly id: string;
  readonly km: number;
  readonly city: 1 | 2;
  readonly urban: boolean;
}
const ring = (prefix: string, city: 1 | 2, km: number, count: number, urban = false): Commune[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i + 1}`, km, city, urban }));

export const DISTANCE_PLACES: readonly Commune[] = [
  { id: 'ALBA', km: 0, city: 1, urban: true },
  { id: 'BRAVA', km: 0, city: 2, urban: true },
  ...ring('A5_', 1, 5, 6),
  ...ring('A12_', 1, 12, 6),
  ...ring('A17_', 1, 17, 3),
  ...ring('T12_', 1, 12, 1, true),
  ...ring('B5_', 2, 5, 6),
];

const base = testDataset().indicators[0];
const indicator = (id: string, extra: Partial<IndicatorDefinition>): IndicatorDefinition => ({
  ...base,
  id,
  aggregation: 'none',
  ...extra,
});
const dataset = (id: string, periods: string[], indicators: IndicatorDefinition[]): DatasetInfo =>
  testDataset({ id, title: id, geoLevels: ['lau'], periods, indicators });

export const DISTANCE_DATASETS: readonly DatasetInfo[] = [
  dataset(
    'xx-distance',
    ['2021'],
    [
      indicator('km', { name: 'Distance', unit: 'km', decimals: 1 }),
      indicator('city', {
        name: 'Nearest city',
        unit: 'category',
        categories: [
          { code: 2, label: 'Brava' },
          { code: 1, label: 'Alba' },
        ],
      }),
    ],
  ),
  dataset('xx-people', ['2014', '2024'], [indicator('people', { name: 'People' })]),
  {
    ...dataset(
      'xx-rate',
      ['2014', '2020', '2024'],
      [indicator('rate', { name: 'Rate', unit: '%', decimals: 1 })],
    ),
    flags: [{ code: 'b', label: 'new method', count: 1, seriesBreak: true }],
  },
  dataset(
    'xx-votes',
    ['2024'],
    [indicator('votes', { name: 'Votes', unit: '%', sensitivity: 'civic' })],
  ),
];

export const LARGE_CITIES_VIEW: ContentView = {
  id: 'large-cities',
  figures: [
    {
      id: 'distance',
      refs: [
        { datasetId: 'xx-distance', indicatorId: 'km' },
        { datasetId: 'xx-distance', indicatorId: 'city' },
      ],
    },
  ],
  texts: {
    title: { en: 'By distance' },
    what: { en: 'A straight line.' },
    rule: { en: 'Large means many residents.' },
    medium: { en: 'Medium cities have rings too.' },
    places: { en: 'Places, not people.' },
  },
};

export const DISTANCE_EXAMPLES: readonly DistancesExample[] = [
  {
    id: 'people',
    title: 'People',
    question: 'Where did they go?',
    indicator: { datasetId: 'xx-people', indicatorId: 'people' },
    lookFor: 'The line.',
    from: '2014',
    period: '2024',
    show: 'change',
  },
  {
    id: 'rate',
    title: 'Rate',
    question: 'How high?',
    indicator: { datasetId: 'xx-rate', indicatorId: 'rate' },
    lookFor: 'The line.',
    period: '2020',
  },
];

export class DistanceDataSource extends FakeDataSource {
  constructor() {
    const catalog = testCatalog([...DISTANCE_DATASETS]);
    const country = catalog.countries[0];
    super({
      ...catalog,
      countries: [
        {
          ...country,
          levels: [...country.levels, { id: 'lau', name: 'Municipality', hasBoundaries: false }],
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
        { id: 'XX', countryCode, name: 'Testland', level: 'country' as const },
        ...DISTANCE_PLACES.map((p) => ({
          id: p.id,
          countryCode,
          name: p.id,
          level: 'lau' as const,
          parentId: 'XX',
          urban: p.urban,
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const rows: ObservationsArtifact['rows'] = DISTANCE_PLACES.flatMap((p, i) => {
      switch (datasetId) {
        case 'xx-distance':
          return [
            ['km', p.id, '2021', p.km],
            ['city', p.id, '2021', p.city],
          ] as ObservationsArtifact['rows'];
        case 'xx-people':
          return [
            ['people', p.id, '2014', 100],
            ['people', p.id, '2024', 100 + p.km],
          ] as ObservationsArtifact['rows'];
        case 'xx-rate':
          return [
            ['rate', p.id, '2014', 10],
            ['rate', p.id, '2020', 20 + i, 'b'],
            ['rate', p.id, '2024', 30 + i],
          ] as ObservationsArtifact['rows'];
        default:
          return [];
      }
    });
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows,
    });
  }
}

/** The data source with the view and the examples, or without them (`offered: false`: a country without distances). */
export function provideDistance(offered = true): Provider[] {
  const source = new DistanceDataSource();
  withContent(source, offered ? { views: [LARGE_CITIES_VIEW] } : {}, {
    distances: offered ? DISTANCE_EXAMPLES : [],
  });
  return [
    { provide: APP_CONFIG, useValue: TEST_CONFIG },
    { provide: LocatrixDataSource, useValue: source },
  ];
}
