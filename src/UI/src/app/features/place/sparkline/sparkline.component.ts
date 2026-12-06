import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { categoricalColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';

/** A point of a sparkline: a period and its value. */
export interface SparkPoint {
  readonly period: string;
  readonly value: number;
}

/**
 * A small line of a series, drawn in inline SVG (no chart library), oldest left. The drawing is hidden from screen
 * readers; a text summary of its ends ("2015: 1,200 → 2024: 1,450") says it in words. Its shape carries no
 * better/worse meaning, so it takes the first categorical colour and the last point is marked.
 */
@Component({
  selector: 'lx-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sparkline.component.html',
  styleUrl: './sparkline.component.scss',
})
export class SparklineComponent {
  /** Oldest first. */
  readonly points = input.required<readonly SparkPoint[]>();
  readonly unit = input('');
  readonly decimals = input(0);
  readonly width = input(96);
  readonly height = input(24);

  /** The first categorical slot of the theme drawn (D12). */
  private readonly theme = inject(COLOR_THEME);
  protected readonly color = computed(() => categoricalColor(0, this.theme()));
  /** Room for the end mark, so it is not clipped. */
  protected readonly pad = 3;

  /** Pixel positions of the points: equal steps across, the value range up the full height (a flat series mid-way). */
  protected readonly coords = computed(() => {
    const points = this.points();
    const values = points.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const w = this.width() - 2 * this.pad;
    const h = this.height() - 2 * this.pad;
    const step = points.length > 1 ? w / (points.length - 1) : 0;
    return points.map((p, i) => ({
      x: this.pad + (points.length > 1 ? i * step : w / 2),
      y: this.pad + (max === min ? h / 2 : h - ((p.value - min) / (max - min)) * h),
    }));
  });

  protected readonly line = computed(() =>
    this.coords()
      .map((c) => `${round(c.x)},${round(c.y)}`)
      .join(' '),
  );
  protected readonly last = computed(() => this.coords().at(-1));

  /** "2015: 1,200 → 2024: 1,450"; one point: "2024: 1,450". */
  protected readonly summary = computed(() => {
    const points = this.points();
    const first = points[0];
    const last = points.at(-1);
    if (!first || !last) {
      return '';
    }
    const end = this.point(last);
    if (points.length === 1) {
      return end;
    }
    const start = this.point(first);
    return $localize`:Text summary of a small trend line from its first to its last value; START and END are a period and its value, e.g. 2015 then 1,200@@placePage.sparkline.summary:${start}:start: → ${end}:end:`;
  });

  private point(p: SparkPoint): string {
    return `${formatPeriod(p.period)}: ${formatValue(p.value, this.unit(), this.decimals())}`;
  }
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
