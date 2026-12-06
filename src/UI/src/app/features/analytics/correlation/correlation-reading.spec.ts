import {
  niceStep,
  readAgreement,
  readCorrelation,
  ReadingPoint,
  readThreeWay,
  readWithinGroups,
  threeWayEffect,
  trendStep,
} from './correlation-reading';
import { pearson } from '../../../shared/analytics/stats';

function points(pairs: readonly (readonly [number, number])[]): ReadingPoint[] {
  return pairs.map(([x, y], i) => ({ id: `P${i}`, name: `Place ${i}`, x, y }));
}

describe('Correlation reading', () => {
  it('rounds a step to 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(4200)).toBe(5000);
    expect(niceStep(1.4)).toBe(1);
    expect(niceStep(1.6)).toBe(2);
    expect(niceStep(0.03)).toBe(0.02);
    expect(niceStep(8)).toBe(10);
    expect(niceStep(0)).toBe(1);
  });

  it('is undefined for too few places or no variation', () => {
    expect(
      readCorrelation(
        points([
          [1, 1],
          [2, 2],
        ]),
      ),
    ).toBeNull();
    expect(
      readCorrelation(
        points([
          [1, 1],
          [1, 2],
          [1, 3],
        ]),
      ),
    ).toBeNull();
  });

  it('gives the trend over a round step of X', () => {
    const reading = readCorrelation(
      points([
        [0, 1],
        [8, 17],
        [16, 33],
        [24, 49],
        [32, 65],
      ]),
    )!;
    expect(reading.r).toBeCloseTo(1, 10);
    expect(reading.fit.slope).toBeCloseTo(2, 10);
    // X's standard deviation is about 11: the step is 10, over which Y rises by 20.
    expect(reading.step.x).toBe(10);
    expect(reading.step.y).toBeCloseTo(20, 10);
    expect(reading.above).toEqual([]);
    expect(reading.below).toEqual([]);
  });

  it('gives the trend over a doubling of X on a log X axis, and as a % change on a log Y axis', () => {
    const fit = { slope: 1, intercept: 0 };
    // Linear: a round step of X and Y's change over it.
    expect(trendStep(fit, 11)).toEqual({ x: 10, y: 10, doubling: false, yPercent: null });
    // Log X: X twice as large goes with Y higher by slope × log10 2.
    const logX = trendStep({ slope: 3, intercept: 0 }, 0.4, { logX: true });
    expect(logX.doubling).toBe(true);
    expect(logX.x).toBe(2);
    expect(logX.y).toBeCloseTo(3 * Math.log10(2), 10);
    expect(logX.yPercent).toBeNull();
    // Log–log with slope 1: Y doubles too (+100 %).
    expect(trendStep(fit, 0.4, { logX: true, logY: true }).yPercent).toBeCloseTo(100, 10);
    // Log Y only: a step of X multiplies Y by 10^(slope × step).
    expect(trendStep({ slope: 0.01, intercept: 0 }, 11, { logY: true }).yPercent).toBeCloseTo(
      (10 ** 0.1 - 1) * 100,
      10,
    );
  });

  it('names the places far from the line, farthest first', () => {
    const pairs: [number, number][] = Array.from({ length: 30 }, (_, i) => [i, i + (i % 2) * 0.5]);
    pairs[10] = [10, 25];
    pairs[20] = [20, 2];
    const reading = readCorrelation(points(pairs))!;
    expect(reading.above.map((o) => o.name)).toEqual(['Place 10']);
    expect(reading.below.map((o) => o.name)).toEqual(['Place 20']);
    expect(reading.above[0].residual).toBeGreaterThanOrEqual(2);
    expect(reading.below[0].residual).toBeLessThanOrEqual(-2);
  });

  it('finds the one place that drives r, and says r and ρ disagree', () => {
    // A cloud with no pattern, plus one extreme place.
    const pairs: [number, number][] = [
      [1, 5],
      [2, 3],
      [3, 6],
      [4, 2],
      [5, 4],
      [6, 6],
      [7, 3],
      [8, 5],
      [9, 2],
      [10, 4],
      [100, 100],
    ];
    const reading = readCorrelation(points(pairs))!;
    expect(reading.influential?.point.name).toBe('Place 10');
    const without = pearson(
      pairs.slice(0, -1).map((p) => p[0]),
      pairs.slice(0, -1).map((p) => p[1]),
    )!.r;
    expect(reading.influential?.rWithout).toBeCloseTo(without, 10);
    expect(reading.rankDiffers).toBe(true);
    // Ten places out of eleven sit in the lowest tenth of X's range.
    expect(reading.crowded).toEqual({ axis: 'x', share: 10 / 11 });
  });

  it('reports nothing special for an even, moderate cloud', () => {
    const pairs: [number, number][] = Array.from({ length: 40 }, (_, i) => [i, i + ((i * 7) % 11)]);
    const reading = readCorrelation(points(pairs))!;
    expect(reading.influential).toBeNull();
    expect(reading.rankDiffers).toBe(false);
    expect(reading.crowded).toBeNull();
  });

  it('says what holding Z fixed does to the X–Y association', () => {
    expect(threeWayEffect(0.7, 0.2)).toBe('explains');
    expect(threeWayEffect(0.2, 0.6)).toBe('hides');
    expect(threeWayEffect(0.5, -0.3)).toBe('reverses');
    expect(threeWayEffect(0.5, 0.45)).toBe('little');
    // A sign below 0.1 is not a direction.
    expect(threeWayEffect(0.05, -0.05)).toBe('little');
  });

  it('reads three indicators: X and Y both follow Z, so Z explains their association', () => {
    // z drives both x and y; their own variations are unrelated (alternating signs).
    const pts = Array.from({ length: 40 }, (_, i) => ({
      id: `P${i}`,
      name: `Place ${i}`,
      z: i,
      x: i + (i % 2 ? 3 : -3),
      y: i + (i % 4 < 2 ? 3 : -3),
    }));
    const t = readThreeWay(pts)!;
    expect(t.n).toBe(40);
    expect(t.rxy).toBeGreaterThan(0.9);
    expect(Math.abs(t.partial!)).toBeLessThan(0.2);
    expect(t.effect).toBe('explains');
    expect(t.rSquaredXZ!).toBeGreaterThanOrEqual(t.rSquaredX);
    expect(readThreeWay(pts.slice(0, 2))).toBeNull();
  });
});

