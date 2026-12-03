import { escapeHtml } from './attribution';
import { FlaggedPoint, seriesBreaks, SeriesBreak, ValueFlag } from './flags';
import { formatPeriod } from './format';

/** One series' line in a trend chart's tooltip. */
export interface TrendTooltipRow {
  /** ECharts' colour marker (its own HTML). */
  readonly marker: string;
  readonly name: string;
  /** The formatted value, or "–". */
  readonly value: string;
  readonly flag: ValueFlag | null | undefined;
}

/** A break in the time series with the names of the shown series that carry it, in chart order. */
export interface PlacedBreak extends SeriesBreak {
  readonly series: readonly string[];
}

/**
 * The breaks in `series` (one per period and flag code, sorted by period), each with the names of the series whose
 * flag marks it. Pass only the series that are shown: a break belongs to its series, not to the chart.
 */
export function placedBreaks(
  series: readonly { readonly name: string; readonly points: readonly FlaggedPoint[] }[],
): PlacedBreak[] {
  return seriesBreaks(series).map((b) => ({
    ...b,
    series: series
      .filter((s) =>
        s.points.some(
          (p) => p.period === b.period && p.flag?.seriesBreak && p.flag.code === b.flag.code,
        ),
      )
      .map((s) => s.name),
  }));
}

/** " for North, South", or "" when no series is named. */
function forSeries(b: PlacedBreak): string {
  return b.series.length > 0 ? ` for ${b.series.join(', ')}` : '';
}

/** "Break in series (break in time series) for North, South": the break in words, naming the series it applies to. */
export function breakLabel(b: PlacedBreak): string {
  return `Break in series (${b.flag.label})${forSeries(b)}`;
}

/** "Break in series: North, South": the short label drawn on the dashed line. */
export function breakLineLabel(b: PlacedBreak): string {
  return `Break in series${b.series.length > 0 ? `: ${b.series.join(', ')}` : ''}`;
}

/** "Break in series (break in time series) in 2023 for North": the break in the text under the chart. */
export function breakNote(b: PlacedBreak): string {
  return `Break in series (${b.flag.label}) in ${formatPeriod(b.period)}${forSeries(b)}`;
}

/**
 * HTML of a trend chart's axis tooltip for one period: the period, each series' value with its source flag in words
 * after it, and a line for a break in the series at that period. Names and labels are escaped.
 */
export function trendTooltip(
  period: string,
  rows: readonly TrendTooltipRow[],
  breaks: readonly PlacedBreak[],
): string {
  const lines = rows.map(
    (r) =>
      `${r.marker}${escapeHtml(r.name)}&nbsp;&nbsp;<b>${escapeHtml(r.value)}</b>` +
      (r.flag ? ` (${escapeHtml(r.flag.label)})` : ''),
  );
  for (const b of breaks.filter((x) => x.period === period)) {
    lines.push(`<i>${escapeHtml(breakLabel(b))}</i>`);
  }
  return [`<b>${escapeHtml(formatPeriod(period))}</b>`, ...lines].join('<br/>');
}
