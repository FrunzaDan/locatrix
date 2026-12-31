import { formatNumber } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { ON } from './analytics-url-state.constants';
import { GapsQuery, GapsUrlState, gapsParams, parseGaps } from './gaps-url-state';
import { GroupsQuery, GroupsUrlState, groupsParams } from './groups-url-state';
import {
  DistanceQuery,
  distanceParams,
  DistanceUrlState,
  parseDistance,
} from './distance-url-state';
import { LinksQuery, LinksUrlState, linksParams } from './links-url-state';
import {
  ClustersQuery,
  ClustersUrlState,
  clustersParams,
  parseClusters,
} from './clusters-url-state';
import {
  StandoutsQuery,
  StandoutsUrlState,
  parseStandouts,
  standoutsParams,
} from './standouts-url-state';
import {
  MatrixQuery,
  MatrixUrlState,
  matrixParams,
  parseMatrix,
} from './correlation/matrix/matrix-url-state';
import {
  parseRelations,
  RelationsQuery,
  relationsParams,
  RelationsUrlState,
} from './relations-url-state';

/**
 * Analytics keeps its state in the URL so a comparison or a correlation can be shared:
 * `?tab=compare|correlation&indicator=<dataset>/<indicator>&places=<geo id>,…` (up to {@link MAX_COMPARED})
 * `&others=1` (the other places of their level drawn grey behind them)
 * `&x=<dataset>/<indicator>&xperiod=<period>&y=<dataset>/<indicator>&yperiod=<period>&level=<level id>` (the level
 * whose places are correlated, one of the catalog's levels both indicators are published at), `&cplace=<geo id>` (2D only:
 * a place picked out on the chart; one that is not on it is ignored), and for the 3D tab
 * `&z=<dataset>/<indicator>&zperiod=<period>` (ADR-0028). The two correlation tabs share X, Y and the level.
 * Correlation options (both tabs unless said): `xfrom`/`yfrom` (`zfrom` on the 3D tab) = the earlier period of a % change
 * computed in the browser (ADR-0030), the axis's own period being the later one; `logx=1`/`logy=1` (`logz=1` on 3D) =
 * a log axis; 2D only: `lag=<k>` = Y's period is X's plus k years, and `size=1` = dot size by population. A tab passes
 * the other tab's options through unchanged. Relations wave (ADR-0092): an axis computed from its indicator A and a
 * second one B, `xop=minus|over|share&xwith=<dataset>/<indicator>&xwithperiod=<period>` (and `y…`, `z…`; the period
 * left out while it is B's default, A's period or the nearest).
 * Both tabs' parameters stay in the URL, so switching tabs (or sharing a link) restores each one. No `places`
 * means the default (the country); an empty `places=` means the user removed every place.
 * Wave 20b: the correlation matrix, a view of the Correlation (2D) tab (`cview=matrix` and `m…` keys,
 * `correlation/matrix/matrix-url-state.ts`). Wave 19: the Groups tab (`g…` keys, `groups-url-state.ts`) and the Links tab (`l…` keys, `links-url-state.ts`); every
 * tab passes the others' parameters through.
 * Wave 20b: the Gaps tab (`gap…` keys, `gaps-url-state.ts`).
 * Analytics wave (2026-12-11c): the Clusters tab (`cl…` keys, `clusters-url-state.ts`, ADR-0086) and the Stand-outs tab
 * (`so…` keys, `standouts-url-state.ts`, ADR-0087).
 * Relations wave (2026-12-17): the Relations tab (`r…` keys, `relations-url-state.ts`, ADR-0090).
 */
export const ANALYTICS_TABS = [
  'compare',
  'correlation',
  'correlation3d',
  'groups',
  'distance',
  'links',
  'gaps',
  'clusters',
  'standouts',
  'relations',
] as const;
export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];
export const DEFAULT_TAB: AnalyticsTab = 'compare';

/** Maximum places compared at once (stays within the categorical palette, which is never cycled). */
export const MAX_COMPARED = 6;

export interface CompareUrlState {
  /** Indicator key `<dataset>/<indicator>`. */
  readonly indicator: string | null;
  /** null: not given (default places); []: none chosen. */
  readonly places: readonly string[] | null;
  /** The other places of the level drawn grey behind them. */
  readonly others?: boolean;
}

export interface CorrelationUrlState {
  readonly x: string | null;
  readonly xPeriod: string | null;
  readonly y: string | null;
  readonly yPeriod: string | null;
  /** Level id of the places correlated (catalog `levels`). */
  readonly level: string | null;
  /** Third indicator and its period (3D tab only; the 2D tab passes them through unchanged). */
  readonly z: string | null;
  readonly zPeriod: string | null;
}

