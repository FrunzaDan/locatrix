import { Provider } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { APP_CONFIG } from '../core/config/app-config.constants';
import { LocatrixDataSource } from '../core/data/data-source.service';
import { DatasetInfo, IndicatorDefinition } from '../interfaces/catalog';
import { ClustersArtifact } from '../interfaces/clusters';
import { GeoLevel, GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { FakeDataSource, TEST_CONFIG, testCatalog, testDataset } from './fake-data-source';

/**
 * Testland for the Clusters tab (ADR-0086): 36 regions on a 6 × 6 grid (queen neighbours: a shared corner is enough)
 * and one island, `XX37`, that touches none. Fictional values: income rises from west to east (high-is-better), the
 * unemployment rate falls the same way (lower-is-better), the turnout (civic, sensitive) is a checkerboard, a
 * temperature has no direction and the mayor's party is categorical (never offered). Region 5 has no income.
 */
export const CLUSTER_SIDE = 6;
export const CLUSTER_IDS: readonly string[] = [
  ...Array.from(
    { length: CLUSTER_SIDE * CLUSTER_SIDE + 1 },
    (_, i) => `XX${String(i + 1).padStart(2, '0')}`,
  ),
];
/** The island: the last id. */
export const CLUSTER_ISLAND = CLUSTER_IDS[CLUSTER_IDS.length - 1];

/** Queen neighbours of the grid, by index into {@link CLUSTER_IDS} (ascending); the island has none. */
export const CLUSTER_NEIGHBOURS: readonly (readonly number[])[] = CLUSTER_IDS.map((_, i) => {
  if (i >= CLUSTER_SIDE * CLUSTER_SIDE) {
    return [];
  }
  const row = Math.floor(i / CLUSTER_SIDE);
  const col = i % CLUSTER_SIDE;
  const list: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const r = row + dr;
      const c = col + dc;
      if ((dr || dc) && r >= 0 && r < CLUSTER_SIDE && c >= 0 && c < CLUSTER_SIDE) {
        list.push(r * CLUSTER_SIDE + c);
      }
    }
  }
  return list.sort((a, b) => a - b);
});

const col = (i: number) => i % CLUSTER_SIDE;
const row = (i: number) => Math.floor(i / CLUSTER_SIDE);

/** The test values of each indicator by place index (undefined: no value). */
export const CLUSTER_VALUES: Readonly<Record<string, (i: number) => number | undefined>> = {
  income: (i) => (i === 4 ? undefined : 1000 + 400 * col(i) + 37 * ((i * 7) % 5)),
  unemployment: (i) => 12 - 1.5 * col(i) + 0.3 * ((i * 3) % 4),
  turnout: (i) => ((row(i) + col(i)) % 2 === 0 ? 60 : 40),
  temperature: (i) => 8 + row(i) + 0.1 * ((i * 5) % 3),
  party: (i) => (i % 2) + 1,
};

const base = testDataset().indicators[0];
function indicator(id: string, extra: Partial<IndicatorDefinition>): IndicatorDefinition {
  return { ...base, id, unit: 'units', aggregation: 'none', decimals: 1, ...extra };
}

function dataset(
  id: string,
  title: string,
  category: string,
  ind: IndicatorDefinition,
  periods: readonly string[] = ['2023', '2024'],
): DatasetInfo {
  return testDataset({
    id: `xx-${id}`,
    title,
    category,
    geoLevels: ['country', 'nuts3'],
    periods: [...periods],
    indicators: [ind],
  });
}

export const CLUSTER_DATASETS: readonly DatasetInfo[] = [
  dataset(
    'income',
    'Income',
    'economy',
    indicator('income', {
      name: 'Income per inhabitant',
      unit: 'EUR',
      decimals: 0,
      direction: 'higher-is-better',
    }),
  ),
  dataset(
    'unemployment',
    'Unemployment',
    'labour',
    indicator('unemployment', {
      name: 'Unemployment rate',
      unit: '%',
      direction: 'lower-is-better',
    }),
  ),
  dataset(
    'turnout',
    'Turnout',
    'elections',
    indicator('turnout', { name: 'Turnout', unit: '%', sensitivity: 'civic' }),
  ),
  dataset(
    'temperature',
    'Climate',
    'environment',
    indicator('temperature', { name: 'Mean temperature', unit: '°C' }),
  ),
  dataset(
    'party',
    'Mayors',
    'elections',
    indicator('party', {
      name: "Mayor's party",
      unit: 'code',
      decimals: 0,
      sensitivity: 'civic',
      categories: [
        { code: 1, label: 'Party A' },
        { code: 2, label: 'Party B' },
      ],
    }),
  ),
];

const entry = (
  name: string,
  moransI: number,
  zScore: number,
  pValue: number,
  n = 36,
  period = '2024',
) => ({
  datasetId: `xx-${name}`,
  indicatorId: name,
  period,
  n,
  moransI,
  zScore,
  pValue,
});

/** The build's file for the regions: most alike first (by z); the turnout's checkerboard is last. */
export const TEST_CLUSTERS: ClustersArtifact = {
  schemaVersion: 4,
  generatedAt: '2026-01-01T00:00:00Z',
  countryCode: 'XX',
  level: 'nuts3',
  contiguity: 'queen',
  ids: [...CLUSTER_IDS],
  neighbours: CLUSTER_NEIGHBOURS.map((l) => [...l]),
  islands: 1,
  indicators: [
    entry('unemployment', 0.6123, 7.41, 0),
    entry('income', 0.5871, 7.02, 0, 35),
    entry('temperature', 0.4012, 4.9, 0),
    entry('turnout', -0.3214, -3.1, 0.0019),
  ],
  credits: {
    attribution: 'Source: Test office',
    sources: [],
    contents: [],
    disclaimer: 'Test.',
  },
};

/** Testland's regions, the clusters file of `nuts3` (none for other levels, or none at all) and the test values. */
export class ClustersDataSource extends FakeDataSource {
  constructor(private readonly clustersValue: ClustersArtifact | null = TEST_CLUSTERS) {
    super(testCatalog([...CLUSTER_DATASETS]));
  }

  override geography(countryCode: string): Observable<GeographyArtifact> {
    return of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country', codes: [] },
        ...CLUSTER_IDS.map((id, i) => ({
          id,
          countryCode,
          name: `Region ${i + 1}`,
          level: 'nuts3' as const,
          parentId: 'XX',
          codes: [],
        })),
      ],
    });
  }

  override observations(datasetId: string): Observable<ObservationsArtifact> {
    const name = datasetId.replace(/^xx-/, '');
    const valueOf = CLUSTER_VALUES[name];
    const rows: [string, string, string, number][] = [];
    if (valueOf) {
      CLUSTER_IDS.forEach((id, i) => {
        const v = valueOf(i);
        if (v !== undefined) {
          rows.push([name, id, '2024', v], [name, id, '2023', v - 1]);
        }
      });
    }
    return of({
      datasetId,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value'],
      rows,
    });
  }

  override clusters(countryCode: string, level: GeoLevel): Observable<ClustersArtifact> {
    return this.clustersValue && level === this.clustersValue.level
      ? of(this.clustersValue)
      : throwError(() => new Error(`${countryCode}: no clusters published for ${level}`));
  }
}

export function provideClusters(clusters: ClustersArtifact | null = TEST_CLUSTERS): Provider[] {
  return [
    { provide: APP_CONFIG, useValue: TEST_CONFIG },
    { provide: LocatrixDataSource, useValue: new ClustersDataSource(clusters) },
  ];
}
