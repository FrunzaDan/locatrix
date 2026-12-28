/**
 * Scheduled city transit (ADR-0074): which trips of a city's GTFS feed the timetable has under way at a date and time,
 * and where it puts each one: at a stop when the time is a stop's, else between the two consecutive stops around the
 * time, on the route published with the timetable (ADR-0111) or, without one, on the straight line between them, by
 * linear interpolation of their scheduled times. Scheduled, never live: nothing
 * here knows about delays, and nothing is guessed (the pipeline leaves stops without a position out).
 *
 * Dates are `yyyy-MM-dd` in the feed's time zone; times seconds after midnight of a trip's service date, past 86,400 for
 * a trip running after midnight. The clock can tick every frame, so a feed is prepared once when it loads (each trip's
 * span, and an index of the trips under way in each quarter of an hour); a tick only looks up the quarter it is in.
 */
import type { TransitFeed, TransitService } from '../../../interfaces/transit';
import { bearingBetween } from '../timetable/bearing';
import { addDays, DAY_SECONDS, weekdayIndex } from '../timetable/timetable-clock';
import { placeOnWay } from './transit-ways';

/** The width of a slot of the index of trips under way, in seconds. */
export const SLOT_SECONDS = 900;

/** A feed made ready for ticks: its trips' spans and the trips under way in each slot. */
export interface PreparedFeed {
  readonly feed: TransitFeed;
  /** Whether any of its trips has a published route to run along. */
  readonly hasWays: boolean;
  /** First and last scheduled time of each trip (a trip with fewer than two stops never runs: start > end). */
  readonly starts: Float64Array;
  readonly ends: Float64Array;
  /** The trips whose span meets slot `s`: `slotTrips[slotStart[s] … slotStart[s + 1] - 1]`. */
  readonly slotStart: Int32Array;
  readonly slotTrips: Int32Array;
  /** Services running on a date, by date (a few dates kept: today and yesterday while the clock plays). */
  readonly runningServices: Map<string, Uint8Array>;
}

/** Whether a service runs on `date`: a calendar covers it on its weekday, or it is added; never when it is removed. */
export function serviceRuns(service: TransitService, date: string): boolean {
  if (service.removed.includes(date)) {
    return false;
  }
  if (service.added.includes(date)) {
    return true;
  }
  const bit = 1 << weekdayIndex(date);
  return service.calendars.some((c) => c.from <= date && date <= c.to && (c.days & bit) !== 0);
}

/** Indexes a feed's trips by the slots of time they are under way in (once, when the feed loads). */
export function prepareFeed(feed: TransitFeed): PreparedFeed {
  const n = feed.trips.length;
  const starts = new Float64Array(n);
  const ends = new Float64Array(n);
  let lastSlot = -1;
  for (let i = 0; i < n; i++) {
    const { start, offsets } = feed.trips[i];
    if (offsets.length < 2) {
      starts[i] = 1;
      ends[i] = 0;
      continue;
    }
    starts[i] = start;
    ends[i] = start + offsets[offsets.length - 1];
    lastSlot = Math.max(lastSlot, Math.floor(ends[i] / SLOT_SECONDS));
  }
  const slots = lastSlot + 1;
  const slotStart = new Int32Array(slots + 1);
  for (let i = 0; i < n; i++) {
    if (starts[i] <= ends[i]) {
      for (let s = slotOf(starts[i]); s <= slotOf(ends[i]); s++) {
        slotStart[s + 1]++;
      }
    }
  }
  for (let s = 0; s < slots; s++) {
    slotStart[s + 1] += slotStart[s];
  }
  const fill = slotStart.slice(0, slots);
  const slotTrips = new Int32Array(slots > 0 ? slotStart[slots] : 0);
  for (let i = 0; i < n; i++) {
    if (starts[i] <= ends[i]) {
      for (let s = slotOf(starts[i]); s <= slotOf(ends[i]); s++) {
        slotTrips[fill[s]++] = i;
      }
    }
  }
  const hasWays = feed.trips.some((trip) => trip.way !== undefined);
  return { feed, hasWays, starts, ends, slotStart, slotTrips, runningServices: new Map() };
}

function slotOf(time: number): number {
  return Math.floor(Math.max(time, 0) / SLOT_SECONDS);
}

/**
 * 1 for each service of the feed that runs on `date`; computed once per date. None outside the feed's validity: a feed can
 * have calendars that go on for decades after the days it is published for.
 */
export function servicesOn(prepared: PreparedFeed, date: string): Uint8Array {
  let flags = prepared.runningServices.get(date);
  if (!flags) {
    if (prepared.runningServices.size >= 4) {
      prepared.runningServices.clear();
    }
    const services = prepared.feed.services;
    flags = new Uint8Array(services.length);
    const valid = withinValidity(prepared.feed, date);
    for (let i = 0; valid && i < services.length; i++) {
      flags[i] = serviceRuns(services[i], date) ? 1 : 0;
    }
    prepared.runningServices.set(date, flags);
  }
  return flags;
}