/** The correlation tabs' options beyond the axes, periods and level (both tabs unless said). */
export interface CorrelationOptions {
  /** The earlier period of a % change on that axis (ADR-0030); null: the axis shows the value of its period. */
  readonly xFrom: string | null;
  readonly yFrom: string | null;
  readonly zFrom: string | null;
  /** Y's period is X's plus this many years (2D only); null: Y has its own period. */
  readonly lag: number | null;
  /** Log scale on an axis (only when every plotted value on it is above 0). */
  readonly logX: boolean;
  readonly logY: boolean;
  readonly logZ: boolean;
  /** Dot size by population (2D only). */
  readonly size: boolean;
  /** Each axis's computed value (ADR-0092): the operation (`minus`, `over`, `share`), B and B's period; null: none. */
  readonly xOp: string | null;
  readonly xWith: string | null;
  readonly xWithPeriod: string | null;
  readonly yOp: string | null;
  readonly yWith: string | null;
  readonly yWithPeriod: string | null;
  readonly zOp: string | null;
  readonly zWith: string | null;
  readonly zWithPeriod: string | null;
}

/** Everything a correlation tab keeps in the URL. */
export type CorrelationView = CorrelationUrlState &
  CorrelationOptions & {
    /** The place a link picks out on the 2D chart (`cplace`, ADR-0118); null: none, or no longer picked out. */
    readonly place: string | null;
  };

/** What a panel resolved from its query parameters, and why parts of them were not used. */
export interface PanelUrlReport<T> {
  readonly state: T;
  readonly notices: readonly string[];
  /** The parameters the state was resolved from; a report for older parameters is stale. */
  readonly query: AnalyticsQuery;
}

/** Raw query parameters as bound to the page inputs (absent → undefined). */
export interface AnalyticsQuery
  extends
    GroupsQuery,
    DistanceQuery,
    LinksQuery,
    MatrixQuery,
    GapsQuery,
    ClustersQuery,
    StandoutsQuery,
    RelationsQuery {
  readonly tab?: string;
  readonly indicator?: string;
  readonly places?: string;
  readonly others?: string;
  readonly x?: string;
  readonly xperiod?: string;
  readonly y?: string;
  readonly yperiod?: string;
  readonly level?: string;
  readonly cplace?: string;
  readonly z?: string;
  readonly zperiod?: string;
  readonly xfrom?: string;
  readonly yfrom?: string;
  readonly zfrom?: string;
  readonly lag?: string;
  readonly logx?: string;
  readonly logy?: string;
  readonly logz?: string;
  readonly size?: string;
  readonly xop?: string;
  readonly xwith?: string;
  readonly xwithperiod?: string;
  readonly yop?: string;
  readonly ywith?: string;
  readonly ywithperiod?: string;
  readonly zop?: string;
  readonly zwith?: string;
  readonly zwithperiod?: string;
}

export { ON };

/** "3", "-2" → the whole number of years of a lag; anything else → null. */
export function parseLag(text: string | null | undefined): number | null {
  return text && /^[-+]?\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : null;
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
    ...(query.others === ON ? { others: true } : {}),
  };
}

export function parseCorrelation(query: AnalyticsQuery): CorrelationView {
  return {
    x: query.x || null,
    xPeriod: query.xperiod || null,
    y: query.y || null,
    yPeriod: query.yperiod || null,
    level: query.level || null,
    place: query.cplace || null,
    z: query.z || null,
    zPeriod: query.zperiod || null,
    xFrom: query.xfrom || null,
    yFrom: query.yfrom || null,
    zFrom: query.zfrom || null,
    lag: parseLag(query.lag),
    logX: query.logx === ON,
    logY: query.logy === ON,
    logZ: query.logz === ON,
    size: query.size === ON,
    xOp: query.xop || null,
    xWith: query.xwith || null,
    xWithPeriod: query.xwithperiod || null,
    yOp: query.yop || null,
    yWith: query.ywith || null,
    yWithPeriod: query.ywithperiod || null,
    zOp: query.zop || null,
    zWith: query.zwith || null,
    zWithPeriod: query.zwithperiod || null,
  };
}

