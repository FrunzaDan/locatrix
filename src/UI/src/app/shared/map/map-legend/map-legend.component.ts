import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  citedAheadText,
  citedNationalText,
  ColorClass,
  ColorScale,
  comparisonText,
  referenceVerdictClass,
  Verdict,
  verdictIcon,
} from '../../colour/color-scale';
import { LegendEntry, legendEntryOf } from '../map-motion';
import { IconComponent } from '../../ui/icon/icon.component';
import { longSharedUnit, rangeText, withoutUnit } from '../../../core/i18n/range-text';
import { upperFirst } from '../../analytics/coverage-gaps';
import { IconName } from '../../../core/config/icons.constants';
import { IndicatorDirection } from '../../../interfaces/catalog';
import { DistributionStripComponent } from '../../charts/distribution-strip/distribution-strip.component';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';

/**
 * A legend entry under the pointer or keyboard focus (`classHover`): a class of the scale (its index in
 * `scale.classes` and its range, or its label for a category), the places without a value, or the coverage gaps.
 */
export type LegendHover =
  | {
      readonly kind: 'class';
      readonly index: number;
      readonly from: number;
      readonly to: number;
      readonly label?: string;
    }
  | { readonly kind: 'noData' }
  | { readonly kind: 'gap' };

/** A legend entry's key: `c<index>` for a class, else `noData` or `gap`. */
type EntryKey = LegendEntry;

/** One of the maps that share a legend (Explore's two periods): its name, its values and the scale with its own gaps. */
export interface LegendSide {
  readonly label: string;
  readonly values: ReadonlyMap<string, number>;
  readonly scale: ColorScale;
}

interface LegendGroup {
  readonly verdict: Verdict;
  readonly label: string;
  readonly icon: IconName | null;
  readonly tone: string;
  readonly classes: readonly ColorClass[];
}

/**
 * Class legend for a choropleth: swatch + value range per class, plus "no data" and, when some values are coverage
 * gaps (ADR-0027), a hatched entry with the flag's label. For a scale that says better or worse
 * than a reference, the classes are grouped under "Better than …" / "Worse than …" with an icon, so the meaning never
 * rests on colour alone. Given the level's plural (`places`), it ends with a strip of every place's value and the
 * selected place on it (`lx-distribution-strip`, roadmap D3). A categorical scale (ADR-0048) lists each value's label
 * in the catalog's order and has no strip; a scale's notes (sensitivity, money basis) are said once under the title.
 *
 * Pointing at an entry, or focusing it (the legend is one tab stop; ↑ ↓ Home End move between entries), lights it and
 * emits `classHover` so the page can bring out its places on the map; leaving emits null.
 */
@Component({
  selector: 'lx-map-legend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, DistributionStripComponent],
  templateUrl: './map-legend.component.html',
  styleUrl: './map-legend.component.scss',
  host: {
    '(mouseleave)': 'leave()',
    '(focusout)': 'focusOut($event)',
    '(keydown)': 'onKey($event)',
  },
})
export class MapLegendComponent {
  readonly scale = input.required<ColorScale>();
  readonly title = input('');
  readonly format = input<(value: number) => string>((v) => String(v));
  /** The values shown, for the distribution strip; the strip shows with two or more and `places`. */
  readonly values = input<ReadonlyMap<string, number>>(new Map());
  /** The maps this one legend stands for: the counts and the strips are then given for each, instead of `values`. */
  readonly sides = input<readonly LegendSide[]>([]);
  /** The level's plural in a sentence ("counties"); empty: no strip. */
  readonly places = input('');
  readonly selectedId = input<string | null>(null);
  readonly selectedName = input<string | undefined>(undefined);
  readonly direction = input<IndicatorDirection | undefined>(undefined);
  /** The entry of the place under the map's pointer (UX wave 2): marked, not lit, so the map is not dimmed. */
  readonly pointed = input<LegendEntry | null>(null);
  /** The entry under the pointer or focus; null when none. */
  readonly classHover = output<LegendHover | null>();
  /** The theme drawn (D12): swatches show the colours the map draws ({@link themedColor}). */
  private readonly theme = inject(COLOR_THEME);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The entry lit now (pointer or focus). */
  protected readonly hot = signal<EntryKey | null>(null);
  /** The entry that last had focus: the legend's one tab stop. */
  private readonly focused = signal<EntryKey | null>(null);
  /** The entries in the order they are drawn. */
  private readonly keys = computed<EntryKey[]>(() => {
    const scale = this.scale();
    const classes = scale.reference
      ? this.groups().flatMap((g) => g.classes.map((c) => this.classKey(c)))
      : scale.classes.map((_, i) => `c${i}` as const);
    return [...classes, 'noData', ...(scale.gap ? ['gap' as const] : [])];
  });
  /** The entry that takes Tab: the last focused, else the first drawn. */
  protected readonly current = computed<EntryKey>(() => {
    const focused = this.focused();
    const keys = this.keys();
    return focused && keys.includes(focused) ? focused : keys[0];
  });

