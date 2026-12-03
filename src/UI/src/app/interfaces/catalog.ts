/**
 * Published artifact contract, schema version 1 (ARCHITECTURE_AND_DESIGN.md §6).
 * Mirrors src/API/LocatrixApi/Locatrix.Domain/Catalog/CatalogModels.cs.
 */
import { GeoLevel } from './geography';

export type CommercialUse = 'allowed' | 'not-allowed' | 'unconfirmed';
export type DatasetStatus = 'published' | 'partial' | 'stale' | 'failed';
export type TemporalResolution = 'annual' | 'quarterly' | 'monthly' | 'snapshot';
export type Aggregation = 'sum' | 'none';

export interface Catalog {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly countries: readonly CountryInfo[];
  readonly sources: readonly SourceInfo[];
  readonly datasets: readonly DatasetInfo[];
  /** Map overlays (ADR-0013); absent in catalogs built before they existed. */
  readonly overlays?: readonly OverlayInfo[];
}

export interface CountryInfo {
  readonly code: string;
  readonly name: string;
  readonly geographyEdition: string;
  readonly levels: readonly GeoLevelInfo[];
  readonly entitiesPath: string;
  /** Level id → relative path of the boundary GeoJSON. */
  readonly boundaries: Readonly<Partial<Record<GeoLevel, string>>>;
  /** Level id → id of the source the boundaries come from (absent in catalogs built before it existed). */
  readonly boundarySources?: Readonly<Partial<Record<GeoLevel, string>>>;
  /** [minLon, minLat, maxLon, maxLat] */
  readonly bbox: readonly [number, number, number, number] | null;
  /**
   * Level id → vector tiles of that level's boundaries (ADR-0016, 2026-12-02 amendment). A level without an entry, and
   * catalogs built before the field existed, are drawn from the GeoJSON in `boundaries`.
   */
  readonly boundaryTiles?: Readonly<Partial<Record<GeoLevel, BoundaryTiles>>>;
}

/**
 * A PMTiles archive of one boundary level: one MVT layer `layer` with a feature per place carrying `id` (the canonical
 * id) and `name`, plus a file with each place's bounding box (`BoundsArtifact`).
 */
export interface BoundaryTiles {
  readonly path: string;
  readonly layer: string;
  readonly minZoom: number;
  readonly maxZoom: number;
  readonly boundsPath: string;
}

export interface GeoLevelInfo {
  readonly id: GeoLevel;
  readonly name: string;
  readonly hasBoundaries: boolean;
}

export interface Licence {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly commercialUse: CommercialUse;
}

export interface SourceInfo {
  readonly id: string;
  readonly name: string;
  readonly publisher: string;
  readonly url: string;
  readonly licence: Licence;
  readonly attribution: string;
}

export interface IndicatorDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly unit: string;
  readonly aggregation: Aggregation;
  readonly decimals: number;
  /** Levels whose values were computed by Locatrix rather than published by the source. */
  readonly derivedLevels: readonly GeoLevel[];
  /** Set when Locatrix computes the indicator from other datasets: the formula in plain words. */
  readonly formula?: string;
  /** Which side of the national value is better; absent when neither is (ADR-0015). Rates and shares only. */
  readonly direction?: IndicatorDirection;
}

export type IndicatorDirection = 'higher-is-better' | 'lower-is-better';

export interface Provenance {
  readonly sourceUrls: readonly string[];
  readonly retrievedAt: string;
  readonly sourceUpdatedAt: string | null;
  readonly geographyEdition: string;
  readonly notes: readonly string[];
}

export interface DatasetInfo {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly tags: readonly string[];
  readonly sourceIds: readonly string[];
  readonly countryCode: string;
  readonly geoLevels: readonly GeoLevel[];
  readonly temporalResolution: TemporalResolution;
  readonly updateFrequency: string;
  readonly periods: readonly string[];
  readonly indicators: readonly IndicatorDefinition[];
  readonly entityCount: number;
  readonly observationCount: number;
  readonly status: DatasetStatus;
  readonly version: string;
  readonly observationsPath: string;
  readonly provenance: Provenance;
  /** Status flags the source attaches to some values, in the source's words (ADR-0009 amendment); absent when none. */
  readonly flags?: readonly ObservationFlag[];
  /**
   * The dataset's own licence when a share-alike source requires one (ODbL for OpenStreetMap data, ADR-0018);
   * absent when each source's licence applies.
   */
  readonly licence?: Licence;
}

