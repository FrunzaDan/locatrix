/**
 * Where the timetable puts a scheduled vehicle at the clock's time, read from its stops (wave B, ADR-0074): the stops
 * passed, the next one, "at X" or "between X and Y", and the straight dashed trail through the stops passed. Nothing is
 * estimated: a stop without a position draws nothing, and a trail never joins two stops that are not consecutive.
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
  const time = vehicleTime(stops, seconds);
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
  if (last && same(vehicle.position, last.position)) {
    where = { state: 'at', stop: last };
  } else if (last && next) {
    where = { state: 'between', from: last, to: next };
  } else if (last) {
    where = { state: 'at', stop: last };
  }
  return { time, passed, next, where };
}

/**
 * The trail of a vehicle: a straight line through each run of consecutive stops passed that all have a position. A stop
 * without one breaks the trail (no line is drawn across it).
 */
export function trailOf(
  passed: readonly ScheduledVehicleStop[],
  id: string,
  name: string,
): OverlayCollection {
  const features: OverlayFeature[] = [];
  let run: MapPosition[] = [];
  const flush = (): void => {
    if (run.length >= 2) {
      features.push({
        type: 'Feature',
        id: `trail:${id}:${features.length}`,
        properties: { id: `trail:${id}:${features.length}`, name },
        geometry: { type: 'LineString', coordinates: run.map((p) => [p[0], p[1]]) },
      });
    }
    run = [];
  };
  for (const stop of passed) {
    if (stop.position) {
      run.push(stop.position);
    } else {
      flush();
    }
  }
  flush();
  return { type: 'FeatureCollection', features };
}
