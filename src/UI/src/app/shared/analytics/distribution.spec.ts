import {
  bandRankWords,
  BEYOND_ZONE,
  BREAK_GAP,
  coverageGapIds,
  percentileOf,
  percentileWords,
  positionOf,
  sortedValues,
  stripLayout,
} from './distribution';

const values = new Map([
  ['A', 10],
  ['B', 40],
  ['C', 20],
  ['D', 40],
  ['E', 30],
]);

describe('positionOf: the place files’ rank rule (ADR-0037)', () => {
  it('ranks the highest first without a direction, and works out the percentile', () => {
    expect(positionOf(values, 'E')).toEqual({ rank: 3, of: 5, tied: 0, percentile: 50 });
    expect(positionOf(values, 'A')).toEqual({ rank: 5, of: 5, tied: 0, percentile: 0 });
  });

  it('gives tied values the better rank', () => {
    // B and D tie: neither is above or below the other, so 3 of the 4 others are below them.
    expect(positionOf(values, 'B')).toEqual({ rank: 1, of: 5, tied: 1, percentile: 75 });
    expect(positionOf(values, 'D')).toEqual({ rank: 1, of: 5, tied: 1, percentile: 75 });
    // The place after a tie skips the shared rank.
    expect(positionOf(values, 'E')?.rank).toBe(3);
  });

  it('ranks the best first with a direction (lowest first when lower is better)', () => {
    expect(positionOf(values, 'A', 'lower-is-better')).toEqual({
      rank: 1,
      of: 5,
      tied: 0,
      percentile: 100,
    });
    expect(positionOf(values, 'B', 'lower-is-better')?.rank).toBe(4);
    expect(positionOf(values, 'B', 'higher-is-better')?.rank).toBe(1);
  });

  it('leaves coverage gaps out of rank, of and percentile, and gives a gap no rank', () => {
    const gaps = new Set(['B', 'D']);
    expect(positionOf(values, 'E', undefined, gaps)).toEqual({
      rank: 1,
      of: 3,
      tied: 0,
      percentile: 100,
    });
    expect(positionOf(values, 'B', undefined, gaps)).toBeNull();
  });

  it('has no position for a place without a value or without a selection', () => {
    expect(positionOf(values, 'Z')).toBeNull();
    expect(positionOf(values, null)).toBeNull();
  });

  it('has no percentile with one place', () => {
    expect(positionOf(new Map([['A', 1]]), 'A')).toEqual({
      rank: 1,
      of: 1,
      tied: 0,
      percentile: null,
    });
  });
});

describe('percentileOf', () => {
  it('is (of − rank) ÷ (of − 1) × 100 with one decimal', () => {
    expect(percentileOf(1, 42)).toBe(100);
    expect(percentileOf(42, 42)).toBe(0);
    expect(percentileOf(4, 42)).toBe(92.7); // 38 / 41 = 92.68…
    expect(percentileOf(2, 3)).toBe(50);
    expect(percentileOf(100, 3181)).toBe(96.9); // 3081 / 3180 = 96.886…
  });

  it('counts tied places as neither above nor below', () => {
    // 41 counties at 0, one above: the zeros are below one county and above none.
    expect(percentileOf(2, 42, 40)).toBe(0);
    expect(percentileOf(1, 42, 40)).toBe(2.4); // 1 / 41, lower is better
  });
});

describe('coverageGapIds and sortedValues', () => {
  it('picks the places whose flag is a gap code', () => {
    const flags: Record<string, string> = { A: 'z', B: 'p' };
    expect([...coverageGapIds(values.keys(), (id) => flags[id], new Set(['z']))]).toEqual(['A']);
    expect(coverageGapIds(values.keys(), (id) => flags[id], new Set()).size).toBe(0);
  });

  it('sorts the measured values ascending, gaps left out', () => {
    expect(sortedValues(values, new Set(['A']))).toEqual([20, 30, 40, 40]);
  });
});

describe('percentileWords', () => {
  const at = (rank: number, of: number) => ({ rank, of, percentile: percentileOf(rank, of) });

  it('says higher in the upper half without a direction and better with one, never better without', () => {
    // Rank 6 of 39: 33 of the 38 others below = 86.8 %.
    expect(percentileWords(at(6, 39), undefined, 'counties')).toBe('Higher than 86.8% of counties');
    expect(percentileWords(at(6, 39), 'lower-is-better', 'counties')).toBe(
      'Better than 86.8% of counties',
    );
    expect(percentileWords(at(1, 42), undefined, 'counties')).toBe('Higher than 100% of counties');
  });

  it('says lower (or worse) in the lower half, with the share of the places above', () => {
    // Rank 33 of 41: 32 of the 40 others above = 80 %.
    expect(percentileWords(at(33, 41), undefined, 'counties')).toBe('Lower than 80% of counties');
    expect(percentileWords(at(33, 41), 'higher-is-better', 'counties')).toBe(
      'Worse than 80% of counties',
    );
    expect(percentileWords(at(42, 42), undefined, 'counties')).toBe('Lower than 100% of counties');
  });

  it('never rounds up to 100 %: only the first place is above all others, only the last below all', () => {
    expect(percentileWords(at(2, 3181), undefined, 'towns')).toBe('Higher than 99.9% of towns');
    expect(percentileWords(at(2, 3181), 'lower-is-better', 'towns')).toBe(
      'Better than 99.9% of towns',
    );
    expect(percentileWords(at(3180, 3181), undefined, 'towns')).toBe('Lower than 99.9% of towns');
    expect(percentileWords(at(1, 3181), undefined, 'towns')).toBe('Higher than 100% of towns');
    expect(percentileWords(at(3181, 3181), undefined, 'towns')).toBe('Lower than 100% of towns');
    const tied = { rank: 1, of: 3181, tied: 3179, percentile: percentileOf(1, 3181, 3179) };
    expect(percentileWords(tied, undefined, 'towns')).toBe('Same value as 99.9% of towns');
  });

  it('says "same value" when most places tie with it, never "better than 100 %"', () => {
    const tied = { rank: 1, of: 42, tied: 40, percentile: percentileOf(1, 42, 40) };
    expect(percentileWords(tied, 'lower-is-better', 'counties')).toBe(
      'Same value as 97.6% of counties',
    );
    // A small tie keeps the usual words: rank 19 of 42 with 3 tied is 48.8 % below and 43.9 % above.
    expect(
      percentileWords({ rank: 19, of: 42, tied: 3, percentile: 48.8 }, undefined, 'counties'),
    ).toBe('Higher than 48.8% of counties');
    expect(
      percentileWords({ rank: 1, of: 5, tied: 1, percentile: 75 }, undefined, 'counties'),
    ).toBe('Higher than 75% of counties');
  });

  it('says nothing without a percentile', () => {
    expect(percentileWords(at(1, 1), undefined, 'regions')).toBeNull();
    expect(percentileWords(null, undefined, 'regions')).toBeNull();
  });
});

