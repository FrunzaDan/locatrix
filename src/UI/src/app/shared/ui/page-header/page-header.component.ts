import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconName } from '../../../core/config/icons.constants';
import { IconComponent } from '../icon/icon.component';
import { PageTitleDirective } from '../view-transition/view-transition.directives';

/**
 * A page's header: eyebrow, title, subtitle and actions. The title is named for the page's path, so a card pressed on
 * the page before morphs into it (shared/ui/view-transition/).
 */
@Component({
  selector: 'lx-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PageTitleDirective],
  templateUrl: './page-header.component.html',
  styleUrl: './page-header.component.scss',
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly eyebrow = input('');
  /** Optional icon before the eyebrow (the page's nav icon or a dataset's category icon); decoration. */
  readonly icon = input<IconName | null>(null);
}
