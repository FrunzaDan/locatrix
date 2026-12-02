import { classIndex, median, pearson, percentChange, quantileBreaks } from './stats';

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

  it('computes median for odd and even sizes', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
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
});
