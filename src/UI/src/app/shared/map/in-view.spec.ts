import { OverlayCollection, OverlayFeature } from '../../interfaces/catalog';
import { MapBounds, MapFeatureLayer } from './choropleth-map/map-types';
import { drawnTest } from './overlay-kinds';
import {
  boxesMeet,
  countInView,
  featureInView,
  layerCountsInView,
  overlayFeatureBounds,
} from './in-view';

function point(id: string, lng: unknown, lat: unknown, date?: string): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: id, ...(date ? { date } : {}) },
    geometry: { type: 'Point', coordinates: [lng, lat] },
  };
}

function line(id: string, coordinates: readonly (readonly number[])[]): OverlayFeature {
  return {
    type: 'Feature',
    id,
    properties: { id, name: id },
    geometry: { type: 'LineString', coordinates },
  };
}

function collection(...features: OverlayFeature[]): OverlayCollection {
  return { type: 'FeatureCollection', features };
}

const VIEW: MapBounds = [20, 44, 22, 46];

describe('in view (wave A)', () => {
  it('takes the bounds of any geometry and none without finite coordinates', () => {
    expect(overlayFeatureBounds(point('a', 21, 45))).toEqual([21, 45, 21, 45]);
    expect(
      overlayFeatureBounds(
        line('l', [
          [19, 43],
          [23, 47],
        ]),
      ),
    ).toEqual([19, 43, 23, 47]);
    expect(overlayFeatureBounds(point('x', 'a', null))).toBeNull();
    expect(overlayFeatureBounds(point('n', Number.NaN, 45))).toBeNull();
  });

  it('meets boxes edge to edge, and not apart', () => {
    expect(boxesMeet([0, 0, 1, 1], [1, 1, 2, 2])).toBe(true);
    expect(boxesMeet([0, 0, 1, 1], [1.01, 0, 2, 1])).toBe(false);
  });

  it('counts a point inside the view, a line crossing it, and nothing outside', () => {
    expect(featureInView(point('in', 21, 45), VIEW)).toBe(true);
    expect(featureInView(point('out', 25, 45), VIEW)).toBe(false);
    expect(
      featureInView(
        line('across', [
          [19, 45],
          [23, 45],
        ]),
        VIEW,
      ),
    ).toBe(true);
    expect(
      countInView(collection(point('a', 21, 45), point('b', 30, 45), point('c', 'x', 45)), VIEW),
    ).toBe(1);
  });

  it('counts only the year shown', () => {
    const c = collection(point('a', 21, 45, '2024-03-01'), point('b', 21, 45, '2025-01-02'));
    expect(countInView(c, VIEW, drawnTest({ property: 'date', prefix: '2025' }, undefined))).toBe(
      1,
    );
  });

  it('gives tiled layers and a map without a view no count', () => {
    const base = { kind: 'point', color: '#000', describe: () => [] } as const;
    const layers: MapFeatureLayer[] = [
      { ...base, id: 'json', data: collection(point('a', 21, 45)) },
      { ...base, id: 'tiles', data: { url: 'https://x/y.pmtiles', layer: 'y' } },
    ];
    expect([...layerCountsInView(layers, VIEW)]).toEqual([
      ['json', 1],
      ['tiles', null],
    ]);
    expect([...layerCountsInView(layers, null)]).toEqual([
      ['json', null],
      ['tiles', null],
    ]);
  });
});
