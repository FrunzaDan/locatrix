import { OverlayCollection, OverlayFeature } from '../../interfaces/catalog';
import { testOverlay } from '../../testing/fake-data-source';
import { layerTest } from './choropleth-map/feature-kinds';
import { MapFeatureLayer } from './choropleth-map/map-types';
import {
  drawnCount,
  drawnTest,
  formatHiddenKinds,
  hiddenKindProblems,
  hiddenKinds,
  kindCounts,
  kindsShownText,
  parseHiddenKinds,
} from './overlay-kinds';

const feature = (id: string, kind: string | null, date = '2025-01-01'): OverlayFeature => ({
  type: 'Feature',
  id,
  properties: { id, name: id, kind, date },
  geometry: { type: 'Point', coordinates: [0, 0] },
});
const FILE: OverlayCollection = {
  type: 'FeatureCollection',
  features: [feature('a', 'synoptic'), feature('b', 'climate', '2024-05-01'), feature('c', null)],
};
const ids = (test: ((f: OverlayFeature) => boolean) | undefined) =>
  FILE.features.filter(test ?? (() => true)).map((f) => f.id);

describe('overlay kinds', () => {
  it('reads what it writes, with the separators inside a value and the kind "none"', () => {
    const hidden = new Map([
      ['xx-a', ['bus', 'A,B~C 50%', '']],
      ['xx-b', ['5000+']],
    ]);
    const text = formatHiddenKinds(hidden)!;
    expect(text).toBe('xx-a:bus~A%2CB%7EC 50%25~,xx-b:5000+');
    expect(parseHiddenKinds(text)).toEqual(hidden);
  });

  it('writes nothing for nothing, and skips parts that name no overlay', () => {
    expect(formatHiddenKinds(new Map([['xx-a', []]]))).toBeNull();
    expect([...parseHiddenKinds(null), ...parseHiddenKinds('nope,:bus,')]).toEqual([]);
  });

  it('draws the year shown without the kinds switched off; "" is a feature without a kind', () => {
    const info = testOverlay();
    expect(drawnTest(undefined, hiddenKinds(info, []))).toBeUndefined();
    expect(ids(drawnTest(undefined, hiddenKinds(info, ['climate'])))).toEqual(['a', 'c']);
    expect(ids(drawnTest(undefined, hiddenKinds(info, [''])))).toEqual(['a', 'b']);
    const year = { property: 'date', prefix: '2025' };
    expect(ids(drawnTest(year, hiddenKinds(info, ['synoptic'])))).toEqual(['c']);
    expect(drawnCount(FILE, year, hiddenKinds(info, ['synoptic']))).toBe(1);
    expect(drawnCount(FILE, year, undefined)).toBe(2);
    expect(drawnCount(FILE, undefined, undefined)).toBe(3);
  });

  it("follows a map layer's rule: the colour's categories, else the icon's", () => {
    const layer: MapFeatureLayer = {
      id: 'xx',
      kind: 'point',
      data: FILE,
      color: { property: 'kind', colors: {}, fallback: '#000000' },
      hidden: ['climate'],
      describe: () => [],
    };
    expect(ids(layerTest(layer))).toEqual(['a', 'c']);
    const icon = { property: 'kind', icons: {}, fallback: null };
    expect(ids(layerTest({ ...layer, color: '#000000', icon }))).toEqual(['a', 'c']);
    expect(layerTest({ ...layer, color: '#000000' })).toBeUndefined();
  });

  it('names the parts of a link that switch nothing off', () => {
    expect(hiddenKindProblems('xx-stations:synoptic~nope~,xx-off:bus', [testOverlay()])).toEqual([
      'xx-stations:nope',
      'xx-off:bus',
    ]);
  });

  it('says how many kinds are shown, only while some are not', () => {
    const kinds = [{ value: 'a' }, { value: 'b' }, { value: '' }];
    expect(kindsShownText({ kinds, hidden: [] })).toBeNull();
    expect(kindsShownText({ kinds, hidden: ['b'] })).toBe('kinds shown: 2 of 3');
  });

  it('counts no kind the year shown has nothing of, on or off', () => {
    const kinds = [
      { value: 'a', count: 2 },
      { value: 'b', count: 1 },
      { value: 'c', count: 0 },
    ];
    expect(kindsShownText({ kinds, hidden: ['b'] })).toBe('kinds shown: 1 of 2');
    expect(kindsShownText({ kinds, hidden: ['b', 'c'] })).toBe('kinds shown: 1 of 2');
    expect(kindsShownText({ kinds, hidden: ['c'] })).toBeNull();
  });

  it('counts the features of each kind, in all or in one year', () => {
    expect([...kindCounts(FILE, 'kind')]).toEqual([
      ['synoptic', 1],
      ['climate', 1],
      ['', 1],
    ]);
    expect([...kindCounts(FILE, 'kind', { property: 'date', prefix: '2024' })]).toEqual([
      ['climate', 1],
    ]);
  });
});
