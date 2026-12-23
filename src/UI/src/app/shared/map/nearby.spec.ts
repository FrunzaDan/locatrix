import { OverlayCollection, OverlayFeature } from '../../interfaces/catalog';
import { testOverlay } from '../../testing/fake-data-source';
import { distanceKm, distanceToBoxKm } from '../live/live-near';
import {
  Box,
  DEFAULT_NEARBY_KM,
  isListable,
  nearestOfKinds,
  NEARBY_FIRST,
  NEARBY_MORE,
  NEARBY_RADII_KM,
  nearbyRadius,
  pointBox,
  pointDetail,
  pointPosition,
  pointsNear,
  shownCount,
} from './nearby';
import { drawnTest } from './overlay-kinds';
import { yearFilter } from './overlay-time';

function point(
  id: string,
  lng: unknown,
  lat: unknown,
  extra: Readonly<Record<string, string | number | null>> = {},
): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: `Point ${id}`, ...extra },
    geometry: { type: 'Point', coordinates: [lng, lat] },
  };
}

function collection(...features: OverlayFeature[]): OverlayCollection {
  return { type: 'FeatureCollection', features };
}

/** A small box around (24.0, 46.0): about 1.5 km by 2.2 km. */
const BOX: Box = [23.99, 45.99, 24.01, 46.01];

describe('straight-line distance (haversine)', () => {
  it('measures a known pair: Paris to London is about 343.6 km', () => {
    // Notre-Dame (48.8566 N, 2.3522 E) to Charing Cross (51.5074 N, 0.1278 W); great circle on the mean radius.
    expect(distanceKm(48.8566, 2.3522, 51.5074, -0.1278)).toBeCloseTo(343.56, 1);
  });

  it('gives one degree of latitude along a meridian as πR/180 (111.195 km)', () => {
    expect(distanceKm(45, 24, 46, 24)).toBeCloseTo(111.195, 2);
    expect(distanceKm(46, 24, 45, 24)).toBeCloseTo(111.195, 2);
    expect(distanceKm(45, 24, 45, 24)).toBe(0);
  });

  it('is 0 inside the box and measured to its nearest edge outside', () => {
    expect(distanceToBoxKm(46, 24, BOX)).toBe(0);
    // Straight north of the box's top edge by 0.09°: the same as along the meridian.
    expect(distanceToBoxKm(46.1, 24, BOX)).toBeCloseTo(distanceKm(46.01, 24, 46.1, 24), 6);
  });
});

describe('nearestOfKinds', () => {
  const stops = testOverlay({
    id: 'xx-stops',
    title: 'Stops',
    style: {
      colorBy: 'kind',
      categories: [
        { value: 'bus', label: 'Bus stop' },
        { value: 'bus-station', label: 'Bus station' },
        { value: 'tram', label: 'Tram stop' },
      ],
    },
  });

  it('gives the nearest of each kind of thing whatever the distance, nearest first', () => {
    const found = nearestOfKinds(
      stops,
      collection(
        point('tram', 24, 48, { kind: 'tram' }),
        point('bus-far', 24, 46.3, { kind: 'bus' }),
        point('station', 24, 46.1, { kind: 'bus-station' }),
        point('lost', null, 46, { kind: 'tram' }),
      ),
      [24, 46],
    );
    expect(found.map((f) => [f.kind, f.point.id, f.icon])).toEqual([
      ['Bus stop / Bus station', 'station', 'directions_bus'],
      ['Tram stop', 'tram', 'tram'],
    ]);
    expect(found[0].point.km).toBeCloseTo(distanceKm(46, 24, 46.1, 24), 6);
  });

  it('gives one row to a layer whose kinds are the same thing, under its title', () => {
    const info = testOverlay({ id: 'xx-pharmacies', title: 'Pharmacies' });
    const found = nearestOfKinds(
      info,
      collection(point('a', 24, 46.2, { kind: 'climate' }), point('b', 24, 46.1)),
      [24, 46],
    );
    expect(found.map((f) => [f.kind, f.point.id])).toEqual([['Pharmacies', 'b']]);
    expect(nearestOfKinds(info, collection(), [24, 46])).toEqual([]);
  });
});

