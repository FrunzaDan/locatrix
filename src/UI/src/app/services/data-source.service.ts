import { Observable, throwError } from 'rxjs';
import { BuildReport } from '../interfaces/build-report';
import { Catalog, OverlayCollection } from '../interfaces/catalog';
import { Changelog } from '../interfaces/changelog';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
} from '../interfaces/geography';
import {
  ObservationPart,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../interfaces/observations';
import { PlaceArtifact } from '../interfaces/place';

/**
 * Port for all platform data. Milestone 1 implementation: {@link StaticDataSource} (published JSON files).
 * Milestone 2 adds an API-backed implementation; components depend only on this abstraction.
 */
export abstract class LocatrixDataSource {
  abstract catalog(): Observable<Catalog>;
  abstract geography(countryCode: string): Observable<GeographyArtifact>;
  abstract boundaries(countryCode: string, level: GeoLevel): Observable<BoundaryCollection>;
  /** Each place's bounding box at a level published as vector tiles (ADR-0016 amendment). */
  abstract boundaryBounds(countryCode: string, level: GeoLevel): Observable<BoundsArtifact>;
  /** All of a dataset's observations (a dataset published per year is joined). */
  abstract observations(datasetId: string): Observable<ObservationsArtifact>;
  /**
   * The observations file as published: the rows, or for a dataset published per year its manifest (ADR-0009,
   * 2026-12-03 amendment). A source that never splits returns the rows.
   */
  observationsFile(datasetId: string): Observable<ObservationsArtifact | ObservationsManifest> {
    return this.observations(datasetId);
  }
  /** One year's file of a dataset published per year. Called again for a year already read: cache it if fetching costs. */
  observationPart(
    manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    return throwError(() => new Error(`${manifest.datasetId}: no file for ${part.year}`));
  }
  /**
   * One place's file (ADR-0037), when the catalog lists place files for its country and level
   * (`CountryInfo.places`). Callers check that first and otherwise read the datasets; the default has none.
   */
  place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return throwError(() => new Error(`${countryCode}: no place file for ${level} ${placeId}`));
  }
  abstract overlay(overlayId: string): Observable<OverlayCollection>;
  abstract buildReport(): Observable<BuildReport>;
  /** What changed in the published data, newest first (ADR-0034 amendment); an error where none is published. */
  abstract changelog(): Observable<Changelog>;
  /** Absolute URL for downloading a published artifact as-is. */
  abstract artifactUrl(relativePath: string): string;
}
