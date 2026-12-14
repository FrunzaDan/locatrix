import {
  GapsSeriesArtifact,
  GapsSeriesFile,
  GapsSeriesIndex,
} from '../../../interfaces/gaps-series';
import { summarise } from '../../../shared/analytics/inequality';
import { loadedRows, seriesFile, seriesRows, shownPeriods } from './gaps-series';

const DATASET = {
  id: 'ro-local-budget-per-capita',
  version: '20261214-dacc273a',
  flags: [
    { code: 'b', label: 'break in series', count: 1, seriesBreak: true },
    { code: 'g', label: 'none mapped', count: 2, coverageGap: true },
    { code: 'p', label: 'provisional', count: 3 },
  ],
};

const FILE: GapsSeriesFile = {
  datasetId: DATASET.id,
  datasetVersion: DATASET.version,
  level: 'lau',
  path: 'gaps/RO/lau/ro-local-budget-per-capita.json',
  hash: '0123abcd',
  indicators: 1,
};

const INDEX: GapsSeriesIndex = {
  schemaVersion: 4,
  generatedAt: '2026-12-14T00:00:00Z',
  countryCode: 'RO',
  minPlaces: 5,
  files: [FILE, { ...FILE, level: 'nuts3', path: 'gaps/RO/nuts3/x.json' }],
};

const VALUES_2024 = new Map([
  ['a', 1],
  ['b', 2],
  ['c', 3],
  ['d', 4],
  ['e', 10],
]);

const ARTIFACT: GapsSeriesArtifact = {
  schemaVersion: 4,
  countryCode: 'RO',
  level: 'lau',
  datasetId: DATASET.id,
  datasetVersion: DATASET.version,
  indicators: [
    {
      indicatorId: 'own_revenue_per_capita',
      gapPlaces: 2,
      gapFlags: ['g'],
      periods: [
        { period: '2023', n: 0 },
        { ...summarise('2024', VALUES_2024), breakFlag: 'b' },
      ],
    },
  ],
};

describe('gaps-series', () => {
  it('finds the file of the dataset version at the level', () => {
    expect(seriesFile(INDEX, DATASET, 'lau')).toBe(FILE);
    expect(seriesFile(INDEX, { ...DATASET, version: 'other' }, 'lau')).toBeNull();
    expect(seriesFile(INDEX, DATASET, 'nuts2')).toBeNull();
    expect(seriesFile(undefined, DATASET, 'lau')).toBeNull();
  });

  it('reads an indicator for exactly the listed periods, with breaks and coverage gaps', () => {
    const read = seriesRows(ARTIFACT, DATASET, 'own_revenue_per_capita', 'lau', ['2023', '2024'])!;
    expect(read.rows.map((r) => r.summary)).toEqual([
      { period: '2023', n: 0 },
      summarise('2024', VALUES_2024),
    ]);
    expect(read.rows.map((r) => r.seriesBreak)).toEqual([false, true]);
    expect(read.rows[1].breakFlag?.label).toBe('break in series');
    expect(read.gaps).toEqual({ places: 2, labels: ['none mapped'] });
  });

  it('refuses a file that differs from what the tab lists', () => {
    const periods = ['2023', '2024'];
    expect(seriesRows(ARTIFACT, DATASET, 'own_revenue_per_capita', 'lau', ['2024'])).toBeNull();
    expect(
      seriesRows(ARTIFACT, DATASET, 'own_revenue_per_capita', 'lau', ['2023', '2025']),
    ).toBeNull();
    expect(seriesRows(ARTIFACT, DATASET, 'other', 'lau', periods)).toBeNull();
    expect(seriesRows(ARTIFACT, DATASET, 'own_revenue_per_capita', 'nuts3', periods)).toBeNull();
    expect(
      seriesRows(ARTIFACT, { ...DATASET, version: 'v2' }, 'own_revenue_per_capita', 'lau', periods),
    ).toBeNull();
    expect(seriesRows(undefined, DATASET, 'own_revenue_per_capita', 'lau', periods)).toBeNull();
  });

  it('computes the same rows from loaded values', () => {
    const rows = loadedRows([
      {
        period: '2024',
        values: VALUES_2024,
        gaps: new Set(['x', 'y']),
        gapLabels: ['none mapped'],
        seriesBreak: false,
        breakFlag: null,
      },
      {
        period: '2025',
        values: new Map(),
        gaps: new Set(['x']),
        gapLabels: ['none mapped'],
        seriesBreak: false,
        breakFlag: null,
      },
    ]);
    expect(rows.rows[0].summary).toEqual(summarise('2024', VALUES_2024));
    expect(rows.rows[1].summary).toEqual({ period: '2025', n: 0 });
    expect(rows.gaps).toEqual({ places: 2, labels: ['none mapped'] });
  });

  it('loads only the periods shown', () => {
    expect(shownPeriods('2020', null)).toEqual(['2020']);
    expect(shownPeriods('2020', { from: '2010', end: '2024' })).toEqual(['2020', '2010', '2024']);
    expect(shownPeriods('2024', { from: '2010', end: '2024' })).toEqual(['2024', '2010']);
    expect(shownPeriods(null, null)).toEqual([]);
  });
});
