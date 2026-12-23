/**
 * The scheduled calls of trains at stations (ADR-0051, ADR-0113): a station's next departures and arrivals from a date
 * and time on. Scheduled, never live. Dates are `yyyy-MM-dd` and times seconds after midnight, in the timetable's zone.
 */
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableStop,
  TimetableTrain,
} from '../../interfaces/timetable';
import { addDays, DAY_SECONDS, runsOn, stationIndex } from './timetable-days';

/** A train calling at a station on one of its runs. */
export interface StationCall {
  readonly train: TimetableTrain;
  /** The date the run started: the day before the call's for a train that has passed midnight. */
  readonly serviceDate: string;
  /** Which of the train's stops this is. */
  readonly stop: number;
  readonly station: TimetableStation;
  /** The train's first stop. */
  readonly origin: TimetableStation;
  /** The train's last stop. */
  readonly destination: TimetableStation;
  /** Seconds after midnight of the call's own date. */
  readonly time: number;
}

/** A scheduled departure from a station (a train's last stop is none). */
export type Departure = StationCall;

/** A call with the calendar date it is on (the asked date, or a later one when that day has too few). */
export interface DatedCall extends StationCall {
  readonly date: string;
}
export type DatedDeparture = DatedCall;

/** Which of a stop's two times counts: when the train arrives, or when it leaves. */
export type CallKind = 'arrival' | 'departure';

/**
 * Every call of one kind scheduled on `date` at or after `seconds` at any of `stationCodes`, earliest first (ties by
 * train number). A stop's time past midnight belongs to the run that started the day before, so that run is asked for.
 */
function callsOn(
  timetable: TimetableArtifact,
  stationCodes: ReadonlySet<string>,
  date: string,
  seconds: number,
  kind: CallKind,
): StationCall[] {
  const stations = stationIndex(timetable);
  const found: StationCall[] = [];
  for (const train of timetable.trains) {
    // Whether the train started its run 0, 1, … days before `date`.
    const runs: (boolean | undefined)[] = [];
    train.stops.forEach((stop, i) => {
      const own = stop[kind];
      if (own === undefined || !stationCodes.has(stop.station) || !isCall(train, i, kind)) {
        return;
      }
      const daysBefore = Math.floor(own / DAY_SECONDS);
      const time = own - daysBefore * DAY_SECONDS;
      const serviceDate = addDays(date, -daysBefore);
      if (time < seconds || !(runs[daysBefore] ??= runsOn(train, serviceDate))) {
        return;
      }
      const station = stations.get(stop.station);
      const origin = stations.get(train.stops[0].station);
      const destination = stations.get(train.stops[train.stops.length - 1].station);
      if (station && origin && destination) {
        found.push({ train, serviceDate, stop: i, station, origin, destination, time });
      }
    });
  }
  return found.sort((a, b) => a.time - b.time || a.train.number.localeCompare(b.train.number));
}

/** Nobody leaves with a train at its last stop, nor arrives with it at its first. */
function isCall(train: TimetableTrain, stop: number, kind: CallKind): boolean {
  return kind === 'departure' ? stop < train.stops.length - 1 : stop > 0;
}

/** The next `count` departures on `date` at or after `seconds` from any of `stationCodes`, earliest first. */
export function nextDepartures(
  timetable: TimetableArtifact,
  stationCodes: ReadonlySet<string>,
  date: string,
  seconds: number,
  count = 3,
): Departure[] {
  return callsOn(timetable, stationCodes, date, seconds, 'departure').slice(0, count);
}

/**
 * The next `count` calls from `date` at `seconds`; when that day has fewer, the first ones of the following days within
 * the timetable's validity (`validTo`), each with its own date. So an empty list means the timetable has none left in
 * `maxDays` days.
 */
export function nextCalls(
  timetable: TimetableArtifact,
  stationCodes: ReadonlySet<string>,
  date: string,
  seconds: number,
  kind: CallKind,
  count = 3,
  maxDays = 7,
): DatedCall[] {
  const found: DatedCall[] = [];
  let day = date;
  let from = seconds;
  for (let i = 0; i < maxDays && day <= timetable.validTo && found.length < count; i++) {
    const calls = callsOn(timetable, stationCodes, day, from, kind);
    found.push(...calls.slice(0, count - found.length).map((c) => ({ ...c, date: day })));
    day = addDays(day, 1);
    from = 0;
  }
  return found;
}

/** {@link nextCalls} for departures. */
export function nextDeparturesAcrossDays(
  timetable: TimetableArtifact,
  stationCodes: ReadonlySet<string>,
  date: string,
  seconds: number,
  count = 3,
  maxDays = 7,
): DatedDeparture[] {
  return nextCalls(timetable, stationCodes, date, seconds, 'departure', count, maxDays);
}

/** The stops the train still makes after this call, in order. */
export function stopsAfter({ train, stop }: StationCall): readonly TimetableStop[] {
  return train.stops.slice(stop + 1);
}
