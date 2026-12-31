import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { ECHARTS_PROVIDER } from '../../../core/config/echarts-provider';
import { formatAxisNumber, formatNumber, formatValue } from '../../../core/i18n/format';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { axisLeavesOutZero } from '../../../shared/charts/axis-start';
import { chartChrome, chartMotion, echartsThemeName } from '../../../shared/charts/chart-theme';
import { lineValueText } from '../../../shared/charts/line-chart/line-values';
import { chartSnapshot, ImageSnapshot, ImageTarget } from '../../../shared/export/image-credits';
import { escapeHtml } from '../../../shared/map/attribution';

/** The width (px) under which the names of the bands are written aslant. */
const NARROW = 520;

/** One line: the middle value of each band; null where a band has too few places. */
export interface DistanceLine {
  readonly name: string;
  readonly values: readonly (number | null)[];
  /** The earlier period: lighter and dashed. */
  readonly earlier: boolean;
}

/** The bands across the chart: a short name under the axis and the full one in the tooltip. */
export interface DistanceTick {
  readonly short: string;
  readonly label: string;
}

/**
 * The Distance tab's chart (ADR-0146): the bands of distance across, the middle value of each up. Lines in ink, not in a
 * colour of the value scale: the later period solid, the earlier one lighter and dashed. A line alone has every value
 * written on it and no legend. A band with too few places leaves a gap: nothing is joined over it. A change always
 * shows 0. The table under it has every number.
 */
@Component({
  selector: 'lx-distance-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ECHARTS_PROVIDER],
  imports: [NgxEchartsDirective],
  template: `<div
      echarts
      class="chart"
      role="img"
      [attr.aria-label]="label()"
      [options]="options()"
      [theme]="echartsTheme()"
      (chartInit)="chart.set($event)"
    ></div>
    @if (cutAxis()) {
      <p
        class="lx-muted"
        i18n="
          Under the chart of the Distance tab when its vertical axis starts away from
          0@@distance.chart.cutAxis"
      >
        The vertical axis does not start at 0, so differences look larger than they are.
      </p>
    }`,
  styles: `
    :host {
      display: block;
    }
    .chart {
      width: 100%;
      height: 340px;
    }
    p {
      margin: 4px 0;
      font-size: var(--lx-fs-sm);
    }
  `,
})
export class DistanceChartComponent implements ImageTarget {
  protected readonly chart = signal<ECharts | null>(null);
  private readonly theme = inject(COLOR_THEME);
  protected readonly echartsTheme = computed(() => echartsThemeName(this.theme()));

  readonly lines = input.required<readonly DistanceLine[]>();
  readonly ticks = input.required<readonly DistanceTick[]>();
  /** The accessible name. */
  readonly label = input.required<string>();
  readonly xName = input.required<string>();
  readonly unit = input('');
  readonly decimals = input(0);
  /** A change: the axis keeps 0. */
  readonly fromZero = input(false);

