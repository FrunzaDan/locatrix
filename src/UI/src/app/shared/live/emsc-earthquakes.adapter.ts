import { LiveEvent, LiveFeedRead } from './live-feed';
import { LiveFeedAdapter } from './live-feed-adapter';
import { USGS_EARTHQUAKES } from './usgs-earthquakes.adapter';

/**
 * EMSC's FDSN event service as GeoJSON (owner, 2026-12-08; Research note 12 §2.2;
 * https://www.seismicportal.eu/fdsn-wsevent.html): point features with `time` as an ISO string, `mag`, a positive
 * `depth` in km, the Flinn–Engdahl region as the place and `unid` for the event page. A second layer beside USGS, never
 * merged with it: the same earthquake can show in both. Every word is the USGS adapter's (they are earthquakes too).
 */

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** A time EMSC writes (`2026-12-07T00:51:40.88Z`) in ms since 1970; null unless it is an ISO UTC date and time. */
function isoTime(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value)) {
    return null;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Reads an EMSC FDSN GeoJSON answer. A feature without an id, a point position or a time is skipped (counted in
 * `skipped`); null when the answer is not a feature collection. EMSC gives no generation time. When no earthquake is in
 * the window its service answers 204, without a body: a feed with no events, not a failure.
 */
export function parseEmscFeed(json: unknown): LiveFeedRead | null {
  if (json === null) {
    return { events: [], generated: null, skipped: 0 };
  }
  if (!isRecord(json) || json['type'] !== 'FeatureCollection' || !Array.isArray(json['features'])) {
    return null;
  }
  const events: LiveEvent[] = [];
  let skipped = 0;
  for (const feature of json['features'] as readonly unknown[]) {
    const event = isRecord(feature) ? emscEvent(feature) : null;
    if (event) {
      events.push(event);
    } else {
      skipped++;
    }
  }
  return { events, generated: null, skipped };
}

function emscEvent(feature: Readonly<Record<string, unknown>>): LiveEvent | null {
  const properties = isRecord(feature['properties']) ? feature['properties'] : {};
  const geometry = isRecord(feature['geometry']) ? feature['geometry'] : {};
  const coordinates = Array.isArray(geometry['coordinates'])
    ? (geometry['coordinates'] as readonly unknown[])
    : [];
  const id = typeof feature['id'] === 'string' && feature['id'] ? feature['id'] : null;
  const lng = finite(coordinates[0]);
  const lat = finite(coordinates[1]);
  const time = isoTime(properties['time']);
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
  // The depth in km, positive down: `properties.depth`; else the third coordinate, which EMSC gives negative.
  const third = finite(coordinates[2]);
  const depthKm = finite(properties['depth']) ?? (third === null ? null : -third);
  const unid = typeof properties['unid'] === 'string' ? properties['unid'] : '';
  return {
    id,
    lng,
    lat,
    time,
    place: typeof properties['flynn_region'] === 'string' ? properties['flynn_region'] : '',
    url: /^[\w-]+$/.test(unid)
      ? `https://www.seismicportal.eu/eventdetails.html?unid=${encodeURIComponent(unid)}`
      : null,
    values: { magnitude: finite(properties['mag']), depthKm },
  };
}

/** EMSC earthquakes (`emsc-fdsn-geojson`, drawn as `points`): the USGS layer's words, EMSC's reading. */
export const EMSC_EARTHQUAKES: LiveFeedAdapter = {
  ...USGS_EARTHQUAKES,
  // The feed kind the pipeline publishes for the EMSC layer (RomaniaPack.LiveLayers).
  feed: 'emsc-fdsn-geojson',
  parse: parseEmscFeed,
};
