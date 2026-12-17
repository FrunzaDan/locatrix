import { signal } from '@angular/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { drawnPosition, FeatureLayers, onlyFeaturesChanged } from './feature-layers';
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

describe('feature layers on the map after the fill was re-added', () => {
  const point = (id: string): MapFeatureLayer => ({
    id,
    kind: 'point',
    data: { type: 'FeatureCollection', features: [] },
    color: '#000',
    describe: () => [],
  });

  /** A map that keeps only which layers and sources it has. */
  function fakeMap() {
    const layers = new Set<string>();
    const sources = new Set<string>();
    const map = {
      getStyle: () => ({ layers: [] }),
      getLayer: (id: string) => (layers.has(id) ? { id } : undefined),
      getSource: (id: string) => (sources.has(id) ? { id } : undefined),
      addLayer: (layer: { id: string }) => layers.add(layer.id),
      addSource: (id: string) => sources.add(id),
      removeLayer: (id: string) => layers.delete(id),
      removeSource: (id: string) => sources.delete(id),
      setFilter: () => undefined,
    };
    return { map: map as unknown as MapLibreMap, layers, sources };
  }

  it("removes a layer switched off in the same change that re-added the fill (a scene's points on Leave)", () => {
    const featureLayers = signal<readonly MapFeatureLayer[]>([point('hospitals')]);
    const features = new FeatureLayers({
      featureLayers,
      selectedFeature: signal(null),
      theme: signal('light'),
    });
    const { map, layers, sources } = fakeMap();
    features.sync(map);
    expect([...layers].some((l) => l.includes('hospitals'))).toBe(true);

    featureLayers.set([]);
    features.reset();
    features.sync(map);

    expect([...layers]).toEqual([]);
    expect([...sources]).toEqual([]);
  });

  it('adds the layers again after a reset, once each', () => {
    const featureLayers = signal<readonly MapFeatureLayer[]>([point('stations')]);
    const features = new FeatureLayers({
      featureLayers,
      selectedFeature: signal(null),
      theme: signal('light'),
    });
    const { map, layers, sources } = fakeMap();
    features.sync(map);
    features.reset();
    features.sync(map);

    expect(sources.size).toBe(1);
    expect([...layers].filter((l) => l.includes('stations')).length).toBe(layers.size);
    expect(layers.size).toBeGreaterThan(0);
  });
});

describe("a drawn point's position (wave A)", () => {
  it('reads a point and rounds it like the pointer', () => {
    expect(drawnPosition({ geometry: { type: 'Point', coordinates: [26.1234567, 44.4] } })).toEqual(
      [26.12346, 44.4],
    );
  });

  it('gives none for lines, missing or broken coordinates', () => {
    expect(
      drawnPosition({ geometry: { type: 'LineString', coordinates: [[0, 0]] } }),
    ).toBeUndefined();
    expect(drawnPosition({ geometry: null })).toBeUndefined();
    expect(drawnPosition({ geometry: { type: 'Point', coordinates: ['a', 1] } })).toBeUndefined();
  });
});
