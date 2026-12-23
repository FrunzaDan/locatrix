import { IconName } from '../../../core/config/icons.constants';
import { OverlayCollection, OverlayFeature, OverlayInfo } from '../../../interfaces/catalog';
import { featureIcon, overlayFeatureIcons } from '../../../shared/indicators/thing-icons';
import { LiveEvent } from '../../../shared/live/live-feed';
import { MapBounds } from '../../../shared/map/choropleth-map/map-types';
import { featureInView, overlayFeatureBounds } from '../../../shared/map/in-view';
import { drawnTest, hiddenKinds } from '../../../shared/map/overlay-kinds';
import { yearFilter } from '../../../shared/map/overlay-time';

/**
 * The event feed of God's Eye (wave B, ADR-0074), gods-eye-view's ops-room ticker as a list: what happened inside the
 * view, newest first, from files and feeds already loaded. Pure building here; the component words and draws it.
 * Never an invented time: a live event's time is its feed's, a dated feature's is its own date property.
 */

/** Rows shown before "Show more", and what each "Show more" adds. */
export const EVENTS_PAGE = 50;

export type EventKind = 'live' | 'overlay';

/** One row of the feed. */
export interface FeedEvent {
  /** Unique within the feed: kind, layer and event id. */
  readonly key: string;
  readonly kind: EventKind;
  /** The catalog id of the overlay or live layer (the overlay's id is the map layer id; a live layer's map id is prefixed). */
  readonly layerId: string;
  readonly layerTitle: string;
  readonly featureId: string;
  /** What it is, as the map draws it; null where the layer does not say. */
  readonly icon: IconName | null;
  /** Milliseconds since 1970 (UTC), for the order. */
  readonly time: number;
  /**
   * A live event's time is an instant; a dated feature's is as exact as its date property is (a year, a day, a minute):
   * `dateText` is that property as published, never a time of day the data does not have.
   */
  readonly instant: boolean;
  readonly dateText: string | null;
  /** What it is: a live event's adapter wording ("M 4.1, 12 km deep"), a feature's name. */
  readonly what: string;
  /** Where, as the publisher words it (a live feed's place text); empty when there is none. */
  readonly where: string;
  readonly lng: number;
  readonly lat: number;
}

/** A live layer's events, with its adapter's wording. */
export interface LiveSource {
  readonly id: string;
  readonly title: string;
  readonly icon: IconName;
  readonly events: readonly LiveEvent[];
  what(values: Readonly<Record<string, unknown>>): string;
  name(event: LiveEvent): string;
}

function inBox(lng: number, lat: number, view: MapBounds): boolean {
  return lng >= view[0] && lng <= view[2] && lat >= view[1] && lat <= view[3];
}

/** The events of live layers inside the view (edges included). */
export function liveEvents(sources: readonly LiveSource[], view: MapBounds): FeedEvent[] {
  return sources.flatMap((s) =>
    s.events
      .filter((e) => inBox(e.lng, e.lat, view))
      .map((e) => ({
        key: `live:${s.id}:${e.id}`,
        kind: 'live' as const,
        layerId: s.id,
        layerTitle: s.title,
        featureId: e.id,
        icon: s.icon,
        time: e.time,
        instant: true,
        dateText: null,
        what: s.what(e.values),
        where: e.place || s.name(e),
        lng: e.lng,
        lat: e.lat,
      })),
  );
}

/**
 * A date property as milliseconds (UTC): "2019", "2019-03", "2019-03-04", "2019-03-04T10:15:00Z"; null when it is not
 * one. A year alone is the start of the year (it only orders the row; the row says the text as published).
 */
export function dateTime(value: unknown): number | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?)?)?/.exec(
    value.trim(),
  );
  if (!match) {
    return null;
  }
  const [, y, m, d, hh, mm, ss] = match;
  const time = Date.UTC(
    Number(y),
    Number(m ?? 1) - 1,
    Number(d ?? 1),
    Number(hh ?? 0),
    Number(mm ?? 0),
    Number(ss ?? 0),
  );
  return Number.isNaN(time) ? null : time;
}

