import { IndicatorRef, indicatorKey } from '../../interfaces/catalog';

/**
 * Links between the pages (UX wave, 2026-12-05): one place builds each page's address, so a place name, an
 * indicator or a source links the same way everywhere. Use with `[routerLink]="l.commands"
 * [queryParams]="l.queryParams" [fragment]="l.fragment"`, or `router.navigate(l.commands, { queryParams, fragment })`.
 * Query parameters follow each page's own URL state (`map-url-state.ts`, `analytics-url-state.ts`, Explore's inputs);
 * a missing value is left out, so the page applies its default.
 */
export interface AppLink {
  readonly commands: readonly string[];
  readonly queryParams?: Readonly<Record<string, string>>;
  readonly fragment?: string;
}

/** Drops empty values so the target page uses its own default. */
function params(
  values: Readonly<Record<string, string | null | undefined>>,
): Readonly<Record<string, string>> | undefined {
  const kept = Object.entries(values).filter(
    (e): e is [string, string] => typeof e[1] === 'string' && e[1] !== '',
  );
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

/** The id of a figure's row on a place's page (`#value-<dataset>/<indicator>`, ADR-0118). */
export function placeValueAnchor(ref: IndicatorRef): string {
  return `value-${indicatorKey(ref)}`;
}

/**
 * A place's page: `/places/<id>`; with the figure the reader was looking at, the page at that figure (ADR-0118): it opens
 * the tab that holds it. Bind the `fragment` too. A place without the figure opens at its Overview.
 */
export function placeLink(placeId: string, ref?: IndicatorRef | null): AppLink {
  return ref
    ? { commands: ['/places', placeId], fragment: placeValueAnchor(ref) }
    : { commands: ['/places', placeId] };
}

/** The tab of a place's page with the places most like it (ADR-0147), and the parameter with the traits kept (none: all). */
export const SIMILAR_TAB = 'similar';
export const ALIKE_PARAM = 'alike';

/** A place's page at the places most like it, by the same traits as here: `/places/<id>?tab=similar&alike=<trait>,<trait>`. */
export function similarPlacesLink(placeId: string, alike?: string | null): AppLink {
  return {
    commands: ['/places', placeId],
    queryParams: params({ tab: SIMILAR_TAB, [ALIKE_PARAM]: alike }),
  };
}

/** A category's page: `/categories/<id>` (UX wave 3, ADR-0079); a sub-category's id opens its own page. */
export function categoryLink(categoryId: string): AppLink {
  return { commands: ['/categories', categoryId] };
}

/** Up to three places of one level side by side: `/compare?places=<id>,<id>`. */
export function comparePlacesLink(placeIds: readonly string[]): AppLink {
  return placeIds.length > 0
    ? { commands: ['/compare'], queryParams: { places: placeIds.join(',') } }
    : { commands: ['/compare'] };
}

/** Find places by conditions on their values: `/find` (UX wave 7, ADR-0080); the conditions go in the query. */
export function findLink(query?: Readonly<Record<string, string>>): AppLink {
  return query ? { commands: ['/find'], queryParams: query } : { commands: ['/find'] };
}

/** The id of an indicator's section on its dataset page (`#indicator-<id>`), for in-page links and scrolling. */
export function indicatorAnchor(indicatorId: string): string {
  return `indicator-${indicatorId}`;
}

/** The id of an indicator's connected data on its dataset page (`#connected-<id>`, ADR-0100). */
export function connectedAnchor(indicatorId: string): string {
  return `connected-${indicatorId}`;
}

/** A dataset's page at one of its indicators' connected data: its other versions, sources and patterns. */
export function connectedLink(ref: IndicatorRef): AppLink {
  return {
    commands: ['/datasets', ref.datasetId],
    fragment: connectedAnchor(ref.indicatorId),
  };
}

/** Analytics → Correlation of two indicators; `level` and the periods when they are known. */
export function correlationLink(
  x: IndicatorRef,
  y: IndicatorRef,
  view: {
    readonly level?: string | null;
    readonly xPeriod?: string | null;
    readonly yPeriod?: string | null;
    /** The place the reader comes from: picked out on the chart (ADR-0118). */
    readonly place?: string | null;
  } = {},
): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: params({
      tab: 'correlation',
      x: indicatorKey(x),
      xperiod: view.xPeriod,
      y: indicatorKey(y),
      yperiod: view.yPeriod,
      level: view.level,
      cplace: view.place,
    }),
  };
}

/** The id of the list of a dataset's status flags on its page (`#dataset-flags`, ADR-0122). */
export const FLAGS_ANCHOR = 'dataset-flags';

/** The id of a status flag's explanation on its dataset page (`#flag-<code>`, ADR-0122). */
export function flagAnchor(code: string): string {
  return `flag-${code}`;
}

/** A dataset's page at the explanation of one of its status flags; without a code, at the list of them. */
export function flagLink(at: { readonly datasetId: string; readonly code?: string }): AppLink {
  return {
    commands: ['/datasets', at.datasetId],
    fragment: at.code === undefined ? FLAGS_ANCHOR : flagAnchor(at.code),
  };
}

