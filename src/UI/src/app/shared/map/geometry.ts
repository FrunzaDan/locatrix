import { map, Observable } from 'rxjs';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { BoundaryCollection, BoundaryFeature, Bounds, GeoLevel } from '../../interfaces/geography';
import { MapTileSource } from './choropleth-map/map-types';

/** [minLon, minLat, maxLon, maxLat] of a Polygon/MultiPolygon feature, or null when it has no coordinates. */
export function featureBounds(
  feature: BoundaryFeature,
): readonly [number, number, number, number] | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const visit = (node: unknown): void => {
    if (!Array.isArray(node)) {
      return;
    }
    if (node.length >= 2 && typeof node[0] === 'number' && typeof node[1] === 'number') {
      minX = Math.min(minX, node[0]);
      minY = Math.min(minY, node[1]);
      maxX = Math.max(maxX, node[0]);
      maxY = Math.max(maxY, node[1]);
      return;
    }
    for (const child of node) {
      visit(child);
    }
  };
  visit(feature.geometry.coordinates);
  return minX === Infinity ? null : [minX, minY, maxX, maxY];
}

type Ring = readonly (readonly number[])[];

/**
 * A place's centroid [lng, lat]: the area-weighted centre of its outer rings (planar in degrees, which is close enough
 * for a place of a country), or the mean of its corners when the rings have no area; null without coordinates.
 */
export function polygonCentroid(feature: BoundaryFeature): readonly [number, number] | null {
  const coordinates = feature.geometry.coordinates;
  if (!Array.isArray(coordinates)) {
    return null;
  }
  const polygons =
    feature.geometry.type === 'Polygon'
      ? [coordinates as readonly Ring[]]
      : (coordinates as readonly (readonly Ring[])[]);
  let area = 0;
  let x = 0;
  let y = 0;
  let sumX = 0;
  let sumY = 0;
  let corners = 0;
  for (const rings of polygons) {
    const ring = rings[0] ?? [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const cross = xj * yi - xi * yj;
      area += cross;
      x += (xj + xi) * cross;
      y += (yj + yi) * cross;
      sumX += xi;
      sumY += yi;
      corners++;
    }
  }
  if (corners === 0) {
    return null;
  }
  return Math.abs(area) > 1e-12
    ? [x / (3 * area), y / (3 * area)]
    : [sumX / corners, sumY / corners];
}

/** Whether boundaries come from vector tiles rather than a GeoJSON collection. */
export function isTiled(
  boundaries: BoundaryCollection | MapTileSource,
): boundaries is MapTileSource {
  return 'url' in boundaries;
}

/** The middle [lng, lat] of a [west, south, east, north] box. A place's centre is `levelCentres`' (`place-centres.ts`). */
export function boxCentre(box: Bounds): readonly [number, number] {
  return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
}

/**
 * Every place's box at a level: the extents a tiled level publishes, else each polygon's. Both files are cached by the
 * data source.
 */
export function levelBoxes(
  geography: Pick<GeographyStore, 'bounds' | 'boundaries'>,
  catalog: Pick<CatalogStore, 'boundaryTiles'>,
  level: GeoLevel,
): Observable<ReadonlyMap<string, Bounds>> {
  return catalog.boundaryTiles(level)
    ? geography.bounds(level).pipe(map((b) => new Map(Object.entries(b.bounds))))
    : geography.boundaries(level).pipe(
        map(
          (c) =>
            new Map(
              c.features.flatMap((f) => {
                const box = featureBounds(f);
                return box ? [[f.id, box] as const] : [];
              }),
            ),
        ),
      );
}
