import { headline, rankAt, rankChange, rankMap } from './insights';
import { ObservationIndex } from './observation-index';

describe('insights', () => {
  const plain = { id: 'd' };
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
    expect(headline(index, 'rate', 'RO', () => '2025-05', '%', plain)?.deltaKind).toBe('pp');
    expect(headline(index, 'rate', 'RO', () => '2025-05', '%', plain)?.delta).toBeCloseTo(-0.2, 10);
    expect(headline(index, 'rate', 'RO', () => '2025-05', 'percent', plain)?.deltaKind).toBe('pp');
    expect(headline(index, 'rate', 'RO', () => '2025-05', '% of area', plain)?.deltaKind).toBe(
      'pp',
    );
    expect(headline(index, 'pop', 'A', () => '2015', 'persons', plain)?.deltaKind).toBe('%');
    // A count: its value and the percent change of the latest period.
    const pop = headline(index, 'pop', 'RO', () => '2015', 'persons', plain);
    expect(pop?.value).toBe(290);
    expect(pop?.delta).toBeCloseTo(-3.333, 2);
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
    const ranked = rankChange(index, 'pop', '2015', '2025', ['A', 'B'], plain);
    expect(ranked[0]).toEqual({ geoId: 'A', value: 10 });
    expect(ranked[1].value).toBeCloseTo(-10);
  });

  it('compares a headline with nothing when the earlier period has no value', () => {
    for (const earlier of [undefined, '2014']) {
      const pop = headline(index, 'pop', 'A', () => earlier, 'persons', plain);
      expect(pop).toMatchObject({ value: 110, comparePeriod: undefined, delta: undefined });
    }
  });

  it('leaves small groups and coverage gaps out of a ranking by change', () => {
    const flagged = new ObservationIndex({
      datasetId: 'd',
      version: 'v',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['pass', 'A', '2024', 50, null],
        ['pass', 'A', '2025', 60, null],
        ['pass', 'B', '2024', 10, 's'],
        ['pass', 'B', '2025', 90, null],
        ['pass', 'C', '2024', 10, null],
        ['pass', 'C', '2025', 0, 'n'],
      ],
    });
    const flags = [
      { code: 's', label: 'small group', count: 1, smallGroup: true as const },
      { code: 'n', label: 'none mapped', count: 1, coverageGap: true as const },
    ];
    const ranked = rankChange(flagged, 'pass', '2024', '2025', ['A', 'B', 'C'], { id: 'd', flags });
    expect(ranked.map((r) => r.geoId)).toEqual(['A']);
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

  it('gives no change across a break in the series, and one from the year that carries its flag', () => {
    const dataset = {
      id: 'd',
      flags: [{ code: 'g', label: 'another grid', count: 2, seriesBreak: true as const }],
    };
    const frost = new ObservationIndex({
      datasetId: 'd',
      version: 'v',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['frost', 'RO', '2022', 102.28, null],
        ['frost', 'RO', '2023', 75.8, 'g'],
        ['frost', 'RO', '2025', 83.12, null],
      ],
    });
    const across = headline(frost, 'frost', 'RO', () => '2022', 'days', dataset);
    expect(across?.delta).toBeUndefined();
    expect(across?.broken?.period).toBe('2023');
    const within = headline(frost, 'frost', 'RO', () => '2023', 'days', dataset);
    expect(within?.delta).toBeCloseTo(9.657, 3);
    expect(within?.broken).toBeUndefined();
    expect(rankChange(frost, 'frost', '2022', '2025', ['RO'], dataset)).toEqual([]);
    expect(rankChange(frost, 'frost', '2023', '2025', ['RO'], dataset)).toHaveLength(1);
  });
});
