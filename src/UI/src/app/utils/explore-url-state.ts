/**
 * Explore keeps its view in the URL so a link reopens it exactly:
 * `?dataset=<dataset id>&indicator=<indicator id>&level=<level id>&period=<period>&place=<geo id>`.
 * `level` is the level shown (one of the catalog's levels with boundaries), `period` the period mapped and `place` the
 * selected place (none: no `place`). The page rewrites the URL (replaceUrl) once its data has loaded.
 */
export interface ExploreView {
  readonly dataset: string | null;
  readonly indicator: string | null;
  readonly level: string | null;
  readonly period: string | null;
  readonly place: string | null;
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
 * (kept when switching indicators), then the link's period, then the latest. Undefined when there is none.
 */
export function pickPeriod(
  periods: readonly string[],
  linked: string | null | undefined,
  previous: string | null | undefined,
  linkChanged: boolean,
): string | undefined {
  const order = linkChanged ? [linked, previous] : [previous, linked];
  return order.find((p): p is string => !!p && periods.includes(p)) ?? periods[0];
}
