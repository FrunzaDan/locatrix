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

/** From this many values a radix sort is faster than the quicksort. */
const RADIX_MIN = 256;

/** The places of `values`, smallest value first, and the values in that order (tied places in any order). */
function sortedPlaces(values: ArrayLike<number>): { keys: Float64Array; idx: Uint32Array } {
  const n = values.length;
  let idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  if (n < RADIX_MIN) {
    const keys = Float64Array.from(values);
    sortPairs(keys, idx, 0, n - 1);
    return { keys, idx };
  }
  // Radix sort on the values as 32-bit floats, whose bits, sign turned, order as whole numbers (11 bits at a time).
  const bits = new Uint32Array(n);
  const floats = new Float32Array(bits.buffer);
  const starts = [new Uint32Array(2048), new Uint32Array(2048), new Uint32Array(1024)];
  for (let i = 0; i < n; i++) {
    floats[i] = values[i] + 0; // −0 as 0
    const b = bits[i];
    const k = (b & 0x80000000 ? ~b : b | 0x80000000) >>> 0;
    bits[i] = k;
    starts[0][k & 2047]++;
    starts[1][(k >>> 11) & 2047]++;
    starts[2][k >>> 22]++;
  }
  let next = new Uint32Array(n);
  for (let digit = 0; digit < starts.length; digit++) {
    const start = starts[digit];
    const shift = digit * 11;
    let sum = 0;
    for (let d = 0; d < start.length; d++) {
      const count = start[d];
      start[d] = sum;
      sum += count;
    }
    for (let i = 0; i < n; i++) {
      next[start[(bits[idx[i]] >>> shift) & 2047]++] = idx[i];
    }
    [idx, next] = [next, idx];
  }
  const keys = new Float64Array(n);
  for (let i = 0; i < n; i++) keys[i] = values[idx[i]];
  // Values that only differ beyond a 32-bit float are still mixed: sort each such stretch by the values themselves.
  for (let i = 1; i < n; i++) {
    if (keys[i] < keys[i - 1]) {
      const same = Math.fround(keys[i]);
      let lo = i - 1;
      while (lo > 0 && Math.fround(keys[lo - 1]) === same) lo--;
      while (i + 1 < n && Math.fround(keys[i + 1]) === same) i++;
      sortPairs(keys, idx, lo, i);
    }
  }
  return { keys, idx };
}

/** One side of a pair, sorted once: the ranks of any part of its places then come from passes over that order. */
export interface RankedSide {
  /** Each place's rank from 1, ties averaged. */
  readonly ranks: Float64Array;
  /** The places, smallest value first. */
  readonly order: Uint32Array;
}

/** Part of the places: the position of each place in the part (−1 outside it), in place order, and how many are in. */
export interface PlacePart {
  readonly seat: Int32Array;
  readonly count: number;
}

/** The places `keep` says yes to. */
export function partOf(n: number, keep: (place: number) => boolean): PlacePart {
  const seat = new Int32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    seat[i] = keep(i) ? count++ : -1;
  }
  return { seat, count };
}

/**
 * Ranks from 1, ties averaged (as `stats.ranks`), on typed arrays with sorts that call no comparator: about 0.05 ms for
 * 3,181 values, against 0.15 ms with the quicksort alone (measured 2026-12-31, Node 26).
 */
export function fastRanks(values: ArrayLike<number>): Float64Array {
  return rankSide(values).ranks;
}

/** {@link fastRanks} with the order they come from. */
export function rankSide(values: ArrayLike<number>): RankedSide {
  const n = values.length;
  const { keys, idx } = sortedPlaces(values);
  const result = new Float64Array(n);
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && keys[j + 1] === keys[i]) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) result[idx[k]] = rank;
    i = j + 1;
  }
  return { ranks: result, order: idx };
}

/** The ranks of a part of the places among themselves, by position in the part: `fastRanks` of their values. */
export function ranksOfPart(
  { ranks, order }: RankedSide,
  { seat, count }: PlacePart,
): Float64Array {
  const n = order.length;
  if (count === n) {
    return ranks;
  }
  const result = new Float64Array(count);
  let below = 0;
  for (let i = 0; i < n;) {
    const tied = ranks[order[i]];
    let end = i;
    let kept = 0;
    for (; end < n && ranks[order[end]] === tied; end++) {
      if (seat[order[end]] >= 0) kept++;
    }
    const rank = below + (kept + 1) / 2;
    for (; i < end; i++) {
      const s = seat[order[i]];
      if (s >= 0) result[s] = rank;
    }
    below += kept;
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
