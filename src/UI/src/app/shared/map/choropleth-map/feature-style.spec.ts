import {
  RATING,
  RATING_DARK,
  SEQUENTIAL_ORANGE,
  SEQUENTIAL_ORANGE_DARK,
} from '../../../core/theme/palette';
import { shownFilter, themedExpression } from './feature-style';
import { MapFeatureLayer } from './map-types';

describe('map colours in dark mode (D12)', () => {
  it('draws every palette colour of a layer expression in its dark counterpart, and nothing else', () => {
    const expression = [
      'case',
      ['==', ['typeof', ['get', 'level']], 'number'],
      ['step', ['get', 'level'], SEQUENTIAL_ORANGE[0], 10, RATING[3]],
      '#123456',
    ];
    expect(themedExpression(expression, 'light')).toEqual(expression);
    expect(themedExpression(expression, 'dark')).toEqual([
      'case',
      ['==', ['typeof', ['get', 'level']], 'number'],
      ['step', ['get', 'level'], SEQUENTIAL_ORANGE_DARK[0], 10, RATING_DARK[3]],
      '#123456',
    ]);
    expect(themedExpression(RATING[0], 'dark')).toBe(RATING_DARK[0]);
    expect(themedExpression(0.5, 'dark')).toBe(0.5);
  });
});

describe('feature layer year filter (ADR-0045)', () => {
  const layer = (filter?: MapFeatureLayer['filter']): MapFeatureLayer => ({
    id: 'fires',
    kind: 'point',
    data: { url: 'https://example.org/t.pmtiles', layer: 'fires' },
    color: '#000',
    describe: () => [],
    filter,
  });

  it('keeps the features whose property starts with the year, on tiles as on GeoJSON', () => {
    expect(shownFilter(layer({ property: 'date', prefix: '2019' }))).toEqual([
      '==',
      ['slice', ['to-string', ['get', 'date']], 0, 4],
      '2019',
    ]);
    expect(shownFilter(layer())).toBeUndefined();
  });
});
