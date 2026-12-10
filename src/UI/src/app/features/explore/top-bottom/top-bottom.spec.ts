import { GeoValueRow } from '../../../shared/ui/geo-value-table/geo-value-table.component';
import { nextSince, ranksOf, topBottom } from './top-bottom';

function rows(values: readonly (number | null)[], ranked = true): GeoValueRow[] {
  const order = values
    .map((v, i) => ({ v, i }))
    .filter((x) => x.v !== null)
    .sort((a, b) => (b.v as number) - (a.v as number));
  const rank = new Map(order.map((x, k) => [x.i, k + 1]));
  return values.map((v, i) => ({
    id: `P${i}`,
    name: `Place ${i}`,
    value: v,
    rank: ranked && v !== null ? (rank.get(i) ?? null) : null,
  }));
}

describe('topBottom', () => {
  it('takes the five best ranked and the five worst ranked places, in rank order', () => {
    const result = topBottom(rows([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]))!;
    expect(result.total).toBe(12);
    expect(result.top.map((b) => b.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(result.bottom.map((b) => b.rank)).toEqual([8, 9, 10, 11, 12]);
    expect(result.top[0].id).toBe('P11');
    expect(result.bottom.at(-1)!.id).toBe('P0');
  });

  it('shows every place in one list when they fit, and nothing below two ranked places', () => {
    const few = topBottom(rows([1, 2, 3, 4]))!;
    expect(few.top.length).toBe(4);
    expect(few.bottom).toEqual([]);
    expect(topBottom(rows([5]))).toBeNull();
    expect(topBottom(rows([5, 6], false))).toBeNull();
  });

  it('leaves out places without a rank or a value (coverage gaps)', () => {
    const result = topBottom([
      { id: 'A', name: 'A', value: 10, rank: 1 },
      { id: 'B', name: 'B', value: null, rank: null },
      { id: 'C', name: 'C', value: 5, rank: null },
      { id: 'D', name: 'D', value: 4, rank: 2 },
    ])!;
    expect(result.top.map((b) => b.id)).toEqual(['A', 'D']);
    expect(result.total).toBe(2);
  });

  it('draws bars from zero, or from the lowest value when one is negative', () => {
    const plain = topBottom(rows([50, 100]))!;
    expect(plain.fromZero).toBe(true);
    expect(plain.top.map((b) => b.share)).toEqual([1, 0.5]);
    const signed = topBottom(rows([-10, 10, 30]))!;
    expect(signed.fromZero).toBe(false);
    expect(signed.top.map((b) => b.share)).toEqual([1, 0.5, 0]);
  });

  it('counts ranks moved against the ranks before; a place not ranked then has no move', () => {
    const before = new Map([
      ['P0', 1],
      ['P1', 2],
    ]);
    const result = topBottom(rows([10, 20, 30]), before)!;
    const move = new Map(result.top.map((b) => [b.id, b.move]));
    expect(move.get('P1')).toBe(0);
    expect(move.get('P0')).toBe(-2);
    expect(move.get('P2')).toBeNull();
  });
});

describe('nextSince', () => {
  const ranks = new Map([['A', 1]]);
  it('starts counting at a period change, keeps it while values arrive and forgets it for another ranking', () => {
    const first = { key: 'k', period: '2020', ranks };
    const second = { key: 'k', period: '2021', ranks: new Map<string, number>() };
    const since = nextSince(second, first, null);
    expect(since).toEqual({ period: '2020', ranks });
    const loaded = { key: 'k', period: '2021', ranks: new Map([['A', 2]]) };
    expect(nextSince(loaded, second, since)).toBe(since);
    expect(nextSince({ ...loaded, key: 'other' }, loaded, since)).toBeNull();
    expect(nextSince(first, undefined, since)).toBeNull();
  });

  it('skips a period whose values never arrived', () => {
    const empty = { key: 'k', period: '2021', ranks: new Map<string, number>() };
    const since = { period: '2020', ranks };
    expect(nextSince({ key: 'k', period: '2022', ranks }, empty, since)).toBe(since);
  });
});

describe('ranksOf', () => {
  it('keeps ranked rows with a value only', () => {
    expect([...ranksOf(rows([3, null, 1])).entries()]).toEqual([
      ['P0', 1],
      ['P2', 2],
    ]);
  });
});
