/**
 * Where a time of a city's timetable comes from (ADR-0116), and how it is written: a time that the publisher did not
 * give exactly is never shown as if it had.
 */
import { formatNumber } from '../../../core/i18n/format';
import { clockText } from '../../../shared/timetable/timetable-days';

/** Given by the feed, given but marked approximate by it, or worked out by the pipeline. */
export type TimeKind = 'given' | 'approximate' | 'interpolated';

const KINDS: Readonly<Record<string, TimeKind>> = {
  g: 'given',
  a: 'approximate',
  i: 'interpolated',
};

/** The kind of the time at a trip's stop (`TransitTrip.timeKinds`; absent: the feed gives every time). */
export function timeKindAt(timeKinds: string | undefined, stop: number): TimeKind {
  return KINDS[timeKinds?.[stop] ?? 'g'];
}

/** "08:12", or "about 08:12". */
export function kindTimeText(time: number, kind: TimeKind): string {
  return kind === 'given'
    ? clockText(time)
    : $localize`:A time that the city's timetable does not give exactly, as in "about 8 o'clock"@@cityStop.time.about:about ${clockText(time)}:time:`;
}

/**
 * A trip that takes longer than this from one stop to the next has probably a wrong time: said, never dropped or
 * corrected. The same limit as the pipeline's `LongGapSeconds` (`GtfsTransit.cs`, issue `transit.trip-long-gap`).
 */
export const LONG_GAP_SECONDS = 3 * 3600;

/** Whether a trip has such a step. Nothing says which side of it is wrong, so every time of the trip is in doubt. */
export function hasLongGap(times: readonly number[]): boolean {
  return times.some((time, i) => i > 0 && time - times[i - 1] > LONG_GAP_SECONDS);
}

/** Why the times of such a trip may be wrong. */
export function whyDoubtful(): string {
  return $localize`:Why some departures of a city stop say "time may be wrong"; HOURS is a number of hours, 3@@cityStop.time.whyDoubtful:“Time may be wrong”: the timetable has this trip taking more than ${formatNumber(LONG_GAP_SECONDS / 3600)}:hours: hours from one stop to the next, so one of its times is probably wrong. Check with the operator.`;
}

/** Why some of the times shown say "about": one sentence per reason. */
export function aboutTimes(shown: Iterable<TimeKind>): readonly string[] {
  const kinds = new Set(shown);
  return [
    ...(kinds.has('approximate')
      ? [
          $localize`:Why some times of a city stop say "about"@@cityStop.time.approximate:“About”: the publisher itself marks these times as approximate.`,
        ]
      : []),
    ...(kinds.has('interpolated')
      ? [
          $localize`:Why some times of a city stop say "about"@@cityStop.time.interpolated:“About”: the publisher gives these trips no time at this stop. We worked it out from the nearest stops with a time, as if every stop between them took equally long.`,
        ]
      : []),
  ];
}
