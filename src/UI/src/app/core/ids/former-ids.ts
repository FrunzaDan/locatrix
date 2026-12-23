import { Catalog } from '../../interfaces/catalog';

/**
 * Former ids of datasets, overlays and live layers (ADR-0063, as places' former ids in ADR-0023): a link shared before
 * an id was renamed (`overlays=earthquakes`, `live=usgs-earthquakes`) still opens the layer. The catalog lists each entry's `formerIds`; this module maps a
 * link's ids to the current ones. Pure functions: the route guard (`former-ids.guard.ts`) rewrites the URL with them,
 * and scenes resolve their ids with them. An id the catalog does not know as a former id is returned unchanged.
 */
export interface FormerIds {
  /** Former dataset id → current dataset id. */
  readonly datasets: ReadonlyMap<string, string>;
  /** Former overlay id → current overlay id. */
  readonly overlays: ReadonlyMap<string, string>;
  /** Former live layer id → current live layer id (ADR-0050); absent: none. */
  readonly live?: ReadonlyMap<string, string>;
}

export const NO_FORMER_IDS: FormerIds = {
  datasets: new Map(),
  overlays: new Map(),
  live: new Map(),
};

const NONE: ReadonlyMap<string, string> = new Map();

/** The catalog's former ids; a former id that is also a current id of the same kind is ignored (the current one wins). */
export function formerIds(catalog: Pick<Catalog, 'datasets' | 'overlays' | 'live'>): FormerIds {
  const map = (
    entries: readonly { readonly id: string; readonly formerIds?: readonly string[] }[],
  ) => {
    const current = new Set(entries.map((e) => e.id));
    return new Map(
      entries.flatMap((e) =>
        (e.formerIds ?? []).filter((f) => !current.has(f)).map((f) => [f, e.id] as const),
      ),
    );
  };
  return {
    datasets: map(catalog.datasets),
    overlays: map(catalog.overlays ?? []),
    live: map(catalog.live ?? []),
  };
}

/** The current id of a dataset named in a link. */
export function currentDatasetId(ids: FormerIds, id: string): string {
  return ids.datasets.get(id) ?? id;
}

/** The current id of an overlay named in a link. */
export function currentOverlayId(ids: FormerIds, id: string): string {
  return ids.overlays.get(id) ?? id;
}

/** The current id of a live layer named in a link. */
export function currentLiveId(ids: FormerIds, id: string): string {
  return ids.live?.get(id) ?? id;
}

/** How a query parameter carries ids: which kind, and where in its text. */
type IdPart =
  /** The whole value is one id. */
  | 'whole'
  /** A comma list of ids. */
  | 'list'
  /** The part before the first '/' (`<dataset>/<indicator>`, `<overlay>/<feature>`). */
  | 'beforeSlash'
  /** A comma list whose entries' part before the first ':' is the id (`<overlay>:<property>`). */
  | 'listBeforeColon'
  /** A comma list whose entries' part before the first '/' is the id (`<dataset>/<indicator>,…`). */
  | 'listBeforeSlash';

interface IdParam {
  readonly kind: keyof FormerIds;
  readonly part: IdPart;
}

/**
 * Every query parameter of the app that names a dataset, an overlay or a live layer (the pages' URL states:
 * `map-url-state.ts`, `explore-url-state.ts`, `analytics-url-state.ts`, `groups-url-state.ts`,
 * `gaps-url-state.ts`, `matrix-url-state.ts`, the embedded map, God's
 * Eye's `live=`). Explore's `indicator` is
 * an indicator id only; Analytics' `indicator` is `<dataset>/<indicator>` (rewritten only when it has a '/').
 */
export const ID_PARAMS: Readonly<Record<string, IdParam>> = {
  dataset: { kind: 'datasets', part: 'whole' },
  layer: { kind: 'datasets', part: 'beforeSlash' },
  compare: { kind: 'datasets', part: 'beforeSlash' },
  indicator: { kind: 'datasets', part: 'beforeSlash' },
  x: { kind: 'datasets', part: 'beforeSlash' },
  y: { kind: 'datasets', part: 'beforeSlash' },
  z: { kind: 'datasets', part: 'beforeSlash' },
  gind: { kind: 'datasets', part: 'beforeSlash' },
  gby: { kind: 'datasets', part: 'beforeSlash' },
  gapind: { kind: 'datasets', part: 'beforeSlash' },
  mind: { kind: 'datasets', part: 'listBeforeSlash' },
  clind: { kind: 'datasets', part: 'beforeSlash' },
  soind: { kind: 'datasets', part: 'beforeSlash' },
  overlays: { kind: 'overlays', part: 'list' },
  feature: { kind: 'overlays', part: 'beforeSlash' },
  measures: { kind: 'overlays', part: 'listBeforeColon' },
  otime: { kind: 'overlays', part: 'listBeforeColon' },
  ohide: { kind: 'overlays', part: 'listBeforeColon' },
  live: { kind: 'live', part: 'list' },
};

/** Whether a link has a parameter that may name a dataset, an overlay or a live layer (else nothing needs the catalog). */
export function namesIds(params: Readonly<Record<string, unknown>>): boolean {
  return Object.keys(params).some((key) => key in ID_PARAMS);
}

function rewriteValue(value: string, param: IdParam, ids: FormerIds): string {
  const map = ids[param.kind] ?? NONE;
  const head = (text: string, separator: string) => {
    const at = text.indexOf(separator);
    return at <= 0 ? text : (map.get(text.slice(0, at)) ?? text.slice(0, at)) + text.slice(at);
  };
  switch (param.part) {
    case 'whole':
      return map.get(value) ?? value;
    case 'list':
      return value
        .split(',')
        .map((id) => map.get(id) ?? id)
        .join(',');
    case 'beforeSlash':
      return value.includes('/') ? head(value, '/') : value;
    case 'listBeforeColon':
      return value
        .split(',')
        .map((entry) => head(entry, ':'))
        .join(',');
    case 'listBeforeSlash':
      return value
        .split(',')
        .map((entry) => head(entry, '/'))
        .join(',');
  }
}

/**
 * The query parameters of a link whose ids changed (former ids → current ids), or null when none did. Values that are
 * lists (a repeated parameter) are left as they are: no page writes one.
 */
export function rewriteQuery(
  params: Readonly<Record<string, unknown>>,
  ids: FormerIds,
): Record<string, string> | null {
  const changed: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    const param = ID_PARAMS[key];
    if (param && typeof value === 'string') {
      const rewritten = rewriteValue(value, param, ids);
      if (rewritten !== value) {
        changed[key] = rewritten;
      }
    }
  }
  return Object.keys(changed).length > 0 ? changed : null;
}
