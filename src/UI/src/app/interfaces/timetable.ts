/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Timetables/TimetableModels.cs: `timetables/<CC>.json`
 * (ADR-0051), a country's scheduled passenger trains as the operators' timetables give them. Checked against the
 * artifact JSON Schema in `contract.ts` (ADR-0033). Scheduled, never live: no delay, no position of a real train.
 */
import type { ArtifactCredits } from './catalog';

export interface TimetableArtifact {
  readonly schemaVersion: number;
  /** `yyyyMMdd-<8 hex>`; unchanged content keeps its version. */
  readonly version: string;
  readonly countryCode: string;
  /** The timetable year ("2026-2027"). */
  readonly period: string;
  /** First and last day of validity, `yyyy-MM-dd`. */
  readonly validFrom: string;
  readonly validTo: string;
  /** The IANA time zone the times are in. */
  readonly timeZone: string;
  readonly operators: readonly TimetableOperator[];
  readonly stations: readonly TimetableStation[];
  readonly trains: readonly TimetableTrain[];
  readonly credits?: ArtifactCredits;
}

/** An operator whose timetable was read, with the source (licence) of its package. */
export interface TimetableOperator {
  readonly name: string;
  readonly sourceId: string;
  /** The timetable file read. */
  readonly url: string;
  readonly trains: number;
}

export interface TimetableStation {
  readonly code: string;
  readonly name: string;
  /** The municipality it lies in; absent without a position or abroad. */
  readonly placeId?: string;
  /** Absent when the positions source has none. */
  readonly longitude?: number;
  readonly latitude?: number;
  /** One of its stretches disagrees with the railway length: its position may be off. */
  readonly positionSuspect?: boolean;
}

export interface TimetableTrain {
  /** The operator's name. */
  readonly operator: string;
  readonly number: string;
  readonly category: string;
  readonly calendars: readonly TimetableCalendar[];
  /** Passenger stops in order; times in seconds from midnight of the train's first day (past a day after midnight). */
  readonly stops: readonly TimetableStop[];
  /**
   * The timed points it goes through where nobody boards, in order: the index of the stop before, the station's code, the
   * arrival and, only if it waits there, the departure. Absent when it has none.
   */
  readonly passes?: readonly TimetablePass[];
}

export type TimetablePass = readonly [
  stop: number,
  station: string,
  arrival: number,
  departure?: number,
];

/** Dates covered, `yyyy-MM-dd`, and the day pattern: bit 0 Monday … bit 6 Sunday. */
export interface TimetableCalendar {
  readonly from: string;
  readonly to: string;
  readonly days: number;
}

export interface TimetableStop {
  /** The station's code. */
  readonly station: string;
  /** Absent at the first stop. */
  readonly arrival?: number;
  /** Absent at the last stop. */
  readonly departure?: number;
}

/**
 * `timetables/<CC>.tracks.json`: the railway line between two consecutive stops of the timetable's trains, as mapped in
 * OpenStreetMap (ODbL). Made for one version of the timetable: with another, its legs may not be the trains' any more.
 */
export interface TimetableTracks {
  readonly schemaVersion: number;
  /** `yyyyMMdd-<8 hex>`; unchanged content keeps its version. */
  readonly version: string;
  readonly countryCode: string;
  /** The `version` of the timetable it was made for. */
  readonly timetable: string;
  readonly legs: readonly TimetableLeg[];
  readonly credits?: ArtifactCredits;
}

/** The track between two consecutive stops, stored one way (`from` before `to`) and used both ways. */
export interface TimetableLeg {
  /** Station codes. */
  readonly from: string;
  readonly to: string;
  /** The length of the railway between the two by the timetable, in whole metres. */
  readonly metres: number;
  /** [longitude, latitude] from `from` to `to`; its ends are the points of the track nearest the stations. */
  readonly line: readonly (readonly number[])[];
  /** The timed points on the way: the station's code and the metres from `from` along `line`. */
  readonly via?: readonly (readonly [station: string, metres: number])[];
  /** `<operator>|<number>` of the trains that take this way, when it is not the usual one between the two. */
  readonly trains?: readonly string[];
}
