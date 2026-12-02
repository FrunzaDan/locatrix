import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CATEGORICAL } from '../../utils/palette';

export interface BarListItem {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly display: string;
}

/**
 * Ranked horizontal bars (single series → single hue). Every value is printed as text, so the bar length is
 * a secondary cue and nothing is readable only by colour or hover.
 */
@Component({
  selector: 'lx-bar-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bar-list.component.html',
  styleUrl: './bar-list.component.scss',
})
export class BarListComponent {
  readonly items = input.required<readonly BarListItem[]>();
  protected readonly color = CATEGORICAL[0];
  private readonly max = computed(() => Math.max(0, ...this.items().map((i) => i.value)));

  protected width(value: number): number {
    const max = this.max();
    return max > 0 ? Math.max(2, (value / max) * 100) : 0;
  }
}
