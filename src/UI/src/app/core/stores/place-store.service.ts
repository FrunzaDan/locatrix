import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { APP_CONFIG } from '../config/app-config.constants';
import { GeoLevel } from '../../interfaces/geography';
import { PlaceArtifact } from '../../interfaces/place';
import { LocatrixDataSource } from '../data/data-source.service';

/** How many read place files are kept: about 1 MB of memory each, and a country has thousands. */
export const KEPT_PLACES = 30;

/**
 * One place's file (ADR-0037): every indicator's series and latest rank for one place, in one small download instead
 * of every dataset's observations.
 */
@Injectable({ providedIn: 'root' })
export class PlaceStore {
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly countryCode = inject(APP_CONFIG).defaultCountry;
  /** The requests under way: one per place, shared by every view that shows it. */
  private readonly loading = new Map<string, Observable<PlaceArtifact | null>>();
  /**
   * The files read, the least recently used first, `KEPT_PLACES` at most. One dropped from here still serves the views
   * that hold it; a later view asks for it again.
   */
  private readonly kept = new Map<string, Observable<PlaceArtifact | null>>();

  /**
   * The place's file, or null when the catalog lists no place files for its level (an older catalog, or a level
   * without them): the caller then reads the datasets. A listed file that fails to load is an error, never null.
   */
  place(level: GeoLevel, placeId: string): Observable<PlaceArtifact | null> {
    const key = `${level}/${placeId}`;
    const kept = this.kept.get(key);
    if (kept) {
      this.keep(key, kept);
      return kept;
    }
    let file = this.loading.get(key);
    if (!file) {
      file = this.dataSource.catalog().pipe(
        map((catalog) => catalog.countries.find((c) => c.code === this.countryCode)),
        switchMap((country) =>
          country?.places?.levels.includes(level)
            ? this.dataSource.place(this.countryCode, level, placeId)
            : of(null),
        ),
        tap(() => {
          const read = this.loading.get(key);
          if (read) {
            this.loading.delete(key);
            this.keep(key, read);
          }
        }),
        // A failed request must not stay cached: a later view asks again.
        catchError((error: unknown) => {
          this.loading.delete(key);
          return throwError(() => error);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.loading.set(key, file);
    }
    return file;
  }

  /** Puts a read file in the newest position and drops the oldest beyond `KEPT_PLACES`. */
  private keep(key: string, file: Observable<PlaceArtifact | null>): void {
    this.kept.delete(key);
    this.kept.set(key, file);
    for (const oldest of this.kept.keys()) {
      if (this.kept.size <= KEPT_PLACES) {
        break;
      }
      this.kept.delete(oldest);
    }
  }
}
