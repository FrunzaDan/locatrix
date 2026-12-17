import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { NgxEchartsDirective, provideEchartsCore } from 'ngx-echarts';
import { ImageSnapshot, ImageTarget } from '../../export/image-credits';
import { formatAxisNumber, formatValue } from '../../../core/i18n/format';
import { categoricalColor, FONT_FAMILY, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { chartChrome, chartMotion, prefersReducedMotion } from '../chart-theme';
import { maxLabels, pickLabels } from '../label-pick-3d';
import { hoverCardHtml } from '../../hover-card/hover-card';
import { PARENT_NAME } from '../../hover-card/parent-name';
import { cardOf3d, extentsOf3d } from './scatter3d-card';
import { AxisSpec } from '../scatter-chart/scatter-chart.component';
import { IconComponent } from '../../ui/icon/icon.component';
import {
  betaOf,
  CAMERA_EVENT,
  quarterTurned,
  START_BETA,
  TURN_MAX_MS,
  turnOption,
} from '../correlation-turn';

/** Frames to wait for the 3D grid's options before giving up on the turn. */
const TURN_FIND_FRAMES = 60;
/** The first-draw quarter turn plays once per visit to the app (UX wave 2): later cases and tab switches stay still. */
let turnPlayed = false;

export interface Scatter3dPoint {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Rating colour of the point (better/worse, utils/palette.ts); absent: the single neutral series colour. */
  readonly color?: string;
  /** What the colour says, in words, added to the tooltip. */
  readonly note?: string;
  /** More lines for the tooltip (a computed value's inputs and flags). */
  readonly details?: readonly string[];
}

/** Whether the browser can draw WebGL (checked once; false in test DOMs and locked-down browsers). */
function hasWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * A rotatable 3D scatter (echarts-gl, ADR-0028): X across, Z in depth, Y up, one hue, per-point tooltip with all three
 * values. The WebGL code is loaded only when this chart is shown; without WebGL it says so and the page's table is the
 * way to read the values. Drag to rotate, scroll to zoom.
 */
@Component({
  selector: 'lx-scatter3d-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgxEchartsDirective, IconComponent],
  // The instance echarts-gl registers on (see echarts-gl-setup.ts), not the app's tree-shaken one.
  providers: [
    provideEchartsCore({
      echarts: () => import('../echarts-gl-setup').then((m) => m.echarts3d),
    }),
  ],
  templateUrl: './scatter3d-chart.component.html',
  styleUrl: './scatter3d-chart.component.scss',
})
export class Scatter3dChartComponent implements ImageTarget {
  /** The ECharts instance once drawn (for the image download). */
  protected readonly chart = signal<ECharts | null>(null);
  /** The theme drawn (D12): the options follow it, so a switch redraws the chart. */
  private readonly theme = inject(COLOR_THEME);
  private readonly destroyRef = inject(DestroyRef);
  private readonly parentName = inject(PARENT_NAME);

  /** The chart's width in px (fewer names on a narrow one); set when drawn and when the window resizes. */
  private readonly width = signal(typeof window === 'undefined' ? 1024 : window.innerWidth);

  /** The chart is drawn: keep it (image download) and, the first time, give it its quarter turn. */
  protected onChartInit(chart: ECharts): void {
    this.chart.set(chart);
    this.width.set(chart.getWidth() || this.width());
    const resized = (): void => {
      if (!chart.isDisposed()) {
        this.width.set(chart.getWidth() || this.width());
      }
    };
    window.addEventListener('resize', resized);
    this.destroyRef.onDestroy(() => window.removeEventListener('resize', resized));
    if (!turnPlayed && !prefersReducedMotion()) {
      turnPlayed = true;
      this.quarterTurn(chart);
    }
  }

  /**
   * One slow quarter turn around the vertical axis (UX wave 2), so the depth reads at once: the camera's own auto-rotate
   * (public `viewControl` options), stopped after 90° (read from the public camera event), on any press, wheel, touch or
   * key on the chart (the camera then stays where it is: no jump back), or when the chart goes. Motion only: the same
   * chart without it.
   */
  private quarterTurn(chart: ECharts): void {
    const dom = chart.getDom();
    const inputs = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;
    let timer = 0;
    let running = true;
    const stop = (): void => {
      if (!running) {
        return;
      }
      running = false;
      clearTimeout(timer);
      inputs.forEach((type) => dom.removeEventListener(type, stop, true));
      if (!chart.isDisposed()) {
        chart.off(CAMERA_EVENT, onCamera);
        chart.setOption(turnOption(false));
      }
    };
    const onCamera = (event: unknown): void => {
      const beta = betaOf(event);
      if (beta !== null && quarterTurned(START_BETA, beta)) {
        stop();
      }
    };
    // The chart's options arrive just after it is created: start once the 3D grid is in them (public `getOption`).
    let frame = 0;
    let tries = 0;
    const start = (): void => {
      if (!running || chart.isDisposed()) {
        return;
      }
      if (!('grid3D' in chart.getOption())) {
        if (++tries < TURN_FIND_FRAMES) {
          frame = requestAnimationFrame(start);
        }
        return;
      }
      inputs.forEach((type) => dom.addEventListener(type, stop, { capture: true, passive: true }));
      chart.on(CAMERA_EVENT, onCamera);
      timer = window.setTimeout(stop, TURN_MAX_MS);
      chart.setOption(turnOption(true));
    };
    frame = requestAnimationFrame(start);
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(frame);
      stop();
    });
  }

  /** The chart as a PNG at twice the pixel ratio ("Download image", wave 11). */
  exportImage(): Promise<ImageSnapshot> {
    try {
      // The WebGL canvas does not keep its picture between frames and `getDataURL` redraws it blank: draw one frame
      // now and read the chart's own canvas in the same task (at the screen's pixel ratio).
      const chart = this.chart();
      const canvas = chart?.getDom().querySelector('canvas');
      if (!chart || !canvas) {
        throw new Error('The chart is not drawn yet.');
      }
      chart.getZr().refreshImmediately();
      return Promise.resolve({
        dataUrl: canvas.toDataURL('image/png'),
        width: chart.getWidth(),
        height: chart.getHeight(),
      });
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  readonly points = input.required<readonly Scatter3dPoint[]>();
  readonly x = input.required<AxisSpec>();
  readonly y = input.required<AxisSpec>();
  readonly z = input.required<AxisSpec>();
  /** Place ids in the order their names are tried (best first); only some are written, where they do not crowd. */
  /** Show where each value falls among the plotted ones in the hover card (off for sensitive data, ADR-0048). */
  readonly positions = input(true);
  readonly labelled = input<readonly string[]>([]);
  readonly height = input(420);
  /** Log scale (base 10) on an axis; every value on it must be above 0 (the panel checks). */
  readonly logX = input(false);
  readonly logY = input(false);
  readonly logZ = input(false);

  /** The canvas height: shorter on a narrow screen, where the box is small. */
  protected readonly canvasHeight = computed(() =>
    this.width() < 600 ? Math.min(this.height(), 270) : this.height(),
  );

  protected readonly webGl = hasWebGl();
  /** Registers the 3D series on the shared ECharts instance before the chart is first drawn. */
  protected readonly gl = resource({
    params: () => this.webGl || undefined,
    loader: () => import('../echarts-gl-setup').then((m) => !!m.echartsGlModule && !!m.echarts3d),
  });

  protected readonly options = computed<EChartsCoreOption>(() => {
    const x = this.x();
    const y = this.y();
    const z = this.z();
    const theme = this.theme();
    const chrome = chartChrome(theme);
    const ink = chrome.ink;
    const fx = (v: number) => formatValue(v, x.unit, x.decimals);
    const fy = (v: number) => formatValue(v, y.unit, y.decimals);
    const fz = (v: number) => formatValue(v, z.unit, z.decimals);
    const extents = this.positions()
      ? extentsOf3d(this.points().map((p) => ({ values: [p.x, p.y, p.z] as const })))
      : null;
    const narrow = this.width() < 600;
    const axis = (spec: AxisSpec, log: boolean, dropFirst = false) => ({
      type: log ? 'log' : 'value',
      ...(log ? { logBase: 10 } : {}),
      // No name in the chart (the three are written in a key under it; they clipped at the canvas edge). A space, not
      // '': echarts-gl writes its own X, Y or Z for an empty name.
      name: ' ',
      scale: true,
      nameTextStyle: { color: ink.secondary, fontFamily: FONT_FAMILY, fontSize: 11 },
      axisLabel: {
        margin: 6,
        // Flat, not under `textStyle`: echarts-gl reads the label model directly (a nested one was ignored and logged).
        color: ink.secondary,
        fontFamily: FONT_FAMILY,
        fontSize: 10,
        // The depth axis starts at the same corner as the across axis: write that first number once.
        formatter: (value: number, index: number) =>
          dropFirst && index === 0 ? '' : formatAxisNumber(value),
      },
      axisLine: { lineStyle: { color: ink.axis } },
      splitLine: { lineStyle: { color: ink.grid } },
    });
    const named = new Set(
      pickLabels(
        this.points().map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z })),
        this.labelled(),
        { x: this.logX(), y: this.logY(), z: this.logZ() },
        maxLabels(this.width(), this.points().length),
      ),
    );
    // The place name next to a dot: ink on the card colour, so it reads over the grid lines in both themes.
    const nameLabel = (show: boolean) => ({
      show,
      formatter: '{b}',
      position: 'right',
      distance: 6,
      color: ink.primary,
      fontFamily: FONT_FAMILY,
      fontSize: 11,
      backgroundColor: ink.surface,
      padding: [1, 4],
      borderRadius: 3,
      opacity: 0.92,
    });
    return {
      ...chartMotion(),
      textStyle: chrome.textStyle,
      tooltip: {
        ...chrome.tooltipBase,
        // Inside the chart, so the card stays on screen on a narrow one.
        confine: true,
        // The hover card, as on the 2D chart; built from text nodes, so its HTML is already escaped.
        formatter: (p: {
          data: {
            id: string;
            name: string;
            value: [number, number, number];
            note?: string;
            details?: string[];
          };
        }) =>
          hoverCardHtml(
            cardOf3d(
              {
                name: p.data.name,
                parent: this.parentName(p.data.id) ?? null,
                // echarts-gl value order: x, depth (our z), up (our y); the card lists across, up, depth.
                values: [p.data.value[0], p.data.value[2], p.data.value[1]],
                details: p.data.details,
                note: p.data.note,
              },
              [
                { label: x.label, format: fx, log: this.logX() },
                { label: y.label, format: fy, log: this.logY() },
                { label: z.label, format: fz, log: this.logZ() },
              ],
              extents,
            ),
          ),
      },
      // echarts-gl: x across, y in depth, z up. Our Y (the outcome) goes up, our Z in depth.
      xAxis3D: axis(x, this.logX()),
      yAxis3D: axis(z, this.logZ(), true),
      zAxis3D: axis(y, this.logY()),
      grid3D: {
        boxWidth: 100,
        boxDepth: 100,
        boxHeight: 90,
        viewControl: {
          // Closer than the default (200) so the box fills the canvas; further on a narrow one so a turn stays in view.
          distance: narrow ? 215 : 190,
          center: [0, narrow ? -2 : -6, 0],
          alpha: 18,
          beta: START_BETA,
          autoRotate: false,
          // Camera moves glide, except under reduced motion.
          animation: !prefersReducedMotion(),
        },
        light: { main: { intensity: 1.1 }, ambient: { intensity: 0.4 } },
        axisPointer: { show: false },
      },
      series: [
        {
          type: 'scatter3D',
          symbolSize: 7,
          itemStyle: {
            color: categoricalColor(0, theme),
            opacity: 0.85,
            borderWidth: 0.5,
            borderColor: ink.surface,
          },
          // Dots carry rating colours: the hovered one turns ink, never another rating colour.
          // Hovering writes the place name, never echarts-gl's default raw value.
          label: nameLabel(false),
          emphasis: { itemStyle: { color: ink.primary }, label: nameLabel(true) },
          data: this.points().map((p) => ({
            id: p.id,
            name: p.name,
            ...(named.has(p.id) ? { label: nameLabel(true) } : {}),
            value: [p.x, p.z, p.y],
            ...(p.note ? { note: p.note } : {}),
            ...(p.details?.length ? { details: p.details } : {}),
            ...(p.color ? { itemStyle: { color: themedColor(p.color, theme) } } : {}),
          })),
        },
      ],
    };
  });
}
