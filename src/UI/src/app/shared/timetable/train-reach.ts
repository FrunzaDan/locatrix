/**
 * Reach by train (ADR-0113): the stations a traveller standing at a station can get to within some hours with the
 * published timetable's trains, changes included. A connection scan: every ride between two consecutive stops, in the
 * order they leave, is taken once if the traveller can be on that train. Only trains: no walking between stations, no
 * road. Scheduled, never live. Times are seconds after midnight of the asked date, past 86,400 after the next midnight.
 */
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableTrain,
} from '../../interfaces/timetable';
import { addDays, DAY_SECONDS, runsOn, stationIndex } from './timetable-days';

/** An assumption, not a published figure: the least time between getting off one train and leaving with the next. */
export const MIN_CHANGE_SECONDS = 5 * 60;

/** The classes shown: within one, two and three hours of the asked time, the wait for the first train included. */
export const REACH_HOURS = [1, 2, 3] as const;

/** One train of a way, from where the traveller gets on to where they get off. */
export interface ReachRide {
  readonly train: TimetableTrain;
  /** The date the train's run started. */
  readonly serviceDate: string;
  readonly from: TimetableStation;
  readonly to: TimetableStation;
  /** Which of the train's stops the two are. */
  readonly fromStop: number;
  readonly toStop: number;
  readonly departs: number;
  readonly arrives: number;
}

/** A station that can be reached, by the way that arrives first (of those, the one with the fewest trains). */
export interface ReachedStation {
  readonly station: TimetableStation;
  readonly arrives: number;
  /** Seconds from the asked time to the arrival. */
  readonly takes: number;
  /** In {@link REACH_HOURS}: the first class it is in. */
  readonly hours: number;
  readonly rides: readonly ReachRide[];
}

export interface TrainReach {
  readonly from: TimetableStation;
  readonly date: string;
  readonly seconds: number;
  /** Without the start, earliest arrival first. */
  readonly reached: readonly ReachedStation[];
  /** The hours looked at run past the timetable's last day: trains that start after it are not in it. */
  readonly pastValidity: boolean;
}

/** A train on one of its runs, with the traveller's place on it once they can board. */
interface Run {
  readonly train: TimetableTrain;
  readonly serviceDate: string;
  /** Added to the train's own times to count from the asked date's midnight. */
  readonly shift: number;
  /** The fewest trains taken to be on this one, itself included; 0 = cannot be on it. */
  trains: number;
  boarded: number;
}

/** A run from one of its stops to the next. */
interface Connection {
  readonly run: Run;
  readonly stop: number;
  readonly departs: number;
  readonly arrives: number;
}

/** How a station is reached with a given number of trains: the last train, where it was boarded and left. */
interface Label {
  readonly arrives: number;
  readonly run: Run;
  readonly boarded: number;
  readonly left: number;
}

