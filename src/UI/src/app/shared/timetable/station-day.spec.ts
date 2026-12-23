import type { TimetableArtifact } from '../../interfaces/timetable';
import { hm, timetable, train } from '../../testing/timetable-builder';
import { dayUnderWay, stationDay } from './station-day';
import { clockText } from './timetable-days';

/** A Monday. */
const DATE = '2026-12-14';
const day = (t: TimetableArtifact, date = DATE) => stationDay(t, 'A', date);

describe('a station’s day', () => {
  it('runs from three to three: the train after midnight belongs to the evening', () => {
    const t = timetable(
      train('0', 'A 02:59 | B 03:30', 1), // Monday, before the day starts
      train('1', 'A 03:00 | B 03:30'),
      train('2', 'A 12:00 | B 12:30'),
      train('3', 'Z 23:00 | A 24:20 24:25 | B 24:50', 1),
      train('4', 'B 05:00 | A 05:30'), // ends here: no departure
    );
    const found = day(t);
    expect(found.departures).toBe(3);
    expect([found.first?.train.number, found.first?.destination.code]).toEqual(['1', 'B']);
    expect([found.last?.train.number, found.last?.time, found.last?.serviceDate]).toEqual([
      '3',
      hm('24:25'),
      DATE,
    ]);
    expect([found.gap!.from, found.gap!.to].map(clockText)).toEqual(['12:00', '00:25']);
    // The day before ends with the train of 02:59 on Monday, which started that Monday.
    const sunday = day(t, '2026-12-13');
    expect([sunday.last?.train.number, sunday.last?.time, sunday.last?.serviceDate]).toEqual([
      '0',
      hm('26:59'),
      DATE,
    ]);
  });

  it('gives the first of two gaps as long, and none for one departure', () => {
    const even = timetable(
      train('1', 'A 06:00 | B 07:00'),
      train('2', 'A 08:00 | B 09:00'),
      train('3', 'A 10:00 | B 11:00'),
    );
    expect(day(even).gap).toEqual({ from: hm('06:00'), to: hm('08:00') });
    const one = day(timetable(train('1', 'A 06:00 | B 07:00')));
    expect([one.departures, one.gap, one.first?.time === one.last?.time]).toEqual([1, null, true]);
  });

  it('counts two numbers of one train twice and says so, but not two trains of the same minute', () => {
    const doubled = day(
      timetable(train('1', 'A 06:00 | B 07:00'), train('2', 'A 06:00 | B 07:00 07:01 | C 08:00')),
    );
    expect([doubled.departures, doubled.doubled]).toEqual([2, true]);
    const two = day(timetable(train('1', 'A 06:00 | B 07:00'), train('2', 'A 06:00 | C 07:00')));
    expect([two.departures, two.doubled]).toEqual([2, false]);
  });

  it('without a departure gives the next day that has one, or none', () => {
    const fridays = timetable(train('1', 'A 06:00 | B 07:00', 16));
    expect(day(fridays)).toMatchObject({ departures: 0, first: null, nextDate: '2026-12-18' });
    expect(day(fridays, '2027-12-11').nextDate).toBeNull();
    expect(stationDay(fridays, 'X', DATE)).toMatchObject({ departures: 0, nextDate: null });
  });

  it('is still the day before until 03:00', () => {
    expect(['00:00', '02:59', '03:00', '23:59'].map((t) => dayUnderWay(DATE, hm(t)))).toEqual([
      '2026-12-13',
      '2026-12-13',
      DATE,
      DATE,
    ]);
  });

  it('says when trains of a day the timetable does not cover could be missing', () => {
    const t = timetable(train('1', 'A 06:00 | B 07:00'));
    expect(['2026-12-13', DATE, '2027-12-11'].map((d) => day(t, d).outsideValidity)).toEqual([
      true,
      false,
      true,
    ]);
  });
});