/** A trip the timetable has under way, and where it puts it. */
export interface RunningTrip {
  /** Index into the feed's `trips`. */
  readonly trip: number;
  /** The date the trip runs on (the day before the asked date for a trip past midnight). */
  readonly serviceDate: string;
  /** Seconds after midnight of `serviceDate`. */
  readonly time: number;
  /** Index (into the trip's `stops`) of the stop it is at, or of the one it left. */
  readonly from: number;
  /** Index of the next stop; equal to `from` at a stop. */
  readonly to: number;
  /** Share of the way from `from` to `to` by the scheduled times (0 at a stop). */
  readonly fraction: number;
  readonly longitude: number;
  readonly latitude: number;
  /** The way it is going, whole degrees clockwise from north: along its route, else to the next stop; null at a stop. */
  readonly bearing: number | null;
}

/**
 * The trips scheduled to be under way at `seconds` on `date` (between their first and last time, both included): those
 * whose service runs that day, and those of the day before still running past midnight. In the feed's trip order.
 */
export function runningTrips(prepared: PreparedFeed, date: string, seconds: number): RunningTrip[] {
  const running: RunningTrip[] = [];
  collect(prepared, date, seconds, running);
  collect(prepared, addDays(date, -1), seconds + DAY_SECONDS, running);
  return running;
}

/** The run of one trip that started on `serviceDate`, as {@link runningTrips} has it; null when it is not under way. */
export function runningTrip(
  prepared: PreparedFeed,
  trip: number,
  serviceDate: string,
  date: string,
  seconds: number,
): RunningTrip | null {
  const service = prepared.feed.trips[trip]?.service;
  const days = [date, addDays(date, -1)].indexOf(serviceDate);
  if (service === undefined || days < 0 || servicesOn(prepared, serviceDate)[service] !== 1) {
    return null;
  }
  const time = seconds + days * DAY_SECONDS;
  const at = tripPosition(prepared.feed, trip, time);
  return at && { trip, serviceDate, time, ...at };
}

function collect(
  prepared: PreparedFeed,
  serviceDate: string,
  time: number,
  out: RunningTrip[],
): void {
  const slot = Math.floor(time / SLOT_SECONDS);
  if (slot < 0 || slot + 1 >= prepared.slotStart.length) {
    return;
  }
  const { starts, ends, slotTrips, feed } = prepared;
  let flags: Uint8Array | null = null;
  for (let k = prepared.slotStart[slot]; k < prepared.slotStart[slot + 1]; k++) {
    const i = slotTrips[k];
    if (starts[i] > time || time > ends[i]) {
      continue;
    }
    flags ??= servicesOn(prepared, serviceDate);
    if (flags[feed.trips[i].service] !== 1) {
      continue;
    }
    const at = tripPosition(prepared.feed, i, time);
    if (at) {
      out.push({ trip: i, serviceDate, time, ...at });
    }
  }
}

/**
 * Where the timetable puts trip `trip` at `time`: at the stop whose time it is, else between the stop it left and the
 * next one, on its route or else the straight line, at the share of the scheduled time spent. A trip with a route is on
 * it at a stop too (the pole stands beside the street), so it never jumps. Null outside its span.
 */
export function tripPosition(
  feed: TransitFeed,
  trip: number,
  time: number,
): Pick<RunningTrip, 'from' | 'to' | 'fraction' | 'longitude' | 'latitude' | 'bearing'> | null {
  const { start, offsets, stops, way } = feed.trips[trip];
  const last = offsets.length - 1;
  if (last < 1 || time < start || time > start + offsets[last]) {
    return null;
  }
  // The last stop whose time is not after `time`.
  let lo = 0;
  let hi = last;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (start + offsets[mid] <= time) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const a = feed.stops[stops[lo]];
  if (!a) {
    return null;
  }
  const left = start + offsets[lo];
  if (left === time || lo === last) {
    const [longitude, latitude] = way ? placeOnWay(way, lo, 0).lonLat : [a.longitude, a.latitude];
    return { from: lo, to: lo, fraction: 0, longitude, latitude, bearing: null };
  }
  const b = feed.stops[stops[lo + 1]];
  if (!b) {
    return null;
  }
  const fraction = (time - left) / (start + offsets[lo + 1] - left);
  if (way) {
    const { lonLat, bearing } = placeOnWay(way, lo, fraction);
    return { from: lo, to: lo + 1, fraction, longitude: lonLat[0], latitude: lonLat[1], bearing };
  }
  return {
    from: lo,
    to: lo + 1,
    fraction,
    longitude: a.longitude + (b.longitude - a.longitude) * fraction,
    latitude: a.latitude + (b.latitude - a.latitude) * fraction,
    bearing: bearingBetween(a.longitude, a.latitude, b.longitude, b.latitude),
  };
}

/** Whether `date` is within the feed's validity. */
export function withinValidity(
  feed: { validFrom: string; validTo: string },
  date: string,
): boolean {
  return feed.validFrom <= date && date <= feed.validTo;
}
