import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NEW_TAB_NOTE } from '../../utils/attribution';
import { IconComponent } from '../icon/icon.component';

/**
 * A link that opens a new tab and says so (WCAG 3.2.5): `<a lxNewTab [href]="url">Text</a>` adds `target="_blank"`,
 * `rel="noopener"`, a small open_in_new icon for sighted users and "(opens in a new tab)" for screen readers. An
 * attribute selector, like Material's `a[matButton]`, so the page's own link styles still apply to the `<a>`.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- it must stay an <a> (see above)
  selector: 'a[lxNewTab]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  templateUrl: './new-tab-link.component.html',
  styleUrl: './new-tab-link.component.scss',
  host: { target: '_blank', rel: 'noopener' },
})
export class NewTabLinkComponent {
  protected readonly note = NEW_TAB_NOTE;
}
