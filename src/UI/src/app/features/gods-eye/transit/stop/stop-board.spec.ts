import type { TransitFeed, TransitTrip } from '../../../../interfaces/transit';
import { TEST_TRANSIT_FEED } from '../../../../testing/test-transit';
import { hasLongGap, LONG_GAP_SECONDS } from '../time-kinds';
import { prepareFeed } from '../transit-schedule';
import {
  departuresOn,
  findStops,
  leftOutAt,
  lineDay,
  linesByStop,
  nearbyPoles,
  nextStopDepartures,
  NIGHT_GAP_SECONDS,
  parseStopRef,
  stopRef,
} from './stop-board';

// Market 0, Station 1, Park 2; service 0 every day, 1 on weekdays and not on 2027-01-01; valid 2026-12-01 – 2027-06-30.
const [bus] = TEST_TRANSIT_FEED.trips;
const HOUR = 3600;

function feedOf(...trips: Partial<TransitTrip>[]): TransitFeed {
  return { ...TEST_TRANSIT_FEED, trips: trips.map((t) => ({ ...bus, ...t })) };
}
const prepared = (...trips: Partial<TransitTrip>[]) => prepareFeed(feedOf(...trips));
const at = (list: readonly { date: string; time: number }[]) =>
  list.map(({ date, time }) => `${date} ${time / HOUR}`);

describe('the departures of a city stop', () => {
  it('lists the trips that leave the stop from the time asked for, earliest first', () => {
    const feed = prepared({ start: 9 * HOUR }, { start: 8 * HOUR }, { start: 7 * HOUR });
    const found = departuresOn(feed, 1, '2026-12-14', 8 * HOUR);
    expect(found).toEqual([
      {
        trip: 1,
        serviceDate: '2026-12-14',
        date: '2026-12-14',
        time: 8 * HOUR + 600,
        starts: 8 * HOUR,
        kind: 'given',
        startsKind: 'given',
        doubtful: false,
        line: 'bus|1',
        destination: 'Park',
      },
      expect.objectContaining({ trip: 0, time: 9 * HOUR + 600 }),
    ]);
    // The very minute asked for counts.
    expect(departuresOn(feed, 1, '2026-12-14', 9 * HOUR + 600)).toHaveLength(1);
  });

  it('has no departure where a trip ends', () => {
    expect(departuresOn(prepared({}), 2, '2026-12-14')).toEqual([]);
    expect(linesByStop(feedOf({}))[2]).toEqual([
      { key: 'bus|1', mode: 'bus', name: '1', destinations: [] },
    ]);
  });

  it('counts a trip of the day before that calls past midnight, by the services of that day', () => {
    // A weekday trip at 24:30: on Saturday early, not on Monday early.
    const feed = prepared({ service: 1, start: 24.5 * HOUR - 600 });
    const [saturday] = departuresOn(feed, 1, '2026-12-19');
    expect(saturday).toMatchObject({
      serviceDate: '2026-12-18',
      time: 0.5 * HOUR,
      starts: 0.5 * HOUR - 600,
    });
    expect(departuresOn(feed, 1, '2026-12-14')).toEqual([]);
    // It left before midnight: its start is on the day before.
    const [early] = departuresOn(prepared({ start: 24 * HOUR - 300 }), 1, '2026-12-19');
    expect(early).toMatchObject({ time: 300, starts: -300 });
  });

  it('follows the added and the removed dates, and the validity of the timetable', () => {
    const services = [
      TEST_TRANSIT_FEED.services[0],
      { ...TEST_TRANSIT_FEED.services[1], added: ['2026-12-19'] },
    ];
    const feed = prepareFeed({ ...feedOf({ service: 1 }), services });
    const on = (date: string) => departuresOn(feed, 0, date).length;
    expect(on('2026-12-31')).toBe(1);
    expect(on('2027-01-01')).toBe(0); // removed
    expect(on('2026-12-19')).toBe(1); // a Saturday added
    expect(on('2026-12-20')).toBe(0);
    expect(on('2027-07-01')).toBe(0); // no longer valid
    // The last valid day's trip still calls in the night after it.
    expect(departuresOn(prepared({ start: 25 * HOUR }), 0, '2027-07-01')).toHaveLength(1);
  });

  it('lists a loop at each of its calls but the last', () => {
    const loop = prepared({
      stops: [0, 1, 0, 2, 0],
      start: 8 * HOUR,
      offsets: [0, 600, 1200, 1800, 2400],
    });
    expect(at(departuresOn(loop, 0, '2026-12-14'))).toEqual([
      '2026-12-14 8',
      `2026-12-14 ${8 + 1 / 3}`,
    ]);
  });

  it('takes the later time of a stop written twice in a row, and none when the trip ends so', () => {
    const waits = prepared({ stops: [0, 1, 1, 2], start: 0, offsets: [0, 600, 900, 1200] });
    expect(departuresOn(waits, 1, '2026-12-14').map((d) => d.time)).toEqual([900]);
    const ends = prepared({ stops: [0, 1, 1], start: 0, offsets: [0, 600, 900] });
    expect(departuresOn(ends, 1, '2026-12-14')).toEqual([]);
  });

  it('shows a trip that the feed lists twice once', () => {
    expect(departuresOn(prepared({}, {}), 0, '2026-12-14')).toHaveLength(1);
    expect(departuresOn(prepared({}, { headsign: 'Zoo' }), 0, '2026-12-14')).toHaveLength(2);
  });

  it('says where a time comes from: the feed, the feed as approximate, or us', () => {
    const feed = prepared({ timeKinds: 'aig' }, { start: 9 * HOUR });
    const kinds = (stop: number) =>
      departuresOn(feed, stop, '2026-12-14').map((d) => [d.kind, d.startsKind]);
    expect(kinds(0)).toEqual([
      ['approximate', 'approximate'],
      ['given', 'given'],
    ]);
    expect(kinds(1)).toEqual([
      ['interpolated', 'approximate'],
      ['given', 'given'],
    ]);
  });
});

