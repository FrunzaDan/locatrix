import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { chartSnapshot, ImageSnapshot, ImageTarget } from '../../../utils/image-credits';
import { FlaggedPoint, flagLegend, ValueFlag } from '../../../utils/flags';
import { formatCompact, formatPeriod, formatValue } from '../../../utils/format';
import { CHART_INK } from '../../../utils/palette';
import {
  breakLineLabel,
  breakNote,
  PlacedBreak,
  placedBreaks,
  trendTooltip,
} from '../../../utils/trend-chart';
import { AXIS_LABEL, chartMotion, TEXT_STYLE, TOOLTIP_BASE, VALUE_AXIS_BASE } from '../chart-theme';

export interface LineSeries {
  readonly id: string;
  readonly name: string;
  /** Categorical colour assigned by the caller to the entity (colour follows the entity, never its rank). */
  readonly color: string;
  /** Points with the source's flag, if any: flagged points get a diamond and their flag in words in the tooltip. */
  readonly points: readonly FlaggedPoint[];
}

/** Axis-tooltip parameter of one series (the part this chart reads). */
interface AxisParam {
  readonly seriesIndex: number;
  readonly dataIndex: number;
  readonly marker: string;
  readonly seriesName: string;
  readonly value: unknown;
  readonly axisValue: string;
}

/** ECharts' `legendselectchanged` event (the part this chart reads): series name → shown. */
interface LegendSelectChanged {
  readonly selected?: Readonly<Record<string, boolean>>;
}

/**
 * Time-series line chart: 2px lines, axis crosshair tooltip, legend for ≥ 2 series and direct end labels
 * for ≤ 4 series. A single axis always (no dual axes). Values the source flags (ADR-0009 amendment) are marked with
 * a diamond, named in the tooltip and explained under the chart; a flag the catalog marks as a break in the time
 * series also draws a dashed vertical line at its period, labelled "Break in series" with the series it applies to.
 * A break line belongs to its series: hiding a series in the legend hides its break unless another shown series
 * carries the same break, and the label, tooltip and text under the chart name only the shown series.
 */
@Component({
  selector: 'lx-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective],
  templateUrl: './line-chart.component.html',
  styleUrl: './line-chart.component.scss',
})
export class LineChartComponent implements ImageTarget {
  /** The ECharts instance once drawn (for the image download). */
  protected readonly chart = signal<ECharts | null>(null);

