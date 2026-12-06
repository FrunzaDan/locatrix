import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, shareReplay, switchMap, throwError } from 'rxjs';
import { APP_CONFIG } from '../config/app-config.constants';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { LocatrixDataSource } from '../data/data-source.service';

/**
 * One place's file (ADR-0037): every indicator's series and latest rank for one place, in one small download instead
 * of every dataset's observations.
 */
@Injectable({ providedIn: 'root' })
export class PlaceStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;
  /** One request per place, shared by every view that shows it (the trend and the position words on Explore). */
  private readonly cache = new Map<string, Observable<PlaceArtifact | null>>();

  /**
   * The place's file, or null when the catalog lists no place files for its level (an older catalog, or a level
   * without them): the caller then reads the datasets. A listed file that fails to load is an error, never null.
   */
  place(level: GeoLevel, placeId: string): Observable<PlaceArtifact | null> {
    const key = `${level}/${placeId}`;
    let cached = this.cache.get(key);
    if (!cached) {
      cached = this.dataSource.catalog().pipe(
        map((catalog) => catalog.countries.find((c) => c.code === this.countryCode)),
        switchMap((country) =>
          country?.places?.levels.includes(level)
            ? this.dataSource.place(this.countryCode, level, placeId)
            : of(null),
        ),
        // A failed request must not stay cached: a later view asks again.
        catchError((error: unknown) => {
          this.cache.delete(key);
          return throwError(() => error);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(key, cached);
    }
    return cached;
  }
}
