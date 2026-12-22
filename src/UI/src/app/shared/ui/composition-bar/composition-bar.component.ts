import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { SourceInfo } from '../../../interfaces/catalog';
import {
  CompositionPart,
  CompositionSegment,
  compositionSegments,
} from '../../indicators/indicator-traits';
import { formatNumber, formatPercent } from '../../../core/i18n/format';
import { categoryValueColor, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { legendLabels } from './legend-labels';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';

/** A segment as drawn: its colour and the words said for it. */
interface SegmentView extends CompositionSegment {
  readonly color: string;
  /** "1,234", or "no value". */
  readonly count: string;
  /** "85.2 %": the share of the total; null without one. */
  readonly shareText: string | null;
  /** "1,234 (85.2 %)": the count and, with a total, its share. */
  readonly amount: string;
  /** "Romanian: 1,234 (85.2 % of the total, computed)", for the segment's accessible name and the focus line. */
  readonly text: string;
}

/**
 * A full bar of every part of a whole (ADR-0048): census ethnicity, mother tongue, religion. Every part the source
 * lists, in the catalog's order (its "other" and "not declared" included), one segment each in the neutral category
 * colours (`palette.ts` `categoryValueColor`, never a meaning), none singled out: no "largest", no highlight. Each
 * part's count and its share of the source's total (computed in the browser, marked as computed, ADR-0030). Segments
 * are keyboard reachable and say their text; a visually hidden table holds the same figures for screen readers, a
 * visible key the labels and shares, and the sources are credited under the bar.
 */
@Component({
  selector: 'lx-composition-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SourceAttributionComponent],
  templateUrl: './composition-bar.component.html',
  styleUrl: './composition-bar.component.scss',
})
export class CompositionBarComponent {
  /** Every part, in the catalog's order (the source's "other" and "not declared" included). */
  readonly parts = input.required<readonly CompositionPart[]>();
  /** The source's total; null when it has none (shares are then not shown). */
  readonly total = input<number | null>(null);
  /** What the bar shows ("Ethnicity, census 2021"), for its accessible name. */
  readonly caption = input.required<string>();
  /** Decimals of the counts (0 for persons). */
  readonly decimals = input(0);
  /** The sources of the values, credited under the bar (licence obligations); none: no line. */
  readonly sources = input<readonly SourceInfo[]>([]);

  private readonly theme = inject(COLOR_THEME);
  /** The segment focused or hovered, whose text the line under the bar says; null: none. */
  protected readonly active = signal<string | null>(null);

  protected readonly segments = computed<SegmentView[]>(() => {
    const decimals = this.decimals();
    const theme = this.theme();
    return compositionSegments(this.parts(), this.total()).map((s, i) => {
      const count =
        s.value === null
          ? $localize`:A part of a full bar without a value from the source@@traits.composition.noValue:no value`
          : formatNumber(s.value, decimals);
      const share = s.share === null ? null : formatPercent(s.share / 100, 1);
      return {
        ...s,
        color: themedColor(categoryValueColor(i), theme),
        count,
        shareText: share,
        amount: share ? `${count} (${share})` : count,
        text: share
          ? $localize`:A part of a full bar in words, e.g. Romanian then 1,234 (85.2 % of the total, computed)@@traits.composition.partShare:${s.label}:label:: ${count}:count: (${share}:share: of the total, computed)`
          : `${s.label}: ${count}`,
      };
    });
  });

  /** The text of the active segment, for the line under the bar. */
  protected readonly activeText = computed(
    () => this.segments().find((s) => s.id === this.active())?.text ?? null,
  );

  protected readonly totalText = computed(() => {
    const total = this.total();
    return total === null ? null : formatNumber(total, this.decimals());
  });

  /** The key's labels without the heading they all start with (the full label stays in the table and tooltips). */
  protected readonly keyLabels = computed(() =>
    legendLabels(
      this.segments().map((s) => s.label),
      this.caption(),
    ),
  );

  protected readonly hasShares = computed(() => this.segments().some((s) => s.share !== null));

  /** Whether any part is drawn: with every part 0 there is no bar, only the key. */
  protected readonly hasBar = computed(() => this.segments().some((s) => s.width > 0));

  protected show(id: string | null): void {
    this.active.set(id);
  }
}
