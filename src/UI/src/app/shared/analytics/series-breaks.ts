import type { DatasetInfo } from '../../interfaces/catalog';
import { formatPeriod } from '../../core/i18n/format';
import { listInWords } from '../../core/i18n/text';
import { changeFlags, SeriesBreak, ValueFlag, valueFlag } from './flags';
import { ObservationIndex } from './observation-index';

/**
 * A change measured across a break in a series (ADR-0106). The source's flag sits on the first value of the new method
 * only, so a change from 2022 to 2025 crosses a break of 2023 although neither end carries the flag, and one from 2023 to
 * 2025 crosses none although its start does. Everything that sets two periods of one series against each other asks here.
 * Only flags the catalog marks `seriesBreak` count: provisional, small-group and coverage-gap flags keep their own rules.
 */

/** The dataset, as far as its flags go. */
type Flagged = Pick<DatasetInfo, 'flags'>;

/** Whether a break at `period` falls between two values: after the earlier one, up to and including the later one. */
export function isBetween(period: string, from: string, to: string): boolean {
  const [start, end] = from <= to ? [from, to] : [to, from];
  return period > start && period <= end;
}

/** The points of one series that start a new method after `from`, up to and including `to`, oldest first. */
export function breaksBetween<
  P extends {
    readonly period: string;
    readonly flag?: Pick<ValueFlag, 'seriesBreak'> | null;
  },
>(points: Iterable<P>, from: string, to: string): P[] {
  return [...points]
    .filter((p) => !!p.flag?.seriesBreak && isBetween(p.period, from, to))
    .sort((a, b) => a.period.localeCompare(b.period));
}

/** The dataset's flag codes that mark a break in the series; empty for most datasets. */
export function breakCodes(dataset: Flagged | null | undefined): ReadonlySet<string> {
  return new Set((dataset?.flags ?? []).filter((f) => f.seriesBreak).map((f) => f.code));
}

/**
 * The periods a change needs loaded: its two ends, and of a dataset with breaks every period between them, where the flag
 * of a break may sit. `periods` are the indicator's at the level, in any order.
 */
export function spanPeriods(
  dataset: Flagged | null | undefined,
  periods: readonly string[],
  from: string,
  to: string,
): string[] {
  const between =
    breakCodes(dataset).size > 0
      ? periods.filter((p) => isBetween(p, from, to) && !isEnd(p, from, to))
      : [];
  return [...new Set([from, ...between, to])].sort();
}

/** Whether `indexes` together hold every period of the span, so that no break in it goes unseen. */
export function spanHeld(
  indexes: readonly (ObservationIndex | null | undefined)[],
  dataset: Pick<DatasetInfo, 'id' | 'flags'>,
  periods: readonly string[],
  from: string,
  to: string,
): boolean {
  return spanPeriods(dataset, periods, from, to).every((p) =>
    indexes.some((i) => i?.datasetId === dataset.id && i.holds(p)),
  );
}

const isEnd = (p: string, from: string, to: string) => p === from || p === to;

/** The breaks inside a span of time, for the level and for each place. */
export interface SpanBreaks {
  /** Every break among the places, oldest first (one per period and flag). */
  readonly breaks: readonly SeriesBreak[];
  /** The latest break between the place's two values; null when there is none. */
  of(placeId: string): SeriesBreak | null;
}

export const NO_BREAKS: SpanBreaks = { breaks: [], of: () => null };

/**
 * The breaks of an indicator after `from`, up to and including `to`, among `places`. A place without a value in the break's
 * period carries no flag there, but its other values lie on both sides of it: the break of the places around it counts
 * for it too. `indexes` together hold the span (`spanPeriods`).
 */
export function breaksInSpan(
  indexes: readonly (ObservationIndex | null | undefined)[],
  dataset: Pick<DatasetInfo, 'id' | 'flags'>,
  indicatorId: string,
  from: string,
  to: string,
  places: Iterable<string>,
): SpanBreaks {
  const codes = breakCodes(dataset);
  if (codes.size === 0) {
    return NO_BREAKS;
  }
  const ids = [...places];
  const found = new Map<string, { index: ObservationIndex; breaks: Map<string, SeriesBreak> }>();
  for (const index of indexes) {
    if (index?.datasetId !== dataset.id) {
      continue;
    }
    for (const period of index.periods(indicatorId)) {
      if (
        found.has(period) ||
        !isBetween(period, from, to) ||
        !index.flagCodes(indicatorId, period).some((c) => codes.has(c))
      ) {
        continue;
      }
      const breaks = new Map<string, SeriesBreak>();
      for (const id of ids) {
        const code = index.flag(indicatorId, id, period);
        if (code && codes.has(code) && !breaks.has(code)) {
          breaks.set(code, { period, flag: valueFlag(dataset, code)! });
        }
      }
      if (breaks.size > 0) {
        found.set(period, { index, breaks });
      }
    }
  }
  if (found.size === 0) {
    return NO_BREAKS;
  }
  const latestFirst = [...found].sort(([a], [b]) => b.localeCompare(a));
  return {
    breaks: latestFirst
      .flatMap(([, { breaks }]) => [...breaks.values()])
      .sort((a, b) => a.period.localeCompare(b.period) || a.flag.code.localeCompare(b.flag.code)),
    of: (id) => {
      for (const [period, { index, breaks }] of latestFirst) {
        const own = breaks.get(index.flag(indicatorId, id, period) ?? '');
        if (own) {
          return own;
        }
        if (index.value(indicatorId, id, period) === undefined) {
          return [...breaks.values()][0];
        }
      }
      return null;
    },
  };
}

