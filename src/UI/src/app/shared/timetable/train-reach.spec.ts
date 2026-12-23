import type { TimetableArtifact, TimetableTrain } from '../../interfaces/timetable';
import { TEST_TIMETABLE } from '../../testing/test-timetable';
import { MIN_CHANGE_SECONDS, trainReach, TrainReach } from './train-reach';
import { clockText } from './timetable-days';

const DATE = '2026-12-14';
const hm = (text: string): number => {
  const [h, m] = text.split(':').map(Number);
  return h * 3600 + m * 60;
};

/** "A 08:00 | B 08:30 08:32 | C 09:00": a train with one time at its ends, arrival and departure between. */
function train(number: string, stops: string, days = 127): TimetableTrain {
  const parts = stops.split(' | ').map((s) => s.split(' '));
  return {
    operator: 'Rail',
    number,
    category: 'R',
    calendars: [{ from: '2026-12-13', to: '2027-12-11', days }],
    stops: parts.map(([station, a, b], i) => ({
      station,
      ...(i > 0 ? { arrival: hm(a) } : {}),
      ...(i < parts.length - 1 ? { departure: hm(b ?? a) } : {}),
    })),
  };
}

function timetable(...trains: TimetableTrain[]): TimetableArtifact {
  const codes = [...new Set(trains.flatMap((t) => t.stops.map((s) => s.station)))];
  return { ...TEST_TIMETABLE, stations: codes.map((code) => ({ code, name: code })), trains };
}

const lines = (reach: TrainReach | null) =>
  reach!.reached.map(
    (r) =>
      `${r.station.code} ${clockText(r.arrives)} ${r.hours}h ${r.rides
        .map((x) => `${x.train.number}:${x.from.code}-${x.to.code}`)
        .join(' ')}`,
  );

describe('reach by train', () => {
  it('counts the hours from the asked time, the wait included, and stops at three', () => {
    const t = timetable(train('1', 'A 08:50 | B 09:00 09:01 | C 10:00 10:01 | D 11:00 | E 11:01'));
    expect(lines(trainReach(t, 'A', DATE, hm('08:00')))).toEqual([
      'B 09:00 1h 1:A-B',
      'C 10:00 2h 1:A-C',
      'D 11:00 3h 1:A-D',
    ]);
    // Asked after it has left.
    expect(lines(trainReach(t, 'A', DATE, hm('08:51')))).toEqual([]);
    expect(trainReach(t, 'X', DATE, 0)).toBeNull();
  });

  it('changes trains only with the least time between them; none is needed at the start', () => {
    const first = train('1', 'A 08:00 | B 08:30');
    expect(MIN_CHANGE_SECONDS).toBe(300);
    expect(
      lines(trainReach(timetable(first, train('2', 'B 08:34 | C 09:00')), 'A', DATE, hm('08:00'))),
    ).toEqual(['B 08:30 1h 1:A-B']);
    expect(
      lines(trainReach(timetable(first, train('2', 'B 08:35 | C 09:00')), 'A', DATE, hm('08:00'))),
    ).toEqual(['B 08:30 1h 1:A-B', 'C 09:00 1h 1:A-B 2:B-C']);
  });

  it('staying on a train is no change, however short its stop', () => {
    const t = timetable(train('1', 'A 08:00 | B 08:30 08:30 | C 09:00'));
    expect(lines(trainReach(t, 'A', DATE, hm('08:00')))).toContain('C 09:00 1h 1:A-C');
  });

  it('takes the earliest arrival, and of equal ones the way with fewer trains', () => {
    // 2 passes A after B: going back to B to board it there gains nothing.
    const t = timetable(
      train('1', 'A 08:00 | B 08:10'),
      train('2', 'B 08:20 | A 08:30 08:32 | C 09:00'),
      train('3', 'A 08:05 | C 09:10'),
    );
    expect(lines(trainReach(t, 'A', DATE, hm('08:00')))).toEqual([
      'B 08:10 1h 1:A-B',
      'C 09:00 1h 2:A-C',
    ]);
  });

  it('keeps a slower way with fewer trains for a later train both catch', () => {
    const t = timetable(
      train('1', 'A 08:00 | X 08:10'),
      train('2', 'X 08:15 | B 08:30'),
      train('3', 'A 08:00 | B 08:35'),
      train('4', 'B 08:45 | C 09:00'),
    );
    expect(lines(trainReach(t, 'A', DATE, hm('08:00')))).toEqual([
      'X 08:10 1h 1:A-X',
      'B 08:30 1h 1:A-X 2:X-B',
      'C 09:00 1h 3:A-B 4:B-C',
    ]);
  });

  it('crosses midnight both ways: a train of the day before, and one that starts after midnight', () => {
    const night = train('1', 'A 23:50 | B 24:20', 1); // Mondays
    const early = train('2', 'B 00:40 | C 01:10', 2); // Tuesdays
    const t = timetable(night, early);
    const monday = trainReach(t, 'A', DATE, hm('23:30'))!;
    expect(lines(monday)).toEqual(['B 00:20 1h 1:A-B', 'C 01:10 2h 1:A-B 2:B-C']);
    expect(monday.reached[1].rides.map((r) => r.serviceDate)).toEqual(['2026-12-14', '2026-12-15']);
    const late = timetable(train('1', 'Z 23:00 | A 24:10 24:12 | B 24:30', 1));
    expect(lines(trainReach(late, 'A', '2026-12-15', hm('00:05')))).toEqual(['B 00:30 1h 1:A-B']);
    expect(lines(trainReach(late, 'A', '2026-12-16', hm('00:05')))).toEqual([]);
  });

  it('says when the hours run past the last day of the timetable', () => {
    const t = timetable(train('1', 'A 08:00 | B 08:30'));
    expect(trainReach(t, 'A', '2027-12-11', hm('22:00'))!.pastValidity).toBe(true);
    expect(trainReach(t, 'A', '2027-12-11', hm('20:00'))!.pastValidity).toBe(false);
    expect(trainReach(t, 'A', DATE, hm('22:00'))!.pastValidity).toBe(false);
  });
});
