/**
 * URL state of the Analytics "Distance" tab (ADR-0146): one ranked indicator by the distance from the nearest large city.
 * `?tab=distance&diind=<dataset>/<indicator>&diperiod=<later period>`
 * `&difrom=<earlier period>` (absent: one period only),
 * `&dishow=change` (each place's % change from the earlier to the later period; absent: the values at each),
 * `&dicity=<code>` (only the places nearest to that city, a code of the published category; absent: all),
 * `&ditowns=1` (towns too; absent: communes only).
 * The level is the one the distances are published at, so it is no key. The page binds the keys as inputs.
 */
import { ON } from './analytics-url-state.constants';

/** The one value of `dishow`. */
export const CHANGE = 'change';

export interface DistanceQuery {
  readonly diind?: string;
  readonly diperiod?: string;
  readonly difrom?: string;
  readonly dishow?: string;
  readonly dicity?: string;
  readonly ditowns?: string;
}

export interface DistanceUrlState {
  readonly indicator: string | null;
  readonly period: string | null;
  /** The earlier period; null: none. */
  readonly from: string | null;
  /** `change`, or null: the values. */
  readonly show: string | null;
  /** The city's code; null: all. */
  readonly city: string | null;
  readonly towns: boolean;
}

export function parseDistance(query: DistanceQuery): DistanceUrlState {
  return {
    indicator: query.diind || null,
    period: query.diperiod || null,
    from: query.difrom || null,
    show: query.dishow || null,
    city: query.dicity || null,
    towns: query.ditowns === ON,
  };
}

export function distanceParams(
  state: DistanceUrlState,
): Record<keyof DistanceQuery, string | null> {
  return {
    diind: state.indicator,
    diperiod: state.period,
    difrom: state.from,
    dishow: state.show,
    dicity: state.city,
    ditowns: state.towns ? ON : null,
  };
}
