/** Mirrors src/API/LocatrixApi/Locatrix.Domain/Geography/GeoModels.cs. */
export type GeoLevel = 'country' | 'nuts1' | 'nuts2' | 'nuts3' | 'lau' | 'locality';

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
}

export interface GeographyArtifact {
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

export interface BoundaryCollection {
  readonly type: 'FeatureCollection';
  readonly features: readonly BoundaryFeature[];
}
