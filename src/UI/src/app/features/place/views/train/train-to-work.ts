import { WrittenView } from '../../../../core/stores/country-content';
import { IndicatorRef } from '../../../../interfaces/catalog';
import {
  TimetableArtifact,
  TimetableStation,
  TimetableTrain,
} from '../../../../interfaces/timetable';
import {
  addDays,
  clampDate,
  DAY_SECONDS,
  runsOn,
  stationIndex,
  weekdayIndex,
} from '../../../../shared/timetable/timetable-days';

/**
 * "By train to work" (view `train-to-work`, ADR-0104): the direct trains of one day from a place to places with clearly
 * more jobs, there in the morning and back in the afternoon. Only the published timetable and one published ratio; the
 * hours and limits are the country's content.
 */

/** At most this many destinations are listed, the ones with the most trains. */
export const MAX_DESTINATIONS = 5;

/** A Monday-to-Friday day is usual when it has at least this share of the trains of the busiest one near it. */
const USUAL_SHARE = 0.97;
/** How many Monday-to-Friday days are looked at to find a usual one. */
const DAYS_LOOKED_AT = 10;

/** One direction: the hours it is asked for (seconds after midnight, both ends included) and its longest ride. */
export interface Direction {
  readonly from: number;
  readonly to: number;
  readonly maxRide: number;
}

export interface TrainSettings {
  readonly jobs: IndicatorRef;
  /** A place with at least this value is a destination, whatever the value here. */
  readonly enough: number;
  /** So is a place whose value is at least this much above the value here. */
  readonly more: number;
  /** Arrivals there. */
  readonly there: Direction;
  /** Departures back. */
  readonly back: Direction;
}

/** The view's settings from its figures (README); null when the content lacks one: the view is not shown then. */
export function trainSettings(view: WrittenView | undefined): TrainSettings | null {
  const figure = (id: string) => view?.figures.find((f) => f.id === id);
  const direction = (id: string): Direction | null => {
    const { from, to, number } = figure(id) ?? {};
    return from === undefined || to === undefined || number === undefined
      ? null
      : { from: from * 3600, to: to * 3600, maxRide: number * 60 };
  };
  const jobs = figure('jobs');
  const more = figure('jobs-more')?.number;
  const there = direction('there');
  const back = direction('back');
  return jobs?.number === undefined || more === undefined || !there || !back
    ? null
    : { jobs: jobs.refs[0], enough: jobs.number, more, there, back };
}

/** One direct train between two places; times in seconds after midnight of the asked day (past a day after midnight). */
export interface Ride {
  readonly from: TimetableStation;
  readonly to: TimetableStation;
  readonly departs: number;
  readonly arrives: number;
}

export interface Rides {
  readonly there: readonly Ride[];
  readonly back: readonly Ride[];
}

/** A stop of a train in a place, with its times on the asked day. */
interface Call {
  readonly station: TimetableStation;
  readonly arrives: number | undefined;
  readonly departs: number | undefined;
}

/**
 * Every other place with a direct train from `placeId` on `date` within the settings' hours, or one back. A train is
 * shown once per place: where it stops at several stations of a place, at the one where most trains of the timetable
 * stop, so a town's main station comes before its halts.
 */
export function ridesByPlace(
  timetable: TimetableArtifact,
  placeId: string,
  date: string,
  { there, back }: Pick<TrainSettings, 'there' | 'back'>,
): Map<string, Rides> {
  const stations = stationIndex(timetable);
  const trains = trainsPerStation(timetable);
  const found = new Map<string, { there: Ride[]; back: Ride[] }>();
  const ridesOf = (id: string) => {
    let rides = found.get(id);
    if (!rides) {
      found.set(id, (rides = { there: [], back: [] }));
    }
    return rides;
  };
  const better = (a: Ride, b: Ride | undefined) => !b || order(a, b) < 0;
  const order = (a: Ride, b: Ride) =>
    busy(b.from) + busy(b.to) - (busy(a.from) + busy(a.to)) ||
    a.arrives - a.departs - (b.arrives - b.departs);
  const busy = (s: TimetableStation) => trains.get(s.code) ?? 0;

  for (const train of timetable.trains) {
    if (!train.stops.some((s) => stations.get(s.station)?.placeId === placeId)) {
      continue;
    }
    // A train that started the day before is brought onto the asked day.
    for (const [day, shift] of [
      [date, 0],
      [addDays(date, -1), DAY_SECONDS],
    ] as const) {
      if (!runsOn(train, day)) {
        continue;
      }
      const best = { there: new Map<string, Ride>(), back: new Map<string, Ride>() };
      for (const { ride, other, way } of pairs(callsOf(train, stations, shift), placeId)) {
        const { from, to, maxRide } = way === 'there' ? there : back;
        const at = way === 'there' ? ride.arrives : ride.departs;
        if (
          from <= at &&
          at <= to &&
          ride.arrives - ride.departs <= maxRide &&
          better(ride, best[way].get(other))
        ) {
          best[way].set(other, ride);
        }
      }
      for (const way of ['there', 'back'] as const) {
        for (const [other, ride] of best[way]) {
          ridesOf(other)[way].push(ride);
        }
      }
    }
  }
  for (const rides of found.values()) {
    rides.there = sortedRides(rides.there);
    rides.back = sortedRides(rides.back);
  }
  return found;
}

