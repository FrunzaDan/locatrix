import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconName } from '../../../core/config/icons.constants';
import { coefficientPercent } from './correlation-icons';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

/**
 * One statistic of the correlation tabs as a small chip (UX wave 2): an icon, its name (projected, so the panel keeps
 * its translated label) and its value. A new value is a new element that fades in (never a count-up). A coefficient
 * (r, partial r) also shows where it sits between −1 and +1: decoration, hidden from screen readers (the number says it).
 */
@Component({
  selector: 'lx-correlation-stat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './correlation-stat.component.html',
  styleUrl: './correlation-stat.component.scss',
  host: { class: 'stat', '[class.wide]': 'coefficient() !== undefined' },
})
export class CorrelationStatComponent {
  readonly icon = input.required<IconName>();
  /** The value as shown (formatted by the panel). */
  readonly value = input.required<string>();
  /** A correlation coefficient: the chip spans its row and shows the scale. */
  readonly coefficient = input<number | null | undefined>(undefined);

  protected readonly at = computed(() => coefficientPercent(this.coefficient()));
}