describe('pointsNear', () => {
  const info = testOverlay();

  it('keeps the points within the radius, nearest first, with their distance', () => {
    const result = pointsNear(
      info,
      collection(
        point('far', 24, 46.2), // ~21 km north of the box
        point('in', 24.005, 46.005, { kind: 'climate' }),
        point('near', 24, 46.05), // ~4.4 km north
        point('out', 24, 46.5), // ~54 km
      ),
      BOX,
      10,
    );
    expect(result.points.map((p) => p.id)).toEqual(['in', 'near']);
    expect(result.points[0].km).toBe(0);
    expect(result.points[1].km).toBeCloseTo(distanceKm(46.01, 24, 46.05, 24), 6);
    expect(result.points[0].detail).toBe('Climate');
    expect(result.unplaced).toBe(0);
  });

  it('includes a point exactly at the radius and widens with a larger one', () => {
    const features = collection(point('a', 24, 46.2), point('b', 24, 46.05));
    expect(pointsNear(info, features, BOX, 25).points.map((p) => p.id)).toEqual(['b', 'a']);
    const edge = distanceToBoxKm(46.2, 24, BOX);
    expect(pointsNear(info, features, BOX, edge).points.map((p) => p.id)).toEqual(['b', 'a']);
    expect(pointsNear(info, features, BOX, 5).points.map((p) => p.id)).toEqual(['b']);
  });

  it('orders equal distances by name, then id, whatever the file order', () => {
    const features = collection(
      { ...point('z', 24, 46), properties: { id: 'z', name: 'Beta' } },
      { ...point('y', 24.001, 46), properties: { id: 'y', name: 'Alpha' } },
      { ...point('x', 24.002, 46), properties: { id: 'x', name: 'Alpha' } },
    );
    expect(pointsNear(info, features, BOX, 5).points.map((p) => p.id)).toEqual(['x', 'y', 'z']);
  });

  it('counts features without a usable position instead of guessing one', () => {
    const line: OverlayFeature = {
      ...point('line', 24, 46),
      geometry: {
        type: 'LineString',
        coordinates: [
          [24, 46],
          [24.1, 46.1],
        ],
      },
    };
    const result = pointsNear(
      info,
      collection(point('ok', 24, 46), point('nan', Number.NaN, 46), point('text', '24', 46), line),
      BOX,
      10,
    );
    expect(result.points.map((p) => p.id)).toEqual(['ok']);
    expect(result.unplaced).toBe(3);
  });

  it('keeps only the year the map shows for an overlay by year, and says the date', () => {
    const quakes = testOverlay({
      id: 'xx-quakes',
      period: '2024–2025',
      properties: [{ id: 'time', name: 'Time', kind: 'date' }],
      style: {},
      time: { property: 'time', resolution: 'year' },
    });
    const features = collection(
      point('old', 24, 46, { time: '2024-03-04T19:21:54Z' }),
      point('new', 24, 46, { time: '2025-01-05T12:37:47Z' }),
    );
    const result = pointsNear(
      quakes,
      features,
      BOX,
      5,
      drawnTest(yearFilter(quakes, '2025'), undefined),
    );
    expect(result.points.map((p) => p.id)).toEqual(['new']);
    expect(result.points[0].detail).toContain('2025');
    expect(pointsNear(quakes, features, BOX, 5).points).toHaveLength(2);
  });
});

describe('nearby helpers', () => {
  it('lists only point overlays the app reads as GeoJSON', () => {
    expect(isListable(testOverlay())).toBe(true);
    expect(isListable(testOverlay({ geometry: 'polygon' }))).toBe(false);
    expect(
      isListable(testOverlay({ tiles: { path: 'x.pmtiles', layer: 'x', minZoom: 0, maxZoom: 9 } })),
    ).toBe(false);
  });

  it('reads a point position and refuses anything else', () => {
    expect(pointPosition(point('a', 24, 46))).toEqual([24, 46]);
    expect(pointPosition(point('b', 24, 91))).toBeNull();
    expect(pointPosition(point('c', null, 46))).toBeNull();
  });

  it('gives no detail for a point without a category', () => {
    expect(pointDetail(testOverlay(), point('a', 24, 46, { kind: null }))).toBeNull();
    expect(pointDetail(testOverlay(), point('a', 24, 46, { kind: 'synoptic' }))).toBe('Synoptic');
  });

  it('offers 5, 10, 25, 50 and 100 km, 10 by default', () => {
    expect(NEARBY_RADII_KM).toEqual([5, 10, 25, 50, 100]);
    expect(DEFAULT_NEARBY_KM).toBe(10);
    expect(nearbyRadius(100)).toBe(100);
    expect(nearbyRadius(50)).toBe(50);
  });

  it('measures from a point (a box of zero size) and leaves the selected feature out', () => {
    const origin = pointBox([24, 46]);
    expect(origin).toEqual([24, 46, 24, 46]);
    const features = collection(
      point('self', 24, 46),
      point('near', 24, 46.05), // ~5.6 km
      point('far', 24, 46.2), // ~22 km
    );
    const all = pointsNear(testOverlay(), features, origin, 10);
    expect(all.points.map((p) => p.id)).toEqual(['self', 'near']);
    expect(all.points[0].km).toBe(0);
    expect(all.points[1].km).toBeCloseTo(distanceKm(46, 24, 46.05, 24), 6);
    const others = pointsNear(testOverlay(), features, origin, 10, undefined, 'self');
    expect(others.points.map((p) => p.id)).toEqual(['near']);
    expect(pointsNear(testOverlay(), features, origin, 25, undefined, 'self').points).toHaveLength(
      2,
    );
  });

  it('falls back to the default radius for one not offered', () => {
    expect(nearbyRadius(5)).toBe(5);
    expect(nearbyRadius(25)).toBe(25);
    expect(nearbyRadius(7)).toBe(DEFAULT_NEARBY_KM);
    expect(nearbyRadius(null)).toBe(10);
  });

  it('shows the first points, then more on each press, never more than there are', () => {
    expect(shownCount(3, 0)).toBe(3);
    expect(shownCount(500, 0)).toBe(NEARBY_FIRST);
    expect(shownCount(500, 1)).toBe(NEARBY_FIRST + NEARBY_MORE);
    expect(shownCount(30, 2)).toBe(30);
  });
});
