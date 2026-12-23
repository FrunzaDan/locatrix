import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { ringSelection } from './map-rings';
import { MapFeatureLayer, MapFeaturePick, MapFeatureRef } from './map-types';

describe('the ring that answers a selection', () => {
  const stops: MapFeatureLayer = {
    id: 'stops',
    kind: 'point',
    data: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'a',
          properties: { id: 'a', name: 'A' },
          geometry: { type: 'Point', coordinates: [25, 45] },
        },
      ],
    },
    color: '#000',
    describe: () => [],
  };
  const tiled: MapFeatureLayer = { ...stops, id: 'tiled', data: { url: 'x', layer: 'l' } };

  function setup() {
    const rung: unknown[] = [];
    vi.spyOn(Marker.prototype, 'setLngLat').mockImplementation(function (this: Marker, at) {
      rung.push(at);
      return this;
    });
    vi.spyOn(Marker.prototype, 'addTo').mockReturnThis();
    vi.spyOn(Marker.prototype, 'remove').mockReturnThis();
    const selected = signal<MapFeatureRef | null>(null);
    const picked = signal<MapFeaturePick | null>(null);
    TestBed.runInInjectionContext(() =>
      ringSelection({
        map: signal({} as MapLibreMap),
        layers: signal([stops, tiled]),
        selected,
        picked,
        theme: signal('light'),
      }),
    );
    const select = (ref: MapFeatureRef | null) => {
      selected.set(ref);
      TestBed.tick();
    };
    return { rung, picked, select };
  }
  afterEach(() => vi.restoreAllMocks());

  it('is drawn once per selection, where the point is', () => {
    const { rung, select } = setup();
    select({ layerId: 'stops', featureId: 'a' });
    select({ layerId: 'stops', featureId: 'a' });
    expect(rung).toEqual([[25, 45]]);
    select(null);
    select({ layerId: 'stops', featureId: 'a' });
    expect(rung.length).toBe(2);
  });

  it('is drawn at a tiled point where it was picked, or once its tile is there', () => {
    const { rung, picked, select } = setup();
    const at = (featureId: string, position: [number, number]) =>
      picked.set({ layerId: 'tiled', featureId, properties: {}, position });
    at('x', [26, 44]);
    select({ layerId: 'tiled', featureId: 'x' });
    expect(rung).toEqual([[26, 44]]);
    select({ layerId: 'tiled', featureId: 'y' });
    expect(rung.length).toBe(1);
    at('y', [27, 46]);
    TestBed.tick();
    expect(rung).toEqual([
      [26, 44],
      [27, 46],
    ]);
  });

  it('is not drawn under reduced motion', () => {
    const { rung, select } = setup();
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    select({ layerId: 'stops', featureId: 'a' });
    expect(rung).toEqual([]);
  });
});
