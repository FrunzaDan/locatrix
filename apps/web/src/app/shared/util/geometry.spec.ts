import { BoundaryFeature } from '../../domain/models/geography';
import { featureBounds } from './geometry';

function feature(type: 'Polygon' | 'MultiPolygon', coordinates: unknown): BoundaryFeature {
  return {
    type: 'Feature',
    id: 'X',
    properties: { id: 'X', name: 'X' },
    geometry: { type, coordinates },
  };
}

describe('featureBounds', () => {
  it('covers every ring of a polygon', () => {
    const square = [
      [
        [20, 44],
        [22, 44],
        [22, 46],
        [20, 46],
        [20, 44],
      ],
    ];
    expect(featureBounds(feature('Polygon', square))).toEqual([20, 44, 22, 46]);
  });

  it('covers every part of a multipolygon', () => {
    const parts = [
      [
        [
          [20, 44],
          [21, 44],
          [21, 45],
          [20, 44],
        ],
      ],
      [
        [
          [25, 47],
          [26, 47],
          [26, 48],
          [25, 47],
        ],
      ],
    ];
    expect(featureBounds(feature('MultiPolygon', parts))).toEqual([20, 44, 26, 48]);
  });

  it('returns null for empty geometry', () => {
    expect(featureBounds(feature('Polygon', []))).toBeNull();
  });
});
