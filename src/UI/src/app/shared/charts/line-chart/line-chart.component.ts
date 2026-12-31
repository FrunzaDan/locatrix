import { ECHARTS_PROVIDER } from '../../../core/config/echarts-provider';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { chartSnapshot, ImageSnapshot, ImageTarget } from '../../export/image-credits';
import { FlaggedPoint, flagLegend, ValueFlag } from '../../analytics/flags';
import {
  expectedPeriods,
  gapText,
  SeriesShape,
  seriesShape,
} from '../../analytics/series-segments';
import { TemporalResolution } from '../../../interfaces/catalog';
import {
  formatCompact,
  formatNumber,
  formatPeriod,
  formatValue,
  formatAxisNumber,
} from '../../../core/i18n/format';
import { bandNote } from '../../indicators/indicator-traits';
import { ChartInk, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { breakLineLabel, breakNote, PlacedBreak, placedBreaks, trendTooltip } from '../trend-chart';
import {
  chartChrome,
  chartMotion,
  echartsThemeName,
  END_LABEL_ROOM,
  END_LABEL_TEXT,
} from '../chart-theme';
import { KEY_EVENTS, KeyEventsSetting } from '../../../core/stores/key-events';
import { axisFloor, axisLeavesOutZero } from '../axis-start';
import { eventTooltipLines, keyEventSeries, placedEvents } from '../key-events';
import { KeyEventsKeyComponent } from '../key-events-key/key-events-key.component';
import { escapeHtml } from '../../map/attribution';
import { contextId, ContextLine, contextSeries } from './line-context';
import { lineSummary, lineValueText, loneMarks, lonePoints, valueMarks } from './line-values';

export interface LineSeries {
  readonly id: string;
  readonly name: string;
  /** Categorical colour assigned by the caller to the entity (colour follows the entity, never its rank). */
  readonly color: string;
  /**
   * Points with the source's flag, if any: a flagged value gets a hollow point and its flag in words in the tooltip;
   * a break flag splits the line there (ADR-0080 idea 3).
   */
  readonly points: readonly FlaggedPoint[];
  /**
   * A band around the line (ADR-0041 amendment: the spread of a model ensemble), drawn as a light area in the
   * series' colour, named in the tooltip and under the chart with its label; never called a confidence interval.
   */
  readonly band?: LineBand;
}

/** The bounds of a {@link LineSeries}' band, per period, and what the band is. */
export interface LineBand {
  readonly label: string;
  readonly low: readonly { readonly period: string; readonly value: number }[];
  readonly high: readonly { readonly period: string; readonly value: number }[];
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
 * for ≤ 4 series (name and last value; one line alone has its first, last, highest and lowest value written on it and
 * a sentence over it). `context`: the other places as thin grey lines, named in the tooltip when pointed at. A single axis always (no dual axes). Values the source flags (ADR-0009 amendment) are marked with
 * a hollow point, named in the tooltip and explained under the chart; a flag the catalog marks as a break in the time
 * series instead splits the line (no joining segment) and draws a dashed vertical line at its period, labelled
 * "Break in series" with the series it applies to. With `resolution`, a period the dataset's frequency expects but no
 * series published is put on the axis, so a missing value is a gap (never a joined line), said under the chart
 * ("No value for 2020"). The rules are `shared/analytics/series-segments.ts`'s (ADR-0080 idea 3).
 * A value with nothing beside it to be joined to (gaps, breaks, a series of one period) is a dot.
 * A break line belongs to its series: hiding a series in the legend hides its break unless another shown series
 * carries the same break, and the label, tooltip and text under the chart name only the shown series.
 * The country's key events (ADR-0093) that fall on the axis are dotted lines with their icon at the top, named in the
 * tooltip of their period and in a key under the chart with their sources; they stay when every series is hidden.
 */
@Component({
  selector: 'lx-line-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ECHARTS_PROVIDER],
  imports: [NgxEchartsDirective, KeyEventsKeyComponent],
  templateUrl: './line-chart.component.html',
  styleUrl: './line-chart.component.scss',
})
export class LineChartComponent implements ImageTarget {
  /** The ECharts instance once drawn (for the image download). */
  protected readonly chart = signal<ECharts | null>(null);
  /** The theme drawn (D12): the options and the ECharts theme follow it, so a switch redraws the chart. */
  private readonly theme = inject(COLOR_THEME);
  protected readonly echartsTheme = computed(() => echartsThemeName(this.theme()));

  /** The chart as a PNG at twice the pixel ratio ("Download image", wave 11). */
  exportImage(): Promise<ImageSnapshot> {
    try {
      return Promise.resolve(chartSnapshot(this.chart(), this.theme()));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  readonly series = input.required<readonly LineSeries[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  readonly height = input(280);
  /** The dataset's frequency: which missing periods are gaps (none: only the published periods are on the axis). */
  readonly resolution = input<TemporalResolution | null>(null);
  /** The dataset's published periods (catalog `periods`): only these can be missing (elections are no gap). */
  readonly periods = input<readonly string[] | null>(null);

  /** The other places of the level, drawn grey behind the lines; none by default. */
  readonly context = input<readonly ContextLine[]>([]);
  /** A context line was clicked: its id. */
  readonly contextPicked = output<string>();
  /** The context line under the pointer: said in the tooltip. */
  private readonly pointedLine = signal<ContextLine | null>(null);

  protected pointAt(event: { readonly seriesId?: string } | null): void {
    const id = contextId(event?.seriesId);
    this.pointedLine.set(this.context().find((l) => l.id === id) ?? null);
  }

  protected pick(event: { readonly seriesId?: string }): void {
    const id = contextId(event.seriesId);
    if (id) {
      this.contextPicked.emit(id);
    }
  }

  /** What one line alone shows: its first and last value. */
  protected readonly summary = computed(() => {
    const [only, ...more] = this.series();
    return only && more.length === 0 ? lineSummary(only.name, only.points, this.decimals()) : null;
  });

  private readonly keyEvents = inject(KEY_EVENTS, { optional: true });
  private readonly keyEventsSetting = inject(KeyEventsSetting);
  /** The country's key events on this chart's axis (ADR-0093), for the key and its switch. */
  protected readonly placed = computed(() =>
    placedEvents(
      this.keyEvents?.() ?? [],
      expectedPeriods(this.series(), this.resolution(), this.periods()),
    ),
  );
  /** The key events drawn: none while the reader has switched them off. */
  protected readonly events = computed(() => (this.keyEventsSetting.shown() ? this.placed() : []));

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
  /** "No value for 2020" per gap of the shown series (named when there are several series). */
  protected readonly gapNotes = computed(() => {
    const named = this.series().length > 1;
    const resolution = this.resolution();
    return this.shown().flatMap((s) =>
      seriesShape(s.points, resolution, this.periods()).gaps.map((g) =>
        named ? `${s.name}: ${gapText(g)}` : gapText(g),
      ),
    );
  });
  /** Whether the axis, fitted to the shown lines and bands, starts away from 0 (said under the chart). */
  protected readonly cutAxis = computed(() => axisLeavesOutZero(this.axisValues()));
  /** Every value the axis is fitted to. */
  private readonly axisValues = computed(() =>
    [
      ...this.shown().flatMap((s) => [
        ...s.points,
        ...(s.band?.low ?? []),
        ...(s.band?.high ?? []),
      ]),
      ...this.context().flatMap((l) => l.points),
    ].map((p) => p.value),
  );
  /** "Shaded band: 10th–90th percentile of the models", once per label of the shown series' bands. */
  protected readonly bandNotes = computed(() => [
    ...new Set(this.shown().flatMap((s) => (s.band ? [bandNote(s.band)] : []))),
  ]);
  /**
   * The break lines for the series shown now, merged into the chart when the legend changes (the full option would
   * redraw the chart and show every series again). A series without a break of its own gets an empty line list so a
   * line it drew before is removed.
   */
  protected readonly breakLines = computed<EChartsCoreOption>(() => {
    const series = this.series();
    const first = expectedPeriods(series, this.resolution(), this.periods())[0];
    const lines = breakMarkLines(series, this.breaks(), chartChrome(this.theme()).ink, first);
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

  /** The pointed context line's value in the period of the tooltip, a line of it. */
  private pointedText(period: string, unit: string, decimals: number): string[] {
    const line = untracked(this.pointedLine);
    const value = line?.points.find((p) => p.period === period)?.value;
    return line && value !== undefined
      ? [`${escapeHtml(line.name)}: ${escapeHtml(formatValue(value, unit, decimals))}`]
      : [];
  }

  protected readonly options = computed<EChartsCoreOption>(() => {
    const series = this.series();
    const unit = this.unit();
    const decimals = this.decimals();
    const periods = expectedPeriods(series, this.resolution(), this.periods());
    const shapes = series.map((s) => seriesShape(s.points, this.resolution(), this.periods()));
    const showLegend = series.length >= 2;
    const endLabels = series.length >= 2 && series.length <= 4;
    const alone = series.length === 1;
    /** "Cluj" and its last value under it, at the end of its line. */
    const endLabel = (s: LineSeries) => ({
      show: true,
      formatter: () => `${s.name}\n${lineValueText(s.points.at(-1)?.value ?? NaN, decimals)}`,
      color: ink.secondary,
      ...END_LABEL_TEXT,
    });
    const context = this.context();
    const flags: ReadonlyMap<string, ValueFlag>[] = series.map(
      (s) => new Map(s.points.flatMap((p) => (p.flag ? [[p.period, p.flag] as const] : []))),
    );
    // A new option resets the legend: the series the reader hid stay hidden (new series show them all). Untracked: ECharts
    // hides one itself, without a new option.
    const { hidden, breaks } = untracked(() => ({ hidden: this.hidden(), breaks: this.breaks() }));
    const theme = this.theme();
    const chrome = chartChrome(theme);
    const ink = chrome.ink;
    const markLines = breakMarkLines(series, breaks, ink, periods[0]);
    const events = this.events();
    const eventSeries = keyEventSeries(events, ink);

    return {
      textStyle: chrome.textStyle,
      ...chartMotion(),
      grid: {
        left: 8,
        right: endLabels ? END_LABEL_ROOM : 16,
        // Room for a value written over the highest point.
        top: showLegend ? 36 : alone ? 28 : 12,
        bottom: 8,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      legend: showLegend
        ? {
            // The bands share their line's name (one legend entry hides both) but are not listed.
            data: series.map((s) => s.name),
            selected: Object.fromEntries([...hidden].map((name) => [name, false])),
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
          // The axis tooltip lists the shown series only: a break is named for those that carry it.
          const lines = list.filter((p) => p.seriesIndex < series.length);
          // A line split at a break draws its later runs as another series: the value is read from the line's points.
          const valueAt = (i: number) => series[i]?.points.find((x) => x.period === period)?.value;
          const listed = lines.flatMap((p) => series[p.seriesIndex] ?? []);
          // A shown line's band in words after the lines: "10th–90th percentile of the models: 1.2 – 2.3 °C".
          const bandRows = listed.flatMap((s) => {
            const low = s.band?.low.find((b) => b.period === period)?.value;
            const high = s.band?.high.find((b) => b.period === period)?.value;
            return s.band && low !== undefined && high !== undefined
              ? [
                  {
                    marker: '',
                    name: s.band.label,
                    value: `${formatNumber(low, decimals)} – ${formatValue(high, unit, decimals)}`,
                    flag: null,
                  },
                ]
              : [];
          });
          return [
            trendTooltip(
              period,
              [
                ...lines.map((p) => ({
                  marker: p.marker,
                  name: p.seriesName,
                  value: ((v) => (v === undefined ? '–' : formatValue(v, unit, decimals)))(
                    valueAt(p.seriesIndex),
                  ),
                  flag: flags[p.seriesIndex]?.get(period),
                })),
                ...bandRows,
              ],
              placedBreaks(listed),
            ),
            ...this.pointedText(period, unit, decimals),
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
        scale: true,
        axisLabel: { ...chrome.axisLabel, formatter: (v: number) => compactAxis(v) },
      },
      series: [
        ...series.map((s, i) => {
          const runs = breakRuns(shapes[i], periods);
          // Hollow points for the flagged values that are not breaks (a break draws its dashed line instead).
          const flagged = s.points.filter((p) => p.flag && !p.flag.seriesBreak);
          const lone = lonePoints(s.points, periods, [runs.even, runs.odd]);
          const color = themedColor(s.color, theme);
          const split = shapes[i].breaks.length > 0;
          return {
            id: s.id,
            name: s.name,
            type: 'line',
            data: runs.even,
            connectNulls: false,
            showSymbol: false,
            symbolSize: 8,
            lineStyle: { width: 2, color },
            itemStyle: { color, borderColor: ink.surface, borderWidth: 2 },
            // A split line is two ECharts series: focusing one would fade the other half of the same line.
            emphasis: { focus: split ? 'none' : 'series' },
            endLabel: endLabels && !runs.endsOdd ? endLabel(s) : undefined,
            // Push colliding end labels apart vertically instead of overprinting them.
            labelLayout: endLabels ? { moveOverlap: 'shiftY' } : undefined,
            // Flagged values: a hollow point ringed in the series' colour (shape, not colour, says "flagged").
            markPoint:
              flagged.length > 0 || lone.length > 0 || alone
                ? {
                    silent: true,
                    symbol: 'circle',
                    symbolSize: 9,
                    label: { show: false },
                    itemStyle: { color: ink.surface, borderColor: color, borderWidth: 2 },
                    data: [
                      ...flagged.map((p) => ({
                        name: p.flag?.label,
                        coord: [p.period, p.value],
                      })),
                      ...loneMarks(lone, color, ink),
                      ...(alone
                        ? valueMarks(s.points, decimals, color, ink, axisFloor(this.axisValues()))
                        : []),
                    ],
                  }
                : undefined,
            markLine: markLines[i],
          };
        }),
        // Bands after the lines (so the tooltip's series indexes stay the lines'): the low bound, invisible, and the
        // spread stacked on it as a light area in the line's colour.
        ...series.flatMap((s) => bandSeries(s, periods, themedColor(s.color, theme))),
        // The runs after an odd number of breaks, as their line's twin (same name, so the legend hides both; left out
        // of the tooltip, which reads the line's own points): two runs of one series are never joined.
        ...series.flatMap((s, i) => {
          if (shapes[i].breaks.length === 0) {
            return [];
          }
          const runs = breakRuns(shapes[i], periods);
          const color = themedColor(s.color, theme);
          return [
            {
              id: `${s.id}:after-break`,
              name: s.name,
              type: 'line',
              data: runs.odd,
              connectNulls: false,
              showSymbol: false,
              symbolSize: 8,
              lineStyle: { width: 2, color },
              itemStyle: { color, borderColor: ink.surface, borderWidth: 2 },
              emphasis: { focus: 'none' },
              tooltip: { show: false },
              endLabel: endLabels && runs.endsOdd ? endLabel(s) : undefined,
              labelLayout: endLabels ? { moveOverlap: 'shiftY' } : undefined,
            },
          ];
        }),
        ...contextSeries(context, periods, ink),
        // The key events last: no data, so the tooltip and the legend never list them as a series.
        ...eventSeries,
      ],
    };
  });
}

/**
 * A line's values on the axis split by its breaks: `even` holds the runs before the first break, between the second
 * and third…, `odd` the others, each null elsewhere, so no segment joins two runs. `endsOdd`: the last value is in
 * `odd` (its end label goes there).
 */
function breakRuns(
  shape: SeriesShape,
  periods: readonly string[],
): {
  readonly even: (number | null)[];
  readonly odd: (number | null)[];
  readonly endsOdd: boolean;
} {
  const starts = shape.breaks.map((b) => b.period);
  const run = (period: string) => starts.filter((s) => s <= period).length;
  const byPeriod = new Map(shape.points.map((p) => [p.point.period, p.point.value]));
  const even = periods.map((p) => (run(p) % 2 === 0 ? (byPeriod.get(p) ?? null) : null));
  const odd = periods.map((p) => (run(p) % 2 === 1 ? (byPeriod.get(p) ?? null) : null));
  const last = shape.points.at(-1)?.point.period;
  return { even, odd, endsOdd: last !== undefined && run(last) % 2 === 1 };
}

/** The two stacked ECharts series that draw `s`'s band (none without one); named as the line so the legend hides both. */
function bandSeries(s: LineSeries, periods: readonly string[], color: string): object[] {
  const band = s.band;
  if (!band) {
    return [];
  }
  const low = new Map(band.low.map((p) => [p.period, p.value]));
  const high = new Map(band.high.map((p) => [p.period, p.value]));
  const common = {
    name: s.name,
    type: 'line',
    stack: `band:${s.id}`,
    silent: true,
    showSymbol: false,
    connectNulls: false,
    lineStyle: { width: 0, opacity: 0 },
    emphasis: { disabled: true },
    tooltip: { show: false },
    z: 1,
  };
  return [
    { ...common, id: `${s.id}:band-low`, data: periods.map((p) => low.get(p) ?? null) },
    {
      ...common,
      id: `${s.id}:band`,
      areaStyle: { color, opacity: 0.18 },
      data: periods.map((p) => {
        const l = low.get(p);
        const h = high.get(p);
        return l !== undefined && h !== undefined ? h - l : null;
      }),
    },
  ];
}

/**
 * The dashed break lines per series of `series`: each break in `breaks` is drawn once, on the first series that
 * carries it, so ECharts hides it with that series; undefined for a series that draws none. The label names the
 * series the break applies to. The label runs up the line's left side, except on the axis's first period
 * (`first`), where the y-axis numbers sit: there it runs up the right side, inside the plot.
 */
function breakMarkLines(
  series: readonly LineSeries[],
  breaks: readonly PlacedBreak[],
  ink: ChartInk,
  first: string | undefined,
): (object | undefined)[] {
  return series.map((s) => {
    const own = breaks.filter((b) => b.series[0] === s.name);
    return own.length > 0
      ? {
          silent: true,
          symbol: ['none', 'none'],
          lineStyle: { color: ink.secondary, type: 'dashed', width: 1 },
          label: {
            formatter: '{b}',
            position: 'insideEndTop',
            color: ink.secondary,
            fontSize: 11,
          },
          data: own.map((b) => ({
            name: breakLineLabel(b, series.length),
            xAxis: b.period,
            ...(b.period === first ? { label: { position: 'insideEndBottom' } } : {}),
          })),
        }
      : undefined;
  });
}

/** A y tick: below 1,000 with the tick's own decimals (a Gini axis reads 0.22, 0.24, never 0.2, 0.2); above, compact. */
function compactAxis(value: number): string {
  return Math.abs(value) < 1000 ? formatAxisNumber(value) : formatCompact(value, 1);
}
