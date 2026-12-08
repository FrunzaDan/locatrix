import { LiveLayerInfo } from '../../interfaces/catalog';

/**
 * Live layers (ADR-0050): the feed URL a layer may be fetched from, and what is common to every feed's events (box,
 * order, new arrivals, fading by age). Reading a feed and its words belong to its adapter (`live/`, by `kind`).
 * The app fetches only URLs built here from `catalog.live`: the layer's own https template with one of its own windows.
 */

/** One event of a live feed, with the values as the feed gives them (the place text is the publisher's). */
export interface LiveEvent {
  readonly id: string;
  readonly lng: number;
  readonly lat: number;
  /** When it happened, milliseconds since 1970 (UTC). */
  readonly time: number;
  /** The feed's own place text ("12 km SE of Nehoiu, Romania"), not translated; empty when it gives none. */
  readonly place: string;
  /** The publisher's page about the event, when the feed links one over https. */
  readonly url: string | null;
  /** The feed's numbers, named by its adapter (an earthquake's `magnitude`, `depthKm`); null when the feed gives none. */
  readonly values: Readonly<Record<string, number | null>>;
}

/** A feed read: its events and when the publisher generated it (null when it does not say). */
export interface LiveFeed {
  readonly events: readonly LiveEvent[];
  readonly generated: number | null;
}

/** A feed read by its adapter, with the count of features skipped (no id, position or time). */
export interface LiveFeedRead extends LiveFeed {
  readonly skipped: number;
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

/** Replaced by one of the layer's windows (`all_{window}.geojson`). */
const WINDOW_TOKEN = '{window}';
/** Replaced at each request by the window's start, UTC to the minute (EMSC's `starttime`; owner, 2026-12-08). */
const START_TOKEN = '{start}';
/** The windows whose length `windowMillis` knows: only these can fill in `{start}`. */
const MEASURED_WINDOWS: readonly string[] = ['hour', 'day', 'week', 'month'];

/**
 * The URL of a layer and window, or null: only the catalog's https template, with `{window}` replaced by a window the
 * layer lists (a layer without windows has one fixed URL). A `{start}` stays in it (the URL is the feed's key while its
 * window is shown) and is filled in per request by `liveRequestUrl`. Never a URL from anywhere else.
 */
export function liveUrl(layer: LiveLayerInfo, window: string | null): string | null {
  if (!layer.url.startsWith('https://')) {
    return null;
  }
  const started = layer.url.includes(START_TOKEN);
  const templated = layer.url.includes(WINDOW_TOKEN) || started;
  if (!templated) {
    return (layer.windows ?? []).length === 0 ? layer.url : null;
  }
  if (!window || !(layer.windows ?? []).includes(window)) {
    return null;
  }
  if (started && !MEASURED_WINDOWS.includes(window)) {
    return null;
  }
  return layer.url.split(WINDOW_TOKEN).join(encodeURIComponent(window));
}

/**
 * The URL requested at `now`: `liveUrl`'s, with `{start}` (if any) replaced by the start of the window ending now, in
 * UTC and rounded down to the minute (`2026-12-08T07:31:00`), so polls within a minute ask the same thing.
 */
export function liveRequestUrl(url: string, window: string | null, now: number): string {
  if (!url.includes(START_TOKEN)) {
    return url;
  }
  const minute = Math.floor((now - windowMillis(window)) / 60_000) * 60_000;
  const start = new Date(minute).toISOString().slice(0, 16) + ':00';
  return url.split(START_TOKEN).join(start);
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
