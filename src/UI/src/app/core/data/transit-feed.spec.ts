import type { PreviousTransitFeedArtifact } from '../../interfaces/transit';
import { TEST_ROUTED_FILE, TEST_TRANSIT_FILE, TEST_TRANSIT_HEAD } from '../../testing/test-transit';
import { readTransitFeed } from './transit-feed';

describe('a city transit file read into trips', () => {
  /** The fixture's trips as contract version 4 wrote them. */
  const previous: PreviousTransitFeedArtifact = {
    ...TEST_TRANSIT_HEAD,
    schemaVersion: 4,
    trips: [
      { route: 0, service: 0, headsign: 'Park', stops: [0, 1, 2], times: [28800, 29400, 30000] },
      { route: 1, service: 1, headsign: 'Market', stops: [2, 0], times: [29100, 29700] },
    ],
  };

  it('gives each trip its route, headsign, stops and times, in the order of the file', () => {
    const feed = readTransitFeed(TEST_TRANSIT_FILE, 'current');
    expect(feed.trips).toEqual([
      {
        route: 0,
        service: 0,
        headsign: 'Park',
        stops: [0, 1, 2],
        start: 28800,
        offsets: [0, 600, 1200],
      },
      { route: 1, service: 1, headsign: 'Market', stops: [2, 0], start: 29100, offsets: [0, 600] },
    ]);
    expect(feed.stops).toBe(TEST_TRANSIT_FILE.stops);
    expect(feed).not.toHaveProperty('patterns');
  });

  it('gives the same trips from a file of the contract before', () => {
    expect(readTransitFeed(previous, 'previous').trips).toEqual(
      readTransitFeed(TEST_TRANSIT_FILE, 'current').trips,
    );
  });

  it('keeps a missing headsign missing, and shares stops and times between trips', () => {
    const feed = readTransitFeed(
      {
        ...TEST_TRANSIT_FILE,
        patterns: [{ route: 0, stops: [0, 1, 2] }],
        trips: [
          [0, 0, 0, 100],
          [0, 0, 0, 200],
        ],
      },
      'current',
    );
    expect('headsign' in feed.trips[0]).toBe(false);
    expect(feed.trips[1].stops).toBe(feed.trips[0].stops);
    expect(feed.trips[1].offsets).toBe(feed.trips[0].offsets);
  });

  it('gives a trip its route and the metres of its stops along it, shared between trips', () => {
    const feed = readTransitFeed(
      {
        ...TEST_ROUTED_FILE,
        trips: [
          [0, 0, 0, 100],
          [0, 0, 0, 200],
          [1, 1, 1, 300],
        ],
      },
      'current',
    );
    expect(feed.trips[0].way).toEqual({
      points: [
        [0.1, 0.5],
        [0.2, 0.5],
        [0.2, 0.6],
        [0.3, 0.6],
        [0.3, 0.5],
        [0.3, 0.7],
      ],
      along: [0, 44477, 66716],
    });
    expect(feed.trips[1].way).toBe(feed.trips[0].way);
    expect('way' in feed.trips[2]).toBe(false);
    expect(feed).not.toHaveProperty('shapes');
  });

  it('says which times are not given by the publisher, and nothing where all are or the file does not say', () => {
    const file = {
      ...TEST_TRANSIT_FILE,
      timeKinds: ['ggg', 'gai', 'gg'],
      profileTimeKinds: [1, 2],
    };
    const feed = readTransitFeed(file, 'current');
    expect(feed.trips[0].timeKinds).toBe('gai');
    expect('timeKinds' in feed.trips[1]).toBe(false);
    expect(feed).not.toHaveProperty('profileTimeKinds');
    expect(readTransitFeed(TEST_TRANSIT_FILE, 'current').trips.some((t) => 'timeKinds' in t)).toBe(
      false,
    );
    for (const profileTimeKinds of [[2, 2], [9, 2], [1]]) {
      expect(() => readTransitFeed({ ...file, profileTimeKinds }, 'current')).toThrow(/do not fit/);
    }
  });

  it('refuses a route that is not in the file or has another number of stops', () => {
    const broken = (way: { shape: number; along?: number[] }) => () =>
      readTransitFeed(
        { ...TEST_ROUTED_FILE, patterns: [{ route: 0, stops: [0, 1, 2], ...way }], trips: [] },
        'current',
      );
    expect(broken({ shape: 1, along: [0, 1, 2] })).toThrow(/do not fit/);
    expect(broken({ shape: 0, along: [0, 1] })).toThrow(/do not fit/);
    expect(broken({ shape: 0 })).toThrow(/do not fit/);
  });

  it('refuses parts that do not fit together, and the old layout under the new number', () => {
    const broken = (trip: readonly [number, number, number, number]) => () =>
      readTransitFeed({ ...TEST_TRANSIT_FILE, trips: [trip] }, 'current');
    expect(broken([9, 0, 0, 0])).toThrow(/do not fit/);
    expect(broken([0, 9, 0, 0])).toThrow(/do not fit/);
    expect(broken([0, 0, 9, 0])).toThrow(/do not fit/);
    expect(broken([0, 1, 0, 0])).toThrow(/do not fit/); // a profile for two stops on a pattern of three
    expect(() => readTransitFeed({ ...previous, schemaVersion: 5 }, 'current')).toThrow(
      /no patterns/,
    );
  });
});
