import type { TimetableTrain } from '../../interfaces/timetable';
import { TEST_TIMETABLE } from '../../testing/test-timetable';
import { nextCalls, nextDepartures, nextDeparturesAcrossDays, stopsAfter } from './station-calls';
import { clockText } from './timetable-days';

const at = (...codes: string[]) => new Set(codes);
const text = (c: { date: string; time: number; train: TimetableTrain; serviceDate: string }) =>
  `${c.date} ${clockText(c.time)} ${c.train.number} (${c.serviceDate})`;

describe('station calls', () => {
  it('lists the next arrivals with where each train comes from, and no first stop among them', () => {
    // Monday: R 100 reaches Beta at 02:00; IR 200 starts on Monday and reaches it at 00:20 on Tuesday.
    const beta = nextCalls(TEST_TIMETABLE, at('2'), '2026-12-14', 0, 'arrival', 3);
    expect(beta.map(text)).toEqual([
      '2026-12-14 02:00 100 (2026-12-14)',
      '2026-12-15 00:20 200 (2026-12-14)',
      '2026-12-15 02:00 100 (2026-12-15)',
    ]);
    expect(beta.map((c) => c.origin.name)).toEqual(['Alpha', 'Alpha', 'Alpha']);
    expect(nextCalls(TEST_TIMETABLE, at('1'), '2026-12-14', 0, 'arrival')).toEqual([]);
  });

  it('gives the train of the day before that calls after midnight its own service date', () => {
    const [first] = nextCalls(TEST_TIMETABLE, at('2'), '2026-12-15', 600, 'arrival', 1);
    expect(text(first)).toBe('2026-12-15 00:20 200 (2026-12-14)');
    // It has not run on the Tuesday before.
    expect(nextCalls(TEST_TIMETABLE, at('2'), '2026-12-16', 600, 'arrival', 1).map(text)).toEqual([
      '2026-12-16 02:00 100 (2026-12-16)',
    ]);
  });

  it('names the stops after a call; none leaves from the last stop', () => {
    const [r100] = nextDepartures(TEST_TIMETABLE, at('1'), '2026-12-14', 0);
    expect(stopsAfter(r100).map((s) => s.station)).toEqual(['2', '3']);
    expect(nextDepartures(TEST_TIMETABLE, at('3'), '2026-12-14', 0)).toEqual([]);
  });

  it('stops at the end of the validity and after a week without a train', () => {
    expect(nextDeparturesAcrossDays(TEST_TIMETABLE, at('1'), '2027-12-11', 7200)).toEqual([]);
    const mondays = { ...TEST_TIMETABLE, trains: [TEST_TIMETABLE.trains[1]] };
    expect(nextDeparturesAcrossDays(mondays, at('1'), '2026-12-15', 0).map(text)).toEqual([
      '2026-12-21 23:50 200 (2026-12-21)',
    ]);
  });
});
