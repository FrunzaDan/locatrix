import { Catalog, DatasetInfo } from '../interfaces/catalog';
import { GeoEntity } from '../interfaces/geography';
import { PlaceArtifact, PlaceDataset } from '../interfaces/place';
import { testDataset } from './fake-data-source';
import { placeCatalog, placeDatasets, testPlaceFile } from './place-fixture';
import { testMapDataset } from './test-checks';

/**
 * Place-page sections (wave 15, ADR-0047 and ADR-0048) on the fictional country of `place-fixture.ts`, with a third
 * level: the municipality Northville (XX1A, level `lau`) in North (XX1). Child categories (`society` under
 * `demographics`, `public-money` under `economy`), a census table whose groups are parts of its total (sensitivity
 * `identity`), grants paid published per region only (`moneyBasis: paid`), and the mayor's party as a categorical,
 * civic indicator published per municipality only. Every number is made up for the tests.
 */

export const LAU_ID = 'XX1A';

/** The municipality's entity, added to the fake geography. */
export function lauEntity(countryCode = 'XX'): GeoEntity {
  return { id: LAU_ID, countryCode, name: 'Northville', level: 'lau', parentId: 'XX1', codes: [] };
}

export function sectionDatasets(): DatasetInfo[] {
  return [
    ...placeDatasets(),
    testDataset({
      id: 'xx-identity',
      title: 'Population by group, census',
      category: 'society',
      geoLevels: ['country', 'nuts3', 'lau'],
      periods: ['2021'],
      indicators: [
        {
          id: 'total',
          name: 'Population, census',
          unit: 'persons',
          aggregation: 'sum',
          decimals: 0,
          derivedLevels: [],
          sensitivity: 'identity',
        },
        ...['Group A', 'Group B', 'Not declared'].map((name, i) => ({
          id: `group_${i}`,
          name,
          unit: 'persons',
          aggregation: 'sum' as const,
          decimals: 0,
          derivedLevels: [],
          sensitivity: 'identity' as const,
          partOf: 'total',
        })),
      ],
      observationsPath: 'datasets/xx-identity/observations.json',
    }),
    testDataset({
      id: 'xx-grants',
      title: 'Grants by region',
      category: 'public-money',
      geoLevels: ['country', 'nuts3'],
      periods: ['2023', '2024'],
      indicators: [
        {
          id: 'grants_paid',
          name: 'Grants paid',
          unit: 'lei',
          aggregation: 'sum',
          decimals: 0,
          derivedLevels: [],
          moneyBasis: 'paid',
        },
      ],
      observationsPath: 'datasets/xx-grants/observations.json',
    }),
    testDataset({
      id: 'xx-mayor',
      title: 'Mayor by municipality',
      category: 'civic',
      geoLevels: ['lau'],
      periods: ['2020', '2024'],
      indicators: [
        {
          id: 'party',
          name: "Mayor's party",
          unit: '',
          aggregation: 'none',
          decimals: 0,
          derivedLevels: [],
          sensitivity: 'civic',
          categories: [
            { code: 1, label: 'Party A' },
            { code: 2, label: 'Party B' },
          ],
        },
      ],
      observationsPath: 'datasets/xx-mayor/observations.json',
    }),
  ];
}

/** The catalog (with the test checks' second dataset): municipalities as a level with boundaries and place files, the categories with their parents. */
export function sectionsCatalog(): Catalog {
  const base = placeCatalog(['country', 'nuts3', 'lau']);
  return {
    ...base,
    // The second side of the test checks, so the Two sources section names its dataset and sources.
    datasets: [...sectionDatasets(), testMapDataset()],
    categories: [
      { id: 'economy', name: 'Economy' },
      { id: 'demographics', name: 'Demographics' },
      { id: 'society', name: 'Society', parent: 'demographics' },
      { id: 'health', name: 'Health' },
      { id: 'public-money', name: 'Public money', parent: 'economy' },
      { id: 'civic', name: 'Civic life' },
    ],
    countries: base.countries.map((c) => ({
      ...c,
      levels: [
        ...c.levels,
        { id: 'lau', name: 'Municipality', hasBoundaries: true, plural: 'Municipalities' },
      ],
      boundaries: { ...c.boundaries, lau: 'geo/XX/boundaries-lau.geojson' },
    })),
  };
}

function identity(values: readonly number[]): PlaceDataset {
  return {
    id: 'xx-identity',
    version: '20260101-abcdef12',
    periods: ['2021'],
    indicators: ['total', 'group_0', 'group_1', 'group_2'].map((id, i) => ({
      id,
      values: [values[i]],
      // As the pipeline publishes a sensitive indicator: no rank or percentile (ADR-0048).
      latest: { period: '2021', value: values[i], of: 2 },
    })),
  };
}

const GRANTS: PlaceDataset = {
  id: 'xx-grants',
  version: '20260101-abcdef12',
  periods: ['2023', '2024'],
  indicators: [
    {
      id: 'grants_paid',
      values: [5000, 7000],
      latest: { period: '2024', value: 7000, rank: 1, of: 2, percentile: 100, average: 6000 },
    },
  ],
};

/** The place files of the sections fixture: North with grants and the census table, Northville; others as before. */
export function sectionsPlaceFile(id: string): PlaceArtifact | undefined {
  const base = testPlaceFile(id === LAU_ID ? 'XX1' : id);
  if (!base) {
    return undefined;
  }
  if (id === 'XX1') {
    return { ...base, datasets: [...base.datasets, identity([100, 60, 30, 10]), GRANTS] };
  }
  if (id === LAU_ID) {
    return {
      ...base,
      id: LAU_ID,
      name: 'Northville',
      level: 'lau',
      parentId: 'XX1',
      neighbours: [],
      datasets: [
        identity([40, 25, 15, 0]),
        {
          id: 'xx-mayor',
          version: '20260101-abcdef12',
          periods: ['2020', '2024'],
          indicators: [
            { id: 'party', values: [1, 2], latest: { period: '2024', value: 2, of: 3 } },
          ],
        },
      ],
      missing: [],
    };
  }
  return base;
}
