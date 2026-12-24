import { ABOVE_SAME, aboveArm, RATING_SAME, ratingArm } from '../../core/theme/palette';
import { IndicatorDirection, IndicatorRef, indicatorKey } from '../../interfaces/catalog';
import type { LinkControl, LinksArtifact } from '../../interfaces/links';
import type { PlaceArtifact } from '../../interfaces/place';
import type { StandoutIndicator, StandoutsArtifact } from '../../interfaces/standouts';
import type { AppLink } from '../url/app-links';
import { ranks } from './stats';

/**
 * Stand-outs (ADR-0087): how far a place sits from what places of its size and wealth usually show, the same method as
 * the pipeline's `standouts` step (both reproduce `STANDOUTS_FIXTURE`, `testing/analytics-fixtures.ts`):
 *
 * - every value of the indicator and of each control becomes a percentile rank (0 lowest, 100 highest, ties averaged)
 *   among the places with all of them;
 * - the indicator's rank is fitted on the controls' ranks by least squares with an intercept;
 * - residual SD with n − k − 1 degrees of freedom; z = (rank − expected rank) / residual SD; R² = 1 − SSres / SStot.
 *
 * Findings about places, never a cause or a verdict. Sensitive, categorical and modelled indicators are never fitted.
 */

/** Places a fit needs, as the build's links and stand-outs steps (ADR-0087: n ≥ 30). */
export const MIN_STANDOUT_PLACES = 30;
/**
 * The edges of the map's classes in residual SDs: within ±1, 1 to 3, 3 or more on each side (ADR-0087; 3 is the
 * build's stand-out threshold, `StandoutsStep.MinAbsZ`, owner 2026-12-21: change both).
 */
export const STANDOUT_BANDS = [1, 3] as const;
/** How many places each list ("furthest above", "furthest below") shows. */
export const STANDOUT_LIST_SIZE = 10;

/** One place's position in a fit. */
export interface StandoutPlaceFit {
  readonly id: string;
  /** Percentile rank of the indicator among the fitted places, 0–100. */
  readonly rank: number;
  /** The rank its controls' ranks predict (may fall outside 0–100). */
  readonly expectedRank: number;
  /** (rank − expected) / residual SD; positive is above. */
  readonly z: number;
}

export interface StandoutFit {
  /** Places with the indicator and every control. */
  readonly n: number;
  /** Number of controls. */
  readonly k: number;
  readonly rSquared: number;
  /** In rank points, with n − k − 1 degrees of freedom. */
  readonly residualSd: number;
  /** Intercept first, then one per control. */
  readonly coefficients: readonly number[];
  /** In the order of the input. */
  readonly places: readonly StandoutPlaceFit[];
}

/** Percentile ranks 0–100 (the smallest 0, the largest 100, ties share the mean of their ranks); 50 for one value. */
export function percentileRanks(values: readonly number[]): number[] {
  const n = values.length;
  if (n === 1) {
    return [50];
  }
  return ranks(values).map((r) => ((r - 1) / (n - 1)) * 100);
}

/**
 * The fit of `y` on the controls (`controls[c][i]` is control c of place i), every series in the order of `ids`. Null
 * when there are not more places than parameters + 1, when the controls' ranks are collinear, or when the indicator's
 * ranks or the residuals do not vary.
 */
export function fitStandouts(
  ids: readonly string[],
  y: readonly number[],
  controls: readonly (readonly number[])[],
): StandoutFit | null {
  const n = ids.length;
  const k = controls.length;
  if (y.length !== n || controls.some((c) => c.length !== n)) {
    throw new Error('fitStandouts: every series must have one value per place');
  }
  if (n - k - 1 < 1) {
    return null;
  }
  const ry = percentileRanks(y);
  const rx = controls.map((c) => percentileRanks(c));
  const row = (i: number) => [1, ...rx.map((c) => c[i])];
  // Normal equations (X'X) b = X'y.
  const p = k + 1;
  const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const xty = new Array<number>(p).fill(0);
  for (let i = 0; i < n; i++) {
    const x = row(i);
    for (let a = 0; a < p; a++) {
      xty[a] += x[a] * ry[i];
      for (let b = 0; b < p; b++) {
        xtx[a][b] += x[a] * x[b];
      }
    }
  }
  const coefficients = solve(xtx, xty);
  if (!coefficients) {
    return null;
  }
  const expected = ry.map((_, i) => row(i).reduce((s, x, a) => s + x * coefficients[a], 0));
  const residuals = ry.map((r, i) => r - expected[i]);
  const ssRes = residuals.reduce((s, e) => s + e * e, 0);
  const meanY = ry.reduce((s, r) => s + r, 0) / n;
  const ssTot = ry.reduce((s, r) => s + (r - meanY) ** 2, 0);
  const residualSd = Math.sqrt(ssRes / (n - k - 1));
  if (!(ssTot > 0) || !(residualSd > 0) || !Number.isFinite(residualSd)) {
    return null;
  }
  return {
    n,
    k,
    rSquared: 1 - ssRes / ssTot,
    residualSd,
    coefficients,
    places: ids.map((id, i) => ({
      id,
      rank: ry[i],
      expectedRank: expected[i],
      z: residuals[i] / residualSd,
    })),
  };
}