  /** What is counted and drawn: each side of a shared legend, else the one map's values, without a name. */
  private readonly maps = computed<readonly LegendSide[]>(() =>
    this.sides().length > 0
      ? this.sides()
      : [{ label: '', values: this.values(), scale: this.scale() }],
  );

  /**
   * How many places of each map fall in the lit entry (idea 2 of the hover wave): the same match the map's highlight
   * uses. None for "No data" (tiled boundaries do not say how many places there are) and when nothing is lit.
   */
  protected readonly hotCounts = computed(() => {
    const hot = this.hot();
    if (hot === null || hot === 'noData') {
      return [];
    }
    return this.maps().map(({ label, values, scale }) => {
      const gaps = scale.gap?.ids;
      let count = 0;
      for (const [id, value] of values) {
        if (legendEntryOf(scale, value, gaps?.has(id) ?? false) === hot) {
          count++;
        }
      }
      return { label, count };
    });
  });

  protected classKey(c: ColorClass): EntryKey {
    return `c${this.scale().classes.indexOf(c)}`;
  }

  /** Lights an entry and says so (once per change); `focus` also makes it the tab stop. */
  protected enter(key: EntryKey, focus = false): void {
    if (focus) {
      this.focused.set(key);
    }
    if (this.hot() === key) {
      return;
    }
    this.hot.set(key);
    this.classHover.emit(this.hoverOf(key));
  }

  protected leave(): void {
    // The pointer left, but a focused entry stays lit.
    const active = this.host.nativeElement.ownerDocument.activeElement;
    if (active instanceof HTMLElement && this.host.nativeElement.contains(active)) {
      return;
    }
    this.clear();
  }

  protected focusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !this.host.nativeElement.contains(next)) {
      this.clear();
    }
  }

  /** ↑ ↓ (and ← →) step between entries, Home and End jump to the ends. */
  protected onKey(event: KeyboardEvent): void {
    const items = [...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-legend-item]')];
    const at = items.indexOf(event.target as HTMLElement);
    if (at < 0) {
      return;
    }
    const to =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? Math.min(at + 1, items.length - 1)
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? Math.max(at - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : null;
    if (to === null) {
      return;
    }
    event.preventDefault();
    items[to].focus();
  }

  private clear(): void {
    if (this.hot() !== null) {
      this.hot.set(null);
      this.classHover.emit(null);
    }
  }

  private hoverOf(key: EntryKey): LegendHover {
    if (key === 'noData' || key === 'gap') {
      return { kind: key };
    }
    const index = Number(key.slice(1));
    const c = this.scale().classes[index];
    return c.label !== undefined
      ? { kind: 'class', index, from: c.from, to: c.to, label: c.label }
      : { kind: 'class', index, from: c.from, to: c.to };
  }

  /** A long unit the classes share: said once (the reference line, or a line of its own), not on every row. */
  protected readonly unit = computed(() => {
    const format = this.format();
    const ranges = this.scale().classes.filter((c) => c.label === undefined);
    return longSharedUnit(ranges.flatMap((c) => [format(c.from), format(c.to)]));
  });

  protected rangeOf(c: ColorClass): string {
    const [from, to] = [c.from, c.to].map((v) => withoutUnit(this.format()(v), this.unit()));
    return rangeText(from, to);
  }

  protected ink(color: string): string {
    return themedColor(color, this.theme());
  }

  /** The maps with a distribution to draw: two measured values or more. */
  protected readonly strips = computed<readonly LegendSide[]>(() => {
    // Category codes have no distribution (ADR-0048): no strip.
    if (this.scale().categorical || !this.places()) {
      return [];
    }
    return this.maps().filter(({ values, scale }) => {
      const gaps = scale.gap?.ids;
      return [...values.keys()].filter((id) => !gaps?.has(id)).length >= 2;
    });
  });

  /** The legend entry of coverage-gap places ("None mapped in OpenStreetMap", ADR-0027); null when none. */
  protected readonly gapLabel = computed(() => {
    const gap = this.scale().gap;
    return gap ? upperFirst(gap.label) : null;
  });

  /** Beside a cited target (ADR-0057): the country's value in words ("Romania: 69.0 %"); null when none. */
  protected readonly nationalText = computed(() => {
    const reference = this.scale().reference;
    return reference ? citedNationalText(reference, this.format()) : null;
  });

  /** While a cited target is not yet in force: when it applies and why its short side is orange. */
  protected readonly aheadText = computed(() => {
    const reference = this.scale().reference;
    return reference ? citedAheadText(reference) : null;
  });

  protected readonly groups = computed<LegendGroup[]>(() => {
    const scale = this.scale();
    const reference = scale.reference;
    if (!reference) {
      return [];
    }
    return (['better', 'same', 'worse'] as const)
      .map((verdict) => ({
        verdict,
        label: comparisonText(verdict, reference),
        icon: verdictIcon(verdict, reference.sense) as IconName | null,
        tone: referenceVerdictClass(verdict, reference),
        classes: scale.classes.filter((c) => c.verdict === verdict),
      }))
      .filter((g) => g.classes.length > 0);
  });
}
