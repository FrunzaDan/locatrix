import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { IndicatorDirection } from '../../../interfaces/catalog';
import { ColorScale, unrankedIds } from '../../colour/color-scale';
import {
  BEYOND_ZONE,
  BREAK_GAP,
  percentileWords,
  positionOf,
  sortedValues,
  stripLayout,
} from '../../analytics/distribution';
import { pluralCategory } from '../../../core/i18n/locale';
import { formatNumber } from '../../../core/i18n/format';
import { chartInk, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';

/** Width of the SVG's user space; the strip stretches to its box (`preserveAspectRatio="none"`). */
const WIDTH = 1000;

interface TickPath {
  readonly color: string;
  readonly d: string;
}

/**
 * Where a value sits (roadmap D3): one thin tick per place's value, coloured by the map's scale (`palette.ts` through
 * the `ColorScale`, ADR-0015), the scale's reference as a dark line (national value or average of the places shown,
 * `indicatorReference`), and the selected place as a triangle over a thick tick (a shape, not colour alone). Coverage
 * gaps (the scale's `gap`, ADR-0027) are left out, as from ranks. Linear, except far-out values (Tukey's fences at
 * 3 × IQR, `stripLayout`) which sit in compressed end zones after a break, said in words beside it. The drawing is
 * `aria-hidden`; the same facts are text: the range (for screen readers), the reference, the selected place and its
 * position ("Higher than 87 % of counties").
 */
@Component({
  selector: 'lx-distribution-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './distribution-strip.component.html',
  styleUrl: './distribution-strip.component.scss',
})
export class DistributionStripComponent {
  /** The values shown, place id → value (coverage gaps included: the scale's `gap` says which to leave out). */
  readonly values = input.required<ReadonlyMap<string, number>>();
  readonly scale = input.required<ColorScale>();
  readonly selectedId = input<string | null>(null);
  readonly selectedName = input<string | undefined>(undefined);
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  /** The level's plural in a sentence, lower case ("counties"), from `CatalogStore.levelPlural()`. */
  readonly places = input.required<string>();
  readonly format = input<(value: number) => string>((v) => String(v));

  /** The theme drawn (D12): inks and tick colours as the map draws them. */
  private readonly theme = inject(COLOR_THEME);
  protected readonly ink = computed(() => chartInk(this.theme()));
  protected readonly width = WIDTH;

  private readonly gaps = computed(() => unrankedIds(this.scale()));
  private readonly sorted = computed(() => sortedValues(this.values(), this.gaps()));
  protected readonly reference = computed(() => this.scale().reference);
  protected readonly layout = computed(() => stripLayout(this.sorted(), this.reference()?.value));

  /** One path per colour: every tick of a class in one element, however many places there are. */
  protected readonly ticks = computed<TickPath[]>(() => {
    const layout = this.layout();
    if (!layout) {
      return [];
    }
    const scale = this.scale();
    const byColor = new Map<string, string[]>();
    for (const value of this.sorted()) {
      const color = scale.colorFor(value);
      const x = (layout.x(value) * WIDTH).toFixed(1);
      const parts = byColor.get(color) ?? [];
      parts.push(`M${x} 9V24`);
      byColor.set(color, parts);
    }
    const theme = this.theme();
    return [...byColor].map(([color, parts]) => ({
      color: themedColor(color, theme),
      d: parts.join(''),
    }));
  });

  /** The baseline, broken before each compressed end. */
  protected readonly baseline = computed(() => {
    const layout = this.layout();
    if (!layout) {
      return '';
    }
    const at = (x: number) => (x * WIDTH).toFixed(1);
    const start = layout.below > 0 ? BEYOND_ZONE + BREAK_GAP : 0;
    const end = layout.above > 0 ? 1 - BEYOND_ZONE - BREAK_GAP : 1;
    const parts = [`M${at(start)} 24H${at(end)}`];
    if (layout.below > 0) {
      parts.push(`M0 24H${at(BEYOND_ZONE)}`);
    }
    if (layout.above > 0) {
      parts.push(`M${at(1 - BEYOND_ZONE)} 24H${WIDTH}`);
    }
    return parts.join('');
  });

  /** Two slanted strokes in each break of the axis. */
  protected readonly breaks = computed(() => {
    const layout = this.layout();
    if (!layout) {
      return '';
    }
    const slash = (centre: number) => {
      const x = centre * WIDTH;
      return `M${(x - 9).toFixed(1)} 28L${(x - 3).toFixed(1)} 20M${(x + 3).toFixed(1)} 28L${(x + 9).toFixed(1)} 20`;
    };
    return [
      layout.below > 0 ? slash(BEYOND_ZONE + BREAK_GAP / 2) : '',
      layout.above > 0 ? slash(1 - BEYOND_ZONE - BREAK_GAP / 2) : '',
    ].join('');
  });

  protected readonly referenceX = computed(() => {
    const reference = this.reference();
    const layout = this.layout();
    return reference && layout ? layout.x(reference.value) * WIDTH : null;
  });

  private readonly position = computed(() =>
    positionOf(this.values(), this.selectedId(), this.direction(), this.gaps()),
  );
  protected readonly selected = computed(() => {
    const id = this.selectedId();
    const layout = this.layout();
    const value = id && this.position() ? this.values().get(id) : undefined;
    return layout && value !== undefined ? { value, x: layout.x(value) } : null;
  });

  /** "Higher than 87 % of counties" / "Better than 87 % of counties". */
  protected readonly words = computed(() =>
    // Sensitive and categorical values place nobody "higher than 80 %" (ADR-0048).
    this.scale().unranked
      ? null
      : percentileWords(this.position(), this.direction(), this.places()),
  );

  /** For screen readers: what the ticks show. */
  protected readonly summary = computed(() => {
    const layout = this.layout();
    if (!layout) {
      return '';
    }
    const count = this.sorted().length;
    const n = formatNumber(count);
    const places = this.places();
    const min = this.format()(layout.min);
    const max = this.format()(layout.max);
    return pluralCategory(count) === 'few'
      ? $localize`:Text equivalent of a strip of values, plural form "few" (Romanian 2–19…; unused in English), e.g. "Values of 12 counties, from 1.2 to 9.8"@@position.distributionStrip.summaryFew:Values of ${n}:count: ${places}:places:, from ${min}:min: to ${max}:max:`
      : $localize`:Text equivalent of a strip of values, e.g. "Values of 42 counties, from 1.2 to 9.8"@@position.distributionStrip.summary:Values of ${n}:count: ${places}:places:, from ${min}:min: to ${max}:max:`;
  });

  /** The compressed ends in words: how many values lie beyond the linear part, and where. */
  protected readonly beyond = computed(() => {
    const layout = this.layout();
    if (!layout) {
      return [];
    }
    const notes: string[] = [];
    if (layout.below > 0) {
      const count = formatNumber(layout.below);
      const value = this.format()(layout.lo);
      notes.push(
        $localize`:Under a strip of values whose far-out low values are drawn compressed at its left end, e.g. "2 below 1.0, at the left end on a compressed scale"@@position.distributionStrip.beyondLow:${count}:count: below ${value}:value:, at the left end on a compressed scale`,
      );
    }
    if (layout.above > 0) {
      const count = formatNumber(layout.above);
      const value = this.format()(layout.hi);
      notes.push(
        $localize`:Under a strip of values whose far-out high values are drawn compressed at its right end, e.g. "3 above 980, at the right end on a compressed scale"@@position.distributionStrip.beyondHigh:${count}:count: above ${value}:value:, at the right end on a compressed scale`,
      );
    }
    return notes;
  });
}
