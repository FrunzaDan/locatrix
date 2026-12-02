import { BoundaryFeature } from '../../domain/models/geography';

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
