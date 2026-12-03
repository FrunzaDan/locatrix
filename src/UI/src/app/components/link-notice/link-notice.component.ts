import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { IconComponent } from '../icon/icon.component';

/**
 * Says which parts of a shared link (query parameters) could not be used and what is shown instead. Shown by
 * every page that reads its state from the URL (Analytics, Explore, God's Eye); hidden when there is nothing to say.
 */
@Component({
  selector: 'lx-link-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconButton, IconComponent],
  templateUrl: './link-notice.component.html',
  styleUrl: './link-notice.component.scss',
})
export class LinkNoticeComponent {
  readonly notices = input.required<readonly string[]>();
  readonly dismissed = output<void>();
}
