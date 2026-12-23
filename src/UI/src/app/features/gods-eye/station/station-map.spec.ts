import type { OverlayInfo } from '../../../interfaces/catalog';
import { trainReach } from '../../../shared/timetable/train-reach';
import { stationIndex } from '../../../shared/timetable/timetable-days';
import { testOverlay } from '../../../testing/fake-data-source';
import { TEST_TIMETABLE } from '../../../testing/test-timetable';
import {
  durationText,
  isStationLayer,
  REACH_LAYER,
  REACH_WAY_LAYER,
  reachLayers,
  reachPoints,
  stationCode,
} from './station-map';

const reach = trainReach(TEST_TIMETABLE, '1', '2026-12-14', 3000)!;

describe('station map', () => {
  it('knows a stations layer by what it shows and its codes, never by one id', () => {
    const layer = (over: Partial<OverlayInfo>) =>
      isStationLayer(
        testOverlay({
          id: 'yy-railway-stops',
          geometry: 'point',
          properties: [{ id: 'code', name: 'Code', kind: 'text' }],
          style: { icon: 'train' },
          ...over,
        }),
      );
    expect(layer({})).toBe(true);
    expect(layer({ id: 'yy-rail-stations', style: {} })).toBe(true);
    expect(layer({ id: 'yy-schools', style: {} })).toBe(false);
    expect(layer({ properties: [] })).toBe(false);
    expect(layer({ geometry: 'line' })).toBe(false);
    expect([stationCode({ code: '10' }), stationCode({ code: 10 }), stationCode({})]).toEqual([
      '10',
      null,
      null,
    ]);
  });

  it('draws the reached stations that have a position, each with its hours', () => {
    expect(reach.reached.map((r) => r.station.name)).toEqual(['Beta', 'Gamma']);
    const points = reachPoints(reach).features;
    expect(points.map((f) => f.id)).toEqual(['2']);
    expect(points[0].properties).toMatchObject({
      name: 'Beta',
      hours: '2',
      arrives: '02:00',
      takes: '1 h 10 min',
      trains: 'R 100',
      suspect: 1,
    });
  });

  it('draws the way under the stations, through the stops it knows', () => {
    const stations = stationIndex(TEST_TIMETABLE);
    expect(reachLayers(reach, null, stations, ['3']).map((l) => [l.id, l.hidden])).toEqual([
      [REACH_LAYER, ['3']],
    ]);
    const [way] = reachLayers(reach, reach.reached[0], stations, []);
    expect(way.id).toBe(REACH_WAY_LAYER);
    expect((way.data as ReturnType<typeof reachPoints>).features[0].geometry.coordinates).toEqual([
      [0.2, 0.2],
      [0.6, 0.6],
    ]);
  });

  it('writes durations in hours and minutes', () => {
    expect([2700, 7200, 5280].map(durationText)).toEqual(['45 min', '2 h', '1 h 28 min']);
  });
});
