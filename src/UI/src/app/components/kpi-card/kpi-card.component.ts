import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../constants/icons.constants';
import { ValueFlag } from '../../utils/flags';
import { ValueFlagComponent } from '../value-flag/value-flag.component';

/**
 * Stat tile: label, hero value (proportional figures, system sans) with the source's flag in words, optional delta
 * and caption.
 */
@Component({
  selector: 'lx-kpi-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, ValueFlagComponent],
  templateUrl: './kpi-card.component.html',
  styleUrl: './kpi-card.component.scss',
})
export class KpiCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly delta = input('');
  readonly caption = input('');
  readonly icon = input<IconName | null>(null);
  /** The source's status flag on the value (ADR-0009 amendment). */
  readonly flag = input<ValueFlag | null>(null);
}
