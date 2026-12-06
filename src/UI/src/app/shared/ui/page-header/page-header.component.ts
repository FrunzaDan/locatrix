import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconName } from '../../../core/config/icons.constants';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'lx-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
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
