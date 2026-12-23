/**
 * What a city's timetable says of one of its stops (ADR-0116): the lines that stop there, the next departures, a line's
 * day, the other poles of the same name near it. Scheduled, never live. Dates are `yyyy-MM-dd` and times seconds after
 * midnight, in the feed's time zone. A pole is asked about alone, so nothing is prepared for the others: finding its
 * calls is one pass over the trips' stops, kept for as long as the feed is.
 */
import { fold } from '../../../../core/i18n/text';
import type { TransitFeed, TransitLeftOut } from '../../../../interfaces/transit';
import { addDays, DAY_SECONDS } from '../../../../shared/timetable/timetable-days';
import { metresBetween } from '../../timetable/along-line';
import { hasLongGap, TimeKind, timeKindAt } from '../time-kinds';
import { destinationOf } from '../transit-map';
import { PreparedFeed, servicesOn, withinValidity } from '../transit-schedule';

/** How near, in a straight line, a stop of the same name counts as the same place: 97% of them have one within it. */
export const NEARBY_METRES = 300;

/** How many days ahead the next departures are looked for. */
export const BOARD_DAYS = 7;

/** The hour a line's day starts at, so that its last trips after midnight belong to the evening before. */
export const DAY_START_SECONDS = 3 * 3600;

/**
 * How far apart at most two departures can be for a line to run on through the hour its day is cut at. In the timetables
 * of December 2026 night lines leave at most an hour there, and nearly all others over four.
 */
export const NIGHT_GAP_SECONDS = 2 * 3600;

export interface StopDeparture {
  /** Index into the feed's `trips`. */
  readonly trip: number;
  /** The date the trip's run belongs to: before `date` for a trip past midnight. */
  readonly serviceDate: string;
  readonly date: string;
  /** Seconds after midnight of `date`. */
  readonly time: number;
  /** When the run starts, on the same count: negative on a day before. */
  readonly starts: number;
  readonly kind: TimeKind;
  readonly startsKind: TimeKind;
  /** One of the trip's times is probably wrong ({@link hasLongGap}), and it can be this one. */
  readonly doubtful: boolean;
  /** The line's {@link StopLine.key}. */
  readonly line: string;
  readonly destination: string;
}

/** A line that stops here. */
export interface StopLine {
  readonly key: string;
  readonly mode: string;
  readonly name: string;
  /** Where its trips go from here, the most frequent first; empty when none of the file's leaves from here. */
  readonly destinations: readonly string[];
  /** None leaves only because the file lacks the line's trips from here ({@link leftOutAt}): it does not end here. */
  readonly withoutTimes?: true;
}

/** The trips that call at a stop: their indexes, and which of the trip's stops it is. */
interface StopCalls {
  readonly trips: readonly number[];
  readonly at: readonly number[];
}

const callsCache = new WeakMap<PreparedFeed, Map<number, StopCalls>>();

/** Every departure from a stop. None at a trip's last stop; at a stop listed twice in a row, the later time. */
function departuresFrom(prepared: PreparedFeed, stop: number): StopCalls {
  let ofFeed = callsCache.get(prepared);
  if (!ofFeed) {
    ofFeed = new Map();
    callsCache.set(prepared, ofFeed);
  }
  let calls = ofFeed.get(stop);
  if (!calls) {
    // Trips of one pattern share their stops, so each pattern is read once.
    const byPattern = new Map<readonly number[], readonly number[]>();
    const trips: number[] = [];
    const at: number[] = [];
    prepared.feed.trips.forEach(({ stops }, trip) => {
      let places = byPattern.get(stops);
      if (!places) {
        places = stops.flatMap((s, i) =>
          s === stop && i < stops.length - 1 && stops[i + 1] !== stop ? [i] : [],
        );
        byPattern.set(stops, places);
      }
      for (const place of places) {
        trips.push(trip);
        at.push(place);
      }
    });
    calls = { trips, at };
    ofFeed.set(stop, calls);
  }
  return calls;
}

export function lineKey(mode: string, name: string): string {
  return `${mode}|${name}`;
}

function lineOf(feed: TransitFeed, trip: number): string {
  const { mode, name } = feed.routes[feed.trips[trip].route];
  return lineKey(mode, name);
}

const byName = new Intl.Collator(undefined, { numeric: true });

const linesCache = new WeakMap<TransitFeed, readonly (readonly StopLine[])[]>();

/** The lines that stop at each stop of the feed, in the order of their numbers; found once per feed. */
export function linesByStop(feed: TransitFeed): readonly (readonly StopLine[])[] {
  let lines = linesCache.get(feed);
  if (!lines) {
    lines = findLines(feed);
    linesCache.set(feed, lines);
  }
  return lines;
}

