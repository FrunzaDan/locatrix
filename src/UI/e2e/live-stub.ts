import type { Page, Route } from '@playwright/test';
import { published } from './fixtures';

/**
 * The live layers of the published catalog (ADR-0050) and a stub of their feed, so no test reaches the network. The
 * stub is a USGS summary feed made of the three strongest events of the published `ro-earthquakes` overlay (real ComCat
 * events: id, magnitude, depth, place text, position), with their times moved to minutes and hours before now so the
 * window shows them; nothing else is invented. Each host gets the shape of its layer's feed kind (USGS summary GeoJSON,
 * or EMSC FDSN GeoJSON with ISO times, a positive depth and the place as its region).
 */

export interface LiveLayer {
  id: string;
  title: string;
  url: string;
  /** The feed kind (ADR-0063): `usgs-geojson` or `emsc-fdsn-geojson`. */
  feed: string;
  windows?: string[];
  refreshSeconds: number;
  sourceIds: string[];
  /** Ids the layer had before (ADR-0063; `usgs-earthquakes` until wave 20 M2). */
  formerIds?: string[];
}

export function liveLayers(): LiveLayer[] {
  return (published.catalog() as unknown as { live?: LiveLayer[] }).live ?? [];
}

/** The catalog's feed URL of a layer and window (a `{start}` left as it is: the app fills it in per request). */
export function liveUrl(layer: LiveLayer, window: string): string {
  return layer.url.split('{window}').join(window);
}

/** The host a layer's feed is fetched from. */
function hostOf(layer: LiveLayer): string {
  return new URL(layer.url.split('{window}').join('x').split('{start}').join('x')).host;
}

export interface StubEvent {
  id: string;
  magnitude: number;
  depthKm: number;
  place: string;
  lng: number;
  lat: number;
  time: number;
}

/** Ages given to the stub's events: 5 minutes, 2 hours, 20 hours (all inside a 24-hour window). */
const AGES_MS = [5 * 60_000, 2 * 3_600_000, 20 * 3_600_000];

/** The stub's events, strongest first. */
export function stubEvents(now = Date.now()): StubEvent[] {
  return published
    .features('ro-earthquakes')
    .filter((f) => typeof f.properties['magnitude'] === 'number')
    .sort((a, b) => Number(b.properties['magnitude']) - Number(a.properties['magnitude']))
    .slice(0, AGES_MS.length)
    .map((f, i) => {
      const [lng, lat] = f.geometry.coordinates as [number, number];
      return {
        id: f.id,
        magnitude: Number(f.properties['magnitude']),
        depthKm: Number(f.properties['depthKm']),
        place: String(f.properties['place']),
        lng,
        lat,
        time: now - AGES_MS[i],
      };
    });
}

/** The events as a body of the feed kind: EMSC FDSN GeoJSON, else a USGS summary GeoJSON. */
export function stubFeed(events: StubEvent[], feed = 'usgs-geojson'): string {
  if (feed === 'emsc-fdsn-geojson') {
    return JSON.stringify({
      type: 'FeatureCollection',
      metadata: { count: events.length },
      features: events.map((e) => ({
        type: 'Feature',
        id: e.id,
        properties: {
          time: new Date(e.time).toISOString(),
          mag: e.magnitude,
          depth: e.depthKm,
          flynn_region: e.place,
          unid: e.id,
        },
        geometry: { type: 'Point', coordinates: [e.lng, e.lat, -e.depthKm] },
      })),
    });
  }
  return JSON.stringify({
    type: 'FeatureCollection',
    metadata: { generated: Date.now(), title: 'Locatrix e2e stub', count: events.length },
    features: events.map((e) => ({
      type: 'Feature',
      id: e.id,
      properties: {
        mag: e.magnitude,
        place: e.place,
        time: e.time,
        url: `https://earthquake.usgs.gov/earthquakes/eventpage/${e.id}`,
        type: 'earthquake',
      },
      geometry: { type: 'Point', coordinates: [e.lng, e.lat, e.depthKm] },
    })),
  });
}

/**
 * Answers every request to the feed's host with the stub (or `fail` aborts it), and records every URL asked. Registered
 * after the fixture's block of other hosts, so it wins for this host only.
 */
export async function stubLive(
  page: Page,
  options: { events?: StubEvent[]; fail?: boolean } = {},
): Promise<string[]> {
  const asked: string[] = [];
  const feeds = new Map(liveLayers().map((l) => [hostOf(l), l.feed]));
  const events = options.events ?? stubEvents();
  await page.route(
    (url) => feeds.has(url.host),
    (route: Route) => {
      const url = route.request().url();
      asked.push(url);
      const body = stubFeed(events, feeds.get(new URL(url).host));
      return options.fail
        ? route.abort('failed')
        : route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' },
            body,
          });
    },
  );
  return asked;
}
