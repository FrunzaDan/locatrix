import { map, Observable, of, take } from 'rxjs';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { GeoLevel } from '../../interfaces/geography';
import { MapBoundaries, MapBounds } from './choropleth-map/map-types';
import { featureBounds, isTiled } from './geometry';

/**
 * The box around one place of the level drawn, once: from its GeoJSON, or from the extents a tiled level publishes (its
 * polygons are never downloaded whole). Null when the place has none.
 */
export function placeBounds(
  geography: Pick<GeographyStore, 'bounds'>,
  level: GeoLevel,
  boundaries: MapBoundaries | undefined,
  id: string,
): Observable<MapBounds | null> {
  if (boundaries && isTiled(boundaries)) {
    return geography.bounds(level).pipe(
      take(1),
      map((file) => file.bounds[id] ?? null),
    );
  }
  const feature = boundaries?.features.find((f) => f.id === id);
  return of(feature ? featureBounds(feature) : null);
}
