import { chartInk, ColorTheme, sequentialRamp } from '../../core/theme/palette';
import { pearson, ranks } from './stats';

/**
 * Pure helpers of the correlation matrix (wave 20b, agent A3; ADR-0058, ADR-0048): Spearman's ρ of every pair of up to
 * {@link MAX_MATRIX} indicators over the places of one level, computed in the browser from the published values, with
 * n per cell, the cells that are never shown (a justice indicator against a civic or identity one) and a colour that
 * says only how strong and which way the ranks go: correlation has no better or worse, so neither red nor green.
 */

/** Most indicators in one matrix: 12 × 12 cells stay readable and cheap to compute. */
export const MAX_MATRIX = 12;
/** Fewest places with both values for a cell to show ρ. */
export const MIN_PAIR_N = 10;

/** One indicator's values by place id, at the period it is shown for. */
export interface MatrixColumn {
  readonly key: string;
  readonly values: ReadonlyMap<string, number>;
}

/**
 * What a cell holds: `self` (the diagonal), `forbidden` (the pair is never combined, ADR-0048), `few` (fewer than
 * {@link MIN_PAIR_N} places have both values), `flat` (one side has one value only) or `rho` with its n.
 */
export type MatrixCell =
  | { readonly kind: 'self' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'few'; readonly n: number }
  | { readonly kind: 'flat'; readonly n: number }
  | { readonly kind: 'rho'; readonly rho: number; readonly n: number };

/** Spearman's ρ and n of two columns over the places both have; `few`/`flat` say why there is none. */
export function pairCell(a: MatrixColumn, b: MatrixColumn): MatrixCell {
  const [small, large] = a.values.size <= b.values.size ? [a, b] : [b, a];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [id, value] of small.values) {
    const other = large.values.get(id);
    if (other !== undefined) {
      xs.push(value);
      ys.push(other);
    }
  }
  if (xs.length < MIN_PAIR_N) {
    return { kind: 'few', n: xs.length };
  }
  const r = pearson(ranks(xs), ranks(ys));
  return r ? { kind: 'rho', rho: r.r, n: xs.length } : { kind: 'flat', n: xs.length };
}

/**
 * Every cell of the matrix, row by row (symmetric: cell [i][j] and [j][i] hold the same ρ and n). `forbidden(i, j)`
 * says a pair is never combined; its cell is empty whatever the data hold.
 */
export function rankMatrix(
  columns: readonly MatrixColumn[],
  forbidden: (i: number, j: number) => boolean,
): MatrixCell[][] {
  const cells: MatrixCell[][] = columns.map(() => new Array<MatrixCell>(columns.length));
  for (let i = 0; i < columns.length; i++) {
    cells[i][i] = { kind: 'self' };
    for (let j = i + 1; j < columns.length; j++) {
      const cell: MatrixCell = forbidden(i, j)
        ? { kind: 'forbidden' }
        : pairCell(columns[i], columns[j]);
      cells[i][j] = cell;
      cells[j][i] = cell;
    }
  }
  return cells;
}

/** The key of an unordered pair of indicator keys (`<dataset>/<indicator>`), the same in either order. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

// ---- Colour ----

/** Lower bounds of |ρ| of the strength steps 1…4; under the first the cell stays unfilled. */
export const STRENGTH_STEPS = [0.2, 0.4, 0.6, 0.8] as const;

/** 0 (|ρ| under 0.2) … 4 (|ρ| of 0.8 or more). */
export function strengthStep(rho: number): number {
  const size = Math.abs(rho);
  return STRENGTH_STEPS.filter((bound) => size >= bound).length;
}

/** Which steps of the ramps the strength steps 1…4 take (blue has 7 steps, orange 5). */
const BLUE_STEPS = [0, 2, 4, 6] as const;
/** The orange's third step is too dim for either ink on the light ramp and too bright on the dark one (4.5:1). */
const ORANGE_STEPS = { light: [0, 1, 3, 4], dark: [0, 1, 2, 4] } as const;

export interface CellFill {
  readonly background: string;
  /** The ink with the better contrast on the background. */
  readonly ink: string;
}

/**
 * The fill of a ρ: blue for a positive one (ranks rise together), orange for a negative one (one rises as the other
 * falls), darker for a stronger one; null under |ρ| 0.2. Neither is better or worse, and the number is always printed.
 */
export function cellFill(rho: number, theme: ColorTheme = 'light'): CellFill | null {
  const step = strengthStep(rho);
  if (step === 0) {
    return null;
  }
  const positive = rho > 0;
  const ramp = sequentialRamp(positive ? 'blue' : 'orange', theme);
  const background = ramp[(positive ? BLUE_STEPS : ORANGE_STEPS[theme])[step - 1]];
  return { background, ink: readableInk(background) };
}

/** One entry of the key: a strength step of a sign, with its fill. */
export interface KeyStep {
  readonly sign: 'positive' | 'negative';
  /** The step's |ρ| range, "0.2 to 0.4"; the last is open ended. */
  readonly from: number;
  readonly to: number | null;
  readonly fill: CellFill;
}

/** The key of the colours: every strength step, positive then negative. */
export function colourKey(theme: ColorTheme = 'light'): KeyStep[] {
  return (['positive', 'negative'] as const).flatMap((sign) =>
    STRENGTH_STEPS.map((from, i) => ({
      sign,
      from,
      to: STRENGTH_STEPS[i + 1] ?? null,
      fill: cellFill(sign === 'positive' ? from : -from, theme)!,
    })),
  );
}

/** Contrast ratio of two #rrggbb colours (WCAG 2). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function luminance(hex: string): number {
  const channel = (at: number): number => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** The chart's primary or its inverse ink, whichever reads better on `background`. */
function readableInk(background: string): string {
  const dark = chartInk('light').primary;
  const light = chartInk('light').surface;
  return contrast(background, dark) >= contrast(background, light) ? dark : light;
}

// ---- Rows (CSV) ----

/** One unordered pair as a table row. */
export interface MatrixRow {
  readonly x: string;
  readonly y: string;
  readonly cell: MatrixCell;
  readonly found: boolean;
}

/** The upper triangle as rows, in matrix order. */
export function matrixRows(
  labels: readonly string[],
  cells: readonly (readonly MatrixCell[])[],
  found: (i: number, j: number) => boolean,
): MatrixRow[] {
  const rows: MatrixRow[] = [];
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      rows.push({ x: labels[i], y: labels[j], cell: cells[i][j], found: found(i, j) });
    }
  }
  return rows;
}
