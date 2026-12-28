import { CATEGORICAL, CATEGORY_OTHER } from '../../../core/theme/palette';
import { readTransitFeed } from '../../../core/data/transit-feed';
import { TEST_ROUTED_FILE, TEST_TRANSIT_FEED } from '../../../testing/test-transit';
import { TRAIN_COLOR } from '../timetable/timetable-clock.service';
import {
  allModes,
  FeedRuns,
  modeColors,
  modeIcons,
  segmentsKey,
  TRANSIT_VEHICLES_LAYER,
  transitVehicles,
  vehiclePoints,
  vehicleSegments,
} from './transit-map';
import { prepareFeed, runningTrips } from './transit-schedule';

function runsAt(seconds: number, prepared = prepareFeed(TEST_TRANSIT_FEED)): FeedRuns[] {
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
      // Market to Station: due east.
      bearing: 90,
      feed: 'Northtown · NT',
    });
    expect(points.features[1].properties).toEqual(
      expect.objectContaining({
        name: 'Tram T2',
        state: 'at',
        from: 'Park',
        to: 'Park',
        bearing: null,
      }),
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

  it('runs a vehicle along its published route, its line and its trail on it', () => {
    const prepared = prepareFeed(readTransitFeed(TEST_ROUTED_FILE));
    const at = (seconds: number) => {
      const point = vehiclePoints(runsAt(seconds, prepared)).features[0];
      return [point.geometry.coordinates, point.properties['bearing']];
    };
    // Ten minutes for four streets of 11.1 km each: east, north, east and south down to Station.
    expect(at(28875)).toEqual([[0.15, 0.5], 90]);
    expect(at(29025)).toEqual([[0.2, 0.55], 0]);
    expect(at(29325)).toEqual([[0.3, 0.55], 180]);
    // Up again from Station, on the same street.
    expect(at(29700)).toEqual([[0.3, 0.6], 0]);

    const [segment] = vehicleSegments(runsAt(29100, prepared), [0, 0, 1, 1]).features;
    expect(segment.properties['route']).toBe(1);
    expect(segment.geometry.coordinates).toHaveLength(6); // its five corners, and Station within a metre of the last
    // The line is cut once, and the same for the card's trail.
    const [again, tram] = vehicleSegments(runsAt(29200, prepared), [0, 0, 1, 1]).features;
    expect(again.geometry.coordinates).toBe(segment.geometry.coordinates);
    const [bus, tramVehicle] = transitVehicles(runsAt(29200, prepared));
    expect(bus.place).toEqual({ state: 'between', share: 400 / 600 });
    expect(bus.stops.map((s) => s.track?.length)).toEqual([undefined, 6, 2]);
    expect(bus.stops[1].track).toBe(segment.geometry.coordinates);
    // The tram has no route: a straight line, as before.
    expect(tram.properties['route']).toBe(0);
    expect(tram.geometry.coordinates).toHaveLength(2);
    expect(tramVehicle.place).toBeUndefined();
  });

  it('keys the lines by the vehicles between stops, so a tick between the same stops changes nothing', () => {
    const box = [0, 0, 1, 1] as const;
    const key = (seconds: number) => segmentsKey(runsAt(seconds), box);
    expect(key(29200)).toBe(key(29300));
    expect(key(29100)).not.toBe(key(29200)); // the tram has left
    expect(key(29200)).not.toBe(key(29500)); // the bus is on to its next stop
    expect(segmentsKey(runsAt(29200), box, 1)).toBe('');
    expect(segmentsKey(runsAt(29200), null)).toBe('');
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

  it('gives each mode its icon, and none to a mode the feed does not name', () => {
    expect(modeIcons(['bus', 'metro', 'other', 'tram'])).toEqual({
      property: 'mode',
      icons: { bus: 'directions_bus', metro: 'subway', tram: 'tram' },
      fallback: null,
    });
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
      time: 29100,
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
