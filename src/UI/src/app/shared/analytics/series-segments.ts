import { TemporalResolution } from '../../interfaces/catalog';
import { formatPeriod } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { FlaggedPoint, ValueFlag } from './flags';
import { missingPeriods } from './period-steps';

/**
 * How a drawn series is honest about its source (ADR-0080 idea 3; ADR-0009 flags): one pure rule set every chart
 * uses, from sparklines to `lx-line-chart`, without knowing any source's codes.
 *
 * - A value whose catalog flag says `seriesBreak` starts a new segment: the line is not joined across the break, a
 *   tick marks it and the flag's label says why ("In 2021, <label>").
 * - A period the dataset's frequency (`temporalResolution`) expects between two published values is a gap: no line
 *   joins them, and the missing periods take their room on the time axis ("No value for 2020"). A snapshot, or a
 *   shape the frequency does not have, expects nothing (`missingPeriods`). With the dataset's published periods
 *   (`published`, the catalog's `periods`), only a period the dataset publishes for some place counts as missing:
 *   an election year is "annual" but the years between elections were never published, so they are no gap.
 * - Any other flagged value (provisional, estimated, a coverage gap…) stays on the line as a hollow point with its
 *   label. So does a break flag on the first value: there is nothing before it to break from.
 */

/** A point of the series with its position on the expected time axis (each missing period takes one slot). */
export interface SlottedPoint<P extends FlaggedPoint = FlaggedPoint> {
  readonly point: P;
  readonly slot: number;
}

/** A break between two published values: `period` is the value whose flag marks it. */
export interface BreakMark {
  readonly period: string;
  readonly previous: string;
  readonly flag: ValueFlag;
  /** Slots of the values on each side (the tick goes between them). */
  readonly fromSlot: number;
  readonly toSlot: number;
}

/** Periods the frequency expects between two published values, none published. */
export interface GapMark {
  readonly after: string;
  readonly before: string;
  /** Oldest first; at least one. */
  readonly missing: readonly string[];
  readonly fromSlot: number;
  readonly toSlot: number;
}

export interface SeriesShape<P extends FlaggedPoint = FlaggedPoint> {
  /** Every point, oldest first. */
  readonly points: readonly SlottedPoint<P>[];
  /** Runs of points joined by a line, oldest first; a run of one point is drawn as a dot. */
  readonly segments: readonly (readonly SlottedPoint<P>[])[];
  readonly breaks: readonly BreakMark[];
  readonly gaps: readonly GapMark[];
  /** Points with a flag that is not drawn as a break (a hollow point). */
  readonly flagged: readonly SlottedPoint<P>[];
  /** Slots on the time axis: the last point's slot + 1 (0 without points). */
  readonly slots: number;
}

/** The segments, breaks, gaps and flagged points of `points` (sorted here, oldest first). */
export function seriesShape<P extends FlaggedPoint>(
  points: readonly P[],
  resolution: TemporalResolution | null | undefined,
  published?: readonly string[] | null,
): SeriesShape<P> {
  const known = published && published.length > 0 ? new Set(published) : null;
  const sorted = [...points].sort((a, b) => a.period.localeCompare(b.period));
  const slotted: SlottedPoint<P>[] = [];
  const segments: SlottedPoint<P>[][] = [];
  const breaks: BreakMark[] = [];
  const gaps: GapMark[] = [];
  const flagged: SlottedPoint<P>[] = [];
  let slot = 0;
  let previous: SlottedPoint<P> | null = null;
  for (const point of sorted) {
    const missing =
      previous && resolution
        ? publishedOnly(missingPeriods(previous.point.period, point.period, resolution), known)
        : [];
    slot = previous ? previous.slot + 1 + missing.length : 0;
    const here: SlottedPoint<P> = { point, slot };
    const flag = point.flag ?? null;
    const isBreak = !!previous && !!flag?.seriesBreak;
    if (previous && missing.length > 0) {
      gaps.push({
        after: previous.point.period,
        before: point.period,
        missing,
        fromSlot: previous.slot,
        toSlot: slot,
      });
    }
    if (previous && flag && isBreak) {
      breaks.push({
        period: point.period,
        previous: previous.point.period,
        flag,
        fromSlot: previous.slot,
        toSlot: slot,
      });
    } else if (flag) {
      flagged.push(here);
    }
    const last = segments.at(-1);
    if (last && missing.length === 0 && !isBreak) {
      last.push(here);
    } else {
      segments.push([here]);
    }
    slotted.push(here);
    previous = here;
  }
  return { points: slotted, segments, breaks, gaps, flagged, slots: previous ? slot + 1 : 0 };
}

