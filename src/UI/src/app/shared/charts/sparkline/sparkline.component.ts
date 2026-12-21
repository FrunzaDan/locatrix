import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { categoricalColor, chartInk } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { DatasetInfo } from '../../../interfaces/catalog';
import { FlaggedPoint, ValueFlag, valueFlag } from '../../analytics/flags';
import {
  breakText,
  expectedPeriods,
  flaggedText,
  gapText,
  seriesShape,
  shapeTexts,
} from '../../analytics/series-segments';
import { KEY_EVENTS, KeyEventsSetting } from '../../../core/stores/key-events';
import { eventText, placedEvents } from '../key-events';

/**
 * A point of a sparkline: a period, its value and the source's flag, as a code of the `dataset`'s catalog flags (a
 * place file's series) or already in words.
 */
export interface SparkPoint {
  readonly period: string;
  readonly value: number;
  readonly flag?: string | ValueFlag | null;
}

/** What the sparkline reads of the dataset: the flags' words and the frequency that says which periods are missing. */
export type SparkDataset = Pick<DatasetInfo, 'flags' | 'temporalResolution'> &
  Partial<Pick<DatasetInfo, 'periods'>>;

/**
 * A small line of a series, drawn in inline SVG (no chart library), oldest left. The drawing is hidden from screen
 * readers; a text summary of its ends ("2015: 1,200 → 2024: 1,450") says it in words. Its shape carries no
 * better/worse meaning, so it takes the first categorical colour and the last point is marked.
 *
 * Honest about its source (ADR-0080 idea 3, `shared/analytics/series-segments.ts`): a `seriesBreak` flag breaks the
 * line with a dashed tick, a period the dataset's frequency expects but nobody published leaves a gap (its room kept),
 * and another flagged value is a hollow point. Each mark has its words in a `<title>` (on hover) and in the hidden
 * text; with `notes` the gaps are also said in a muted line under it. The country's key events on its periods
 * (ADR-0093) are faint dotted ticks, too small for their icons: their words are in a `<title>` and the hidden text.
 */
@Component({
  selector: 'lx-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sparkline.component.html',
  styleUrl: './sparkline.component.scss',
  host: { '[class.fluid]': 'fluid()' },
})
export class SparklineComponent {
  /** Oldest first. */
  readonly points = input.required<readonly SparkPoint[]>();
  /** The dataset of the series: its flags' words and its frequency (none: flags without words, no gaps). */
  readonly dataset = input<SparkDataset | null>(null);
  readonly unit = input('');
  readonly decimals = input(0);
  /** Width in pixels; with `fluid` it is the width until the element's own width is measured. */
  readonly width = input(96);
  /**
   * Fill the width of the element (its parent's room) instead of `width`: the line is drawn at the measured width,
   * so strokes and dots keep their size (nothing is scaled).
   */
  readonly fluid = input(false);
  readonly height = input(24);
  /** Say the gaps in a muted line under the line (where there is room). */
  readonly notes = input(false);
  /** Say the first and the last value in the hidden text (off where the page prints them next to it). */
  readonly ends = input(true);

  private readonly measured = signal(0);
  /** The width drawn: the measured one when fluid, else the input. */
  protected readonly drawWidth = computed(() =>
    this.fluid() && this.measured() > 0 ? this.measured() : this.width(),
  );

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver(() => {
        const w = Math.floor(host.clientWidth);
        if (w > 0 && w !== this.measured()) {
          this.measured.set(w);
        }
      });
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** The first categorical slot of the theme drawn (D12). */
  private readonly theme = inject(COLOR_THEME);
  protected readonly color = computed(() => categoricalColor(0, this.theme()));
  protected readonly ink = computed(() => chartInk(this.theme()));
  /** Room for the end mark, so it is not clipped. */
  protected readonly pad = 3;

  /** The points with their flags in words, then cut into segments, breaks, gaps and flagged points. */
  protected readonly shape = computed(() => {
    const dataset = this.dataset();
    const points: FlaggedPoint[] = this.points().map((p) => ({
      period: p.period,
      value: p.value,
      flag: typeof p.flag === 'string' ? valueFlag(dataset, p.flag) : (p.flag ?? null),
    }));
    return seriesShape(points, dataset?.temporalResolution, dataset?.periods);
  });

