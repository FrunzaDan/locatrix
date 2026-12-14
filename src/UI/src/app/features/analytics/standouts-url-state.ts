/**
 * URL state of the Analytics "Stand-outs" tab (ADR-0087; phase 0 laid the keys, agent E owns this file and may refine
 * the parsing, never the keys: the page binds them as inputs): which places sit far from what their size and wealth
 * predict on one indicator?
 * `?tab=standouts&soind=<dataset>/<indicator>&solevel=<level id>&soperiod=<period>`
 * `&sodir=above|below` (the table lists the places above or below the fit; absent: both)
 * `&soplace=<place id>` (the selected place, framed on the map; an id not at the level is ignored).
 */
export interface StandoutsQuery {
  readonly soind?: string;
  readonly solevel?: string;
  readonly soperiod?: string;
  readonly sodir?: string;
  readonly soplace?: string;
}

export interface StandoutsUrlState {
  readonly indicator: string | null;
  readonly level: string | null;
  readonly period: string | null;
  /** `above` or `below`; null: both. */
  readonly direction: string | null;
  /** The selected place's id; null: none. */
  readonly place: string | null;
}

export const STANDOUTS_KEYS = [
  'soind',
  'solevel',
  'soperiod',
  'sodir',
  'soplace',
] as const satisfies readonly (keyof StandoutsQuery)[];

export function parseStandouts(query: StandoutsQuery): StandoutsUrlState {
  return {
    indicator: query.soind || null,
    level: query.solevel || null,
    period: query.soperiod || null,
    direction: query.sodir || null,
    place: query.soplace || null,
  };
}

export function standoutsParams(
  state: StandoutsUrlState,
): Record<keyof StandoutsQuery, string | null> {
  return {
    soind: state.indicator,
    solevel: state.level,
    soperiod: state.period,
    sodir: state.direction,
    soplace: state.place,
  };
}
