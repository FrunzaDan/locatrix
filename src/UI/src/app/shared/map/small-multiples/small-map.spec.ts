import { BoundaryFeature } from '../../../interfaces/geography';
import {
  cachedLayout,
  circleOn,
  featureRings,
  layoutShapes,
  rovingIndex,
  thin,
  tooltipAnchor,
} from './small-map';

const square = (id: string, x: number, y = 0, size = 1): BoundaryFeature => ({
  type: 'Feature',
  id,
  properties: { id, name: id.toUpperCase() },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [x, y],
        [x + size, y],
        [x + size, y + size],
        [x, y + size],
        [x, y],
      ],
    ],
  },
});

describe('small map layout', () => {
  it('reads the rings of a Polygon and a MultiPolygon, skipping broken ones', () => {
    expect(featureRings(square('a', 0))).toHaveLength(1);
    const multi: BoundaryFeature = {
      type: 'Feature',
      id: 'm',
      properties: { id: 'm', name: 'M' },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          square('x', 0).geometry.coordinates as unknown[],
          square('y', 2).geometry.coordinates as unknown[],
          [[['bad']]],
        ],
      },
    };
    expect(featureRings(multi)).toHaveLength(2);
  });

  it('draws a circle at its centre with its radius in km', () => {
    const layout = layoutShapes([square('a', 0), square('b', 1)], 200);
    // One degree is 100 units and 111.2 km at the equator.
    const at = circleOn(layout, { center: [1, 0.5], radiusKm: 55.6 });
    expect(at?.cx).toBeCloseTo(100, 0);
    expect(at?.cy).toBeCloseTo(50, 0);
    expect(at?.rx).toBeCloseTo(50, 0);
    expect(at?.ry).toBeCloseTo(50, 0);
    expect(circleOn(layoutShapes([]), { center: [1, 0.5], radiusKm: 5 })).toBeNull();
  });

  it('lays the features out in one frame, north up, keeping their shapes', () => {
    // Two squares side by side at the equator: twice as wide as high.
    const layout = layoutShapes([square('a', 0), square('b', 1)], 200);
    expect(layout.width).toBe(200);
    expect(layout.height).toBeCloseTo(100, 0);
    expect(layout.shapes.map((s) => [s.id, s.name])).toEqual([
      ['a', 'A'],
      ['b', 'B'],
    ]);
    expect(layout.shapes[0].box).toEqual([0, 0, 100, 100]);
    expect(layout.shapes[1].box).toEqual([100, 0, 200, 100]);
    // North up: the top edge (larger latitude) is y = 0.
    expect(layout.shapes[0].d.startsWith('M0 100L100 100L100 0L0 0L0 100Z')).toBe(true);
  });

  it('shrinks longitude by the cosine of the middle latitude', () => {
    const layout = layoutShapes([square('a', 0, 59.5, 1)], 100);
    // At 60° a degree of longitude is half a degree of latitude: the square is twice as high as wide.
    expect(layout.height).toBeCloseTo(200, -1);
  });

  it('draws nothing for features without coordinates', () => {
    expect(layoutShapes([]).shapes).toEqual([]);
  });

  it('drops points closer than a step to the last kept one, keeping the closing point', () => {
    expect(
      thin([
        [0, 0],
        [0.1, 0.1],
        [10, 0],
        [10, 10],
        [0, 0],
      ]),
    ).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 0],
    ]);
    expect(
      thin([
        [0, 0],
        [0.1, 0],
        [0.2, 0],
      ]),
    ).toEqual([]);
  });

  it('projects one features array once', () => {
    const features = [square('a', 0), square('b', 1)];
    expect(cachedLayout(features)).toBe(cachedLayout(features));
  });

  it('anchors the tooltip above the middle of the shape', () => {
    expect(tooltipAnchor({ box: [100, 20, 200, 80] }, { width: 400, height: 200 })).toEqual({
      left: 37.5,
      top: 10,
    });
  });

  it('moves a roving focus with arrows, Home and End, wrapping round', () => {
    expect(rovingIndex('ArrowDown', 2, 3)).toBe(0);
    expect(rovingIndex('ArrowRight', 0, 3)).toBe(1);
    expect(rovingIndex('ArrowUp', 0, 3)).toBe(2);
    expect(rovingIndex('Home', 2, 3)).toBe(0);
    expect(rovingIndex('End', 0, 3)).toBe(2);
    expect(rovingIndex('Tab', 0, 3)).toBeNull();
    expect(rovingIndex('ArrowDown', 0, 0)).toBeNull();
  });
});
