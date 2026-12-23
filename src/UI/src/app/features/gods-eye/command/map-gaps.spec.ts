import { featureNamer, WrittenView } from '../../../core/stores/country-content';
import { OverlayCollection } from '../../../interfaces/catalog';
import { layerGaps, noneAt } from './map-gaps';

const view: WrittenView = {
  text: (key) =>
    ({ shops: 'Volunteers map the shops.', 'Unnamed shop': 'Magazin fără nume' })[key] ?? '',
  figures: [],
};

function file(...places: (string | null)[]): OverlayCollection {
  return {
    type: 'FeatureCollection',
    features: places.map((uat, i) => ({
      type: 'Feature' as const,
      id: `s${i}`,
      properties: { id: `s${i}`, name: i === 0 ? 'Unnamed shop' : 'Shop', uat },
      geometry: { type: 'Point' as const, coordinates: [0, 0] },
    })),
  };
}

describe('layerGaps', () => {
  it('knows only the layers the country lists', () => {
    expect(layerGaps(view, 'shops')).toEqual({
      why: 'Volunteers map the shops.',
      counts: [],
      missing: '',
    });
    expect(layerGaps(view, 'fires')).toBeNull();
    expect(layerGaps(undefined, 'shops')).toBeNull();
  });
});

describe('noneAt', () => {
  const levelOf = (id: string) => (id.startsWith('T') ? 'lau' : undefined);

  it('is true only where the layer names localities of that level and none is the place', () => {
    expect(noneAt(file('T1', 'T2'), { id: 'T3', level: 'lau' }, levelOf)).toBe(true);
    expect(noneAt(file('T1', 'T2'), { id: 'T2', level: 'lau' }, levelOf)).toBe(false);
    // A county is no locality: its towns may have some.
    expect(noneAt(file('T1', 'T2'), { id: 'C', level: 'nuts3' }, levelOf)).toBe(false);
    expect(noneAt(file(null), { id: 'T3', level: 'lau' }, levelOf)).toBe(false);
  });
});

describe('featureNamer', () => {
  it('puts the country’s words in place of the build’s name for an unnamed feature, once per file', () => {
    const named = featureNamer(view);
    const shops = file('T1', 'T2');
    expect(named(shops).features.map((f) => f.properties.name)).toEqual([
      'Magazin fără nume',
      'Shop',
    ]);
    expect(named(shops)).toBe(named(shops));
    expect(shops.features[0].properties.name).toBe('Unnamed shop');
  });

  it('leaves a file with names, or without the country’s words, as it is', () => {
    const shops = file('T1');
    expect(featureNamer(undefined)(shops)).toBe(shops);
    const other = { ...shops, features: shops.features.slice(1) };
    expect(featureNamer(view)(other)).toBe(other);
  });
});
