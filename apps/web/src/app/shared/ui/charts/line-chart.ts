import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { SeriesPoint } from '../../../domain/models/observations';
import { formatPeriod, formatValue } from '../../util/format';
import { CHART_INK } from '../../util/palette';
import { AXIS_LABEL, TEXT_STYLE, TOOLTIP_BASE, VALUE_AXIS_BASE } from './chart-theme';

export interface LineSeries {
  readonly id: string;
  readonly name: string;
  /** Categorical colour assigned by the caller to the entity (colour follows the entity, never its rank). */
  readonly color: string;
  readonly points: readonly SeriesPoint[];
}

/**
 * Time-series line chart: 2px lines, axis crosshair tooltip, legend for ≥ 2 series and direct end labels
 * for ≤ 4 series. A single axis always (no dual axes).
 */
@Component({
  selector: 'lx-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective],
  template: `<div echarts class="chart" [options]="options()" [style.height.px]="height()"></div>`,
  styles: `
    :host {
      display: block;
    }
    .chart {
      width: 100%;
    }
  `,
})
export class LineChart {
  readonly series = input.required<readonly LineSeries[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  readonly height = input(280);

  protected readonly options = computed<EChartsCoreOption>(() => {
    const series = this.series();
    const unit = this.unit();
    const decimals = this.decimals();
    const periods = [...new Set(series.flatMap((s) => s.points.map((p) => p.period)))].sort();
    const showLegend = series.length >= 2;
    const endLabels = series.length >= 2 && series.length <= 4;

    return {
      textStyle: TEXT_STYLE,
      animationDuration: 300,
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
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? formatValue(v, unit, decimals) : '–',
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
      series: series.map((s) => {
        const byPeriod = new Map(s.points.map((p) => [p.period, p.value]));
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
        };
      }),
    };
  });
}

function compactAxis(value: number): string {
  return new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}
