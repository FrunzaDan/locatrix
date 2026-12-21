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

/** Population standard deviation (divides by n, as the correlation reading's distances use); NaN for no values. */
export function standardDeviation(values: readonly number[]): number {
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) ** 2, 0) / values.length);
}

/** The middle value (the mean of the two middle ones for an even count); NaN for no values. Sorts a typed copy: fast. */
export function median(values: readonly number[]): number {
  if (values.length === 0) {
    return NaN;
  }
  const sorted = Float64Array.from(values).sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** {@link median}, null for no values. */
export function medianOrNull(values: readonly number[]): number | null {
  return values.length === 0 ? null : median(values);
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

/** Ranks from 1 (smallest), ties sharing the mean of their ranks (as Spearman's ρ needs). */
export function ranks(values: readonly number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const result = new Array<number>(values.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) {
      j++;
    }
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      result[order[k][1]] = rank;
    }
    i = j + 1;
  }
  return result;
}

/**
 * Spearman's rank correlation ρ: Pearson's r of the ranks. Follows any steady rise or fall (also a curved one) and is
 * not pulled by a few extreme values; null when fewer than 3 pairs or no variation.
 */
export function spearman(xs: readonly number[], ys: readonly number[]): number | null {
  if (xs.length !== ys.length) {
    throw new Error('spearman: inputs must have the same length');
  }
  return pearson(ranks(xs), ranks(ys))?.r ?? null;
}

export interface LinearFit {
  /** Change of y for one unit more of x. */
  readonly slope: number;
  readonly intercept: number;
}

/** Least-squares line y = intercept + slope · x; null when fewer than 2 pairs or x does not vary. */
export function linearFit(xs: readonly number[], ys: readonly number[]): LinearFit | null {
  if (xs.length !== ys.length) {
    throw new Error('linearFit: inputs must have the same length');
  }
  if (xs.length < 2) {
    return null;
  }
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
  }
  if (sxx === 0) {
    return null;
  }
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

/**
 * Pearson's r without each point in turn (from running sums, so linear in n): `result[i]` is r of all pairs but the
 * i-th, NaN where it is undefined (fewer than 3 pairs left or no variation).
 */
export function leaveOneOutR(xs: readonly number[], ys: readonly number[]): number[] {
  const n = xs.length;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
    sxx += xs[i] * xs[i];
    syy += ys[i] * ys[i];
    sxy += xs[i] * ys[i];
  }
  const m = n - 1;
  return xs.map((x, i) => {
    if (m < 3) {
      return NaN;
    }
    const y = ys[i];
    const ax = sx - x;
    const ay = sy - y;
    const cxy = sxy - x * y - (ax * ay) / m;
    const cxx = sxx - x * x - (ax * ax) / m;
    const cyy = syy - y * y - (ay * ay) / m;
    return cxx > 0 && cyy > 0 ? cxy / Math.sqrt(cxx * cyy) : NaN;
  });
}

/**
 * Partial correlation of x and y with z held fixed: what is left of their association once the part both share with z
 * is removed. From the three pairwise correlations; null when z fully determines x or y.
 */
export function partialCorrelation(rxy: number, rxz: number, ryz: number): number | null {
  const d = (1 - rxz * rxz) * (1 - ryz * ryz);
  return d > 0 ? (rxy - rxz * ryz) / Math.sqrt(d) : null;
}

/**
 * Share of the variation of y that a least-squares plane on x and z accounts for (R² of y ~ x + z), from the three
 * pairwise correlations; null when x and z are perfectly correlated.
 */
export function rSquaredTwoPredictors(rxy: number, rxz: number, ryz: number): number | null {
  const d = 1 - rxz * rxz;
  return d > 0 ? (rxy * rxy + ryz * ryz - 2 * rxy * ryz * rxz) / d : null;
}

/** Pearson's r of one group of places (see {@link withinGroupR}). */
export interface GroupCorrelation {
  readonly group: string;
  readonly r: number;
  readonly n: number;
}

/** Smallest group whose r {@link withinGroupR} computes (wave 19: fewer places say little about a sign). */
export const MIN_GROUP_SIZE = 8;

/**
 * Pearson's r inside each group of places (e.g. the municipalities of each county): `groups[i]` is the group of the
 * i-th pair, null for a pair in no group (left out). Only groups with at least `minSize` pairs and a defined r (both
 * vary) are returned, in the order each group first appears.
 */
export function withinGroupR(
  xs: readonly number[],
  ys: readonly number[],
  groups: readonly (string | null)[],
  minSize: number = MIN_GROUP_SIZE,
): GroupCorrelation[] {
  if (xs.length !== ys.length || xs.length !== groups.length) {
    throw new Error('withinGroupR: inputs must have the same length');
  }
  const members = new Map<string, number[]>();
  groups.forEach((g, i) => {
    if (g !== null) {
      const list = members.get(g);
      if (list) {
        list.push(i);
      } else {
        members.set(g, [i]);
      }
    }
  });
  const result: GroupCorrelation[] = [];
  for (const [group, indices] of members) {
    if (indices.length < Math.max(3, minSize)) {
      continue;
    }
    const c = pearson(
      indices.map((i) => xs[i]),
      indices.map((i) => ys[i]),
    );
    if (c) {
      result.push({ group, r: c.r, n: c.n });
    }
  }
  return result;
}
