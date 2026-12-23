import type { Map as MapLibreMap } from 'maplibre-gl';
import { FeatureHit } from './feature-layers';
import { groupList, MapGroups } from './map-groups';
import { MapFeatureLayer, MapFeaturePick } from './map-types';

const layer: MapFeatureLayer = {
  id: 'schools',
  name: 'Schools',
  kind: 'point',
  data: { type: 'FeatureCollection', features: [] },
  color: '#000',
  describe: (p) => [`Street: ${String(p['street'])}`],
};
const hit: FeatureHit = {
  layer,
  properties: {},
  group: { id: 7, count: 2, position: [26.1, 44.4] },
};
const points = ['a', 'b'].map((id) => ({
  type: 'Feature' as const,
  properties: { id, name: `School <${id}>`, street: 'Main' },
  geometry: { type: 'Point' as const, coordinates: [26.1, 44.4] },
}));

function mapWith(source: object | undefined) {
  const eased: unknown[] = [];
  return {
    eased,
    map: {
      getSource: (id: string) => (id === 'lx-features-schools' ? source : undefined),
      easeTo: (camera: unknown) => eased.push(camera),
    } as unknown as MapLibreMap,
  };
}

describe('opening a group of points', () => {
  it('zooms to where it splits', async () => {
    const { map, eased } = mapWith({ getClusterExpansionZoom: () => Promise.resolve(13) });
    await new MapGroups(() => undefined).open(map, hit);
    expect(eased).toEqual([
      expect.objectContaining({ center: [26.1, 44.4], zoom: 13, essential: false }),
    ]);
  });

  it('lists points at one place, each to be chosen', () => {
    const picks: MapFeaturePick[] = [];
    const list = groupList(layer, points, (pick) => picks.push(pick));
    expect(list.getAttribute('aria-label')).toBe('Schools: 2 points');
    const buttons = [...list.querySelectorAll('button')];
    // Names are text, never markup.
    expect(buttons.map((b) => b.textContent)).toEqual([
      'School <a>Street: Main',
      'School <b>Street: Main',
    ]);
    buttons[1].click();
    expect(picks).toEqual([
      {
        layerId: 'schools',
        featureId: 'b',
        properties: points[1].properties,
        position: [26.1, 44.4],
      },
    ]);
  });

  it('does nothing when the layer has other data by then', async () => {
    const { map, eased } = mapWith({
      getClusterExpansionZoom: () => Promise.reject(new Error('No cluster with the specified id.')),
    });
    const groups = new MapGroups(() => undefined);
    await groups.open(map, hit);
    await groups.open(mapWith(undefined).map, hit);
    expect(eased).toEqual([]);
    expect(groups.isOpen()).toBe(false);
  });
});
