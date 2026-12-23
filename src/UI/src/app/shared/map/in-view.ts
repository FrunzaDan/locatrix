import { OverlayCollection, OverlayFeature } from '../../interfaces/catalog';
import { MapBounds, MapFeatureLayer } from './choropleth-map/map-types';
import { layerTest } from './choropleth-map/feature-kinds';
import { FeatureTest } from './overlay-kinds';

/**
 * "In view" (wave A, God's Eye console): how many features of a layer the camera shows, worked out in the browser from
 * files already loaded. A point counts when it is inside the view; a line or an area when its bounding box meets the
 * view (so a river crossing the view counts once, a box-only test, never a guess at the drawn shape). Tiled layers are
 * never downloaded as GeoJSON, so they have no count (null), and the page says so rather than showing 0.
 */

/** A feature's [west, south, east, north], or null without finite coordinates. Cached per feature object. */
const boundsCache = new WeakMap<OverlayFeature, MapBounds | null>();

export function overlayFeatureBounds(feature: OverlayFeature): MapBounds | null {
  if (boundsCache.has(feature)) {
    return boundsCache.get(feature) ?? null;
  }
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const visit = (node: unknown): void => {
    if (!Array.isArray(node)) {
      return;
    }
    if (node.length >= 2 && typeof node[0] === 'number' && typeof node[1] === 'number') {
      if (Number.isFinite(node[0]) && Number.isFinite(node[1])) {
        west = Math.min(west, node[0]);
        south = Math.min(south, node[1]);
        east = Math.max(east, node[0]);
        north = Math.max(north, node[1]);
      }
      return;
    }
    for (const child of node) {
      visit(child);
    }
  };
  visit(feature.geometry.coordinates);
  const bounds: MapBounds | null = west === Infinity ? null : [west, south, east, north];
  boundsCache.set(feature, bounds);
  return bounds;
}

/** Whether two [west, south, east, north] boxes meet (edges included). */
export function boxesMeet(a: MapBounds, b: MapBounds): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/** Whether a feature is in view: a point inside it, any other geometry whose box meets it. No coordinates: never. */
export function featureInView(feature: OverlayFeature, view: MapBounds): boolean {
  const bounds = overlayFeatureBounds(feature);
  return bounds !== null && boxesMeet(bounds, view);
}

/** The features of a collection in view, of those the map draws (the year shown, the kinds not switched off). */
export function countInView(
  collection: OverlayCollection,
  view: MapBounds,
  drawn?: FeatureTest,
): number {
  let n = 0;
  for (const feature of collection.features) {
    if ((!drawn || drawn(feature)) && featureInView(feature, view)) {
      n++;
    }
  }
  return n;
}

/**
 * Every map feature layer's count in view, by layer id: a number for a layer drawn from GeoJSON, null for one drawn
 * from tiles (not countable in the browser). With no view yet, every count is null.
 */
export function layerCountsInView(
  layers: readonly MapFeatureLayer[],
  view: MapBounds | null,
): ReadonlyMap<string, number | null> {
  const counts = new Map<string, number | null>();
  for (const layer of layers) {
    counts.set(
      layer.id,
      view && !('url' in layer.data) ? countInView(layer.data, view, layerTest(layer)) : null,
    );
  }
  return counts;
}
