import {
  boxOverlap,
  foldGroups,
  groupStats,
  jitter,
  OTHER_GROUP,
  overlapShare,
  quantile,
  sizeBands,
  withinBandMedians,
} from './groups';

describe('groups (wave 19, agent G)', () => {
  it('interpolates quantiles between the closest ranks', () => {
    const sorted = [1, 2, 3, 4];
    expect(quantile(sorted, 0)).toBe(1);
    expect(quantile(sorted, 0.25)).toBeCloseTo(1.75);
    expect(quantile(sorted, 0.5)).toBe(2.5);
    expect(quantile(sorted, 0.75)).toBeCloseTo(3.25);
    expect(quantile(sorted, 1)).toBe(4);
    expect(quantile([7], 0.25)).toBe(7);
    expect(quantile([], 0.5)).toBeNaN();
  });

  it('gives a group its count, quartiles and extremes, whatever the order of its values', () => {
    // Saligny allocations per inhabitant of five communes (lei), rounded, out of order.
    const stats = groupStats([4190.7, 2502.1, 6322.2, 3971.6, 2399.6]);
    expect(stats).toEqual({
      n: 5,
      min: 2399.6,
      q1: 2502.1,
      median: 3971.6,
      q3: 4190.7,
      max: 6322.2,
    });
    expect(groupStats([])).toBeNull();
    expect(groupStats([NaN, 3])?.n).toBe(1);
  });

  it('splits places into equal-count population bands, smallest first, and lists those without one', () => {
    const population = new Map([
      ['a', 100],
      ['b', 900],
      ['c', 300],
      ['d', 500],
      ['e', 700],
      ['f', 200],
      ['g', 0],
    ]);
    const banding = sizeBands(
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      (id) => population.get(id),
      3,
    );
    expect(banding.bands.map((b) => b.ids)).toEqual([
      ['a', 'f'],
      ['c', 'd'],
      ['e', 'b'],
    ]);
    expect(banding.bands.map((b) => [b.from, b.to])).toEqual([
      [100, 200],
      [300, 500],
      [700, 900],
    ]);
    expect(banding.bandOf.get('b')).toBe(2);
    expect(banding.missing).toEqual(['g', 'h']);
  });

  it('never makes an empty band and does not depend on the input order', () => {
    const pop = (id: string) => ({ x: 5, y: 5, z: 1 })[id];
    const one = sizeBands(['x', 'y', 'z'], pop, 5);
    const two = sizeBands(['z', 'y', 'x'], pop, 5);
    expect(one.bands.length).toBe(3);
    expect(one.bands.map((b) => b.ids)).toEqual(two.bands.map((b) => b.ids));
    expect(sizeBands([], pop).bands).toEqual([]);
  });

  it('orders groups by their number of places and folds the small ones into Other, counted', () => {
    const folded = foldGroups<string>([
      ['PNL', ['1', '2', '3', '4', '5', '6']],
      ['PSD', ['7', '8', '9', '10', '11', '12', '13']],
      ['tiny', ['14', '15']],
      ['empty', []],
      ['small', ['16']],
    ]);
    expect(folded.groups.map((g) => g.key)).toEqual(['PSD', 'PNL', OTHER_GROUP]);
    expect(folded.groups[2].ids).toEqual(['14', '15', '16']);
    expect(folded.folded).toBe(2);
  });

  it('keeps the given order for ordered groups such as size bands', () => {
    const folded = foldGroups<number>(
      [
        [0, ['a', 'b', 'c', 'd', 'e']],
        [1, ['f', 'g', 'h', 'i', 'j', 'k']],
      ],
      5,
      true,
    );
    expect(folded.groups.map((g) => g.key)).toEqual([0, 1]);
    expect(folded.folded).toBe(0);
  });

  it('says how a box sits against the reference box, in position words only', () => {
    const reference = { q1: 10, q3: 20 };
    expect(boxOverlap(reference, reference, true)).toBe('same');
    expect(boxOverlap({ q1: 15, q3: 30 }, reference)).toBe('overlap');
    expect(boxOverlap({ q1: 20, q3: 30 }, reference)).toBe('overlap');
    expect(boxOverlap({ q1: 21, q3: 30 }, reference)).toBe('above');
    expect(boxOverlap({ q1: 1, q3: 9 }, reference)).toBe('below');
  });

  it('measures the share of the narrower box the two boxes have in common', () => {
    expect(overlapShare({ q1: 10, q3: 20 }, { q1: 15, q3: 40 })).toBeCloseTo(0.5);
    expect(overlapShare({ q1: 12, q3: 14 }, { q1: 10, q3: 20 })).toBe(1);
    expect(overlapShare({ q1: 0, q3: 5 }, { q1: 10, q3: 20 })).toBe(0);
    expect(overlapShare({ q1: 3, q3: 3 }, { q1: 3, q3: 3 })).toBe(1);
  });

  it('gives each group its median inside each size band', () => {
    const values = new Map([
      ['a', 1],
      ['b', 3],
      ['c', 10],
      ['d', 20],
      ['e', 5],
    ]);
    const bandOf = new Map([
      ['a', 0],
      ['b', 0],
      ['c', 1],
      ['d', 1],
      ['e', 1],
    ]);
    const cells = withinBandMedians(
      [{ ids: ['a', 'c', 'x'] }, { ids: ['b', 'd', 'e'] }],
      bandOf,
      (id) => values.get(id),
      2,
    );
    expect(cells).toEqual([
      [
        { band: 0, n: 1, median: 1 },
        { band: 1, n: 1, median: 10 },
      ],
      [
        { band: 0, n: 1, median: 3 },
        { band: 1, n: 2, median: 12.5 },
      ],
    ]);
  });

  it('places a dot inside its row the same way every time', () => {
    const a = jitter('RO_1017');
    expect(jitter('RO_1017')).toBe(a);
    expect(Math.abs(a)).toBeLessThan(0.3);
    expect(jitter('RO_1213')).not.toBe(a);
  });
});
