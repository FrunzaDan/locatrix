import {
  leaveOneOutR,
  linearFit,
  LinearFit,
  partialCorrelation,
  pearson,
  rSquaredTwoPredictors,
  spearman,
  standardDeviation,
  withinGroupR,
} from '../../../shared/analytics/stats';

export interface ReadingPoint {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

export interface Outlier extends ReadingPoint {
  /** Distance from the trend line in standard deviations of all distances (positive: above the line). */
  readonly residual: number;
}

/**
 * What a scatter of places shows, computed from its points only (no number here is configured): the strength of the
 * association two ways, the trend line and what it says over a round step of X, the places far from it, the place
 * that moves r most, and whether most places are squeezed at one end of an axis.
 */
export interface CorrelationReading {
  readonly n: number;
  readonly r: number;
  readonly rSquared: number;
  /** Spearman's ρ (rank correlation); null when the ranks do not vary. */
  readonly rho: number | null;
  /** r and ρ tell different stories (|r − ρ| ≥ {@link RANK_GAP}): a curved pattern or a few extreme places. */
  readonly rankDiffers: boolean;
  readonly fit: LinearFit;
  /**
   * A round step of X (1, 2 or 5 × 10ᵏ, near X's standard deviation) and the trend's change of Y over it, both in the
   * plotted values. On a log X axis the step is a doubling of X instead (`doubling`); on a log Y axis the change is
   * also given as a % change of Y (`yPercent`), since a step on log Y multiplies Y.
   */
  readonly step: TrendStep;
  /** Places at least {@link OUTLIER_SD} standard deviations above / below the line, farthest first (at most 3 each). */
  readonly above: readonly Outlier[];
  readonly below: readonly Outlier[];
  /** The place whose removal changes r most, when it changes it by at least {@link INFLUENCE_GAP}. */
  readonly influential: { readonly point: ReadingPoint; readonly rWithout: number } | null;
  /** An axis where most places sit in the lowest tenth of its range (a few large values stretch it). */
  readonly crowded: { readonly axis: 'x' | 'y'; readonly share: number } | null;
}

export interface TrendStep {
  /** The round step of X in its units; 2 (a factor) when `doubling`. */
  readonly x: number;
  /** The trend's change of the plotted Y over the step. */
  readonly y: number;
  /** X is on a log axis: the step is "X twice as large". */
  readonly doubling: boolean;
  /** Y is on a log axis: the % change of Y over the step; null otherwise. */
  readonly yPercent: number | null;
}

/** Which axes the points are given on a log scale (their values are already log10 of the data). */
export interface ReadingScales {
  readonly logX?: boolean;
  readonly logY?: boolean;
}

export const RANK_GAP = 0.2;
export const OUTLIER_SD = 2;
export const INFLUENCE_GAP = 0.1;
/** Share of places in the lowest tenth of an axis's range from which the axis counts as crowded. */
export const CROWDED_SHARE = 0.6;
const MAX_OUTLIERS = 3;

/**
 * The reading of a scatter; null when r is undefined (fewer than 3 places or no variation). On log axes (`scales`) the
 * points carry log10 of the values, as plotted, and every statistic is of those.
 */
export function readCorrelation(
  points: readonly ReadingPoint[],
  scales: ReadingScales = {},
): CorrelationReading | null {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const c = pearson(xs, ys);
  const fit = linearFit(xs, ys);
  if (!c || !fit) {
    return null;
  }
  const rho = spearman(xs, ys);
  const step = trendStep(fit, standardDeviation(xs), scales);

  const raw = points.map((p) => p.y - (fit.intercept + fit.slope * p.x));
  const sd = standardDeviation(raw);
  const outliers: Outlier[] = sd > 0 ? points.map((p, i) => ({ ...p, residual: raw[i] / sd })) : [];
  const farthest = (sign: 1 | -1) =>
    outliers
      .filter((o) => sign * o.residual >= OUTLIER_SD)
      .sort((a, b) => sign * (b.residual - a.residual))
      .slice(0, MAX_OUTLIERS);

  const loo = leaveOneOutR(xs, ys);
  let most = -1;
  for (let i = 0; i < loo.length; i++) {
    if (
      Number.isFinite(loo[i]) &&
      (most < 0 || Math.abs(loo[i] - c.r) > Math.abs(loo[most] - c.r))
    ) {
      most = i;
    }
  }
  const influential =
    most >= 0 && Math.abs(loo[most] - c.r) >= INFLUENCE_GAP
      ? { point: points[most], rWithout: loo[most] }
      : null;

  return {
    n: c.n,
    r: c.r,
    rSquared: c.rSquared,
    rho,
    rankDiffers: rho !== null && Math.abs(c.r - rho) >= RANK_GAP,
    fit,
    step,
    above: farthest(1),
    below: farthest(-1),
    influential,
    crowded: crowdedAxis(xs, 'x') ?? crowdedAxis(ys, 'y'),
  };
}

/**
 * The trend over a step of X: a round step near X's standard deviation, or a doubling on a log X axis (log10 2 in the
 * plotted values); on a log Y axis the change also as a % change of Y (10^change − 1).
 */
export function trendStep(fit: LinearFit, sdX: number, scales: ReadingScales = {}): TrendStep {
  const doubling = !!scales.logX;
  const plotted = doubling ? Math.log10(2) : niceStep(sdX);
  const y = fit.slope * plotted;
  return {
    x: doubling ? 2 : plotted,
    y,
    doubling,
    yPercent: scales.logY ? (10 ** y - 1) * 100 : null,
  };
}

/** The round number (1, 2 or 5 × 10ᵏ) nearest to a positive value on a log scale; 1 for zero or less. */
export function niceStep(value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) {
    return 1;
  }
  const power = 10 ** Math.floor(Math.log10(value));
  const candidates = [1, 2, 5, 10].map((m) => m * power);
  return candidates.reduce((best, c) =>
    Math.abs(Math.log(c / value)) < Math.abs(Math.log(best / value)) ? c : best,
  );
}

