import { ECHARTS_PROVIDER } from '../../../core/config/echarts-provider';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective } from 'ngx-echarts';
import { chartSnapshot, ImageSnapshot, ImageTarget } from '../../export/image-credits';
import { formatAxisNumber, formatValue } from '../../../core/i18n/format';
import { categoricalColor, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { HoverCardModel, hoverCardHtml, shareOf } from '../../hover-card/hover-card';
import { PARENT_NAME } from '../../hover-card/parent-name';
import type { LinearFit } from '../../analytics/stats';
import { withoutParent } from '../../geography/place-names';
import { chartChrome, chartMotion, echartsThemeName } from '../chart-theme';
import { LabelSpot, PlacedDot, placeLabels } from '../label-placement';
import {
  dotRadius,
  HALO,
  LABEL_FONT_SIZE,
  LABEL_GAP,
  labelFont,
  labelOption,
  NO_SPOTS,
  plotRect,
  sameSpots,
  textWidth,
} from './scatter-labels';
import { PointedPlace } from '../../pointed-place/pointed-place.service';

export interface ScatterPoint {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  /** Rating colour of the point (better/worse, utils/palette.ts); absent: the single neutral series colour. */
  readonly color?: string;
  /** What the colour says, in words, added to the tooltip ("Unemployment rate: better than Romania"). */
  readonly note?: string;
  /** More lines for the tooltip (a computed value's inputs and flags, the population that sizes the dot). */
  readonly details?: readonly string[];
  /** Dot diameter in px when dots are sized by a value; absent: the default size. */
  readonly size?: number;
  /** Sized dots only: the place has no sizing value, so it is drawn at the default size with a dashed ring. */
  readonly unsized?: boolean;
}

export interface AxisSpec {
  readonly label: string;
  readonly unit: string;
  readonly decimals: number;
}

/**
 * Single-series scatter (one hue, or each point in its rating colour with the words in its tooltip), 10px markers with a
 * white ring (or each its own size), per-point tooltip with both values. Optionally a dashed trend line across the X
 * range, the names of some places written next to their markers where there is room (`labelOrder`, `labelled`; see
 * {@link placeLabels}: placed again once the dots have settled and on every resize), and log axes (`logX`/`logY`: the trend is then given
 * in the plotted values, log10 of the data on a log axis, and drawn straight in the plot).
 */
@Component({
  selector: 'lx-scatter-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ECHARTS_PROVIDER],
  imports: [NgxEchartsDirective],
  templateUrl: './scatter-chart.component.html',
  styleUrl: './scatter-chart.component.scss',
})
export class ScatterChartComponent implements ImageTarget {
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

  readonly points = input.required<readonly ScatterPoint[]>();
  readonly x = input.required<AxisSpec>();
  readonly y = input.required<AxisSpec>();
  readonly height = input(360);
  /** Least-squares line to draw (null: none). */
  readonly trend = input<LinearFit | null>(null);
  /**
   * Draw the 45° line y = x (dashed, across both axes' range) instead of a trend: the same thing counted by two sources
   * (template `line: 'identity'`). The trend input is then ignored.
   */
  readonly identity = input(false);
  /** Ids of the points whose name is always written on the chart (e.g. the places far from the trend), in bold. */
  readonly labelled = input<readonly string[]>([]);
  /**
   * Ids of the points whose name may be written, most wanted first (`labelOrder`): each is named only where its name fits
   * inside the plot without covering another name or dot. Empty: only `labelled`. No other point is ever named (the
   * sensitive-data rule, ADR-0048, lives in the order).
   */
  readonly labelOrder = input<readonly string[]>([]);
  /** Log scale (base 10) on an axis; every value on it must be above 0 (the panel checks). */
  readonly logX = input(false);
  readonly logY = input(false);
  /**
   * Ids of the places picked out (idea 5: the linked map): their dots keep their colour with a ring, the others fade.
   * Empty or null: no dot is picked out.
   */
  readonly selected = input<readonly string[] | null>(null);
  /**
   * The hover card shows where each value falls among the plotted ones (idea 1). Off for sensitive data (ADR-0048), whose
   * places are not set against each other in words.
   */
  readonly positions = input(true);
  /**
   * Ids of the dots to bring out for a moment, as when the reader points at a colour of the chart's key (hover wave,
   * idea 2): those dots are emphasised and the others fade, with ECharts' own highlight, so nothing is redrawn. Null:
   * none.
   */
  readonly focus = input<readonly string[] | null>(null);
  /** Dragging on the chart draws a box that selects the dots inside it (tooltips are off meanwhile). */
  readonly boxing = input(false);
  /** The places inside a box drawn on the chart; `add` when Shift was held. */
  readonly boxed = output<{ readonly ids: readonly string[]; readonly add: boolean }>();

  /**
   * Where each name is written, from the last placement ({@link placeLabels}); `NO_SPOTS` until the chart has drawn the
   * current points, so a new case moves its dots without names and the names appear where the dots settle.
   */
  private readonly spots = linkedSignal<unknown, ReadonlyMap<string, LabelSpot>>({
    source: () => [
      this.points(),
      this.labelled(),
      this.labelOrder(),
      this.selected(),
      this.logX(),
      this.logY(),
      this.height(),
    ],
    computation: () => NO_SPOTS,
  });
  /** The chart size the spots were placed for, so a render that moved nothing (a hover) places nothing. */
  private placedFor = '';
  private placeFrame = 0;

  /**
   * The place the page points at (ADR-0123), brought out like {@link focus}. Not where `positions` is off: sensitive
   * data does not single a place out among the others (ADR-0048).
   */
  private readonly pointed = inject(PointedPlace, { optional: true });
  private readonly pointedElsewhere = computed(() => {
    const id = this.positions() ? this.pointed?.elsewhere(this) : null;
    return id ? [id] : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.placeFrame);
      this.pointed?.point(this, null);
    });
    effect(() => {
      const chart = this.chart();
      const focus = this.focus() ?? this.pointedElsewhere();
      const points = this.points();
      if (!chart) {
        return;
      }
      chart.dispatchAction({ type: 'downplay', seriesIndex: 0 });
      if (focus && focus.length > 0) {
        const wanted = new Set(focus);
        const dataIndex = points.flatMap((p, i) => (wanted.has(p.id) ? [i] : []));
        if (dataIndex.length > 0) {
          chart.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex });
        }
      }
    });
  }

  /** The dot under the pointer, told to the page's other views; null when it leaves. */
  protected pointAt(event: { readonly data?: unknown } | null): void {
    const id = (event?.data as { readonly id?: unknown } | undefined)?.id;
    this.pointed?.point(this, this.positions() && typeof id === 'string' ? id : null);
  }

  /** After a render has settled (ECharts' `finished`): place the names again in the next frame, if anything moved. */
  protected labelsSoon(): void {
    if (typeof requestAnimationFrame !== 'function') {
      return;
    }
    cancelAnimationFrame(this.placeFrame);
    this.placeFrame = requestAnimationFrame(() => this.placeNames());
  }

  private placeNames(): void {
    const chart = this.chart();
    if (!chart || chart.isDisposed()) {
      return;
    }
    const size = `${chart.getWidth()}x${chart.getHeight()}`;
    if (this.spots() !== NO_SPOTS && size === this.placedFor) {
      return;
    }
    const plot = plotRect(chart);
    if (!plot) {
      return;
    }
    const points = this.points();
    const picked = new Set(this.selected() ?? []);
    const mayName = (id: string) => picked.size === 0 || picked.has(id);
    const labelled = this.labelled().filter(mayName);
    const order = [...labelled, ...this.labelOrder().filter(mayName)];
    const names = new Map(points.map((p) => [p.id, p.name]));
    const strong = new Set(labelled);
    const dots: PlacedDot[] = [];
    for (const p of points) {
      const at = chart.convertToPixel({ seriesIndex: 0 }, [p.x, p.y]) as unknown;
      if (Array.isArray(at) && Number.isFinite(at[0]) && Number.isFinite(at[1])) {
        dots.push({ id: p.id, x: at[0] as number, y: at[1] as number, r: dotRadius(p) });
      }
    }
    const spots = placeLabels(dots, order, {
      plot,
      forced: labelled,
      gap: LABEL_GAP,
      measure: (id) => ({
        width: textWidth(names.get(id) ?? '', labelFont(strong.has(id))) + HALO,
        height: LABEL_FONT_SIZE + HALO,
      }),
    });
    this.placedFor = size;
    if (!sameSpots(spots, this.spots())) {
      this.spots.set(spots);
    }
  }

  /** The box being drawn, in the chart's pixels. */
  protected readonly box = signal<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  protected readonly boxStyle = computed(() => {
    const b = this.box();
    return b
      ? {
          left: Math.min(b.x0, b.x1),
          top: Math.min(b.y0, b.y1),
          width: Math.abs(b.x1 - b.x0),
          height: Math.abs(b.y1 - b.y0),
        }
      : null;
  });

  private readonly parentName = inject(PARENT_NAME);

  /** A dot's hover card: name, parent, both values, the extra lines, and where each value falls among the plotted. */
  private cardOf(
    d: { id: string; name: string; value: [number, number]; note?: string; details?: string[] },
    x: AxisSpec,
    y: AxisSpec,
    extents: PlottedExtents | null,
  ): HoverCardModel {
    const fx = (v: number) => formatValue(v, x.unit, x.decimals);
    const fy = (v: number) => formatValue(v, y.unit, y.decimals);
    const bar = (label: string, v: number, e: Extent, f: (v: number) => string) => ({
      label,
      share: shareOf(e.log ? Math.log10(v) : v, e.at(e.low), e.at(e.high)),
      low: f(e.low),
      high: f(e.high),
    });
    const parent = this.parentName(d.id) ?? null;
    return {
      title: withoutParent(d.name, parent),
      subtitle: parent,
      lines: [
        `${x.label}: ${fx(d.value[0])}`,
        `${y.label}: ${fy(d.value[1])}`,
        ...(d.details ?? []),
        ...(d.note ? [d.note] : []),
      ],
      positions: extents
        ? [bar(x.label, d.value[0], extents.x, fx), bar(y.label, d.value[1], extents.y, fy)]
        : [],
    };
  }

  protected boxStart(event: PointerEvent): void {
    const at = this.local(event);
    (event.target as Element).setPointerCapture?.(event.pointerId);
    this.box.set({ x0: at.x, y0: at.y, x1: at.x, y1: at.y });
  }

  protected boxMove(event: PointerEvent): void {
    const b = this.box();
    if (b) {
      const at = this.local(event);
      this.box.set({ ...b, x1: at.x, y1: at.y });
    }
  }

  protected boxEnd(event: PointerEvent): void {
    const b = this.box();
    this.box.set(null);
    const chart = this.chart();
    // A click without a drag selects nothing (it would clear the selection by accident).
    if (!b || !chart || (Math.abs(b.x1 - b.x0) < 4 && Math.abs(b.y1 - b.y0) < 4)) {
      return;
    }
    const left = Math.min(b.x0, b.x1);
    const right = Math.max(b.x0, b.x1);
    const top = Math.min(b.y0, b.y1);
    const bottom = Math.max(b.y0, b.y1);
    const ids = this.points()
      .filter((p) => {
        const at = chart.convertToPixel({ seriesIndex: 0 }, [p.x, p.y]) as unknown;
        if (!Array.isArray(at)) {
          return false;
        }
        const [px, py] = at as [number, number];
        return px >= left && px <= right && py >= top && py <= bottom;
      })
      .map((p) => p.id);
    this.boxed.emit({ ids, add: event.shiftKey });
  }

  protected boxCancel(): void {
    this.box.set(null);
  }

  private local(event: PointerEvent): { x: number; y: number } {
    const rect = (event.currentTarget as Element).getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  protected readonly options = computed<EChartsCoreOption>(() => {
    const x = this.x();
    const y = this.y();
    const points = this.points();
    const theme = this.theme();
    const chrome = chartChrome(theme);
    // The trend line: secondary ink, so it never competes with the markers.
    const trendColor = chrome.ink.secondary;
    // A ring in the opposite ink: light ratings (yellow, light green) need an edge on white, dark ones on #191919.
    const ring = theme === 'dark' ? 'rgba(239, 239, 239, 0.45)' : 'rgba(25, 25, 25, 0.35)';
    const unsizedRing = theme === 'dark' ? 'rgba(239, 239, 239, 0.8)' : 'rgba(25, 25, 25, 0.7)';
    const labelled = new Set(this.labelled());
    const spots = this.spots();
    const picked = new Set(this.selected() ?? []);
    const picking = picked.size > 0;
    const trend = this.trend();
    const logX = this.logX();
    const logY = this.logY();
    const positions = this.positions() ? plottedExtents(points, logX, logY) : null;
    // The trend is a straight line in the plotted values: its ends are taken there and drawn back in data values.
    const xs = points.map((p) => (logX ? Math.log10(p.x) : p.x));
    const unplot = (v: number, log: boolean) => (log ? 10 ** v : v);
    const identityEnds = identityLine(points);
    const motion = chartMotion();
    const trendSeries = this.identity()
      ? identityEnds
        ? [
            {
              type: 'line',
              silent: true,
              tooltip: { show: false },
              symbol: 'none',
              z: 1,
              lineStyle: { color: trendColor, width: 1.5, type: 'dashed' },
              data: identityEnds,
            },
          ]
        : []
      : trend && points.length > 1
        ? [
            {
              type: 'line',
              silent: true,
              tooltip: { show: false },
              symbol: 'none',
              z: 1,
              lineStyle: { color: trendColor, width: 1.5, type: 'dashed' },
              data: [Math.min(...xs), Math.max(...xs)].map((v) => [
                unplot(v, logX),
                unplot(trend.intercept + trend.slope * v, logY),
              ]),
            },
          ]
        : [];
    return {
      textStyle: chrome.textStyle,
      ...motion,
      grid: {
        left: 16,
        right: 24,
        top: 24,
        bottom: 36,
        outerBoundsMode: 'same',
        outerBoundsContain: 'axisLabel',
      },
      tooltip: {
        ...chrome.tooltipBase,
        trigger: 'item',
        // The hover card (idea 1): built from text nodes, so its HTML is already escaped.
        formatter: (p: {
          data: {
            id: string;
            name: string;
            value: [number, number];
            note?: string;
            details?: string[];
          };
        }) => hoverCardHtml(this.cardOf(p.data, x, y, positions)),
      },
      xAxis: {
        ...chrome.valueAxisBase,
        ...(logX ? LOG_AXIS : {}),
        scale: true,
        name: x.label,
        nameLocation: 'middle',
        nameGap: 28,
        // A narrow chart drops the tick labels that would run into each other ("10,00020,000").
        axisLabel: { ...chrome.axisLabel, formatter: formatAxisNumber, hideOverlap: true },
      },
      yAxis: {
        ...chrome.valueAxisBase,
        ...(logY ? LOG_AXIS : {}),
        // At the left edge also when X has negative values: on X's zero, the name would start inside the plot.
        axisLine: { ...chrome.valueAxisBase.axisLine, onZero: false },
        scale: true,
        name: y.label,
        nameLocation: 'end',
        // Starts at the axis and runs right, so a long name is not cut at the chart's left edge.
        nameTextStyle: { ...chrome.valueAxisBase.nameTextStyle, align: 'left' },
        axisLabel: { ...chrome.axisLabel, formatter: formatAxisNumber },
      },
      series: [
        {
          type: 'scatter',
          symbolSize: 10,
          itemStyle: {
            color: categoricalColor(0, theme),
            borderColor: chrome.ink.surface,
            borderWidth: 2,
            opacity: 0.9,
          },
          // Hovering a dot enlarges it and fades the others, so the place stands out; dots rise one after another.
          emphasis: { scale: 1.6, focus: 'self' },
          // A new case (other indicators, periods or example) moves each place's dot from where it was to where it is
          // now: keyed by place id (`id`, `groupId`), so a place keeps its dot; places that come or go fade. Only the
          // positions move: the labels and tooltips show the new values, never one in between. Off under reduced motion.
          ...(motion['animation']
            ? {
                universalTransition: { enabled: true },
                animationThreshold: MOVE_MAX_DOTS,
                animationDurationUpdate: MOVE_MS,
                animationEasingUpdate: 'cubicInOut',
              }
            : {}),
          blur: { itemStyle: { opacity: 0.3 } },
          animationDelay: (i: number) => Math.min(i, 80) * 8,
          z: 2,
          data: points.map((p) => ({
            id: p.id,
            groupId: p.id,
            name: p.name,
            value: [p.x, p.y],
            ...(p.note ? { note: p.note } : {}),
            ...(p.details?.length ? { details: p.details } : {}),
            ...(p.size !== undefined ? { symbolSize: p.size } : {}),
            ...(p.color || p.unsized
              ? {
                  itemStyle: {
                    ...(p.color
                      ? { color: themedColor(p.color, theme), borderColor: ring, borderWidth: 1 }
                      : {}),
                    ...(p.unsized
                      ? { borderColor: unsizedRing, borderWidth: 1.5, borderType: 'dashed' }
                      : {}),
                  },
                }
              : {}),
            // Picked out (idea 5): a ring in the main ink on the picked dots, the others faded.
            ...(picking && picked.has(p.id)
              ? {
                  itemStyle: {
                    ...(p.color ? { color: themedColor(p.color, theme) } : {}),
                    borderColor: chrome.ink.primary,
                    borderWidth: 2,
                    opacity: 1,
                  },
                }
              : picking
                ? {
                    itemStyle: {
                      ...(p.color ? { color: themedColor(p.color, theme) } : {}),
                      opacity: 0.18,
                    },
                  }
                : {}),
            ...(spots.has(p.id) && !(picking && !picked.has(p.id))
              ? { label: labelOption(spots.get(p.id)!.side, p, labelled.has(p.id), chrome) }
              : {}),
          })),
        },
        ...trendSeries,
      ],
    };
  });
}

