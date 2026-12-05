/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Representation/RepresentationModels.cs:
 * `representation/<CC>.json` (ADR-0048), the members of a country's chamber of deputies per legislature and
 * constituency, as the chamber publishes them. Checked against the artifact JSON Schema in `contract.ts` (ADR-0033).
 * Nothing about a person beyond name and party: no birth date or age, address, photo, CV; no score or rank.
 */
import type { ArtifactCredits } from './catalog';

export interface RepresentationArtifact {
  readonly schemaVersion: number;
  /** `yyyyMMdd-<8 hex>`; unchanged content keeps its version. */
  readonly version: string;
  readonly countryCode: string;
  /** The date the chamber's pages were read, `yyyy-MM-dd`. */
  readonly readOn: string;
  /** Newest first. */
  readonly legislatures: readonly Legislature[];
  readonly credits?: ArtifactCredits;
}

export interface Legislature {
  /** The year of the election that formed it ("2024"). */
  readonly id: string;
  readonly chamber: string;
  readonly start: string;
  /** Absent for the sitting legislature. */
  readonly end?: string;
  readonly constituencies: readonly Constituency[];
}

export interface Constituency {
  readonly number: number;
  readonly name: string;
  /** The county's place id; absent for a constituency that is no place of the geography (the diaspora). */
  readonly placeId?: string;
  readonly members: readonly RepresentationMember[];
}

export interface RepresentationMember {
  readonly name: string;
  readonly partyAtElection: string;
  /** Absent when it is the party the member was elected for. */
  readonly partyNow?: string;
  readonly group?: string;
  /** The member's official page on the chamber's site. */
  readonly url: string;
  readonly counters?: MemberCounters;
}

/** The chamber's official counters; a counter the page does not state is absent. */
export interface MemberCounters {
  readonly speeches?: number;
  readonly billsInitiated?: number;
  readonly billsPromulgated?: number;
  readonly questions?: number;
  readonly motions?: number;
}
