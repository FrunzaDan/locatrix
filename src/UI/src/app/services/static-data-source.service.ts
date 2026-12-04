import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  catchError,
  forkJoin,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  throwError,
} from 'rxjs';
import { APP_CONFIG } from '../constants/app-config.constants';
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
import { localiseCatalog } from '../utils/catalog-text';
import { appLanguage } from '../utils/locale';
import { isManifest, joinParts } from '../utils/observation-parts';
import { LocatrixDataSource } from './data-source.service';

const SUPPORTED_SCHEMA_VERSION = 1;

/** Reads the static artifacts produced by the .NET pipeline (ADR-0001, ADR-0009). Responses are cached per URL. */
@Injectable()
export class StaticDataSource extends LocatrixDataSource {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');
  private readonly cache = new Map<string, Observable<unknown>>();
  /** The catalog in the build's language, once per downloaded catalog. */
  private readonly localised = new WeakMap<Catalog, Catalog>();

  /** The catalog with its texts in the build's language (ADR-0029); English where it has no translation. */
  catalog(): Observable<Catalog> {
    return this.get<Catalog>('catalog.json').pipe(
      map((catalog) => {
        if (catalog.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
          throw new Error(`Unsupported catalog schema version ${catalog.schemaVersion}`);
        }
        let localised = this.localised.get(catalog);
        if (!localised) {
          localised = localiseCatalog(catalog, appLanguage());
          this.localised.set(catalog, localised);
        }
        return localised;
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

  boundaryBounds(countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    return this.country(countryCode).pipe(
      switchMap((c) => {
        const path = c.boundaryTiles?.[level]?.boundsPath;
        return path
          ? this.get<BoundsArtifact>(path)
          : throwError(() => new Error(`No ${level} bounds published for ${countryCode}`));
      }),
    );
  }

  observations(datasetId: string): Observable<ObservationsArtifact> {
    return this.observationsFile(datasetId).pipe(
      switchMap((file) =>
        isManifest(file)
          ? forkJoin(file.parts.map((p) => this.observationPart(file, p))).pipe(
              map((parts) => joinParts(file, file.parts, parts)),
            )
          : of(file),
      ),
    );
  }

  override observationsFile(
    datasetId: string,
  ): Observable<ObservationsArtifact | ObservationsManifest> {
    return this.catalog().pipe(
      switchMap((catalog) => {
        const dataset = catalog.datasets.find((d) => d.id === datasetId);
        return dataset
          ? this.get<ObservationsArtifact | ObservationsManifest>(dataset.observationsPath)
          : throwError(() => new Error(`Unknown dataset ${datasetId}`));
      }),
    );
  }

  /**
   * One yearly file (ADR-0009, 2026-12-03 amendment), cached per URL like the other artifacts. The hash in the query
   * keeps a browser cache from mixing years of two builds.
   */
  override observationPart(
    _manifest: ObservationsManifest,
    part: ObservationPart,
  ): Observable<ObservationsYearPart> {
    return this.get<ObservationsYearPart>(`${part.path}?v=${part.hash}`);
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

  changelog(): Observable<Changelog> {
    return this.get<Changelog>('changelog.json');
  }

  artifactUrl(relativePath: string): string {
    return `${this.baseUrl}/${relativePath}`;
  }

  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return this.country(countryCode).pipe(
      switchMap((c) =>
        c.places?.levels.includes(level)
          ? this.get<PlaceArtifact>(`${c.places.path}/${level}/${encodeURIComponent(placeId)}.json`)
          : throwError(() => new Error(`No place files for ${level} in ${countryCode}`)),
      ),
    );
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