describe('bandRankWords', () => {
  const band = { from: 1512, to: 2480, period: '2026' };

  it('names the rank, the counted places, the band and its year', () => {
    expect(bandRankWords({ bandRank: 4, bandOf: 636, of: 3181 }, band, undefined, '636 UATs')).toBe(
      '4th highest of 636 UATs with 1,512–2,480 inhabitants (2026)',
    );
    expect(
      bandRankWords({ bandRank: 22, bandOf: 636, of: 3181 }, band, 'higher-is-better', '636 UATs'),
    ).toBe('22nd best of 636 UATs with 1,512–2,480 inhabitants (2026)');
  });

  it('says best or highest for rank 1', () => {
    expect(
      bandRankWords({ bandRank: 1, bandOf: 636, of: 3181 }, band, 'lower-is-better', '636 UATs'),
    ).toBe('Best of 636 UATs with 1,512–2,480 inhabitants (2026)');
    expect(bandRankWords({ bandRank: 1, bandOf: 636, of: 3181 }, band, undefined, '636 UATs')).toBe(
      'Highest of 636 UATs with 1,512–2,480 inhabitants (2026)',
    );
  });

  it('says nothing when many places share the value: every one of them would be the highest', () => {
    const latest = { bandRank: 1, bandOf: 637, of: 3181 };
    expect(bandRankWords({ ...latest, tied: 3176 }, band, undefined, '637 UATs')).toBeNull();
    expect(bandRankWords({ ...latest, tied: 40 }, band, undefined, '637 UATs')).toContain(
      'Highest of 637 UATs',
    );
  });

  it('says nothing without a band or a band rank', () => {
    expect(
      bandRankWords({ bandRank: 4, bandOf: 636, of: 3181 }, null, undefined, '636 UATs'),
    ).toBeNull();
    expect(bandRankWords({ of: 3181 }, band, undefined, '')).toBeNull();
  });
});

describe('stripLayout', () => {
  it('is linear from min to max without outliers', () => {
    const layout = stripLayout([10, 20, 30, 40, 50])!;
    expect(layout.below).toBe(0);
    expect(layout.above).toBe(0);
    expect(layout.x(10)).toBe(0);
    expect(layout.x(30)).toBe(0.5);
    expect(layout.x(50)).toBe(1);
  });

  it('draws far-out values (beyond Q3 + 3 × IQR) in a compressed end zone after a break', () => {
    // Q1 = 2.25, Q3 = 4.75, IQR = 2.5: the upper fence is 12.25, so 1000 is far out.
    const layout = stripLayout([1, 2, 3, 4, 5, 1000])!;
    expect(layout.above).toBe(1);
    expect(layout.below).toBe(0);
    expect(layout.hi).toBe(5);
    expect(layout.x(1)).toBe(0);
    expect(layout.x(5)).toBeCloseTo(1 - BEYOND_ZONE - BREAK_GAP);
    expect(layout.x(1000)).toBe(1);
    expect(layout.x(5)).toBeLessThan(layout.x(1000) - BEYOND_ZONE);
  });

  it('compresses low outliers too', () => {
    const layout = stripLayout([-1000, 1, 2, 3, 4, 5])!;
    expect(layout.below).toBe(1);
    expect(layout.x(-1000)).toBe(0);
    expect(layout.x(1)).toBeCloseTo(BEYOND_ZONE + BREAK_GAP);
  });

  it('keeps the reference inside the linear part', () => {
    const layout = stripLayout([1, 2, 3, 4, 5, 1000], 20)!;
    expect(layout.hi).toBe(20);
    expect(layout.x(20)).toBeCloseTo(1 - BEYOND_ZONE - BREAK_GAP);
  });

  it('calls nothing an outlier among fewer than five values or equal quartiles', () => {
    expect(stripLayout([1, 2, 1000])!.above).toBe(0);
    expect(stripLayout([5, 5, 5, 5, 5])!.x(5)).toBe(0.5);
    expect(stripLayout([])).toBeNull();
  });
});
