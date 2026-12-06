import { Aggregation } from '../../interfaces/catalog';
import { splitCoverageGaps } from './coverage-gaps';
import { formatPeriod } from '../../core/i18n/format';
import { yearOf } from '../../core/data/observation-parts';
import {
  sameView,
  ValueView,
  ViewContext,
  ViewInputs,
  viewOptions,
  viewValues,
} from './value-view';
import { resolveValueView } from '../url/value-view-url';

/**
 * Play through time (wave 11, agent H; roadmap D5): which periods a play goes through, what it may load, and the one
 * colour scale over the range played (owner, question 3). Pure; the player (`shared/ui/period-player`) and its loader
 * use it.
 */

/**
 * At most this much is loaded for one play of a dataset published per year (ADR-0009 amendment): yearly files, and
 * values in them (the manifest's `observationCount`; the manifest gives no byte sizes). The published files hold
 * 37–67 bytes per value, so 750,000 values is about 30–50 MB of JSON: ten years of the largest per-year dataset fit.
 */
export interface PlayCap {
  readonly files: number;
  readonly values: number;
}
export const PLAY_CAP: PlayCap = { files: 12, values: 750_000 };

/** Milliseconds each period stays on screen while playing. */
export type PlaySpeed = 'slow' | 'normal' | 'fast';
export const PLAY_SPEEDS: Readonly<Record<PlaySpeed, number>> = {
  slow: 2000,
  normal: 1000,
  fast: 500,
};

/** The periods oldest first (the period select lists them latest first). */
export function oldestFirst(periods: readonly string[]): string[] {
  return [...periods].reverse();
}

/**
 * The periods a play goes through, oldest first: from the period shown to the latest, or from the oldest when the
 * shown one is the latest (or not listed). Only the periods `playable` allows.
 */
export function playRange(
  periods: readonly string[],
  shown: string | undefined,
  playable: (period: string) => boolean = () => true,
): string[] {
  const order = oldestFirst(periods).filter(playable);
  const at = shown === undefined ? -1 : order.indexOf(shown);
  return at >= 0 && at < order.length - 1 ? order.slice(at) : order;
}

/** A range cut at the cap: what is played, what it loads, and the first period left out (null: none). */
export interface CappedRange {
  readonly periods: readonly string[];
  readonly files: number;
  readonly values: number;
  readonly stoppedAt: string | null;
}

/**
 * The range up to the cap. `yearValues`: the values in each yearly file (`null` for a dataset published as one file,
 * which is loaded whole and never cut). The first year is always kept: it holds the period shown.
 */
export function capRange(
  range: readonly string[],
  yearValues: ReadonlyMap<string, number> | null,
  cap: PlayCap = PLAY_CAP,
): CappedRange {
  if (!yearValues) {
    return { periods: [...range], files: 0, values: 0, stoppedAt: null };
  }
  const years = new Set<string>();
  const kept: string[] = [];
  let values = 0;
  for (const period of range) {
    const year = yearOf(period);
    const count = yearValues.get(year);
    if (count !== undefined && !years.has(year)) {
      if (kept.length > 0 && (years.size + 1 > cap.files || values + count > cap.values)) {
        return { periods: kept, files: years.size, values, stoppedAt: period };
      }
      years.add(year);
      values += count;
    }
    kept.push(period);
  }
  return { periods: kept, files: years.size, values, stoppedAt: null };
}

/** The periods grouped by the year they are published in, oldest first ("2024-Q1" and "2024-Q2" in "2024"). */
export function periodsByYear(periods: readonly string[]): [string, string[]][] {
  const years = new Map<string, string[]>();
  for (const period of periods) {
    const year = yearOf(period);
    years.set(year, [...(years.get(year) ?? []), period]);
  }
  return [...years];
}

/** One step through the periods (latest first): `1` the next newer, `-1` the next older; undefined past either end. */
export function stepPeriod(
  periods: readonly string[],
  current: string | undefined,
  step: 1 | -1,
): string | undefined {
  const order = oldestFirst(periods);
  const at = current === undefined ? -1 : order.indexOf(current);
  return at < 0 ? order.at(-1) : order[at + step];
}

