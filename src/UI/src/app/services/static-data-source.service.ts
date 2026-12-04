import { HttpClient, HttpErrorResponse } from '@angular/common/http';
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
import {
  Catalog,
  CatalogDetails,
  CatalogTexts,
  CatalogTextsPart,
  OverlayCollection,
} from '../interfaces/catalog';
import { Changelog } from '../interfaces/changelog';
import { ChecksArtifact } from '../interfaces/checks';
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
import { localiseCatalog, localiseDetails, TextTable } from '../utils/catalog-text';
import { appLanguage, SOURCE_LANGUAGE } from '../utils/locale';
import { isManifest, joinParts } from '../utils/observation-parts';
import { LocatrixDataSource } from './data-source.service';

const SUPPORTED_SCHEMA_VERSION = 2;

/** The catalog's files (ADR-0044): the core every page loads, the details on first need, the texts per language. */
const CATALOG_FILE = 'catalog.json';
const DETAILS_FILE = 'catalog-details.json';
const textsFile = (language: string, part: CatalogTextsPart) =>
  `catalog-texts/${language}${part === 'core' ? '' : `.${part}`}.json`;

/** The core catalog in the build's language, with the translation table it was translated with. */
interface LoadedCatalog {
  readonly catalog: Catalog;
  readonly texts: TextTable | undefined;
}

/** Thrown when the files of the catalog still disagree on their build after one reload. */
function mixedBuilds(file: string): Error {
  return new Error(
    `${file} is from another build than ${CATALOG_FILE}: the published data changed while the page was open. Reload the page.`,
  );
}

/** Reads the static artifacts produced by the .NET pipeline (ADR-0001, ADR-0009). Responses are cached per URL. */
@Injectable()
export class StaticDataSource extends LocatrixDataSource {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');
  private readonly cache = new Map<string, Observable<unknown>>();
  private core?: Observable<LoadedCatalog>;
  private details?: Observable<CatalogDetails>;

  /**
   * The core catalog (ADR-0044) with its texts in the build's language (ADR-0029): off English the core part of
   * `catalog-texts/<language>.json`; English where it has no translation. Files of two builds are read again once
   * (bypassing caches), then refused.
   */
  catalog(): Observable<Catalog> {
    return this.loadedCatalog().pipe(map((loaded) => loaded.catalog));
  }

  /**
   * The details (ADR-0044), on first call only, then cached: `catalog-details.json` and, off English, the details
   * part of the language's texts. Their `generatedAt` must be the catalog's; else they are read again once, then
   * refused with an error.
   */
  catalogDetails(): Observable<CatalogDetails> {
    this.details ??= this.once(
      this.loadedCatalog().pipe(switchMap((core) => this.loadDetails(core, false))),
      () => (this.details = undefined),
    );
    return this.details;
  }

  private loadedCatalog(): Observable<LoadedCatalog> {
    this.core ??= this.once(this.loadCore(false), () => (this.core = undefined));
    return this.core;
  }

  private loadCore(reload: boolean): Observable<LoadedCatalog> {
    return forkJoin({
      catalog: this.fetch<Catalog>(CATALOG_FILE, reload),
      texts: this.texts('core', reload),
    }).pipe(
      switchMap(({ catalog, texts }) => {
        if (texts && texts.generatedAt !== catalog.generatedAt) {
          return reload
            ? throwError(() => mixedBuilds(textsFile(texts.language, 'core')))
            : this.loadCore(true);
        }
        if (catalog.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
          return throwError(
            () => new Error(`Unsupported catalog schema version ${catalog.schemaVersion}`),
          );
        }
        return of({ catalog: localiseCatalog(catalog, texts?.texts), texts: texts?.texts });
      }),
    );
  }

  private loadDetails(core: LoadedCatalog, reload: boolean): Observable<CatalogDetails> {
    return forkJoin({
      details: this.fetch<CatalogDetails>(DETAILS_FILE, reload),
      texts: this.texts('details', reload),
    }).pipe(
      switchMap(({ details, texts }) => {
        const build = core.catalog.generatedAt;
        const other =
          details.generatedAt !== build
            ? DETAILS_FILE
            : texts && texts.generatedAt !== build
              ? textsFile(texts.language, 'details')
              : undefined;
        if (other) {
          return reload ? throwError(() => mixedBuilds(other)) : this.loadDetails(core, true);
        }
        // A text of both files is in the core part only, so the details read both parts.
        const table = core.texts || texts ? { ...texts?.texts, ...core.texts } : undefined;
        return of(localiseDetails(details, table));
      }),
    );
  }

  /** The language's texts of one part; none in the source language or when the build published none (404). */
  private texts(part: CatalogTextsPart, reload: boolean): Observable<CatalogTexts | undefined> {
    const language = appLanguage();
    if (language === SOURCE_LANGUAGE) {
      return of(undefined);
    }
    return this.fetch<CatalogTexts>(textsFile(language, part), reload).pipe(
      catchError((error: unknown) =>
        error instanceof HttpErrorResponse && error.status === 404
          ? of(undefined)
          : throwError(() => error),
      ),
    );
  }

  /** A catalog file; on `reload`, past every cache (a query the static host ignores). */
  private fetch<T>(relativePath: string, reload: boolean): Observable<T> {
    return reload
      ? this.http.get<T>(`${this.artifactUrl(relativePath)}?reload=${Date.now()}`)
      : this.http.get<T>(this.artifactUrl(relativePath));
  }

  /** Shared by every subscriber and kept, unless it fails: then `evict` lets a later call try again. */
  private once<T>(source: Observable<T>, evict: () => void): Observable<T> {
    return source.pipe(
      catchError((error: unknown) => {
        evict();
        return throwError(() => error);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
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

  override checks(): Observable<ChecksArtifact> {
    return this.get<ChecksArtifact>('checks.json');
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
