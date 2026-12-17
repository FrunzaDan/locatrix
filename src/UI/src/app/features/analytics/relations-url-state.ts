/**
 * URL state of the Analytics "Relations" tab (ADR-0090, relations wave 2026-12-17, agent C): any indicator against every
 * other one of a level (`relations/<CC>/<level>.json`), or an outcome against several at once.
 * `?tab=relations&rlevel=<level id>&rmode=with|explain` (absent: `with`)
 * What goes with…: `&rind=<dataset>/<indicator>` `&rcat=<category id>,…` (rows of those categories; absent: all)
 * `&rgrade=<grade>,…` (rows with those evidence grades; absent: all) `&rsort=grade` (absent: |ρ|).
 * Explain…: `&ry=<dataset>/<indicator>` `&rx=<dataset>/<indicator>,…` (up to {@link MAX_EXPLAIN} in the order chosen)
 * `&rwithin=1` (ranks compared inside each parent place) `&rctl=1` (the level's controls held too).
 */
import { ON } from './analytics-url-state.constants';

/** Most indicators an outcome is set against at once. */
export const MAX_EXPLAIN = 6;

export type RelationsMode = 'with' | 'explain';
export const RELATIONS_MODES: readonly RelationsMode[] = ['with', 'explain'];
export type RelationsSort = 'rho' | 'grade';

export interface RelationsQuery {
  readonly rmode?: string;
  readonly rlevel?: string;
  readonly rind?: string;
  readonly rcat?: string;
  readonly rgrade?: string;
  readonly rsort?: string;
  readonly ry?: string;
  readonly rx?: string;
  readonly rwithin?: string;
  readonly rctl?: string;
}

export interface RelationsUrlState {
  readonly mode: RelationsMode;
  readonly level: string | null;
  /** The indicator set against every other (What goes with…). */
  readonly indicator: string | null;
  /** Category ids; null: every category. */
  readonly categories: readonly string[] | null;
  /** Evidence grades; null: every grade. */
  readonly grades: readonly string[] | null;
  readonly sort: RelationsSort;
  /** The outcome (Explain…). */
  readonly y: string | null;
  /** The indicators set against it, in the order chosen; [] none. */
  readonly xs: readonly string[];
  readonly within: boolean;
  readonly controls: boolean;
}

export const RELATIONS_KEYS = [
  'rmode',
  'rlevel',
  'rind',
  'rcat',
  'rgrade',
  'rsort',
  'ry',
  'rx',
  'rwithin',
  'rctl',
] as const satisfies readonly (keyof RelationsQuery)[];

function list(text: string | undefined): string[] {
  return [
    ...new Set(
      (text ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

/** The URL's keys as asked; the X list keeps every id (the panel cuts it at {@link MAX_EXPLAIN} with a notice). */
export function parseRelations(query: RelationsQuery): RelationsUrlState {
  const categories = list(query.rcat);
  const grades = list(query.rgrade);
  return {
    mode: query.rmode === 'explain' ? 'explain' : 'with',
    level: query.rlevel || null,
    indicator: query.rind || null,
    categories: categories.length > 0 ? categories : null,
    grades: grades.length > 0 ? grades : null,
    sort: query.rsort === 'grade' ? 'grade' : 'rho',
    y: query.ry || null,
    xs: list(query.rx),
    within: query.rwithin === ON,
    controls: query.rctl === ON,
  };
}

/** The keys to write; defaults stay out of the URL. */
export function relationsParams(
  state: RelationsUrlState,
): Record<keyof RelationsQuery, string | null> {
  return {
    rmode: state.mode === 'with' ? null : state.mode,
    rlevel: state.level,
    rind: state.indicator,
    rcat: state.categories && state.categories.length > 0 ? state.categories.join(',') : null,
    rgrade: state.grades && state.grades.length > 0 ? state.grades.join(',') : null,
    rsort: state.sort === 'rho' ? null : state.sort,
    ry: state.y,
    rx: state.xs.length > 0 ? state.xs.join(',') : null,
    rwithin: state.within ? ON : null,
    rctl: state.controls ? ON : null,
  };
}
