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
import { GeoLevel } from '../../interfaces/geography';
import { ObservationsManifest } from '../../interfaces/observations';
import {
  DatasetOutline,
  indexOutline,
  manifestOutline,
  YearsRequest,
  placeYears,
} from './dataset-outline';
import { ObservationIndex } from './observation-index';
import { ViewNeed } from './value-view';
import { isManifest, joinParts, partsOf, yearOf } from '../../core/data/observation-parts';
import { LocatrixDataSource } from '../../core/data/data-source.service';

/**
 * Loads and indexes dataset observations. `index()` holds all of a dataset (one shared index per dataset); for a
 * dataset published per year, `outline()`, `years()` and `forPlace()` load only the years a view needs (ADR-0009,
 * 2026-12-03 amendment). A dataset published as one file is always loaded whole.
 */
@Injectable({ providedIn: 'root' })
export class ObservationStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly cache = new Map<string, Observable<ObservationIndex>>();

  /** All of a dataset's observations: for time series, which need every year. */
  index(datasetId: string): Observable<ObservationIndex> {
    let cached = this.cache.get(datasetId);
    if (!cached) {
      cached = this.dataSource.observations(datasetId).pipe(
        map((artifact) => new ObservationIndex(artifact)),
        catchError((error: unknown) => {
          this.cache.delete(datasetId);
          return throwError(() => error);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(datasetId, cached);
    }
    return cached;
  }

  /** What a view asked for (`yearsRequest`): some years, or all of the dataset. */
  request(request: YearsRequest): Observable<ObservationIndex> {
    return request.years
      ? this.years(request.datasetId, request.years)
      : this.index(request.datasetId);
  }

  /**
   * What a value view needs besides the main dataset (`shared/analytics/value-view.ts`, wave 11), by dataset id: the years of
   * each need's periods, or all of a dataset (`periods: null`, or a dataset published as one file). Empty for none.
   */
  viewInputs(needs: readonly ViewNeed[]): Observable<ReadonlyMap<string, ObservationIndex>> {
    if (needs.length === 0) {
      return of(new Map<string, ObservationIndex>());
    }
    return forkJoin(
      needs.map((n) =>
        (n.periods ? this.years(n.datasetId, n.periods) : this.index(n.datasetId)).pipe(
          map((index) => [n.datasetId, index] as const),
        ),
      ),
    ).pipe(map((entries) => new Map(entries)));
  }

  /** Which periods each indicator has per level, without loading the rows of a dataset published per year. */
  outline(datasetId: string): Observable<DatasetOutline> {
    return this.dataSource
      .observationsFile(datasetId)
      .pipe(
        switchMap((file) =>
          isManifest(file)
            ? of(manifestOutline(file))
            : this.index(datasetId).pipe(map(indexOutline)),
        ),
      );
  }

  /** The observations of the given years (a year the dataset lacks is held empty), or all of a one-file dataset. */
  years(datasetId: string, years: Iterable<string>): Observable<ObservationIndex> {
    const wanted = new Set([...years].map(yearOf));
    return this.dataSource
      .observationsFile(datasetId)
      .pipe(
        switchMap((file) => (isManifest(file) ? this.load(file, wanted) : this.index(datasetId))),
      );
  }

  /**
   * For a place's profile: the years holding each indicator's latest row of the place (`placeYears`), plus the years
   * of `periods`, loaded in one go. All of a one-file dataset.
   */
  forPlace(
    datasetId: string,
    placeId: string,
    level: GeoLevel,
    periods: readonly string[] = [],
  ): Observable<ObservationIndex> {
    return this.dataSource
      .observationsFile(datasetId)
      .pipe(
        switchMap((file) =>
          isManifest(file)
            ? this.load(
                file,
                new Set([...periods.map(yearOf), ...placeYears(file, level, placeId)]),
              )
            : this.index(datasetId),
        ),
      );
  }

  private load(
    manifest: ObservationsManifest,
    years: ReadonlySet<string>,
  ): Observable<ObservationIndex> {
    const selected = partsOf(manifest, years);
    const files =
      selected.length > 0
        ? forkJoin(selected.map((p) => this.dataSource.observationPart(manifest, p)))
        : of([]);
    return files.pipe(
      map((loaded) => new ObservationIndex(joinParts(manifest, selected, loaded), years)),
    );
  }
}