describe('a trip whose published times jump by hours', () => {
  const jumps = { start: 14 * HOUR, offsets: [0, 7 * HOUR, 7 * HOUR + 600] };

  it('is one with a step over three hours, not with one of three hours', () => {
    expect(hasLongGap([0, LONG_GAP_SECONDS])).toBe(false);
    expect(hasLongGap([0, LONG_GAP_SECONDS + 1])).toBe(true);
    // Four hours in all, but no step over three.
    expect(hasLongGap([0, 2 * HOUR, 4 * HOUR])).toBe(false);
    expect(hasLongGap([])).toBe(false);
  });

  it('is in doubt on both sides of the jump, with its times as published', () => {
    const feed = prepared(jumps);
    expect(departuresOn(feed, 0, '2026-12-14')).toMatchObject([
      { time: 14 * HOUR, doubtful: true },
    ]);
    expect(departuresOn(feed, 1, '2026-12-14')).toMatchObject([
      { time: 21 * HOUR, doubtful: true },
    ]);
  });

  it('gives way to the same departure of a trip whose times can be right', () => {
    for (const trips of [
      [jumps, { start: 14 * HOUR }],
      [{ start: 14 * HOUR }, jumps],
    ]) {
      expect(departuresOn(prepared(...trips), 0, '2026-12-14')).toMatchObject([
        { doubtful: false },
      ]);
    }
  });

  it('keeps its doubt as the last departure of the day', () => {
    const day = lineDay(prepared({ start: 5 * HOUR }, jumps), 1, '2026-12-14', 10 * HOUR, 'bus|1')!;
    expect([day.first.doubtful, day.last.doubtful]).toEqual([false, true]);
  });
});

