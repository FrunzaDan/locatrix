import { ECHARTS_PROVIDER } from '../../../core/config/echarts-provider';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { formatAxisNumber, formatNumber, formatValue } from '../../../core/i18n/format';
import { GroupStats, jitter } from '../../analytics/groups';
import { chartSnapshot, ImageSnapshot, ImageTarget } from '../../export/image-credits';
import { themedColor } from '../../../core/theme/palette';
import { chartChrome, chartMotion, echartsThemeName } from '../chart-theme';
import type { AxisSpec } from '../scatter-chart/scatter-chart.component';

/** One place drawn as a dot in its group's row. */
export interface StripPoint {
  readonly id: string;
  readonly name: string;
  readonly value: number;
}

/** One group: a row of dots with its box (q1–q3) and median line; its label and colour say which group it is. */
export interface StripRow {
  readonly key: string;
  readonly label: string;
  /** Light-theme colour of the dots (a categorical slot or a party's own colour); drawn through `themedColor`. */
  readonly color: string;
  readonly points: readonly StripPoint[];
  readonly stats: GroupStats;
}

/** Height of one row in px, and the room the axis and its name take. */
export const STRIP_ROW_PX = 40;
const STRIP_FRAME_PX = 64;
/** Half the height of a box, in rows. */
const BOX_HALF = 0.32;
/** How far a dot may sit from its row's middle, in rows: inside the box's height. */
const DOT_SPREAD = 0.26;
/** A row label longer than this is cut with an ellipsis (the table under the chart has the full name). */
const LABEL_MAX = 28;
/** Up to this chart width (a phone) the row labels wrap in a narrow column and the axis has fewer ticks. */
const NARROW_PX = 480;
/** Width of the row labels' column on a narrow chart, and the longest lines there, in characters. */
const NARROW_LABEL_PX = 112;
const NARROW_LABEL_CHARS = 16;
const NARROW_NAME_CHARS = 30;

/**
 * Strip chart with boxes (wave 19, agent G; the Analytics "Groups" tab): one row per group, every place a dot along the
 * value axis (spread a little up and down from its id, so dots of equal value stay visible and a place keeps its
 * position), a box from the first to the third quartile and a line at the median. Built from the registered line and
 * scatter series (`echarts-setup.ts`): boxes and medians are line series, so the setup needs nothing more.
 * The rows are in the order given (the panel orders them by size, never by value). The table under the chart is its
 * text alternative.
 */
@Component({
  selector: 'lx-strip-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ECHARTS_PROVIDER],
  imports: [NgxEchartsDirective],
  templateUrl: './strip-chart.component.html',
  styleUrl: './strip-chart.component.scss',
})
export class StripChartComponent implements ImageTarget {
  protected readonly chart = signal<ECharts | null>(null);
  private readonly theme = inject(COLOR_THEME);
  protected readonly echartsTheme = computed(() => echartsThemeName(this.theme()));

  readonly rows = input.required<readonly StripRow[]>();
  readonly axis = input.required<AxisSpec>();
  /** "Places (n)" in the language of the page, for the tooltip of a box. */
  readonly countLabel = input('n');

  protected readonly height = computed(() => this.rows().length * STRIP_ROW_PX + STRIP_FRAME_PX);

