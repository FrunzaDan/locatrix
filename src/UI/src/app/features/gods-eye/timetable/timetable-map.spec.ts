import { TEST_TIMETABLE } from '../../../testing/test-timetable';
import {
  isDrawn,
  scheduledTrains,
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

  it('keeps a train whose next stop has no position out of the map but in the list', () => {
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 8000);
    expect(trains.length).toBe(1);
    expect(isDrawn(trains[0])).toBe(false);
    expect(trainPoints(trains).features).toEqual([]);
    expect(trainSegments(trains).features).toEqual([]);
  });

  it('draws no segment for a train standing at a stop', () => {
    const trains = scheduledTrains(TEST_TIMETABLE, '2026-12-14', 7230);
    expect(trainPoints(trains).features.length).toBe(1);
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
