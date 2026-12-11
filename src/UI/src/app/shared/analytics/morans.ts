/**
 * Are neighbouring places alike? Moran's I (ADR-0086), computed in the browser from the neighbours the build publishes
 * (`clusters/<CC>/<level>.json`, queen contiguity) and one indicator's values at one period.
 *
 * - Counted places: those with a value and at least one neighbour with a value; a place without a value, an island and a
 *   place whose neighbours all lack a value are left out (and counted by the caller). Weights are row-standardised over
 *   the neighbours with a value (each counted place's weights sum to 1).
 * - Global I = (N / S0) Σ w_ij z_i z_j / Σ z_i², z = value − mean of the counted places; E[I] = −1/(N − 1); the variance
 *   under the normality assumption (Cliff and Ord): (N² S1 − N S2 + 3 S0²) / ((N² − 1) S0²) − E[I]²; a two-sided normal p.
 *   The build computes the same in C#: both reproduce `testing/analytics-fixtures.ts` `MORANS_FIXTURE`.
 * - Local I_i = (z_i / m2) Σ_j w_ij z_j, m2 = Σ z² / N (Anselin 1995), with the spatial lag Σ_j w_ij z_j; its pseudo
 *   p-value from conditional permutations (the place's value held, its neighbours' values drawn at random from the other
 *   counted places, {@link PERMUTATIONS} times) with a seeded generator, so a link always shows the same map; folded as
 *   PySAL's `esda.Moran_Local` does: k = permutations at least as large as the observed I_i, or as small when fewer,
 *   p = (k + 1) / (permutations + 1).
 * - Quadrants by the signs of z_i and its lag (zero counts as low): High–High, Low–Low, High–Low (a high place among low
 *   neighbours), Low–High; a place with p above the significance level is "not significant".
 *
 * A finding about places, never about people or causes: the panel says so and states no result in words.
 */

/** Permutations of the local test (pseudo p-values step by 1/1000). */
export const PERMUTATIONS = 999;

/** The significance levels the Clusters tab offers (`clp`); the first is the default. */
export const SIGNIFICANCE_LEVELS = ['0.05', '0.01'] as const;
export type SignificanceLevel = (typeof SIGNIFICANCE_LEVELS)[number];

/** Fewest counted places the statistic is computed for (below it the variance means little). */
export const MIN_MORAN_PLACES = 3;

export interface MoranInput {
  /** Every place of the level, in the order the neighbour indexes refer to. */
  readonly ids: readonly string[];
  /** Per place, the indexes of its neighbours in `ids`. */
  readonly neighbours: readonly (readonly number[])[];
  /** The places' values (places absent have none). */
  readonly values: ReadonlyMap<string, number>;
}

/** Global Moran's I of one indicator, with what the local statistics need. */
export interface MoranResult {
  /** The counted places, in the order of `ids`. */
  readonly ids: readonly string[];
  /** Their values as published. */
  readonly values: readonly number[];
  readonly mean: number;
  /** Value − mean. */
  readonly z: readonly number[];
  /** Σ z² / N. */
  readonly m2: number;
  /** Per counted place, its counted neighbours (indexes into `ids` of this result). */
  readonly neighbours: readonly (readonly number[])[];
  /** Σ_j w_ij z_j: the neighbours' mean of z (row-standardised weights). */
  readonly lag: readonly number[];
  /** Anselin's local I_i. */
  readonly localI: readonly number[];
  readonly n: number;
  readonly moransI: number;
  readonly expectedI: number;
  readonly variance: number;
  readonly zScore: number;
  readonly pValue: number;
  /** Places of the input without a value. */
  readonly noValue: number;
  /** Places with a value but no neighbour with one (islands among them). */
  readonly noNeighbour: number;
}

/**
 * Global Moran's I with row-standardised weights over the places with a value and at least one neighbour with a value;
 * null for fewer than {@link MIN_MORAN_PLACES} such places or when every counted value is the same.
 */
