import { MIN_PAIR_PLACES } from '../../../shared/analytics/analytics-questions';

/**
 * Rank correlations of the Relations tab on any subset of a level's places. Each indicator's values are sorted once
 * ({@link rankValues}); the ranks of a subset then come from counting how many of its places hold each distinct value.
 * Ranks already known for the same places are used again: a pair's places are always some of each side's own, so an equal
 * count means the same places. The passes over places count with an index: `for…of` over a typed array is a third slower.
 */

/** Places the near-copy screen looks at (every k-th place). */
const SCREEN_PLACES = 256;

/** Under this |r| of the ranks at the screened places, two indicators are not near-copies. */
const SCREEN_FLOOR = 0.8;

/** One indicator's values, ready for rank correlations on any subset of places. */
export interface RankedValues {
  /** One value per place; NaN where none. */
  readonly values: Float64Array;
  /** The places with a value, in the file's order. */
  readonly own: Int32Array;
  /** How many different values they hold. */
  readonly distinct: number;
  /** Each place's value as its position among the different ones, from 1 = smallest; 0 where none. */
  readonly tier: Int32Array;
  /** Each place's rank among all the places with a value, ties sharing their mean rank; NaN where none. */
  readonly ranks: Float64Array;
  /** {@link ranks} ÷ the count of places with a value, at every k-th place: a quick near-copy screen. */
  readonly screen: Float64Array;
}

/**
 * Positions in `values` (no NaN), smallest value first: a radix sort on the bytes of the numbers, several times faster
 * than a sort that compares. Read from the lowest byte (little-endian, as every browser's typed arrays are), the bits of
 * two numbers of one sign sort as their sizes do.
 */
function sortedPositions(values: Float64Array): Int32Array {
  const n = values.length;
  const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
  let from = new Int32Array(n);
  let to = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    from[k] = k;
  }
  const next = new Int32Array(256);
  for (let byte = 0; byte < 8; byte++) {
    next.fill(0);
    for (let k = byte; k < bytes.length; k += 8) {
      next[bytes[k]]++;
    }
    if (n === 0 || next[bytes[byte]] === n) {
      continue;
    }
    let start = 0;
    for (let digit = 0; digit < 256; digit++) {
      const size = next[digit];
      next[digit] = start;
      start += size;
    }
    for (let k = 0; k < n; k++) {
      to[next[bytes[8 * from[k] + byte]]++] = from[k];
    }
    [from, to] = [to, from];
  }
  // The sign bit puts negative numbers last, the largest of them first.
  let positive = n;
  while (positive > 0 && values[from[positive - 1]] < 0) {
    positive--;
  }
  if (positive === n) {
    return from;
  }
  to.set(from.subarray(positive).reverse());
  to.set(from.subarray(0, positive), n - positive);
  return to;
}

/** Sorts one indicator's values. `everywhere` lists every place: one array for all the indicators without gaps. */
export function rankValues(
  source: readonly (number | null)[],
  everywhere: Int32Array,
): RankedValues {
  const n = source.length;
  const values = new Float64Array(n).fill(NaN);
  const present = new Int32Array(n);
  const packed = new Float64Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const v = source[i];
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      values[i] = v;
      present[count] = i;
      packed[count++] = v + 0; // -0 becomes 0: equal values need equal bits
    }
  }
  const own = count === everywhere.length ? everywhere : present.slice(0, count);
  const tier = new Int32Array(n);
  let distinct = 0;
  let last = NaN;
  for (const k of sortedPositions(packed.subarray(0, count))) {
    if (packed[k] !== last) {
      last = packed[k];
      distinct++;
    }
    tier[own[k]] = distinct;
  }
  const ranks = new Float64Array(n).fill(NaN);
  ranksAt({ tier, distinct }, own, ranks);
  const step = Math.max(1, Math.floor(n / SCREEN_PLACES));
  const screen = new Float64Array(Math.ceil(n / step));
  for (let s = 0; s < screen.length; s++) {
    screen[s] = ranks[s * step] / count;
  }
  return { values, own, distinct, tier, ranks, screen };
}

/** Reusable buffers of one level (one allocation per scan, not per pair). */
export class RankScratch {
  readonly places: Int32Array;
  readonly a: Float64Array;
  readonly b: Float64Array;
  readonly c: Float64Array;
  /** One number per different value ({@link ranksAt}). */
  readonly tally: Int32Array;
  private heldOf: RankedValues | null = null;
  private readonly held = new Map<RankedValues, HeldControl>();
  constructor(places: number) {
    this.places = new Int32Array(places);
    this.a = new Float64Array(places);
    this.b = new Float64Array(places);
    this.c = new Float64Array(places);
    this.tally = new Int32Array(places + 1);
  }

