import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, shareReplay, throwError } from 'rxjs';
import { ObservationIndex } from '../domain/analytics/observation-index';
import { LocatrixDataSource } from './data-source';

/** Loads and indexes dataset observations; one shared index per dataset. */
@Injectable({ providedIn: 'root' })
export class ObservationStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly cache = new Map<string, Observable<ObservationIndex>>();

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
}
