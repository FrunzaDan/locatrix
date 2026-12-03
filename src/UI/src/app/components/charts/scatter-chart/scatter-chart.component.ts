import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { formatAxisNumber, formatValue } from '../../../utils/format';
import { CATEGORICAL } from '../../../utils/palette';
import { AXIS_LABEL, TEXT_STYLE, TOOLTIP_BASE, VALUE_AXIS_BASE } from '../chart-theme';

export interface ScatterPoint {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}

export interface AxisSpec {
  readonly label: string;
  readonly unit: string;
  readonly decimals: number;
}

/** Single-series scatter (one hue), 10px markers with a white ring, per-point tooltip with both values. */
@Component({
  selector: 'lx-scatter-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective],
  templateUrl: './scatter-chart.component.html',
  styleUrl: './scatter-chart.component.scss',
})
export class ScatterChartComponent {
  readonly points = input.required<readonly ScatterPoint[]>();
  readonly x = input.required<AxisSpec>();
  readonly y = input.required<AxisSpec>();
  readonly height = input(360);

  protected readonly options = computed<EChartsCoreOption>(() => {
    const x = this.x();
    const y = this.y();
    return {
      textStyle: TEXT_STYLE,
      animationDuration: 300,
      grid: {
        left: 16,
        right: 24,
        top: 24,
        bottom: 36,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      tooltip: {
        ...TOOLTIP_BASE,
        trigger: 'item',
        formatter: (p: { data: { name: string; value: [number, number] } }) =>
          `<strong>${escapeHtml(p.data.name)}</strong><br>${escapeHtml(x.label)}: ${formatValue(p.data.value[0], x.unit, x.decimals)}` +
          `<br>${escapeHtml(y.label)}: ${formatValue(p.data.value[1], y.unit, y.decimals)}`,
      },
      xAxis: {
        ...VALUE_AXIS_BASE,
        scale: true,
        name: x.label,
        nameLocation: 'middle',
        nameGap: 28,
        axisLabel: { ...AXIS_LABEL, formatter: formatAxisNumber },
      },
      yAxis: {
        ...VALUE_AXIS_BASE,
        scale: true,
        name: y.label,
        nameLocation: 'end',
        axisLabel: { ...AXIS_LABEL, formatter: formatAxisNumber },
      },
      series: [
        {
          type: 'scatter',
          symbolSize: 10,
          itemStyle: {
            color: CATEGORICAL[0],
            borderColor: '#ffffff',
            borderWidth: 2,
            opacity: 0.9,
          },
          emphasis: { scale: 1.4 },
          data: this.points().map((p) => ({ name: p.name, value: [p.x, p.y] })),
        },
      ],
    };
  });
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}