describe('Agreement reading (two sources)', () => {
  it('counts places on, above and below the line y = x and names the farthest', () => {
    const a = readAgreement(
      points([
        [10, 10],
        [10, 14],
        [20, 50],
        [30, 31],
        [40, 35],
        [50, 10],
        [60, 61],
        [70, 71],
        [80, 20],
      ]),
    )!;
    expect(a.n).toBe(9);
    expect(a.same).toBe(1);
    expect(a.above).toBe(5);
    expect(a.below).toBe(3);
    expect(a.same + a.above + a.below).toBe(a.n);
    // Largest Y − X first, at most three each side.
    expect(a.farAbove.map((p) => p.name)).toEqual(['Place 2', 'Place 1', 'Place 3']);
    expect(a.farBelow.map((p) => p.name)).toEqual(['Place 8', 'Place 5', 'Place 4']);
  });

  it('is null without places', () => {
    expect(readAgreement([])).toBeNull();
  });

  it('reads two identical series as full agreement', () => {
    const a = readAgreement(
      points([
        [1, 1],
        [2, 2],
        [3, 3],
      ]),
    )!;
    expect(a).toMatchObject({ same: 3, above: 0, below: 0, farAbove: [], farBelow: [] });
  });
});

describe('readWithinGroups', () => {
  // Three groups of 8 places; inside A and B y falls with x, inside C it rises; across all places y rises.
  const ps: ReadingPoint[] = [
    ...Array.from({ length: 8 }, (_, i) => ({ id: `A${i}`, name: `A${i}`, x: i, y: 20 - i })),
    ...Array.from({ length: 8 }, (_, i) => ({ id: `B${i}`, name: `B${i}`, x: 20 + i, y: 40 - i })),
    ...Array.from({ length: 8 }, (_, i) => ({ id: `C${i}`, name: `C${i}`, x: 40 + i, y: 50 + i })),
  ];
  const groupOf = (id: string) => id[0];

  it('counts the groups whose r has the sign of r across all places, and says when most go the other way', () => {
    expect(
      pearson(
        ps.map((p) => p.x),
        ps.map((p) => p.y),
      )!.r,
    ).toBeGreaterThan(0.1);
    const w = readWithinGroups(ps, groupOf)!;
    expect(w).toMatchObject({ groups: 3, same: 1, opposite: 2, reversed: true });
    expect(w.byGroup.map((g) => g.group)).toEqual(['A', 'B', 'C']);
  });

  it('is not reversed when only half or fewer go the other way', () => {
    const fewer = ps.filter((p) => p.id[0] !== 'B');
    const w = readWithinGroups(fewer, groupOf)!;
    expect(w).toMatchObject({ groups: 2, same: 1, opposite: 1, reversed: false });
  });

  it('is null with fewer than two groups of 8, or when r across all places has no direction', () => {
    expect(readWithinGroups(ps.slice(0, 8), groupOf)).toBeNull();
    expect(readWithinGroups(ps, () => null)).toBeNull();
    const flat = points([
      [1, 1],
      [2, 3],
      [3, 1],
      [4, 3],
    ]);
    expect(readWithinGroups(flat, () => 'A', 2)).toBeNull();
  });
});
