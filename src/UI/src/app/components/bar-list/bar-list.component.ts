import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { categoricalColor, themedColor } from '../../utils/palette';
import { COLOR_THEME } from '../../services/theme.service';
import { ValueFlag } from '../../utils/flags';
import { Verdict } from '../../utils/color-scale';
import { IconName } from '../../constants/icons.constants';
import { IconComponent } from '../icon/icon.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';

export interface BarListItem {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly display: string;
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
 */
@Component({
  selector: 'lx-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, ValueFlagComponent],
  templateUrl: './bar-list.component.html',
  styleUrl: './bar-list.component.scss',
})
export class BarListComponent {
  readonly items = input.required<readonly BarListItem[]>();
  /** The theme drawn (D12): bars take the theme's colours ({@link themedColor}). */
  private readonly theme = inject(COLOR_THEME);
  protected readonly color = computed(() => categoricalColor(0, this.theme()));

  protected barColor(rating: BarListItem['rating']): string {
    return rating ? themedColor(rating.color, this.theme()) : this.color();
  }
  private readonly max = computed(() => Math.max(0, ...this.items().map((i) => i.value)));

  protected width(value: number): number {
    const max = this.max();
    return max > 0 ? Math.max(2, (value / max) * 100) : 0;
  }
}