/** The stations reached from `fromCode` leaving at `seconds` on `date` or later; null for an unknown station. */
export function trainReach(
  timetable: TimetableArtifact,
  fromCode: string,
  date: string,
  seconds: number,
  minChange = MIN_CHANGE_SECONDS,
): TrainReach | null {
  const stations = stationIndex(timetable);
  const from = stations.get(fromCode);
  if (!from) {
    return null;
  }
  const end = seconds + REACH_HOURS[REACH_HOURS.length - 1] * 3600;
  // labels[n]: the earliest arrivals with n + 1 trains, only where that is earlier than with fewer.
  const labels: Map<string, Label>[] = [];
  for (const { run, stop, departs, arrives } of connections(timetable, date, seconds, end)) {
    const stops = run.train.stops;
    const trains = fewestTrainsTo(stops[stop].station, departs);
    if (trains !== null && (run.trains === 0 || trains + 1 < run.trains)) {
      run.trains = trains + 1;
      run.boarded = stop;
    }
    const to = stops[stop + 1].station;
    if (run.trains === 0 || to === fromCode || !isEarlier(to, arrives, run.trains)) {
      continue;
    }
    (labels[run.trains - 1] ??= new Map()).set(to, {
      arrives,
      run,
      boarded: run.boarded,
      left: stop + 1,
    });
  }

  /** The fewest trains to stand at a station in time for a departure (0 at the start); null when not in time. */
  function fewestTrainsTo(code: string, departs: number): number | null {
    if (code === fromCode) {
      return 0;
    }
    const at = labels.findIndex((l) => (l.get(code)?.arrives ?? Infinity) + minChange <= departs);
    return at < 0 ? null : at + 1;
  }

  function isEarlier(code: string, arrives: number, trains: number): boolean {
    return labels.slice(0, trains).every((l) => arrives < (l.get(code)?.arrives ?? Infinity));
  }

  function ridesTo(code: string, trains: number): ReachRide[] {
    const rides: ReachRide[] = [];
    for (let n = trains, to = code; n > 0; n--) {
      const { run, boarded, left, arrives } = labels[n - 1].get(to)!;
      const stop = run.train.stops[boarded];
      rides.unshift({
        train: run.train,
        serviceDate: run.serviceDate,
        from: stations.get(stop.station)!,
        to: stations.get(to)!,
        fromStop: boarded,
        toStop: left,
        departs: stop.departure! + run.shift,
        arrives,
      });
      to = stop.station;
    }
    return rides;
  }

  const reached: ReachedStation[] = [];
  for (const code of new Set(labels.flatMap((l) => [...l.keys()]))) {
    const station = stations.get(code)!;
    const best = labels.reduce(
      (b, l, i) =>
        (l.get(code)?.arrives ?? Infinity) < b.arrives
          ? { arrives: l.get(code)!.arrives, trains: i + 1 }
          : b,
      { arrives: Infinity, trains: 0 },
    );
    const takes = best.arrives - seconds;
    reached.push({
      station,
      arrives: best.arrives,
      takes,
      hours: REACH_HOURS.find((h) => takes <= h * 3600)!,
      rides: ridesTo(code, best.trains),
    });
  }
  reached.sort((a, b) => a.arrives - b.arrives || a.station.name.localeCompare(b.station.name));
  return {
    from,
    date,
    seconds,
    reached,
    pastValidity: end >= DAY_SECONDS && date >= timetable.validTo,
  };
}

/**
 * The rides from a stop to the next that leave at or after `start` and arrive by `end`, in the order they leave. A train
 * may have started on an earlier day, or start after the next midnight.
 */
function connections(
  timetable: TimetableArtifact,
  date: string,
  start: number,
  end: number,
): Connection[] {
  const stations = stationIndex(timetable);
  const found: Connection[] = [];
  for (const train of timetable.trains) {
    const stops = train.stops;
    const first = stops[0]?.departure ?? 0;
    const last = stops[stops.length - 1]?.arrival ?? 0;
    for (
      let daysBefore = Math.floor((first - end) / DAY_SECONDS);
      daysBefore * DAY_SECONDS <= last - start;
      daysBefore++
    ) {
      const shift = -daysBefore * DAY_SECONDS;
      if (first + shift > end || !runsOn(train, addDays(date, -daysBefore))) {
        continue;
      }
      const run: Run = {
        train,
        serviceDate: addDays(date, -daysBefore),
        shift,
        trains: 0,
        boarded: 0,
      };
      for (let stop = 0; stop + 1 < stops.length; stop++) {
        const departs = (stops[stop].departure ?? Infinity) + shift;
        const arrives = (stops[stop + 1].arrival ?? Infinity) + shift;
        if (arrives > end) {
          break;
        }
        if (
          departs >= start &&
          stations.has(stops[stop].station) &&
          stations.has(stops[stop + 1].station)
        ) {
          found.push({ run, stop, departs, arrives });
        }
      }
    }
  }
  // The sort is stable: a train's own rides keep their order.
  return found.sort((a, b) => a.departs - b.departs);
}
