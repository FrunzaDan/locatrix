import { LiveLayerInfo } from '../interfaces/catalog';

/**
 * Live layers (ADR-0050): the feed URL a layer may be fetched from, and the USGS earthquake GeoJSON read into events.
 * The app fetches only URLs built here from `catalog.live`: the layer's own https template with one of its own windows.
 */

/** One event of a live feed, with the values as the feed gives them (the place text is the publisher's). */
export interface LiveEvent {
  readonly id: string;
  readonly lng: number;
  readonly lat: number;
  /** Kilometres below the surface; null when the feed gives none. */
  readonly depthKm: number | null;
  readonly magnitude: number | null;
  /** Origin time, milliseconds since 1970 (UTC). */
  readonly time: number;
  /** The feed's own place text ("12 km SE of Nehoiu, Romania"), not translated. */
  readonly place: string;
  /** The publisher's page about the event, when the feed links one over https. */
  readonly url: string | null;
}

/** A feed read: its events and when the publisher generated it (null when it does not say). */
export interface LiveFeed {
  readonly events: readonly LiveEvent[];
  readonly generated: number | null;
}

/** The window shown when the link names none (or one the layer does not offer): a day, else the first offered. */
export function liveWindow(layer: LiveLayerInfo, asked: string | null | undefined): string | null {
  const windows = layer.windows ?? [];
  if (windows.length === 0) {
    return null;
  }
  if (asked && windows.includes(asked)) {
    return asked;
  }
  return windows.includes('day') ? 'day' : windows[0];
}

/**
 * The URL to fetch for a layer and window, or null: only the catalog's https template, with `{window}` replaced by a
 * window the layer lists (a layer without windows has one fixed URL). Never a URL from anywhere else.
 */
export function liveUrl(layer: LiveLayerInfo, window: string | null): string | null {
  if (!layer.url.startsWith('https://')) {
    return null;
  }
  const templated = layer.url.includes('{window}');
  if (!templated) {
    return (layer.windows ?? []).length === 0 ? layer.url : null;
  }
  if (!window || !(layer.windows ?? []).includes(window)) {
    return null;
  }
  return layer.url.split('{window}').join(encodeURIComponent(window));
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Reads a USGS summary GeoJSON feed: point features with `mag`, `time`, `place` and the depth as the third
 * coordinate. A feature without an id, a position or a time is skipped (counted in `skipped`); null when the answer
 * is not a feature collection at all.
 */
export function parseUsgsFeed(json: unknown): (LiveFeed & { readonly skipped: number }) | null {
  if (!isRecord(json) || json['type'] !== 'FeatureCollection' || !Array.isArray(json['features'])) {
    return null;
  }
  const events: LiveEvent[] = [];
  let skipped = 0;
  for (const feature of json['features'] as readonly unknown[]) {
    const event = isRecord(feature) ? usgsEvent(feature) : null;
    if (event) {
      events.push(event);
    } else {
      skipped++;
    }
  }
  const metadata = isRecord(json['metadata']) ? json['metadata'] : {};
  return { events, generated: finite(metadata['generated']), skipped };
}

function usgsEvent(feature: Readonly<Record<string, unknown>>): LiveEvent | null {
  const properties = isRecord(feature['properties']) ? feature['properties'] : {};
  const geometry = isRecord(feature['geometry']) ? feature['geometry'] : {};
  const coordinates = Array.isArray(geometry['coordinates'])
    ? (geometry['coordinates'] as readonly unknown[])
    : [];
  const id = typeof feature['id'] === 'string' ? feature['id'] : null;
  const lng = finite(coordinates[0]);
  const lat = finite(coordinates[1]);
  const time = finite(properties['time']);
  if (
    !id ||
    geometry['type'] !== 'Point' ||
    lng === null ||
    lat === null ||
    Math.abs(lng) > 180 ||
    Math.abs(lat) > 90 ||
    time === null
  ) {
    return null;
  }
  const url = typeof properties['url'] === 'string' ? properties['url'] : '';
  return {
    id,
    lng,
    lat,
    depthKm: finite(coordinates[2]),
    magnitude: finite(properties['mag']),
    time,
    place: typeof properties['place'] === 'string' ? properties['place'] : '',
    url: url.startsWith('https://') ? url : null,
  };
}

/** The events inside a [west, south, east, north] box (edges included); all of them when there is no box. */
export function inBox(
  events: readonly LiveEvent[],
  bbox: readonly number[] | null | undefined,
): LiveEvent[] {
  if (!bbox || bbox.length !== 4) {
    return [...events];
  }
  const [west, south, east, north] = bbox;
  return events.filter((e) => e.lng >= west && e.lng <= east && e.lat >= south && e.lat <= north);
}

/** Newest first; equal times by id, so the order is stable. */
export function byNewest(events: readonly LiveEvent[]): LiveEvent[] {
  return [...events].sort((a, b) => b.time - a.time || a.id.localeCompare(b.id));
}

/** The ids of `next` that were not in `previous`: events that arrived with this update. */
export function newEventIds(
  previous: readonly LiveEvent[] | null,
  next: readonly LiveEvent[],
): string[] {
  if (previous === null) {
    return [];
  }
  const known = new Set(previous.map((e) => e.id));
  return next.filter((e) => !known.has(e.id)).map((e) => e.id);
}

/** How long each window lasts, for the opacity by age (unknown windows: a day). */
export function windowMillis(window: string | null): number {
  switch (window) {
    case 'hour':
      return 3_600_000;
    case 'week':
      return 7 * 86_400_000;
    case 'month':
      return 30 * 86_400_000;
    default:
      return 86_400_000;
  }
}

/** The lowest opacity of an event at the end of its window: older events fade, never vanish. */
export const OLDEST_OPACITY = 0.35;

/** Opacity of an event by its age: 1 when new, falling linearly to `OLDEST_OPACITY` at the window's length. */
export function ageOpacity(ageMs: number, windowMs: number): number {
  const t = Math.min(Math.max(ageMs / windowMs, 0), 1);
  return Math.round((1 - t * (1 - OLDEST_OPACITY)) * 100) / 100;
}
