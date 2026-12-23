/**
 * The days and times of a published timetable (ADR-0051), shared by God's Eye and a place's page: which trains run on a
 * date, a place's stations, a time of day as text. Dates are `yyyy-MM-dd` calendar dates and times seconds after
 * midnight, both in the timetable's own time zone.
 */
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableTrain,
} from '../../interfaces/timetable';

/** Seconds in a day. */
export const DAY_SECONDS = 86_400;

/** Monday 0 … Sunday 6 of a `yyyy-MM-dd` date. */
export function weekdayIndex(date: string): number {
  return (dateValue(date).getUTCDay() + 6) % 7;
}

/** The date `days` after (or before) `date`. */
export function addDays(date: string, days: number): string {
  const d = dateValue(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `date` moved into [from, to]. */
export function clampDate(date: string, from: string, to: string): string {
  return date < from ? from : date > to ? to : date;
}

/** Whether a train's calendar says it starts a run on `date`. */
export function runsOn(train: TimetableTrain, date: string): boolean {
  const bit = 1 << weekdayIndex(date);
  return train.calendars.some((c) => c.from <= date && date <= c.to && (c.days & bit) !== 0);
}

/** Station code → station. */
export function stationIndex(timetable: TimetableArtifact): Map<string, TimetableStation> {
  return new Map(timetable.stations.map((s) => [s.code, s]));
}

/** The codes of the stations in a place (by the place id the pipeline found). */
export function stationsOfPlace(timetable: TimetableArtifact, placeId: string): Set<string> {
  return new Set(timetable.stations.filter((s) => s.placeId === placeId).map((s) => s.code));
}

/** `HH:MM` of a time of day in seconds (a time past midnight wraps: 90,000 → 01:00). */
export function clockText(seconds: number): string {
  const s = ((Math.floor(seconds) % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * The date and the seconds after midnight of `instant` in `timeZone` (IANA), as the timetable counts them.
 */
export function zonedNow(instant: Date, timeZone: string): { date: string; seconds: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    seconds: Number(part('hour')) * 3600 + Number(part('minute')) * 60 + Number(part('second')),
  };
}

function dateValue(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}
