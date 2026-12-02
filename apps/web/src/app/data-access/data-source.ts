import { Observable } from 'rxjs';
import { BuildReport } from '../domain/models/build-report';
import { Catalog, OverlayCollection } from '../domain/models/catalog';
import { BoundaryCollection, GeoLevel, GeographyArtifact } from '../domain/models/geography';
import { ObservationsArtifact } from '../domain/models/observations';

/**
 * Port for all platform data. Milestone 1 implementation: {@link StaticDataSource} (published JSON files).
 * Milestone 2 adds an API-backed implementation; features depend only on this abstraction.
 */
export abstract class LocatrixDataSource {
  abstract catalog(): Observable<Catalog>;
  abstract geography(countryCode: string): Observable<GeographyArtifact>;
  abstract boundaries(countryCode: string, level: GeoLevel): Observable<BoundaryCollection>;
  abstract observations(datasetId: string): Observable<ObservationsArtifact>;
  abstract overlay(overlayId: string): Observable<OverlayCollection>;
  abstract buildReport(): Observable<BuildReport>;
  /** Absolute URL for downloading a published artifact as-is. */
  abstract artifactUrl(relativePath: string): string;
}