  /** The chart as a PNG ("Download image"). */
  exportImage(): Promise<ImageSnapshot> {
    try {
      return Promise.resolve(chartSnapshot(this.chart(), this.theme()));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  protected readonly options = computed<EChartsCoreOption>(() => ({
    baseOption: stripOptions(this.rows(), this.axis(), this.theme(), this.countLabel()),
    media: stripMedia(this.axis().label, this.rows(), this.countLabel()),
  }));
}

/**
 * What changes with the chart's width (ECharts applies it on a resize too): on a narrow chart the row labels and the
 * axis name wrap and the axis has fewer ticks, so the plot keeps its room; the last entry puts back the wide layout.
 */
export function stripMedia(
  name: string,
  rows: readonly StripRow[],
  countLabel: string,
): { query?: { maxWidth: number }; option: EChartsCoreOption }[] {
  return [
    {
      query: { maxWidth: NARROW_PX },
      option: {
        grid: { bottom: 58 },
        xAxis: { name: wrapText(name, NARROW_NAME_CHARS), splitNumber: 3 },
        yAxis: {
          axisLabel: {
            width: NARROW_LABEL_PX,
            // Three lines at most (two of the label, one of the count): more would run into the next row.
            overflow: 'truncate',
            lineHeight: 12,
            formatter: rowLabels(rows, countLabel, (label) =>
              wrapText(label, NARROW_LABEL_CHARS).concat('\n'),
            ),
          },
        },
      },
    },
    {
      option: {
        grid: { bottom: 44 },
        xAxis: { name, splitNumber: 5 },
        yAxis: {
          axisLabel: {
            overflow: 'none',
            formatter: rowLabels(rows, countLabel, (label) => `${shortLabel(label)} `),
          },
        },
      },
    },
  ];
}

/** The axis formatter of the row labels: the label as `shape` writes it, then the count. */
function rowLabels(
  rows: readonly StripRow[],
  countLabel: string,
  shape: (label: string) => string,
): (v: number) => string {
  return (v) => {
    const row = Number.isInteger(v) ? rows[v] : undefined;
    return row ? `${shape(row.label)}(${countLabel} ${formatNumber(row.stats.n)})` : '';
  };
}

/** The text on at most two lines, cut with an ellipsis (the heading and the table under the chart have it whole). */
function wrapText(text: string, chars: number): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > chars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  lines.push(line);
  return lines.length > 2 ? `${lines[0]}\n${lines[1]}…` : lines.join('\n');
}

/** The ECharts options of the strip chart (exported for its tests: the chart itself never draws in jsdom). */
export function stripOptions(
  rows: readonly StripRow[],
  axis: AxisSpec,
  theme: 'light' | 'dark',
  countLabel: string,
): EChartsCoreOption {
  const chrome = chartChrome(theme);
  const ring = theme === 'dark' ? 'rgba(239, 239, 239, 0.45)' : 'rgba(25, 25, 25, 0.35)';
  const format = (v: number) => formatValue(v, axis.unit, axis.decimals);
  const boxes = rows.flatMap((r, i) => {
    const { q1, q3, median } = r.stats;
    const line = (data: number[][], width: number) => ({
      type: 'line',
      silent: true,
      symbol: 'none',
      z: 3,
      tooltip: { show: false },
      lineStyle: { color: chrome.ink.primary, width },
      data,
      animation: false,
    });
    return [
      line(
        [
          [q1, i - BOX_HALF],
          [q3, i - BOX_HALF],
          [q3, i + BOX_HALF],
          [q1, i + BOX_HALF],
          [q1, i - BOX_HALF],
        ],
        1.25,
      ),
      line(
        [
          [median, i - BOX_HALF],
          [median, i + BOX_HALF],
        ],
        3,
      ),
    ];
  });
  return {
    textStyle: chrome.textStyle,
    ...chartMotion(),
    grid: {
      left: 16,
      right: 24,
      top: 12,
      bottom: 44,
      outerBoundsMode: 'same',
      outerBoundsContain: 'axisLabel',
    },
    tooltip: {
      ...chrome.tooltipBase,
      trigger: 'item',
      formatter: (p: { data: { name: string; value: [number, number]; group: string } }) =>
        `<strong>${escapeHtml(p.data.name)}</strong><br>${escapeHtml(p.data.group)}` +
        `<br>${escapeHtml(axis.label)}: ${format(p.data.value[0])}`,
    },
    xAxis: {
      ...chrome.valueAxisBase,
      scale: true,
      name: axis.label,
      nameLocation: 'middle',
      nameGap: 28,
      axisLabel: { ...chrome.axisLabel, formatter: formatAxisNumber, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      inverse: true,
      min: -0.5,
      max: Math.max(0.5, rows.length - 0.5),
      splitLine: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        ...chrome.axisLabel,
        color: chrome.ink.primary,
        // One label in the middle of each row (the axis runs from −0.5 to n − 0.5, so its own ticks fall between).
        customValues: rows.map((_, i) => i),
        formatter: rowLabels(rows, countLabel, (label) => `${shortLabel(label)} `),
      },
    },
    series: [
      {
        type: 'scatter',
        symbolSize: 7,
        z: 2,
        emphasis: { scale: 1.6, focus: 'self' },
        blur: { itemStyle: { opacity: 0.25 } },
        data: rows.flatMap((r, i) => {
          const color = themedColor(r.color, theme);
          return r.points.map((p) => ({
            id: p.id,
            name: p.name,
            group: r.label,
            value: [p.value, i + jitter(p.id, DOT_SPREAD)],
            itemStyle: { color, opacity: 0.6, borderColor: ring, borderWidth: 0.5 },
          }));
        }),
      },
      ...boxes,
    ],
  };
}

function shortLabel(label: string): string {
  return label.length > LABEL_MAX ? `${label.slice(0, LABEL_MAX - 1).trimEnd()}…` : label;
}

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}
