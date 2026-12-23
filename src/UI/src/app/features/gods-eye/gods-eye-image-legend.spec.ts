import { CATEGORICAL, MAP_INK } from '../../core/theme/palette';
import { LiveLayerView } from '../../shared/live/live-layer.service';
import { MapFeatureLayer } from '../../shared/map/choropleth-map/map-types';
import { TrainReach } from '../../shared/timetable/train-reach';
import {
  groupsImageLegend,
  liveImageLegend,
  reachImageLegend,
  trainsImageLegend,
  transitImageLegend,
} from './gods-eye-image-legend';

describe("God's Eye layers in a downloaded image", () => {
  it('says that trains are placed by the timetable, when, and what the arrow and the dashes are', () => {
    const { title, marks } = trainsImageLegend('2026-12-23', '08:15', true);
    expect(title).toContain('08:15');
    expect(title).toContain('not live');
    expect(marks.map((m) => m.shape)).toEqual(['disc', 'arrow', 'dashes']);
    expect(marks[2].label).not.toBe(trainsImageLegend('2026-12-23', '08:15', false).marks[2].label);
  });

  it('names the city stops only when the map shows them', () => {
    const labels = (stops: boolean) =>
      transitImageLegend(['bus'], '2026-12-23', '08:15', false, stops).marks.map((m) => m.label);
    expect(labels(true)).toContain('City stop');
    expect(labels(false)).not.toContain('City stop');
  });

  it('gives each city mode its colour and icon', () => {
    const { marks } = transitImageLegend(['bus', 'tram'], '2026-12-23', '08:15', false);
    expect(marks.slice(0, 2).map((m) => m.icon)).toEqual(['directions_bus', 'tram']);
    expect(marks[0].color).not.toBe(marks[1].color);
  });

  it('leaves out the hours of the reach that are switched off', () => {
    const reach = { from: { name: 'Hilltop' }, date: '2026-12-23', seconds: 28800, reached: [] };
    const { title, marks } = reachImageLegend(reach as unknown as TrainReach, ['2']);
    expect(title).toContain('Hilltop');
    expect(marks.map((m) => m.label)).toEqual(['0 – 1 h', '2 – 3 h']);
  });

  it("draws a live layer as its ring, with its adapter's key", () => {
    const view = {
      info: { title: 'Earthquakes' },
      window: 'day',
      adapter: { icon: 'earthquake', mapKey: ' Rings: larger when stronger. ' },
    } as unknown as LiveLayerView;
    expect(liveImageLegend(view, MAP_INK.line)).toEqual({
      title: 'Earthquakes, the last 24 hours',
      marks: [
        {
          shape: 'ring',
          color: MAP_INK.line,
          icon: 'earthquake',
          label: 'Rings: larger when stronger.',
        },
      ],
    });
  });

  it('explains the numbers only when a layer can have them', () => {
    const layer = (group: boolean): MapFeatureLayer => ({
      id: 'l',
      kind: 'point',
      data: { type: 'FeatureCollection', features: [] },
      color: CATEGORICAL[0],
      group,
      describe: () => [],
    });
    expect(groupsImageLegend([layer(false)])).toEqual([]);
    expect(groupsImageLegend([layer(false), layer(true)])).toHaveLength(1);
  });
});