function crowdedAxis(values: readonly number[], axis: 'x' | 'y'): CorrelationReading['crowded'] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!(max > min)) {
    return null;
  }
  const limit = min + (max - min) / 10;
  const share = values.filter((v) => v <= limit).length / values.length;
  return share >= CROWDED_SHARE ? { axis, share } : null;
}

/**
 * "Same thing, two sources" (template `line: 'identity'`): how the two values of each place compare with the 45° line
 * y = x, instead of a trend. Computed from the points only.
 */
export interface AgreementReading {
  readonly n: number;
  /** Places whose two values are equal. */
  readonly same: number;
  /** Places with Y above the line (Y larger than X) and below it (Y smaller), counted. */
  readonly above: number;
  readonly below: number;
  /** The places farthest from the line on each side, by the difference Y − X in the plotted units (at most 3 each). */
  readonly farAbove: readonly ReadingPoint[];
  readonly farBelow: readonly ReadingPoint[];
}

/** The agreement reading; null for no places. Ties on the difference keep the order of the points. */
export function readAgreement(points: readonly ReadingPoint[]): AgreementReading | null {
  if (points.length === 0) {
    return null;
  }
  const diff = (p: ReadingPoint) => p.y - p.x;
  const above = points.filter((p) => diff(p) > 0);
  const below = points.filter((p) => diff(p) < 0);
  return {
    n: points.length,
    same: points.length - above.length - below.length,
    above: above.length,
    below: below.length,
    farAbove: [...above].sort((a, b) => diff(b) - diff(a)).slice(0, MAX_OUTLIERS),
    farBelow: [...below].sort((a, b) => diff(a) - diff(b)).slice(0, MAX_OUTLIERS),
  };
}

export interface ThreeWayPoint extends ReadingPoint {
  readonly z: number;
}

/** What holding Z fixed does to the X–Y association (see {@link readThreeWay}). */
export type ThreeWayEffect = 'explains' | 'hides' | 'reverses' | 'little';

/**
 * A three-indicator scatter (ADR-0028): the three pairwise correlations, the partial correlation of X and Y with Z held
 * fixed, and the share of Y's differences a plane on X and Z accounts for against X alone.
 */
