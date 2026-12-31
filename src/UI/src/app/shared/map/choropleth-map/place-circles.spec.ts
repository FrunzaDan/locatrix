import { signal } from '@angular/core';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { quantileScale } from '../../colour/color-scale';
import { BoundaryCollection } from '../../../interfaces/geography';
import { MAP_INK } from '../../../core/theme/palette';
import { MapHighlight } from '../map-highlight';
import { MapCircles } from '../people-circles/people-circles';
import { BoundaryOverlay } from './boundary-overlay';
import { MapBoundaries, MapOverlay } from './map-types';
import { circleFeatures } from './place-circles';
import { PlaceLayers } from './place-layers';
import { onlyHovered } from './place-paint';

const LABELS = 'basemap-labels';

const boundaries = {
  type: 'FeatureCollection',
  features: ['a', 'b', 'c'].map((id) => ({
    type: 'Feature',
    id,
    properties: { id, name: id.toUpperCase() },
    geometry: { type: 'Polygon', coordinates: [] },
  })),
} as unknown as BoundaryCollection;

/** a has 400 people, b 100; c has no circle. */
const circles = (unit = 1): MapCircles => ({
  unit,
  places: [
    { id: 'a', at: [25, 45], people: 400 },
    { id: 'b', at: [25.1, 45], people: 100 },
  ],
  describe: (id) => `people of ${id}`,
});

/** A map that keeps its layers in drawing order, their paint and filters, and the state of every feature. */
function fakeMap() {
  const order = [LABELS];
  const sources = new Map<string, { data: unknown }>();
  const paint = new Map<string, unknown>();
  const filters = new Map<string, unknown>();
  const states = new Map<string, Record<string, unknown>>();
  let under: Record<string, readonly { id: string; size?: number }[]> = {};
  const map = {
    getStyle: () => ({
      layers: order.map((id) => ({ id, type: id === LABELS ? 'symbol' : 'circle' })),
    }),
    getLayer: (id: string) => (order.includes(id) ? { id } : undefined),
    addLayer: (layer: { id: string; paint?: object; filter?: unknown }, before?: string) => {
      order.splice(before === undefined ? order.length : order.indexOf(before), 0, layer.id);
      Object.entries(layer.paint ?? {}).forEach(([k, v]) => paint.set(`${layer.id}/${k}`, v));
      filters.set(layer.id, layer.filter);
    },
    removeLayer: (id: string) => order.splice(order.indexOf(id), 1),
    getSource: (id: string) => {
      const source = sources.get(id);
      return source && { type: 'geojson', setData: (data: unknown) => (source.data = data) };
    },
    addSource: (id: string, source: { data: unknown }) => sources.set(id, { data: source.data }),
    removeSource: (id: string) => sources.delete(id),
    hasImage: () => true,
    setFilter: (id: string, filter: unknown) => filters.set(id, filter),
    setPaintProperty: (id: string, key: string, value: unknown) => paint.set(`${id}/${key}`, value),
    setLayoutProperty: () => undefined,
    setFeatureState: ({ source, id }: { source: string; id: string }, state: object) =>
      states.set(`${source}/${id}`, { ...states.get(`${source}/${id}`), ...state }),
    queryRenderedFeatures: (_at: unknown, { layers }: { layers: string[] }) =>
      layers.flatMap((l) => (under[l] ?? []).map((p) => ({ id: p.id, properties: p }))),
    once: (_event: string, run: () => void) => run(),
    triggerRepaint: () => undefined,
    getCanvas: () => ({ width: 0, height: 0 }),
  };
  return {
    map: map as unknown as MapLibreMap,
    order,
    sources,
    paint,
    filters,
    states,
    pointAt: (features: typeof under) => (under = features),
  };
}

function setup(first: MapCircles | null = circles()) {
  const drawn = signal<MapCircles | null>(first);
  const values = signal<ReadonlyMap<string, number>>(new Map([['a', 1]]));
  const selectedId = signal<string | null>(null);
  const highlight = signal<MapHighlight>(null);
  const overlay = signal<MapOverlay | null>(null);
  const fake = fakeMap();
  const places = new PlaceLayers({
    boundaries: signal<MapBoundaries | undefined>(boundaries),
    values,
    scale: signal(quantileScale([1, 2], 2)),
    selectedId,
    attribution: signal(''),
    fillOpacity: signal(0.88),
    showOutlines: signal(true),
    outlineColor: signal(MAP_INK.separator),
    outlineWidth: signal(1),
    tintOutlines: signal(false),
    highlight,
    circles: drawn,
    theme: signal('light' as const),
    styleReady: () => true,
  });
  const outlines = new BoundaryOverlay({ overlay, selectedId, theme: signal('light' as const) });
  const sync = () => {
    if (places.needsLayers(boundaries)) {
      places.addLayers(fake.map, boundaries);
    }
    outlines.sync(fake.map);
    places.sync(fake.map, boundaries);
  };
  sync();
  return { ...fake, places, drawn, values, selectedId, highlight, overlay, sync };
}

