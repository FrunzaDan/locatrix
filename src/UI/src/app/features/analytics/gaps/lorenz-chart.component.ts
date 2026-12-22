import { ECHARTS_PROVIDER } from '../../../core/config/echarts-provider';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { formatPercent } from '../../../core/i18n/format';
import { categoricalColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { chartChrome, chartMotion, echartsThemeName } from '../../../shared/charts/chart-theme';
import { chartSnapshot, ImageSnapshot, ImageTarget } from '../../../shared/export/image-credits';
import { LorenzPoint } from '../../../shared/analytics/inequality';
import {
  LORENZ_ARIA,
  LORENZ_CURVE,
  LORENZ_EQUAL,
  LORENZ_X,
  LORENZ_X_WEIGHTED,
  LORENZ_Y,
  lorenzTooltip,
  lorenzTooltipWeighted,
} from './gaps-texts';

/**
 * The Lorenz curve of one period (wave 20b, the Gaps tab): the places from the smallest value on, the share of places
 * across and the share of the total they hold up; the dashed diagonal is every place equal. One colour, the diagonal in
 * secondary ink; percentages on both axes. Its numbers are in the tab's table (Gini per period). Wave 22: `weighted`,
 * the share of the population across (the places' populations as weights).
 */
@Component({
  selector: 'lx-lorenz-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ECHARTS_PROVIDER],
  imports: [NgxEchartsDirective],
  template: `<div
    echarts
    class="chart"
    role="img"
    [attr.aria-label]="aria"
    [options]="options()"
    [theme]="echartsTheme()"
    (chartInit)="chart.set($event)"
    [style.height.px]="height()"
  ></div>`,
  styles: ':host { display: block; } .chart { width: 100%; }',
})
export class LorenzChartComponent implements ImageTarget {
  protected readonly chart = signal<ECharts | null>(null);
  private readonly theme = inject(COLOR_THEME);
  protected readonly echartsTheme = computed(() => echartsThemeName(this.theme()));
  protected readonly aria = LORENZ_ARIA;

  readonly points = input.required<readonly LorenzPoint[]>();
  readonly height = input(320);
  /** Weighted by population: the share of the population across, not of the places. */
  readonly weighted = input(false);

  /** The chart as a PNG at twice the pixel ratio ("Download image"). */
  exportImage(): Promise<ImageSnapshot> {
    try {
      return Promise.resolve(chartSnapshot(this.chart(), this.theme()));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected readonly options = computed<EChartsCoreOption>(() => {
    const theme = this.theme();
    const chrome = chartChrome(theme);
    const percentAxis = (name: string) => ({
      ...chrome.valueAxisBase,
      min: 0,
      max: 1,
      interval: 0.2,
      name,
      axisLabel: { ...chrome.axisLabel, formatter: (v: number) => formatPercent(v) },
    });
    const color = categoricalColor(0, theme);
    const weighted = this.weighted();
    const tooltip = weighted ? lorenzTooltipWeighted : lorenzTooltip;
    return {
      textStyle: chrome.textStyle,
      ...chartMotion(),
      grid: {
        left: 16,
        right: 24,
        // Room for the legend, then the Y axis name under it.
        top: 52,
        bottom: 36,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      legend: {
        top: 0,
        left: 0,
        data: [LORENZ_CURVE, LORENZ_EQUAL],
        textStyle: { color: chrome.ink.secondary },
      },
      tooltip: {
        ...chrome.tooltipBase,
        trigger: 'item',
        formatter: (p: { seriesIndex: number; value: [number, number] }) =>
          p.seriesIndex === 0
            ? tooltip(formatPercent(p.value[0], 1), formatPercent(p.value[1], 1))
            : LORENZ_EQUAL,
      },
      xAxis: {
        ...percentAxis(weighted ? LORENZ_X_WEIGHTED : LORENZ_X),
        nameLocation: 'middle',
        nameGap: 28,
      },
      yAxis: {
        ...percentAxis(LORENZ_Y),
        nameLocation: 'end',
        nameTextStyle: { ...chrome.valueAxisBase.nameTextStyle, align: 'left' },
      },
      series: [
        {
          name: LORENZ_CURVE,
          type: 'line',
          showSymbol: false,
          symbolSize: 6,
          lineStyle: { width: 2, color },
          itemStyle: { color },
          areaStyle: { color, opacity: 0.12 },
          data: this.points().map((p) => [p.places, p.total]),
        },
        {
          name: LORENZ_EQUAL,
          type: 'line',
          silent: true,
          symbol: 'none',
          lineStyle: { width: 1.5, type: 'dashed', color: chrome.ink.secondary },
          itemStyle: { color: chrome.ink.secondary },
          data: [
            [0, 0],
            [1, 1],
          ],
        },
      ],
    };
  });
}