/** Every Analytics query parameter; null removes it from the URL. */
export function toQueryParams(
  tab: AnalyticsTab,
  compare: CompareUrlState,
  correlation: CorrelationView,
  groups: GroupsUrlState,
  links: LinksUrlState,
  matrix: MatrixUrlState = parseMatrix({}),
  gaps: GapsUrlState = parseGaps({}),
  clusters: ClustersUrlState = parseClusters({}),
  standouts: StandoutsUrlState = parseStandouts({}),
  relations: RelationsUrlState = parseRelations({}),
  distance: DistanceUrlState = parseDistance({}),
): Record<keyof AnalyticsQuery, string | null> {
  return {
    ...relationsParams(relations),
    ...clustersParams(clusters),
    ...standoutsParams(standouts),
    ...matrixParams(matrix),
    ...groupsParams(groups),
    ...distanceParams(distance),
    ...linksParams(links),
    ...gapsParams(gaps),
    tab,
    indicator: compare.indicator,
    places: formatList(compare.places),
    others: compare.others ? ON : null,
    x: correlation.x,
    xperiod: correlation.xPeriod,
    y: correlation.y,
    yperiod: correlation.yPeriod,
    level: correlation.level,
    cplace: correlation.place,
    z: correlation.z,
    zperiod: correlation.zPeriod,
    xfrom: correlation.xFrom,
    yfrom: correlation.yFrom,
    zfrom: correlation.zFrom,
    lag: correlation.lag === null ? null : String(correlation.lag),
    logx: correlation.logX ? ON : null,
    logy: correlation.logY ? ON : null,
    logz: correlation.logZ ? ON : null,
    size: correlation.size ? ON : null,
    xop: correlation.xOp,
    xwith: correlation.xOp ? correlation.xWith : null,
    xwithperiod: correlation.xOp ? correlation.xWithPeriod : null,
    yop: correlation.yOp,
    ywith: correlation.yOp ? correlation.yWith : null,
    ywithperiod: correlation.yOp ? correlation.yWithPeriod : null,
    zop: correlation.zOp,
    zwith: correlation.zOp ? correlation.zWith : null,
    zwithperiod: correlation.zOp ? correlation.zWithPeriod : null,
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

/** "No data for this indicator, left out: Alpha, Beta." */
export function unavailableText(names: string): string {
  return $localize`:Analytics link notice; places of the link without values for the chosen indicator@@data.analyticsUrlState.unavailablePlaces:No data for this indicator, left out: ${names}:places:.`;
}

/** Short sentences for the places of a link that were left out. */
export function placeNotices(
  resolution: PlaceResolution,
  name: (id: string) => string,
  max: number = MAX_COMPARED,
): string[] {
  const notices: string[] = [];
  if (resolution.unknown.length > 0) {
    const ids = resolution.unknown.join(', ');
    notices.push(
      pluralCategory(resolution.unknown.length) === 'one'
        ? $localize`:Analytics link notice; one place id in the link names no place@@data.analyticsUrlState.unknownPlaceOne:Unknown place id left out: ${ids}:ids:.`
        : $localize`:Analytics link notice; several place ids in the link name no place@@data.analyticsUrlState.unknownPlaceMany:Unknown place ids left out: ${ids}:ids:.`,
    );
  }
  if (resolution.unavailable.length > 0) {
    notices.push(unavailableText(resolution.unavailable.map(name).join(', ')));
  }
  if (resolution.overflow.length > 0) {
    notices.push(overflowNotice(max, resolution.overflow.map(name).join(', ')));
  }
  return notices;
}

/** "At most 6 places can be compared; left out: …", in the plural form of the maximum. */
function overflowNotice(max: number, places: string): string {
  const n = formatNumber(max);
  switch (pluralCategory(max)) {
    case 'one':
      return $localize`:Analytics link notice, plural form "one" of the maximum number of places@@data.analyticsUrlState.overflowOne:At most ${n}:max: place can be compared; left out: ${places}:places:.`;
    case 'few':
      return $localize`:Analytics link notice, plural form "few" of the maximum number of places (Romanian 2–19; unused in English)@@data.analyticsUrlState.overflowFew:At most ${n}:max: places can be compared; left out: ${places}:places:.`;
    default:
      return $localize`:Analytics link notice, plural form "other" of the maximum number of places (Romanian 20+, which takes "de")@@data.analyticsUrlState.overflowOther:At most ${n}:max: places can be compared; left out: ${places}:places:.`;
  }
}

/**
 * "“nope/x” is not an available indicator; showing Population instead." `what` is a translated noun without an
 * article ("indicator", "indicator for the X axis", "level of places").
 */
export function choiceNotice(what: string, rejected: string, shown: string | null): string {
  return shown
    ? $localize`:Analytics link notice; a value of the link is not one of the options, so another is shown. what is a noun such as indicator@@data.analyticsUrlState.choiceShowing:“${rejected}:rejected:” is not an available ${what}:what:; showing ${shown}:shown: instead.`
    : $localize`:Analytics link notice; a value of the link is not one of the options. what is a noun such as indicator@@data.analyticsUrlState.choice:“${rejected}:rejected:” is not an available ${what}:what:.`;
}
