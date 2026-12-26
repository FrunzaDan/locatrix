/**
 * Explore keeps its view in the URL so a link reopens it exactly:
 * `?dataset=<dataset id>&indicator=<indicator id>&level=<level id>&period=<period>&place=<geo id>`.
 * `level` is the level shown (one of the catalog's levels with boundaries), `period` the period mapped and `place` the
 * selected place (none: no `place`). `category=<category id>` is the indicator picker's category filter (none: all) and
 * `tab=uat` the drill-down tab under the map (the default, the ranking tab, is left out). `draw=people` draws places as
 * circles sized by their people (ADR-0134; areas, the default, are left out). The page rewrites the URL (replaceUrl) once its data has loaded.
 */
export interface ExploreView {
  readonly dataset: string | null;
  readonly indicator: string | null;
  readonly level: string | null;
  readonly period: string | null;
  readonly place: string | null;
  readonly category?: string | null;
  readonly tab?: string | null;
}

/** The tabs under the map: the ranking of the level shown (default) and the drill-down into a place's municipalities. */
export type ExploreTab = 'ranking' | 'uat';
export const DEFAULT_TAB: ExploreTab = 'ranking';

/** The tab a link names; `ok` is false for a value that is no tab (the default is shown; the page says so). */
export function parseTab(raw: string | null | undefined): { tab: ExploreTab; ok: boolean } {
  if (!raw) {
    return { tab: DEFAULT_TAB, ok: true };
  }
  return raw === 'uat' || raw === 'ranking'
    ? { tab: raw, ok: true }
    : { tab: DEFAULT_TAB, ok: false };
}

/** The `tab` query value of a tab: null (left out) for the default. */
export function tabQuery(tab: ExploreTab): string | null {
  return tab === DEFAULT_TAB ? null : tab;
}

/** How the map draws places: as their areas (default) or as circles sized by their people (ADR-0134). */
export type DrawMode = 'areas' | 'people';
export const DEFAULT_DRAW: DrawMode = 'areas';

/** What a link's `draw` asks for; `ok` is false for a value that is neither (areas are drawn; the page says so). */
export function parseDraw(raw: string | null | undefined): { mode: DrawMode; ok: boolean } {
  if (!raw) {
    return { mode: DEFAULT_DRAW, ok: true };
  }
  return raw === 'people' || raw === 'areas'
    ? { mode: raw, ok: true }
    : { mode: DEFAULT_DRAW, ok: false };
}

/** The `draw` query value: null (left out) for areas. */
export function drawQuery(mode: DrawMode): string | null {
  return mode === DEFAULT_DRAW ? null : mode;
}

/** The query parameters of a view; a missing part is null (removed from the URL). */
export function exploreQuery(
  view: ExploreView,
): Readonly<Record<keyof ExploreView, string | null>> {
  return {
    dataset: view.dataset || null,
    indicator: view.indicator || null,
    level: view.level || null,
    period: view.period || null,
    place: view.place || null,
    category: view.category || null,
    tab: view.tab || null,
  };
}

/** Whether any of `params` differs from the current query (`get` reads one parameter, null when absent). */
export function queryChanged(
  get: (key: string) => string | null,
  params: Readonly<Record<string, string | null>>,
): boolean {
  return Object.entries(params).some(([key, value]) => (get(key) ?? null) !== (value ?? null));
}

/**
 * The period to map among `periods` (latest first): a period the link has just named wins, then the one shown before
 * (kept when switching indicators), then the link's period, then `first`: the latest by default, a modelled
 * indicator's default period when the page passes `defaultPeriod` (ADR-0041). Undefined when there is none.
 */
export function pickPeriod(
  periods: readonly string[],
  linked: string | null | undefined,
  previous: string | null | undefined,
  linkChanged: boolean,
  first: string | undefined = periods[0],
): string | undefined {
  const order = linkChanged ? [linked, previous] : [previous, linked];
  return order.find((p): p is string => !!p && periods.includes(p)) ?? first;
}
