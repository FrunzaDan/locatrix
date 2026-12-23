import { MapFeatureRef, MapView } from '../../shared/map/choropleth-map/choropleth-map.component';

/**
 * God's Eye keeps its state in the URL so any view can be shared:
 * `?layer=<dataset>/<indicator>|none&period=…&place=<geo id>&basemap=…&borders=0&opacity=0.6&view=lng,lat,zoom,pitch,bearing`
 * `&overlays=<overlay id>,…&ohide=<overlay id>:<kind>~<kind>,…&feature=<overlay id>/<feature id>&live=<live id>,…&trains=1`
 * `&reach=1&way=<station code>&tfrom=<station code>&tto=<station code>&tby=arrival&stop=<feed id>/<stop>`.
 */
export const NO_LAYER = 'none';
/** The fill's opacity when the link names none (owner, UX wave: 20 %, so the basemap reads through). */
export const DEFAULT_OPACITY = 0.2;
/** The slider's and the link's range: 10–100 %, so the default is not the slider's end. */
export const MIN_OPACITY = 0.1;
export const MAX_OPACITY = 1;

/** "24.97,45.94,6.2,0,0" → view; invalid or out-of-range input → null. */
export function parseView(text: string | null | undefined): MapView | null {
  if (!text) {
    return null;
  }
  const parts = text.split(',').map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [lng, lat, zoom, pitch = 0, bearing = 0] = parts;
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90 || zoom < 0 || zoom > 24) {
    return null;
  }
  return {
    center: [lng, lat],
    zoom,
    pitch: Math.min(Math.max(pitch, 0), 85),
    bearing: ((((bearing + 180) % 360) + 360) % 360) - 180,
  };
}

export function formatView(view: MapView): string {
  const parts = [view.center[0], view.center[1], view.zoom];
  if (view.pitch !== 0 || view.bearing !== 0) {
    parts.push(view.pitch, view.bearing);
  }
  return parts.join(',');
}

/** Opacity from the URL, clamped to the slider range; anything else → default. */
export function parseOpacity(text: string | null | undefined): number {
  const value = Number(text);
  return text && Number.isFinite(value)
    ? Math.min(Math.max(value, MIN_OPACITY), MAX_OPACITY)
    : DEFAULT_OPACITY;
}

/** "ro-earthquakes/us7000tyw8" → { layerId, featureId }; anything else → null. */
export function parseFeatureRef(text: string | null | undefined): MapFeatureRef | null {
  const slash = text?.indexOf('/') ?? -1;
  if (!text || slash <= 0 || slash === text.length - 1) {
    return null;
  }
  return { layerId: text.slice(0, slash), featureId: text.slice(slash + 1) };
}

export function formatFeatureRef(ref: MapFeatureRef | null): string | null {
  return ref ? `${ref.layerId}/${ref.featureId}` : null;
}

/** "ro-air-quality-stations:pm10Mean,other:value" → overlay id → property id (later entries win). */
export function parseMeasureRefs(text: string | null | undefined): ReadonlyMap<string, string> {
  const refs = new Map<string, string>();
  for (const part of (text ?? '').split(',')) {
    const colon = part.indexOf(':');
    if (colon > 0 && colon < part.length - 1) {
      refs.set(part.slice(0, colon), part.slice(colon + 1));
    }
  }
  return refs;
}

export function formatMeasureRefs(refs: ReadonlyMap<string, string>): string | null {
  const parts = [...refs].map(([overlay, property]) => `${overlay}:${property}`);
  return parts.length > 0 ? parts.join(',') : null;
}

/** Query values as the router binds them to the page's inputs (absent = undefined). */
export type LinkValues = Readonly<Record<string, string | null | undefined>>;

/** What a choice that follows the link is computed from: the query values it reads, and what else it depends on. */
export interface LinkSource<L extends LinkValues, D> {
  readonly link: L;
  readonly deps: D;
}

/** A `linkedSignal` computation over a `LinkSource`. */
export type LinkComputation<L extends LinkValues, D, T> = (
  now: LinkSource<L, D>,
  previous?: { readonly source: LinkSource<L, D>; readonly value: T },
) => T;

/**
 * The query values a page last navigated to (`remember`, called just before `router.navigate`). The router hands each
 * write back through the inputs a little later, so a quick second change (N then P on the map, the player's frames,
 * a slider drag) could otherwise be undone by the late echo of the first. A link value that changes to exactly what
 * the page wrote last is that echo (`isEcho`); any other change came from outside (a link, back and forward).
 */
export class UrlWrites {
  private readonly written = new Map<string, string | null>();

  remember(params: LinkValues): void {
    for (const [key, value] of Object.entries(params)) {
      this.written.set(key, value ?? null);
    }
  }

  /**
   * Forgets what the page wrote: the next link change comes from outside (a scene's link, back and forward), even when
   * it lands on the values the page wrote last.
   */
  forget(): void {
    this.written.clear();
  }

  /** Whether the link changed from `before` to `now` only by the echo of this page's own last write. */
  isEcho(before: LinkValues, now: LinkValues): boolean {
    const changed = Object.keys(now).filter((key) => (before[key] ?? null) !== (now[key] ?? null));
    return (
      changed.length > 0 &&
      changed.every((key) => this.written.has(key) && this.written.get(key) === (now[key] ?? null))
    );
  }

  /**
   * A choice that follows the link: `resolve` from the start, whenever the link changes from outside and whenever
   * what else it depends on changes; the echo of the page's own write keeps the choice made since (`keep`, which may
   * check it against the current dependencies; by default the previous value as it is).
   */
  follow<L extends LinkValues, D, T>(
    resolve: (link: L, deps: D, previous: T | undefined) => T,
    keep: (previous: T, deps: D) => T = (previous) => previous,
  ): LinkComputation<L, D, T> {
    return (now, previous) =>
      previous && this.isEcho(previous.source.link, now.link)
        ? keep(previous.value, now.deps)
        : resolve(now.link, now.deps, previous?.value);
  }
}
