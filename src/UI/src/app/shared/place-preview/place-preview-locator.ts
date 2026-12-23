import { catchError, forkJoin, map, Observable, of, take } from 'rxjs';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { levelBoxes } from '../map/geometry';
import { Locator, locator, unionBounds } from './place-preview';

/**
 * The place's box inside the country's, from published boundaries already used by the page's maps: the place's level
 * for the place, the coarsest boundary level (its places together) for the country. Null when a level has no
 * boundaries, the place has no box or anything fails (the card then shows no locator).
 */
export function placeLocator(
  geography: GeographyStore,
  catalog: CatalogStore,
  level: GeoLevel,
  id: string,
  size: { readonly width: number; readonly height: number },
): Observable<Locator | null> {
  const levels = catalog.boundaryLevels();
  const coarsest = levels[0];
  if (!coarsest || !levels.includes(level)) {
    return of(null);
  }
  const place$ = levelBoxes(geography, catalog, level);
  const country$ = level === coarsest ? place$ : levelBoxes(geography, catalog, coarsest);
  return forkJoin([place$.pipe(take(1)), country$.pipe(take(1))]).pipe(
    map(([places, countryBoxes]) => {
      const place = places.get(id);
      const country = unionBounds([...countryBoxes.values()]);
      return place && country ? locator(place, country, size.width, size.height) : null;
    }),
    catchError(() => of(null)),
  );
}
