import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { categoricalColor, themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { ValueFlag } from '../../../shared/analytics/flags';
import { Verdict } from '../../../shared/colour/color-scale';
import { IconName } from '../../../core/config/icons.constants';
import { AppLink } from '../../../shared/url/app-links';
import { sharedFlags } from './shared-flags';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { PointsAtDirective } from '../../../shared/pointed-place/points-at.directive';
import { ValueFlagComponent } from '../../../shared/ui/value-flag/value-flag.component';

export interface BarListItem {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly display: string;
  /** Where the label leads (a place's page, `shared/url/app-links.ts`); absent: plain text. */
  readonly link?: AppLink;
  /** The source's flags on the value (or on either end of a change), shown in words after it. */
  readonly flags?: readonly ValueFlag[];
  /**
   * Against a reference (rating colour of the bar, utils/palette.ts), with the words ("Better than Romania", "Higher
   * than the average"): an icon shows it and screen readers read the words. Absent: the single neutral bar colour.
   */
  readonly rating?: {
    readonly color: string;
    readonly verdict: Verdict;
    readonly text: string;
    /** Thumbs (better/worse) or arrows (higher/lower); none for "same". */
    readonly icon: IconName | null;
    /** Colour class of the icon (`verdictClass`). */
    readonly tone: string;
  };
}

/**
 * Ranked horizontal bars (single series → single hue, or each bar in its rating colour when items carry a rating).
 * Every value is printed as text, so the bar length is a secondary cue and nothing is readable only by colour or hover.
 * Rows rise in one after another and bars grow from zero once, on first show; later changes slide to the new length.
 */
@Component({
  selector: 'lx-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PointsAtDirective, ValueFlagComponent, RouterLink],
  templateUrl: './bar-list.component.html',
  styleUrl: './bar-list.component.scss',
})
export class BarListComponent {
  readonly items = input.required<readonly BarListItem[]>();
  /** A list read together with this one (what rose, what fell): both draw their bars on one scale. */
  readonly beside = input<readonly BarListItem[]>([]);
  /** The theme drawn (D12): bars take the theme's colours ({@link themedColor}). */
  private readonly theme = inject(COLOR_THEME);
  protected readonly color = computed(() => categoricalColor(0, this.theme()));

  protected barColor(rating: BarListItem['rating']): string {
    return rating ? themedColor(rating.color, this.theme()) : this.color();
  }
  /** Flags all items share: said once above the list, not on every row. */
  protected readonly shared = computed(() => sharedFlags(this.items()));
  protected rowFlags(item: BarListItem): readonly ValueFlag[] {
    return this.shared().length > 0 ? [] : (item.flags ?? []);
  }
  private readonly max = computed(() =>
    Math.max(0, ...[...this.items(), ...this.beside()].map((i) => i.value)),
  );

  protected width(value: number): number {
    const max = this.max();
    return max > 0 ? Math.max(2, (value / max) * 100) : 0;
  }
}
