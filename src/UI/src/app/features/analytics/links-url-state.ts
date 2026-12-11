/**
 * URL state of the Analytics "Links" tab (wave 19, agent U; phase 0 laid the keys): the strongest links between
 * indicators that the build found (`links.json`, ADR-0058).
 * `?tab=links&llevel=<level id>&lcat=<category id>,<category id>` (links with an indicator in one of them; absent: all)
 * `&lsurvive=1` (only links that keep their strength under every control) `&lwithin=1` (only links whose sign holds in
 * most parent places) `&lchange=1` (only links that move together in changes, ADR-0088) `&lsort=rho|partial|n`
 * (absent: |ρ|). Agent U owns this file and may refine the parsing, never the
 * keys (the page binds them as inputs).
 */
import { ON } from './analytics-url-state.constants';

export interface LinksQuery {
  readonly llevel?: string;
  readonly lcat?: string;
  readonly lsurvive?: string;
  readonly lwithin?: string;
  readonly lchange?: string;
  readonly lsort?: string;
}

export interface LinksUrlState {
  readonly level: string | null;
  /** Category ids; null: every category. */
  readonly categories: readonly string[] | null;
  readonly survive: boolean;
  readonly within: boolean;
  /** Only links that move together in changes (ADR-0088). */
  readonly change: boolean;
  /** `rho`, `partial` or `n`; null: the default (|ρ|). */
  readonly sort: string | null;
}

export const LINKS_KEYS = [
  'llevel',
  'lcat',
  'lsurvive',
  'lwithin',
  'lchange',
  'lsort',
] as const satisfies readonly (keyof LinksQuery)[];

export function parseLinks(query: LinksQuery): LinksUrlState {
  const categories = (query.lcat ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    level: query.llevel || null,
    categories: categories.length > 0 ? [...new Set(categories)] : null,
    survive: query.lsurvive === ON,
    within: query.lwithin === ON,
    change: query.lchange === ON,
    sort: query.lsort || null,
  };
}

export function linksParams(state: LinksUrlState): Record<keyof LinksQuery, string | null> {
  return {
    llevel: state.level,
    lcat: state.categories && state.categories.length > 0 ? state.categories.join(',') : null,
    lsurvive: state.survive ? ON : null,
    lwithin: state.within ? ON : null,
    lchange: state.change ? ON : null,
    lsort: state.sort,
  };
}