describe('places as circles (ADR-0134)', () => {
  it('sizes a circle by the root of its people, so its area is their number', () => {
    const [a, b] = circleFeatures(circles()).features;
    expect(a.properties['size']).toBe(20);
    expect(b.properties['size']).toBe(10);
  });

  it('draws them in the places’ colours over outlines without a fill', () => {
    const { order, paint, states } = setup();
    expect(order.indexOf('lx-circle')).toBeGreaterThan(order.indexOf('lx-line'));
    expect(order.indexOf('lx-circle')).toBeLessThan(order.indexOf(LABELS));
    expect(paint.get('lx-fill/fill-opacity')).toBe(0);
    expect(paint.get('lx-line/line-color')).toBe(MAP_INK.line);
    expect(states.get('lx-circles/a')!['color']).toBe(states.get('lx-boundaries/a')!['color']);
    // No value: the grey of "no data", in the circle too.
    expect(states.get('lx-circles/b')).toMatchObject({
      color: quantileScale([1, 2], 2).noDataColor,
      value: null,
    });
    expect(states.has('lx-circles/c')).toBe(false);
  });

  it('goes back to filled areas, and takes new colours and sizes in place', () => {
    const { order, paint, sources, states, drawn, values, sync } = setup();
    values.set(new Map([['b', 2]]));
    drawn.set(circles(2));
    sync();
    expect(order.filter((id) => id === 'lx-circle').length).toBe(1);
    expect(sources.get('lx-circles')!.data).toEqual(circleFeatures(circles(2)));
    expect(states.get('lx-circles/b')!['value']).toBe(2);
    drawn.set(null);
    sync();
    expect(order.some((id) => id.startsWith('lx-circle'))).toBe(false);
    expect(sources.has('lx-circles')).toBe(false);
    expect(paint.get('lx-fill/fill-opacity')).not.toBe(0);
    expect(paint.get('lx-line/line-color')).toBe(MAP_INK.separator);
  });

  it('draws nothing of its own while the page shows areas', () => {
    const { order, sources } = setup(null);
    expect(order.some((id) => id.startsWith('lx-circle'))).toBe(false);
    expect([...sources.keys()]).toEqual(['lx-boundaries']);
  });

  it('finds the smallest circle under the pointer, else the area there', () => {
    const { places, map, pointAt } = setup();
    pointAt({
      'lx-circle': [
        { id: 'a', size: 20 },
        { id: 'b', size: 10 },
      ],
      'lx-fill': [{ id: 'c' }],
    });
    expect(places.placeAt(map, { x: 0, y: 0 })).toBe('b');
    pointAt({ 'lx-fill': [{ id: 'c' }] });
    expect(places.placeAt(map, { x: 0, y: 0 })).toBe('c');
  });

  it('rings the hovered and the selected place, and dims what the legend does not point at', () => {
    const { places, map, filters, states, paint, selectedId, highlight, sync } = setup();
    places.setHovered(map, 'b');
    // The ring is on every circle and shows by the hover state alone.
    expect(paint.get('lx-circle-hover/circle-stroke-width')).toEqual(onlyHovered(1.5));
    expect(filters.get('lx-circle-hover')).toBeUndefined();
    expect(states.get('lx-circles/b')!['hover']).toBe(true);
    places.setHovered(map, null);
    expect(states.get('lx-circles/b')!['hover']).toBe(false);
    selectedId.set('a');
    highlight.set({ kind: 'noData' });
    sync();
    expect(filters.get('lx-circle-selected')).toEqual(['==', ['get', 'id'], 'a']);
    expect(paint.get('lx-circle/circle-stroke-opacity')).toContain(0.2);
  });

  it('marks the hovered place by its state alone: a filter would have every tile parsed again', () => {
    for (const drawn of [null, circles()]) {
      const { places, map, paint, filters, states } = setup(drawn);
      expect(paint.get('lx-hover/line-opacity')).toEqual(onlyHovered(0.6));
      expect(paint.get('lx-hover-glow/line-opacity')).toEqual(onlyHovered(0.35));
      expect(filters.get('lx-hover')).toBeUndefined();
      expect(filters.get('lx-hover-glow')).toBeUndefined();
      const setFilter = vi.spyOn(map, 'setFilter');
      const hovered = () =>
        ['a', 'b', 'c'].filter((id) => states.get(`lx-boundaries/${id}`)!['hover'] === true);
      places.setHovered(map, 'a');
      expect(hovered()).toEqual(['a']);
      places.setHovered(map, 'c');
      expect(hovered()).toEqual(['c']);
      places.setHovered(map, null);
      expect(hovered()).toEqual([]);
      expect(setFilter).not.toHaveBeenCalled();
    }
  });

  it('keeps the hover while the colours change, and drops it with the layers', () => {
    const { places, map, states, values, sync } = setup(null);
    places.setHovered(map, 'a');
    values.set(new Map([['a', 2]]));
    sync();
    expect(states.get('lx-boundaries/a')).toMatchObject({ value: 2, hover: true });
    // Other polygons in the same source: it keeps its states, so the hover is taken off by hand.
    places.addLayers(map, boundaries);
    expect(states.get('lx-boundaries/a')!['hover']).toBe(false);
    expect(places.pointed()).toBeNull();
  });

  it('stays above county borders that arrive later', () => {
    const { order, overlay, sync } = setup();
    overlay.set({ boundaries, color: MAP_INK.line, width: 1 });
    sync();
    expect(order.indexOf('lx-overlay-line')).toBeLessThan(order.indexOf('lx-circle'));
  });
});
