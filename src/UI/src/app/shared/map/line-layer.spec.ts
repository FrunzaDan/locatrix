import {
  drawOrder,
  FIXED_LINE_WIDTH,
  hitBox,
  LINE_WIDTH,
  lineCount,
  lineWidth,
  opensCard,
  pickedCardFeature,
} from './line-layer';

describe('line overlays', () => {
  it('draws areas, then lines, then points', () => {
    const kinds = (['point', 'line', 'polygon'] as const)
      .slice()
      .sort((a, b) => drawOrder(a) - drawOrder(b));
    expect(kinds).toEqual(['polygon', 'line', 'point']);
  });

  it('opens a card for points and lines, not for areas', () => {
    expect(opensCard('point')).toBe(true);
    expect(opensCard('line')).toBe(true);
    expect(opensCard('polygon')).toBe(false);
  });

  it('searches a few pixels around the pointer for points and lines only', () => {
    expect(hitBox('line', { x: 10, y: 20 })).toEqual([
      [7, 17],
      [13, 23],
    ]);
    expect(hitBox('point', { x: 10, y: 20 })).toEqual([
      [6, 16],
      [14, 24],
    ]);
    expect(hitBox('polygon', { x: 10, y: 20 })).toEqual([
      [10, 20],
      [10, 20],
    ]);
  });

  it('widens lines linearly over the size domain, or draws them at a fixed width', () => {
    expect(lineWidth(undefined)).toBe(FIXED_LINE_WIDTH);
    expect(lineWidth(undefined, 3)).toBe(FIXED_LINE_WIDTH + 3);
    expect(lineWidth({ property: 'lengthKm', domain: [10, 500] })).toEqual([
      'interpolate',
      ['linear'],
      ['coalesce', ['to-number', ['get', 'lengthKm']], 10],
      10,
      LINE_WIDTH[0],
      500,
      LINE_WIDTH[1],
    ]);
  });

  it('counts lines in the plural form of the language', () => {
    expect(lineCount(1)).toBe('1 line');
    expect(lineCount(4917)).toBe('4,917 lines');
  });

  it('builds the card feature of a tiled pick from the tile properties', () => {
    const feature = pickedCardFeature({
      featureId: 'RO8-1-0-0-0-0-0',
      properties: { id: 'RO8-1-0-0-0-0-0', name: 'Olt', lengthKm: 637.4 },
    });
    expect(feature).toEqual({
      id: 'RO8-1-0-0-0-0-0',
      properties: { id: 'RO8-1-0-0-0-0-0', name: 'Olt', lengthKm: 637.4 },
    });
    expect(pickedCardFeature({ featureId: 'x', properties: {} }).properties.name).toBe('x');
  });

  it('keeps a tiled point pick at the position it was drawn (wave A, nearby from a point)', () => {
    const feature = pickedCardFeature({
      featureId: 'f1',
      properties: { id: 'f1', name: 'Fire' },
      position: [26.1, 44.43],
    });
    expect(feature.geometry).toEqual({ type: 'Point', coordinates: [26.1, 44.43] });
    expect(pickedCardFeature({ featureId: 'x', properties: {} }).geometry).toBeUndefined();
  });
});
