import { ranks } from '../../../shared/analytics/stats';

/**
 * Explain… of the Relations tab (ADR-0090): an outcome Y against up to six indicators X1…Xk at once, on percentile
 * ranks over the places with every value (Spearman's world: a steady rise or fall counts, a few extreme places do not
 * pull). Least squares of rank(Y) on the X ranks (and the controls when asked); for each X its partial ρ with Y holding
 * all the others, the R² as the X's are added in the order chosen, and each X's drop in R² when it is removed. With
 * `groups` the ranks are first demeaned inside each parent place, so only differences within parents count.
 * Pure; never a cause: a partial ρ says whether X keeps a link with Y when the others are held equal.
 */

/** Fewest places a model needs (as the relations file's own rule). */
export const MIN_EXPLAIN_PLACES = 30;
/** A predictor whose share of variation the others account for exceeds this repeats them (VIF 10,000). */
const COLLINEAR_R2 = 0.9999;
/** |partial ρ| from which an X keeps a link with Y when the others are held equal. */
export const KEEP_FLOOR = 0.1;

export interface ExplainInput {
  readonly y: readonly (number | null)[];
  /** The X's, in the order chosen. */
  readonly xs: readonly (readonly (number | null)[])[];
  /** Held in every model (the level's controls); absent: none. */
  readonly controls?: readonly (readonly (number | null)[])[];
  /** Each place's parent: ranks are demeaned within parents; absent: across all places. */
  readonly groups?: readonly (string | null | undefined)[] | null;
  /** Fewest places (tests use fewer). */
  readonly minPlaces?: number;
}

export interface ExplainTerm {
  /** ρ of this X with Y alone, on the same places (and the same within-parent ranks). */
  readonly rho: number | null;
  /** Partial ρ with Y holding every other X and the controls. */
  readonly partial: number | null;
  /** R² once this X is added to the controls and the X's before it. */
  readonly step: number | null;
  /** How much R² falls when this X alone is removed. */
  readonly drop: number | null;
}

export type ExplainStatus = 'ok' | 'too-few' | 'constant' | 'collinear';

export interface ExplainResult {
  readonly status: ExplainStatus;
  /** Places with every value. */
  readonly n: number;
  /** R² of every X and control together. */
  readonly rSquared: number | null;
  /** R² of the controls alone; null without controls. */
  readonly base: number | null;
  readonly terms: readonly ExplainTerm[];
  /** Whether Y does not vary over the places (status `constant`). */
  readonly constantY: boolean;
  /** X indices that do not vary over the places (status `constant`). */
  readonly constant: readonly number[];
  /** X indices the X's before them (and the controls) already account for (status `collinear`). */
  readonly collinear: readonly number[];
}

/** Classifies a partial ρ: keeps the link, keeps it with the other sign than alone, loses it, or had none alone either. */
export type ExplainVerdict = 'keeps' | 'turns' | 'loses' | 'none';

export function explainVerdict(term: ExplainTerm): ExplainVerdict {
  if (term.partial === null || Math.abs(term.partial) < KEEP_FLOOR) {
    return term.rho === null || Math.abs(term.rho) < KEEP_FLOOR ? 'none' : 'loses';
  }
  return term.rho !== null &&
    Math.abs(term.rho) >= KEEP_FLOOR &&
    Math.sign(term.rho) !== Math.sign(term.partial)
    ? 'turns'
    : 'keeps';
}

function percentileRanks(values: readonly number[]): number[] {
  const n = values.length;
  return ranks(values).map((r) => (r - 0.5) / n);
}

function demean(values: number[], groups: readonly string[]): number[] {
  const sums = new Map<string, { s: number; n: number }>();
  groups.forEach((g, i) => {
    const e = sums.get(g) ?? { s: 0, n: 0 };
    e.s += values[i];
    e.n++;
    sums.set(g, e);
  });
  return values.map((v, i) => {
    const e = sums.get(groups[i])!;
    return v - e.s / e.n;
  });
}

/** Standardised columns (mean 0, variance 1); null for a column that does not vary. */
function standardise(column: readonly number[]): number[] | null {
  const n = column.length;
  const m = column.reduce((s, v) => s + v, 0) / n;
  const ss = column.reduce((s, v) => s + (v - m) ** 2, 0);
  if (!(ss > 1e-12 * n)) {
    return null;
  }
  const sd = Math.sqrt(ss / n);
  return column.map((v) => (v - m) / sd);
}

function dot(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i] * b[i];
  }
  return s / a.length;
}

