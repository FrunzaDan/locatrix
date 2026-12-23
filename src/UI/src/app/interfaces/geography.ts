/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Geography/GeoModels.cs and the boundary files, checked against
 * the artifact JSON Schemas in `contract.ts` (ADR-0033). The level ids come from `GeoLevels` through the schema.
 */
import type { ArtifactCredits } from './catalog';
import type { GeoLevel } from './generated/artifacts';

export type { GeoLevel };

/**
 * A place as `entities.json` lists it. Its codes in other registers are in `geo/<CC>/codes.json` (`CountryInfo.codesPath`,
 * contract 5), which no page shows; a file of the contract before still has them in each place, unread.
 */
export interface GeoEntity {
  /** Canonical id: "RO", "RO121", "RO_1017" (ADR-0003). */
  readonly id: string;
  readonly countryCode: string;
  readonly level: GeoLevel;
  readonly name: string;
  readonly parentId?: string;
  readonly kind?: string;
  readonly urban?: boolean;
  /** Ids the place was published under before (ADR-0023); links naming them open the place. */
  readonly formerIds?: readonly string[];
  /** Coarser places that wholly contain the place besides its parent (a county: its region). */
  readonly memberOf?: readonly string[];
}

/**
 * `geo/<CC>/entities.json`. Published files carry the register's credits after the ids (ADR-0025 amendment of
 * 2026-12-04, contents type `geography`); older files have none.
 */
export interface GeographyArtifact extends Partial<ArtifactCredits> {
  /** The contract's version (ADR-0063): 5, or 4 in files the data source still reads. */
  readonly schemaVersion?: number;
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
  /** The contract's version (ADR-0063): 5, or 4 in files the data source still reads. */
  readonly schemaVersion?: number;
  readonly features: readonly BoundaryFeature[];
}

/** [minLon, minLat, maxLon, maxLat] */
export type Bounds = readonly [number, number, number, number];

/** Each place's bounding box at a tiled boundary level (`BoundaryTiles.boundsPath`). */
export interface BoundsArtifact {
  /** The contract's version (ADR-0063): 5, or 4 in files the data source still reads. */
  readonly schemaVersion?: number;
  readonly level: GeoLevel;
  readonly bounds: Readonly<Record<string, Bounds>>;
}

/** The catalog's entry of a country's `geo/<CC>/centres.json` (ADR-0105). */
export interface PlaceCentresFile {
  readonly path: string;
  /** The level whose places have a centre: the country's lowest with boundaries. */
  readonly level: GeoLevel;
  /** The sources the centres are computed from, named where a distance is shown. */
  readonly sourceIds: readonly string[];
}

/** Where people live in each place of the lowest level: what a distance between places is measured from (ADR-0105). */
export interface PlaceCentresArtifact {
  readonly schemaVersion: number;
  readonly version: string;
  readonly countryCode: string;
  readonly level: GeoLevel;
  /** Place id → [longitude, latitude]. */
  readonly centres: Readonly<Record<string, readonly [number, number]>>;
  readonly credits?: ArtifactCredits;
}