/** A dataset's page, optionally scrolled to one of its indicators. */
export function datasetLink(datasetId: string, indicatorId?: string | null): AppLink {
  return indicatorId
    ? { commands: ['/datasets', datasetId], fragment: indicatorAnchor(indicatorId) }
    : { commands: ['/datasets', datasetId] };
}

/** Where a view of one indicator starts: optional level, period and selected place. */
export interface IndicatorView {
  readonly level?: string | null;
  readonly period?: string | null;
  readonly place?: string | null;
}

/** What of its map layers a God's Eye link shows: the kinds switched off (`ohide=`), the year of each (`otime=`). */
export interface LayersShown {
  readonly ohide?: string | null;
  readonly otime?: string | null;
}

/** God's Eye with these map layers on, framed on a place (none: the whole country). */
export function mapLayersLink(
  layerIds: readonly string[],
  placeId: string | null,
  shown: LayersShown = {},
): AppLink {
  return {
    commands: ['/gods-eye'],
    queryParams: params({ overlays: layerIds.join(','), ...shown, place: placeId }),
  };
}

/** God's Eye with one feature of a map layer selected (`feature=<layer>/<feature>`), framed on the place it lies in. */
export function featureLink(
  layerId: string,
  featureId: string,
  placeId: string | null,
  shown: LayersShown = {},
): AppLink {
  return {
    commands: ['/gods-eye'],
    queryParams: params({
      overlays: layerId,
      ...shown,
      feature: `${layerId}/${featureId}`,
      place: placeId,
    }),
  };
}

/** God's Eye with the scheduled trains running (`trains=1`) and the stations' layer on, framed on a place (none: the country). */
export function trainsLink(placeId: string | null, stationLayer?: string | null): AppLink {
  return {
    commands: ['/gods-eye'],
    queryParams: params({ trains: '1', overlays: stationLayer, place: placeId }),
  };
}

/** God's Eye with the city buses and trams of the published timetables (`transit=1`), framed on a place. */
export function cityTransitLink(placeId: string): AppLink {
  return { commands: ['/gods-eye'], queryParams: params({ transit: '1', place: placeId }) };
}

/** God's Eye with the trip between two stations (their codes) on a day and time ("2026-12-23", "0705"). */
export function trainTripLink(from: string, to: string, date: string, time: string): AppLink {
  return {
    commands: ['/gods-eye'],
    queryParams: params({ tfrom: from, tto: to, tdate: date, ttime: time }),
  };
}

/** Explore with one indicator (`?dataset&indicator&level&period&place`). */
export function exploreLink(ref: IndicatorRef, view: IndicatorView = {}): AppLink {
  return {
    commands: ['/explore'],
    queryParams: params({
      dataset: ref.datasetId,
      indicator: ref.indicatorId,
      level: view.level,
      period: view.period,
      place: view.place,
    }),
  };
}

/** God's Eye filled with one indicator (`?layer=<dataset>/<indicator>&period&place`), or with no layer. */
export function godsEyeLink(ref?: IndicatorRef | null, view: IndicatorView = {}): AppLink {
  return {
    commands: ['/gods-eye'],
    queryParams: params({
      layer: ref ? indicatorKey(ref) : undefined,
      period: ref ? view.period : undefined,
      place: view.place,
    }),
  };
}

/** Analytics → Compare for one indicator and some places (none: the page's default, the country). */
export function compareLink(ref: IndicatorRef, placeIds: readonly string[] = []): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: params({
      tab: 'compare',
      indicator: indicatorKey(ref),
      places: placeIds.length > 0 ? placeIds.join(',') : undefined,
    }),
  };
}

/** Analytics → Relations: the figure against every other one of the level (`?tab=relations&rind&rlevel`, ADR-0125). */
export function relationsLink(ref: IndicatorRef, level?: string | null): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: params({ tab: 'relations', rlevel: level, rind: indicatorKey(ref) }),
  };
}

/** Analytics → Groups on one figure (`?tab=groups&gind&glevel&gperiod`, ADR-0125). */
export function groupsLink(ref: IndicatorRef, view: IndicatorView = {}): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: params({
      tab: 'groups',
      gind: indicatorKey(ref),
      glevel: view.level,
      gperiod: view.period,
    }),
  };
}

/** Analytics → Gaps on one figure (`?tab=gaps&gapind&gaplevel&gapperiod`, ADR-0125). */
export function gapsLink(ref: IndicatorRef, view: IndicatorView = {}): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: params({
      tab: 'gaps',
      gapind: indicatorKey(ref),
      gaplevel: view.level,
      gapperiod: view.period,
    }),
  };
}

/** Analytics → Clusters on one figure (`?tab=clusters&clind&cllevel&clperiod`, ADR-0125). */
export function clustersLink(ref: IndicatorRef, view: IndicatorView = {}): AppLink {
  return {
    commands: ['/analytics'],
    queryParams: params({
      tab: 'clusters',
      clind: indicatorKey(ref),
      cllevel: view.level,
      clperiod: view.period,
    }),
  };
}

/** The About page's list of sources, at one source (`#source-<id>`). */
export function sourceLink(sourceId: string): AppLink {
  return { commands: ['/about'], fragment: sourceAnchor(sourceId) };
}

/** The id of a source's entry on the About page. */
export function sourceAnchor(sourceId: string): string {
  return `source-${sourceId}`;
}