  /**
   * What a control computes over all the places of `side`, kept while `side` stays the same; the control must have a
   * value at each.
   */
  controlOver(side: RankedValues, control: RankedValues): HeldControl {
    if (this.heldOf !== side) {
      this.held.clear();
      this.heldOf = side;
    }
    let held = this.held.get(control);
    if (!held) {
      const ranks = ranksIn(control, side.own, this, new Float64Array(this.a.length));
      held = { ranks, r: pearsonAt(side.ranks, ranks, side.own) };
      this.held.set(control, held);
    }
    return held;
  }
}

/** A control's ranks over one side's places, and Pearson's r of the two ranks. */
interface HeldControl {
  readonly ranks: Float64Array;
  readonly r: number;
}

/**
 * Ranks (1 = smallest, ties share their mean rank) of `places`, written to `out` at each place; the other places of `out`
 * stay as they were. The indicator must have a value at each of `places`.
 */
export function ranksAt(
  { tier, distinct }: Pick<RankedValues, 'tier' | 'distinct'>,
  places: Int32Array,
  out: Float64Array,
  tally: Int32Array = new Int32Array(distinct + 1),
): void {
  const n = places.length;
  tally.fill(0, 0, distinct + 1);
  for (let k = 0; k < n; k++) {
    tally[tier[places[k]]]++;
  }
  // From how many places hold each value to how many hold this value or a smaller one.
  for (let t = 1; t <= distinct; t++) {
    tally[t] += tally[t - 1];
  }
  for (let k = 0; k < n; k++) {
    const t = tier[places[k]];
    out[places[k]] = (tally[t - 1] + tally[t] + 1) / 2;
  }
}

/** {@link ranksAt}, or the indicator's own ranks when `places` are all it has: the same numbers. */
export function ranksIn(
  p: RankedValues,
  places: Int32Array,
  scratch: RankScratch,
  out: Float64Array,
): Float64Array {
  if (places.length === p.own.length) {
    return p.ranks;
  }
  ranksAt(p, places, out, scratch.tally);
  return out;
}

/** Pearson's r of `a` and `b` at `places`; NaN without variation. */
export function pearsonAt(a: Float64Array, b: Float64Array, places: Int32Array): number {
  const n = places.length;
  if (n < 3) {
    return NaN;
  }
  let sa = 0;
  let sb = 0;
  for (let k = 0; k < n; k++) {
    sa += a[places[k]];
    sb += b[places[k]];
  }
  const ma = sa / n;
  const mb = sb / n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let k = 0; k < n; k++) {
    const da = a[places[k]] - ma;
    const db = b[places[k]] - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : NaN;
}

/** The places of `places` where an indicator has a value: the list itself when that is all of them. */
export function placesWith(places: Int32Array, p: RankedValues, scratch: RankScratch): Int32Array {
  if (p.own.length === p.tier.length) {
    return places;
  }
  const n = places.length;
  let kept = 0;
  for (let k = 0; k < n; k++) {
    scratch.places[kept] = places[k];
    kept += p.tier[places[k]] > 0 ? 1 : 0;
  }
  return kept === n ? places : scratch.places.slice(0, kept);
}

/** The places with both values. */
export function commonPlaces(a: RankedValues, b: RankedValues, scratch: RankScratch): Int32Array {
  return a.own.length < b.own.length
    ? placesWith(a.own, b, scratch)
    : placesWith(b.own, a, scratch);
}

/** Spearman's ρ of two indicators on the places with both values, and n; ρ NaN without variation. */
export function rankCorrelation(
  a: RankedValues,
  b: RankedValues,
  scratch: RankScratch,
): { readonly rho: number; readonly n: number } {
  const places = commonPlaces(a, b, scratch);
  const n = places.length;
  if (n < 3) {
    return { rho: NaN, n };
  }
  const ra = ranksIn(a, places, scratch, scratch.a);
  const rb = ranksIn(b, places, scratch, scratch.b);
  return { rho: pearsonAt(ra, rb, places), n };
}

/**
 * A quick screen before the exact ρ: r of the two indicators' ranks (each among its own places, ÷ their count) at about
 * 256 places spread over the list. Near-copies (|ρ| ≥ 0.95) pass it; most pairs do not, so few exact ρ are computed.
 */
export function mayBeCopies({ screen: a }: RankedValues, { screen: b }: RankedValues): boolean {
  let k = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (Number.isNaN(x) || Number.isNaN(y)) {
      continue;
    }
    k++;
    sa += x;
    sb += y;
    saa += x * x;
    sbb += y * y;
    sab += x * y;
  }
  if (k < MIN_PAIR_PLACES) {
    return true;
  }
  const cov = sab - (sa * sb) / k;
  const va = saa - (sa * sa) / k;
  const vb = sbb - (sb * sb) / k;
  return va > 0 && vb > 0 && Math.abs(cov / Math.sqrt(va * vb)) >= SCREEN_FLOOR;
}