export interface ThreeWayReading {
  readonly n: number;
  readonly rxy: number;
  readonly rxz: number;
  readonly ryz: number;
  /** null when Z fully determines X or Y. */
  readonly partial: number | null;
  readonly rSquaredX: number;
  /** null when X and Z are perfectly correlated. */
  readonly rSquaredXZ: number | null;
  readonly effect: ThreeWayEffect;
}

/** How far the partial correlation must move from r (in absolute value) to say Z explains or hides part of it. */
export const PARTIAL_GAP = 0.15;
/** Below this |r| a sign is not a direction. */
export const SIGN_FLOOR = 0.1;

/** The three-way reading; null when any pairwise correlation is undefined (fewer than 3 places or no variation). */
export function readThreeWay(points: readonly ThreeWayPoint[]): ThreeWayReading | null {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const zs = points.map((p) => p.z);
  const xy = pearson(xs, ys);
  const xz = pearson(xs, zs);
  const yz = pearson(ys, zs);
  if (!xy || !xz || !yz) {
    return null;
  }
  const partial = partialCorrelation(xy.r, xz.r, yz.r);
  return {
    n: xy.n,
    rxy: xy.r,
    rxz: xz.r,
    ryz: yz.r,
    partial,
    rSquaredX: xy.rSquared,
    rSquaredXZ: rSquaredTwoPredictors(xy.r, xz.r, yz.r),
    effect: partial === null ? 'little' : threeWayEffect(xy.r, partial),
  };
}

/** Reverses: both clearly signed and opposite; explains / hides: |partial| clearly below / above |r|; else little. */
export function threeWayEffect(r: number, partial: number): ThreeWayEffect {
  if (
    Math.abs(r) >= SIGN_FLOOR &&
    Math.abs(partial) >= SIGN_FLOOR &&
    Math.sign(r) !== Math.sign(partial)
  ) {
    return 'reverses';
  }
  const gap = Math.abs(partial) - Math.abs(r);
  return gap <= -PARTIAL_GAP ? 'explains' : gap >= PARTIAL_GAP ? 'hides' : 'little';
}

/**
 * The paradox check (wave 19): r inside each parent place (the municipalities of each county), against r across all
 * places. Counts only; the panel says it as a chip and, when most groups go the other way, as one sentence about the
 * computation (never a cause).
 */
export interface WithinGroupsReading {
  /** Groups with at least `MIN_GROUP_SIZE` places and a defined r. */
  readonly groups: number;
  /** Groups whose r has the sign of the overall r; `opposite` the other sign (an r of exactly 0 is neither). */
  readonly same: number;
  readonly opposite: number;
  /** Most groups (more than half) have the opposite sign to the overall r. */
  readonly reversed: boolean;
  /** Each group's r and n, in the order the groups first appear. */
  readonly byGroup: readonly { readonly group: string; readonly r: number; readonly n: number }[];
}

/**
 * The within-group reading of points whose groups are given (`groupOf`: the parent place's id, null for none); null
 * when the overall r has no direction (|r| < {@link SIGN_FLOOR}), is undefined, or fewer than 2 groups qualify.
 */
export function readWithinGroups(
  points: readonly ReadingPoint[],
  groupOf: (id: string) => string | null,
  minSize?: number,
): WithinGroupsReading | null {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const overall = pearson(xs, ys);
  if (!overall || Math.abs(overall.r) < SIGN_FLOOR) {
    return null;
  }
  const byGroup = withinGroupR(
    xs,
    ys,
    points.map((p) => groupOf(p.id)),
    minSize,
  );
  if (byGroup.length < 2) {
    return null;
  }
  const sign = Math.sign(overall.r);
  const same = byGroup.filter((g) => Math.sign(g.r) === sign).length;
  const opposite = byGroup.filter((g) => Math.sign(g.r) === -sign).length;
  return {
    groups: byGroup.length,
    same,
    opposite,
    reversed: opposite * 2 > byGroup.length,
    byGroup,
  };
}
