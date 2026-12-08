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

/** One city's scheduled trips: stops and routes once, trips refer to them by index. */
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
  readonly trips: readonly TransitTrip[];
  readonly credits?: ArtifactCredits;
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
}

/** Runs on dates a calendar covers on its days (bit 0 Monday … bit 6 Sunday), plus `added`, minus `removed`. */
export interface TransitService {
  readonly calendars: readonly TimetableCalendar[];
  readonly added: readonly string[];
  readonly removed: readonly string[];
}

export interface TransitTrip {
  /** Index into `routes`. */
  readonly route: number;
  /** Index into `services`. */
  readonly service: number;
  readonly headsign?: string;
  /** Indexes into `stops`, in order. */
  readonly stops: readonly number[];
  /** One time per stop, seconds from midnight of the service date (departure; arrival at the last stop). */
  readonly times: readonly number[];
}
