import { TEST_TIMETABLE, TEST_TRACKS } from '../../../testing/test-timetable';
import { metresBetween } from './along-line';
import { RailTracks } from './rail-tracks';
import {
  addDays,
  clampDate,
  clockText,
  DAY_SECONDS,
  formatClockTime,
  nextDepartures,
  nextDeparturesAcrossDays,
  parseClockDate,
  parseClockTime,
  runningTrains,
  runsOn,
  scheduledPosition,
  stationIndex,
  stationsOfPlace,
  weekdayIndex,
  zonedNow,
} from './timetable-clock';

const [r100, ir200] = TEST_TIMETABLE.trains;
const stations = stationIndex(TEST_TIMETABLE);

describe('timetable clock', () => {
  it('reads dates as Monday 0 … Sunday 6 and moves across months', () => {
    expect(weekdayIndex('2026-12-14')).toBe(0);
    expect(weekdayIndex('2026-12-13')).toBe(6);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(clampDate('2026-12-05', '2026-12-13', '2027-12-11')).toBe('2026-12-13');
    expect(clampDate('2027-01-05', '2026-12-13', '2027-12-11')).toBe('2027-01-05');
  });

  it('runs a train on the dates and weekdays of its calendar only', () => {
    expect(runsOn(ir200, '2026-12-14')).toBe(true);
    expect(runsOn(ir200, '2026-12-15')).toBe(false);
    expect(runsOn(r100, '2026-12-12')).toBe(false);
  });

  it('lists the trains under way, with a train past midnight on the day it started', () => {
    expect(runningTrains(TEST_TIMETABLE, '2026-12-14', 5400).map((r) => r.train.number)).toEqual([
      '100',
    ]);
    expect(runningTrains(TEST_TIMETABLE, '2026-12-14', 86000).map((r) => r.train.number)).toEqual([
      '200',
    ]);
    // 00:10 on Tuesday: IR 200 started on Monday, at 86,400 + 600 on its own count.
    const late = runningTrains(TEST_TIMETABLE, '2026-12-15', 600);
    expect(late.map((r) => [r.train.number, r.serviceDate, r.time])).toEqual([
      ['200', '2026-12-14', DAY_SECONDS + 600],
    ]);
    expect(runningTrains(TEST_TIMETABLE, '2026-12-16', 600)).toEqual([]);
  });

  it('puts a train on the straight line between two stops by the share of scheduled time', () => {
    const half = scheduledPosition(r100, 5400, stations)!;
    expect(half.state).toBe('between');
    expect([half.from.name, half.to.name, half.fraction]).toEqual(['Alpha', 'Beta', 0.5]);
    expect(half.lonLat![0]).toBeCloseTo(0.4, 10);
    expect(half.lonLat![1]).toBeCloseTo(0.4, 10);
    const stopped = scheduledPosition(r100, 7230, stations)!;
    expect([stopped.state, stopped.from.name, stopped.lonLat]).toEqual(['at', 'Beta', [0.6, 0.6]]);
  });

  describe('on the tracks', () => {
    const ways = new RailTracks(TEST_TRACKS).waysOf(r100);
    const on = (time: number) => scheduledPosition(r100, time, stations, ways)!;

    it('puts a train at the share of the length of the track, facing along it', () => {
      const quarter = on(4500);
      expect([quarter.state, quarter.fraction, quarter.bearing]).toEqual(['between', 0.25, 90]);
      expect(quarter.lonLat![0]).toBeCloseTo(0.4005, 4);
      expect(quarter.lonLat![1]).toBeCloseTo(0.2, 6);
      const later = on(6300);
      expect(later.bearing).toBe(0);
      expect(later.lonLat![0]).toBeCloseTo(0.6, 6);
      expect(later.lonLat![1]).toBeCloseTo(0.3995, 4);
    });

    it('starts where the track starts, not at the station beside it', () => {
      expect([on(3600).state, on(3600).lonLat]).toEqual(['at', [0.201, 0.2]]);
    });

    it('never jumps: a straight line starts where the track before it ends', () => {
      const placed = {
        ...TEST_TIMETABLE,
        stations: TEST_TIMETABLE.stations.map((s) =>
          s.code === '3' ? { ...s, longitude: 0.7, latitude: 0.6 } : s,
        ),
      };
      const all = stationIndex(placed);
      const at = (time: number) => scheduledPosition(r100, time, all, ways)!;
      expect([at(7200).state, at(7200).lonLat]).toEqual(['at', [0.6, 0.599]]);
      expect([at(7260).state, at(7260).lonLat]).toEqual(['at', [0.6, 0.599]]);
      expect(at(8000).straight).toEqual([
        [0.6, 0.599],
        [0.7, 0.6],
      ]);
      expect([at(8000).way, at(8000).bearing]).toEqual([null, 89]);
      expect(at(9000).lonLat).toEqual([0.7, 0.6]);
      // Second by second: no step longer than the fastest leg's speed allows.
      const fastest = 88_800 / 3600;
      for (let t = 3601; t <= 9000; t++) {
        expect(metresBetween(at(t - 1).lonLat!, at(t).lonLat!)).toBeLessThan(fastest * 1.05);
      }
    });
  });

  it('gives no drawn position between stops when a station has none', () => {
    const toGamma = scheduledPosition(r100, 8000, stations)!;
    expect([toGamma.from.name, toGamma.to.name, toGamma.lonLat]).toEqual([
      'Beta',
      'Gamma',
      undefined,
    ]);
    expect(scheduledPosition(r100, 100, stations)).toBeNull();
  });

  it('lists the next departures of a place, earliest first, with destination and time', () => {
    const alpha = stationsOfPlace(TEST_TIMETABLE, 'XX1');
    const monday = nextDepartures(TEST_TIMETABLE, alpha, '2026-12-14', 0);
    expect(monday.map((d) => [d.train.number, d.destination.name, clockText(d.time)])).toEqual([
      ['100', 'Gamma', '01:00'],
      ['200', 'Beta', '23:50'],
    ]);
    expect(nextDepartures(TEST_TIMETABLE, alpha, '2026-12-15', 4000)).toEqual([]);
    // A last stop is no departure.
    expect(nextDepartures(TEST_TIMETABLE, new Set(['3']), '2026-12-14', 0)).toEqual([]);
    expect(nextDepartures(TEST_TIMETABLE, alpha, '2026-12-14', 0, 1).length).toBe(1);
  });

  it('carries a departure after midnight of a train that started the day before onto the date', () => {
    const late = {
      ...TEST_TIMETABLE,
      trains: [
        {
          ...ir200,
          stops: [
            { station: '2', departure: 87000 },
            { station: '1', arrival: 88000 },
          ],
        },
      ],
    };
    const tuesday = nextDepartures(late, new Set(['2']), '2026-12-15', 0);
    expect(tuesday.map((d) => [d.train.number, clockText(d.time)])).toEqual([['200', '00:10']]);
  });

  it('writes clock times and reads now in the timetable zone', () => {
    expect(clockText(0)).toBe('00:00');
    expect(clockText(DAY_SECONDS + 3660)).toBe('01:01');
    // 2026-12-14 22:30 UTC is 00:30 on the 15th in Bucharest (UTC+2 in winter).
    expect(zonedNow(new Date('2026-12-14T22:30:00Z'), 'Europe/Bucharest')).toEqual({
      date: '2026-12-15',
      seconds: 1800,
    });
  });

  it('takes the next days first departures after the last train of the day, each with its date', () => {
    const alpha = stationsOfPlace(TEST_TIMETABLE, 'XX1');
    // Monday 2026-12-14 after IR 200 (23:50): R 100 leaves Alpha at 01:00 on each following day.
    const after = nextDeparturesAcrossDays(TEST_TIMETABLE, alpha, '2026-12-14', 86000);
    expect(after.map((d) => [d.date, d.train.number, clockText(d.time)])).toEqual([
      ['2026-12-15', '100', '01:00'],
      ['2026-12-16', '100', '01:00'],
      ['2026-12-17', '100', '01:00'],
    ]);
    // A day with enough departures keeps to that day.
    const same = nextDeparturesAcrossDays(TEST_TIMETABLE, alpha, '2026-12-14', 0, 2);
    expect(same.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-14']);
    // Never past the validity.
    expect(nextDeparturesAcrossDays(TEST_TIMETABLE, alpha, '2027-12-11', 7200)).toEqual([]);
  });

  it('reads and writes the clock of the link', () => {
    expect(parseClockDate('2027-01-04')).toBe('2027-01-04');
    expect(parseClockDate('2027-02-30')).toBeNull();
    expect(parseClockDate('04-01-2027')).toBeNull();
    expect(parseClockDate(undefined)).toBeNull();
    expect(parseClockTime('0000')).toBe(0);
    expect(parseClockTime('2359')).toBe(86340);
    expect(parseClockTime('2400')).toBeNull();
    expect(parseClockTime('0960')).toBeNull();
    expect(parseClockTime('9:00')).toBeNull();
    expect(formatClockTime(23 * 3600 + 45 * 60)).toBe('2345');
    expect(formatClockTime(parseClockTime('0805')!)).toBe('0805');
  });
});
