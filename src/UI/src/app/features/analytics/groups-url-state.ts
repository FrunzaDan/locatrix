/**
 * URL state of the Analytics "Groups" tab (wave 19, agent G; phase 0 laid the keys): one indicator split by a grouping
 * of the places of a level.
 * `?tab=groups&gind=<dataset>/<indicator>&gperiod=<period>&glevel=<level id>`
 * `&gby=<grouping>` = `region` (the places' parent at the next coarser level), `size` (population bands) or
 * `<dataset>/<indicator>` of a categorical indicator (the mayor's party) with `&gbyperiod=<period>`;
 * `&gvalues=capita` = per inhabitant (computed in the browser, ADR-0030; absent: as published);
 * `&gwithin=1` = compare the groups inside each size band; `&gmatch=1` = compare each place with the places of the
 * same parent and size fifth in other groups ("similar places nearby"). Agent G owns this file and may refine the parsing, never
 * the keys (the page binds them as inputs).
 */
import { ON } from './analytics-url-state.constants';

export interface GroupsQuery {
  readonly gind?: string;
  readonly gperiod?: string;
  readonly glevel?: string;
  readonly gby?: string;
  readonly gbyperiod?: string;
  readonly gvalues?: string;
  readonly gwithin?: string;
  readonly gmatch?: string;
}

export interface GroupsUrlState {
  readonly indicator: string | null;
  readonly period: string | null;
  readonly level: string | null;
  /** `region`, `size` or a categorical indicator key; null: the default grouping. */
  readonly by: string | null;
  readonly byPeriod: string | null;
  /** `capita` (per inhabitant) or null (as published). */
  readonly values: string | null;
  readonly within: boolean;
  /** `gmatch=1`: compare each place with similar places nearby (same parent and size fifth, other groups). */
  readonly match: boolean;
}

export const GROUPS_KEYS = [
  'gind',
  'gperiod',
  'glevel',
  'gby',
  'gbyperiod',
  'gvalues',
  'gwithin',
  'gmatch',
] as const satisfies readonly (keyof GroupsQuery)[];

export function parseGroups(query: GroupsQuery): GroupsUrlState {
  return {
    indicator: query.gind || null,
    period: query.gperiod || null,
    level: query.glevel || null,
    by: query.gby || null,
    byPeriod: query.gbyperiod || null,
    values: query.gvalues || null,
    within: query.gwithin === ON,
    match: query.gmatch === ON,
  };
}

export function groupsParams(state: GroupsUrlState): Record<keyof GroupsQuery, string | null> {
  return {
    gind: state.indicator,
    gperiod: state.period,
    glevel: state.level,
    gby: state.by,
    gbyperiod: state.byPeriod,
    gvalues: state.values,
    gwithin: state.within ? ON : null,
    gmatch: state.match ? ON : null,
  };
}
