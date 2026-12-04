/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Build/Checks.cs: `checks.json`, the two-source checks of the
 * build (ADR-0042). Findings, never values of a place: not ranked, not coloured better or worse. Checked against the
 * artifact JSON Schemas in `contract.ts` (ADR-0033).
 */
import type { ArtifactCredits } from './catalog';
import type { CheckTests } from './generated/artifacts';

export type { CheckTests };

export interface ChecksArtifact {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly findings: readonly CheckFinding[];
  readonly credits?: ArtifactCredits;
  /** Translations of the findings' texts: language → English → text (as the catalog's, ADR-0029). */
  readonly texts?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export interface CheckFinding {
  readonly id: string;
  readonly countryCode: string;
  readonly title: string;
  readonly description: string;
  readonly level: string;
  /** The official source. */
  readonly a: CheckSide;
  /** The second source (OpenStreetMap, another agency). */
  readonly b: CheckSide;
  readonly summary: CheckSummary;
  readonly tests: readonly CheckTestResult[];
}

/** One side: the indicator and the period compared (each side's latest, always shown). */
export interface CheckSide {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
  /** Further indicators of the same dataset added per place (OpenStreetMap's schools and kindergartens). */
  readonly plus?: readonly string[];
}

export interface CheckSummary {
  readonly totalA: number;
  readonly totalB: number;
  readonly placesWithBoth: number;
  readonly placesAgreeing: number;
  /** For information only; absent below 3 places. */
  readonly pearsonR?: number;
}

export interface CheckTestResult {
  readonly test: CheckTests;
  readonly count: number;
  readonly places: readonly CheckPlace[];
}

/** A place a test found, with each side's value (absent: no value on that side). */
export interface CheckPlace {
  readonly geoId: string;
  readonly a?: number;
  readonly b?: number;
}
