import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { flagTitle, ValueFlag } from '../../utils/flags';
import { IconComponent } from '../icon/icon.component';

/**
 * A value's source status flag shown next to it in words ("provisional"), with the code in the hover text. Neutral
 * colours: a flag says how final a value is, not whether it is better or worse.
 */
@Component({
  selector: 'lx-value-flag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './value-flag.component.html',
  styleUrl: './value-flag.component.scss',
  host: { '[attr.title]': 'title()' },
})
export class ValueFlagComponent {
  readonly flag = input.required<ValueFlag>();
  protected readonly title = computed(() => flagTitle(this.flag()));
}
