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
  tap,
  throwError,
} from 'rxjs';
import { APP_CONFIG } from '../config/app-config.constants';
import { BuildFreshness, BuildReport, BuildStepIssues } from '../../interfaces/build-report';
import {
  Catalog,
  CatalogDescriptions,
  CatalogDetails,
  CatalogTexts,
  CatalogTextsPart,
  CountryInfo,
  IndicatorDescriptions,
  OverlayCollection,
} from '../../interfaces/catalog';
import { Changelog } from '../../interfaces/changelog';
import { ChecksArtifact } from '../../interfaces/checks';
import { LinksArtifact } from '../../interfaces/links';
import {
  BoundaryCollection,
  BoundsArtifact,
  GeoLevel,
  GeographyArtifact,
  PlaceCentresArtifact,
} from '../../interfaces/geography';
import {
  ObservationPart,
  ObservationsArtifact,
  ObservationsManifest,
  ObservationsYearPart,
} from '../../interfaces/observations';
import { ItemsArtifact } from '../../interfaces/items';
import { PlaceArtifact, WholePlace } from '../../interfaces/place';
import { RepresentationArtifact } from '../../interfaces/representation';
import { PeersArtifact } from '../../interfaces/peers';
import { TwinsArtifact, TwinsPart } from '../../interfaces/twins';
import { ClustersArtifact } from '../../interfaces/clusters';
import {
  RelationsArtifact,
  RelationsContextArtifact,
  RelationsEarlierArtifact,
  RelationsEarlierFile,
} from '../../interfaces/relations';
import { StandoutsArtifact } from '../../interfaces/standouts';
import { GapsSeriesArtifact, GapsSeriesFile, GapsSeriesIndex } from '../../interfaces/gaps-series';
import { TimetableArtifact, TimetableTracks } from '../../interfaces/timetable';
import { TimetableStopsArtifact } from '../../interfaces/timetable-stops';
import { TransitFeed, TransitFeedArtifact, TransitIndexArtifact } from '../../interfaces/transit';
import { KnowledgeArtifact } from '../../interfaces/knowledge';
import { SearchIndexArtifact } from '../../interfaces/search-index';
import { ContentExamplesArtifact, CountryContentArtifact } from '../../interfaces/content';
import {
  CATALOG_FILE,
  descriptionsFile,
  DETAILS_FILE,
  LoadedCatalog,
  mixedBuilds,
  textsFile,
  whenNotPublished,
} from './catalog-files';
import { localiseCatalog, localiseDetails, nameCountry } from './catalog-text';
import { appLanguage, SOURCE_LANGUAGE } from '../i18n/locale';
import { isManifest, joinParts } from './observation-parts';
import { PublishedValues, readObservations } from './observation-table';
import { LocatrixDataSource } from './data-source.service';
import { readTransitFeed } from './transit-feed';
import { checkContract, DataVersionError, DataVersionState } from './contract-version';
import { readWholePlace } from './place-parts';

/**
 * Reads the static artifacts produced by the .NET pipeline (ADR-0001, ADR-0009). Responses are cached per URL, but
 * for place files (`place`). Every file's `schemaVersion` is checked (ADR-0063): another than the current contract's is
 * refused with a `DataVersionError`, reported to `DataVersionState` for the views.
 */
@Injectable()
export class StaticDataSource extends LocatrixDataSource {
  private readonly http = inject(HttpClient);
  private readonly versions = inject(DataVersionState);
  private readonly baseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');
  private readonly cache = new Map<string, Observable<unknown>>();
  private core?: Observable<LoadedCatalog>;
  private details?: Observable<CatalogDetails>;
  private readonly descriptionFiles = new Map<string, Observable<IndicatorDescriptions>>();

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

  /**
   * One dataset's indicator descriptions (ADR-0044, wave 15 amendment), on first call per dataset, then cached:
   * `catalog-descriptions/<id>.json` and, off English, `<id>.<language>.json` over it (a 404 there shows English).
   * Files of another build than the catalog are read again once, then refused with an error.
   */
  descriptions(datasetId: string): Observable<IndicatorDescriptions> {
    let loaded = this.descriptionFiles.get(datasetId);
    if (!loaded) {
      loaded = this.once(
        this.loadedCatalog().pipe(
          switchMap((core) => this.loadDescriptions(core.catalog.generatedAt, datasetId, false)),
        ),
        () => this.descriptionFiles.delete(datasetId),
      );
      this.descriptionFiles.set(datasetId, loaded);
    }
    return loaded;
  }

