import { CATEGORICAL, CATEGORY_OTHER } from '../../../core/theme/palette';
import { TEST_TRANSIT_FEED } from '../../../testing/test-transit';
import { TRAIN_COLOR } from '../timetable/timetable-clock.service';
import {
  allModes,
  FeedRuns,
  modeColors,
  TRANSIT_VEHICLES_LAYER,
  transitVehicles,
  vehiclePoints,
  vehicleSegments,
} from './transit-map';
import { prepareFeed, runningTrips } from './transit-schedule';

function runsAt(seconds: number): FeedRuns[] {
  const prepared = prepareFeed(TEST_TRANSIT_FEED);
  return [
    {
      prepared,
      name: 'Northtown · NT',
      sourceId: 'src',
      runs: runningTrips(prepared, '2026-12-14', seconds),
    },
  ];
}

describe('transit map', () => {
  it('draws a point per vehicle with its label, mode, destination, stops and feed', () => {
    const points = vehiclePoints(runsAt(29100));
    expect(points.features.map((f) => [f.id, f.geometry.coordinates])).toEqual([
      ['gtfs-xx-northtown|0|2026-12-14', [0.2, 0.5]],
      ['gtfs-xx-northtown|1|2026-12-14', [0.3, 0.7]],
    ]);
    expect(points.features[0].properties).toEqual({
      id: 'gtfs-xx-northtown|0|2026-12-14',
      name: 'Bus 1',
      mode: 'bus',
      destination: 'Park',
      from: 'Market',
      to: 'Station',
      state: 'between',
      feed: 'Northtown · NT',
    });
    expect(points.features[1].properties).toEqual(
      expect.objectContaining({ name: 'Tram T2', state: 'at', from: 'Park', to: 'Park' }),
    );
  });

  it('draws a dashed segment only for vehicles between stops in view, and none when too many are', () => {
    const runs = runsAt(29100);
    const all = vehicleSegments(runs, [0, 0, 1, 1]);
    expect(all.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [0.1, 0.5],
        [0.3, 0.5],
      ],
    ]);
    expect(vehicleSegments(runs, [0.25, 0.6, 1, 1]).features).toEqual([]);
    expect(vehicleSegments(runs, [0, 0, 1, 1], 1).features).toEqual([]);
    expect(vehicleSegments(runs, null).features).toEqual([]);
  });

  it('colours modes by categorical slots in the order of the index, never the trains’ violet or red', () => {
    expect(allModes([{ modes: ['tram', 'bus'] }, { modes: ['bus', 'trolleybus'] }])).toEqual([
      'bus',
      'tram',
      'trolleybus',
    ]);
    const colors = modeColors(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(Object.values(colors).slice(0, 6)).toEqual([
      CATEGORICAL[0],
      CATEGORICAL[1],
      CATEGORICAL[2],
      CATEGORICAL[3],
      CATEGORICAL[5],
      CATEGORICAL[4],
    ]);
    expect(colors['g']).toBe(CATEGORY_OTHER);
    expect(Object.values(colors)).not.toContain(TRAIN_COLOR);
    expect(Object.values(colors)).not.toContain(CATEGORICAL[7]);
  });

  it('gives the follow card each vehicle with its stops, times and source', () => {
    const [bus] = transitVehicles(runsAt(29100));
    expect(bus).toEqual({
      id: 'gtfs-xx-northtown|0|2026-12-14',
      layerId: TRANSIT_VEHICLES_LAYER,
      kind: 'transit',
      label: 'Bus 1',
      operator: 'Northtown · NT',
      mode: 'bus',
      destination: 'Park',
      position: [0.2, 0.5],
      stops: [
        { name: 'Market', position: [0.1, 0.5], time: 28800 },
        { name: 'Station', position: [0.3, 0.5], time: 29400 },
        { name: 'Park', position: [0.3, 0.7], time: 30000 },
      ],
      sourceId: 'src',
    });
    // While it runs only its position changes: the stops are built once per trip.
    const prepared = prepareFeed(TEST_TRANSIT_FEED);
    const at = (s: number) =>
      transitVehicles([
        { prepared, name: 'N', sourceId: 'src', runs: runningTrips(prepared, '2026-12-14', s) },
      ])[0];
    expect(at(29200).stops).toBe(at(29100).stops);
    expect(at(29200).position).not.toEqual(at(29100).position);
  });
});
