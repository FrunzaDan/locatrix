/**
 * Reach by train (ADR-0113): the stations a traveller standing at a station can get to within some hours with the
 * published timetable's trains, changes included (`connection-scan.ts`). Scheduled, never live. Times are seconds after
 * midnight of the asked date, past 86,400 after the next midnight.
 */
import type { TimetableArtifact, TimetableStation } from '../../interfaces/timetable';
import {
  MIN_CHANGE_SECONDS,
  ridesOf,
  scanConnections,
  TrainRide,
  WayLabel,
} from './connection-scan';
import { DAY_SECONDS, stationIndex } from './timetable-days';

/** The classes shown: within one, two and three hours of the asked time, the wait for the first train included. */
export const REACH_HOURS = [1, 2, 3] as const;

/** A station that can be reached, by the way that arrives first (of those, the one with the fewest trains). */
export interface ReachedStation {
  readonly station: TimetableStation;
  readonly arrives: number;
  /** Seconds from the asked time to the arrival. */
  readonly takes: number;
  /** In {@link REACH_HOURS}: the first class it is in. */
  readonly hours: number;
  readonly rides: readonly TrainRide[];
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
  const ways = scanConnections(timetable, stations, {
    from: fromCode,
    date,
    start: seconds,
    end,
    minChange,
  });
  const reached: ReachedStation[] = [];
  for (const [code, labels] of ways) {
    // When leaving late does not count, each number of trains keeps one way: its earliest arrival.
    const best = labels
      .flat()
      .reduce((b: WayLabel, label) => (label.arrives < b.arrives ? label : b));
    const takes = best.arrives - seconds;
    reached.push({
      station: stations.get(code)!,
      arrives: best.arrives,
      takes,
      hours: REACH_HOURS.find((h) => takes <= h * 3600)!,
      rides: ridesOf(best, stations),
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