  private loadDescriptions(
    build: string,
    datasetId: string,
    reload: boolean,
  ): Observable<IndicatorDescriptions> {
    const language = appLanguage();
    return forkJoin({
      english: this.fetch<CatalogDescriptions>(descriptionsFile(datasetId, null), reload),
      translated:
        language === SOURCE_LANGUAGE
          ? of(undefined)
          : this.fetch<CatalogDescriptions>(descriptionsFile(datasetId, language), reload).pipe(
              whenNotPublished(undefined),
            ),
    }).pipe(
      switchMap(({ english, translated }) => {
        this.contract(descriptionsFile(datasetId, null), english);
        if (translated) {
          this.contract(descriptionsFile(datasetId, language), translated);
        }
        const other =
          english.generatedAt !== build
            ? descriptionsFile(datasetId, null)
            : translated && translated.generatedAt !== build
              ? descriptionsFile(datasetId, language)
              : undefined;
        if (other) {
          return reload
            ? throwError(() => mixedBuilds(other))
            : this.loadDescriptions(build, datasetId, true);
        }
        return of({ ...english.descriptions, ...translated?.descriptions });
      }),
    );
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
        this.contract(CATALOG_FILE, catalog);
        if (texts) {
          this.contract(textsFile(texts.language, 'core'), texts);
        }
        if (texts && texts.generatedAt !== catalog.generatedAt) {
          return reload
            ? throwError(() => mixedBuilds(textsFile(texts.language, 'core')))
            : this.loadCore(true);
        }
        return of({
          catalog: localiseCatalog(catalog, texts?.texts, texts?.unitForms),
          texts: texts?.texts,
        });
      }),
    );
  }

  private loadDetails(core: LoadedCatalog, reload: boolean): Observable<CatalogDetails> {
    return forkJoin({
      details: this.fetch<CatalogDetails>(DETAILS_FILE, reload),
      texts: this.texts('details', reload),
    }).pipe(
      switchMap(({ details, texts }) => {
        this.contract(DETAILS_FILE, details);
        if (texts) {
          this.contract(textsFile(texts.language, 'details'), texts);
        }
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
      whenNotPublished(undefined),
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
      switchMap((c) =>
        this.get<GeographyArtifact>(c.entitiesPath).pipe(map((g) => nameCountry(g, c))),
      ),
    );
  }

  boundaries(countryCode: string, level: GeoLevel): Observable<BoundaryCollection> {
    return this.countryFile<BoundaryCollection>(
      countryCode,
      (c) => c.boundaries[level],
      `No ${level} boundaries published`,
    );
  }

  boundaryBounds(countryCode: string, level: GeoLevel): Observable<BoundsArtifact> {
    return this.countryFile<BoundsArtifact>(
      countryCode,
      (c) => c.boundaryTiles?.[level]?.boundsPath,
      `No ${level} bounds published`,
    );
  }

  override placeCentres(countryCode: string): Observable<PlaceCentresArtifact> {
    return this.countryFile(countryCode, (c) => c.centres?.path, 'No place centres published');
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
          ? this.get<
              ObservationsArtifact | ObservationsManifest,
              PublishedValues | ObservationsManifest
            >(dataset.observationsPath, (file) =>
              isManifest(file)
                ? file
                : readObservations<ObservationsArtifact>(dataset.observationsPath, file),
            )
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
    return this.get<ObservationsYearPart, PublishedValues>(`${part.path}?v=${part.hash}`, (file) =>
      readObservations(part.path, file),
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

  freshness(): Observable<BuildFreshness> {
    return this.get<BuildFreshness>('build-freshness.json');
  }

  buildStepIssues(url: string): Observable<BuildStepIssues> {
    return this.get<BuildStepIssues>(url);
  }

  changelog(): Observable<Changelog> {
    return this.get<Changelog>('changelog.json');
  }

  override items(
    datasetId: string,
    indicatorId: string,
    parts: readonly string[],
  ): Observable<Pick<ItemsArtifact, 'entries'>> {
    return this.catalog().pipe(
      switchMap((catalog) => {
        const items = catalog.datasets.find((d) => d.id === datasetId)?.items;
        const published = new Set(items?.parts[indicatorId] ?? []);
        const wanted = parts.filter((part) => published.has(part));
        if (!items) {
          return throwError(() => new Error(`${datasetId}: no records published`));
        }
        if (wanted.length === 0) {
          return of({ entries: [] });
        }
        return forkJoin(
          wanted.map((part) => this.get<ItemsArtifact>(`${items.path}${indicatorId}.${part}.json`)),
        ).pipe(map((files) => ({ entries: files.flatMap((f) => f.entries) })));
      }),
    );
  }

  override checks(): Observable<ChecksArtifact> {
    return this.get<ChecksArtifact>('checks.json');
  }

  override links(): Observable<LinksArtifact> {
    return this.get<LinksArtifact>('links.json');
  }

  override twins(countryCode: string, level: GeoLevel): Observable<TwinsArtifact> {
    return this.get<TwinsArtifact>(`twins/${countryCode}/${level}.json`);
  }

  override twinsPart(part: TwinsPart): Observable<TwinsArtifact> {
    return this.get<TwinsArtifact>(`${part.path}?v=${part.hash}`);
  }

  override peers(countryCode: string, level: GeoLevel): Observable<PeersArtifact> {
    return this.get<PeersArtifact>(`peers/${countryCode}/${level}.json`);
  }

  override clusters(countryCode: string, level: GeoLevel): Observable<ClustersArtifact> {
    return this.get<ClustersArtifact>(`clusters/${countryCode}/${level}.json`);
  }

  override standouts(countryCode: string, level: GeoLevel): Observable<StandoutsArtifact> {
    return this.get<StandoutsArtifact>(`standouts/${countryCode}/${level}.json`);
  }

  override relations(countryCode: string, level: GeoLevel): Observable<RelationsArtifact> {
    return this.get<RelationsArtifact>(`relations/${countryCode}/${level}.json`);
  }

  override relationsContext(
    countryCode: string,
    level: GeoLevel,
  ): Observable<RelationsContextArtifact | null> {
    return this.get<RelationsContextArtifact>(
      `relations/${countryCode}/${level}.context.json`,
    ).pipe(whenNotPublished(null));
  }

  /** The hash in the query fetches a changed file anew; a file that says another hash is of another build and refused. */
  override relationsEarlier(file: RelationsEarlierFile): Observable<RelationsEarlierArtifact> {
    return this.get<RelationsEarlierArtifact>(`${file.path}?v=${file.hash}`, (read) => {
      if (read.hash !== file.hash) {
        throw new Error(
          `${file.path} is of another build than the file that names it: the published data changed while the page was open. Reload the page.`,
        );
      }
      return read;
    });
  }

  override gapsSeriesIndex(countryCode: string): Observable<GapsSeriesIndex> {
    return this.get<GapsSeriesIndex>(`gaps/${countryCode}/index.json`);
  }

  /** The hash in the query keeps a browser cache from mixing two builds' files. */
  override gapsSeries(file: GapsSeriesFile): Observable<GapsSeriesArtifact> {
    return this.get<GapsSeriesArtifact>(`${file.path}?v=${file.hash}`);
  }

  artifactUrl(relativePath: string): string {
    return `${this.baseUrl}/${relativePath}`;
  }

  override representation(countryCode: string): Observable<RepresentationArtifact> {
    return this.countryFile<RepresentationArtifact>(
      countryCode,
      (c) => c.representation,
      'No representation published',
    );
  }

  override timetable(countryCode: string): Observable<TimetableArtifact> {
    return this.countryFile(countryCode, (c) => c.timetable, 'No timetable published');
  }

  override timetableTracks(countryCode: string): Observable<TimetableTracks> {
    return this.countryFile(countryCode, (c) => c.timetableTracks, 'No tracks published');
  }

  override timetableStops(countryCode: string): Observable<TimetableStopsArtifact> {
    return this.countryFile<TimetableStopsArtifact>(
      countryCode,
      (c) => c.timetableStops,
      'No timetable stops published',
    );
  }

  override transitIndex(countryCode: string): Observable<TransitIndexArtifact> {
    return this.countryFile(countryCode, (c) => c.transit, 'No city transit published');
  }

  override transitFeed(path: string): Observable<TransitFeed> {
    return this.get<TransitFeed, TransitFeedArtifact>(path, readTransitFeed);
  }

  override searchIndex(countryCode: string): Observable<SearchIndexArtifact> {
    return this.countryFile(countryCode, (c) => c.searchIndex, 'No search index published');
  }

  override knowledge(countryCode: string): Observable<KnowledgeArtifact> {
    return this.countryFile(countryCode, (c) => c.knowledge, 'No knowledge published');
  }

  override content(countryCode: string): Observable<CountryContentArtifact> {
    return this.countryFile(countryCode, (c) => c.content, 'No content published');
  }

  override contentExamples(
    countryCode: string,
    language: string,
  ): Observable<ContentExamplesArtifact> {
    return this.content(countryCode).pipe(
      switchMap((c) => {
        // The content names each language's file (ADR-0065): a language without one reads English, with no failed request.
        const path = c.examples?.[language] ?? c.examples?.[SOURCE_LANGUAGE];
        return path
          ? this.get<ContentExamplesArtifact>(path)
          : throwError(() => new Error(`No example questions published for ${countryCode}`));
      }),
    );
  }

  /** Not kept here: `PlaceStore`, the one caller, shares each file and keeps the most recently used ones. */
  override place(countryCode: string, level: GeoLevel, placeId: string): Observable<PlaceArtifact> {
    return this.country(countryCode).pipe(
      switchMap((c) =>
        c.places?.levels.includes(level)
          ? this.read<PlaceArtifact>(
              `${c.places.path}/${level}/${encodeURIComponent(placeId)}.json`,
            )
          : throwError(() => new Error(`No place files for ${level} in ${countryCode}`)),
      ),
    );
  }

  /** The contents are read once per session, on the first call. */
  override wholePlace(file: PlaceArtifact): Observable<WholePlace> {
    return readWholePlace(file, {
      get: (path) => this.get(path),
      reload: (path) => this.reload(path),
    });
  }

  /** A published file past every cache; it replaces the session's. */
  private reload<T>(file: string): Observable<T> {
    return this.fetch<T>(file, true).pipe(
      tap((data) => {
        this.contract(file, data);
        this.cache.set(this.artifactUrl(file), of(data));
      }),
    );
  }

  /** A file the country's catalog entry names; an error, with what is missing, when it names none. */
  private countryFile<T>(
    countryCode: string,
    pathOf: (country: CountryInfo) => string | undefined,
    missing: string,
  ): Observable<T> {
    return this.country(countryCode).pipe(
      switchMap((c) => {
        const path = pathOf(c);
        return path
          ? this.get<T>(path)
          : throwError(() => new Error(`${missing} for ${countryCode}`));
      }),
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

  /**
   * Checks a file's contract version (ADR-0063); a file of another version is reported to the views and refused.
   */
  private contract(file: string, data: unknown): void {
    try {
      checkContract(file, data);
    } catch (error: unknown) {
      if (error instanceof DataVersionError) {
        this.versions.report(error);
      }
      throw error;
    }
  }

  /** A published file, its contract version checked and, when given, mapped by `read` to what the app reads. */
  private read<T, TFile = T>(relativePath: string, read?: (file: TFile) => T): Observable<T> {
    return this.http.get<TFile>(this.artifactUrl(relativePath)).pipe(
      map((file) => {
        this.contract(relativePath, file);
        return read ? read(file) : (file as unknown as T);
      }),
    );
  }

  /** A published file as `read` gives it, cached per URL. */
  private get<T, TFile = T>(relativePath: string, read?: (file: TFile) => T): Observable<T> {
    const url = this.artifactUrl(relativePath);
    let cached = this.cache.get(url) as Observable<T> | undefined;
    if (!cached) {
      cached = this.once(this.read(relativePath, read), () => this.cache.delete(url));
      this.cache.set(url, cached);
    }
    return cached;
  }
}
