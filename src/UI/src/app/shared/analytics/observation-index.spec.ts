import { joinParts } from '../../core/data/observation-parts';
import { readObservations } from '../../core/data/observation-table';
import { ObservationsArtifact, ObservationsYearPart } from '../../interfaces/observations';
import { ObservationIndex } from './observation-index';

describe('ObservationIndex', () => {
  const index = new ObservationIndex({
    datasetId: 'test',
    version: 'v1',
    columns: ['indicator', 'geo', 'period', 'value'],
    rows: [
      ['population', 'RO121', '2024', 320000],
      ['population', 'RO121', '2023', 322000],
      ['population', 'RO321', '2024', 1700000],
      ['population', 'RO', '2025', 19000000],
      ['rate', 'RO121', '2024-06', 3.9],
    ],
  });

  it('returns single values and undefined for missing ones', () => {
    expect(index.value('population', 'RO121', '2024')).toBe(320000);
    expect(index.value('population', 'RO121', '2025')).toBeUndefined();
    expect(index.value('missing', 'RO121', '2024')).toBeUndefined();
  });

  it('returns sorted time series', () => {
    expect(index.series('population', 'RO121').map((p) => p.period)).toEqual(['2023', '2024']);
  });

  it('returns values for a period, optionally filtered by entity', () => {
    expect(index.valuesAt('population', '2024').size).toBe(2);
    expect([...index.valuesAt('population', '2024', ['RO321']).keys()]).toEqual(['RO321']);
  });

  it('computes periods and latest period, optionally restricted to entities', () => {
    expect(index.periods('population')).toEqual(['2023', '2024', '2025']);
    const counties = new Set(['RO121', 'RO321']);
    expect(index.latestPeriod('population', counties)).toBe('2024');
  });

  it('answers alike from published series, whole or joined from years, and from rows', () => {
    const file = {
      datasetId: 'test',
      places: ['A', 'B', 'C', 'D', 'E'],
      indicators: ['rate', 'units'],
      flags: ['p'],
    };
    const series = [
      { indicator: 0, period: 0, values: [1, null, 0, 4, 5], flags: [0, null, null, null, null] },
      { indicator: 1, period: 0, places: [1, 3], values: [7, 8], flags: 0 },
    ];
    const next = [{ indicator: 0, period: 1, places: [1], values: [9] }];
    const whole = readObservations<ObservationsArtifact>('x', {
      ...file,
      version: 'v',
      periods: ['2023', '2024'],
      series: [series[0], next[0], series[1]],
    });
    const part = (year: string, count: number) => ({
      year,
      path: year,
      observationCount: count,
      hash: '',
    });
    const parts = [part('2023', 6), part('2024', 1)];
    const joined = joinParts(
      {
        datasetId: 'test',
        version: 'v',
        columns: whole.columns,
        parts,
        coverage: {},
        earlier: {},
      },
      parts,
      [
        readObservations<ObservationsYearPart>('2023', {
          ...file,
          year: '2023',
          periods: ['2023'],
          series,
        }),
        // No flag in 2024: the file has no list of them.
        readObservations<ObservationsYearPart>('2024', {
          datasetId: 'test',
          year: '2024',
          indicators: ['rate'],
          places: ['B'],
          periods: ['2024'],
          series: [{ indicator: 0, period: 0, values: [9] }],
        }),
      ],
    );
    const rows = { ...whole, rows: [...whole.rows] };
    expect([...joined.rows].sort()).toEqual([...whole.rows].sort());
    for (const index of [whole, joined, rows].map((a) => new ObservationIndex(a))) {
      expect([...index.valuesAt('rate', '2023')]).toEqual([
        ['A', 1],
        ['C', 0],
        ['D', 4],
        ['E', 5],
      ]);
      expect([...index.valuesAt('units', '2023')]).toEqual([
        ['B', 7],
        ['E', 8],
      ]);
      expect([...index.valuesAt('rate', '2024', ['A', 'B', 'Z'])]).toEqual([['B', 9]]);
      expect(index.value('rate', 'C', '2023')).toBe(0);
      expect(index.value('rate', 'B', '2023')).toBeUndefined();
      expect(index.value('units', 'A', '2023')).toBeUndefined();
      expect(index.flag('rate', 'A', '2023')).toBe('p');
      expect(index.flag('rate', 'B', '2023')).toBeUndefined();
      expect(index.flag('rate', 'C', '2023')).toBeUndefined();
      expect(index.flag('units', 'E', '2023')).toBe('p');
      expect(index.flag('units', 'D', '2023')).toBeUndefined();
      expect(index.series('rate', 'B')).toEqual([{ period: '2024', value: 9 }]);
      expect(index.periods('rate', new Set(['B']))).toEqual(['2024']);
      expect([...index.geoIds('units')]).toEqual(['B', 'E']);
      expect([...index.geoIds('rate')].sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
    }
  });
});
