/**
 * The connection scan behind the reach by train (ADR-0113) and the trips between two stations (ADR-0115): every ride of
 * the published timetable between two consecutive stops, in the order they leave, taken once if a traveller who started
 * at one station can be on that train. Only trains: no walking between stations, no road. Scheduled, never live. Times
 * are seconds after midnight of the asked date: below 0 the day before, past 86,400 after the next midnight.
 */
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableTrain,
} from '../../interfaces/timetable';
import { addDays, DAY_SECONDS, runsOn } from './timetable-days';

/**
 * An assumption, not a published figure: the least time between getting off one train and leaving with the next. The same
 * as `RailTrips.MinChangeSeconds` in the pipeline (ADR-0114): change both together.
 */
export const MIN_CHANGE_SECONDS = 5 * 60;

/** One train of a way, from where the traveller gets on to where they get off. */
export interface TrainRide {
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

/** A way to get to a station: when it leaves the start, when it arrives, and its last train. */
export interface WayLabel {
  /** When the first train leaves; the scan's `start` for every way when it does not count (`leaveLate` off). */
  readonly leaves: number;
  readonly arrives: number;
  readonly run: Run;
  /** The stops of `run` where the traveller gets on and off. */
  readonly boarded: number;
  readonly left: number;
  /** The way to where they get on; null at the start. */
  readonly before: WayLabel | null;
}

/** A train on one of its runs, with the ways a traveller can be on it. */
interface Run {
  readonly train: TimetableTrain;
  readonly serviceDate: string;
  /** Added to the train's own times to count from the asked date's midnight. */
  readonly shift: number;
  /** By the number of trains taken, this one included, less one. */
  readonly on: (Boarding | undefined)[];
}

interface Boarding {
  readonly leaves: number;
  readonly stop: number;
  readonly before: WayLabel | null;
}

/** A run from one of its stops to the next. */
interface Connection {
  readonly run: Run;
  readonly stop: number;
  readonly departs: number;
  readonly arrives: number;
}

export interface ScanOptions {
  readonly from: string;
  readonly date: string;
  /** Rides that leave before `start` or arrive after `end` are not looked at. */
  readonly start: number;
  readonly end: number;
  readonly minChange: number;
  /** Leaving later is better too: the ways of the whole time looked at, not only the first to arrive. */
  readonly leaveLate?: boolean;
  /** Only the ways to this station matter: the others are dropped as soon as they cannot help. */
  readonly to?: string;
}

/**
 * By the number of trains less one, the ways to one station worth taking: no other leaves as late, arrives as early and
 * has as few trains. Earliest arrival first, so within one number of trains the latest departure is the last.
 */
export type WayLabels = readonly (readonly WayLabel[])[];

/** The ways to every station that can be reached from `from`, by station code. */
export function scanConnections(
  timetable: TimetableArtifact,
  stations: ReadonlyMap<string, TimetableStation>,
  { from, date, start, end, minChange, leaveLate = false, to }: ScanOptions,
): ReadonlyMap<string, WayLabels> {
  const found = new Map<string, WayLabel[][]>();
  for (const { run, stop, departs, arrives } of connections(
    timetable,
    stations,
    date,
    start,
    end,
  )) {
    const at = run.train.stops[stop].station;
    if (at === from) {
      board(run, 0, { leaves: leaveLate ? departs : start, stop, before: null });
    } else {
      found.get(at)?.forEach((ways, n) => {
        const before = lastBy(ways, departs - minChange);
        if (before) {
          board(run, n + 1, { leaves: before.leaves, stop, before });
        }
      });
    }
    const next = run.train.stops[stop + 1].station;
    if (run.on.length === 0 || next === from) {
      continue;
    }
    run.on.forEach((boarding, n) => {
      if (
        !boarding ||
        leavesBy(found.get(next), n, arrives) >= boarding.leaves ||
        (to !== undefined && leavesBy(found.get(to), n, arrives) >= boarding.leaves)
      ) {
        return;
      }
      const { leaves, before } = boarding;
      const label = { leaves, arrives, run, boarded: boarding.stop, left: stop + 1, before };
      let ways = found.get(next);
      if (!ways) {
        found.set(next, (ways = []));
      }
      while (ways.length <= n) {
        ways.push([]);
      }
      insert(ways[n], label);
    });
  }
  return found;
}

/** The trains of a way, first to last. */
export function ridesOf(
  way: WayLabel,
  stations: ReadonlyMap<string, TimetableStation>,
): TrainRide[] {
  const rides: TrainRide[] = [];
  for (let label: WayLabel | null = way; label; label = label.before) {
    const { run, boarded, left, arrives } = label;
    const stops = run.train.stops;
    rides.unshift({
      train: run.train,
      serviceDate: run.serviceDate,
      from: stations.get(stops[boarded].station)!,
      to: stations.get(stops[left].station)!,
      fromStop: boarded,
      toStop: left,
      departs: stops[boarded].departure! + run.shift,
      arrives,
    });
  }
  return rides;
}

/** Gets on a run with `n` trains before it, unless a way with as few trains that leaves as late is on it already. */
function board(run: Run, n: number, boarding: Boarding): void {
  for (let i = 0; i <= n; i++) {
    if ((run.on[i]?.leaves ?? -Infinity) >= boarding.leaves) {
      return;
    }
  }
  run.on[n] = boarding;
  for (let i = n + 1; i < run.on.length; i++) {
    if ((run.on[i]?.leaves ?? Infinity) <= boarding.leaves) {
      run.on[i] = undefined;
    }
  }
}

/** The latest departure among the ways with at most `n` trains before the last that arrive by `time`. */
function leavesBy(ways: WayLabels | undefined, n: number, time: number): number {
  let latest = -Infinity;
  for (let i = 0; i <= n && ways && i < ways.length; i++) {
    latest = Math.max(latest, lastBy(ways[i], time)?.leaves ?? -Infinity);
  }
  return latest;
}

/** The last of the ways, sorted by arrival, that arrives by `time`: the one that leaves the latest. */
function lastBy(ways: readonly WayLabel[], time: number): WayLabel | undefined {
  let i = ways.length - 1;
  while (i >= 0 && ways[i].arrives > time) {
    i--;
  }
  return ways[i];
}

/** Puts a way in its place by arrival, without those it is as good as: they arrive no earlier and leave no later. */
function insert(ways: WayLabel[], way: WayLabel): void {
  let at = ways.length;
  while (at > 0 && ways[at - 1].arrives >= way.arrives) {
    at--;
  }
  let end = at;
  while (end < ways.length && ways[end].leaves <= way.leaves) {
    end++;
  }
  ways.splice(at, end - at, way);
}

/**
 * The rides from a stop to the next that leave at or after `start` and arrive by `end`, in the order they leave. A train
 * may have started on an earlier day, or start after the next midnight.
 */
function connections(
  timetable: TimetableArtifact,
  stations: ReadonlyMap<string, TimetableStation>,
  date: string,
  start: number,
  end: number,
): Connection[] {
  const dates = new Map<number, string>();
  const dateBefore = (days: number): string => {
    let day = dates.get(days);
    if (day === undefined) {
      dates.set(days, (day = addDays(date, -days)));
    }
    return day;
  };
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
      const serviceDate = dateBefore(daysBefore);
      if (first + shift > end || !runsOn(train, serviceDate)) {
        continue;
      }
      const run: Run = { train, serviceDate, shift, on: [] };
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