  /** x of a slot: equal steps across the expected periods (a missing one keeps its room). */
  private readonly xOf = computed(() => {
    const slots = this.shape().slots;
    const w = this.drawWidth() - 2 * this.pad;
    const step = slots > 1 ? w / (slots - 1) : 0;
    return (slot: number) => round(this.pad + (slots > 1 ? slot * step : w / 2));
  });

  /** y of a value: the value range up the full height (a flat series mid-way). */
  private readonly yOf = computed(() => {
    const values = this.shape().points.map((p) => p.point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const h = this.height() - 2 * this.pad;
    return (value: number) =>
      round(this.pad + (max === min ? h / 2 : h - ((value - min) / (max - min)) * h));
  });

  /** One polyline per segment of two points or more; a lone value between gaps or breaks is a dot. */
  protected readonly segments = computed(() => {
    const x = this.xOf();
    const y = this.yOf();
    return this.shape().segments.map((segment) => ({
      line:
        segment.length > 1
          ? segment.map((s) => `${x(s.slot)},${y(s.point.value)}`).join(' ')
          : null,
      dot: segment.length === 1 ? { x: x(segment[0].slot), y: y(segment[0].point.value) } : null,
    }));
  });

  /** A dashed tick half-way between the two values on each side of a break. */
  protected readonly breakTicks = computed(() => {
    const x = this.xOf();
    return this.shape().breaks.map((b) => ({
      x: round((x(b.fromSlot) + x(b.toSlot)) / 2),
      text: breakText(b),
    }));
  });

  /** Hollow points for the flagged values that are not breaks. */
  protected readonly flagged = computed(() => {
    const x = this.xOf();
    const y = this.yOf();
    return this.shape().flagged.map((f) => ({
      x: x(f.slot),
      y: y(f.point.value),
      text: flaggedText(f.point),
    }));
  });

  /** The last point, filled, unless it is flagged (then its hollow point marks it). */
  protected readonly last = computed(() => {
    const last = this.shape().points.at(-1);
    if (!last || this.shape().flagged.at(-1) === last) {
      return null;
    }
    return { x: this.xOf()(last.slot), y: this.yOf()(last.point.value) };
  });

  private readonly keyEvents = inject(KEY_EVENTS, { optional: true });
  private readonly keyEventsSetting = inject(KeyEventsSetting);
  /** A faint dotted tick at each key event's slot (ADR-0093), with the event in words; none while switched off. */
  protected readonly eventTicks = computed(() => {
    if (!this.keyEventsSetting.shown()) {
      return [];
    }
    const dataset = this.dataset();
    const axis = expectedPeriods(
      [{ points: this.points() }],
      dataset?.temporalResolution,
      dataset?.periods,
    );
    const x = this.xOf();
    return placedEvents(this.keyEvents?.() ?? [], axis).map((p) => ({
      id: p.event.id,
      x: x(axis.indexOf(p.period)),
      text: eventText(p.event),
    }));
  });

  /** The gaps in words, for the muted line under the drawing. */
  protected readonly gapNotes = computed(() => this.shape().gaps.map(gapText));

  /** "2015: 1,200 → 2024: 1,450"; one point: "2024: 1,450"; then every break, gap and flag in words. */
  protected readonly summary = computed(() => {
    const shape = this.shape();
    const marks = [...shapeTexts(shape), ...this.eventTicks().map((e) => e.text)];
    const first = shape.points[0]?.point;
    const last = shape.points.at(-1)?.point;
    if (!first || !last || !this.ends()) {
      return marks.join('. ');
    }
    const end = this.point(last);
    const start = this.point(first);
    const ends =
      shape.points.length === 1
        ? end
        : $localize`:Text summary of a small trend line from its first to its last value; START and END are a period and its value, e.g. 2015 then 1,200@@placePage.sparkline.summary:${start}:start: → ${end}:end:`;
    return [ends, ...marks].join('. ');
  });

  private point(p: FlaggedPoint): string {
    return `${formatPeriod(p.period)}: ${formatValue(p.value, this.unit(), this.decimals())}`;
  }
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}
