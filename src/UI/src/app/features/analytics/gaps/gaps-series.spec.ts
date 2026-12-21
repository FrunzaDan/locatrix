import {
  GapsSeriesArtifact,
  GapsSeriesFile,
  GapsSeriesIndex,
} from '../../../interfaces/gaps-series';
import { summarise } from '../../../shared/analytics/inequality';
import { testDataset } from '../../../testing/fake-data-source';
import { loadedRows, seriesFile, seriesRows, seriesWeighting, shownPeriods } from './gaps-series';
import { weightSources } from './gaps-weights';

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
  schemaVersion: 5,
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
  schemaVersion: 5,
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

/** A population by domicile for 2024 only (found by its concept). */
const POPULATION = testDataset({
  id: 'ro-population-uat',
  geoLevels: ['lau'],
  countryCode: 'RO',
  periods: ['2024'],
  indicators: [
    {
      id: 'population',
      name: 'Population',
      unit: 'persons',
      aggregation: 'sum',
      decimals: 0,
      derivedLevels: [],
      concept: 'population.domicile',
    },
  ],
});

/** The artifact with 2024 weighted by that population: 2023 has none of its year. */
const WEIGHTED: GapsSeriesArtifact = {
  ...ARTIFACT,
  populations: [
    { datasetId: POPULATION.id, datasetVersion: POPULATION.version, indicatorId: 'population' },
  ],
  indicators: [
    {
      ...ARTIFACT.indicators[0],
      withoutWeight: 1,
      periods: [
        ARTIFACT.indicators[0].periods[0],
        {
          ...ARTIFACT.indicators[0].periods[1],
          weighted: {
            population: 0,
            populationPeriod: '2024',
            n: 4,
            withoutWeight: 1,
            mean: 3.25,
            cv: 0.5,
            gini: 0.25,
          },
        },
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

  it('reads the weighted measures when each period names the population the tab picks', () => {
    const periods = ['2023', '2024'];
    const sources = weightSources([POPULATION], 'RO', 'lau', periods);
    const read = seriesWeighting(
      WEIGHTED,
      DATASET,
      'own_revenue_per_capita',
      'lau',
      periods,
      sources,
    )!;
    expect(read.withoutWeight).toBe(1);
    expect(read.periods).toEqual([
      // No population of 2023: nothing weighted, every place with a value left out (as periodWeighting).
      {
        period: '2023',
        hasPopulation: false,
        n: 0,
        withoutWeight: 0,
        mean: null,
        cv: null,
        gini: null,
      },
      {
        period: '2024',
        hasPopulation: true,
        n: 4,
        withoutWeight: 1,
        mean: 3.25,
        cv: 0.5,
        gini: 0.25,
      },
    ]);
  });

  it('refuses weighted measures by another population, version or period, or none where the tab has one', () => {
    const periods = ['2023', '2024'];
    const read = (artifact: GapsSeriesArtifact, population = POPULATION) =>
      seriesWeighting(
        artifact,
        DATASET,
        'own_revenue_per_capita',
        'lau',
        periods,
        weightSources([population], 'RO', 'lau', periods),
      );
    expect(read(WEIGHTED, { ...POPULATION, version: '20270101-00000000' })).toBeNull();
    expect(read(WEIGHTED, { ...POPULATION, id: 'ro-population-other' })).toBeNull();
    expect(read(WEIGHTED, { ...POPULATION, periods: ['2023', '2024'] })).toBeNull();
    const indicator = WEIGHTED.indicators[0];
    const otherPeriod: GapsSeriesArtifact = {
      ...WEIGHTED,
      indicators: [
        {
          ...indicator,
          periods: [
            indicator.periods[0],
            {
              ...indicator.periods[1],
              weighted: { ...indicator.periods[1].weighted!, populationPeriod: '2024-07' },
            },
          ],
        },
      ],
    };
    expect(read(otherPeriod)).toBeNull();
    // An unweighted file (an older build, or a value that is not a rate): the tab weights every year itself.
    expect(read(ARTIFACT)).toBeNull();
  });

  it('loads only the periods shown', () => {
    expect(shownPeriods('2020', null)).toEqual(['2020']);
    expect(shownPeriods('2020', { from: '2010', end: '2024' })).toEqual(['2020', '2010', '2024']);
    expect(shownPeriods('2024', { from: '2010', end: '2024' })).toEqual(['2024', '2010']);
    expect(shownPeriods(null, null)).toEqual([]);
  });
});
