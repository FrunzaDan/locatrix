/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Timetables/TimetableStopModels.cs: `timetable-stops/<CC>.json`,
 * which places of every level hold a stop of the published rail timetable or city transit feeds. Checked against the
 * artifact JSON Schema in `contract.ts` (ADR-0033).
 */
import type { ArtifactCredits } from './catalog';

export interface TimetableStopsArtifact {
  readonly schemaVersion: number;
  /** `yyyyMMdd-<8 hex>`; unchanged content keeps its version. */
  readonly version: string;
  readonly countryCode: string;
  /** The version of the rail timetable read; absent when none is published. */
  readonly timetable?: string;
  /** The version of the city transit index read; absent when none is published. */
  readonly transit?: string;
  /** Every level with a stop, the lowest first. */
  readonly levels: readonly TimetableStopLevel[];
  readonly credits: ArtifactCredits;
}

/** One level's places with a stop, sorted by id; a place not listed has none. */
export interface TimetableStopLevel {
  readonly level: string;
  readonly places: readonly TimetableStopPlace[];
}

/** A place with at least one stop: how many rail stations and city transit stops lie in it. */
export interface TimetableStopPlace {
  readonly id: string;
  readonly rail: number;
  readonly transit: number;
}