describe('the next departures', () => {
  it('go on with the days after, each with its date, and only the line asked for', () => {
    const feed = prepared({ start: 8 * HOUR }, { route: 1, service: 1, start: 9 * HOUR });
    // Friday 08:30: the tram at 9 is the last of the day, and has no weekend.
    expect(at(nextStopDepartures(feed, 0, '2026-12-18', 8.5 * HOUR, 4))).toEqual([
      '2026-12-18 9',
      '2026-12-19 8',
      '2026-12-20 8',
      '2026-12-21 8',
    ]);
    expect(at(nextStopDepartures(feed, 0, '2026-12-18', 9.5 * HOUR, 1, 'tram|T2'))).toEqual([
      '2026-12-21 9',
    ]);
  });

  it('are none after the timetable ends', () => {
    expect(nextStopDepartures(prepared({}), 0, '2027-06-30', 9 * HOUR, 3)).toEqual([]);
    expect(nextStopDepartures(prepared({}), 0, '2028-01-01', 0, 3)).toEqual([]);
  });
});

describe("a line's day at a stop", () => {
  const feed = prepared(
    { start: 2 * HOUR },
    { start: 5 * HOUR },
    { start: 12 * HOUR },
    { start: 24.5 * HOUR },
  );

  it('goes from 03:00 to 03:00, so the night after belongs to it', () => {
    const day = lineDay(feed, 0, '2026-12-14', 10 * HOUR, 'bus|1')!;
    // 02:00 of the 15th is a trip of the 15th itself, before its 03:00.
    expect([day.date, day.count, day.first.time, day.last.date, day.last.time]).toEqual([
      '2026-12-14',
      4,
      5 * HOUR,
      '2026-12-15',
      2 * HOUR,
    ]);
  });

  it('is the day before for a time before 03:00, and none for a line without departures', () => {
    expect(lineDay(feed, 0, '2026-12-14', HOUR, 'bus|1')?.date).toBe('2026-12-13');
    expect(lineDay(feed, 0, '2026-12-14', HOUR, 'tram|T2')).toBeNull();
  });
});

describe('a line that runs through the night', () => {
  const night = (...hours: number[]) => prepared(...hours.map((h) => ({ start: h * HOUR })));
  const sides = (feed: ReturnType<typeof prepared>, date = '2026-12-14') => {
    const day = lineDay(feed, 0, date, 10 * HOUR, 'bus|1')!;
    return [day.nightBefore, day.nightAfter];
  };

  it('is one with departures at most two hours apart around 03:00', () => {
    expect(NIGHT_GAP_SECONDS).toBe(2 * HOUR);
    expect(sides(night(2, 4, 12))).toEqual([true, true]);
    expect(sides(night(2, 4.1, 12))).toEqual([false, false]);
    // Past midnight on the service day before, as most feeds write it.
    expect(sides(night(4, 23, 24.5, 26.5))).toEqual([true, true]);
    expect(sides(night(5, 12, 24.5))).toEqual([false, false]);
    // The two around 03:00 count, not any two of the night.
    expect(sides(night(1.5, 2.5, 4.6))).toEqual([false, false]);
  });

  it('can be so on one side of the day only', () => {
    // Weekdays only: Friday runs on into its night; Monday has no night before it.
    const feed = prepared({ service: 1, start: 4 * HOUR }, { start: 26 * HOUR, service: 1 });
    expect(sides(feed, '2026-12-14')).toEqual([false, true]);
    expect(sides(feed, '2026-12-18')).toEqual([true, false]);
    expect(sides(feed, '2026-12-16')).toEqual([true, true]);
  });

  it('is not told from a trip whose times jump by hours', () => {
    const feed = prepared(
      { start: 4 * HOUR },
      { start: 2 * HOUR, offsets: [0, 7 * HOUR, 7 * HOUR + 600] },
    );
    expect(sides(feed)).toEqual([false, false]);
  });
});

