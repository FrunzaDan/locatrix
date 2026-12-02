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
});
