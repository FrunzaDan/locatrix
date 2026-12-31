import { escapeHtml } from '../map/attribution';
import { FlaggedPoint, seriesBreaks, SeriesBreak, ValueFlag } from '../analytics/flags';
import { formatPeriod } from '../../core/i18n/format';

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
  const names = b.series.join(', ');
  return b.series.length > 0
    ? $localize`:Ends the text of a break in a time series, with a leading space; names are series (place) names@@places.trendChart.forSeries: for ${names}:names:`
    : '';
}

/** "Break in series (break in time series) for North, South": the break in words, naming the series it applies to. */
export function breakLabel(b: PlacedBreak): string {
  const label = b.flag.label;
  const series = forSeries(b);
  return $localize`:Break in a time series in a chart's tooltip; flag is the source's flag label, series the ending for North, South or nothing@@places.trendChart.breakLabel:Break in series (${label}:flag:)${series}:series:`;
}

/** Most series a dashed line's label names: longer lists are cut off or run into the next label on a phone. */
const MAX_NAMED = 2;

/**
 * "Break in series: North, South": the short label drawn on the dashed line. It names the series only when that tells
 * something and fits: some of the `lines` shown, not all, and at most two. The tooltip and the note name them all.
 */
export function breakLineLabel(b: PlacedBreak, lines: number): string {
  const names = b.series.join(', ');
  return b.series.length > 0 && b.series.length < lines && b.series.length <= MAX_NAMED
    ? $localize`:Short label on the dashed line of a break in a time series, with the series names@@places.trendChart.breakLineNamed:Break in series: ${names}:names:`
    : $localize`:Short label on the dashed line of a break in a time series@@places.trendChart.breakLine:Break in series`;
}

/** "Break in series (break in time series) in 2023 for North": the break in the text under the chart. */
export function breakNote(b: PlacedBreak): string {
  const label = b.flag.label;
  const period = formatPeriod(b.period);
  const series = forSeries(b);
  return $localize`:Break in a time series under a chart; flag is the source's flag label, series the ending for North, South or nothing@@places.trendChart.breakNote:Break in series (${label}:flag:) in ${period}:period:${series}:series:`;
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
