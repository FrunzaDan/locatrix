/**
 * A station's day by the published timetable (ADR-0115): its first and last departure, how many there are and the
 * longest time without one. Scheduled, never live. Dates are `yyyy-MM-dd`, times seconds after midnight of the day's
 * date, past 86,400 after the next midnight.
 */
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableTrain,
} from '../../interfaces/timetable';
import { addDays, DAY_SECONDS, runsOn, stationIndex } from './timetable-days';

/** The hour a station's day starts and ends: the last train after midnight belongs to the evening before. */
export const DAY_START_HOUR = 3;
export const DAY_START = DAY_START_HOUR * 3600;

/** The date the day under way started on: before {@link DAY_START_HOUR} it is still the day before's. */
export function dayUnderWay(date: string, seconds: number): string {
  return seconds < DAY_START ? addDays(date, -1) : date;
}

export interface DayDeparture {
  readonly train: TimetableTrain;
  /** The date the train's run started. */
  readonly serviceDate: string;
  readonly destination: TimetableStation;
  readonly time: number;
}

export interface StationDay {
  readonly date: string;
  /** Null when no train leaves in the day. */
  readonly first: DayDeparture | null;
  readonly last: DayDeparture | null;
  /** Every train number counts, also two of one train that leaves under both. */
  readonly departures: number;
  /** Some leave at the same time for the same next stop and arrive there together. */
  readonly doubled: boolean;
  /** Between two departures of the day, the first of the longest; null with fewer than two. */
  readonly gap: { readonly from: number; readonly to: number } | null;
  /** When none leaves: the next day with a departure, null when the timetable has none left. */
  readonly nextDate: string | null;
  /** Trains that start after the timetable's last day, or before its first, are not known. */
  readonly outsideValidity: boolean;
}

/** What `stationCode` has between {@link DAY_START_HOUR} on `date` and the same hour of the next day. */
export function stationDay(
  timetable: TimetableArtifact,
  stationCode: string,
  date: string,
): StationDay {
  const calls = departuresOf(timetable, stationCode);
  const found = calls
    .filter((c) => runsOn(c.train, addDays(date, -c.daysBefore)))
    .sort((a, b) => a.time - b.time || a.train.number.localeCompare(b.train.number));
  let gap: { from: number; to: number } | null = null;
  let doubled = false;
  for (let i = 1; i < found.length; i++) {
    const [from, to] = [found[i - 1].time, found[i].time];
    if (!gap || to - from > gap.to - gap.from) {
      gap = { from, to };
    }
    doubled ||= found.some((c, j) => j < i && c.time === to && c.next === found[i].next);
  }
  const departure = (call: StationCallTime): DayDeparture => ({
    train: call.train,
    serviceDate: addDays(date, -call.daysBefore),
    destination: call.destination,
    time: call.time,
  });
  return {
    date,
    first: found.length > 0 ? departure(found[0]) : null,
    last: found.length > 0 ? departure(found[found.length - 1]) : null,
    departures: found.length,
    doubled,
    gap,
    nextDate: found.length > 0 ? null : nextDate(calls, date, timetable.validTo),
    outsideValidity: date <= timetable.validFrom || date >= timetable.validTo,
  };
}

/** A train's departure from the station, at the time it has in the station's day. */
interface StationCallTime {
  readonly train: TimetableTrain;
  readonly destination: TimetableStation;
  readonly time: number;
  /** How many days before the station's day the train started its run. */
  readonly daysBefore: number;
  /** The next stop and when it is there, the same for two numbers of one train. */
  readonly next: string;
}

/** Every departure of any day; nobody leaves with a train at its last stop. */
function departuresOf(timetable: TimetableArtifact, code: string): StationCallTime[] {
  const stations = stationIndex(timetable);
  const calls: StationCallTime[] = [];
  for (const train of timetable.trains) {
    const destination = stations.get(train.stops[train.stops.length - 1]?.station ?? '');
    train.stops.slice(0, -1).forEach(({ station, departure }, i) => {
      if (station !== code || departure === undefined || !destination) {
        return;
      }
      const daysBefore = Math.floor((departure - DAY_START) / DAY_SECONDS);
      const after = train.stops[i + 1];
      calls.push({
        train,
        destination,
        time: departure - daysBefore * DAY_SECONDS,
        daysBefore,
        next: `${after.station}|${(after.arrival ?? 0) - departure}`,
      });
    });
  }
  return calls;
}

function nextDate(calls: readonly StationCallTime[], date: string, validTo: string): string | null {
  for (let day = addDays(date, 1); day <= validTo; day = addDays(day, 1)) {
    if (calls.some((c) => runsOn(c.train, addDays(day, -c.daysBefore)))) {
      return day;
    }
  }
  return null;
}
