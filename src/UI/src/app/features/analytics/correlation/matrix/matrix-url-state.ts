/**
 * URL state of the correlation matrix, a sub-view of the Correlation (2D) tab (wave 20b, agent A3):
 * `?tab=correlation&cview=matrix&mcat=<category id>,<category id>&mind=<dataset>/<indicator>,…&mlevel=<level id>`
 * `&mperiod=<year>`. `cview=matrix` shows the matrix instead of the two-indicator chart; `mcat` = the catalog
 * categories the indicators come from; `mind` = the indicators chosen among them (≤ 12; absent: the first 12). An empty
 * `mcat=` or `mind=` means the reader unticked them all, as `places=` does on Over time;
 * `mperiod` = each indicator at its latest period in or before this year (absent: each at its own latest).
 * Every other tab passes these keys through unchanged.
 */

/** The value of `cview` that shows the matrix. */
export const MATRIX_VIEW = 'matrix';

export interface MatrixQuery {
  readonly cview?: string;
  readonly mcat?: string;
  readonly mind?: string;
  readonly mlevel?: string;
  readonly mperiod?: string;
}

export interface MatrixUrlState {
  readonly active: boolean;
  /** Category ids; null: the default category; []: none chosen. */
  readonly categories: readonly string[] | null;
  /** Indicator keys; null: the first indicators of the categories; []: none chosen. */
  readonly indicators: readonly string[] | null;
  readonly level: string | null;
  /** A year; null: each indicator's latest period. */
  readonly period: string | null;
}

/** "a, b,a" → [a, b]; "" → [] (none chosen); absent → null (the default). */
export function splitList(text: string | undefined): string[] | null {
  return text === undefined
    ? null
    : [
        ...new Set(
          text
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ];
}

export function parseMatrix(query: MatrixQuery): MatrixUrlState {
  return {
    active: query.cview === MATRIX_VIEW,
    categories: splitList(query.mcat),
    indicators: splitList(query.mind),
    level: query.mlevel || null,
    period: query.mperiod && /^\d{4}$/.test(query.mperiod) ? query.mperiod : null,
  };
}

export function matrixParams(state: MatrixUrlState): Record<keyof MatrixQuery, string | null> {
  return {
    cview: state.active ? MATRIX_VIEW : null,
    mcat: state.categories?.join(',') ?? null,
    mind: state.indicators?.join(',') ?? null,
    mlevel: state.level,
    mperiod: state.period,
  };
}