/**
 * The time axis of several series drawn on one chart, oldest first: every published period, plus the periods a
 * series' frequency expects between two of them (so a missing period shows as a gap on the axis, never a join).
 */
export function expectedPeriods(
  series: readonly { readonly points: readonly { readonly period: string }[] }[],
  resolution: TemporalResolution | null | undefined,
  published?: readonly string[] | null,
): string[] {
  const known = published && published.length > 0 ? new Set(published) : null;
  const shown = [...new Set(series.flatMap((s) => s.points.map((p) => p.period)))].sort();
  if (!resolution) {
    return shown;
  }
  const all = new Set(shown);
  for (let i = 1; i < shown.length; i++) {
    for (const p of publishedOnly(missingPeriods(shown[i - 1], shown[i], resolution), known)) {
      all.add(p);
    }
  }
  return [...all].sort();
}

/** The missing periods the dataset publishes for some place; all of them when its periods are not known. */
function publishedOnly(missing: string[], known: ReadonlySet<string> | null): string[] {
  return known ? missing.filter((p) => known.has(p)) : missing;
}

/** "In 2021, break in series: another grid" (the label of a break flag says that it is one). */
export function breakText(b: Pick<BreakMark, 'period' | 'flag'>): string {
  const period = formatPeriod(b.period);
  const label = b.flag.label;
  return $localize`:A break in a drawn time series, in words; period is when it starts, label the flag's label, which says itself that the method changed@@seriesBreaks.text.break:In ${period}:period:, ${label}:label:`;
}

/** "No value for 2020", or "No value for 3 periods (2018 to 2020)". */
export function gapText(g: Pick<GapMark, 'missing'>): string {
  const first = formatPeriod(g.missing[0]);
  if (g.missing.length === 1) {
    return $localize`:A period with no published value between two published ones, under or beside a drawn series@@seriesBreaks.text.gapOne:No value for ${first}:period:`;
  }
  const n = g.missing.length;
  const last = formatPeriod(g.missing[g.missing.length - 1]);
  switch (pluralCategory(n)) {
    case 'few':
      return $localize`:Several periods with no published value in a drawn series, plural form "few" (Romanian 2–19; unused in English)@@seriesBreaks.text.gapFew:No value for ${n}:count: periods (${first}:first: to ${last}:last:)`;
    default:
      return $localize`:Several periods with no published value in a drawn series, plural form "other" (English 2+; Romanian 20+, which takes "de")@@seriesBreaks.text.gapOther:No value for ${n}:count: periods (${first}:first: to ${last}:last:)`;
  }
}

/** "Flag in 2023: provisional": a flagged value that is not a break, in words. */
export function flaggedText(p: FlaggedPoint): string {
  const period = formatPeriod(p.period);
  const label = p.flag?.label ?? '';
  return $localize`:A value of a drawn series that its source flags (provisional, estimated…), in words@@seriesBreaks.text.flagged:Flag in ${period}:period:: ${label}:label:`;
}

/** Every break, gap and flagged value of a series in words, in period order (for screen readers and titles). */
export function shapeTexts(shape: SeriesShape): string[] {
  const marks: { readonly period: string; readonly text: string }[] = [
    ...shape.breaks.map((b) => ({ period: b.period, text: breakText(b) })),
    ...shape.gaps.map((g) => ({ period: g.missing[0], text: gapText(g) })),
    ...shape.flagged.map((f) => ({ period: f.point.period, text: flaggedText(f.point) })),
  ];
  return marks.sort((a, b) => a.period.localeCompare(b.period)).map((m) => m.text);
}
