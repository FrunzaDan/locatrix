import type { TransitFeed } from '../../../interfaces/transit';
import { TEST_TRANSIT_FEED } from '../../../testing/test-transit';
import {
  prepareFeed,
  runningTrip,
  runningTrips,
  serviceRuns,
  SLOT_SECONDS,
  tripPosition,
  withinValidity,
} from './transit-schedule';

// 2026-12-14 is a Monday, 2027-01-01 a Friday (a removed date of the tram), 2027-01-02 a Saturday.

describe('transit schedule', () => {
  const daily = TEST_TRANSIT_FEED.services[0];
  const weekdays = TEST_TRANSIT_FEED.services[1];

  it('runs a service on the days of its calendars, plus added dates, minus removed ones', () => {
    expect(serviceRuns(daily, '2027-01-02')).toBe(true);
    expect(serviceRuns(weekdays, '2026-12-14')).toBe(true);
    expect(serviceRuns(weekdays, '2027-01-02')).toBe(false);
    expect(serviceRuns(weekdays, '2027-01-01')).toBe(false);
    expect(serviceRuns(weekdays, '2027-07-05')).toBe(false); // a Monday past the calendar
    const special = { ...weekdays, added: ['2027-01-02', '2027-07-05'] };
    expect(serviceRuns(special, '2027-01-02')).toBe(true);
    expect(serviceRuns(special, '2027-07-05')).toBe(true);
    expect(serviceRuns({ ...special, removed: ['2027-01-02'] }, '2027-01-02')).toBe(false);
  });

  it('puts a vehicle on the straight line between its two stops by the scheduled times, or at a stop', () => {
    const prepared = prepareFeed(TEST_TRANSIT_FEED);
    // 08:05 on a Monday: bus 1 halfway Market → Station, tram T2 leaving Park.
    expect(runningTrips(prepared, '2026-12-14', 29100)).toEqual([
      {
        trip: 0,
        serviceDate: '2026-12-14',
        time: 29100,
        from: 0,
        to: 1,
        fraction: 0.5,
        longitude: 0.2,
        latitude: 0.5,
        bearing: 90,
      },
      {
        trip: 1,
        serviceDate: '2026-12-14',
        time: 29100,
        from: 0,
        to: 0,
        fraction: 0,
        longitude: 0.3,
        latitude: 0.7,
        bearing: null,
      },
    ]);
    // 08:10: the bus is at Station; 08:20 at Park, its last stop (still under way, both ends included).
    expect(tripPosition(TEST_TRANSIT_FEED, 0, 29400)).toEqual(
      expect.objectContaining({ from: 1, to: 1, longitude: 0.3, latitude: 0.5 }),
    );
    expect(tripPosition(TEST_TRANSIT_FEED, 0, 30000)).toEqual(
      expect.objectContaining({ from: 2, to: 2, longitude: 0.3, latitude: 0.7 }),
    );
    expect(tripPosition(TEST_TRANSIT_FEED, 0, 30001)).toBeNull();
    expect(tripPosition(TEST_TRANSIT_FEED, 0, 28799)).toBeNull();
    // 08:15:30 the bus is a quarter of the way Station → Park.
    const quarter = tripPosition(TEST_TRANSIT_FEED, 0, 29550)!;
    expect([quarter.from, quarter.to, quarter.fraction]).toEqual([1, 2, 0.25]);
    expect(quarter.latitude).toBeCloseTo(0.55, 10);
  });

  it('leaves out the tram on a weekend and on its removed date', () => {
    const prepared = prepareFeed(TEST_TRANSIT_FEED);
    expect(runningTrips(prepared, '2027-01-02', 29100).map((r) => r.trip)).toEqual([0]);
    expect(runningTrips(prepared, '2027-01-01', 29100).map((r) => r.trip)).toEqual([0]);
    expect(runningTrips(prepared, '2027-01-04', 29100).map((r) => r.trip)).toEqual([0, 1]);
    expect(runningTrips(prepared, '2027-01-04', 40000)).toEqual([]);
  });

  it("finds the previous date's trips still running past midnight on its own service date", () => {
    const night: TransitFeed = {
      ...TEST_TRANSIT_FEED,
      services: [TEST_TRANSIT_FEED.services[1]],
      // Leaves Market 23:50, reaches Station 00:10 the next day.
      trips: [{ route: 0, service: 0, stops: [0, 1], start: 85800, offsets: [0, 1200] }],
    };
    const prepared = prepareFeed(night);
    // Friday 2027-01-08 00:00 → the Thursday's trip, halfway.
    expect(runningTrips(prepared, '2027-01-08', 0)).toEqual([
      expect.objectContaining({ trip: 0, serviceDate: '2027-01-07', time: 86400, fraction: 0.5 }),
    ]);
    // Saturday 00:00: Friday's trip still runs; Sunday 00:00: Saturday has none.
    expect(runningTrips(prepared, '2027-01-09', 0).map((r) => r.serviceDate)).toEqual([
      '2027-01-08',
    ]);
    expect(runningTrips(prepared, '2027-01-10', 0)).toEqual([]);
    // Thursday 23:55 counts on the Thursday itself.
    expect(runningTrips(prepared, '2027-01-07', 86100)[0].serviceDate).toBe('2027-01-07');
  });

  it('indexes every trip in each quarter of an hour it is under way, and never a trip with one stop', () => {
    const feed: TransitFeed = {
      ...TEST_TRANSIT_FEED,
      trips: [
        ...TEST_TRANSIT_FEED.trips,
        { route: 0, service: 0, stops: [0], start: 29000, offsets: [0] },
      ],
    };
    const prepared = prepareFeed(feed);
    const slot = (t: number) => {
      const s = Math.floor(t / SLOT_SECONDS);
      return [...prepared.slotTrips.slice(prepared.slotStart[s], prepared.slotStart[s + 1])];
    };
    expect(slot(28800)).toEqual([0, 1]); // 08:00–08:15
    expect(slot(29700)).toEqual([0, 1]); // 08:15–08:30
    expect(slot(30600)).toEqual([]);
    expect(runningTrips(prepared, '2026-12-14', 29000).map((r) => r.trip)).toEqual([0]);
  });

  it('has nothing under way outside the validity, though calendars go on for decades', () => {
    const prepared = prepareFeed({
      ...TEST_TRANSIT_FEED,
      services: TEST_TRANSIT_FEED.services.map((s) => ({
        ...s,
        calendars: s.calendars.map((c) => ({ ...c, from: '2020-01-01', to: '2080-12-31' })),
      })),
    });
    expect(runningTrips(prepared, '2027-06-30', 29100).length).toBe(2);
    expect(runningTrips(prepared, '2027-07-01', 29100)).toEqual([]);
    expect(runningTrips(prepared, '2026-11-30', 29100)).toEqual([]);
    expect(runningTrip(prepared, 0, '2027-07-01', '2027-07-01', 29100)).toBeNull();
  });

  it('tells whether a date is within a feed’s validity', () => {
    expect(withinValidity(TEST_TRANSIT_FEED, '2026-12-01')).toBe(true);
    expect(withinValidity(TEST_TRANSIT_FEED, '2027-07-01')).toBe(false);
  });

  it('keeps a tick on a large city cheap (50,000 trips)', () => {
    const feed = syntheticFeed(50_000);
    const started = performance.now();
    const prepared = prepareFeed(feed);
    const prepareMs = performance.now() - started;
    const ticks = 120;
    let vehicles = 0;
    const tickStart = performance.now();
    for (let i = 0; i < ticks; i++) {
      // A minute of the clock per frame around the evening peak.
      vehicles = runningTrips(prepared, '2026-12-14', 61200 + i * 60).length;
    }
    const tickMs = (performance.now() - tickStart) / ticks;
    // Printed for the wave's report (jsdom, one core); the bound only catches a regression to a full scan per tick.
    console.info(
      `transit 50k trips: prepare ${prepareMs.toFixed(1)} ms, tick ${tickMs.toFixed(3)} ms, ${vehicles} under way`,
    );
    expect(vehicles).toBeGreaterThan(1000);
    expect(tickMs).toBeLessThan(16);
  });
});

/** `trips` trips of 30 stops 2 minutes apart, starting evenly from 05:00 to 23:00, every day, over a 40×40 grid of stops. */
function syntheticFeed(trips: number): TransitFeed {
  const stops = Array.from({ length: 1600 }, (_, i) => ({
    name: `S${i}`,
    longitude: 21 + (i % 40) * 0.005,
    latitude: 45.7 + Math.floor(i / 40) * 0.005,
  }));
  return {
    ...TEST_TRANSIT_FEED,
    stops,
    services: [TEST_TRANSIT_FEED.services[0]],
    trips: Array.from({ length: trips }, (_, i) => {
      const start = 18000 + Math.floor((i * 64800) / trips);
      return {
        route: i % 2,
        service: 0,
        stops: Array.from({ length: 30 }, (_, k) => (i * 7 + k) % 1600),
        start,
        offsets: Array.from({ length: 30 }, (_, k) => k * 120),
      };
    }),
  };
}
