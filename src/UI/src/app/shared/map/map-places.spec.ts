import { placeRank, placeSummary, rankedPlaceIds, stepPlace } from './map-places';

describe('map places (keyboard order and what the map says)', () => {
  const values = new Map([
    ['A', 100],
    ['B', 300],
    ['C', 200],
  ]);

  it('ranks the highest first, or the best first for an indicator with a direction', () => {
    expect(rankedPlaceIds(values)).toEqual(['B', 'C', 'A']);
    expect(rankedPlaceIds(values, 'higher-is-better')).toEqual(['B', 'C', 'A']);
    expect(rankedPlaceIds(values, 'lower-is-better')).toEqual(['A', 'C', 'B']);
  });

  it('gives a place its rank, and none without a value', () => {
    const ranked = rankedPlaceIds(values, 'lower-is-better');
    expect(placeRank(ranked, 'C', 'lower-is-better')).toEqual({ rank: 2, of: 3, order: 'best' });
    expect(placeRank(ranked, 'A')).toEqual({ rank: 1, of: 3, order: 'highest' });
    expect(placeRank(ranked, 'Z')).toBeNull();
  });

  it('gives tied values the better shared rank (1, 2, 2, 4)', () => {
    const tied = new Map([
      ['A', 5],
      ['B', 3],
      ['C', 3],
      ['D', 1],
    ]);
    const ranked = rankedPlaceIds(tied);
    expect(['A', 'B', 'C', 'D'].map((id) => placeRank(ranked, id, undefined, tied)?.rank)).toEqual([
      1, 2, 2, 4,
    ]);
  });

  it('steps through the places in order, wrapping around, from the selection or from either end', () => {
    const ranked = ['B', 'C', 'A'];
    expect(stepPlace(ranked, null, 1)).toBe('B');
    expect(stepPlace(ranked, null, -1)).toBe('A');
    expect(stepPlace(ranked, 'B', 1)).toBe('C');
    expect(stepPlace(ranked, 'A', 1)).toBe('B');
    expect(stepPlace(ranked, 'B', -1)).toBe('A');
    expect(stepPlace(ranked, 'unknown', 1)).toBe('B');
    expect(stepPlace([], null, 1)).toBeNull();
  });

  it('says a place in one sentence with its value lines and its rank in words', () => {
    expect(
      placeSummary('North', ['100 people', 'Worse than Testland (300 people)'], {
        rank: 2,
        of: 2,
        order: 'highest',
      }),
    ).toBe('North: 100 people; Worse than Testland (300 people); 2nd highest of 2.');
    expect(placeSummary('North', ['No data'], null)).toBe('North: No data.');
    expect(placeSummary('North', [], null)).toBe('North.');
  });
});
