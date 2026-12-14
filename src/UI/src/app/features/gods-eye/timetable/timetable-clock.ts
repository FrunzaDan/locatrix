/**
 * The timetable clock (ADR-0051): which trains the published timetables schedule at a date and time, where the
 * timetable puts each one (on a straight line between two consecutive stops, by linear interpolation of the scheduled
 * times) and a station's next scheduled departures. Scheduled, never live: nothing here knows about delays.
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

/** Seconds in a day. */
export const DAY_SECONDS = 86_400;

/** Monday 0 … Sunday 6 of a `yyyy-MM-dd` date. */
export function weekdayIndex(date: string): number {
  return (dateValue(date).getUTCDay() + 6) % 7;
}

/** The date `days` after (or before) `date`. */
export function addDays(date: string, days: number): string {
  const d = dateValue(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `date` moved into [from, to]. */
export function clampDate(date: string, from: string, to: string): string {
  return date < from ? from : date > to ? to : date;
}

/** Whether a train's calendar says it starts a run on `date`. */
export function runsOn(train: TimetableTrain, date: string): boolean {
  const bit = 1 << weekdayIndex(date);
  return train.calendars.some((c) => c.from <= date && date <= c.to && (c.days & bit) !== 0);
}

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
  /** Share of the way from `from` to `to`, by the scheduled times (0 at a stop). */
  readonly fraction: number;
  /** Interpolated position; absent when either station has no position (then the train is not drawn). */
  readonly lonLat?: readonly [number, number];
}

/** Interpolates linearly between two numbers. */
export function lerp(a: number, b: number, fraction: number): number {
  return a + (b - a) * fraction;
}

/**
 * The scheduled position of a train at `time` (seconds of its own count): at a stop between its arrival and
 * departure, else on the straight line between the stop it left and the next, at the share of the scheduled time
 * spent. Null outside its run or where a station code is unknown.
 */
export function scheduledPosition(
  train: TimetableTrain,
  time: number,
  stations: ReadonlyMap<string, TimetableStation>,
): ScheduledPosition | null {
  const stops = train.stops;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    const arrives = stop.arrival ?? stop.departure ?? 0;
    const leaves = stop.departure ?? stop.arrival ?? 0;
    if (arrives <= time && time <= leaves) {
      const station = stations.get(stop.station);
      return station ? at(station) : null;
    }
    const next: TimetableStop | undefined = stops[i + 1];
    const nextArrival = next?.arrival;
    if (next && nextArrival !== undefined && leaves < time && time < nextArrival) {
      const from = stations.get(stop.station);
      const to = stations.get(next.station);
      if (!from || !to) {
        return null;
      }
      const fraction = (time - leaves) / (nextArrival - leaves);
      const lonLat =
        hasPosition(from) && hasPosition(to)
          ? ([
              lerp(from.longitude, to.longitude, fraction),
              lerp(from.latitude, to.latitude, fraction),
            ] as const)
          : undefined;
      return { from, to, state: 'between', fraction, ...(lonLat ? { lonLat } : {}) };
    }
  }
  return null;
}

function at(station: TimetableStation): ScheduledPosition {
  return {
    from: station,
    to: station,
    state: 'at',
    fraction: 0,
    ...(hasPosition(station) ? { lonLat: [station.longitude, station.latitude] as const } : {}),
  };
}

/** A station with both coordinates. */
export function hasPosition(
  station: TimetableStation,
): station is TimetableStation & { readonly longitude: number; readonly latitude: number } {
  return station.longitude !== undefined && station.latitude !== undefined;
}

/** A scheduled departure from a station. */
export interface Departure {
  readonly train: TimetableTrain;
  readonly station: TimetableStation;
  /** The train's last stop. */
  readonly destination: TimetableStation;
  /** Seconds after midnight of the asked date (a train that started the day before is brought onto it). */
  readonly time: number;
}

/**
 * The next `count` departures scheduled on `date` at or after `seconds` from any of `stationCodes`, earliest first
 * (ties by train number): trains starting that day, and trains that started the day before and leave after midnight.
 * A train's last stop is no departure.
 */
export function nextDepartures(
  timetable: TimetableArtifact,
  stationCodes: ReadonlySet<string>,
  date: string,
  seconds: number,
  count = 3,
): Departure[] {
  const stations = stationIndex(timetable);
  const yesterday = addDays(date, -1);
  const found: Departure[] = [];
  for (const train of timetable.trains) {
    const last = train.stops[train.stops.length - 1];
    const destination = last ? stations.get(last.station) : undefined;
    if (!destination) {
      continue;
    }
    let today: boolean | undefined;
    let before: boolean | undefined;
    for (const stop of train.stops.slice(0, -1)) {
      if (!stationCodes.has(stop.station) || stop.departure === undefined) {
        continue;
      }
      const station = stations.get(stop.station);
      if (!station) {
        continue;
      }
      if (
        stop.departure < DAY_SECONDS &&
        stop.departure >= seconds &&
        (today ??= runsOn(train, date))
      ) {
        found.push({ train, station, destination, time: stop.departure });
      }
      const carried = stop.departure - DAY_SECONDS;
      if (carried >= seconds && carried < DAY_SECONDS && (before ??= runsOn(train, yesterday))) {
        found.push({ train, station, destination, time: carried });
      }
    }
  }
  return found
    .sort((a, b) => a.time - b.time || a.train.number.localeCompare(b.train.number))
    .slice(0, count);
}

/** Station code → station. */
export function stationIndex(timetable: TimetableArtifact): Map<string, TimetableStation> {
  return new Map(timetable.stations.map((s) => [s.code, s]));
}

/** The codes of the stations in a place (by the place id the pipeline found). */
export function stationsOfPlace(timetable: TimetableArtifact, placeId: string): Set<string> {
  return new Set(timetable.stations.filter((s) => s.placeId === placeId).map((s) => s.code));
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

/** `HH:MM` of a time of day in seconds (a time past midnight wraps: 90,000 → 01:00). */
export function clockText(seconds: number): string {
  const s = ((Math.floor(seconds) % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * The date and the seconds after midnight of `instant` in `timeZone` (IANA), as the timetable counts them.
 */
export function zonedNow(instant: Date, timeZone: string): { date: string; seconds: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    seconds: Number(part('hour')) * 3600 + Number(part('minute')) * 60 + Number(part('second')),
  };
}

function dateValue(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

/** A departure with the calendar date it leaves on (the asked date, or a later day when that day has too few). */
export interface DatedDeparture extends Departure {
  /** `yyyy-MM-dd`. */
  readonly date: string;
}

/**
 * The next `count` departures from `date` at `seconds`; when that day has fewer (after its last train), the first
 * ones of the following days within the timetable's validity (`validTo`), each with its own date. Never past the
 * validity, so an empty list means the timetable has no more departures from these stations.
 */
export function nextDeparturesAcrossDays(
  timetable: TimetableArtifact,
  stationCodes: ReadonlySet<string>,
  date: string,
  seconds: number,
  count = 3,
  maxDays = 7,
): DatedDeparture[] {
  const found: DatedDeparture[] = [];
  let day = date;
  let from = seconds;
  for (let i = 0; i < maxDays && day <= timetable.validTo && found.length < count; i++) {
    for (const d of nextDepartures(timetable, stationCodes, day, from, count - found.length)) {
      found.push({ ...d, date: day });
    }
    day = addDays(day, 1);
    from = 0;
  }
  return found;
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
