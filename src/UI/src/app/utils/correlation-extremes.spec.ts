import { alphabetical, farthestFromTrend } from './correlation-extremes';
import { ReadingPoint } from './correlation-reading';

function points(pairs: readonly (readonly [number, number])[]): ReadingPoint[] {
  return pairs.map(([x, y], i) => ({ id: `P${i}`, name: `Place ${i}`, x, y }));
}

describe('farthestFromTrend', () => {
  // The line y = x: the distance of each place is y − x.
  const fit = { slope: 1, intercept: 0 };

  it('lists the places furthest above and below the line, farthest first, at most three each', () => {
    const ps = points([
      [1, 5], // +4
      [2, 2], // on the line
      [3, 1], // −2
      [4, 6], // +2
      [5, 4.5], // −0.5
      [6, 9], // +3
      [7, 7.5], // +0.5
      [8, 1], // −7
    ]);
    const { above, below } = farthestFromTrend(ps, fit);
    expect(above.map((p) => p.id)).toEqual(['P0', 'P5', 'P3']);
    expect(below.map((p) => p.id)).toEqual(['P7', 'P2', 'P4']);
  });

  it('leaves a place on the line out and keeps the order of ties', () => {
    const ps = points([
      [1, 2],
      [2, 3],
      [3, 3],
    ]);
    const { above, below } = farthestFromTrend(ps, fit, 5);
    expect(above.map((p) => p.id)).toEqual(['P0', 'P1']);
    expect(below).toEqual([]);
  });

  it('counts a place off the line only by more than rounding', () => {
    const ps = points([
      [1, 1 + 1e-12],
      [2, 2 - 1e-12],
      [3, 3.5],
    ]);
    const { above, below } = farthestFromTrend(ps, fit);
    expect(above.map((p) => p.id)).toEqual(['P2']);
    expect(below).toEqual([]);
  });

  it('uses the fit as given (an intercept and a slope)', () => {
    const ps = points([
      [0, 11],
      [10, 25],
    ]);
    // y = 10 + 2x: P0 is 1 above, P1 5 below.
    const { above, below } = farthestFromTrend(ps, { slope: 2, intercept: 10 }, 1);
    expect(above.map((p) => p.id)).toEqual(['P0']);
    expect(below.map((p) => p.id)).toEqual(['P1']);
  });
});

describe('alphabetical', () => {
  it('orders places by name in the locale, without changing the list it was given', () => {
    const given = [{ name: 'Vâlcea' }, { name: 'Argeș' }, { name: 'Brașov' }];
    expect(alphabetical(given, 'ro').map((p) => p.name)).toEqual(['Argeș', 'Brașov', 'Vâlcea']);
    expect(given[0].name).toBe('Vâlcea');
  });
});
