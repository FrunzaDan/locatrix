import { ECHARTS_PROVIDER } from '../../../core/config/echarts-provider';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { RankHistory, rankPeriods, revealPeriods } from '../../analytics/rank-history';
import { themedColor } from '../../../core/theme/palette';
import { escapeHtml } from '../../map/attribution';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import {
  chartChrome,
  chartMotion,
  echartsThemeName,
  END_LABEL_ROOM,
  END_LABEL_TEXT,
} from '../chart-theme';
import { KEY_EVENTS, KeyEventsSetting } from '../../../core/stores/key-events';
import { eventTooltipLines, keyEventSeries, placedEvents } from '../key-events';
import { KeyEventsKeyComponent } from '../key-events-key/key-events-key.component';

/** A compared place's rank history with the name and colour the page gave it. */
export interface RankSeries extends RankHistory {
  readonly name: string;
  readonly color: string;
}

/** Axis-tooltip parameter of one series (the part this chart reads). */
interface AxisParam {
  readonly seriesIndex: number;
  readonly marker: string;
  readonly seriesName: string;
  readonly value: unknown;
  readonly axisValue: string;
}

/**
 * Bump chart of ranks over the periods (Compare, wave 17): rank 1 at the top, one line per place in the colour the page
 * gave it. Points sit only at real periods; the tooltip names rank, places ranked and the published value. `reveal`
 * shows the first n periods only (the play), the axes stay as for the whole range so nothing jumps. The country's
 * key events on the axis (ADR-0093) are dotted lines with their icon, named in the tooltip and in a key under the chart.
 */
@Component({
  selector: 'lx-rank-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ECHARTS_PROVIDER],
  imports: [NgxEchartsDirective, KeyEventsKeyComponent],
  templateUrl: './rank-chart.component.html',
  styleUrl: './rank-chart.component.scss',
})
export class RankChartComponent {
  readonly series = input.required<readonly RankSeries[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  readonly height = input(300);
  /** Periods shown from the first (the play); null shows all. */
  readonly reveal = input<number | null>(null);
  /** The accessible name of the chart (the table below it has the same numbers). */
  readonly label = input('');

  private readonly theme = inject(COLOR_THEME);
  protected readonly echartsTheme = computed(() => echartsThemeName(this.theme()));
  private readonly keyEvents = inject(KEY_EVENTS, { optional: true });
  private readonly keyEventsSetting = inject(KeyEventsSetting);
  /** The country's key events on this chart's axis (ADR-0093), for the key and its switch. */
  protected readonly placed = computed(() =>
    placedEvents(this.keyEvents?.() ?? [], rankPeriods(this.series())),
  );
  /** The key events drawn: none while the reader has switched them off. */
  protected readonly events = computed(() => (this.keyEventsSetting.shown() ? this.placed() : []));

  protected readonly options = computed<EChartsCoreOption>(() => {
    const full = this.series();
    const shown = revealPeriods(full, this.reveal());
    const periods = rankPeriods(full);
    const maxRank = Math.max(1, ...full.flatMap((s) => s.points.map((p) => p.rank)));
    const unit = this.unit();
    const decimals = this.decimals();
    const theme = this.theme();
    const chrome = chartChrome(theme);
    const ink = chrome.ink;
    const showLegend = full.length >= 2;
    const endLabels = full.length >= 2 && full.length <= 4;
    const events = this.events();
    const eventSeries = keyEventSeries(events, ink, true);
    const rankText = (rank: number, of: number, value: number) =>
      $localize`:Tooltip of the rank chart, with the RANK, the places RANKED and the published VALUE@@compareUx.rank.tooltip:rank ${rank}:rank: of ${of}:ranked: (${formatValue(value, unit, decimals)}:value:)`;

    return {
      textStyle: chrome.textStyle,
      ...chartMotion(),
      grid: {
        left: 8,
        right: endLabels ? END_LABEL_ROOM : 16,
        top: showLegend ? 36 : 12,
        bottom: 8,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      legend: showLegend
        ? {
            data: full.map((s) => s.name),
            top: 0,
            left: 0,
            icon: 'roundRect',
            itemWidth: 12,
            itemHeight: 4,
            textStyle: { color: ink.secondary },
          }
        : undefined,
      tooltip: {
        ...chrome.tooltipBase,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: ink.axis } },
        formatter: (params: AxisParam | AxisParam[]) => {
          const list = Array.isArray(params) ? params : [params];
          const period = list[0]?.axisValue ?? '';
          const rows = list.flatMap((p) => {
            const point = shown[p.seriesIndex]?.points.find((x) => x.period === period);
            return point && typeof p.value === 'number'
              ? [
                  `${p.marker}${escapeHtml(p.seriesName)}&nbsp;&nbsp;<b>${escapeHtml(rankText(point.rank, point.of, point.value))}</b>`,
                ]
              : [];
          });
          return [
            `<b>${escapeHtml(formatPeriod(period))}</b>`,
            ...rows,
            ...eventTooltipLines(events, period),
          ].join('<br/>');
        },
      },
      xAxis: {
        type: 'category',
        data: periods,
        boundaryGap: false,
        axisLabel: { ...chrome.axisLabel, formatter: (p: string) => formatPeriod(p) },
        axisLine: { lineStyle: { color: ink.axis } },
        axisTick: { show: false },
      },
      yAxis: {
        ...chrome.valueAxisBase,
        type: 'value',
        inverse: true,
        min: 1,
        max: maxRank,
        minInterval: 1,
        axisLabel: { ...chrome.axisLabel, formatter: (v: number) => String(Math.round(v)) },
      },
      series: [
        ...shown.map((s, i) => {
          const byPeriod = new Map(s.points.map((p) => [p.period, p.rank]));
          const color = themedColor(full[i].color, theme);
          return {
            id: s.id,
            name: full[i].name,
            type: 'line',
            data: periods.map((p) => byPeriod.get(p) ?? null),
            connectNulls: false,
            symbol: 'circle',
            showSymbol: true,
            symbolSize: 9,
            lineStyle: { width: 3, color },
            itemStyle: { color, borderColor: ink.surface, borderWidth: 2 },
            emphasis: { focus: 'series' },
            endLabel: endLabels
              ? { show: true, formatter: '{a}', color: ink.secondary, ...END_LABEL_TEXT }
              : undefined,
            labelLayout: endLabels ? { moveOverlap: 'shiftY' } : undefined,
          };
        }),
        // The key events last: no data, so the tooltip never lists them as a series.
        ...eventSeries,
      ],
    };
  });
}
