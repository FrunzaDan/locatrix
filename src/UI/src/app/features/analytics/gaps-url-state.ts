/**
 * URL state of the Analytics "Gaps" tab (wave 20b, agent A1): how far apart the places of one level are on one
 * indicator, at every period.
 * `?tab=gaps&gapind=<dataset>/<indicator>&gaplevel=<level id>`
 * `&gapmeasure=gini|cv|ratio|gap|sd` (the measure drawn over time; absent: the first the indicator allows)
 * `&gapperiod=<period>` (the Lorenz curve's period; absent: the latest)
 * `&gapcatch=1` (the "catching up" scatter is open) `&gapfrom=<period>` (its start; absent: the earliest)
 * `&gapchange=diff|pct` (the change to the latest period as a difference or a % change; absent: as the indicator's
 * change views do). Wave 22: `&gapw=1` (Gini, the coefficient of variation, the mean and the Lorenz curve weighted by
 * population; absent: each place once). Wave F: `&gtheme=<category id>` (the example gallery shows only the examples of that
 * theme; an id no example has is ignored). The page binds the keys as inputs; the panel resolves them against the data.
 */
import { ON } from './analytics-url-state.constants';

export interface GapsQuery {
  readonly gapind?: string;
  readonly gaplevel?: string;
  readonly gapmeasure?: string;
  readonly gapperiod?: string;
  readonly gapcatch?: string;
  readonly gapfrom?: string;
  readonly gapchange?: string;
  readonly gapw?: string;
  readonly gtheme?: string;
}

export interface GapsUrlState {
  readonly indicator: string | null;
  readonly level: string | null;
  /** `gini`, `cv`, `ratio`, `gap` or `sd`; null: the default. */
  readonly measure: string | null;
  /** The Lorenz curve's period; null: the default. */
  readonly period: string | null;
  readonly catchUp: boolean;
  /** The catching-up scatter's start period; null: the default. */
  readonly from: string | null;
  /** `diff` or `pct`; null: the default. */
  readonly change: string | null;
  /** Weighted by population (wave 22). */
  readonly weighted: boolean;
  /** The gallery's theme filter (a category id); null: every example. */
  readonly theme: string | null;
}

export const GAPS_KEYS = [
  'gapind',
  'gaplevel',
  'gapmeasure',
  'gapperiod',
  'gapcatch',
  'gapfrom',
  'gapchange',
  'gapw',
  'gtheme',
] as const satisfies readonly (keyof GapsQuery)[];

export function parseGaps(query: GapsQuery): GapsUrlState {
  return {
    indicator: query.gapind || null,
    level: query.gaplevel || null,
    measure: query.gapmeasure || null,
    period: query.gapperiod || null,
    catchUp: query.gapcatch === ON,
    from: query.gapfrom || null,
    change: query.gapchange || null,
    weighted: query.gapw === ON,
    theme: query.gtheme || null,
  };
}

export function gapsParams(state: GapsUrlState): Record<keyof GapsQuery, string | null> {
  return {
    gapind: state.indicator,
    gaplevel: state.level,
    gapmeasure: state.measure,
    gapperiod: state.period,
    gapcatch: state.catchUp ? ON : null,
    gapfrom: state.catchUp ? state.from : null,
    gapchange: state.catchUp ? state.change : null,
    gapw: state.weighted ? ON : null,
    gtheme: state.theme,
  };
}
