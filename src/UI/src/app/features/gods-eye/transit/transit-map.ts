/**
 * Scheduled city transit on the map (ADR-0074): the trips a city's timetable has under way as map features, a point
 * where the timetable puts each vehicle (coloured by its mode, a categorical slot: vehicles carry no value) and a
 * straight dashed segment between the two stops it is scheduled between (never the road or the rails: the feeds' shapes
 * are not read); the same vehicles as `ScheduledVehicle`s for the follow card. Scheduled, never live.
 */
import type { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import type { TransitFeedArtifact } from '../../../interfaces/transit';
import type { MapBounds } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { CATEGORICAL, CATEGORY_OTHER } from '../../../core/theme/palette';
import type { ScheduledVehicle, ScheduledVehicleStop } from '../timetable/scheduled-vehicle';
import type { PreparedFeed, RunningTrip } from './transit-schedule';

/** Map layer ids of the scheduled city transit (no catalog overlay has them). */
export const TRANSIT_VEHICLES_LAYER = 'transit-vehicles';
export const TRANSIT_SEGMENTS_LAYER = 'transit-segments';

/**
 * The categorical slots modes take, in the order of the modes the index lists: blue, orange, teal, yellow, green and
 * pink. Violet (slot 6) is the trains'; red (slot 7) is left out, red saying "worse" on this site. A seventh and later
 * mode shares the "other" grey.
 */
export const MODE_SLOTS = [0, 1, 2, 3, 5, 4] as const;

/** The segments are drawn only while this few vehicles are in view (zoomed in on a city), to keep the map light. */
export const SEGMENT_LIMIT = 150;

/** Each mode's colour (light theme; the map lifts it on the dark surface), by the modes' order. */
export function modeColors(modes: readonly string[]): Readonly<Record<string, string>> {
  const colors: Record<string, string> = {};
  modes.forEach((m, i) => {
    colors[m] = i < MODE_SLOTS.length ? CATEGORICAL[MODE_SLOTS[i]] : CATEGORY_OTHER;
  });
  return colors;
}

/** The modes of every feed of the index, sorted and each once: the legend's and the colours' order. */
export function allModes(feeds: readonly { readonly modes: readonly string[] }[]): string[] {
  return [...new Set(feeds.flatMap((f) => f.modes))].sort();
}

/** The name of a mode of the contract ("bus", "tram", …) as shown; an unknown one as it is written. */
export function modeName(mode: string): string {
  switch (mode) {
    case 'bus':
      return $localize`:A city transit mode, as in "Bus 33"@@transit.mode.bus:Bus`;
    case 'tram':
      return $localize`:A city transit mode, as in "Tram 1"@@transit.mode.tram:Tram`;
    case 'trolleybus':
      return $localize`:A city transit mode, as in "Trolleybus 5"@@transit.mode.trolleybus:Trolleybus`;
    case 'metro':
      return $localize`:A city transit mode, as in "Metro M2"@@transit.mode.metro:Metro`;
    case 'rail':
      return $localize`:A city transit mode (suburban rail in a city feed), as in "Train R1"@@transit.mode.rail:Train`;
    case 'ferry':
      return $localize`:A city transit mode, as in "Ferry 1"@@transit.mode.ferry:Ferry`;
    case 'cable':
      return $localize`:A city transit mode (cable car, gondola, funicular), as in "Cable car 1"@@transit.mode.cable:Cable car`;
    case 'other':
      return $localize`:A city transit mode the feed does not name, as in "Vehicle 7"@@transit.mode.other:Vehicle`;
    default:
      return mode;
  }
}

/** One feed's trips under way at the clock's time. */
export interface FeedRuns {
  readonly prepared: PreparedFeed;
  /** The feed's name as the index shows it ("Timișoara · STPT"). */
  readonly name: string;
  readonly sourceId: string;
  readonly runs: readonly RunningTrip[];
}

/** `feed|trip|service date`: unique among the vehicles of one moment, and the same while the trip runs. */
export function vehicleId(feed: TransitFeedArtifact, run: RunningTrip): string {
  return `${feed.id}|${run.trip}|${run.serviceDate}`;
}

/** "Bus 33". */
export function vehicleLabel(feed: TransitFeedArtifact, trip: number): string {
  const route = feed.routes[feed.trips[trip].route];
  return route ? `${modeName(route.mode)} ${route.name}`.trim() : '';
}

/** The trip's headsign, else its last stop's name. */
export function destinationOf(feed: TransitFeedArtifact, trip: number): string {
  const t = feed.trips[trip];
  return t.headsign || (feed.stops[t.stops[t.stops.length - 1]]?.name ?? '');
}

/** A point per vehicle under way, with its label, mode, destination, feed and the stops it is at or between. */
export function vehiclePoints(feeds: readonly FeedRuns[]): OverlayCollection {
  const features: OverlayFeature[] = [];
  for (const { prepared, name, runs } of feeds) {
    const feed = prepared.feed;
    for (const run of runs) {
      const trip = feed.trips[run.trip];
      const id = vehicleId(feed, run);
      features.push({
        type: 'Feature',
        id,
        properties: {
          id,
          name: vehicleLabel(feed, run.trip),
          mode: feed.routes[trip.route]?.mode ?? 'other',
          destination: destinationOf(feed, run.trip),
          from: feed.stops[trip.stops[run.from]]?.name ?? '',
          to: feed.stops[trip.stops[run.to]]?.name ?? '',
          state: run.from === run.to ? 'at' : 'between',
          feed: name,
        },
        geometry: { type: 'Point', coordinates: [round(run.longitude), round(run.latitude)] },
      });
    }
  }
  return { type: 'FeatureCollection', features };
}

/**
 * A straight segment per vehicle in `box` between two stops (from the stop it left to the next), only while at most
 * `limit` vehicles are in the box; else none.
 */
export function vehicleSegments(
  feeds: readonly FeedRuns[],
  box: MapBounds | null,
  limit = SEGMENT_LIMIT,
): OverlayCollection {
  const empty: OverlayCollection = { type: 'FeatureCollection', features: [] };
  if (!box) {
    return empty;
  }
  const inBox: { feed: TransitFeedArtifact; run: RunningTrip }[] = [];
  for (const { prepared, runs } of feeds) {
    for (const run of runs) {
      if (
        run.longitude >= box[0] &&
        run.longitude <= box[2] &&
        run.latitude >= box[1] &&
        run.latitude <= box[3]
      ) {
        if (inBox.length >= limit) {
          return empty;
        }
        inBox.push({ feed: prepared.feed, run });
      }
    }
  }
  const features: OverlayFeature[] = [];
  for (const { feed, run } of inBox) {
    if (run.from === run.to) {
      continue;
    }
    const trip = feed.trips[run.trip];
    const a = feed.stops[trip.stops[run.from]];
    const b = feed.stops[trip.stops[run.to]];
    if (!a || !b) {
      continue;
    }
    const id = `segment:${vehicleId(feed, run)}`;
    features.push({
      type: 'Feature',
      id,
      properties: {
        id,
        name: vehicleLabel(feed, run.trip),
        mode: feed.routes[trip.route]?.mode ?? 'other',
        from: a.name,
        to: b.name,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [a.longitude, a.latitude],
          [b.longitude, b.latitude],
        ],
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** A trip's stops with their positions and times, built once per trip (they do not change while it runs). */
const stopsCache = new WeakMap<PreparedFeed, Map<number, readonly ScheduledVehicleStop[]>>();

function tripStops(prepared: PreparedFeed, trip: number): readonly ScheduledVehicleStop[] {
  let byTrip = stopsCache.get(prepared);
  if (!byTrip) {
    byTrip = new Map();
    stopsCache.set(prepared, byTrip);
  }
  let stops = byTrip.get(trip);
  if (!stops) {
    const feed = prepared.feed;
    const t = feed.trips[trip];
    stops = t.stops.map((s, i) => {
      const stop = feed.stops[s];
      return {
        name: stop?.name ?? '',
        position: stop ? ([stop.longitude, stop.latitude] as const) : null,
        time: t.times[i],
      };
    });
    byTrip.set(trip, stops);
  }
  return stops;
}

/** The vehicles under way as the follow card reads them (kind "transit"; operator = the feed's name). */
export function transitVehicles(feeds: readonly FeedRuns[]): ScheduledVehicle[] {
  const vehicles: ScheduledVehicle[] = [];
  for (const { prepared, name, sourceId, runs } of feeds) {
    for (const run of runs) {
      vehicles.push(transitVehicle(prepared, name, sourceId, run));
    }
  }
  return vehicles;
}

export function transitVehicle(
  prepared: PreparedFeed,
  name: string,
  sourceId: string,
  run: RunningTrip,
): ScheduledVehicle {
  const feed = prepared.feed;
  return {
    id: vehicleId(feed, run),
    layerId: TRANSIT_VEHICLES_LAYER,
    kind: 'transit',
    label: vehicleLabel(feed, run.trip),
    operator: name,
    mode: feed.routes[feed.trips[run.trip].route]?.mode ?? 'other',
    destination: destinationOf(feed, run.trip),
    position: [round(run.longitude), round(run.latitude)],
    stops: tripStops(prepared, run.trip),
    sourceId,
  };
}

function round(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}
