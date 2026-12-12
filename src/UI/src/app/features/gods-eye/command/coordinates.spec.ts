import { BoundaryCollection, BoundaryFeature } from '../../../interfaces/geography';
import { coordinateText, inBox, parseCoordinates, placeAt } from './coordinates';

describe('command coordinates', () => {
  it('reads decimal lat, lng with a comma, a semicolon or a space between', () => {
    expect(parseCoordinates('45.75, 21.23')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('45.75,21.23')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('  45.75 21.23  ')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('45.75;21.23')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('-33.9, -70.6')).toEqual({ lat: -33.9, lng: -70.6 });
    expect(parseCoordinates('46, 25')).toEqual({ lat: 46, lng: 25 });
  });

  it('reads comma decimals split by a space or a semicolon', () => {
    expect(parseCoordinates('45,75 21,23')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('45,75; 21,23')).toEqual({ lat: 45.75, lng: 21.23 });
  });

  it('reads degrees with N, S, E, W (and V, Romanian west), as the search line writes them', () => {
    expect(parseCoordinates('45.75000° N, 21.23000° E')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('45.75 S 21.23 W')).toEqual({ lat: -45.75, lng: -21.23 });
    expect(parseCoordinates('45,75° N 21,23° V')).toEqual({ lat: 45.75, lng: -21.23 });
  });

  it('reads back what the Romanian build writes: comma decimals, a comma after the N or S letter', () => {
    expect(parseCoordinates('45,74887° N, 21,22724° E')).toEqual({
      lat: 45.74887,
      lng: 21.22724,
    });
    expect(parseCoordinates('1,5° S, 70,25° V')).toEqual({ lat: -1.5, lng: -70.25 });
    // Without a letter a comma stays the decimal mark, so "45,75, 21,23" is no pair.
    expect(parseCoordinates('45,75, 21,23')).toBeNull();
  });

  it('reads geo: URIs, without altitude or parameters', () => {
    expect(parseCoordinates('geo:45.75,21.23')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('GEO:45.75,21.23,120;u=35')).toEqual({ lat: 45.75, lng: 21.23 });
    expect(parseCoordinates('geo:-1.5,30?z=12')).toEqual({ lat: -1.5, lng: 30 });
  });

  it('refuses names, single numbers and points off the Earth', () => {
    for (const text of [
      'Cluj',
      '45.75',
      '1 Decembrie',
      '',
      'geo:',
      '95, 20',
      '45, 190',
      '45 21 3',
    ]) {
      expect(parseCoordinates(text), text).toBeNull();
    }
  });

  it('writes a point with five decimals and its hemispheres', () => {
    expect(coordinateText({ lat: 45.75, lng: 21.23 })).toBe('45.75000° N, 21.23000° E');
    expect(coordinateText({ lat: -1.5, lng: -70.25 })).toBe('1.50000° S, 70.25000° W');
  });

  it('says whether a point is in a box, edges included', () => {
    const box = [20, 43, 30, 48] as const;
    expect(inBox({ lat: 45, lng: 25 }, box)).toBe(true);
    expect(inBox({ lat: 43, lng: 20 }, box)).toBe(true);
    expect(inBox({ lat: 50, lng: 25 }, box)).toBe(false);
  });

  describe('placeAt', () => {
    const square = (id: string, x0: number, y0: number, size: number): BoundaryFeature => ({
      type: 'Feature',
      id,
      properties: { id, name: id },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [x0, y0],
            [x0 + size, y0],
            [x0 + size, y0 + size],
            [x0, y0 + size],
            [x0, y0],
          ],
        ],
      },
    });
    // A 10 × 10 square with a 2 × 2 hole, and an islet.
    const holed: BoundaryFeature = {
      type: 'Feature',
      id: 'ring',
      properties: { id: 'ring', name: 'ring' },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [10, 10],
              [20, 10],
              [20, 20],
              [10, 20],
              [10, 10],
            ],
            [
              [14, 14],
              [16, 14],
              [16, 16],
              [14, 16],
              [14, 14],
            ],
          ],
          [
            [
              [30, 30],
              [31, 30],
              [31, 31],
              [30, 31],
              [30, 30],
            ],
          ],
        ],
      },
    };
    const places: BoundaryCollection = {
      type: 'FeatureCollection',
      features: [square('A', 0, 0, 2), square('B', 2, 0, 2), holed],
    };

    it('finds the polygon that holds the point', () => {
      expect(placeAt({ lng: 1, lat: 1 }, places)).toBe('A');
      expect(placeAt({ lng: 3, lat: 1 }, places)).toBe('B');
      expect(placeAt({ lng: 30.5, lat: 30.5 }, places)).toBe('ring');
      expect(placeAt({ lng: 12, lat: 12 }, places)).toBe('ring');
    });

    it('never guesses the nearest: outside every polygon or in a hole holds none', () => {
      expect(placeAt({ lng: 5, lat: 5 }, places)).toBeNull();
      expect(placeAt({ lng: 15, lat: 15 }, places)).toBeNull();
      expect(placeAt({ lng: -0.001, lat: 1 }, places)).toBeNull();
    });
  });
});
