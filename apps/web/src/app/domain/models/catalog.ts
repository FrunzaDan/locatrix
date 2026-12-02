/**
 * Published artifact contract, schema version 1 (docs/architecture/architecture.md §6).
 * Mirrors platform/src/Locatrix.Domain/Catalog/CatalogModels.cs.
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
}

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
