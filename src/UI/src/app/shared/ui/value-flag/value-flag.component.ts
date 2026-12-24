import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { flagTitle, ValueFlag } from '../../analytics/flags';
import { flagLink } from '../../url/app-links';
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
 *
 * It is a link to what it means, in the list of flags on its dataset's page (ADR-0122), where the flag knows one
 * (`ValueFlag.explained`). Never put it inside another link or a button.
 */
@Component({
  selector: 'lx-value-flag',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, NgTemplateOutlet, RouterLink],
  templateUrl: './value-flag.component.html',
  styleUrl: './value-flag.component.scss',
  host: { '[attr.title]': 'title()', '[class.leads]': '!!link()' },
})
export class ValueFlagComponent {
  readonly flag = input.required<ValueFlag>();
  /** The link was followed: a dialog closes itself. */
  readonly followed = output<void>();

  protected readonly link = computed(() => {
    const at = this.flag().explained;
    return at ? flagLink(at) : null;
  });
  protected readonly title = computed(() => flagTitle(this.flag()));
  protected readonly icon = computed(() => flagIcon(this.flag()));

  /** Its own click: never the selection of the row it stands in. */
  protected follow(event: Event): void {
    event.stopPropagation();
    this.followed.emit();
  }
}
