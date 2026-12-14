/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Build/Changelog.cs: `changelog.json`, every dataset and overlay
 * added, changed (a new version) or removed, build by build, newest first (ADR-0034, 2026-12-04 amendment). Checked
 * against the artifact JSON Schemas in `contract.ts` (ADR-0033).
 */
import type { ChangelogChanges, ChangelogKinds } from './generated/artifacts';

export type { ChangelogChanges, ChangelogKinds };

export interface ChangelogEntry {
  /** `yyyy-MM-dd`: the build's date; for a seeded entry the date of the version it names. */
  readonly date: string;
  readonly kind: ChangelogKinds;
  readonly id: string;
  readonly change: ChangelogChanges;
  readonly version: string;
  readonly previousVersion?: string;
  readonly observationCount?: number;
  readonly previousObservationCount?: number;
  readonly featureCount?: number;
  readonly previousFeatureCount?: number;
  /** Written when the file was first made: dated from the version, not from a record of when it was added. */
  readonly seeded?: boolean;
  /** The id the entry was written under before the dataset or overlay was renamed (ADR-0063); `id` is the current one. */
  readonly formerId?: string;
}

export interface Changelog {
  readonly schemaVersion: number;
  /** Newest first. */
  readonly entries: readonly ChangelogEntry[];
}
