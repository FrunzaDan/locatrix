import { UntranslatedUnit, untranslatedUnit } from '../../core/data/catalog-text';
import { IndicatorDefinition } from '../../interfaces/catalog';
import { mean, median, partialCorrelation, spearman, standardDeviation } from './stats';

/**
 * How far apart places are, and whether the ones behind caught up (wave 20b, the Analytics "Gaps" tab): the coefficient
 * of variation, Gini and its Lorenz curve, the top fifth against the bottom fifth, and the start value of each place
 * against its change. Each place counts once (unweighted), whatever its population. Pure, no Angular.
 */

/** Fewer places than this at a period: no fifths, no measures (a fifth would be under one place). */
export const MIN_INEQUALITY_PLACES = 5;

/** Most points a Lorenz curve keeps (the places are thinned evenly beyond it, the ends kept). */
export const LORENZ_MAX_POINTS = 201;

/**
 * Whether Gini, the coefficient of variation and the top/bottom ratio mean anything for an indicator, from its catalog
 * traits: `total` for a count or a sum over places (`aggregation: sum`, or a population or an area concept), `rate` for
 * a value per something or a percentage (`aggregation: none` with a unit "per …", "%" or "percent"; the published unit,
 * `untranslatedUnit`, as a translated one says "per" in other words). Anything else (degrees, years, scores, distances)
 * has no true zero or is not a share of a whole: null.
 */
export type RatioBasis = 'total' | 'rate';

export function ratioBasis(
  indicator:
    | (Pick<IndicatorDefinition, 'aggregation' | 'unit' | 'concept'> & UntranslatedUnit)
    | null
    | undefined,
): RatioBasis | null {
  if (!indicator) {
    return null;
  }
  if (indicator.aggregation === 'sum' || indicator.concept !== undefined) {
    return 'total';
  }
  return /%|\bpercent\b|\bper\b/i.test(untranslatedUnit(indicator)) ? 'rate' : null;
}

/** Gini of non-negative values (0 = all equal, towards 1 = one place has it all); null under 2 values, a negative or a sum of 0. */
export function gini(values: readonly number[]): number | null {
  const n = values.length;
  if (n < 2 || values.some((v) => v < 0 || !Number.isFinite(v))) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  let total = 0;
  let weighted = 0;
  sorted.forEach((v, i) => {
    total += v;
    weighted += (i + 1) * v;
  });
  return total > 0 ? (2 * weighted) / (n * total) - (n + 1) / n : null;
}

/** A point of a Lorenz curve: the poorest `places` share of the places hold `total` share of the sum (both 0..1). */
export interface LorenzPoint {
  readonly places: number;
  readonly total: number;
}

/**
 * The Lorenz curve of non-negative values: from (0, 0) to (1, 1), places sorted from the smallest value; null when
 * Gini is (fewer than 2 values, a negative or a sum of 0). Beyond `maxPoints` the places are thinned evenly.
 */
export function lorenzCurve(
  values: readonly number[],
  maxPoints: number = LORENZ_MAX_POINTS,
): LorenzPoint[] | null {
  if (gini(values) === null) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const total = sorted.reduce((s, v) => s + v, 0);
  const cumulative = [0];
  for (const v of sorted) {
    cumulative.push(cumulative.at(-1)! + v);
  }
  const steps = Math.min(n, Math.max(2, maxPoints) - 1);
  const indices = [
    ...new Set(Array.from({ length: steps + 1 }, (_, k) => Math.round((k * n) / steps))),
  ];
  return indices.map((i) => ({ places: i / n, total: cumulative[i] / total }));
}

/** Standard deviation ÷ mean (both over the places); null under 2 values or a mean ≤ 0. */
export function coefficientOfVariation(values: readonly number[]): number | null {
  if (values.length < 2) {
    return null;
  }
  const m = mean(values);
  return m > 0 ? standardDeviation(values) / m : null;
}

