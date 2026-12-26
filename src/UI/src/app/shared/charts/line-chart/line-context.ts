import { ChartInk } from '../../../core/theme/palette';
import { FlaggedPoint } from '../../analytics/flags';

/** One of the other places behind the lines of a chart: thin and grey, named when pointed at. */
export interface ContextLine {
  readonly id: string;
  readonly name: string;
  readonly points: readonly FlaggedPoint[];
}

const ID = 'context:';

/** The id of the context line an ECharts event is about; null for any other series. */
export function contextId(seriesId: string | undefined): string | null {
  return seriesId?.startsWith(ID) ? seriesId.slice(ID.length).replace(/#\d+$/, '') : null;
}

/**
 * The context lines as ECharts series, under the chart's own. They are not in the legend or the axis tooltip. A line is
 * drawn in pieces at each break of its series, so no segment joins two methods (ADR-0106).
 */
export function contextSeries(
  lines: readonly ContextLine[],
  periods: readonly string[],
  ink: ChartInk,
): object[] {
  return lines.flatMap((line) =>
    pieces(line.points).map((piece, i) => {
      const values = new Map(piece.map((p) => [p.period, p.value]));
      return {
        id: `${ID}${line.id}#${i}`,
        name: line.name,
        type: 'line',
        data: periods.map((p) => values.get(p) ?? null),
        connectNulls: false,
        // A piece of one value has no line to show.
        showSymbol: piece.length === 1,
        symbolSize: 3,
        triggerLineEvent: true,
        lineStyle: { width: 1, color: ink.axis, opacity: 0.7 },
        itemStyle: { color: ink.axis },
        emphasis: { focus: 'none', lineStyle: { width: 2.5, color: ink.secondary, opacity: 1 } },
        tooltip: { show: false },
        z: 1,
      };
    }),
  );
}

function pieces(points: readonly FlaggedPoint[]): FlaggedPoint[][] {
  const out: FlaggedPoint[][] = [];
  for (const p of points) {
    if (out.length === 0 || p.flag?.seriesBreak) {
      out.push([]);
    }
    out[out.length - 1].push(p);
  }
  return out;
}
