import type { TimetableArtifact } from '../../interfaces/timetable';
import { hm, timetable, train } from '../../testing/timetable-builder';
import { clockText, DAY_SECONDS } from './timetable-days';
import { dateOf, trainTrips, TripQuestion } from './train-trips';

/** A Monday. */
const DATE = '2026-12-14';

function find(t: TimetableArtifact, question: Partial<TripQuestion> = {}) {
  const start = question.start ?? hm('08:00');
  return trainTrips(t, {
    from: 'A',
    to: 'C',
    date: DATE,
    by: 'departure',
    start,
    end: start + DAY_SECONDS,
    ...question,
  });
}
const lines = (t: TimetableArtifact, question?: Partial<TripQuestion>) =>
  find(t, question).trips.map(
    (trip) =>
      `${clockText(trip.departs)}-${clockText(trip.arrives)} ${trip.rides
        .map((r) => `${r.train.number}:${r.from.code}-${r.to.code}`)
        .join(' ')}`,
  );
const mondays = (number: string, stops: string) => train(number, stops, 1);

describe('trips by train', () => {
  it('lists the trips worth taking, and none that another one beats', () => {
    const t = timetable(
      mondays('slow', 'A 08:00 | C 11:00'),
      mondays('fast', 'A 08:30 | C 10:00'),
      mondays('late', 'A 09:00 | C 12:00'),
    );
    expect(lines(t)).toEqual(['08:30-10:00 fast:A-C', '09:00-12:00 late:A-C']);
  });

  it('keeps a slower trip with fewer trains, and drops one that only has more', () => {
    const direct = mondays('d', 'A 08:00 | C 10:30');
    const first = mondays('1', 'A 08:00 | B 08:30');
    expect(lines(timetable(direct, first, mondays('2', 'B 08:40 | C 10:00')))).toEqual([
      '08:00-10:00 1:A-B 2:B-C',
      '08:00-10:30 d:A-C',
    ]);
    expect(lines(timetable(direct, first, mondays('2', 'B 08:40 | C 10:30')))).toEqual([
      '08:00-10:30 d:A-C',
    ]);
  });

  it('leaves as late as it can for the same arrival', () => {
    const t = timetable(
      mondays('1', 'A 08:00 | B 08:20'),
      mondays('2', 'A 09:00 | B 09:20'),
      mondays('3', 'B 10:00 | C 11:00'),
    );
    expect(lines(t)).toEqual(['09:00-11:00 2:A-B 3:B-C']);
  });

  it('needs five minutes for a change and none to stay on a train', () => {
    const first = mondays('1', 'A 08:00 | B 08:30');
    expect(lines(timetable(first, mondays('2', 'B 08:35 | C 09:00')))).toHaveLength(1);
    expect(lines(timetable(first, mondays('2', 'B 08:34 | C 09:00')))).toEqual([]);
    expect(lines(timetable(mondays('1', 'A 08:00 | B 08:30 08:30 | C 09:00')))).toHaveLength(1);
  });

  it('boards a train that passes the start twice at its last call, and leaves it at the first at the end', () => {
    const t = timetable(
      mondays(
        '1',
        'A 08:00 | B 08:20 08:21 | A 08:40 08:41 | C 09:00 09:05 | D 09:10 09:11 | C 09:20',
      ),
    );
    expect(lines(t)).toEqual(['08:41-09:00 1:A-C']);
  });

  it('runs past midnight, with a train of the next day, and with one that started the day before', () => {
    const t = timetable(
      mondays('night', 'Z 22:00 | A 23:50 23:55 | B 24:20'),
      train('early', 'B 00:40 | C 01:10', 2),
    );
    const [trip] = find(t).trips;
    expect([trip.departs, trip.arrives]).toEqual([hm('23:55'), hm('25:10')]);
    expect(trip.rides.map((r) => r.serviceDate)).toEqual([DATE, '2026-12-15']);
    expect(dateOf(DATE, trip.arrives)).toBe('2026-12-15');

    // Asked on Tuesday at 00:05: the train is Monday's.
    const late = timetable(mondays('late', 'Z 23:00 | A 24:10 24:12 | C 24:30'));
    const tuesday = find(late, { date: '2026-12-15', start: hm('00:05') }).trips;
    expect(tuesday.map((x) => [x.departs, x.rides[0].serviceDate])).toEqual([[hm('00:12'), DATE]]);
    expect(find(late, { date: '2026-12-16', start: 0 }).trips).toEqual([]);
  });

  it('finds the trips that arrive by a time, by arrival, also those that left the day before', () => {
    const t = timetable(
      train('1', 'A 22:00 | C 24:50', 64), // Sundays
      mondays('2', 'A 06:00 | C 07:59'),
      mondays('3', 'A 07:00 | C 08:01'),
    );
    const by = { by: 'arrival', start: hm('08:01') - DAY_SECONDS, end: hm('08:01') } as const;
    const { trips } = find(t, by);
    expect(trips.map((x) => x.rides[0].train.number)).toEqual(['1', '2']);
    expect([trips[0].departs, trips[0].arrives]).toEqual([-2 * 3600, 50 * 60]);
    expect(dateOf(DATE, trips[0].departs)).toBe('2026-12-13');
  });

  it('judges a trip the same whatever hours are asked about', () => {
    // The first leaves in the hours asked about, the one that beats it after them.
    const t = timetable(mondays('1', 'A 07:59 | C 20:00'), mondays('2', 'A 09:00 | C 19:00'));
    expect(lines(t, { start: hm('07:00'), end: hm('08:00') })).toEqual([]);
  });

  it('finds none for an unknown station, for the same one twice, or longer than a day', () => {
    const t = timetable(mondays('1', 'A 08:00 | C 09:00'), mondays('2', 'A 08:30 | D 33:00'));
    expect(lines(t, { to: 'X' })).toEqual([]);
    expect(lines(t, { from: 'X' })).toEqual([]);
    expect(lines(t, { to: 'A' })).toEqual([]);
    expect(lines(t, { to: 'D' })).toEqual([]);
  });

  it('says when the hours looked at touch the days the timetable does not know', () => {
    const t = timetable(train('1', 'A 08:00 | C 09:00'));
    expect(find(t).outsideValidity).toBe(false);
    expect(find(t, { date: '2026-12-13' }).outsideValidity).toBe(true);
    expect(find(t, { date: '2027-12-11' }).outsideValidity).toBe(true);
    expect(lines(t, { date: '2027-12-11', start: hm('08:01') })).toEqual([]);
  });
});
