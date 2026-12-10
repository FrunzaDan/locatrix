import { catchError, forkJoin, map, Observable, of, take } from 'rxjs';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { Bounds, GeoLevel } from '../../interfaces/geography';
import { featureBounds } from '../map/geometry';
import { Locator, locator, unionBounds } from './place-preview';

/** Every place's box at a level: the bounds file when tiled, else each polygon's. Both files are cached by the data source. */
function boxesAt(
  geography: GeographyStore,
  catalog: CatalogStore,
  level: GeoLevel,
): Observable<ReadonlyMap<string, Bounds>> {
  return catalog.boundaryTiles(level)
    ? geography.bounds(level).pipe(map((b) => new Map(Object.entries(b.bounds))))
    : geography.boundaries(level).pipe(
        map((c) => {
          const boxes = new Map<string, Bounds>();
          for (const f of c.features) {
            const box = featureBounds(f);
            if (box) {
              boxes.set(f.id, box);
            }
          }
          return boxes;
        }),
      );
}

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
  const place$ = boxesAt(geography, catalog, level);
  const country$ = level === coarsest ? place$ : boxesAt(geography, catalog, coarsest);
  return forkJoin([place$.pipe(take(1)), country$.pipe(take(1))]).pipe(
    map(([places, countryBoxes]) => {
      const place = places.get(id);
      const country = unionBounds([...countryBoxes.values()]);
      return place && country ? locator(place, country, size.width, size.height) : null;
    }),
    catchError(() => of(null)),
  );
}