/** How many trains of the timetable stop at each station. */
function trainsPerStation(timetable: TimetableArtifact): Map<string, number> {
  const count = new Map<string, number>();
  for (const { stops } of timetable.trains) {
    for (const code of new Set(stops.map((s) => s.station))) {
      count.set(code, (count.get(code) ?? 0) + 1);
    }
  }
  return count;
}

function callsOf(
  train: TimetableTrain,
  stations: ReadonlyMap<string, TimetableStation>,
  shift: number,
): Call[] {
  const on = (time: number | undefined) => (time === undefined ? undefined : time - shift);
  return train.stops.flatMap((s) => {
    const station = stations.get(s.station);
    return station ? [{ station, arrives: on(s.arrival), departs: on(s.departure) }] : [];
  });
}

/** Each way to ride a train between the place and another one: from a stop in one to a later stop in the other. */
function pairs(
  calls: readonly Call[],
  placeId: string,
): { ride: Ride; other: string; way: 'there' | 'back' }[] {
  const found: { ride: Ride; other: string; way: 'there' | 'back' }[] = [];
  calls.forEach((start, i) => {
    const { station: from, departs } = start;
    if (!from.placeId || departs === undefined) {
      return;
    }
    for (const { station: to, arrives } of calls.slice(i + 1)) {
      if (!to.placeId || arrives === undefined || from.placeId === to.placeId) {
        continue;
      }
      const ride = { from, to, departs, arrives };
      if (from.placeId === placeId) {
        found.push({ ride, other: to.placeId, way: 'there' });
      } else if (to.placeId === placeId) {
        found.push({ ride, other: from.placeId, way: 'back' });
      }
    }
  });
  return found;
}

/** Earliest first; two numbers of the same train (same stations, same times) once. */
function sortedRides(rides: readonly Ride[]): Ride[] {
  const key = (r: Ride) => `${r.departs} ${r.arrives} ${r.from.code} ${r.to.code}`;
  return [...new Map(rides.map((r) => [key(r), r])).values()].sort(
    (a, b) => a.departs - b.departs || a.arrives - b.arrives,
  );
}

export interface Destination extends Rides {
  readonly placeId: string;
  /** The published jobs value there. */
  readonly jobs: number;
}

export interface TrainPlan {
  /** The destinations with trains both ways, most trains first, at most {@link MAX_DESTINATIONS}. */
  readonly destinations: readonly Destination[];
  /** How many there are in all. */
  readonly count: number;
  /** Places with more jobs that a morning train reaches but no train comes back from in the hours asked for. */
  readonly noTrainBack: readonly string[];
}

/** Whether a place has clearly more jobs than here; a missing value never counts as fewer or more. */
export function hasMoreJobs(
  there: number | undefined,
  here: number | undefined,
  { enough, more }: Pick<TrainSettings, 'enough' | 'more'>,
): boolean {
  // The published values have at most four decimals; the sum of two of them must not fail on the last binary digit.
  return (
    there !== undefined && (there >= enough || (here !== undefined && there - here >= more - 1e-9))
  );
}

/** Where a direct train takes people from `placeId` to work and back on `date`. */
export function trainPlan(
  timetable: TimetableArtifact,
  placeId: string,
  date: string,
  settings: TrainSettings,
  jobsOf: (placeId: string) => number | undefined,
): TrainPlan {
  const here = jobsOf(placeId);
  const all: Destination[] = [];
  const noTrainBack: string[] = [];
  for (const [id, rides] of ridesByPlace(timetable, placeId, date, settings)) {
    const jobs = jobsOf(id);
    if (jobs === undefined || rides.there.length === 0 || !hasMoreJobs(jobs, here, settings)) {
      continue;
    }
    if (rides.back.length > 0) {
      all.push({ placeId: id, jobs, ...rides });
    } else {
      noTrainBack.push(id);
    }
  }
  const trains = (d: Destination) => d.there.length + d.back.length;
  const shortest = (d: Destination) => Math.min(...d.there.map((r) => r.arrives - r.departs));
  all.sort(
    (a, b) =>
      trains(b) - trains(a) || shortest(a) - shortest(b) || a.placeId.localeCompare(b.placeId),
  );
  return {
    destinations: all.slice(0, MAX_DESTINATIONS),
    count: all.length,
    noTrainBack: noTrainBack.sort(),
  };
}

/**
 * The day shown first: from today on (within the timetable's validity), the first Monday to Friday with about as many
 * trains as the busiest of the next ones, so a public holiday with fewer trains is passed over. No list of holidays is
 * needed: the timetable's own calendars say it.
 */
export function usualWorkday(timetable: TimetableArtifact, today: string): string {
  const { validFrom, validTo } = timetable;
  const start = clampDate(today, validFrom, validTo);
  const days = workdays(start, 1, validTo);
  // The validity ends on a weekend: the last days before it.
  const looked = days.length > 0 ? days : workdays(start, -1, validFrom);
  const counts = looked.map((d) => timetable.trains.filter((t) => runsOn(t, d)).length);
  const usual = Math.max(...counts) * USUAL_SHARE;
  return looked[counts.findIndex((n) => n >= usual)] ?? start;
}

/** Up to {@link DAYS_LOOKED_AT} Mondays to Fridays from `start`, going `step` days at a time, not past `end`. */
function workdays(start: string, step: 1 | -1, end: string): string[] {
  const days: string[] = [];
  const inside = (d: string) => (step > 0 ? d <= end : d >= end);
  for (let d = start; inside(d) && days.length < DAYS_LOOKED_AT; d = addDays(d, step)) {
    if (weekdayIndex(d) < 5) {
      days.push(d);
    }
  }
  return days;
}
