import { formatCompact, formatNumber, formatPeriod } from '../../../core/i18n/format';
import { ChartInk } from '../../../core/theme/palette';
import { FlaggedPoint } from '../../analytics/flags';

/** From here on a value written on a line is short ("19.04m"): the exact one is in the tooltip and the table. */
const LONG = 100_000;
/** A line of at least this many points also has its highest and lowest value written on it. */
const EXTREMES_FROM = 8;

/** A value as it is written on a line: no unit (the axis and the heading have it), long ones short. */
export function lineValueText(value: number, decimals: number): string {
  return Math.abs(value) < LONG ? formatNumber(value, decimals) : formatCompact(value, 2);
}

/** The points of one line that have their value written beside them: its ends, its highest and its lowest. */
export function labelledPoints(points: readonly FlaggedPoint[], decimals = 0): FlaggedPoint[] {
  if (points.length < 2) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  // A value that reads the same as an end's says nothing more.
  const written = (p: FlaggedPoint) => lineValueText(p.value, decimals);
  const extremes =
    points.length >= EXTREMES_FROM
      ? [
          points.reduce((a, b) => (b.value > a.value ? b : a)),
          points.reduce((a, b) => (b.value < a.value ? b : a)),
        ].filter((p) => ![first, last].some((end) => written(end) === written(p)))
      : [];
  // An extreme beside an end would print over it: the end is said.
  const at = new Map(points.map((p, i) => [p, i] as const));
  const near = Math.max(1, Math.round(points.length / 10));
  const kept = extremes.filter((p) => {
    const i = at.get(p)!;
    return i > near && i < points.length - 1 - near;
  });
  return [first, ...new Set(kept), last];
}

/**
 * The points of a line drawn as `runs` (its values on the axis, null where another run or none is) that have no
 * neighbour to be joined to: a line alone would not show them.
 */
export function lonePoints(
  points: readonly FlaggedPoint[],
  periods: readonly string[],
  runs: readonly (readonly (number | null)[])[],
): FlaggedPoint[] {
  const lone = new Set(
    runs.flatMap((run) =>
      periods.filter(
        (_, i) => run[i] !== null && (run[i - 1] ?? null) === null && (run[i + 1] ?? null) === null,
      ),
    ),
  );
  return points.filter((p) => lone.has(p.period));
}

/** The dot of a point the line draws, as a mark point. */
function dot(p: FlaggedPoint, color: string, ink: ChartInk) {
  return {
    coord: [p.period, p.value],
    symbol: 'circle',
    // A flagged value already has its hollow point.
    symbolSize: p.flag && !p.flag.seriesBreak ? 0 : 6,
    itemStyle: { color, borderColor: ink.surface, borderWidth: 1 },
  };
}

/** {@link lonePoints} as ECharts mark points: small dots. */
export function loneMarks(points: readonly FlaggedPoint[], color: string, ink: ChartInk): object[] {
  return points.map((p) => dot(p, color, ink));
}

/**
 * The written values of a line as ECharts mark points: a small dot and the value on the side the line leaves free.
 * `floor`: where the axis starts.
 */
export function valueMarks(
  points: readonly FlaggedPoint[],
  decimals: number,
  color: string,
  ink: ChartInk,
  floor = 0,
): object[] {
  const last = points.length - 1;
  const top = Math.max(...points.map((p) => p.value));
  // Where the line is a label's width away, not one step: a flat start may fall right after.
  const reach = Math.max(1, Math.round(points.length / 10));
  return labelledPoints(points, decimals).map((p) => {
    const i = points.indexOf(p);
    const before = points[Math.max(0, i - reach)].value;
    const after = points[Math.min(last, i + reach)].value;
    // At an end the line goes one way only; the lowest point has it above on both sides. Never onto the axis.
    const room = p.value - floor > (top - floor) / 10;
    const under =
      room && (i === 0 ? after > p.value : i === last ? before > p.value : before >= p.value);
    return {
      ...dot(p, color, ink),
      label: {
        show: true,
        formatter: lineValueText(p.value, decimals),
        position: under ? 'bottom' : 'top',
        align: i === 0 ? 'left' : i === last ? 'right' : 'center',
        color: ink.primary,
        fontSize: 12,
        fontWeight: 600,
        textBorderColor: ink.surface,
        textBorderWidth: 3,
      },
    };
  });
}

/**
 * What one line shows, in a sentence: its first and last value with their periods. Null for a line with a break in
 * between (the two are not the same measure, ADR-0106) or with one value.
 */
export function lineSummary(
  name: string,
  points: readonly FlaggedPoint[],
  decimals: number,
): string | null {
  if (points.length < 2 || points.slice(1).some((p) => p.flag?.seriesBreak)) {
    return null;
  }
  const first = points[0];
  const last = points[points.length - 1];
  return $localize`:Over a chart of one line, its name, its first and last value and their periods@@places.lineChart.summary:${name}:name:: ${lineValueText(first.value, decimals)}:first: in ${formatPeriod(first.period)}:from:, ${lineValueText(last.value, decimals)}:last: in ${formatPeriod(last.period)}:to:`;
}
