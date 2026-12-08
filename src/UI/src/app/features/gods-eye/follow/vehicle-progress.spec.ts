import type { ScheduledVehicle, ScheduledVehicleStop } from '../timetable/scheduled-vehicle';
import { trailOf, vehicleProgress, vehicleTime } from './vehicle-progress';

const stops: ScheduledVehicleStop[] = [
  { name: 'Alpha', position: [0.2, 0.2], time: 3600 },
  { name: 'Beta', position: [0.6, 0.6], time: 7200 },
  { name: 'Gamma', position: null, time: 9000 },
  { name: 'Delta', position: [1, 1], time: 10000 },
];

function vehicle(position: ScheduledVehicle['position']): ScheduledVehicle {
  return {
    id: 'v',
    layerId: 'l',
    kind: 'train',
    label: 'R 100',
    operator: 'Rail One',
    mode: 'train',
    destination: 'Delta',
    position,
    stops,
    sourceId: 'src',
  };
}

describe('vehicle progress', () => {
  it('reads the clock on the vehicle count, a day later for one that started yesterday', () => {
    expect(vehicleTime(stops, 5400)).toBe(5400);
    expect(vehicleTime(stops, 3599)).toBeNull();
    expect(vehicleTime(stops, 10001)).toBeNull();
    const night = [
      { name: 'A', position: null, time: 85800 },
      { name: 'B', position: null, time: 87600 },
    ];
    expect(vehicleTime(night, 1200)).toBe(87600);
    expect(vehicleTime([], 1)).toBeNull();
  });

  it('puts a vehicle between two stops with its next stop', () => {
    const p = vehicleProgress(vehicle([0.4, 0.4]), 5400)!;
    expect(p.passed.map((s) => s.name)).toEqual(['Alpha']);
    expect(p.next?.name).toBe('Beta');
    expect(p.where).toEqual({ state: 'between', from: stops[0], to: stops[1] });
  });

  it('puts it at a stop when the timetable position is the stop', () => {
    const p = vehicleProgress(vehicle([0.6, 0.6]), 7300)!;
    expect(p.where).toEqual({ state: 'at', stop: stops[1] });
    expect(p.next?.name).toBe('Gamma');
  });

  it('says between the stops even when the position is unknown, and at the last stop at the end', () => {
    expect(vehicleProgress(vehicle(null), 9500)!.where).toEqual({
      state: 'between',
      from: stops[2],
      to: stops[3],
    });
    const end = vehicleProgress(vehicle([1, 1]), 10000)!;
    expect(end.next).toBeNull();
    expect(end.where).toEqual({ state: 'at', stop: stops[3] });
    expect(vehicleProgress(vehicle(null), 100)).toBeNull();
  });

  it('draws the trail through consecutive passed stops with a position, never across a gap', () => {
    const lines = (n: number) =>
      trailOf(stops.slice(0, n), 'v', 'R 100').features.map((f) => f.geometry.coordinates);
    expect(lines(1)).toEqual([]);
    expect(lines(2)).toEqual([
      [
        [0.2, 0.2],
        [0.6, 0.6],
      ],
    ]);
    expect(lines(3).length).toBe(1);
    expect(lines(4)).toEqual(lines(3));
  });
});