  /** The chart as a PNG at twice the pixel ratio ("Download image", wave 11). */
  exportImage(): Promise<ImageSnapshot> {
    try {
      return Promise.resolve(chartSnapshot(this.chart()));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  readonly series = input.required<readonly LineSeries[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  readonly height = input(280);

  /** Names of the series hidden in the legend; new series (a new chart option) show them all again. */
  private readonly hidden = linkedSignal<readonly LineSeries[], ReadonlySet<string>>({
    source: this.series,
    computation: () => new Set<string>(),
  });
  /** The series not hidden in the legend. */
  private readonly shown = computed(() => {
    const hidden = this.hidden();
    return this.series().filter((s) => !hidden.has(s.name));
  });
  /** Breaks in the shown series, from the flags of their points, with the series that carry each. */
  protected readonly breaks = computed(() => placedBreaks(this.shown()));
  /** "b = break in time series; p = provisional", or null when no shown value is flagged. */
  protected readonly flagLegend = computed(() =>
    flagLegend(this.shown().flatMap((s) => s.points.map((p) => p.flag))),
  );
  protected readonly breakNotes = computed(() => this.breaks().map(breakNote));
  /**
   * The break lines for the series shown now, merged into the chart when the legend changes (the full option would
   * redraw the chart and show every series again). A series without a break of its own gets an empty line list so a
   * line it drew before is removed.
   */
  protected readonly breakLines = computed<EChartsCoreOption>(() => {
    const series = this.series();
    const lines = breakMarkLines(series, this.breaks());
    return { series: series.map((s, i) => ({ id: s.id, markLine: lines[i] ?? { data: [] } })) };
  });

  /** Keeps the shown series in step with the legend (ECharts hides a hidden series' marks itself). */
  protected legendChanged(event: LegendSelectChanged): void {
    const selected = event.selected ?? {};
    this.hidden.set(
      new Set(
        Object.entries(selected)
          .filter(([, show]) => !show)
          .map(([name]) => name),
      ),
    );
  }

  protected readonly options = computed<EChartsCoreOption>(() => {
    const series = this.series();
    const unit = this.unit();
    const decimals = this.decimals();
    const periods = [...new Set(series.flatMap((s) => s.points.map((p) => p.period)))].sort();
    const showLegend = series.length >= 2;
    const endLabels = series.length >= 2 && series.length <= 4;
    const flags: ReadonlyMap<string, ValueFlag>[] = series.map(
      (s) => new Map(s.points.flatMap((p) => (p.flag ? [[p.period, p.flag] as const] : []))),
    );
    // A new option shows every series again (the legend is reset), so the lines start from all of them.
    const markLines = breakMarkLines(series, placedBreaks(series));

    return {
      textStyle: TEXT_STYLE,
      ...chartMotion(),
      grid: {
        left: 8,
        right: endLabels ? 96 : 16,
        top: showLegend ? 36 : 12,
        bottom: 8,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      legend: showLegend
        ? {
            top: 0,
            left: 0,
            icon: 'roundRect',
            itemWidth: 12,
            itemHeight: 4,
            textStyle: { color: CHART_INK.secondary },
          }
        : undefined,
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: CHART_INK.axis } },
        formatter: (params: AxisParam | AxisParam[]) => {
          const list = Array.isArray(params) ? params : [params];
          const period = list[0]?.axisValue ?? '';
          // The axis tooltip lists the shown series only: a break is named for those that carry it.
          const listed = list.flatMap((p) => series[p.seriesIndex] ?? []);
          return trendTooltip(
            period,
            list.map((p) => ({
              marker: p.marker,
              name: p.seriesName,
              value: typeof p.value === 'number' ? formatValue(p.value, unit, decimals) : '–',
              flag: flags[p.seriesIndex]?.get(period),
            })),
            placedBreaks(listed),
          );
        },
      },
      xAxis: {
        type: 'category',
        data: periods,
        boundaryGap: false,
        axisLabel: { ...AXIS_LABEL, formatter: (p: string) => formatPeriod(p) },
        axisLine: { lineStyle: { color: CHART_INK.axis } },
        axisTick: { show: false },
      },
      yAxis: {
        ...VALUE_AXIS_BASE,
        scale: true,
        axisLabel: { ...AXIS_LABEL, formatter: (v: number) => compactAxis(v) },
      },
      series: series.map((s, i) => {
        const byPeriod = new Map(s.points.map((p) => [p.period, p.value]));
        const flagged = s.points.filter((p) => p.flag);
        return {
          id: s.id,
          name: s.name,
          type: 'line',
          data: periods.map((p) => byPeriod.get(p) ?? null),
          connectNulls: false,
          showSymbol: false,
          symbolSize: 8,
          lineStyle: { width: 2, color: s.color },
          itemStyle: { color: s.color, borderColor: '#ffffff', borderWidth: 2 },
          emphasis: { focus: 'series' },
          endLabel: endLabels
            ? { show: true, formatter: '{a}', color: CHART_INK.secondary, fontSize: 11 }
            : undefined,
          // Push colliding end labels apart vertically instead of overprinting them.
          labelLayout: endLabels ? { moveOverlap: 'shiftY' } : undefined,
          // Flagged values: a diamond in the series' colour (shape, not colour, says "flagged").
          markPoint:
            flagged.length > 0
              ? {
                  silent: true,
                  symbol: 'diamond',
                  symbolSize: 10,
                  label: { show: false },
                  itemStyle: { color: s.color, borderColor: '#ffffff', borderWidth: 1 },
                  data: flagged.map((p) => ({
                    name: p.flag?.label,
                    coord: [p.period, p.value],
                  })),
                }
              : undefined,
          markLine: markLines[i],
        };
      }),
    };
  });
}

/**
 * The dashed break lines per series of `series`: each break in `breaks` is drawn once, on the first series that
 * carries it, so ECharts hides it with that series; undefined for a series that draws none. The label names the
 * series the break applies to.
 */
function breakMarkLines(
  series: readonly LineSeries[],
  breaks: readonly PlacedBreak[],
): (object | undefined)[] {
  return series.map((s) => {
    const own = breaks.filter((b) => b.series[0] === s.name);
    return own.length > 0
      ? {
          silent: true,
          symbol: ['none', 'none'],
          lineStyle: { color: CHART_INK.secondary, type: 'dashed', width: 1 },
          label: {
            formatter: '{b}',
            position: 'insideEndTop',
            color: CHART_INK.secondary,
            fontSize: 11,
          },
          data: own.map((b) => ({ name: breakLineLabel(b), xAxis: b.period })),
        }
      : undefined;
  });
}

function compactAxis(value: number): string {
  return formatCompact(value, 1);
}
