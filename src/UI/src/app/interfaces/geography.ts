/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Geography/GeoModels.cs and the boundary files, checked against
 * the artifact JSON Schemas in `contract.ts` (ADR-0033). The level ids come from `GeoLevels` through the schema.
 */
import type { ArtifactCredits } from './catalog';
import type { GeoLevel } from './generated/artifacts';

export type { GeoLevel };

export interface GeoCodes {
  readonly siruta?: string;
  readonly nuts?: string;
  readonly lau?: string;
  readonly countyCode?: string;
  readonly ochaPcode?: string;
}

export interface GeoEntity {
  /** Canonical id: "RO", "RO121", "RO_1017" (ADR-0003). */
  readonly id: string;
  readonly countryCode: string;
  readonly level: GeoLevel;
  readonly name: string;
  readonly parentId?: string;
  readonly codes: GeoCodes;
  readonly kind?: string;
  readonly urban?: boolean;
  /** Ids the place was published under before (ADR-0023); links naming them open the place. */
  readonly formerIds?: readonly string[];
}

/**
 * `geo/<CC>/entities.json`. Published files carry the register's credits after the ids (ADR-0025 amendment of
 * 2026-12-04, contents type `geography`); older files have none.
 */
export interface GeographyArtifact extends Partial<ArtifactCredits> {
  readonly countryCode: string;
  readonly edition: string;
  readonly source: string;
  readonly entities: readonly GeoEntity[];
}

/** Minimal GeoJSON types for boundary artifacts (RFC 7946, EPSG:4326). */
export interface BoundaryFeature {
  readonly type: 'Feature';
  readonly id: string;
  readonly properties: { readonly id: string; readonly name: string };
  readonly geometry: { readonly type: 'Polygon' | 'MultiPolygon'; readonly coordinates: unknown };
}

/**
 * A boundary level's GeoJSON; published files carry the level's credits as RFC 7946 foreign members (ADR-0025
 * amendment, contents type `boundaries`); older files have none.
 */
export interface BoundaryCollection extends Partial<ArtifactCredits> {
  readonly type: 'FeatureCollection';
  readonly features: readonly BoundaryFeature[];
}

/** [minLon, minLat, maxLon, maxLat] */
export type Bounds = readonly [number, number, number, number];

/** Each place's bounding box at a tiled boundary level (`BoundaryTiles.boundsPath`). */
export interface BoundsArtifact {
  readonly level: GeoLevel;
  readonly bounds: Readonly<Record<string, Bounds>>;
}
