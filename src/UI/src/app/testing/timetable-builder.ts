import type { TimetableArtifact, TimetableTrain } from '../interfaces/timetable';
import { TEST_TIMETABLE } from './test-timetable';

/** "08:30" in seconds; hours past 24 are after midnight. */
export const hm = (text: string): number => {
  const [h, m] = text.split(':').map(Number);
  return h * 3600 + m * 60;
};

/** "A 08:00 | B 08:30 08:32 | C 09:00": a train with one time at its ends, arrival and departure between. */
export function train(number: string, stops: string, days = 127): TimetableTrain {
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

/** A timetable of these trains only, its stations named by their codes. */
export function timetable(...trains: TimetableTrain[]): TimetableArtifact {
  const codes = [...new Set(trains.flatMap((t) => t.stops.map((s) => s.station)))];
  return { ...TEST_TIMETABLE, stations: codes.map((code) => ({ code, name: code })), trains };
}
