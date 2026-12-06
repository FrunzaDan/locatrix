import { onlyFeaturesChanged } from './feature-layers';
import { MapFeatureLayer } from './map-types';

describe('feature layers kept or rebuilt', () => {
  const geo = (id: string, n = 0): MapFeatureLayer => ({
    id,
    kind: 'point',
    data: { type: 'FeatureCollection', features: Array.from({ length: n }, () => null as never) },
    color: '#000',
    describe: () => [],
  });

  it('keeps the layers when only their features changed (trains moving)', () => {
    const a = geo('trains', 1);
    expect(onlyFeaturesChanged([a], [{ ...a, data: geo('trains', 2).data }])).toBe(true);
  });

  it('rebuilds when the last overlay is switched off, so it does not stay drawn', () => {
    expect(onlyFeaturesChanged([geo('stations')], [])).toBe(false);
  });

  it('rebuilds when the last of several overlays is switched off', () => {
    const a = geo('stations');
    expect(onlyFeaturesChanged([a, geo('quakes')], [a])).toBe(false);
  });

  it('rebuilds when an overlay is switched on', () => {
    const a = geo('stations');
    expect(onlyFeaturesChanged([a], [a, geo('quakes')])).toBe(false);
    expect(onlyFeaturesChanged([], [a])).toBe(false);
  });
});