export function moransI(input: MoranInput): MoranResult | null {
  const { ids, neighbours, values } = input;
  const valueAt = ids.map((id) => values.get(id));
  const hasValue = valueAt.map((v) => v !== undefined && Number.isFinite(v));
  const counted: number[] = [];
  let noValue = 0;
  let noNeighbour = 0;
  ids.forEach((_, i) => {
    if (!hasValue[i]) {
      noValue++;
    } else if ((neighbours[i] ?? []).some((j) => hasValue[j] && j !== i)) {
      counted.push(i);
    } else {
      noNeighbour++;
    }
  });
  const n = counted.length;
  if (n < MIN_MORAN_PLACES) {
    return null;
  }
  const position = new Map(counted.map((original, at) => [original, at] as const));
  const nb = counted.map((original) => [
    ...new Set(
      (neighbours[original] ?? []).flatMap((j) => {
        const at = position.get(j);
        return at === undefined || j === original ? [] : [at];
      }),
    ),
  ]);
  const raw = counted.map((i) => valueAt[i] as number);
  const mean = raw.reduce((s, v) => s + v, 0) / n;
  const z = raw.map((v) => v - mean);
  const sumSquares = z.reduce((s, v) => s + v * v, 0);
  if (!(sumSquares > 0)) {
    return null;
  }
  const m2 = sumSquares / n;
  const lag = nb.map((list) => list.reduce((s, j) => s + z[j], 0) / list.length);
  const localI = z.map((zi, i) => (zi / m2) * lag[i]);

  // Row-standardised: S0 = N. I = Σ_i z_i lag_i / Σ z².
  const s0 = n;
  const cross = z.reduce((s, zi, i) => s + zi * lag[i], 0);
  const moran = (n / s0) * (cross / sumSquares);
  const { s1, s2 } = weightSums(nb);
  const expectedI = -1 / (n - 1);
  const variance =
    (n * n * s1 - n * s2 + 3 * s0 * s0) / ((n * n - 1) * s0 * s0) - expectedI * expectedI;
  const zScore = variance > 0 ? (moran - expectedI) / Math.sqrt(variance) : NaN;
  return {
    ids: counted.map((i) => ids[i]),
    values: raw,
    mean,
    z,
    m2,
    neighbours: nb,
    lag,
    localI,
    n,
    moransI: moran,
    expectedI,
    variance,
    zScore,
    pValue: Number.isFinite(zScore) ? twoSidedNormalP(zScore) : NaN,
    noValue,
    noNeighbour,
  };
}

/**
 * S1 = ½ Σ_{i≠j} (w_ij + w_ji)² and S2 = Σ_i (w_i· + w_·i)² of row-standardised weights over `nb` (each list's
 * places weigh 1/k). Neighbours are normally mutual (contiguity); a one-way pair is still counted correctly.
 */
function weightSums(nb: readonly (readonly number[])[]): { s1: number; s2: number } {
  const sets = nb.map((list) => new Set(list));
  const column = new Array<number>(nb.length).fill(0);
  let s1 = 0;
  nb.forEach((list, i) => {
    const wij = 1 / list.length;
    for (const j of list) {
      column[j] += wij;
      const mutual = sets[j].has(i);
      if (!mutual) {
        // Only i → j: the unordered pair appears once, in i's list.
        s1 += wij * wij;
      } else if (i < j) {
        const wji = 1 / nb[j].length;
        s1 += (wij + wji) ** 2;
      }
    }
  });
  const s2 = nb.reduce((s, list, i) => s + ((list.length > 0 ? 1 : 0) + column[i]) ** 2, 0);
  return { s1, s2 };
}

/** The four quadrants of the Moran scatter and the class of a place whose local test is not significant. */
export type ClusterCategory = 'high-high' | 'low-low' | 'high-low' | 'low-high' | 'not-significant';

/** The categories in the order legends, tables and CSVs list them. */
export const CLUSTER_CATEGORIES: readonly ClusterCategory[] = [
  'high-high',
  'low-low',
  'high-low',
  'low-high',
  'not-significant',
];

/** One counted place's local statistics. */
export interface LocalMoran {
  readonly id: string;
  readonly value: number;
  /** Value − mean. */
  readonly z: number;
  /** The neighbours' mean of z. */
  readonly lag: number;
  readonly localI: number;
  /** Pseudo p-value of the conditional permutations, (k + 1) / (permutations + 1). */
  readonly pseudoP: number;
  /** The quadrant by the signs of z and its lag (zero counts as low). */
  readonly quadrant: Exclude<ClusterCategory, 'not-significant'>;
  /** Neighbours with a value. */
  readonly neighbours: number;
}

