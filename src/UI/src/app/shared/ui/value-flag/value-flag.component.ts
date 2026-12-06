import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { flagTitle, ValueFlag } from '../../analytics/flags';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../../core/config/icons.constants';

/**
 * The icon of a flag, from what the catalog says the code marks (never from the code itself): a break in the time
 * series, a coverage gap (not a measured value), or any other note of the source. Decoration: the words say it.
 */
export function flagIcon(flag: Pick<ValueFlag, 'seriesBreak' | 'coverageGap'>): IconName {
  if (flag.coverageGap) {
    return 'grid_off';
  }
  return flag.seriesBreak ? 'timeline' : 'info';
}

/**
 * A value's source status flag shown next to it in words ("provisional"), with the code in the hover text. Neutral
 * colours: a flag says how final a value is, not whether it is better or worse. Its icon says what kind of note it is
 * ({@link flagIcon}); it pops in beside the value it qualifies.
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
  protected readonly icon = computed(() => flagIcon(this.flag()));
}
