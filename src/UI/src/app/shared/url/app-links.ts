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

/** A place's page: `/places/<id>`. */
export function placeLink(placeId: string): AppLink {
  return { commands: ['/places', placeId] };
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
    }),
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

/** God's Eye on a place with these map layers on. */
export function mapLayersLink(layerIds: readonly string[], placeId: string): AppLink {
  return {
    commands: ['/gods-eye'],
    queryParams: params({ overlays: layerIds.join(','), place: placeId }),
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

/** The About page's list of sources, at one source (`#source-<id>`). */
export function sourceLink(sourceId: string): AppLink {
  return { commands: ['/about'], fragment: sourceAnchor(sourceId) };
}

/** The id of a source's entry on the About page. */
export function sourceAnchor(sourceId: string): string {
  return `source-${sourceId}`;
}
