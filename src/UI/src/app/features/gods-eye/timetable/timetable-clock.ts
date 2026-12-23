/**
 * The timetable clock (ADR-0051): which trains the published timetables schedule at a date and time, where the
 * timetable puts each one (between two consecutive stops along the railway track, or on a straight line where the track
 * is not known, as if its speed were even). Scheduled, never live: nothing here knows about delays.
 *
 * Dates are `yyyy-MM-dd` calendar dates and times seconds after midnight, both in the timetable's own time zone. A
 * train's times count from midnight of the day it starts, past 86,400 after midnight.
 */
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableStop,
  TimetableTrain,
} from '../../../interfaces/timetable';
import { addDays, clockText, DAY_SECONDS, runsOn } from '../../../shared/timetable/timetable-days';
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import { bearingBetween } from './bearing';
import { pointsOf, positionAlong, shareAt, TrackWay } from './rail-tracks';

export {
  addDays,
  clampDate,
  clockText,
  DAY_SECONDS,
  runsOn,
  stationIndex,
  stationsOfPlace,
  weekdayIndex,
  zonedNow,
} from '../../../shared/timetable/timetable-days';
export {
  nextDepartures,
  nextDeparturesAcrossDays,
  type DatedDeparture,
  type Departure,
} from '../../../shared/timetable/station-calls';

/** The first departure and the last arrival of a train. */
export function trainSpan(train: TimetableTrain): readonly [number, number] {
  const stops = train.stops;
  return [stops[0]?.departure ?? 0, stops[stops.length - 1]?.arrival ?? 0];
}

/** A train scheduled to be under way, with the day it started and the time on that day's count. */
export interface RunningTrain {
  readonly train: TimetableTrain;
  /** The date the train started (the day before `date` for a train past midnight). */
  readonly serviceDate: string;
  /** Seconds after midnight of `serviceDate`. */
  readonly time: number;
}

/**
 * The trains scheduled to be between their first departure and last arrival at `seconds` on `date`: the ones that
 * start that day, and the ones that started the day before and run past midnight.
 */
export function runningTrains(
  timetable: TimetableArtifact,
  date: string,
  seconds: number,
): RunningTrain[] {
  const yesterday = addDays(date, -1);
  const running: RunningTrain[] = [];
  for (const train of timetable.trains) {
    const [first, last] = trainSpan(train);
    if (first <= seconds && seconds <= last && runsOn(train, date)) {
      running.push({ train, serviceDate: date, time: seconds });
    } else {
      const late = seconds + DAY_SECONDS;
      if (first <= late && late <= last && runsOn(train, yesterday)) {
        running.push({ train, serviceDate: yesterday, time: late });
      }
    }
  }
  return running;
}

/** Where the timetable puts a train: at a stop, or between two consecutive stops. */
export interface ScheduledPosition {
  /** The stop it is at (`at`), or the stop it left and the next one (`between`). */
  readonly from: TimetableStation;
  readonly to: TimetableStation;
  readonly state: 'at' | 'between';
  /** Share of the way from `from` to `to`, by the scheduled times of both and of the points between (0 at a stop). */
  readonly fraction: number;
  /** Interpolated position; absent when the train cannot be placed (no track and a station without a position). */
  readonly lonLat?: MapPosition;
  /** The way it is going, in degrees clockwise from north, along the line it is on; null at a stop. */
  readonly bearing: number | null;
  /** The track from `from` to `to`; null at a stop and where the line between the two is a straight one. */
  readonly way: TrackWay | null;
  /** The ends of the straight line it is on; absent on a track and at a stop. */
  readonly straight?: readonly [MapPosition, MapPosition];
}

/** Interpolates linearly between two numbers. */
export function lerp(a: number, b: number, fraction: number): number {
  return a + (b - a) * fraction;
}

/**
 * The scheduled position of a train at `time` (seconds of its own count): at a stop between its arrival and
 * departure, else between the stop it left and the next, as if its speed were even from one timed point to the next: on
 * the track where `ways` (`RailTracks.waysOf`) has one, else on the straight line. Null outside its run or where a
 * station code is unknown.
 */
