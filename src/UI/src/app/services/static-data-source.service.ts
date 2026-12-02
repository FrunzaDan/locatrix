import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, shareReplay, switchMap, throwError } from 'rxjs';
import { APP_CONFIG } from '../constants/app-config.constants';
import { BuildReport } from '../interfaces/build-report';
import { Catalog, OverlayCollection } from '../interfaces/catalog';
import { BoundaryCollection, GeoLevel, GeographyArtifact } from '../interfaces/geography';
import { ObservationsArtifact } from '../interfaces/observations';
import { LocatrixDataSource } from './data-source.service';

const SUPPORTED_SCHEMA_VERSION = 1;

/** Reads the static artifacts produced by the .NET pipeline (ADR-0001, ADR-0009). Responses are cached per URL. */
@Injectable()
export class StaticDataSource extends LocatrixDataSource {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');
  private readonly cache = new Map<string, Observable<unknown>>();

  catalog(): Observable<Catalog> {
    return this.get<Catalog>('catalog.json').pipe(
      map((catalog) => {
        if (catalog.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
          throw new Error(`Unsupported catalog schema version ${catalog.schemaVersion}`);
        }
        return catalog;
      }),
    );
  }

  geography(countryCode: string): Observable<GeographyArtifact> {
    return this.country(countryCode).pipe(
      switchMap((c) => this.get<GeographyArtifact>(c.entitiesPath)),
    );
  }

  boundaries(countryCode: string, level: GeoLevel): Observable<BoundaryCollection> {
    return this.country(countryCode).pipe(
      switchMap((c) => {
        const path = c.boundaries[level];
        return path
          ? this.get<BoundaryCollection>(path)
          : throwError(() => new Error(`No ${level} boundaries published for ${countryCode}`));
      }),
    );
  }

  observations(datasetId: string): Observable<ObservationsArtifact> {
    return this.catalog().pipe(
      switchMap((catalog) => {
        const dataset = catalog.datasets.find((d) => d.id === datasetId);
        return dataset
          ? this.get<ObservationsArtifact>(dataset.observationsPath)
          : throwError(() => new Error(`Unknown dataset ${datasetId}`));
      }),
    );
  }

  overlay(overlayId: string): Observable<OverlayCollection> {
    return this.catalog().pipe(
      switchMap((catalog) => {
        const overlay = catalog.overlays?.find((o) => o.id === overlayId);
        return overlay
          ? this.get<OverlayCollection>(overlay.path)
          : throwError(() => new Error(`Unknown overlay ${overlayId}`));
      }),
    );
  }

  buildReport(): Observable<BuildReport> {
    return this.get<BuildReport>('build-report.json');
  }

  artifactUrl(relativePath: string): string {
    return `${this.baseUrl}/${relativePath}`;
  }

  private country(countryCode: string) {
    return this.catalog().pipe(
      map((catalog) => {
        const country = catalog.countries.find((c) => c.code === countryCode);
        if (!country) {
          throw new Error(`Country ${countryCode} is not in the catalog`);
        }
        return country;
      }),
    );
  }

  private get<T>(relativePath: string): Observable<T> {
    const url = this.artifactUrl(relativePath);
    let cached = this.cache.get(url) as Observable<T> | undefined;
    if (!cached) {
      cached = this.http.get<T>(url).pipe(
        // A failed request must not stay cached: evict it so a later subscription retries.
        catchError((error: unknown) => {
          this.cache.delete(url);
          return throwError(() => error);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(url, cached);
    }
    return cached;
  }
}
