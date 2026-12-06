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
import { AxisSpec } from '../scatter-chart/scatter-chart.component';
import { IconComponent } from '../../ui/icon/icon.component';
import {
  orbitControlOf,
  quarterTurned,
  TURN_DEGREES_PER_SECOND,
  TURN_MAX_MS,
} from '../correlation-turn';

/** The first-draw quarter turn plays once per visit to the app (UX wave 2): later cases and tab switches stay still. */
let turnPlayed = false;
/** Frames to wait for the 3D grid to be drawn before giving up on the turn. */
const TURN_FIND_FRAMES = 60;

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

  /** The chart is drawn: keep it (image download) and, the first time, give it its quarter turn. */
  protected onChartInit(chart: ECharts): void {
    this.chart.set(chart);
    if (!turnPlayed && !prefersReducedMotion()) {
      turnPlayed = true;
      this.quarterTurn(chart);
    }
  }

  /**
   * One slow quarter turn around the vertical axis (UX wave 2), so the depth reads at once: the camera's own auto-rotate,
   * started once the grid is drawn and stopped after 90°, on any press, wheel, touch or key on the chart (the camera
   * then stays where it is: no jump back), or when the chart goes. Motion only: the same chart without it.
   */
  private quarterTurn(chart: ECharts): void {
    let frame = 0;
    let tries = 0;
    let stop = (): void => cancelAnimationFrame(frame);
    const find = (): void => {
      const control = chart.isDisposed() ? null : orbitControlOf(chart);
      if (!control) {
        if (++tries < TURN_FIND_FRAMES && !chart.isDisposed()) {
          frame = requestAnimationFrame(find);
        }
        return;
      }
      const dom = chart.getDom();
      const inputs = ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const;
      const start = control.getBeta();
      const started = performance.now();
      stop = () => {
        cancelAnimationFrame(frame);
        inputs.forEach((type) => dom.removeEventListener(type, stop, true));
        if (!chart.isDisposed()) {
          control.autoRotate = false;
        }
      };
      inputs.forEach((type) => dom.addEventListener(type, stop, { capture: true, passive: true }));
      // After an input the turn never resumes (0: no restart after the chart is still).
      control.autoRotateAfterStill = 0;
      control.autoRotateSpeed = TURN_DEGREES_PER_SECOND;
      control.autoRotate = true;
      const watch = (): void => {
        if (
          chart.isDisposed() ||
          !control.autoRotate ||
          quarterTurned(start, control.getBeta()) ||
          performance.now() - started > TURN_MAX_MS
        ) {
          stop();
          return;
        }
        frame = requestAnimationFrame(watch);
      };
      frame = requestAnimationFrame(watch);
    };
    frame = requestAnimationFrame(find);
    this.destroyRef.onDestroy(() => stop());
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
  readonly height = input(420);
  /** Log scale (base 10) on an axis; every value on it must be above 0 (the panel checks). */
  readonly logX = input(false);
  readonly logY = input(false);
  readonly logZ = input(false);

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
    const axis = (spec: AxisSpec, log: boolean) => ({
      type: log ? 'log' : 'value',
      ...(log ? { logBase: 10 } : {}),
      name: spec.label,
      scale: true,
      nameTextStyle: { color: ink.secondary, fontFamily: FONT_FAMILY, fontSize: 11 },
      axisLabel: {
        textStyle: { color: ink.secondary, fontFamily: FONT_FAMILY, fontSize: 10 },
        formatter: formatAxisNumber,
      },
      axisLine: { lineStyle: { color: ink.axis } },
      splitLine: { lineStyle: { color: ink.grid } },
    });
    return {
      ...chartMotion(),
      textStyle: chrome.textStyle,
      tooltip: {
        ...chrome.tooltipBase,
        formatter: (p: {
          data: {
            name: string;
            value: [number, number, number];
            note?: string;
            details?: string[];
          };
        }) =>
          `<strong>${escapeHtml(p.data.name)}</strong>` +
          `<br>${escapeHtml(x.label)}: ${formatValue(p.data.value[0], x.unit, x.decimals)}` +
          `<br>${escapeHtml(y.label)}: ${formatValue(p.data.value[2], y.unit, y.decimals)}` +
          `<br>${escapeHtml(z.label)}: ${formatValue(p.data.value[1], z.unit, z.decimals)}` +
          (p.data.details ?? []).map((d) => `<br>${escapeHtml(d)}`).join('') +
          (p.data.note ? `<br>${escapeHtml(p.data.note)}` : ''),
      },
      // echarts-gl: x across, y in depth, z up. Our Y (the outcome) goes up, our Z in depth.
      xAxis3D: axis(x, this.logX()),
      yAxis3D: axis(z, this.logZ()),
      zAxis3D: axis(y, this.logY()),
      grid3D: {
        boxWidth: 100,
        boxDepth: 100,
        boxHeight: 80,
        viewControl: {
          distance: 200,
          alpha: 18,
          beta: 35,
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
          emphasis: { itemStyle: { color: ink.primary } },
          data: this.points().map((p) => ({
            name: p.name,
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

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );
}
