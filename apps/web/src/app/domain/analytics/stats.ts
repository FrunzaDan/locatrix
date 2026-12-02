/** Small, dependency-free statistics used by Analytics and map classification. */

export interface Correlation {
  /** Pearson correlation coefficient in [-1, 1]. */
  readonly r: number;
  readonly rSquared: number;
  readonly n: number;
}

/** Pearson correlation; null when fewer than 3 pairs or zero variance. */
export function pearson(xs: readonly number[], ys: readonly number[]): Correlation | null {
  if (xs.length !== ys.length) {
    throw new Error('pearson: inputs must have the same length');
  }
  const n = xs.length;
  if (n < 3) {
    return null;
  }
  const meanX = mean(xs);
  const meanY = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) {
    return null;
  }
  const r = sxy / Math.sqrt(sxx * syy);
  return { r, rSquared: r * r, n };
}

export function mean(values: readonly number[]): number {
  return values.length === 0 ? NaN : values.reduce((s, v) => s + v, 0) / values.length;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) {
    return NaN;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Quantile class breaks: returns the upper bound of each class except the last (classes - 1 values),
 * deduplicated so that equal values never create empty classes.
 */
export function quantileBreaks(values: readonly number[], classes: number): number[] {
  if (values.length === 0 || classes < 2) {
    return [];
  }
  const sorted = [...values].sort((a, b) => a - b);
  const breaks: number[] = [];
  for (let i = 1; i < classes; i++) {
    const q = sorted[Math.min(sorted.length - 1, Math.floor((i * sorted.length) / classes))];
    if (breaks.at(-1) !== q && q !== sorted[0]) {
      breaks.push(q);
    }
  }
  return breaks;
}

/** Index of the class a value falls into, given breaks from {@link quantileBreaks}. */
export function classIndex(value: number, breaks: readonly number[]): number {
  let i = 0;
  while (i < breaks.length && value >= breaks[i]) {
    i++;
  }
  return i;
}

/** Relative change in percent, or null when the base is zero/missing. */
export function percentChange(from: number | undefined, to: number | undefined): number | null {
  if (from === undefined || to === undefined || from === 0) {
    return null;
  }
  return ((to - from) / Math.abs(from)) * 100;
}
