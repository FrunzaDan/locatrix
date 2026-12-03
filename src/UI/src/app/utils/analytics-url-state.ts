/**
 * Analytics keeps its state in the URL so a comparison or a correlation can be shared:
 * `?tab=compare|correlation&indicator=<dataset>/<indicator>&places=<geo id>,…` (up to {@link MAX_COMPARED})
 * `&x=<dataset>/<indicator>&xperiod=<period>&y=<dataset>/<indicator>&yperiod=<period>&level=<level id>` (the level
 * whose places are correlated, one of the catalog's levels both indicators are published at).
 * Both tabs' parameters stay in the URL, so switching tabs (or sharing a link) restores each one. No `places`
 * means the default (the country); an empty `places=` means the user removed every place.
 */
export const ANALYTICS_TABS = ['compare', 'correlation'] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];
export const DEFAULT_TAB: AnalyticsTab = 'compare';

/** Maximum places compared at once (stays within the categorical palette, which is never cycled). */
export const MAX_COMPARED = 6;

export interface CompareUrlState {
  /** Indicator key `<dataset>/<indicator>`. */
  readonly indicator: string | null;
  /** null: not given (default places); []: none chosen. */
  readonly places: readonly string[] | null;
}

export interface CorrelationUrlState {
  readonly x: string | null;
  readonly xPeriod: string | null;
  readonly y: string | null;
  readonly yPeriod: string | null;
  /** Level id of the places correlated (catalog `levels`). */
  readonly level: string | null;
}

/** What a panel resolved from its query parameters, and why parts of them were not used. */
export interface PanelUrlReport<T> {
  readonly state: T;
  readonly notices: readonly string[];
  /** The parameters the state was resolved from; a report for older parameters is stale. */
  readonly query: AnalyticsQuery;
}

/** Raw query parameters as bound to the page inputs (absent → undefined). */
export interface AnalyticsQuery {
  readonly tab?: string;
  readonly indicator?: string;
  readonly places?: string;
  readonly x?: string;
  readonly xperiod?: string;
  readonly y?: string;
  readonly yperiod?: string;
  readonly level?: string;
}

/** Whether every parameter a report was resolved from still has the same value. */
export function isCurrent(reported: AnalyticsQuery, current: AnalyticsQuery): boolean {
  return (Object.keys(reported) as (keyof AnalyticsQuery)[]).every(
    (key) => (reported[key] ?? null) === (current[key] ?? null),
  );
}

export function parseTab(text: string | null | undefined): AnalyticsTab | null {
  return ANALYTICS_TABS.find((t) => t === text) ?? null;
}

/** "XX, XX1,,XX1" → ["XX", "XX1"] (trimmed, empty parts and repeats dropped); absent or empty → null. */
export function parseList(text: string | null | undefined): string[] | null {
  const ids = [
    ...new Set(
      (text ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  return ids.length > 0 ? ids : null;
}

/** ["XX", "XX1"] → "XX,XX1"; [] → "" (an explicitly empty list); null → null (parameter left out). */
export function formatList(ids: readonly string[] | null): string | null {
  return ids ? ids.join(',') : null;
}

export function parseCompare(query: AnalyticsQuery): CompareUrlState {
  return {
    indicator: query.indicator || null,
    places: query.places === undefined ? null : (parseList(query.places) ?? []),
  };
}

export function parseCorrelation(query: AnalyticsQuery): CorrelationUrlState {
  return {
    x: query.x || null,
    xPeriod: query.xperiod || null,
    y: query.y || null,
    yPeriod: query.yperiod || null,
    level: query.level || null,
  };
}

/** Every Analytics query parameter; null removes it from the URL. */
export function toQueryParams(
  tab: AnalyticsTab,
  compare: CompareUrlState,
  correlation: CorrelationUrlState,
): Record<keyof AnalyticsQuery, string | null> {
  return {
    tab,
    indicator: compare.indicator,
    places: formatList(compare.places),
    x: correlation.x,
    xperiod: correlation.xPeriod,
    y: correlation.y,
    yperiod: correlation.yPeriod,
    level: correlation.level,
  };
}

export interface Choice<T> {
  readonly value: T | null;
  /** The requested value when it was not one of the options (shown in a notice), else null. */
  readonly rejected: string | null;
}

/** The requested value if it is one of the options; otherwise the fallback (absent request → no rejection). */
export function resolveChoice<T extends string>(
  requested: string | null | undefined,
  options: readonly T[],
  fallback: T | null,
): Choice<T> {
  const match = options.find((o) => o === requested);
  return match !== undefined
    ? { value: match, rejected: null }
    : { value: fallback, rejected: requested || null };
}

export interface PlaceResolution {
  readonly ids: readonly string[];
  /** Ids that name no place. */
  readonly unknown: readonly string[];
  /** Known places that have no data for the indicator. */
  readonly unavailable: readonly string[];
  /** Valid places beyond the maximum. */
  readonly overflow: readonly string[];
}

/** Requested places in order: unknown ids and places without data are left out, then the list is cut at `max`. */
export function resolvePlaces(
  requested: readonly string[],
  isKnown: (id: string) => boolean,
  available: ReadonlySet<string>,
  max: number = MAX_COMPARED,
): PlaceResolution {
  const unique = [...new Set(requested)];
  const valid = unique.filter((id) => available.has(id));
  return {
    ids: valid.slice(0, max),
    unknown: unique.filter((id) => !available.has(id) && !isKnown(id)),
    unavailable: unique.filter((id) => !available.has(id) && isKnown(id)),
    overflow: valid.slice(max),
  };
}

/** Short sentences for the places of a link that were left out. */
export function placeNotices(
  resolution: PlaceResolution,
  name: (id: string) => string,
  max: number = MAX_COMPARED,
): string[] {
  const notices: string[] = [];
  if (resolution.unknown.length > 0) {
    notices.push(
      `Unknown place ${plural(resolution.unknown.length, 'id', 'ids')} left out: ${resolution.unknown.join(', ')}.`,
    );
  }
  if (resolution.unavailable.length > 0) {
    notices.push(
      `No data for this indicator, left out: ${resolution.unavailable.map(name).join(', ')}.`,
    );
  }
  if (resolution.overflow.length > 0) {
    notices.push(
      `At most ${max} places can be compared; left out: ${resolution.overflow.map(name).join(', ')}.`,
    );
  }
  return notices;
}

/** "“nope/x” is not an available indicator; showing Population instead." */
export function choiceNotice(what: string, rejected: string, shown: string | null): string {
  return shown
    ? `“${rejected}” is not an available ${what}; showing ${shown} instead.`
    : `“${rejected}” is not an available ${what}.`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}
