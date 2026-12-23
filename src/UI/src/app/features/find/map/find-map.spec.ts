import { BoundaryFeature } from '../../../interfaces/geography';
import {
  CENTRE_VALUE,
  featuresNear,
  mapValues,
  MATCH_COLOR,
  matchScale,
  OTHER_COLOR,
} from './find-map';

describe('find-map', () => {
  it('fills matches, lightens failures and leaves the unknown without a value', () => {
    const values = mapValues(
      new Map<string, boolean | null>([
        ['A', true],
        ['B', false],
        ['C', null],
      ]),
    );
    expect([...values]).toEqual([
      ['A', 1],
      ['B', 0],
    ]);
    const scale = matchScale('#b0b0b0');
    expect(scale.colorFor(1)).toBe(MATCH_COLOR);
    expect(scale.colorFor(0)).toBe(OTHER_COLOR);
    expect(scale.colorFor(undefined)).toBe('#b0b0b0');
    expect(scale.unranked).toBe(true);
  });

  it('marks the place searched around apart from the places tested', () => {
    expect(mapValues(new Map([['A', true]]), 'Z').get('Z')).toBe(CENTRE_VALUE);
    // A county searched around one of its towns is tested as any other place.
    expect(mapValues(new Map([['A', true]]), 'A').get('A')).toBe(1);
    expect(matchScale('#b0b0b0').colorFor(CENTRE_VALUE)).toBe(OTHER_COLOR);
  });

  it("keeps the boundaries that reach into the circle's box", () => {
    const square = (id: string, x: number): BoundaryFeature => ({
      type: 'Feature',
      id,
      properties: { id, name: id },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x, 45],
            [x + 0.1, 45],
            [x + 0.1, 45.1],
            [x, 45.1],
            [x, 45],
          ],
        ],
      },
    });
    // 25 km at 45° north are 0.32° of longitude.
    const near = featuresNear([square('in', 20), square('edge', 20.35), square('out', 20.5)], {
      center: [20.05, 45.05],
      radiusKm: 25,
    });
    expect(near.map((f) => f.id)).toEqual(['in', 'edge']);
  });
});