describe('the lines, poles and names of the stops', () => {
  it('puts lines in the order of their numbers, with their destinations, the most frequent first', () => {
    const feed: TransitFeed = {
      ...feedOf(
        { route: 0 },
        { route: 1, headsign: 'Zoo' },
        { route: 1 },
        { route: 1 },
        { route: 2 },
      ),
      routes: [
        { name: '10', mode: 'bus' },
        { name: '2', mode: 'bus' },
        { name: '2', mode: 'tram' },
      ],
    };
    expect(linesByStop(feed)[0].map((l) => [l.key, l.destinations])).toEqual([
      ['bus|2', ['Park', 'Zoo']],
      ['tram|2', ['Park']],
      ['bus|10', ['Park']],
    ]);
  });

  it('finds the poles of the same name within 300 m, the nearest first', () => {
    const stop = (name: string, latitude: number) => ({ name, longitude: 0.1, latitude });
    const feed: TransitFeed = {
      ...TEST_TRANSIT_FEED,
      stops: [
        stop('Piața Mare', 0.5),
        stop('Piata mare', 0.502),
        stop('Piața Mare', 0.5005),
        stop('Piața Mare', 0.504),
        stop('Piața Mică', 0.5),
      ],
    };
    const poles = nearbyPoles(feed, 0);
    expect(poles.map((p) => p.stop)).toEqual([2, 1]);
    expect(Math.round(poles[0].metres)).toBe(56);
  });

  it('names the lines left out where they stop', () => {
    const line = { line: '9', mode: 'bus', reason: 'headway' as const, trips: 3, stops: [1] };
    const feed: TransitFeed = { ...TEST_TRANSIT_FEED, leftOut: [line] };
    expect(leftOutAt(feed, 1)).toEqual([line]);
    expect(leftOutAt(feed, 0)).toEqual([]);
    expect(leftOutAt(TEST_TRANSIT_FEED, 1)).toEqual([]);
  });

  it('lists a line whose trips are all left out at the stop, apart from one that only ends there', () => {
    const left = (line: string, stops: number[]) => ({
      line,
      mode: 'bus',
      reason: 'headway' as const,
      trips: 3,
      stops,
    });
    const feed: TransitFeed = { ...feedOf({}), leftOut: [left('9', [1, 2]), left('1', [0, 2])] };
    const lines = linesByStop(feed);
    // Line 1 has trips of the file from Market: those are listed, and the card says that others are missing.
    expect(lines[0]).toEqual([{ key: 'bus|1', mode: 'bus', name: '1', destinations: ['Park'] }]);
    expect(lines[1].map((l) => [l.name, l.withoutTimes])).toEqual([
      ['1', undefined],
      ['9', true],
    ]);
    // At Park the file's trips of line 1 end, but trips it lacks leave from there.
    expect(lines[2].map((l) => [l.name, l.withoutTimes])).toEqual([
      ['1', true],
      ['9', true],
    ]);
  });

  it('finds stops by the words of their name, but not those of an older file, which have no id', () => {
    const feeds = [{ feed: TEST_TRANSIT_FEED, name: 'Northtown · NT' }];
    expect(findStops(feeds, ' station ', 5)).toEqual({
      stops: [{ feed: 'gtfs-xx-northtown', city: 'Northtown · NT', stop: 1, name: 'Station' }],
      total: 1,
    });
    expect(findStops(feeds, 'a', 2)).toMatchObject({ total: 3 });
    expect(findStops(feeds, 'a', 2).stops).toHaveLength(2);
    expect(findStops(feeds, '  ', 5).total).toBe(0);
    const older = TEST_TRANSIT_FEED.stops.map(({ name, longitude, latitude }) => ({
      name,
      longitude,
      latitude,
    }));
    expect(
      findStops([{ feed: { ...TEST_TRANSIT_FEED, stops: older }, name: '' }], 'park', 5).total,
    ).toBe(0);
  });

  it('reads a stop from the link as it was written, slashes and all', () => {
    expect(parseStopRef(stopRef('gtfs-a', 'm/1'))).toEqual({ feed: 'gtfs-a', stop: 'm/1' });
    expect(parseStopRef('gtfs-a')).toBeNull();
    expect(parseStopRef('/x')).toBeNull();
    expect(parseStopRef('gtfs-a/')).toBeNull();
  });
});
