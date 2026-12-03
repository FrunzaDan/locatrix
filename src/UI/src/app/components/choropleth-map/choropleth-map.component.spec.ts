import {
  boundarySource,
  isTiled,
  layerSource,
  valueTooltipLines,
} from './choropleth-map.component';

describe('map tooltip text', () => {
  const format = (v: number) => `${v.toLocaleString('en-GB')} people`;

  it('says the source flag of a value in words', () => {
    expect(valueTooltipLines(100, 'provisional', format, undefined)).toEqual([
      '100 people (provisional)',
    ]);
    expect(valueTooltipLines(100, null, format, undefined)).toEqual(['100 people']);
    expect(valueTooltipLines(undefined, 'provisional', format, undefined)).toEqual(['No data']);
  });

  it('keeps the better/worse line under a flagged value', () => {
    const reference = { value: 300, label: 'Testland', direction: 'higher-is-better' as const };
    const [value, verdict] = valueTooltipLines(100, 'estimated', format, reference);
    expect(value).toBe('100 people (estimated)');
    expect(verdict).toContain('Testland');
    expect(verdict).toContain('(300 people)');
  });
});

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