/** A feature's position: its point, or the centre of its box. */
function position(feature: OverlayFeature): readonly [number, number] | null {
  const box = overlayFeatureBounds(feature);
  return box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : null;
}

/** An overlay on, with the file loaded or not and the year shown. */
export interface DatedOverlay {
  readonly info: OverlayInfo;
  /** The loaded GeoJSON; none for a tiled layer (never downloaded) or one not loaded yet. */
  readonly collection: OverlayCollection | null;
  readonly year: string | null;
  /** Kinds switched off in the legend: not on the map, so not listed. */
  readonly hidden?: readonly string[];
}

/** Features of one dated overlay that the map draws, in view; those without a date of their own are left out. */
export function overlayEvents(overlay: DatedOverlay, view: MapBounds): FeedEvent[] {
  const { info, collection } = overlay;
  if (!info.time || !collection) {
    return [];
  }
  const property = info.time.property;
  const drawn = drawnTest(yearFilter(info, overlay.year), hiddenKinds(info, overlay.hidden));
  const icons = overlayFeatureIcons(info);
  const events: FeedEvent[] = [];
  for (const feature of collection.features) {
    if ((drawn && !drawn(feature)) || !featureInView(feature, view)) {
      continue;
    }
    const time = dateTime(feature.properties[property]);
    const at = position(feature);
    if (time === null || !at) {
      continue;
    }
    events.push({
      key: `overlay:${info.id}:${feature.id}`,
      kind: 'overlay',
      layerId: info.id,
      layerTitle: info.title,
      featureId: feature.id,
      icon: featureIcon(icons, feature.properties),
      time,
      instant: false,
      dateText: String(feature.properties[property]),
      what: feature.properties.name,
      where: '',
      lng: at[0],
      lat: at[1],
    });
  }
  return events;
}

/** Overlays on whose dated features are drawn from tiles now: not downloaded, so not listed (said, never 0). */
export function tiledDated(
  overlays: readonly { readonly info: OverlayInfo; readonly fromTiles: boolean }[],
): OverlayInfo[] {
  return overlays.filter((o) => o.info.time && o.fromTiles).map((o) => o.info);
}

/** Newest first; equal times by layer title, then id, so the list does not jump. */
export function newestFirst(events: readonly FeedEvent[]): FeedEvent[] {
  return [...events].sort(
    (a, b) =>
      b.time - a.time ||
      a.layerTitle.localeCompare(b.layerTitle) ||
      (a.featureId < b.featureId ? -1 : a.featureId > b.featureId ? 1 : 0),
  );
}

/** What is listed, with an honest count: "showing 50 of 312". */
export interface Shown {
  readonly rows: readonly FeedEvent[];
  readonly total: number;
  readonly more: boolean;
}

export function shownEvents(events: readonly FeedEvent[], limit: number): Shown {
  return { rows: events.slice(0, limit), total: events.length, more: events.length > limit };
}

/** The events tab chosen, remembered for this tab's session (sessionStorage; nothing else). */
export type SummaryTab = 'view' | 'events';
export const TAB_STORAGE_KEY = 'lx-gods-eye-summary-tab';

export function storedTab(): SummaryTab {
  try {
    return typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(TAB_STORAGE_KEY) === 'events'
      ? 'events'
      : 'view';
  } catch {
    return 'view';
  }
}

export function storeTab(tab: SummaryTab): void {
  try {
    if (tab === 'events') {
      sessionStorage.setItem(TAB_STORAGE_KEY, 'events');
    } else {
      sessionStorage.removeItem(TAB_STORAGE_KEY);
    }
  } catch {
    // Storage refused (private mode): the tab still changes, it is only not remembered.
  }
}
