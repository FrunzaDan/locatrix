import type { TimetableTracks, TimetableTrain } from '../../../interfaces/timetable';
import { TEST_TRACKS } from '../../../testing/test-timetable';
import { pointsOf, positionAlong, RailTracks, shareAt } from './rail-tracks';

const USUAL = [
  [25, 45],
  [25.1, 45],
];
const OTHER = [
  [25, 45],
  [25.05, 45.05],
  [25.1, 45],
];

const FILE: TimetableTracks = {
  ...TEST_TRACKS,
  legs: [
    { from: 'A', to: 'B', metres: 7900, line: USUAL },
    { from: 'A', to: 'B', metres: 13500, line: OTHER, trains: ['Rail One|7'] },
    { from: 'B', to: 'C', metres: 1, line: [[25.1, 45]] },
  ],
};

function train(number: string, ...stations: string[]): TimetableTrain {
  return {
    operator: 'Rail One',
    number,
    category: 'R',
    calendars: [],
    stops: stations.map((station) => ({ station })),
  };
}

describe('RailTracks', () => {
  const tracks = new RailTracks(FILE);

  it('gives the usual track both ways, and none where the file has none', () => {
    const [there, unknown] = tracks.waysOf(train('1', 'A', 'B', 'D'));
    expect(pointsOf(there!)).toEqual(USUAL);
    expect(unknown).toBeNull();
    const [back] = tracks.waysOf(train('2', 'B', 'A'));
    expect(pointsOf(back!)).toEqual([...USUAL].reverse());
    expect(back!.track.id).toBe(there!.track.id);
  });

  it('gives a train listed for another way that one', () => {
    expect(pointsOf(tracks.waysOf(train('7', 'A', 'B'))[0]!)).toEqual(OTHER);
    expect(pointsOf(tracks.waysOf(train('7', 'B', 'A'))[0]!)).toEqual([...OTHER].reverse());
  });

  describe('with timed points between two stops', () => {
    const length = 7863; // of the usual line, near enough
    const timedTracks = new RailTracks({
      ...FILE,
      legs: [
        {
          ...FILE.legs[0],
          via: [
            ['P', length / 4],
            ['Q', length / 2],
          ],
        },
      ],
    });
    const passing = (from: string, to: string, passes: TimetableTrain['passes']) => ({
      ...train('1', from, to),
      stops: [
        { station: from, departure: 1000 },
        { station: to, arrival: 2000 },
      ],
      passes,
    });
    const share = (t: TimetableTrain, time: number) =>
      shareAt(timedTracks.waysOf(t)[0]!, 1000, 2000, time);

    it('is at each point at its time and runs evenly between them', () => {
      const t = passing('A', 'B', [
        [0, 'P', 1500],
        [0, 'Q', 1600, 1700],
      ]);
      expect(share(t, 1000)).toBe(0);
      expect(share(t, 1250)).toBeCloseTo(0.125, 3);
      expect(share(t, 1500)).toBeCloseTo(0.25, 3);
      expect(share(t, 1600)).toBeCloseTo(0.5, 3);
      // It waits.
      expect(share(t, 1650)).toBeCloseTo(0.5, 3);
      expect(share(t, 1850)).toBeCloseTo(0.75, 3);
      expect(share(t, 2000)).toBe(1);
    });

    it('meets them the other way round on the way back', () => {
      const t = passing('B', 'A', [
        [0, 'Q', 1200],
        [0, 'P', 1900],
      ]);
      expect(share(t, 1200)).toBeCloseTo(0.5, 3);
      expect(share(t, 1900)).toBeCloseTo(0.75, 3);
    });

    it('leaves out a point the track does not have or that lies behind', () => {
      const t = passing('A', 'B', [
        [0, 'X', 1100],
        [0, 'Q', 1200],
        [0, 'P', 1300],
      ]);
      expect(timedTracks.waysOf(t)[0]!.timing?.length).toBe(1);
      expect(share(t, 1100)).toBeCloseTo(0.25, 3);
      expect(share(t, 1600)).toBeCloseTo(0.75, 3);
      // Without any, evenly from stop to stop.
      expect(share(passing('A', 'B', [[0, 'X', 1100]]), 1250)).toBe(0.25);
    });
  });

  it('leaves out a line of a single point', () => {
    expect(tracks.waysOf(train('1', 'B', 'C'))).toEqual([null]);
  });

  it('works out the ways of a train once', () => {
    const t = train('1', 'A', 'B');
    expect(tracks.waysOf(t)).toBe(tracks.waysOf(t));
  });

  it('places a train by its share of the length, facing the way it goes', () => {
    const [there] = tracks.waysOf(train('1', 'A', 'B'));
    const [back] = tracks.waysOf(train('1', 'B', 'A'));
    expect(positionAlong(there!, 0.25).lonLat[0]).toBeCloseTo(25.025, 6);
    expect(positionAlong(there!, 0.25).bearing).toBe(90);
    expect(positionAlong(back!, 0.25).lonLat[0]).toBeCloseTo(25.075, 6);
    expect(positionAlong(back!, 0.25).bearing).toBe(270);
  });
});
