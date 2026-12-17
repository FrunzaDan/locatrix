/**
 * The small statistics of the evidence checks (ADR-0091) on typed arrays: a scan of the Relations tab weighs about 200
 * pairs of up to 3,181 places, so ranks avoid comparator calls. Pure, no dependencies.
 */

/** Sorts `keys` ascending in place between `lo` and `hi` (inclusive), moving `idx` along (quicksort, no callbacks). */
function sortPairs(keys: Float64Array, idx: Uint32Array, lo: number, hi: number): void {
  while (hi - lo > 16) {
    const a = keys[lo];
    const b = keys[(lo + hi) >>> 1];
    const c = keys[hi];
    const pivot = a < b ? (b < c ? b : a < c ? c : a) : a < c ? a : b < c ? c : b;
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (keys[i] < pivot) i++;
      while (keys[j] > pivot) j--;
      if (i <= j) {
        const k = keys[i];
        keys[i] = keys[j];
        keys[j] = k;
        const t = idx[i];
        idx[i] = idx[j];
        idx[j] = t;
        i++;
        j--;
      }
    }
    if (j - lo < hi - i) {
      sortPairs(keys, idx, lo, j);
      lo = i;
    } else {
      sortPairs(keys, idx, i, hi);
      hi = j;
    }
  }
  for (let i = lo + 1; i <= hi; i++) {
    const k = keys[i];
    const t = idx[i];
    let j = i - 1;
    while (j >= lo && keys[j] > k) {
      keys[j + 1] = keys[j];
      idx[j + 1] = idx[j];
      j--;
    }
    keys[j + 1] = k;
    idx[j + 1] = t;
  }
}

/**
 * Ranks from 1, ties averaged (as `stats.ranks`), on typed arrays with a quicksort that calls no comparator: about
 * 0.1 ms for 3,181 values against 0.5 ms with `Array.prototype.sort` (measured 2026-12-17, Node 24).
 */
export function fastRanks(values: ArrayLike<number>): Float64Array {
  const n = values.length;
  const keys = Float64Array.from(values);
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  if (n > 1) sortPairs(keys, idx, 0, n - 1);
  const result = new Float64Array(n);
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && keys[j + 1] === keys[i]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) result[idx[k]] = rank;
    i = j + 1;
  }
  return result;
}

/** Pearson's r; null with fewer than 3 pairs or no spread. */
export function pearsonOf(xs: ArrayLike<number>, ys: ArrayLike<number>): number | null {
  const n = xs.length;
  if (n < 3) {
    return null;
  }
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx > 0 && syy > 0 ? Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))) : null;
}

/** Spearman's ρ (Pearson's r of the ranks); null with fewer than 3 pairs or no variation. */
export function fastSpearman(xs: ArrayLike<number>, ys: ArrayLike<number>): number | null {
  return pearsonOf(fastRanks(xs), fastRanks(ys));
}

export function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const s = Float64Array.from(values).sort();
  const mid = s.length >> 1;
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/** Complementary error function (Abramowitz and Stegun 7.1.26, |error| < 1.5 × 10⁻⁷). */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const poly =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const r = poly * Math.exp(-z * z);
  return x >= 0 ? r : 2 - r;
}

/** A seeded generator in [0, 1) (mulberry32): the same shuffles every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 95 % interval of Spearman's ρ (Fisher z, SE 1.06 / √(n − 3), Fieller et al. 1957); null under 4 places. */
export function rhoInterval(rho: number, n: number): { low: number; high: number } | null {
  if (n < 4 || !Number.isFinite(rho)) {
    return null;
  }
  const clipped = Math.max(-0.999999, Math.min(0.999999, rho));
  const z = Math.atanh(clipped);
  const se = 1.06 / Math.sqrt(n - 3);
  return { low: Math.tanh(z - 1.96 * se), high: Math.tanh(z + 1.96 * se) };
}

/** Two-sided p of a ρ this strong at n places with no pattern (Fisher z, SE 1.06 / √(n − 3)); null under 4 places. */
export function rhoPValue(rho: number, n: number): number | null {
  if (n < 4 || !Number.isFinite(rho)) {
    return null;
  }
  const z = (Math.atanh(Math.min(0.999999, Math.abs(rho))) * Math.sqrt(n - 3)) / 1.06;
  return Math.min(1, erfc(z / Math.SQRT2));
}

export const excludesZero = (i: { low: number; high: number } | null) =>
  !!i && (i.low > 0 || i.high < 0);