/** Solves `m · x = v` (Gaussian elimination, partial pivoting); null when `m` is singular. */
export function solve(m: readonly (readonly number[])[], v: readonly number[]): number[] | null {
  const k = v.length;
  const a = m.map((row, i) => [...row, v[i]]);
  for (let col = 0; col < k; col++) {
    let pivot = col;
    for (let r = col + 1; r < k; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) {
        pivot = r;
      }
    }
    if (Math.abs(a[pivot][col]) < 1e-12) {
      return null;
    }
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let r = 0; r < k; r++) {
      if (r !== col) {
        const f = a[r][col] / a[col][col];
        for (let c = col; c <= k; c++) {
          a[r][c] -= f * a[col][c];
        }
      }
    }
  }
  return a.map((row, i) => row[k] / row[i]);
}

/** R² and standardised coefficients of `y` on the predictors `set` (indices into the correlation matrix). */
function fit(
  corr: readonly (readonly number[])[],
  ry: readonly number[],
  set: readonly number[],
): { r2: number; beta: number[] } | null {
  if (set.length === 0) {
    return { r2: 0, beta: [] };
  }
  const m = set.map((i) => set.map((j) => corr[i][j]));
  const v = set.map((i) => ry[i]);
  const beta = solve(m, v);
  if (!beta) {
    return null;
  }
  const r2 = beta.reduce((s, b, i) => s + b * v[i], 0);
  return { r2: Math.min(1, Math.max(0, r2)), beta };
}

/** Explains Y by the X's on ranks (see the file's comment). */
export function explain(input: ExplainInput): ExplainResult {
  const k = input.xs.length;
  const controls = input.controls ?? [];
  const minPlaces = input.minPlaces ?? MIN_EXPLAIN_PLACES;
  const columns = [input.y, ...input.xs, ...controls];
  const rows: number[] = [];
  for (let i = 0; i < input.y.length; i++) {
    const ok =
      columns.every((c) => {
        const v = c[i];
        return v !== null && v !== undefined && Number.isFinite(v);
      }) &&
      (!input.groups || !!input.groups[i]);
    if (ok) {
      rows.push(i);
    }
  }
  const n = rows.length;
  const empty = (status: ExplainStatus, extra: Partial<ExplainResult> = {}): ExplainResult => ({
    status,
    n,
    rSquared: null,
    base: null,
    terms: input.xs.map(() => ({ rho: null, partial: null, step: null, drop: null })),
    constantY: false,
    constant: [],
    collinear: [],
    ...extra,
  });
  if (n < Math.max(minPlaces, k + controls.length + 3)) {
    return empty('too-few');
  }
  const groups = input.groups ? rows.map((i) => input.groups![i]!) : null;
  const transformed = columns.map((c) => {
    const r = percentileRanks(rows.map((i) => c[i] as number));
    return groups ? demean(r, groups) : r;
  });
  const standard = transformed.map(standardise);
  const constant = standard.slice(1, 1 + k).flatMap((s, j) => (s ? [] : [j]));
  if (!standard[0] || constant.length > 0 || standard.slice(1 + k).some((s) => !s)) {
    return empty('constant', { constantY: !standard[0], constant });
  }
  const z = standard as number[][];
  // Predictors 0…k−1 are the X's, k… the controls; ry[j] = r(Y, predictor j).
  const predictors = z.slice(1);
  const corr = predictors.map((a) => predictors.map((b) => dot(a, b)));
  const ry = predictors.map((p) => dot(z[0], p));
  const controlSet = controls.map((_, c) => k + c);

  // An X the controls and the X's before it already account for repeats them.
  const collinear: number[] = [];
  const kept: number[] = [...controlSet];
  for (let j = 0; j < k; j++) {
    const others = fit(
      corr,
      corr[j],
      kept.filter((p) => p !== j),
    );
    if (!others || others.r2 > COLLINEAR_R2) {
      collinear.push(j);
    } else {
      kept.push(j);
    }
  }
  if (collinear.length > 0) {
    return empty('collinear', { collinear });
  }

  const all = [...controlSet, ...input.xs.map((_, j) => j)];
  const full = fit(corr, ry, all);
  const base = controls.length > 0 ? fit(corr, ry, controlSet) : null;
  if (!full) {
    return empty('collinear');
  }
  const terms = input.xs.map((_, j): ExplainTerm => {
    const step = fit(corr, ry, [...controlSet, ...input.xs.slice(0, j + 1).map((__, t) => t)]);
    const without = fit(
      corr,
      ry,
      all.filter((p) => p !== j),
    );
    const drop = without ? Math.max(0, full.r2 - without.r2) : null;
    const beta = full.beta[all.indexOf(j)];
    const rest = without ? 1 - without.r2 : 0;
    const partial =
      drop === null
        ? null
        : rest <= 1e-12
          ? 0
          : Math.sign(beta) * Math.sqrt(Math.min(1, drop / rest));
    return { rho: ry[j], partial, step: step?.r2 ?? null, drop };
  });
  return {
    status: 'ok',
    n,
    rSquared: full.r2,
    base: base?.r2 ?? null,
    terms,
    constantY: false,
    constant: [],
    collinear: [],
  };
}
