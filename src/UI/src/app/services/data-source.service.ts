import { Observable } from 'rxjs';
import { BuildReport } from '../interfaces/build-report';
import { Catalog, OverlayCollection } from '../interfaces/catalog';
import { BoundaryCollection, GeoLevel, GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';

/**
 * Port for all platform data. Milestone 1 implementation: {@link StaticDataSource} (published JSON files).
 * Milestone 2 adds an API-backed implementation; components depend only on this abstraction.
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
