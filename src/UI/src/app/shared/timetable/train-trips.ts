/**
 * The trips by train from one station to another (ADR-0115), by the published timetable, changes included
 * (`connection-scan.ts`). Scheduled, never live. Times are seconds after midnight of the asked date: below 0 the day
 * before, past 86,400 after the next midnight.
 */
import type { TimetableArtifact } from '../../interfaces/timetable';
import {
  MIN_CHANGE_SECONDS,
  ridesOf,
  scanConnections,
  TrainRide,
  WayLabel,
} from './connection-scan';
import { addDays, DAY_SECONDS, stationIndex } from './timetable-days';

/** How far ahead trips are looked for, and the longest a trip can take. */
export const TRIP_HOURS = 24;
const TRIP_SECONDS = TRIP_HOURS * 3600;

/** Which of a trip's two times is asked about: when it leaves, or when it arrives. */
export type TripTime = 'departure' | 'arrival';

export interface TrainTrip {
  readonly departs: number;
  readonly arrives: number;
  /** One change fewer than trains. */
  readonly rides: readonly TrainRide[];
}

export interface TripSearch {
  /** By the time asked about, then the other. */
  readonly trips: readonly TrainTrip[];
  /** Trains that start before the timetable's first day or after its last could be among them, and are not known. */
  readonly outsideValidity: boolean;
}

export interface TripQuestion {
  /** Station codes. */
  readonly from: string;
  readonly to: string;
  readonly date: string;
  readonly by: TripTime;
  /** The trips that leave (or arrive) at or after `start` and before `end`. */
  readonly start: number;
  readonly end: number;
}

/**
 * The trips worth taking: none is listed when another leaves as late, arrives as early and has as few trains. Whether a
 * trip is one of them does not depend on the hours asked about, only on the trips of up to {@link TRIP_HOURS} hours.
 */
export function trainTrips(
  timetable: TimetableArtifact,
  { from, to, date, by, start, end }: TripQuestion,
  minChange = MIN_CHANGE_SECONDS,
): TripSearch {
  const stations = stationIndex(timetable);
  // A trip that beats another runs within its hours, so these hold every trip needed to judge those asked for.
  const first = by === 'departure' ? start : start - TRIP_SECONDS;
  const last = by === 'departure' ? end + TRIP_SECONDS : end;
  const outsideValidity =
    dateOf(date, first) <= timetable.validFrom || dateOf(date, last) > timetable.validTo;
  if (from === to || !stations.has(from) || !stations.has(to)) {
    return { trips: [], outsideValidity };
  }
  const ways = scanConnections(timetable, stations, {
    from,
    date,
    start: first,
    end: last,
    minChange,
    leaveLate: true,
    to,
  }).get(to);
  const best: WayLabel[] = [];
  for (const way of ways?.flat() ?? []) {
    // Fewer trains come first, so only those already kept can beat it.
    if (!best.some((b) => b.leaves >= way.leaves && b.arrives <= way.arrives)) {
      best.push(way);
    }
  }
  const trips = best
    .filter((way) => {
      const time = by === 'departure' ? way.leaves : way.arrives;
      return time >= start && time < end && way.arrives - way.leaves <= TRIP_SECONDS;
    })
    .sort((a, b) =>
      by === 'departure'
        ? a.leaves - b.leaves || a.arrives - b.arrives
        : a.arrives - b.arrives || a.leaves - b.leaves,
    )
    .map((way) => ({
      departs: way.leaves,
      arrives: way.arrives,
      rides: ridesOf(way, stations),
    }));
  return { trips, outsideValidity };
}

/** The calendar date of a time counted from midnight of `date`. */
export function dateOf(date: string, seconds: number): string {
  return addDays(date, Math.floor(seconds / DAY_SECONDS));
}