function findLines(feed: TransitFeed): readonly (readonly StopLine[])[] {
  const counts = feed.stops.map(() => new Map<string, Map<string, number>>());
  const patterns = new Map<string, { trip: number; trips: number }>();
  const ids = new Map<readonly number[], number>();
  feed.trips.forEach(({ route, headsign, stops }, trip) => {
    let id = ids.get(stops);
    if (id === undefined) {
      ids.set(stops, (id = ids.size));
    }
    const key = `${id}|${route}|${headsign ?? ''}`;
    const seen = patterns.get(key);
    if (seen) {
      seen.trips++;
    } else {
      patterns.set(key, { trip, trips: 1 });
    }
  });
  for (const { trip, trips } of patterns.values()) {
    const { stops } = feed.trips[trip];
    const line = lineOf(feed, trip);
    const destination = destinationOf(feed, trip);
    stops.forEach((stop, i) => {
      const lines = counts[stop];
      if (!lines) {
        return;
      }
      let destinations = lines.get(line);
      if (!destinations) {
        lines.set(line, (destinations = new Map()));
      }
      if (i < stops.length - 1 && stops[i + 1] !== stop) {
        destinations.set(destination, (destinations.get(destination) ?? 0) + trips);
      }
    });
  }
  const withoutTimes = feed.stops.map(() => new Set<string>());
  for (const { line, mode, stops } of feed.leftOut ?? []) {
    const key = lineKey(mode, line);
    for (const stop of stops) {
      const lines = counts[stop];
      if (lines && !lines.get(key)?.size) {
        lines.set(key, new Map());
        withoutTimes[stop].add(key);
      }
    }
  }
  return counts.map((lines, stop) =>
    [...lines]
      .map(([key, destinations]) => {
        const cut = key.indexOf('|');
        return {
          key,
          mode: key.slice(0, cut),
          name: key.slice(cut + 1),
          destinations: [...destinations]
            .sort((a, b) => b[1] - a[1] || byName.compare(a[0], b[0]))
            .map(([name]) => name),
          ...(withoutTimes[stop].has(key) ? { withoutTimes: true as const } : {}),
        };
      })
      .sort((a, b) => byName.compare(a.name, b.name) || byName.compare(a.mode, b.mode)),
  );
}

/**
 * The departures scheduled on `date` from `from` up to `until`, earliest first; only those of `line` when given. A time
 * past midnight belongs to the run of a day before, whose services are asked. Trips the feed lists twice (same line,
 * destination and time) are one departure; of the two, the one whose times are not in doubt.
 */
export function departuresOn(
  prepared: PreparedFeed,
  stop: number,
  date: string,
  from = 0,
  until = DAY_SECONDS,
  line: string | null = null,
): StopDeparture[] {
  const { feed } = prepared;
  const { trips, at } = departuresFrom(prepared, stop);
  const days: { date: string; flags: Uint8Array | null }[] = [];
  const found = new Map<string, StopDeparture>();
  trips.forEach((trip, k) => {
    const { start, offsets, service, timeKinds } = feed.trips[trip];
    const own = start + offsets[at[k]];
    const daysBefore = Math.floor(own / DAY_SECONDS);
    const time = own - daysBefore * DAY_SECONDS;
    if (time < from || time >= until) {
      return;
    }
    let day = days[daysBefore];
    if (!day) {
      const serviceDate = addDays(date, -daysBefore);
      const valid = withinValidity(feed, serviceDate);
      day = { date: serviceDate, flags: valid ? servicesOn(prepared, serviceDate) : null };
      days[daysBefore] = day;
    }
    if (day.flags?.[service] !== 1) {
      return;
    }
    const key = lineOf(feed, trip);
    if (line !== null && key !== line) {
      return;
    }
    const destination = destinationOf(feed, trip);
    const same = `${time}|${key}|${destination}`;
    const doubtful = hasLongGap(offsets);
    const seen = found.get(same);
    if (!seen || (seen.doubtful && !doubtful)) {
      found.set(same, {
        trip,
        serviceDate: day.date,
        date,
        time,
        starts: start - daysBefore * DAY_SECONDS,
        kind: timeKindAt(timeKinds, at[k]),
        startsKind: timeKindAt(timeKinds, 0),
        doubtful,
        line: key,
        destination,
      });
    }
  });
  return [...found.values()].sort(
    (a, b) =>
      a.time - b.time ||
      byName.compare(a.line, b.line) ||
      byName.compare(a.destination, b.destination),
  );
}

/**
 * The next `count` departures from `date` at `seconds`; when that day has fewer, the first ones of the days after it,
 * each with its own date. An empty list: none in {@link BOARD_DAYS} days.
 */
export function nextStopDepartures(
  prepared: PreparedFeed,
  stop: number,
  date: string,
  seconds: number,
  count: number,
  line: string | null = null,
): StopDeparture[] {
  const found: StopDeparture[] = [];
  for (let i = 0; i < BOARD_DAYS && found.length < count; i++) {
    const day = departuresOn(
      prepared,
      stop,
      addDays(date, i),
      i === 0 ? seconds : 0,
      DAY_SECONDS,
      line,
    );
    found.push(...day.slice(0, count - found.length));
  }
  return found;
}

