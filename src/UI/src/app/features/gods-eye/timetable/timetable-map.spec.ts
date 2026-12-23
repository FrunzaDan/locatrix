import { TEST_TIMETABLE, TEST_TRACKS } from '../../../testing/test-timetable';
import { RailTracks } from './rail-tracks';
import {
  isDrawn,
  scheduledTrains,
  segmentsKey,
  trainPoints,
  trainSegments,
  trainVehicles,
} from './timetable-map';

describe('timetable map', () => {
  it('turns the trains under way into points and straight segments between their stops', () => {
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 5400);
    expect(trains.map((t) => [t.id, t.label, t.destination.name])).toEqual([
      ['Rail One|100|2026-12-14', 'R 100', 'Gamma'],
    ]);
    const points = trainPoints(trains);
    expect(points.features.map((f) => f.geometry.coordinates)).toEqual([[0.4, 0.4]]);
    expect(points.features[0].properties).toEqual(
      expect.objectContaining({
        name: 'R 100',
        from: 'Alpha',
        to: 'Beta',
        state: 'between',
        suspect: 1,
        // From (0.2, 0.2) to (0.6, 0.6), beside the equator.
        bearing: 45,
      }),
    );
    const segments = trainSegments(trains);
    expect(segments.features.map((f) => f.geometry.coordinates)).toEqual([
      [
        [0.2, 0.2],
        [0.6, 0.6],
      ],
    ]);
  });

  it('draws the track instead of a straight line where it is known', () => {
    const tracks = new RailTracks(TEST_TRACKS);
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 4500, tracks);
    const [point] = trainPoints(trains).features;
    expect((point.geometry.coordinates as number[])[0]).toBeCloseTo(0.4005, 3);
    expect(point.properties['bearing']).toBe(90);
    const [segment] = trainSegments(trains).features;
    expect(segment.geometry.coordinates).toEqual(TEST_TRACKS.legs[0].line);
    expect(segment.properties).toEqual(
      expect.objectContaining({ name: 'R 100', from: 'Alpha', to: 'Beta', track: 1 }),
    );
    const [vehicle] = trainVehicles(trains, TEST_TIMETABLE, 'l', tracks);
    expect(vehicle.place).toEqual({ state: 'between', share: 0.25 });
    // A stop is where the train's track ends, not where the source has the station.
    expect(vehicle.stops[0].position).toEqual([0.201, 0.2]);
    expect(vehicle.stops[1].position).toEqual([0.6, 0.599]);
    expect(vehicle.stops.map((s) => s.track)).toEqual([
      undefined,
      TEST_TRACKS.legs[0].line,
      undefined,
    ]);
  });

  it('draws a line several trains are on once, with all their names', () => {
    const [r100] = TEST_TIMETABLE.trains;
    const back = {
      ...r100,
      number: '101',
      stops: [
        { station: '2', departure: 3000 },
        { station: '1', arrival: 8000 },
      ],
    };
    const both = { ...TEST_TIMETABLE, trains: [r100, back] };
    for (const tracks of [null, new RailTracks(TEST_TRACKS)]) {
      const trains = scheduledTrains(both, '2026-12-14', 5400, tracks);
      expect(trainPoints(trains).features.length).toBe(2);
      expect(trainSegments(trains).features.map((f) => f.properties['name'])).toEqual([
        'R 100, R 101',
      ]);
    }
  });

  it('draws rails that several tracks share once, with the longest track', () => {
    const [r100] = TEST_TIMETABLE.trains;
    const run = (number: string, from: string, to: string) => ({
      ...r100,
      number,
      stops: [
        { station: from, departure: 3000 },
        { station: to, arrival: 8000 },
      ],
    });
    const stations = ['1', '2', '3', '4'].map((code) => ({ code, name: code }));
    const [a, b, c, d, e] = [0, 1, 2, 3, 4].map((n) => [25 + n / 100, 45]);
    const side = [25.02, 45.01];
    const leg = (from: string, to: string, line: number[][]) => ({ from, to, metres: 1, line });
    const tracks = new RailTracks({
      ...TEST_TRACKS,
      legs: [
        leg('1', '2', [b, c]),
        leg('1', '3', [e, d, c, b, a]),
        leg('1', '4', [a, b, side, d, e]),
      ],
    });
    const shared = {
      ...TEST_TIMETABLE,
      stations,
      trains: [run('12', '1', '2'), run('13', '1', '3'), run('14', '1', '4')],
    };
    const { features } = trainSegments(scheduledTrains(shared, '2026-12-14', 5400, tracks));
    // 1–4 is the longest and whole; 1–3 keeps the part 1–4 goes around; nothing is left of 1–2.
    expect(features.map((f) => [f.properties['name'], f.geometry.coordinates])).toEqual([
      ['R 14', [a, b, side, d, e]],
      ['R 13', [d, c, b]],
    ]);
  });

  it('keeps the key of the lines until a train comes to another one', () => {
    const at = (seconds: number, tracks: RailTracks | null = null) =>
      segmentsKey(scheduledTrains(TEST_TIMETABLE, '2026-12-14', seconds, tracks));
    expect(at(5400)).not.toBe('');
    expect(at(5401)).toBe(at(5400));
    expect(at(7230)).toBe('');
    // The tracks have come: another line.
    expect(at(5400, new RailTracks(TEST_TRACKS))).not.toBe(at(5400));
  });

  it('keeps a train whose next stop has no position out of the map but in the list', () => {
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 8000);
    expect(trains.length).toBe(1);
    expect(isDrawn(trains[0])).toBe(false);
    expect(trainPoints(trains).features).toEqual([]);
    expect(trainSegments(trains).features).toEqual([]);
  });

  it('draws no segment for a train standing at a stop', () => {
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 7230);
    expect(trainPoints(trains).features.map((f) => f.properties['bearing'])).toEqual([null]);
    expect(trainSegments(trains).features).toEqual([]);
  });

  it('turns trains into vehicles for the follow card, reading their stops on first use', () => {
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 5400);
    const [v] = trainVehicles(trains, TEST_TIMETABLE, 'layer');
    expect([v.layerId, v.kind, v.label, v.position, v.sourceId]).toEqual([
      'layer',
      'train',
      'R 100',
      [0.4, 0.4],
      'src',
    ]);
    expect(v.stops.map((s) => s.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(v.stops[2].position).toBeNull();
    const undrawn = trainVehicles(
      scheduledTrains(TEST_TIMETABLE, '2026-12-14', 8000),
      TEST_TIMETABLE,
      'l',
    );
    expect(undrawn[0].position).toBeNull();
  });
});
