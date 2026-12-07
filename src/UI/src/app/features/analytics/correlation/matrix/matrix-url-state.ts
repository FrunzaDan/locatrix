/**
 * URL state of the correlation matrix, a sub-view of the Correlation (2D) tab (wave 20b, agent A3):
 * `?tab=correlation&cview=matrix&mcat=<category id>,<category id>&mind=<dataset>/<indicator>,…&mlevel=<level id>`
 * `&mperiod=<year>`. `cview=matrix` shows the matrix instead of the two-indicator chart; `mcat` = the catalog
 * categories the indicators come from; `mind` = the indicators chosen among them (≤ 12; absent: the first 12);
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
  /** Category ids; null: the default category. */
  readonly categories: readonly string[] | null;
  /** Indicator keys; null: the first indicators of the categories. */
  readonly indicators: readonly string[] | null;
  readonly level: string | null;
  /** A year; null: each indicator's latest period. */
  readonly period: string | null;
}

export const MATRIX_KEYS = [
  'cview',
  'mcat',
  'mind',
  'mlevel',
  'mperiod',
] as const satisfies readonly (keyof MatrixQuery)[];

function list(text: string | undefined): string[] | null {
  const parts = [
    ...new Set(
      (text ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  return parts.length > 0 ? parts : null;
}

export function parseMatrix(query: MatrixQuery): MatrixUrlState {
  return {
    active: query.cview === MATRIX_VIEW,
    categories: list(query.mcat),
    indicators: list(query.mind),
    level: query.mlevel || null,
    period: query.mperiod && /^\d{4}$/.test(query.mperiod) ? query.mperiod : null,
  };
}

export function matrixParams(state: MatrixUrlState): Record<keyof MatrixQuery, string | null> {
  return {
    cview: state.active ? MATRIX_VIEW : null,
    mcat: state.categories?.length ? state.categories.join(',') : null,
    mind: state.indicators?.length ? state.indicators.join(',') : null,
    mlevel: state.level,
    mperiod: state.period,
  };
}