/** Gaussian elimination with partial pivoting; null for a singular system. */
function solve(matrix: readonly (readonly number[])[], rhs: readonly number[]): number[] | null {
  const p = rhs.length;
  const a = matrix.map((r, i) => [...r, rhs[i]]);
  const scale = Math.max(1, ...a.flat().map(Math.abs));
  for (let col = 0; col < p; col++) {
    let pivot = col;
    for (let r = col + 1; r < p; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) {
        pivot = r;
      }
    }
    if (Math.abs(a[pivot][col]) <= scale * 1e-12) {
      return null;
    }
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let r = 0; r < p; r++) {
      if (r !== col) {
        const f = a[r][col] / a[col][col];
        for (let c = col; c <= p; c++) {
          a[r][c] -= f * a[col][c];
        }
      }
    }
  }
  return a.map((r, i) => r[p] / r[i]);
}

/**
 * Above this share of the fitted places holding one same value (exact equality, before ranking), an indicator is not
 * fitted: its ranks would be mostly one tie (the build's rule, agent D).
 */
export const MAX_SHARED_VALUE_SHARE = 0.5;

/** Whether the most common value is held by more than {@link MAX_SHARED_VALUE_SHARE} of `values`. */
export function sharesOneValue(values: readonly number[]): boolean {
  const counts = new Map<number, number>();
  let most = 0;
  for (const v of values) {
    const c = (counts.get(v) ?? 0) + 1;
    counts.set(v, c);
    most = Math.max(most, c);
  }
  return values.length > 0 && most > MAX_SHARED_VALUE_SHARE * values.length;
}

/** Why a fit was not made: too few places, most places share one value, or no spread (collinear, no variation). */
export type NoFitReason = 'too-few' | 'shared-value' | 'no-spread';

/**
 * The fit of the places with every value: `y` and each control are maps by place id; places missing any are left
 * out. The ids are sorted so a fit does not depend on the maps' order. `n` is the places with every value; the fit is
 * null below {@link MIN_STANDOUT_PLACES}, when most of them share one value ({@link sharesOneValue}) or without spread,
 * with the reason.
 */
export function fitFromValues(
  y: ReadonlyMap<string, number>,
  controls: readonly ReadonlyMap<string, number>[],
): { readonly fit: StandoutFit | null; readonly n: number; readonly reason?: NoFitReason } {
  const ids = [...y.keys()]
    .filter((id) => Number.isFinite(y.get(id)) && controls.every((c) => Number.isFinite(c.get(id))))
    .sort();
  const n = ids.length;
  if (n < MIN_STANDOUT_PLACES) {
    return { fit: null, n, reason: 'too-few' };
  }
  const ys = ids.map((id) => y.get(id)!);
  if (sharesOneValue(ys)) {
    return { fit: null, n, reason: 'shared-value' };
  }
  const fit = fitStandouts(
    ids,
    ys,
    controls.map((c) => ids.map((id) => c.get(id)!)),
  );
  return fit ? { fit, n } : { fit: null, n, reason: 'no-spread' };
}

/**
 * Whether an indicator's dataset holds one of the controls (the control itself included): never offered, as the build
 * (agent D) never tests it ("same dataset as a control").
 */
export function isControlDataset(datasetId: string, controls: readonly LinkControl[]): boolean {
  return controls.some((c) => c.indicator.datasetId === datasetId);
}

/**
 * What the controls' observations to load are: each dataset once with its controls' periods, sorted; a control
 * without a dataset (the catalog lacks it) is left out.
 */
export function controlNeeds(
  controls: readonly { readonly datasetId: string | undefined; readonly period: string }[],
): { readonly datasetId: string; readonly periods: readonly string[] }[] {
  const byDataset = new Map<string, Set<string>>();
  for (const c of controls) {
    if (c.datasetId) {
      byDataset.set(c.datasetId, (byDataset.get(c.datasetId) ?? new Set()).add(c.period));
    }
  }
  return [...byDataset].map(([datasetId, periods]) => ({
    datasetId,
    periods: [...periods].sort(),
  }));
}