/** The next frame of a play (frames oldest first): null at the end, unless it loops to the first. */
export function nextFrame(
  frames: readonly string[],
  current: string | undefined,
  loop: boolean,
): string | null {
  const at = current === undefined ? -1 : frames.indexOf(current);
  if (at < 0) {
    return frames[0] ?? null;
  }
  if (at < frames.length - 1) {
    return frames[at + 1];
  }
  return loop && frames.length > 1 ? frames[0] : null;
}

/** The context of a value view at another period. */
export function atPeriod(context: ViewContext, period: string): ViewContext {
  return { ...context, subject: { ...context.subject, period } };
}

/**
 * Whether `view` is still offered at `period` (the values select would keep it there): a change since 2015 is not
 * offered for 2015 itself or before, so a play of it goes through the later periods only.
 */
export function viewHoldsAt(view: ValueView, context: ViewContext, period: string): boolean {
  return (
    view.kind === 'published' ||
    sameView(resolveValueView(view, viewOptions(atPeriod(context, period))), view)
  );
}

/** What one period of a play colours: the measured values (coverage gaps out, ADR-0027) and the country's value. */
export interface PlayFrame {
  readonly period: string;
  readonly values: ReadonlyMap<string, number>;
  readonly countryValue: number | undefined;
  /** How the scale picks its reference (`ViewedValues.aggregation`): a total's is the mean of the values. */
  readonly aggregation: Aggregation;
}

/**
 * A period's values in the view shown, as the page will show them (`viewValues`); null when the view cannot be
 * computed there (the page would fall back to the published values, so the period is not played).
 */
export function playFrame(view: ValueView, inputs: ViewInputs): PlayFrame | null {
  const viewed = viewValues(view, inputs);
  if (viewed.unavailable !== null) {
    return null;
  }
  const { measured } = splitCoverageGaps(
    viewed.values(),
    inputs.index,
    inputs.dataset,
    inputs.indicator.id,
    inputs.period,
  );
  return {
    period: inputs.period,
    values: measured,
    countryValue: viewed.countryValue,
    aggregation: viewed.aggregation,
  };
}

/**
 * One colour scale over a play (owner, question 3): every measured value of every period played, and one reference,
 * the country's value in the last period (a rate's reference; a total's is the mean of these values, `indicatorScale`).
 * A colour then means the same value in every frame.
 */
export interface PlayScale {
  readonly values: readonly number[];
  readonly reference: { readonly value: number | undefined; readonly label: string };
  readonly from: string;
  readonly to: string;
  /** Added to the legend title: "colours fixed over 2015–2024". */
  readonly label: string;
}

/** The fixed scale of the frames played (oldest first); null with fewer than two frames (nothing to play). */
export function playScale(frames: readonly PlayFrame[], countryName: string): PlayScale | null {
  if (frames.length < 2) {
    return null;
  }
  const from = frames[0].period;
  const last = frames[frames.length - 1];
  return {
    values: frames.flatMap((f) => [...f.values.values()]),
    reference: { value: last.countryValue, label: referenceIn(countryName, last.period) },
    from,
    to: last.period,
    label: fixedScaleLabel(from, last.period, last.aggregation === 'sum'),
  };
}

/**
 * "colours fixed over 2015–2024": the legend title's note while a play's scale is on. For a total (`mean`), whose
 * colours compare with the average of the values, it says the average covers every year played (owner, 2026-12-04).
 */
export function fixedScaleLabel(from: string, to: string, mean = false): string {
  const range = `${formatPeriod(from)}–${formatPeriod(to)}`;
  return mean
    ? $localize`:Added to the map legend's title while the period player holds one colour scale over the periods it plays, for a total whose colours compare with the average of the places; range is e.g. 2015–2024@@time.periodRange.fixedScaleMean:colours fixed over ${range}:range:, average of every year played`
    : $localize`:Added to the map legend's title while the period player holds one colour scale over the periods it plays; range is e.g. 2015–2024@@time.periodRange.fixedScale:colours fixed over ${range}:range:`;
}

/** "Romania in 2024": the reference of a play's colours, in sentences such as "Better than Romania in 2024". */
export function referenceIn(countryName: string, period: string): string {
  const shown = formatPeriod(period);
  return $localize`:The country's value in one period, the reference of the colours while playing, used in sentences such as "Better than Romania in 2024"@@time.periodRange.reference:${countryName}:country: in ${shown}:period:`;
}
