import { headline, laggedPeriod, rankAt, rankChange, rankMap } from './insights';
import { ObservationIndex } from './observation-index';

describe('insights', () => {
  const index = new ObservationIndex({
    datasetId: 'd',
    version: 'v',
    columns: ['indicator', 'geo', 'period', 'value'],
    rows: [
      ['pop', 'A', '2015', 100],
      ['pop', 'A', '2025', 110],
      ['pop', 'B', '2015', 200],
      ['pop', 'B', '2025', 180],
      ['pop', 'RO', '2015', 300],
      ['pop', 'RO', '2025', 290],
      ['rate', 'RO', '2025-05', 3.4],
      ['rate', 'RO', '2025-06', 3.2],
    ],
  });

  it('headlines a "%" or "percent" indicator in percentage points, any other unit in percent', () => {
    expect(headline(index, 'rate', 'RO', 1, '%')?.deltaKind).toBe('pp');
    expect(headline(index, 'rate', 'RO', 1, '%')?.delta).toBeCloseTo(-0.2, 10);
    expect(headline(index, 'rate', 'RO', 1, 'percent')?.deltaKind).toBe('pp');
    expect(headline(index, 'rate', 'RO', 1, '% of area')?.deltaKind).toBe('pp');
    expect(headline(index, 'pop', 'A', 1, 'persons')?.deltaKind).toBe('%');
  });

  it('ranks entities by value', () => {
    expect(rankAt(index, 'pop', '2025', ['A', 'B']).map((r) => r.geoId)).toEqual(['B', 'A']);
    expect(
      rankAt(index, 'pop', '2025', ['A', 'B'], 'higher-is-better').map((r) => r.geoId),
    ).toEqual(['B', 'A']);
    // Lower is better: the lowest value ranks first.
    expect(rankAt(index, 'pop', '2025', ['A', 'B'], 'lower-is-better').map((r) => r.geoId)).toEqual(
      ['A', 'B'],
    );
  });

  it('ranks entities by percent change', () => {
    const ranked = rankChange(index, 'pop', '2015', '2025', ['A', 'B']);
    expect(ranked[0]).toEqual({ geoId: 'A', value: 10 });
    expect(ranked[1].value).toBeCloseTo(-10);
  });

  it('finds lagged periods within the indicator period list', () => {
    expect(laggedPeriod(index, 'pop', '2025', 1)).toBe('2015');
    expect(laggedPeriod(index, 'pop', '2015', 1)).toBeUndefined();
  });

  it('computes headline with percent change for counts and points for rates', () => {
    const pop = headline(index, 'pop', 'RO', 1, 'persons');
    expect(pop?.value).toBe(290);
    expect(pop?.deltaKind).toBe('%');
    expect(pop?.delta).toBeCloseTo(-3.333, 2);

    const rate = headline(index, 'rate', 'RO', 1, 'percent');
    expect(rate?.deltaKind).toBe('pp');
    expect(rate?.delta).toBeCloseTo(-0.2, 10);
  });
});

describe('rankMap', () => {
  it('gives tied values the better rank, as the place files do', () => {
    const ranks = rankMap([
      { geoId: 'a', value: 9 },
      { geoId: 'b', value: 7 },
      { geoId: 'c', value: 7 },
      { geoId: 'd', value: 5 },
    ]);
    expect([...ranks]).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });
});
