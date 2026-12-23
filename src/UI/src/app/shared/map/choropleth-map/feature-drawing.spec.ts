import { expression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { OverlayFeature } from '../../../interfaces/catalog';
import { CATEGORICAL, MAP_INK, MAP_INK_DARK } from '../../../core/theme/palette';
import { DrawnLayer, drawnIds, featureMapLayers, featureSources } from './feature-drawing';
import { groupRadiusExpression, groupTooltip } from './feature-groups';
import { groupsPoints, shownFeatures, shownFilter } from './feature-kinds';
import { MapFeatureLayer } from './map-types';
import { groupRadius } from './marker-style';

const [BLUE, ORANGE] = CATEGORICAL;
const KINDS = { property: 'kind', colors: { tram: BLUE, bus: ORANGE }, fallback: '#666666' };

const feature = (id: string, properties: Record<string, string | number | null> = {}) =>
  ({
    type: 'Feature',
    id,
    properties: { id, name: id, ...properties },
    geometry: { type: 'Point', coordinates: [25, 45] },
  }) satisfies OverlayFeature;
const layer = (over: Partial<MapFeatureLayer> = {}): MapFeatureLayer => ({
  id: 'l',
  kind: 'point',
  data: { type: 'FeatureCollection', features: [] },
  color: BLUE,
  describe: () => [],
  ...over,
});
const many = (n: number) => ({
  type: 'FeatureCollection' as const,
  features: Array.from({ length: n }, (_, i) => feature(`f${i}`)),
});
const tiles = { url: 'https://x.test/t.pmtiles', layer: 't' };

/** What MapLibre itself computes for an expression. */
function evaluate(value: unknown, properties: Record<string, unknown>, zoom = 12): unknown {
  const parsed = expression.createExpression(value, 'spec');
  if (parsed.result === 'error') {
    throw new Error(JSON.stringify(parsed.value));
  }
  return parsed.value.evaluate({ zoom } as never, { type: 'Point', properties } as never);
}

function drawn(l: MapFeatureLayer, part: string): DrawnLayer {
  const found = featureMapLayers(l, 'light').find((m) => m.id.endsWith(`-${part}`));
  if (!found) {
    throw new Error(`${part} is not drawn`);
  }
  return found;
}
const parts = (l: MapFeatureLayer) =>
  featureMapLayers(l, 'light').map((m) => m.id.replace('lx-features-l-', ''));

describe('the map layers of a feature layer', () => {
  it('are in one order: arrow, disc, icon, group and count, then the rings', () => {
    expect(parts(layer({ icon: 'train', headingBy: 'bearing' }))).toEqual([
      'heading',
      'main',
      'icon',
      'pointed',
      'highlight',
    ]);
    expect(parts(layer({ icon: 'tram', group: true }))).toEqual([
      'main',
      'icon',
      'group',
      'count',
      'pointed',
      'highlight',
    ]);
    // The outline of a line is a wider line: the icons stay above it.
    expect(parts(layer({ kind: 'line', icon: 'road' }))).toEqual([
      'main',
      'pointed',
      'highlight',
      'icon',
    ]);
    expect(parts(layer({ kind: 'polygon' }))).toEqual(['main', 'outline', 'pointed', 'highlight']);
    expect(drawnIds(layer()).length).toBe(8);
  });

  it('are what MapLibre takes, for every kind of layer', () => {
    const icon = { property: 'kind', icons: { tram: 'tram' }, fallback: null } as const;
    const all = [
      layer({ id: 'a', icon: 'tram', group: true, color: KINDS, hidden: ['bus'] }),
      layer({ id: 'b', icon, headingBy: 'bearing', color: KINDS }),
      layer({ id: 'c', data: tiles, icon, filter: { property: 'date', prefix: '2024' } }),
      layer({
        id: 'd',
        icon: 'earthquake',
        sizeBy: { property: 'm', domain: [2, 8] },
        outlined: true,
      }),
      layer({ id: 'e', kind: 'line', icon, color: KINDS, dashed: true }),
      layer({ id: 'f', kind: 'polygon', solid: true }),
    ];
    for (const theme of ['light', 'dark'] as const) {
      const problems = validateStyleMin(
        {
          version: 8,
          sources: Object.fromEntries(all.flatMap((l) => featureSources(l))),
          layers: all.flatMap((l) => featureMapLayers(l, theme)),
        } as never,
        latest,
      );
      expect(problems.map((p) => p.message)).toEqual([]);
    }
  });

  it('keep the arrow upright beside its disc on a tilted map, and only where the disc has an icon', () => {
    const icon = { property: 'kind', icons: { tram: 'tram' }, fallback: null } as const;
    const heading = drawn(layer({ icon, headingBy: 'bearing' }), 'heading');
    expect(heading.layout).toEqual(
      expect.objectContaining({
        'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'viewport',
      }),
    );
    expect(evaluate(heading.filter, { kind: 'tram', bearing: 90 })).toBe(true);
    expect(evaluate(heading.filter, { kind: 'pier', bearing: 90 })).toBe(false);
    expect(evaluate(heading.filter, { kind: 'tram' })).toBe(false);
  });

  it('put the kind whose disc is on top first in line for an icon', () => {
    const keys = (l: MapFeatureLayer, properties: Record<string, unknown>) => [
      evaluate((drawn(l, 'main').layout as Record<string, unknown>)['circle-sort-key'], properties),
      evaluate((drawn(l, 'icon').layout as Record<string, unknown>)['symbol-sort-key'], properties),
    ];
    const kinds = layer({ icon: 'tram', color: KINDS, data: tiles });
    const [[tramDisc, tramIcon], [busDisc, busIcon]] = [
      keys(kinds, { kind: 'tram' }),
      keys(kinds, { kind: 'bus' }),
    ] as number[][];
    // MapLibre draws the higher disc on top, and places the lower icon first.
    expect(busDisc).toBeGreaterThan(tramDisc);
    expect(busIcon).toBeLessThan(tramIcon);
    const sized = layer({ icon: 'bolt' as never, sizeBy: { property: 'n', domain: [0, 9] } });
    expect(keys(sized, { n: 7 })).toEqual([7, -7]);
    // Moving icons all stay, and are drawn in the order of their discs.
    expect(keys(layer({ icon: 'tram', color: KINDS, headingBy: 'b' }), { kind: 'bus' })).toEqual([
      1, 1,
    ]);
  });

  it('stand icons upright along a line, on a disc in its colour, only close in', () => {
    const roads = layer({ kind: 'line', icon: 'road', iconZoom: 8 });
    const icon = drawn(roads, 'icon');
    expect(icon.minzoom).toBe(8.75);
    const layout = icon.layout as Record<string, unknown>;
    expect(layout['symbol-placement']).toBe('line');
    expect(layout['icon-rotation-alignment']).toBe('viewport');
    expect(String(evaluate(layout['icon-image'], {}))).toBe(
      `lx-disc|road|#ffffff|${BLUE}|${MAP_INK.separator}`,
    );
    expect(parts(layer({ kind: 'line' }))).not.toContain('icon');
  });
});

describe('points drawn as one', () => {
  it('are those of a layer with many plain points, unless it says otherwise', () => {
    expect(groupsPoints(layer({ icon: 'tram', data: many(30) }))).toBe(true);
    expect(groupsPoints(layer({ icon: 'tram', data: many(5) }))).toBe(false);
    // Plain dots take less room; the few a tool draws are never grouped.
    expect(groupsPoints(layer({ data: many(60) }))).toBe(false);
    expect(groupsPoints(layer({ data: many(300) }))).toBe(true);
    expect(groupsPoints(layer({ icon: 'tram', data: many(30), group: false }))).toBe(false);
    expect(groupsPoints(layer({ data: many(2), group: true }))).toBe(true);
  });

  it('are never vehicles, points with a value of their own, tiles, lines or areas', () => {
    const asked = { group: true, data: many(400), icon: 'tram' } as const;
    const bands = { property: 'v', bands: [], fallback: '#000' };
    const breaks = { property: 'v', breaks: [1], colors: ['#000', '#111'], fallback: '#222' };
    for (const over of [
      { headingBy: 'bearing' },
      { sizeBy: { property: 'n', domain: [0, 1] } },
      { opacityBy: 'opacity' },
      { color: bands },
      { color: breaks },
      { data: tiles },
      { kind: 'line' },
      { kind: 'polygon' },
    ] as Partial<MapFeatureLayer>[]) {
      expect(groupsPoints(layer({ ...asked, ...over }))).toBe(false);
    }
  });

  it('count exactly the features the map’s filter would show', () => {
    const features = [
      feature('a', { kind: 'tram', date: '2024-01-02' }),
      feature('b', { kind: 'bus', date: '2024-05-06' }),
      feature('c', { kind: null, date: '2024-05-06' }),
      feature('d', { date: '2023-05-06', kind: 'tram' }),
      feature('e', {}),
    ];
    const data = { type: 'FeatureCollection' as const, features };
    for (const over of [
      { filter: { property: 'date', prefix: '2024' } },
      { hidden: ['bus'] },
      { hidden: ['', 'tram'] },
      { hidden: ['bus'], filter: { property: 'date', prefix: '2024' } },
      { hidden: ['tram'], color: BLUE, icon: { property: 'kind', icons: {}, fallback: null } },
    ] as Partial<MapFeatureLayer>[]) {
      const l = layer({ group: true, data, color: KINDS, ...over });
      expect(shownFeatures(l).features.map((f) => f.id)).toEqual(
        features.filter((f) => evaluate(shownFilter(l), f.properties)).map((f) => f.id),
      );
    }
    expect(shownFeatures(layer({ data }))).toBe(data);
    expect(shownFilter(layer({ hidden: ['x'] }))).toBeUndefined();
  });

  it('take the colour of their one kind, else a neutral ink that stands for no value', () => {
    const l = layer({ group: true, color: KINDS });
    const color = (theme: 'light' | 'dark', low: number, high: number) => {
      const group = featureMapLayers(l, theme).find((m) => m.id.endsWith('-group'))!;
      const paint = group.paint as Record<string, unknown>;
      const value = evaluate(paint['circle-color'], { lxKindLow: low, lxKindHigh: high });
      return String(value);
    };
    expect(color('light', 1, 1)).toBe(ORANGE);
    expect(color('light', 2, 2)).toBe('#666666');
    expect(color('light', 0, 1)).toBe(MAP_INK.line);
    expect(color('dark', 0, 1)).toBe(MAP_INK_DARK.line);
    expect(
      (drawn(layer({ group: true }), 'group').paint as Record<string, unknown>)['circle-color'],
    ).toBe(BLUE);
  });

  it('show their count, on a disc that grows mildly with it', () => {
    const count = drawn(layer({ group: true }), 'count').layout as Record<string, unknown>;
    expect(String(evaluate(count['icon-image'], { point_count: 1234 }))).toBe(
      'lx-count|1234|#ffffff',
    );
    expect(count['icon-allow-overlap']).toBe(true);
    for (const n of [2, 45, 10000, 5000000]) {
      expect(evaluate(groupRadiusExpression(), { point_count: n })).toBeCloseTo(groupRadius(n), 9);
    }
    expect(groupRadius(10000)).toBeLessThan(2 * groupRadius(2));
  });

  it('leave every single point its icon, also where another layer touches it', () => {
    const icon = (group: boolean) =>
      drawn(layer({ group, icon: 'tram' }), 'icon').layout as Record<string, unknown>;
    expect(icon(true)['icon-allow-overlap']).toBe(true);
    expect(icon(false)['icon-allow-overlap']).toBeUndefined();
  });

  it('say what they are, in the plural of the language', () => {
    expect(groupTooltip(layer({ name: 'Pharmacies' }), 12)).toEqual({
      title: 'Pharmacies',
      lines: ['12 points', 'Select to see them one by one'],
    });
    expect(groupTooltip(layer(), 1234).title).toBe('1,234 points');
  });
});
