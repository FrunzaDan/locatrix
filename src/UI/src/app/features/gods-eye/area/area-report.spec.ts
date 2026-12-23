import { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import { BoundaryCollection } from '../../../interfaces/geography';
import { LiveEvent } from '../../../shared/live/live-feed';
import { drawnTest } from '../../../shared/map/overlay-kinds';
import { AreaShape } from './area-geometry';
import {
  addable,
  eventsInShape,
  featuresInShape,
  placesInShape,
  placesInShapeByBounds,
  placeValues,
  totalOf,
} from './area-report';

const area: AreaShape = {
  kind: 'polygon',
  ring: [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ],
};

function point(id: string, lng: number, lat: number, date = '2025-01-01'): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: id, date },
    geometry: { type: 'Point', coordinates: [lng, lat] },
  };
}

function line(id: string, coordinates: number[][]): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: id },
    geometry: { type: 'LineString', coordinates },
  };
}

function squarePlace(id: string, w: number, s: number, e: number, n: number) {
  return {
    type: 'Feature' as const,
    id,
    properties: { id, name: id },
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [w, s],
          [e, s],
          [e, n],
          [w, n],
          [w, s],
        ],
      ],
    },
  };
}

describe('area report', () => {
  it("counts an overlay's points inside and its lines in or crossing, in the year shown", () => {
    const collection: OverlayCollection = {
      type: 'FeatureCollection',
      features: [
        point('in', 1, 1),
        point('edge-out', 4.5, 1),
        point('old', 2, 2, '2024-06-01'),
        point('bad', NaN, 1),
        line('river', [
          [-1, 2],
          [5, 2],
        ]),
        line('far', [
          [6, 6],
          [7, 7],
        ]),
      ],
    };
    expect(featuresInShape(collection, area)).toBe(3);
    expect(
      featuresInShape(collection, area, drawnTest({ property: 'date', prefix: '2025' }, undefined)),
    ).toBe(1);
    const circle: AreaShape = { kind: 'circle', center: [1, 1], radiusKm: 20 };
    expect(featuresInShape(collection, circle)).toBe(1);
  });

  it('finds the places wholly and partly inside by their outlines, MultiPolygons too', () => {
    const collection: BoundaryCollection = {
      type: 'FeatureCollection',
      features: [
        squarePlace('A', 1, 1, 2, 2),
        squarePlace('B', 3, 3, 5, 5),
        squarePlace('C', 6, 6, 7, 7),
        {
          type: 'Feature',
          id: 'D',
          properties: { id: 'D', name: 'D' },
          geometry: {
            type: 'MultiPolygon',
            coordinates: [
              squarePlace('x', 0.5, 0.5, 1, 1).geometry.coordinates,
              squarePlace('y', 2.5, 2.5, 3, 3).geometry.coordinates,
            ],
          },
        },
        {
          type: 'Feature',
          id: 'E',
          properties: { id: 'E', name: 'E' },
          geometry: { type: 'Polygon', coordinates: [] },
        },
      ],
    };
    expect(placesInShape(collection, area)).toEqual({
      inside: ['A', 'D'],
      partly: ['B'],
      unknown: 1,
    });
  });

  it('finds the places of a tiled level by their boxes', () => {
    expect(
      placesInShapeByBounds(
        [
          { id: 'A', box: [1, 1, 2, 2] },
          { id: 'B', box: [3, 3, 5, 5] },
          { id: 'C', box: null },
          { id: 'D', box: [8, 8, 9, 9] },
        ],
        area,
      ),
    ).toEqual({ inside: ['A'], partly: ['B'], unknown: 1 });
  });

  it('lists places highest first, those without a value last', () => {
    const values = new Map([
      ['A', 5],
      ['B', 9],
      ['C', Number.NaN],
    ]);
    expect(placeValues(['D', 'C', 'A', 'B'], values)).toEqual([
      { id: 'B', value: 9 },
      { id: 'A', value: 5 },
      { id: 'C', value: null },
      { id: 'D', value: null },
    ]);
  });

  it('adds up only a count or an amount, in the published values', () => {
    expect(addable({ aggregation: 'sum' }, true)).toBe(true);
    expect(addable({ aggregation: 'none' }, true)).toBe(false);
    expect(addable({ aggregation: 'sum' }, false)).toBe(false);
    expect(addable({ aggregation: 'sum', categories: [{ code: 1, label: 'One' }] }, true)).toBe(
      false,
    );
    expect(addable(undefined, true)).toBe(false);
  });

  it('totals the values of the places given and says how many had none', () => {
    const values = new Map([
      ['A', 70],
      ['B', 30],
    ]);
    expect(totalOf(['A', 'B', 'C'], values)).toEqual({ total: 100, counted: 2, missing: 1 });
    expect(totalOf(['C'], values)).toBeNull();
  });

  it('counts live events inside', () => {
    const event = (lng: number, lat: number): LiveEvent => ({
      id: `${lng}`,
      lng,
      lat,
      time: 0,
      place: '',
      url: null,
      values: {},
    });
    expect(eventsInShape([event(1, 1), event(5, 5), event(3.9, 3.9)], area)).toBe(2);
  });
});
