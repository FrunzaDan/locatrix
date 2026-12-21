import { signal } from '@angular/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { OverlayCollection } from '../../../interfaces/catalog';
import { drawnPosition, FeatureLayers } from './feature-layers';
import { MapFeatureLayer } from './map-types';

describe('feature layers changed one at a time', () => {
  const LABELS = 'basemap-labels';
  const collection = (n = 0): OverlayCollection => ({
    type: 'FeatureCollection',
    features: Array.from({ length: n }, () => null as never),
  });
  const layer = (id: string, over: Partial<MapFeatureLayer> = {}): MapFeatureLayer => ({
    id,
    kind: 'point',
    data: collection(),
    color: '#000',
    describe: () => [],
    ...over,
  });
  const line = (id: string) => layer(id, { kind: 'line' });
  const area = (id: string) => layer(id, { kind: 'polygon' });

  /** A map that keeps its layers in drawing order, above and below one basemap label layer, and logs what is done. */
  function setup(first: readonly MapFeatureLayer[]) {
    let order = [LABELS];
    const sources = new Set<string>();
    let log: string[] = [];
    const place = (id: string, before?: string) => {
      const at = before === undefined ? order.length : order.indexOf(before);
      if (at < 0) {
        throw new Error(`No layer ${before} to draw ${id} under`);
      }
      order.splice(at, 0, id);
    };
    const map = {
      getStyle: () => ({
        layers: order.map((id) => ({ id, type: id === LABELS ? 'symbol' : 'circle' })),
      }),
      getLayer: (id: string) => (order.includes(id) ? { id } : undefined),
      getSource: (id: string) =>
        sources.has(id) ? { setData: () => log.push(`data ${id}`) } : undefined,
      addSource: (id: string) => {
        if (sources.has(id)) {
          throw new Error(`Source ${id} exists`);
        }
        sources.add(id);
        log.push(`+ ${id}`);
      },
      removeSource: (id: string) => {
        sources.delete(id);
        log.push(`- ${id}`);
      },
      addLayer: ({ id }: { id: string }, before?: string) => place(id, before),
      removeLayer: (id: string) => (order = order.filter((l) => l !== id)),
      moveLayer: (id: string, before?: string) => {
        order = order.filter((l) => l !== id);
        place(id, before);
        log.push(`move ${id}`);
      },
      setFilter: (id: string, filter: unknown) => {
        if (!id.endsWith('-highlight')) {
          log.push(`filter ${id} ${JSON.stringify(filter)}`);
        }
      },
    };
    const featureLayers = signal(first);
    const features = new FeatureLayers({
      featureLayers,
      selectedFeature: signal(null),
      theme: signal('light'),
    });
    const show = (layers: readonly MapFeatureLayer[]) => {
      log = [];
      featureLayers.set(layers);
      features.sync(map as unknown as MapLibreMap);
      return log.map((l) => l.replaceAll('lx-features-', ''));
    };
    show(first);
    return {
      show,
      features,
      sources,
      /** What is drawn, bottom first: a layer's id once, checking its map layers sit together. */
      drawn: () => {
        const ids = order.map((id) =>
          id.replace('lx-features-', '').replace(/-(main|outline|highlight)$/, ''),
        );
        return ids.filter((id, i) => id !== ids[i - 1]);
      },
    };
  }

  it('gives moved vehicles new data on a clock tick, adding and removing nothing', () => {
    const [trail, trains] = [line('trail'), layer('trains')];
    const { show } = setup([layer('stops'), trail, trains]);
    // The page may build the options and the tooltip function anew.
    const tick = show([
      layer('stops'),
      { ...trail, describe: () => ['new'] },
      { ...trains, data: collection(2) },
    ]);
    expect(tick.filter((l) => l.startsWith('data trains'))).toEqual(['data trains']);
    expect(tick.filter((l) => !l.startsWith('data'))).toEqual([]);
  });

  it('gives a live layer new data on a poll, with equal options built anew', () => {
    const live = (n: number) =>
      layer('live', { data: collection(n), sizeBy: { property: 'mag', domain: [2, 8] } });
    const stops = layer('stops');
    const { show } = setup([stops, live(1)]);
    expect(show([stops, live(2)])).toEqual(['data live']);
  });

  it('adds only the overlay switched on, in its place among the others', () => {
    const [grid, rivers, stops, live] = [area('grid'), line('rivers'), layer('stops'), layer('l')];
    const { show, drawn } = setup([grid, rivers, stops, live]);
    expect(drawn()).toEqual(['grid', 'rivers', LABELS, 'stops', 'l']);
    expect(show([grid, area('lakes'), rivers, stops, live])).toEqual(['+ lakes']);
    expect(show([grid, area('lakes'), rivers, stops, layer('dams'), live])).toContain('+ dams');
    expect(drawn()).toEqual(['grid', 'lakes', 'rivers', LABELS, 'stops', 'dams', 'l']);
  });

  it('removes only the overlay switched off, also the last one', () => {
    const [grid, stops, quakes] = [area('grid'), layer('stops'), layer('quakes')];
    const { show, drawn, sources } = setup([grid, stops, quakes]);
    expect(show([grid, quakes])).toEqual(['- stops']);
    expect(drawn()).toEqual(['grid', LABELS, 'quakes']);
    show([]);
    expect(drawn()).toEqual([LABELS]);
    expect(sources.size).toBe(0);
  });

  it('replaces only the overlay drawn differently, where it was', () => {
    const [a, b, c] = [layer('a'), layer('b'), layer('c')];
    const { show, drawn } = setup([a, b, c]);
    expect(show([a, { ...b, color: '#fff' }, c])).toEqual(['- b', '+ b']);
    expect(drawn()).toEqual([LABELS, 'a', 'b', 'c']);
    // Points that become an area move below the labels.
    expect(show([a, area('b'), c])).toEqual(['- b', '+ b']);
    expect(drawn()).toEqual(['b', LABELS, 'a', 'c']);
  });

  it('moves reordered layers without adding their sources again', () => {
    const [grid, lakes, a, b, c] = [
      area('grid'),
      area('lakes'),
      layer('a'),
      layer('b'),
      layer('c'),
    ];
    const { show, drawn } = setup([grid, lakes, a, b]);
    const log = show([lakes, grid, b, c, a]);
    expect(log.filter((l) => !l.startsWith('move'))).toEqual(['+ c']);
    expect(drawn()).toEqual(['lakes', 'grid', LABELS, 'b', 'c', 'a']);
  });

  it('shows another year of a tiled overlay by its filter, keeping its tiles', () => {
    const year = (prefix: string) =>
      layer('fires', {
        data: { url: 'https://x.test/f.pmtiles', layer: 'fires' },
        filter: { property: 'date', prefix },
      });
    const { show } = setup([year('2025')]);
    const log = show([year('2024')]);
    expect(log.length).toBe(1);
    expect(log[0]).toMatch(/^filter fires-main .*"2024"\]$/);
  });

  it('replaces a layer that goes from tiles to GeoJSON, and back, so never both are drawn', () => {
    const tiles = { url: 'https://x.test/f.pmtiles', layer: 'fires' };
    const { show, drawn } = setup([layer('fires', { data: tiles })]);
    expect(show([layer('fires')])).toEqual(['- fires', '+ fires']);
    expect(show([layer('fires', { data: tiles })])).toEqual(['- fires', '+ fires']);
    expect(drawn()).toEqual([LABELS, 'fires']);
  });

  it('adds every layer again after a reset, in the same order', () => {
    const layers = [area('grid'), line('rivers'), layer('a'), layer('b')];
    const { show, features, drawn } = setup(layers);
    features.reset();
    const log = show(layers);
    expect(log.filter((l) => l.startsWith('-')).length).toBe(4);
    expect(log.filter((l) => l.startsWith('+')).length).toBe(4);
    expect(drawn()).toEqual(['grid', 'rivers', LABELS, 'a', 'b']);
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