/** The quadrant of a place: High–High when it and its neighbours' mean are above the mean, and so on. */
export function quadrantOf(z: number, lag: number): LocalMoran['quadrant'] {
  const high = z > 0;
  const highAround = lag > 0;
  return high ? (highAround ? 'high-high' : 'high-low') : highAround ? 'low-high' : 'low-low';
}

/** The category shown for a place at a significance level: its quadrant when p ≤ level, else not significant. */
export function categoryOf(place: LocalMoran, level: number): ClusterCategory {
  return place.pseudoP <= level ? place.quadrant : 'not-significant';
}

/**
 * Anselin's local Moran of every counted place with conditional permutations drawn from `random` (a seeded generator,
 * {@link mulberry32}): for each place in turn, `permutations` draws of as many other counted places as it has
 * neighbours, without replacement.
 */
export function localMoran(
  result: MoranResult,
  random: () => number,
  permutations: number = PERMUTATIONS,
): LocalMoran[] {
  const { z, m2, neighbours, lag, localI, n } = result;
  const drawn = new Int32Array(Math.max(1, ...neighbours.map((l) => l.length)));
  return result.ids.map((id, i) => {
    const k = neighbours[i].length;
    const zi = z[i];
    const observed = localI[i];
    let larger = 0;
    // Draw k distinct places other than i: n − 1 candidates, shifted past i.
    const others = n - 1;
    const size = Math.min(k, others);
    for (let p = 0; p < permutations; p++) {
      let sum = 0;
      for (let d = 0; d < size; d++) {
        let pick: number;
        let repeat: boolean;
        do {
          pick = Math.floor(random() * others);
          if (pick >= i) {
            pick++;
          }
          repeat = false;
          for (let e = 0; e < d; e++) {
            if (drawn[e] === pick) {
              repeat = true;
              break;
            }
          }
        } while (repeat);
        drawn[d] = pick;
        sum += z[pick];
      }
      if ((zi / m2) * (sum / size) >= observed) {
        larger++;
      }
    }
    const folded = permutations - larger < larger ? permutations - larger : larger;
    return {
      id,
      value: result.values[i],
      z: zi,
      lag: lag[i],
      localI: observed,
      pseudoP: (folded + 1) / (permutations + 1),
      quadrant: quadrantOf(zi, lag[i]),
      neighbours: k,
    };
  });
}

/** The 32-bit FNV-1a hash of a text: the seed of an indicator's permutations (`<dataset>/<indicator>|<period>|<level>`). */
export function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a small seeded generator of numbers in [0, 1); the same seed always gives the same sequence. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two-sided p of a standard normal z: P(|Z| ≥ |z|) = erfc(|z| / √2). */
export function twoSidedNormalP(z: number): number {
  return erfc(Math.abs(z) / Math.SQRT2);
}

/**
 * The complementary error function to about 1e-15: for x < 3 from the series erf(x) = 2/√π · e^(−x²) Σ (2x²)^k x /
 * (1·3·…·(2k+1)) (positive terms, no cancellation), beyond from the continued fraction of erfc.
 */
export function erfc(x: number): number {
  if (Number.isNaN(x)) {
    return NaN;
  }
  if (x < 0) {
    return 2 - erfc(-x);
  }
  const twoOverRootPi = 2 / Math.sqrt(Math.PI);
  if (x < 3) {
    let term = x;
    let sum = x;
    for (let k = 1; k < 200; k++) {
      term *= (2 * x * x) / (2 * k + 1);
      sum += term;
      if (term < sum * 1e-17) {
        break;
      }
    }
    return 1 - twoOverRootPi * Math.exp(-x * x) * sum;
  }
  // erfc(x) = e^(−x²)/√π · 1 / (x + (1/2) / (x + 1 / (x + (3/2) / (x + 2 / (x + …))))), evaluated from the tail.
  let fraction = x;
  for (let k = 60; k >= 1; k--) {
    fraction = x + k / 2 / fraction;
  }
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / fraction;
}