  exportImage(): Promise<ImageSnapshot> {
    try {
      return Promise.resolve(chartSnapshot(this.chart(), this.theme()));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected readonly cutAxis = computed(
    () =>
      !this.fromZero() &&
      axisLeavesOutZero(
        this.lines().flatMap((l) => l.values.filter((v): v is number => v !== null)),
      ),
  );

  readonly options = computed<EChartsCoreOption>(() => {
    const chrome = chartChrome(this.theme());
    const { ink } = chrome;
    const lines = this.lines();
    const ticks = this.ticks();
    const [unit, decimals] = [this.unit(), this.decimals()];
    const alone = lines.length === 1;
    // On a phone every second value stands higher and hundreds lose their decimals, so that two long ones do not touch.
    const written = (l: DistanceLine, narrow: boolean) => {
      const long = l.values.some((v) => Math.abs(v ?? 0) >= 100);
      return {
        data: l.values.map((value, i) => ({
          value,
          label: { align: freeSide(l.values, i), distance: narrow && i % 2 === 1 ? 17 : 5 },
        })),
        label: {
          formatter: (p: { readonly dataIndex: number }) =>
            lineValueText(l.values[p.dataIndex] ?? NaN, narrow && long ? 0 : decimals),
        },
      };
    };
    return {
      textStyle: chrome.textStyle,
      ...chartMotion(),
      grid: {
        left: 8,
        right: 16,
        top: alone ? 28 : 36,
        bottom: 28,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      legend: alone
        ? undefined
        : {
            top: 0,
            left: 0,
            data: lines.map((l) => l.name),
            textStyle: { color: ink.secondary },
          },
      tooltip: {
        ...chrome.tooltipBase,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: ink.axis } },
        formatter: (params: readonly { readonly dataIndex: number }[]) => {
          const at = params[0]?.dataIndex ?? 0;
          return [
            `<strong>${escapeHtml(ticks[at]?.label ?? '')}</strong>`,
            ...lines.map((l) => {
              const value = l.values[at];
              const text =
                value === null || value === undefined
                  ? formatNumber(null)
                  : formatValue(value, unit, decimals);
              return `${escapeHtml(l.name)}: ${escapeHtml(text)}`;
            }),
          ].join('<br>');
        },
      },
      xAxis: {
        type: 'category',
        data: ticks.map((t) => t.short),
        name: this.xName(),
        nameLocation: 'middle',
        nameGap: 28,
        nameTextStyle: chrome.valueAxisBase.nameTextStyle,
        axisLabel: { ...chrome.axisLabel, interval: 0 },
        axisTick: { show: false },
        axisLine: { onZero: false, lineStyle: { color: ink.axis } },
      },
      yAxis: {
        ...chrome.valueAxisBase,
        scale: !this.fromZero(),
        axisLabel: { ...chrome.axisLabel, formatter: (v: number) => formatAxisNumber(v) },
      },
      series: lines.map((l) => {
        const color = l.earlier ? ink.secondary : ink.primary;
        return {
          name: l.name,
          type: 'line',
          data: written(l, false).data,
          connectNulls: false,
          symbol: l.earlier ? 'emptyCircle' : 'circle',
          symbolSize: 7,
          lineStyle: { width: l.earlier ? 1.5 : 2.5, type: l.earlier ? 'dashed' : 'solid', color },
          itemStyle: { color },
          label: {
            show: alone,
            position: 'top',
            color: ink.primary,
            fontSize: 11,
            // Readable over the line and the axis at 0.
            textBorderColor: ink.surface,
            textBorderWidth: 3,
            ...written(l, false).label,
          },
          ...(this.fromZero()
            ? {
                markLine: {
                  // Under the line and its written values.
                  z: 1,
                  silent: true,
                  symbol: 'none',
                  label: { show: false },
                  lineStyle: { color: ink.axis, type: 'solid', width: 1 },
                  data: [{ yAxis: 0 }],
                },
              }
            : {}),
        };
      }),
      media: [
        // A phone has no room for eight names side by side.
        {
          query: { maxWidth: NARROW },
          option: {
            grid: { bottom: 44 },
            xAxis: { nameGap: 44, axisLabel: { rotate: 45 } },
            series: lines.map((l) => written(l, true)),
          },
        },
        {
          option: {
            grid: { bottom: 28 },
            xAxis: { nameGap: 28, axisLabel: { rotate: 0 } },
            series: lines.map((l) => written(l, false)),
          },
        },
      ],
    };
  });
}

/** The side of a point its value is written on: away from a line that comes down to it or goes up from it. */
export function freeSide(
  values: readonly (number | null)[],
  at: number,
): 'left' | 'center' | 'right' {
  const value = values[at] ?? 0;
  const falls = (values[at - 1] ?? value) > value;
  const rises = (values[at + 1] ?? value) > value;
  return falls === rises ? 'center' : falls ? 'left' : 'right';
}
