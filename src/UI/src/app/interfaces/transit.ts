/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Transit/TransitModels.cs (ADR-0074): `transit/<CC>/index.json`
 * and one `transit/<CC>/<feed>.json` per city, the scheduled trips of the operators' static GTFS feeds. Checked against
 * the artifact JSON Schemas in `contract.ts` (ADR-0033). Scheduled, never live: no delay, no position of a real vehicle.
 */
import type { ArtifactCredits } from './catalog';
import type { TimetableCalendar } from './timetable';

export interface TransitIndexArtifact {
  readonly schemaVersion: number;
  readonly version: string;
  readonly countryCode: string;
  /** The IANA time zone the feeds' times are in. */
  readonly timeZone: string;
  readonly feeds: readonly TransitFeedEntry[];
  readonly credits?: ArtifactCredits;
}

/** One city's feed in the index: its file, extent and validity. */
export interface TransitFeedEntry {
  /** The feed's source registry id ("gtfs-ro-timisoara"). */
  readonly id: string;
  /** The city and operator as shown ("Timișoara · STPT"). */
  readonly name: string;
  readonly sourceId: string;
  /** The feed's file, relative to the data root. */
  readonly path: string;
  /** [west, south, east, north] of its stops. */
  readonly bbox: readonly number[];
  readonly validFrom: string;
  readonly validTo: string;
  readonly stops: number;
  readonly trips: number;
  /** "bus", "tram", "trolleybus", … sorted. */
  readonly modes: readonly string[];
}

/**
 * One city's scheduled trips as published (contract version 5): stops, routes and what trips share once, all referred to
 * by index. The app reads it as a {@link TransitFeed} (`core/data/transit-feed.ts`).
 */
export interface TransitFeedArtifact {
  readonly schemaVersion: number;
  readonly version: string;
  readonly id: string;
  readonly name: string;
  readonly sourceId: string;
  readonly timeZone: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly routes: readonly TransitRoute[];
  readonly stops: readonly TransitStop[];
  readonly services: readonly TransitService[];
  readonly patterns: readonly TransitPattern[];
  /** The seconds from each stop to the next: one number fewer than the stops of the patterns it is used with. */
  readonly profiles: readonly (readonly number[])[];
  /** `[pattern, profile, service, start]`: three indexes and the time at the first stop. */
  readonly trips: readonly (readonly [number, number, number, number])[];
  /**
   * The lines patterns run along (ADR-0111), from the feed's own `shapes.txt`: whole hundred-thousandths of a degree,
   * the first point's longitude and latitude, then each next one's difference from the point before.
   */
  readonly shapes?: readonly (readonly number[])[];
  /**
   * Where a trip's times come from (ADR-0116), each case once: one letter per stop, `g` given by the feed, `a` given but
   * marked approximate by the feed, `i` interpolated by the pipeline. Absent when every time is given.
   */
  readonly timeKinds?: readonly string[];
  /** With `timeKinds`, one index into it per profile. */
  readonly profileTimeKinds?: readonly number[];
  /** Lines with trips the feed plans and the file does not have; absent when there are none. */
  readonly leftOut?: readonly TransitLeftOut[];
  readonly credits?: ArtifactCredits;
}

/** Trips of a line that the file does not have (ADR-0116). */
export interface TransitLeftOut {
  /** The line's name; it may have no other trip in the file. */
  readonly line: string;
  readonly mode: string;
  /** The feed only says how often they run; or their published times are missing or cannot be right. */
  readonly reason: 'headway' | 'times';
  readonly trips: number;
  /** Indexes into `stops`: where they leave from, and every stop only such trips serve. */
  readonly stops: readonly number[];
}

/** What trips share: their route, headsign, stops and way. */
export interface TransitPattern {
  /** Index into `routes`. */
  readonly route: number;
  readonly headsign?: string;
  /** Indexes into `stops`, in order. */
  readonly stops: readonly number[];
  /** Index into `shapes`; absent when the feed gives no line that fits. */
  readonly shape?: number;
  /** With `shape`, one per stop: the first stop's metres from the line's start, then the metres to each next stop. */
  readonly along?: readonly number[];
}

type FeedHead = Omit<
  TransitFeedArtifact,
  'patterns' | 'profiles' | 'trips' | 'shapes' | 'timeKinds' | 'profileTimeKinds'
>;

/** The same file in the contract before (version 4): each trip with its own stops and times. */
export interface PreviousTransitFeedArtifact extends FeedHead {
  readonly trips: readonly {
    readonly route: number;
    readonly service: number;
    readonly headsign?: string;
    readonly stops: readonly number[];
    readonly times: readonly number[];
  }[];
}

/** One city's scheduled trips as the app uses them, read from a file of either contract. */
export interface TransitFeed extends FeedHead {
  readonly trips: readonly TransitTrip[];
}

export interface TransitRoute {
  /** The short name the public knows ("33"), else the long name. */
  readonly name: string;
  /** "bus", "tram", "trolleybus", "metro", "rail", "ferry", "cable" or "other". */
  readonly mode: string;
  /** `#RRGGBB`, when the feed gives one. */
  readonly color?: string;
}

export interface TransitStop {
  readonly name: string;
  readonly longitude: number;
  readonly latitude: number;
  /** The feed's own id, which a link names. Absent in older files, which do not say either which times are approximate. */
  readonly id?: string;
  /** The feed's platform ("2"), when it gives one. */
  readonly platform?: string;
}

/** Runs on dates a calendar covers on its days (bit 0 Monday … bit 6 Sunday), plus `added`, minus `removed`. */
export interface TransitService {
  readonly calendars: readonly TimetableCalendar[];
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

/** One trip of the app's {@link TransitFeed}. Trips that share their stops or their times share the arrays. */
export interface TransitTrip {
  /** Index into `routes`. */
  readonly route: number;
  /** Index into `services`. */
  readonly service: number;
  readonly headsign?: string;
  /** Indexes into `stops`, in order. */
  readonly stops: readonly number[];
  /** The time at the first stop, seconds from midnight of the service date. */
  readonly start: number;
  /** One per stop: seconds after `start` (0 at the first; the departure, at the last stop the arrival). */
  readonly offsets: readonly number[];
  /** One letter per stop, as the file's `timeKinds`; absent when the feed gives every time (or the file is older). */
  readonly timeKinds?: string;
  /** The route published with the timetable; absent when there is none: the way between the stops is not known. */
  readonly way?: TransitWay;
}

/** A line through the streets (or on the rails) and where a pattern's stops lie on it; shared by its trips. */
export interface TransitWay {
  /** [longitude, latitude] of each point; one array for every way on the line. */
  readonly points: readonly (readonly [number, number])[];
  /** One per stop: metres from the line's start, never decreasing. */
  readonly along: readonly number[];
}
