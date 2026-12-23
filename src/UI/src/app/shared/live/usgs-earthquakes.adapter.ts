import { formatNumber } from '../../core/i18n/format';
import { byNewest, LiveEvent, LiveFeedRead } from './live-feed';
import { whenText, windowText } from './live-summary';
import { pluralCategory } from '../../core/i18n/locale';
import { LiveFeedAdapter } from './live-feed-adapter';

/**
 * The USGS earthquake summary feeds (ADR-0050; https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php): point
 * features with `mag`, `time`, `place` and the depth as the third coordinate. Events carry `magnitude` and `depthKm`.
 */

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** Live points: radius by magnitude over this range (a drawing scale, not data). */
const MAGNITUDES: readonly [number, number] = [2, 7];

/**
 * Reads a USGS summary GeoJSON feed. A feature without an id, a position or a time is skipped (counted in `skipped`);
 * null when the answer is not a feature collection at all.
 */
export function parseUsgsFeed(json: unknown): LiveFeedRead | null {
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
    time,
    place: typeof properties['place'] === 'string' ? properties['place'] : '',
    url: url.startsWith('https://') ? url : null,
    values: { magnitude: finite(properties['mag']), depthKm: finite(coordinates[2]) },
  };
}

const magnitudeOf = (event: LiveEvent): number | null => event.values['magnitude'] ?? null;
const depthOf = (event: LiveEvent): number | null => event.values['depthKm'] ?? null;

/** "M 4.1" (or "M ?" when the feed gives no magnitude). */
export function magnitudeText(magnitude: number | null): string {
  const m = magnitude === null ? '?' : formatNumber(magnitude, 1);
  return $localize`:An earthquake's magnitude, M for magnitude@@live.event.magnitude:M ${m}:magnitude:`;
}

/** "12 km deep" (empty when unknown). */
export function depthText(depthKm: number | null): string {
  if (depthKm === null) {
    return '';
  }
  const km = formatNumber(depthKm, depthKm < 10 ? 1 : 0);
  return $localize`:An earthquake's depth@@live.event.depth:${km}:depth: km deep`;
}

/** "M 4.1, 12 km deep" (the depth left out when unknown). */
function whatText(magnitude: number | null, depthKm: number | null): string {
  return [magnitudeText(magnitude), depthText(depthKm)].filter((t) => t).join(', ');
}

/** "3 earthquakes" in the plural form of the language. */
export function eventCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:A count of earthquakes, plural form "one" (English and Romanian 1)@@live.count.one:${count}:count: earthquake`;
    case 'few':
      return $localize`:A count of earthquakes, plural form "few" (Romanian 0, 2–19; unused in English)@@live.count.few:${count}:count: earthquakes`;
    default:
      return $localize`:A count of earthquakes, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@live.count.other:${count}:count: earthquakes`;
  }
}

/** The table's cells of one event: magnitude, depth, time, place. */
export function eventCells(event: LiveEvent, now: number): string[] {
  return [
    magnitudeText(magnitudeOf(event)),
    depthText(depthOf(event)),
    whenText(event.time, now),
    event.place,
  ];
}

/**
 * The "Live summary" sentence of a layer: how many events in the window and area, and the strongest with its depth,
 * place and time; or that there are none.
 */
export function liveSummary(
  title: string,
  events: readonly LiveEvent[],
  window: string | null,
  now: number,
): string {
  const span = windowText(window);
  if (events.length === 0) {
    return $localize`:Live summary with no events in the window and area of the map@@live.summary.none:${title}:layer:: no earthquakes in ${span}:window: in the area of the map.`;
  }
  const strongest = byNewest(events).reduce((best, e) =>
    (magnitudeOf(e) ?? -Infinity) > (magnitudeOf(best) ?? -Infinity) ? e : best,
  );
  const count = eventCount(events.length);
  const what = whatText(magnitudeOf(strongest), depthOf(strongest));
  const when = whenText(strongest.time, now);
  const where = strongest.place;
  return $localize`:Live summary; what is the strongest event's magnitude and depth, where the publisher's place text@@live.summary.some:${title}:layer:: ${count}:count: in ${span}:window: in the area of the map. The strongest: ${what}:what:, ${where}:where:, at ${when}:when:.`;
}

/** USGS earthquakes: the first live feed kind (`usgs-geojson`, drawn as `points`; ADR-0050, ADR-0063). */
export const USGS_EARTHQUAKES: LiveFeedAdapter = {
  // The feed kind the pipeline publishes for the USGS layer (RomaniaPack.LiveLayers).
  feed: 'usgs-geojson',
  parse: parseUsgsFeed,
  icon: 'earthquake',
  size: { value: 'magnitude', domain: MAGNITUDES },
  name: (event) => magnitudeText(magnitudeOf(event)),
  what: (values) =>
    whatText(
      typeof values['magnitude'] === 'number' ? values['magnitude'] : null,
      typeof values['depthKm'] === 'number' ? values['depthKm'] : null,
    ),
  columns: [
    $localize`:Column of the live table, an earthquake's magnitude@@live.table.magnitude:Magnitude`,
    $localize`:Column of the live table, an earthquake's depth@@live.table.depth:Depth`,
    $localize`:Column of the live table, when the earthquake happened@@live.table.time:Time`,
    $localize`:Column of the live table, the publisher's place text@@live.table.place:Place (as published)`,
  ],
  cells: eventCells,
  rowsLabel: $localize`:Plural noun for the rows of a live table@@live.table.rows:earthquakes`,
  count: eventCount,
  summary: liveSummary,
  nearbyLead: (event) => magnitudeText(magnitudeOf(event)),
  nearbyDetail: (event) => depthText(depthOf(event)),
  nearbyNone: (radius, window) => {
    const km = formatNumber(radius);
    const span = windowText(window);
    return $localize`:Live events near a place, none@@live.nearby.none:No earthquakes within ${km}:km: km in ${span}:window:.`;
  },
  // The spaces at both ends are the template's, where this text was first marked: the message stays the same.
  mapKey: $localize`:Key of the live points on the map@@live.panel.key: Rings: larger for a stronger earthquake, fainter when older. Not Clar data: never ranked, coloured by rating or stored. `,
};
