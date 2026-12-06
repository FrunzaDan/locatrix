import { isTiled } from './map-types';
import { boundarySource, layerSource } from './map-sources';

describe('map boundary sources', () => {
  const tiles = { url: 'https://example.org/data/geo/XX/boundaries-lau.pmtiles', layer: 'lau' };

  it('reads tiled boundaries through the pmtiles protocol, promoting the id for feature-state', () => {
    expect(isTiled(tiles)).toBe(true);
    expect(boundarySource(tiles, 'Test boundaries')).toEqual({
      type: 'vector',
      url: 'pmtiles://https://example.org/data/geo/XX/boundaries-lau.pmtiles',
      promoteId: 'id',
      attribution: 'Test boundaries',
    });
    expect(layerSource('lx-boundaries', tiles)).toEqual({
      source: 'lx-boundaries',
      'source-layer': 'lau',
    });
  });

  it('keeps GeoJSON boundaries as a GeoJSON source without a source layer', () => {
    const collection = { type: 'FeatureCollection' as const, features: [] };
    expect(isTiled(collection)).toBe(false);
    expect(boundarySource(collection, '')).toEqual({
      type: 'geojson',
      data: collection,
      promoteId: 'id',
      attribution: '',
    });
    expect(layerSource('lx-boundaries', null)).toEqual({ source: 'lx-boundaries' });
  });
});