/** How many places one fifth holds, and their values' mean and median. */
export interface FifthSummary {
  readonly count: number;
  readonly mean: number;
  readonly median: number;
}

/** The places of one fifth and their values' mean and median. */
export interface Fifth extends FifthSummary {
  readonly ids: readonly string[];
}

/**
 * The bottom and top fifths of the places by value (each ⌊n/5⌋ places; ties by id so the split is stable); null under
 * {@link MIN_INEQUALITY_PLACES} places.
 */
export function fifths(
  values: ReadonlyMap<string, number>,
): { readonly bottom: Fifth; readonly top: Fifth } | null {
  const n = values.size;
  if (n < MIN_INEQUALITY_PLACES) {
    return null;
  }
  const sorted = [...values].sort(
    (a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0),
  );
  const k = Math.floor(n / 5);
  const part = (rows: readonly (readonly [string, number])[]): Fifth => {
    const vs = rows.map((r) => r[1]);
    return { ids: rows.map((r) => r[0]), count: rows.length, mean: mean(vs), median: median(vs) };
  };
  return { bottom: part(sorted.slice(0, k)), top: part(sorted.slice(n - k)) };
}

/**
 * One period's measures that need no ratio basis (wave F3, plan question 4): what the pipeline publishes per period in
 * `gaps/<CC>/<level>/<dataset id>.json` (`GapsPeriod`) and what {@link summarise} computes from loaded values, the same
 * formulas on both sides (the shared fixture `Locatrix.Tests/Fixtures/analytics/gaps-fixture.json` pins them).
 */
export interface PeriodSummary {
  readonly period: string;
  /** Places with a value (coverage gaps apart). */
  readonly n: number;
  /** Absent with no place. */
  readonly mean?: number;
  /** The population standard deviation; absent with no place. */
  readonly sd?: number;
  /** Gini of the values; absent under 2 places, with a value below 0 or a sum of 0. */
  readonly gini?: number;
  /** Absent under {@link MIN_INEQUALITY_PLACES} places. */
  readonly bottom?: FifthSummary;
  readonly top?: FifthSummary;
  /** Values below 0; absent when none. */
  readonly negatives?: number;
}

/** A period's {@link PeriodSummary} from its values (in the places' order: the sums follow it). */
export function summarise(period: string, values: ReadonlyMap<string, number>): PeriodSummary {
  const vs = [...values.values()];
  if (vs.length === 0) {
    return { period, n: 0 };
  }
  const split = fifths(values);
  const g = gini(vs);
  const negatives = vs.filter((v) => v < 0).length;
  return {
    period,
    n: vs.length,
    mean: mean(vs),
    sd: standardDeviation(vs),
    ...(g !== null ? { gini: g } : {}),
    ...(split ? { bottom: summaryOf(split.bottom), top: summaryOf(split.top) } : {}),
    ...(negatives > 0 ? { negatives } : {}),
  };
}

function summaryOf(fifth: Fifth): FifthSummary {
  return { count: fifth.count, mean: fifth.mean, median: fifth.median };
}

/** The spread of one period's values over the places. */
export interface PeriodSpread {
  readonly period: string;
  /** Places with a value (coverage gaps apart). */
  readonly n: number;
  readonly mean: number;
  readonly sd: number;
  /** Null without a ratio basis, under 2 places or a mean ≤ 0. */
  readonly cv: number | null;
  /** Null without a ratio basis, with a negative value or a sum of 0. */
  readonly gini: number | null;
  /** Null under {@link MIN_INEQUALITY_PLACES} places. */
  readonly bottom: FifthSummary | null;
  readonly top: FifthSummary | null;
  /** Top fifth's mean ÷ bottom fifth's; null without a ratio basis or a bottom mean ≤ 0. */
  readonly ratio: number | null;
  /** Top fifth's mean − bottom fifth's, in the indicator's unit. */
  readonly gap: number | null;
  /** Values below 0 (they rule Gini out). */
  readonly negatives: number;
}

