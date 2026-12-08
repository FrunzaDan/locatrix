/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Search/SearchIndexModels.cs (ADR-0075): `search/<CC>/features.json`,
 * the named features of a country's point overlays, so God's Eye's search finds a station or a monument by name without
 * loading its layer. Checked against the artifact JSON Schemas in `contract.ts` (ADR-0033).
 */
import type { ArtifactCredits } from './catalog';

export interface SearchIndexArtifact {
  readonly schemaVersion: number;
  readonly version: string;
  readonly countryCode: string;
  /** Each indexed overlay with its named features. */
  readonly layers: readonly SearchIndexLayer[];
  readonly credits?: ArtifactCredits;
}

/** One overlay's named features. */
export interface SearchIndexLayer {
  /** The overlay's catalog id (`overlays=`). */
  readonly overlayId: string;
  /** The version of the overlay file the features were read from. */
  readonly overlayVersion: string;
  readonly features: readonly SearchIndexFeature[];
}

/** A named point of an overlay, as the overlay publishes it. */
export interface SearchIndexFeature {
  /** The feature's id (`feature=`). */
  readonly id: string;
  readonly name: string;
  /** [longitude, latitude], 5 decimals. */
  readonly position: readonly [number, number];
  /** The lowest-level place holding it, when its layer gives one. */
  readonly place?: string;
}