/**
 * The ends of the line y = x: from the smallest to the largest value on either axis, so it crosses the whole plot.
 * Null with no points. A straight line y = x stays straight on log axes (the panel allows them only above 0).
 */
export function identityLine(
  points: readonly { readonly x: number; readonly y: number }[],
): [[number, number], [number, number]] | null {
  if (points.length === 0) {
    return null;
  }
  const values = points.flatMap((p) => [p.x, p.y]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  return [
    [low, low],
    [high, high],
  ];
}

/** How long the dots take to move to a new case (ms): long enough to follow one place, short enough to wait for. */
export const MOVE_MS = 700;

/**
 * The most dots that still move to a new case. ECharts stops animating a series past 2000 elements (its default
 * `animationThreshold`), which left every municipality case still; this covers them, and a much larger set jumps.
 */
export const MOVE_MAX_DOTS = 5000;

/** A log axis (base 10): ECharts takes the data values and spaces them by their logarithm. */
const LOG_AXIS = { type: 'log', logBase: 10 };

/** The lowest and highest plotted value of an axis; on a log axis the bar is spaced by log10, as the axis is. */
interface Extent {
  readonly low: number;
  readonly high: number;
  readonly log: boolean;
  at(v: number): number;
}
interface PlottedExtents {
  readonly x: Extent;
  readonly y: Extent;
}

/** Both axes' extents over the plotted points; null for fewer than two. */
export function plottedExtents(
  points: readonly { readonly x: number; readonly y: number }[],
  logX: boolean,
  logY: boolean,
): PlottedExtents | null {
  if (points.length < 2) {
    return null;
  }
  const extent = (values: number[], log: boolean): Extent => ({
    low: Math.min(...values),
    high: Math.max(...values),
    log,
    at: (v) => (log ? Math.log10(v) : v),
  });
  return {
    x: extent(
      points.map((p) => p.x),
      logX,
    ),
    y: extent(
      points.map((p) => p.y),
      logY,
    ),
  };
}