/**
 * The spread a {@link PeriodSummary} gives for an indicator's ratio basis: `basis` null leaves Gini, the coefficient of
 * variation and the ratio out; a value below 0 leaves the coefficient of variation and the ratio out.
 */
export function spreadOf(summary: PeriodSummary, basis: RatioBasis | null): PeriodSpread {
  const { n } = summary;
  const m = summary.mean ?? NaN;
  const sd = summary.sd ?? NaN;
  const negatives = summary.negatives ?? 0;
  const bottom = summary.bottom ?? null;
  const top = summary.top ?? null;
  return {
    period: summary.period,
    n,
    mean: m,
    sd,
    cv: basis && negatives === 0 && n >= 2 && m > 0 ? sd / m : null,
    gini: basis ? (summary.gini ?? null) : null,
    bottom,
    top,
    ratio:
      basis && bottom && top && negatives === 0 && bottom.mean > 0 ? top.mean / bottom.mean : null,
    gap: bottom && top ? top.mean - bottom.mean : null,
    negatives,
  };
}

/** The spread of a period's values; `basis` null leaves the ratio measures out. */
export function periodSpread(
  period: string,
  values: ReadonlyMap<string, number>,
  basis: RatioBasis | null,
): PeriodSpread {
  return spreadOf(summarise(period, values), basis);
}

/** How a place's change from the start is measured: the difference, or the % change (base above 0 only). */
export type ChangeMode = 'diff' | 'pct';

/** One place of the catching-up scatter. */
export interface CatchUpPoint {
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly change: number;
}

/** The catching-up scatter: each place's start value against its change, Spearman's ρ and ρ with size held fixed. */
export interface CatchUp {
  readonly points: readonly CatchUpPoint[];
  /** Places with a start value but no end value (or the reverse). */
  readonly missingEnd: number;
  /** % change only: places left out for a start value ≤ 0. */
  readonly baseNotPositive: number;
  /** Spearman's ρ of start and change; null under 3 places or no variation. */
  readonly rho: number | null;
  /** Spearman's partial ρ of start and change with the control held fixed, over the places that have it. */
  readonly partial: { readonly rho: number | null; readonly n: number } | null;
}

/**
 * Start value against change to the end (difference, or % change when the start is above 0) for every place with
 * both; ρ of the two, and with a `control` (population density), the partial ρ from the ranks' pairwise correlations
 * over the places that also have a control value.
 */
export function catchUp(
  start: ReadonlyMap<string, number>,
  end: ReadonlyMap<string, number>,
  mode: ChangeMode,
  control?: ReadonlyMap<string, number> | null,
): CatchUp {
  const points: CatchUpPoint[] = [];
  let baseNotPositive = 0;
  for (const [id, a] of start) {
    const b = end.get(id);
    if (b === undefined) {
      continue;
    }
    if (mode === 'pct' && !(a > 0)) {
      baseNotPositive++;
      continue;
    }
    points.push({ id, start: a, end: b, change: mode === 'pct' ? ((b - a) / a) * 100 : b - a });
  }
  const missingEnd =
    [...start.keys()].filter((id) => !end.has(id)).length +
    [...end.keys()].filter((id) => !start.has(id)).length;
  const rho = spearman(
    points.map((p) => p.start),
    points.map((p) => p.change),
  );
  let partial: CatchUp['partial'] = null;
  if (control) {
    const held = points.filter((p) => control.has(p.id));
    const xs = held.map((p) => p.start);
    const ys = held.map((p) => p.change);
    const zs = held.map((p) => control.get(p.id)!);
    const rxy = spearman(xs, ys);
    const rxz = spearman(xs, zs);
    const ryz = spearman(ys, zs);
    partial = {
      rho: rxy !== null && rxz !== null && ryz !== null ? partialCorrelation(rxy, rxz, ryz) : null,
      n: held.length,
    };
  }
  return { points, missingEnd, baseNotPositive, rho, partial };
}