/** A source status flag ("p" = "provisional"), listed once per code used by the dataset's observations. */
export interface ObservationFlag {
  readonly code: string;
  /** The source's label; absent when the source did not describe the code (reported in the build report). */
  readonly label?: string;
  /** How many published observations carry the code. */
  readonly count: number;
  /**
   * True when the source's code list says the code marks a break in the time series (Eurostat "b"); trend charts
   * draw the break (ADR-0009, 2026-12-03 amendment). Absent otherwise.
   */
  readonly seriesBreak?: boolean;
  /**
   * True when the code marks "none recorded where the source's coverage is incomplete" (no pharmacy mapped in
   * OpenStreetMap): the value is kept, but left out of colour classes and ranks and drawn hatched (ADR-0027).
   */
  readonly coverageGap?: boolean;
}

export type OverlayGeometry = 'point' | 'polygon';
export type OverlayPropertyKind = 'text' | 'number' | 'date' | 'url';

/** A map layer of points or polygons that are not values of a place (stations, earthquakes, protected areas). */
export interface OverlayInfo {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly countryCode: string;
  readonly geometry: OverlayGeometry;
  readonly sourceIds: readonly string[];
  /** What the features describe in time, in words ("2025", "1973–2026", "as of 2025-02-06"). */
  readonly period: string;
  readonly featureCount: number;
  readonly status: DatasetStatus;
  readonly version: string;
  readonly path: string;
  /** Properties shown to users, in display order. Every feature also has `id` and `name`. */
  readonly properties: readonly OverlayProperty[];
  readonly style: OverlayStyle;
  readonly provenance: Provenance;
  /** Vector tiles of the features (ADR-0016): when present the map draws them instead of the GeoJSON file. */
  readonly tiles?: OverlayTiles;
  /** The layer's own licence when a share-alike source requires one (ADR-0018). */
  readonly licence?: Licence;
}

/** A PMTiles archive with one MVT layer; its features carry `id`, `name` and the properties that have a value. */
export interface OverlayTiles {
  readonly path: string;
  readonly layer: string;
  readonly minZoom: number;
  readonly maxZoom: number;
}

export interface OverlayProperty {
  readonly id: string;
  readonly name: string;
  readonly kind: OverlayPropertyKind;
  readonly unit?: string;
  readonly decimals?: number;
  /** How good or bad a number is against a cited reference (named in the overlay notes), in ascending order. */
  readonly bands?: readonly ValueBand[];
  /** Properties about one thing (one pollutant); a card leaves a group out when none of them has a value. */
  readonly group?: string;
}

export type BandRating = 'good' | 'fair' | 'poor';

/** Values up to and including `upTo` (above the previous band's bound); the last band has no `upTo`. */
export interface ValueBand {
  readonly upTo?: number;
  readonly rating: BandRating;
  readonly label: string;
}

export interface OverlayStyle {
  /** Category property that sets the colour, with its categories in legend order. */
  readonly colorBy?: string;
  readonly categories?: readonly {
    readonly value: string;
    readonly label: string;
    /**
     * 1 (least) to 3 (most severe), when a cited source ranks the categories (IGSU's flood depths): drawn on the
     * "worse" ramp with a warning icon instead of categorical colours (ADR-0015, ADR-0017).
     */
    readonly severity?: number;
  }[];
  /** Numeric property that sets the point size, over `sizeDomain` [min, max]. */
  readonly sizeBy?: string;
  readonly sizeDomain?: readonly [number, number];
  /** Numeric properties the reader may colour the features by instead of the categories. */
  readonly measures?: readonly string[];
  /**
   * The categories are classes from least to most (population density), neither better nor worse: drawn light → dark
   * on one neutral hue, as a solid layer without outlines (ADR-0022).
   */
  readonly ordered?: boolean;
}

export type OverlayValue = string | number | null;

export interface OverlayFeature {
  readonly type: 'Feature';
  readonly id: string;
  readonly properties: { readonly id: string; readonly name: string } & Readonly<
    Record<string, OverlayValue>
  >;
  readonly geometry: {
    readonly type: 'Point' | 'Polygon' | 'MultiPolygon';
    readonly coordinates: unknown;
  };
}

export interface OverlayCollection {
  readonly type: 'FeatureCollection';
  readonly features: readonly OverlayFeature[];
}

/** Identifies one indicator of one dataset across the UI. */
export interface IndicatorRef {
  readonly datasetId: string;
  readonly indicatorId: string;
}

export function indicatorKey(ref: IndicatorRef): string {
  return `${ref.datasetId}/${ref.indicatorId}`;
}

export function parseIndicatorKey(key: string): IndicatorRef | null {
  const [datasetId, indicatorId] = key.split('/');
  return datasetId && indicatorId ? { datasetId, indicatorId } : null;
}
