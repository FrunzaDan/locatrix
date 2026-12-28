/**
 * Where the timetable puts a scheduled vehicle at the clock's time, read from its stops (wave B, ADR-0074): the stops
 * passed, the next one, "at X" or "between X and Y", and the dashed trail through the stops passed, along the track where
 * it is known. Nothing is estimated: a stop without a position or a track draws nothing, and a trail never joins two
 * stops that are not consecutive.
 */
import type { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import type { ScheduledVehicle, ScheduledVehicleStop } from '../timetable/scheduled-vehicle';

const DAY_SECONDS = 86400;

/** Where a vehicle is, by the timetable. */
export interface VehicleProgress {
  /** The clock's time on the vehicle's own count (a vehicle that started the day before runs past 86,400). */
  readonly time: number;
  /** Stops with a time at or before `time`. */
  readonly passed: readonly ScheduledVehicleStop[];
  /** The first stop after `time`; null at the last stop. */
  readonly next: ScheduledVehicleStop | null;
  /** "At" a stop (its position is the vehicle's), or "between" the last stop passed and the next. */
  readonly where:
    | { readonly state: 'at'; readonly stop: ScheduledVehicleStop }
    | {
        readonly state: 'between';
        readonly from: ScheduledVehicleStop;
        readonly to: ScheduledVehicleStop;
      }
    | null;
}

/**
 * The clock's time on the vehicle's own count: `seconds` of the clock's date, or a day later for a vehicle that started
 * the day before. Null when neither falls between its first and last stop.
 */
export function vehicleTime(
  stops: readonly ScheduledVehicleStop[],
  seconds: number,
): number | null {
  if (stops.length === 0) {
    return null;
  }
  const first = stops[0].time;
  const last = stops[stops.length - 1].time;
  for (const time of [seconds, seconds + DAY_SECONDS]) {
    if (first <= time && time <= last) {
      return time;
    }
  }
  return null;
}

function same(a: MapPosition | null, b: MapPosition | null): boolean {
  return !!a && !!b && Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;
}

/** The vehicle's stops passed, next stop and place at `seconds` of the clock's date; null outside its run. */
export function vehicleProgress(
  vehicle: ScheduledVehicle,
  seconds: number,
): VehicleProgress | null {
  const stops = vehicle.stops;
  const time = vehicle.time ?? vehicleTime(stops, seconds);
  if (time === null) {
    return null;
  }
  let nextIndex = stops.findIndex((s) => s.time > time);
  if (nextIndex < 0) {
    nextIndex = stops.length;
  }
  const passed = stops.slice(0, nextIndex);
  const next = stops[nextIndex] ?? null;
  const last = passed[passed.length - 1];
  let where: VehicleProgress['where'] = null;
  const standing = vehicle.place
    ? vehicle.place.state === 'at'
    : same(vehicle.position, last?.position ?? null);
  if (last && standing) {
    where = { state: 'at', stop: last };
  } else if (last && next) {
    where = { state: 'between', from: last, to: next };
  } else if (last) {
    where = { state: 'at', stop: last };
  }
  return { time, passed, next, where };
}

/**
 * How far a vehicle is from the last stop passed (0) to the next one (1), as the map draws it, so the card and the map
 * never disagree: its share of the track, else read from its position on the straight line; 0 at a stop. Null when the
 * map cannot place it: nothing is estimated then.
 */
export function shareOfWay(
  { position, place }: Pick<ScheduledVehicle, 'position' | 'place'>,
  where: VehicleProgress['where'],
): number | null {
  if (!position || !where) {
    return null;
  }
  if (where.state === 'at') {
    return 0;
  }
  if (place) {
    return Math.round(place.share * 1000) / 1000;
  }
  const [from, to] = [where.from.position, where.to.position];
  if (!from || !to) {
    return null;
  }
  // The longer of the two ways across: the line is straight, so one axis says it.
  const axis = Math.abs(to[0] - from[0]) >= Math.abs(to[1] - from[1]) ? 0 : 1;
  const way = to[axis] - from[axis];
  const share = way === 0 ? 0 : (position[axis] - from[axis]) / way;
  return Math.round(Math.min(Math.max(share, 0), 1) * 1000) / 1000;
}

/**
 * The trail of a vehicle through the stops passed: along the track from each to the next (`track` 1), else a straight
 * line through each run of consecutive stops that have a position. A stop without either breaks the trail (no line is
 * drawn across it).
 */
export function trailOf(
  passed: readonly ScheduledVehicleStop[],
  id: string,
  name: string,
): OverlayCollection {
  const features: OverlayFeature[] = [];
  let run: MapPosition[] = [];
  let onTrack = false;
  const flush = (): void => {
    if (run.length >= 2) {
      features.push({
        type: 'Feature',
        id: `trail:${id}:${features.length}`,
        properties: { id: `trail:${id}:${features.length}`, name, track: onTrack ? 1 : 0 },
        geometry: { type: 'LineString', coordinates: run },
      });
    }
    run = [];
  };
  passed.forEach((stop, i) => {
    // The track to the first stop passed is not part of the way.
    const track = i > 0 ? stop.track : undefined;
    if (track) {
      if (!onTrack) {
        flush();
        onTrack = true;
      }
      for (const point of track) {
        run.push(point);
      }
      return;
    }
    if (onTrack) {
      flush();
      onTrack = false;
      const before = passed[i - 1]?.position;
      if (before) {
        run.push(before);
      }
    }
    if (stop.position) {
      run.push(stop.position);
    } else {
      flush();
    }
  });
  flush();
  return { type: 'FeatureCollection', features };
}
