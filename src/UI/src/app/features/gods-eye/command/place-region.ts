import { map, Observable, of } from 'rxjs';
import type { CatalogStore } from '../../../core/stores/catalog-store.service';
import type { GeographyStore } from '../../../core/stores/geography-store.service';
import type { SourceInfo } from '../../../interfaces/catalog';
import type { GeoLevel } from '../../../interfaces/geography';
import type { CountRegion } from './analyst-geometry';

/** A place's region: its polygon (a level from GeoJSON) or its bounding box (a level read from tiles). */
export interface PlaceRegion {
  readonly region: CountRegion | null;
  readonly level: GeoLevel;
}

/** A place's polygon, or its box at a level read from tiles; null when the boundaries do not hold it. */
export function placeRegion(
  geography: GeographyStore,
  catalog: CatalogStore,
  placeId: string,
): Observable<PlaceRegion | null> {
  const level = geography.entity(placeId)?.level;
  if (!level) {
    return of(null);
  }
  return catalog.boundaryTiles(level)
    ? geography.bounds(level).pipe(
        map((file) => {
          const box = file.bounds[placeId];
          return { level, region: box ? { kind: 'box' as const, box } : null };
        }),
      )
    : geography.boundaries(level).pipe(
        map((file) => {
          const feature = file.features.find((f) => f.id === placeId);
          return { level, region: feature ? { kind: 'polygon' as const, feature } : null };
        }),
      );
}

/** The layer's sources and the boundaries' (the polygon or box counted in). */
export function withBoundarySource(
  catalog: CatalogStore,
  sources: readonly SourceInfo[],
  level: GeoLevel,
): SourceInfo[] {
  const boundary = catalog.boundarySource(level);
  return boundary && !sources.some((s) => s.id === boundary.id)
    ? [...sources, boundary]
    : [...sources];
}