/**
 * What a flag says besides the break, for the start of a change, where the break itself is no problem: "break in time
 * series, estimated" is "estimated" when the dataset has that flag too. Null when it only says there is a break.
 */
export function besidesBreak(dataset: Flagged, flag: ValueFlag | null): ValueFlag | null {
  if (!flag?.seriesBreak) {
    return flag;
  }
  const rest = (dataset.flags ?? [])
    .filter((f) => !f.seriesBreak && f.label && flag.label.endsWith(`, ${f.label}`))
    .sort((a, b) => b.label!.length - a.label!.length)[0];
  return rest ? valueFlag(dataset, rest.code) : null;
}

/** One end of a change: its period and its value's flag. */
export interface ChangeEnd {
  readonly period: string;
  readonly flag: ValueFlag | null;
}

/**
 * The flags of a change, each with its period in words: those of both ends (`changeFlags`), without a break the series
 * starts with, and the break the change crosses (`crossed`) although neither end carries it.
 */
export function flagsOfChange(
  dataset: Flagged,
  from: ChangeEnd,
  to: ChangeEnd,
  crossed: SeriesBreak | null = null,
): ValueFlag[] {
  const ends = changeFlags(
    { period: formatPeriod(from.period), flag: besidesBreak(dataset, from.flag) },
    { period: formatPeriod(to.period), flag: to.flag },
  );
  return !crossed || crossed.period === to.period
    ? ends
    : [
        { ...crossed.flag, label: `${crossed.flag.label}, ${formatPeriod(crossed.period)}` },
        ...ends,
      ];
}

/** Why a change is not given: in words, with the earliest start after the break (null when there is none yet). */
export interface ChangeBreak {
  readonly text: string;
  readonly start: string | null;
}

/** The nearest start of a change to `to` that crosses none of `breaks`: the period of the last one; null at `to`. */
export function startAfter(
  breaks: readonly Pick<SeriesBreak, 'period'>[],
  to: string,
): string | null {
  const last = breaks
    .map((b) => b.period)
    .sort()
    .at(-1);
  return last !== undefined && last < to ? last : null;
}

/** Why the change from `from` to `to` is not given, and from where one can be: `breaks` are those it crosses. */
export function changeBreak(breaks: readonly SeriesBreak[], from: string, to: string): ChangeBreak {
  const start = startAfter(breaks, to);
  const years = breakYears(breaks);
  const label = breaks.at(-1)?.flag.label ?? '';
  const fromText = formatPeriod(from);
  const toText = formatPeriod(to);
  const why = $localize`:Why a change over time is not given; from and to are periods, years one or more periods in words, label the source's words on what changed@@seriesBreaks.change.why:No change from ${fromText}:from: to ${toText}:to: is given: the method changed in ${years}:years:, so values before and after cannot be compared. Note on the data: ${label}:label:.`;
  return { text: `${why} ${startText(start)}`, start };
}

/** When the method changed, in words: "2021 and 2023". */
export function breakYears(breaks: readonly Pick<SeriesBreak, 'period'>[]): string {
  return listInWords([...new Set(breaks.map((b) => formatPeriod(b.period)))]);
}

/**
 * Why the values of two periods drawn side by side cannot be compared, and the earliest period that can be set beside the
 * later one: `breaks` are those between them.
 */
export function valuesBreak(breaks: readonly SeriesBreak[], a: string, b: string): ChangeBreak {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const start = startAfter(breaks, to);
  const years = breakYears(breaks);
  const label = breaks.at(-1)?.flag.label ?? '';
  const fromText = formatPeriod(from);
  const toText = formatPeriod(to);
  const why = $localize`:Beside two maps of one indicator in two periods, when the way of measuring changed between them; from and to are periods, years one or more periods in words, label the source's words on what changed@@seriesBreaks.values.why:The method changed in ${years}:years:, so the values of ${fromText}:from: and ${toText}:to: cannot be compared, even where the colours are the same. Note on the data: ${label}:label:.`;
  return { text: start === null ? `${why} ${startText(null)}` : why, start };
}

function startText(start: string | null): string {
  if (start === null) {
    return $localize`:After why a change over time is not given, when the new method has only the latest period@@seriesBreaks.change.noStart:There is no earlier period with the new method yet.`;
  }
  const text = formatPeriod(start);
  return $localize`:After why a change over time is not given; start is the earliest period that can be compared, e.g. 2023@@seriesBreaks.change.start:Choose ${text}:start: or later as the start.`;
}

/** Under a figure that compares two periods: why it starts later than the series does. */
export function sinceMethodText(period: string): string {
  const text = formatPeriod(period);
  return $localize`:Under a figure that compares two periods, when the series is older but the way of measuring changed; period is when, e.g. 2012@@seriesBreaks.change.since:From ${text}:period:, when the method changed`;
}
