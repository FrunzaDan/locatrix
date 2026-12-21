import {
  classIndex,
  leaveOneOutR,
  linearFit,
  median,
  medianOrNull,
  partialCorrelation,
  pearson,
  percentChange,
  quantileBreaks,
  ranks,
  rSquaredTwoPredictors,
  spearman,
  standardDeviation,
  withinGroupR,
} from './stats';

describe('stats', () => {
  it('computes a perfect positive and negative correlation', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])?.r).toBeCloseTo(1, 10);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])?.r).toBeCloseTo(-1, 10);
  });

  it('returns null for too few points or zero variance', () => {
    expect(pearson([1, 2], [1, 2])).toBeNull();
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it('computes a known correlation coefficient', () => {
    // r for this classic small sample is 0.7746 (computed independently).
    const result = pearson([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]);
    expect(result?.r).toBeCloseTo(0.7746, 4);
    expect(result?.n).toBe(5);
  });

  it('computes median for odd and even sizes, and none for no values', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
    expect(medianOrNull([4, 1, 3, 2])).toBe(2.5);
    expect(medianOrNull([])).toBeNull();
  });

  it('builds quantile breaks without duplicate classes', () => {
    const breaks = quantileBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5);
    expect(breaks).toEqual([3, 5, 7, 9]);
    expect(quantileBreaks([5, 5, 5, 5], 4)).toEqual([]);
  });

  it('assigns values to classes', () => {
    const breaks = [3, 5, 7, 9];
    expect(classIndex(1, breaks)).toBe(0);
    expect(classIndex(3, breaks)).toBe(1);
    expect(classIndex(10, breaks)).toBe(4);
  });

  it('computes percent change and guards against zero base', () => {
    expect(percentChange(100, 110)).toBeCloseTo(10);
    expect(percentChange(0, 5)).toBeNull();
    expect(percentChange(undefined, 5)).toBeNull();
  });

  it('ranks with ties sharing their mean rank', () => {
    expect(ranks([10, 30, 20, 30])).toEqual([1, 3.5, 2, 3.5]);
    expect(ranks([])).toEqual([]);
  });

  it('gives Spearman ρ = 1 for any steady rise, where Pearson r is lower', () => {
    const xs = [1, 2, 3, 4, 5];
    const ys = xs.map((x) => x ** 4);
    expect(spearman(xs, ys)).toBeCloseTo(1, 10);
    expect(pearson(xs, ys)!.r).toBeLessThan(0.95);
    expect(spearman([1, 2], [1, 2])).toBeNull();
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it('fits the least-squares line', () => {
    const fit = linearFit([0, 1, 2, 3], [1, 3, 5, 7])!;
    expect(fit.slope).toBeCloseTo(2, 10);
    expect(fit.intercept).toBeCloseTo(1, 10);
    expect(linearFit([2, 2, 2], [1, 2, 3])).toBeNull();
    expect(linearFit([1], [1])).toBeNull();
  });

  it('computes r without each point, as a direct recomputation would', () => {
    const xs = [1, 2, 3, 4, 5, 30];
    const ys = [2, 1, 4, 3, 5, 40];
    const loo = leaveOneOutR(xs, ys);
    xs.forEach((_, i) => {
      const direct = pearson(
        xs.filter((_, j) => j !== i),
        ys.filter((_, j) => j !== i),
      )!.r;
      expect(loo[i]).toBeCloseTo(direct, 10);
    });
    // Without the extreme pair the association is much weaker.
    expect(loo[5]).toBeLessThan(pearson(xs, ys)!.r - 0.1);
    expect(leaveOneOutR([1, 2, 3], [1, 2, 3]).every(Number.isNaN)).toBe(true);
  });

  it('removes a shared third factor with the partial correlation', () => {
    // x and y both follow z and nothing else: their partial correlation given z is 0.
    expect(partialCorrelation(0.64, 0.8, 0.8)).toBeCloseTo(0, 10);
    // z unrelated to both: the partial correlation is r itself.
    expect(partialCorrelation(0.5, 0, 0)).toBeCloseTo(0.5, 10);
    expect(partialCorrelation(0.5, 1, 0.5)).toBeNull();
  });

  it('computes R² of y on two predictors from the pairwise correlations', () => {
    // Independent predictors add up their r².
    expect(rSquaredTwoPredictors(0.6, 0, 0.3)).toBeCloseTo(0.45, 10);
    // A second predictor that only repeats the first adds nothing.
    expect(rSquaredTwoPredictors(0.6, 1 - 1e-9, 0.6)).toBeCloseTo(0.36, 6);
    expect(rSquaredTwoPredictors(0.6, 1, 0.6)).toBeNull();
  });
});

describe('standardDeviation', () => {
  it('divides by n (the population SD)', () => {
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(standardDeviation([])).toBeNaN();
  });
});

describe('withinGroupR', () => {
  // Two groups of 8: inside each, y falls as x rises; the second group sits higher on both.
  const xs = [1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18];
  const ys = [18, 17, 16, 15, 14, 13, 12, 11, 28, 27, 26, 25, 24, 23, 22, 21];
  const groups = [...Array(8).fill('A'), ...Array(8).fill('B')];

  it('gives r inside each group, in the order the groups first appear', () => {
    expect(pearson(xs, ys)!.r).toBeGreaterThan(0);
    const result = withinGroupR(xs, ys, groups);
    expect(result.map((g) => g.group)).toEqual(['A', 'B']);
    expect(result.map((g) => g.n)).toEqual([8, 8]);
    for (const g of result) {
      expect(g.r).toBeCloseTo(-1, 10);
    }
  });

  it('leaves out places in no group, groups below the minimum size and groups where a value does not vary', () => {
    const someNone = groups.map((g, i) => (i === 0 ? null : g));
    expect(withinGroupR(xs, ys, someNone).map((g) => g.group)).toEqual(['B']);
    expect(withinGroupR(xs, ys, groups, 9)).toEqual([]);
    const flat = ys.map((y, i) => (i < 8 ? 5 : y));
    expect(withinGroupR(xs, flat, groups).map((g) => g.group)).toEqual(['B']);
  });

  it('refuses inputs of different lengths', () => {
    expect(() => withinGroupR([1, 2], [1, 2], ['A'])).toThrow();
  });
});