export function scheduledPosition(
  train: TimetableTrain,
  time: number,
  stations: ReadonlyMap<string, TimetableStation>,
  ways: readonly (TrackWay | null)[] = [],
): ScheduledPosition | null {
  const stops = train.stops;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const arrives = stop.arrival ?? stop.departure ?? 0;
    const leaves = stop.departure ?? stop.arrival ?? 0;
    if (arrives <= time && time <= leaves) {
      const station = stations.get(stop.station);
      const stay = leaves > arrives ? (time - arrives) / (leaves - arrives) : 0;
      return station ? at(station, ways[i - 1], ways[i], stay) : null;
    }
    const next: TimetableStop | undefined = stops[i + 1];
    const nextArrival = next?.arrival;
    if (next && nextArrival !== undefined && leaves < time && time < nextArrival) {
      const from = stations.get(stop.station);
      const to = stations.get(next.station);
      if (!from || !to) {
        return null;
      }
      const way = ways[i] ?? null;
      const fraction = way
        ? shareAt(way, leaves, nextArrival, time)
        : (time - leaves) / (nextArrival - leaves);
      const placed = way
        ? positionAlong(way, fraction)
        : straightBetween(
            stopPoint(from, ways[i - 1], null),
            stopPoint(to, null, ways[i + 1]),
            fraction,
          );
      return { from, to, state: 'between', fraction, way, bearing: null, ...placed };
    }
  }
  return null;
}

/**
 * Where a train's lines meet at a stop: the end of the track it came by, else the start of the one it leaves by, else the
 * station's own position, which the source can have off by kilometres. Undefined when none is known.
 */
export function stopPoint(
  station: TimetableStation,
  came: TrackWay | null | undefined,
  leaves: TrackWay | null | undefined,
): MapPosition | undefined {
  if (came) {
    return pointsOf(came).at(-1);
  }
  return leaves
    ? pointsOf(leaves)[0]
    : hasPosition(station)
      ? [station.longitude, station.latitude]
      : undefined;
}

function straightBetween(
  from: MapPosition | undefined,
  to: MapPosition | undefined,
  fraction: number,
): Pick<ScheduledPosition, 'lonLat' | 'bearing' | 'straight'> | null {
  if (!from || !to) {
    return null;
  }
  return {
    lonLat: [lerp(from[0], to[0], fraction), lerp(from[1], to[1], fraction)],
    bearing: bearingBetween(from[0], from[1], to[0], to[1]),
    straight: [from, to],
  };
}

/**
 * A train standing at a stop: where its lines meet. Two tracks can end some metres apart (two sides of a yard): it then
 * moves from the one to the other over its `stay` (0 to 1), so it never jumps.
 */
function at(
  station: TimetableStation,
  came: TrackWay | null | undefined,
  leaves: TrackWay | null | undefined,
  stay: number,
): ScheduledPosition {
  const a = stopPoint(station, came, leaves);
  const b = leaves ? pointsOf(leaves)[0] : a;
  return {
    from: station,
    to: station,
    state: 'at',
    fraction: 0,
    bearing: null,
    way: null,
    ...(a && b ? { lonLat: [lerp(a[0], b[0], stay), lerp(a[1], b[1], stay)] as const } : {}),
  };
}

/** A station with both coordinates. */
export function hasPosition(
  station: TimetableStation,
): station is TimetableStation & { readonly longitude: number; readonly latitude: number } {
  return station.longitude !== undefined && station.latitude !== undefined;
}

/** The codes of the stations placed in any of `placeIds` (a county and the places inside it). */
export function stationsIn(
  timetable: TimetableArtifact,
  placeIds: ReadonlySet<string>,
): Set<string> {
  return new Set(
    timetable.stations.filter((s) => s.placeId && placeIds.has(s.placeId)).map((s) => s.code),
  );
}

/** `yyyy-MM-dd` as the link carries it, or null for anything else (a date that does not exist included). */
export function parseClockDate(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  return addDays(value, 0) === value ? value : null;
}

/** `HHMM` (four digits, 0000–2359) of the link as seconds after midnight, or null. */
export function parseClockTime(value: string | null | undefined): number | null {
  const m = /^(\d{2})(\d{2})$/.exec(value ?? '');
  if (!m) {
    return null;
  }
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 3600 + min * 60 : null;
}

/** Seconds after midnight as the link's `HHMM` (whole minutes). */
export function formatClockTime(seconds: number): string {
  return clockText(seconds).replace(':', '');
}
