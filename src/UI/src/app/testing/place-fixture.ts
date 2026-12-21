import { Catalog, DatasetInfo } from '../interfaces/catalog';
import { GeoLevel } from '../interfaces/geography';
import { PlaceArtifact, PlaceContents, PlaceDataset } from '../interfaces/place';
import { testCatalog, testDataset } from './fake-data-source';

/**
 * Place files (ADR-0037) of the fictional country "XX" of `FakeDataSource`: Testland (XX) and its regions North
 * (XX1) and South (XX2). Population matches the observations `FakeDataSource` publishes (2024: 300, 100, 200);
 * income (with a direction and a flag) and doctors (no value for South) exist only here. Functions, not constants:
 * `fake-data-source.ts` imports this file.
 */

/** The datasets the place files hold, in catalog order. */
export function placeDatasets(): DatasetInfo[] {
  return [
    testDataset({ category: 'demographics', periods: ['2024'] }),
    testDataset({
      id: 'xx-income',
      title: 'Income by region',
      category: 'economy',
      periods: ['2022', '2023', '2024'],
      indicators: [
        {
          id: 'income',
          name: 'Income per person',
          unit: 'EUR',
          aggregation: 'none',
          decimals: 0,
          derivedLevels: [],
          direction: 'higher-is-better',
        },
      ],
      flags: [{ code: 'p', label: 'provisional', count: 1 }],
      observationsPath: 'datasets/xx-income/observations.json',
    }),
    testDataset({
      id: 'xx-doctors',
      title: 'Doctors by region',
      category: 'health',
      indicators: [
        {
          id: 'doctors',
          name: 'Doctors',
          unit: 'persons',
          aggregation: 'sum',
          decimals: 0,
          derivedLevels: [],
        },
      ],
      observationsPath: 'datasets/xx-doctors/observations.json',
    }),
  ];
}

/**
 * The test catalog with the place datasets, its categories (economy listed before demographics, so catalog order is
 * not alphabetical) and place files at `levels`.
 */
export function placeCatalog(levels: readonly GeoLevel[] = ['country', 'nuts3']): Catalog {
  const catalog = testCatalog(placeDatasets());
  return {
    ...catalog,
    categories: [
      { id: 'economy', name: 'Economy' },
      { id: 'demographics', name: 'Demographics' },
      { id: 'health', name: 'Health' },
    ],
    countries: catalog.countries.map((c) => ({
      ...c,
      places: { path: 'places/XX', levels: [...levels] },
    })),
  };
}

function population(value: number, rank: number | undefined, of: number): PlaceDataset {
  return {
    id: 'xx-population',
    version: '20260101-abcdef12',
    periods: ['2024'],
    indicators: [
      {
        id: 'population',
        values: [value],
        latest: {
          period: '2024',
          value,
          of,
          ...(rank === undefined ? {} : { rank }),
          ...(rank !== undefined && of > 1 ? { percentile: ((of - rank) / (of - 1)) * 100 } : {}),
          countryValue: 300,
          average: 150,
        },
      },
    ],
  };
}

const CREDITS = {
  attribution: 'Source: Test office',
  sources: [
    {
      id: 'src',
      name: 'Test statistics',
      publisher: 'Test office',
      url: 'https://example.org',
      attribution: 'Source: Test office',
      licence: {
        id: 'cc-by-4.0',
        name: 'CC BY 4.0',
        url: 'https://creativecommons.org/licenses/by/4.0/',
        commercialUse: 'allowed',
      },
    },
  ],
  contentsPath: 'places/XX/contents.json',
  disclaimer: 'Locatrix is not affiliated with or endorsed by the data publishers.',
} as const;

/** The credits entries of the place files' datasets, `places/XX/contents.json`; `version`: as of another build. */
export function testPlaceContents(version = '20260101-abcdef12'): PlaceContents {
  const { attribution, sources, disclaimer } = CREDITS;
  return {
    schemaVersion: 5,
    countryCode: 'XX',
    attribution,
    sources,
    contents: ['xx-population', 'xx-income', 'xx-doctors'].map((id) => ({
      type: 'dataset',
      id,
      version,
      title: id,
      sources: ['src'],
    })),
    disclaimer,
  };
}

/** The place file of XX, XX1 or XX2; undefined for any other id. */
export function testPlaceFile(id: string): PlaceArtifact | undefined {
  switch (id) {
    case 'XX':
      return {
        schemaVersion: 5,
        id: 'XX',
        name: 'Testland',
        level: 'country',
        countryCode: 'XX',
        version: '20260101-00000000',
        ...CREDITS,
        peers: { count: 1 },
        neighbours: [],
        datasets: [population(300, 1, 1)],
        missing: ['xx-income', 'xx-doctors'],
      };
    case 'XX1':
      return {
        schemaVersion: 5,
        id: 'XX1',
        name: 'North',
        level: 'nuts3',
        countryCode: 'XX',
        parentId: 'XX',
        version: '20260101-11111111',
        ...CREDITS,
        peers: { count: 2 },
        neighbours: ['XX2'],
        datasets: [
          population(100, 2, 2),
          {
            id: 'xx-income',
            version: '20260101-abcdef12',
            periods: ['2022', '2023', '2024'],
            indicators: [
              {
                id: 'income',
                values: [900, null, 1200],
                flags: [null, null, 'p'],
                latest: {
                  period: '2024',
                  value: 1200,
                  flag: 'p',
                  rank: 1,
                  of: 2,
                  percentile: 100,
                  countryValue: 1000,
                  average: 1100,
                },
              },
            ],
          },
          {
            id: 'xx-doctors',
            version: '20260101-abcdef12',
            periods: ['2023', '2024'],
            indicators: [
              {
                id: 'doctors',
                values: [40, 42],
                latest: { period: '2024', value: 42, rank: 1, of: 1, average: 42 },
              },
            ],
          },
        ],
        missing: [],
      };
    case 'XX2':
      return {
        schemaVersion: 5,
        id: 'XX2',
        name: 'South',
        level: 'nuts3',
        countryCode: 'XX',
        parentId: 'XX',
        version: '20260101-22222222',
        ...CREDITS,
        peers: { count: 2 },
        neighbours: ['XX1'],
        datasets: [population(200, 1, 2)],
        missing: ['xx-income', 'xx-doctors'],
      };
    default:
      return undefined;
  }
}
