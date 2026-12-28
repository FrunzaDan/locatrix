import type { ScheduledVehicle, ScheduledVehicleStop } from '../timetable/scheduled-vehicle';
import {
  shareOfWay,
  trailOf,
  VehicleProgress,
  vehicleProgress,
  vehicleTime,
} from './vehicle-progress';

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

  it('takes the time the run is at when a day fits into it, not the time of day', () => {
    const day = 86_400;
    const long = [
      { name: 'A', position: null, time: 23_100 },
      { name: 'B', position: null, time: 60_000 },
      { name: 'C', position: null, time: 110_600 },
      { name: 'D', position: null, time: 147_000 },
    ];
    // 06:40, on the run that started the day before.
    const yesterday = { ...vehicle(null), stops: long, time: 24_000 + day };
    expect(vehicleProgress(yesterday, 24_000)?.next?.name).toBe('C');
    expect(vehicleProgress({ ...yesterday, time: 24_000 }, 24_000)?.next?.name).toBe('B');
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

  it('says how far along the line between two stops the map has the vehicle', () => {
    const [from, to, unplaced] = stops;
    const between = { state: 'between', from, to } as const;
    const share = (position: ScheduledVehicle['position'], where: VehicleProgress['where']) =>
      shareOfWay({ position }, where);
    expect(share([0.3, 0.3], between)).toBe(0.25);
    expect(share([0.6, 0.6], between)).toBe(1);
    // North to south, on one meridian: the latitude says it.
    const south = { ...to, position: [0.2, 0.1] as const };
    expect(share([0.2, 0.15], { state: 'between', from, to: south })).toBe(0.5);
    expect(share([0.2, 0.2], { state: 'at', stop: from })).toBe(0);
    // Not placed: nothing is estimated from the times.
    expect(share(null, between)).toBeNull();
    expect(share([0.7, 0.7], { state: 'between', from: to, to: unplaced })).toBeNull();
    expect(share([0.7, 0.7], null)).toBeNull();
  });

  it('reads a vehicle on a track from its place there, not from its position', () => {
    const [from, to] = stops;
    const onTrack = {
      ...vehicle([0.6, 0.2]),
      place: { state: 'between', share: 0.5 },
    } as const;
    expect(shareOfWay(onTrack, { state: 'between', from, to })).toBe(0.5);
    // Standing where the track ends, some metres from the station's own position.
    const standing = { ...vehicle([0.6, 0.599]), place: { state: 'at', share: 0 } } as const;
    expect(vehicleProgress(standing, 7230)!.where).toEqual({ state: 'at', stop: to });
  });

  it('leads the trail along the tracks, and straight on where there is none', () => {
    const track = [
      [0.201, 0.2],
      [0.6, 0.2],
      [0.6, 0.599],
    ] as const;
    const [alpha, beta] = stops;
    const run = [
      alpha,
      { ...beta, track },
      { name: 'Epsilon', position: [0.8, 0.6], time: 7500 } as const,
    ];
    const { features } = trailOf(run, 'v', 'R 100');
    expect(features.map((f) => [f.properties['track'], f.geometry.coordinates])).toEqual([
      [1, track],
      [
        0,
        [
          [0.6, 0.6],
          [0.8, 0.6],
        ],
      ],
    ]);
    // The track to the first stop is no part of the trail.
    expect(trailOf(run.slice(1, 2), 'v', 'R 100').features).toEqual([]);
  });
});