/** A line's departures from one stop in the day from 03:00 that holds the time asked for. */
export interface LineDay {
  /** The date it starts on. */
  readonly date: string;
  readonly count: number;
  readonly first: StopDeparture;
  readonly last: StopDeparture;
  /** The line runs on through the hour the day starts at, so that `first` is not the first of the night. */
  readonly nightBefore: boolean;
  /** The same at its end: `last` is not the last. */
  readonly nightAfter: boolean;
}

/** Whether a line's departures go on through {@link DAY_START_SECONDS} of `date`, {@link NIGHT_GAP_SECONDS} apart at most. */
function runsThrough(prepared: PreparedFeed, stop: number, date: string, line: string): boolean {
  const near = departuresOn(
    prepared,
    stop,
    date,
    DAY_START_SECONDS - NIGHT_GAP_SECONDS,
    DAY_START_SECONDS + NIGHT_GAP_SECONDS,
    line,
  ).filter((d) => !d.doubtful);
  const after = near.findIndex((d) => d.time >= DAY_START_SECONDS);
  return after > 0 && near[after].time - near[after - 1].time <= NIGHT_GAP_SECONDS;
}

/** Null when the line has none that day. */
export function lineDay(
  prepared: PreparedFeed,
  stop: number,
  date: string,
  seconds: number,
  line: string,
): LineDay | null {
  const day = seconds < DAY_START_SECONDS ? addDays(date, -1) : date;
  const all = [
    ...departuresOn(prepared, stop, day, DAY_START_SECONDS, DAY_SECONDS, line),
    ...departuresOn(prepared, stop, addDays(day, 1), 0, DAY_START_SECONDS, line),
  ];
  return all.length > 0
    ? {
        date: day,
        count: all.length,
        first: all[0],
        last: all[all.length - 1],
        nightBefore: runsThrough(prepared, stop, day, line),
        nightAfter: runsThrough(prepared, stop, addDays(day, 1), line),
      }
    : null;
}

/** Another pole of the same name. */
export interface NearbyPole {
  /** Index into the feed's `stops`. */
  readonly stop: number;
  readonly metres: number;
}

/** The other stops of the feed with the same name (whatever its case and accents) near this one, the nearest first. */
export function nearbyPoles(feed: TransitFeed, stop: number): NearbyPole[] {
  const own = feed.stops[stop];
  const name = fold(own.name);
  return feed.stops
    .flatMap((other, i) => {
      if (i === stop || fold(other.name) !== name) {
        return [];
      }
      const metres = metresBetween(
        [own.longitude, own.latitude],
        [other.longitude, other.latitude],
      );
      return metres <= NEARBY_METRES ? [{ stop: i, metres }] : [];
    })
    .sort((a, b) => a.metres - b.metres || a.stop - b.stop);
}

/** The lines with trips from this stop that the file does not have. */
export function leftOutAt(feed: TransitFeed, stop: number): readonly TransitLeftOut[] {
  return (feed.leftOut ?? []).filter((l) => l.stops.includes(stop));
}

/** A stop of a feed whose files name their stops. */
export interface FoundStop {
  readonly feed: string;
  readonly city: string;
  readonly stop: number;
  readonly name: string;
}

/**
 * The stops whose name has every word of `query`, those that start with it first; at most `limit`, and how many there
 * are in all.
 */
export function findStops(
  feeds: readonly { readonly feed: TransitFeed; readonly name: string }[],
  query: string,
  limit: number,
): { readonly stops: readonly FoundStop[]; readonly total: number } {
  const asked = fold(query).trim();
  const words = asked.split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) {
    return { stops: [], total: 0 };
  }
  const found = feeds.flatMap(({ feed, name: city }) =>
    feed.stops.flatMap((s, stop) => {
      const name = fold(s.name);
      return s.id !== undefined && words.every((w) => name.includes(w))
        ? [{ feed: feed.id, city, stop, name: s.name, starts: name.startsWith(asked) }]
        : [];
    }),
  );
  found.sort(
    (a, b) =>
      Number(b.starts) - Number(a.starts) ||
      byName.compare(a.name, b.name) ||
      byName.compare(a.city, b.city) ||
      a.stop - b.stop,
  );
  return {
    stops: found.slice(0, limit).map(({ feed, city, stop, name }) => ({ feed, city, stop, name })),
    total: found.length,
  };
}

/** A stop as the link writes it: the feed's id and the feed's own id of the stop, which can have slashes too. */
export function stopRef(feed: string, stop: string): string {
  return `${feed}/${stop}`;
}

export function parseStopRef(
  text: string,
): { readonly feed: string; readonly stop: string } | null {
  const cut = text.indexOf('/');
  return cut > 0 && cut < text.length - 1
    ? { feed: text.slice(0, cut), stop: text.slice(cut + 1) }
    : null;
}
