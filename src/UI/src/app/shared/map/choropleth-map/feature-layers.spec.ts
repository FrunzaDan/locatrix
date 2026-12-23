import { signal } from '@angular/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import { drawnPosition, FeatureLayers, selectedPosition } from './feature-layers';
import { MapFeatureLayer, MapFeatureRef } from './map-types';

const point = (id: string, lng = 25, kind: string | null = null): OverlayFeature => ({
  type: 'Feature',
  id,
  properties: { id, name: id, kind },
  geometry: { type: 'Point', coordinates: [lng, 45] },
});
const collectionOf = (...features: OverlayFeature[]): OverlayCollection => ({
  type: 'FeatureCollection',
  features,
});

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
  function setup(first: readonly MapFeatureLayer[], basemap = true) {
    let order = basemap ? [LABELS] : [];
    const sources = new Set<string>();
    const data = new Map<string, readonly OverlayFeature[]>();
    const filters = new Map<string, unknown>();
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
        layers: order.map((id) => ({
          id,
          type: id === LABELS || /-(icon|count)$/.test(id) ? 'symbol' : 'circle',
        })),
      }),
      getLayer: (id: string) => (order.includes(id) ? { id } : undefined),
      getSource: (id: string) =>
        sources.has(id)
          ? {
              setData: (d: OverlayCollection) => {
                log.push(`data ${id}`);
                data.set(id, d.features);
              },
            }
          : undefined,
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
      setPaintProperty: (id: string, name: string) => log.push(`paint ${id} ${name}`),
      setLayoutProperty: (id: string, name: string) => log.push(`layout ${id} ${name}`),
      setLayerZoomRange: (id: string, from: number) => log.push(`zoom ${id} ${from}`),
      setFilter: (id: string, filter: unknown) => {
        filters.set(id.replace('lx-features-', ''), filter);
        if (!/-(highlight|pointed)$/.test(id)) {
          log.push(`filter ${id} ${JSON.stringify(filter)}`);
        }
      },
    };
    const featureLayers = signal(first);
    const selectedFeature = signal<MapFeatureRef | null>(null);
    const pointedFeature = signal<MapFeatureRef | null>(null);
    const features = new FeatureLayers({
      featureLayers,
      selectedFeature,
      pointedFeature,
      theme: signal('light'),
    });
    const show = (layers: readonly MapFeatureLayer[]) => {
      log = [];
      featureLayers.set(layers);
      features.sync(map as unknown as MapLibreMap);
      // The small sources of the rings come and go with their layers: named by the tests about them only.
      return log
        .filter((l) => !/^[+-] lx-marks-/.test(l))
        .map((l) => l.replaceAll('lx-features-', ''));
    };
    show(first);
    return {
      show,
      features,
      sources,
      data,
      filters,
      selectedFeature,
      pointedFeature,
      /** What is drawn, bottom first: a layer's id once, checking its map layers sit together. */
      drawn: () => {
        const ids = order.map((id) =>
          id
            .replace('lx-features-', '')
            .replace(/-(heading|main|outline|icon|group|count|pointed|highlight)$/, ''),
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

  it('keeps the icons and arrows of a layer with it, in place, whatever changes around it', () => {
    const trains = layer('trains', { icon: 'train', headingBy: 'bearing' });
    const { show, drawn } = setup([layer('stops', { icon: 'tram' }), trains]);
    expect(drawn()).toEqual([LABELS, 'stops', 'trains']);
    // Moved vehicles: new data, nothing rebuilt.
    expect(show([layer('stops', { icon: 'tram' }), { ...trains, data: collection(2) }])).toContain(
      'data trains',
    );
    show([layer('stops', { icon: 'tram' }), layer('dams', { icon: 'waves' }), trains]);
    expect(drawn()).toEqual([LABELS, 'stops', 'dams', 'trains']);
    show([trains, layer('stops', { icon: 'tram' })]);
    expect(drawn()).toEqual([LABELS, 'trains', 'stops']);
    show([]);
    expect(drawn()).toEqual([LABELS]);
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

  it('plays through years, and icons that come sooner, in place: nothing is removed', () => {
    const year = (prefix: string, iconZoom: number) =>
      layer('fires', {
        data: { url: 'https://x.test/f.pmtiles', layer: 'fires' },
        icon: 'local_fire_department',
        iconZoom,
        filter: { property: 'date', prefix },
      });
    const { show, drawn } = setup([year('2025', 9)]);
    const log = show([year('2024', 6)]);
    expect(log.filter((l) => /^[+-]/.test(l))).toEqual([]);
    // The year reaches the discs and their icons.
    for (const id of ['main', 'icon']) {
      expect(log.find((l) => l.startsWith(`filter fires-${id}`))).toContain('"2024"');
    }
    expect(log).toContain('zoom fires-icon 6.75');
    expect(log).toContain('paint fires-main circle-radius');
    expect(log).toContain('layout fires-icon icon-size');
    expect(drawn()).toEqual([LABELS, 'fires']);
  });

  const KINDS = {
    property: 'kind',
    colors: { tram: '#111111', bus: '#222222' },
    fallback: '#333333',
  };

  it('leaves the kinds switched off out of the discs and the icons', () => {
    const data = collection();
    const stops = (hidden?: string[]) =>
      layer('stops', { data, icon: 'tram', color: KINDS, hidden });
    const { show } = setup([stops()]);
    const log = show([stops(['bus'])]);
    expect(log.map((l) => l.split(' ').slice(0, 2).join(' '))).toEqual([
      'filter stops-main',
      'filter stops-icon',
    ]);
    expect(log.every((l) => l.includes('["literal",["bus"]]'))).toBe(true);
  });

  it('gives a grouped layer only the features shown, so its counts are theirs', () => {
    const file = collectionOf(point('a', 25, 'tram'), point('b', 25, 'bus'), point('c', 25, 'bus'));
    const stops = (over: Partial<MapFeatureLayer>) =>
      layer('stops', { group: true, data: file, color: KINDS, ...over });
    const { show, data } = setup([stops({})]);
    expect(show([stops({ hidden: ['bus'] })])).toEqual(['data stops']);
    expect(data.get('lx-features-stops')?.map((f) => f.id)).toEqual(['a']);
    show([stops({})]);
    expect(data.get('lx-features-stops')).toBe(file.features);
  });

  it('rings what is selected and what a list points at, from a source of their own', () => {
    const stops = layer('stops', { data: collectionOf(point('a'), point('b'), point('c')) });
    const { show, data, filters, selectedFeature, pointedFeature } = setup([stops]);
    expect(data.has('lx-marks-stops')).toBe(false);
    selectedFeature.set({ layerId: 'stops', featureId: 'a' });
    pointedFeature.set({ layerId: 'stops', featureId: 'c' });
    // The thousands of points of the layer itself are not read again.
    expect(show([stops])).toEqual(['data lx-marks-stops']);
    expect(data.get('lx-marks-stops')?.map((f) => f.id)).toEqual(['a', 'c']);
    expect(JSON.stringify(filters.get('stops-highlight'))).toContain('"a"');
    expect(JSON.stringify(filters.get('stops-pointed'))).toContain('"c"');
    expect(show([stops])).toEqual([]);
    pointedFeature.set(null);
    show([stops]);
    expect(data.get('lx-marks-stops')?.map((f) => f.id)).toEqual(['a']);
    expect(filters.get('stops-pointed')).toEqual(['==', ['get', 'id'], '']);
  });

  it('rings a moving or tiled point on its own source, and none of another layer', () => {
    const trains = layer('trains', { headingBy: 'bearing', data: collectionOf(point('t')) });
    const fires = layer('fires', { data: { url: 'https://x.test/f.pmtiles', layer: 'fires' } });
    const { show, sources, filters, pointedFeature } = setup([trains, fires]);
    expect([...sources].sort()).toEqual(['lx-features-fires', 'lx-features-trains']);
    pointedFeature.set({ layerId: 'trains', featureId: 't' });
    show([trains, fires]);
    expect(filters.get('trains-pointed')).toEqual(['==', ['get', 'id'], 't']);
    expect(filters.get('fires-pointed')).toEqual(['==', ['get', 'id'], '']);
  });

  it('keeps lines below the points when no basemap has labels to go under', () => {
    const { show, drawn } = setup([layer('stops', { icon: 'tram' })], false);
    show([line('rivers'), layer('stops', { icon: 'tram' })]);
    expect(drawn()).toEqual(['rivers', 'stops']);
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
  const pointLayer = (id: string): MapFeatureLayer => ({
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
    const featureLayers = signal<readonly MapFeatureLayer[]>([pointLayer('hospitals')]);
    const features = new FeatureLayers({
      featureLayers,
      selectedFeature: signal(null),
      pointedFeature: signal(null),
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

  it('finds the selected point of a layer drawn from a file, and no other', () => {
    const stops: MapFeatureLayer = {
      id: 'stops',
      kind: 'point',
      data: collectionOf(point('a', 25), point('b', 26)),
      color: '#000',
      describe: () => [],
    };
    const tiled: MapFeatureLayer = { ...stops, id: 'tiled', data: { url: 'x', layer: 'l' } };
    const at = (layerId: string, featureId: string) =>
      selectedPosition([stops, tiled], { layerId, featureId });
    expect(at('stops', 'b')).toEqual([26, 45]);
    expect(at('stops', 'c')).toBeNull();
    expect(at('tiled', 'a')).toBeNull();
    expect(at('rivers', 'a')).toBeNull();
  });
});