/** The places furthest above (largest z first) or below (smallest z first) the fit, at most `limit`. */
export function furthest(
  places: readonly StandoutPlaceFit[],
  side: 'above' | 'below',
  limit = STANDOUT_LIST_SIZE,
): StandoutPlaceFit[] {
  const sign = side === 'above' ? 1 : -1;
  return places
    .filter((p) => sign * p.z > 0)
    .sort((a, b) => sign * (b.z - a.z) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

/** Which side of the fit a class is on. */
export type StandoutSide = 'above' | 'below' | 'close';
/** What a side means: better or worse than expected with a direction, above or below without one. */
export type StandoutSense = 'better' | 'worse' | 'above' | 'below' | 'neutral';

/** One class of the z map: its colour and the |z| range [from, to). */
export interface StandoutClass {
  readonly color: string;
  readonly side: StandoutSide;
  readonly sense: StandoutSense;
  readonly from: number;
  readonly to: number;
}

/** What being above the fit means for an indicator with this direction (none: just above). */
export function senseOf(side: 'above' | 'below', direction?: IndicatorDirection): StandoutSense {
  if (!direction) {
    return side;
  }
  const higherIsBetter = direction === 'higher-is-better';
  return (side === 'above') === higherIsBetter ? 'better' : 'worse';
}

/**
 * The z map's classes, far above first, then within ±1, then below nearest first. With a direction better than
 * expected is green and worse red; without one above is green and below yellow, never red (ADR-0087, owner's colours).
 */
export function standoutClasses(direction?: IndicatorDirection): StandoutClass[] {
  const edges = [...STANDOUT_BANDS, Infinity];
  const steps = edges.slice(0, -1).map((from, i) => [from, edges[i + 1]] as const);
  const arm = (sense: StandoutSense) =>
    sense === 'better' || sense === 'worse'
      ? ratingArm(sense, steps.length)
      : aboveArm(sense === 'above' ? 'higher' : 'lower', steps.length);
  const side = (s: 'above' | 'below'): StandoutClass[] => {
    const sense = senseOf(s, direction);
    const colors = arm(sense);
    return steps.map(([from, to], i) => ({ color: colors[i], side: s, sense, from, to }));
  };
  return [
    ...side('above').reverse(),
    {
      color: direction ? RATING_SAME : ABOVE_SAME,
      side: 'close',
      sense: 'neutral',
      from: 0,
      to: STANDOUT_BANDS[0],
    },
    ...side('below'),
  ];
}

/** The class of a z among `classes` (from {@link standoutClasses}). */
export function standoutClassOf(
  z: number,
  classes: readonly StandoutClass[],
): StandoutClass | undefined {
  const distance = Math.abs(z);
  if (distance < STANDOUT_BANDS[0]) {
    return classes.find((c) => c.side === 'close');
  }
  const side = z > 0 ? 'above' : 'below';
  return classes.find((c) => c.side === side && distance >= c.from && distance < c.to);
}

/** The level's controls in the build's links (`LinkLevel.controls`); empty when the level has none. */
export function standoutControls(
  links: LinksArtifact | null | undefined,
  countryCode: string,
  level: string | null | undefined,
): readonly LinkControl[] {
  return (
    links?.levels.find((l) => l.countryCode === countryCode && l.level === level)?.controls ?? []
  );
}

/** One stand-out of a place, joined with its indicator's fit (`standouts/<CC>/<level>.json`). */
export interface PlaceStandout {
  readonly indicator: StandoutIndicator;
  readonly rank: number;
  readonly expectedRank: number;
  readonly z: number;
}

/** A place's stand-outs, largest |z| first (ties in the file's order); empty when the place has none. */
export function placeStandouts(artifact: StandoutsArtifact, placeId: string): PlaceStandout[] {
  const place = artifact.places.find((p) => p.id === placeId);
  return (place?.standouts ?? [])
    .flatMap((s) => {
      const indicator = artifact.indicators[s.indicator];
      return indicator ? [{ indicator, rank: s.rank, expectedRank: s.expectedRank, z: s.z }] : [];
    })
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
}

/**
 * Analytics → Stand-outs on one indicator, level and period; `side` opens the list the place is in, `place` picks it out
 * on the map.
 */
export function standoutsLink(
  ref: IndicatorRef,
  level: string,
  period?: string | null,
  side?: 'above' | 'below' | null,
  place?: string | null,
): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: {
      tab: 'standouts',
      soind: indicatorKey(ref),
      solevel: level,
      ...(period ? { soperiod: period } : {}),
      ...(side ? { sodir: side } : {}),
      ...(place ? { soplace: place } : {}),
    },
  };
}

/** A value of a place file (ADR-0037) at one period, with its flag; null when the file has none there. */
export function placeFileValue(
  file: PlaceArtifact | null | undefined,
  datasetId: string,
  indicatorId: string,
  period: string,
): { readonly value: number; readonly flag: string | null } | null {
  const dataset = file?.datasets.find((d) => d.id === datasetId);
  const at = dataset?.periods.indexOf(period) ?? -1;
  const indicator = dataset?.indicators.find((i) => i.id === indicatorId);
  const value = at >= 0 ? indicator?.values[at] : null;
  return value === null || value === undefined
    ? null
    : { value, flag: indicator?.flags?.[at] ?? null };
}
