import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SourceInfo } from '../../../interfaces/catalog';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';

/** Required attribution lines for the data currently displayed (licence obligations). */
@Component({
  selector: 'lx-source-attribution',
  imports: [NewTabLinkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './source-attribution.component.html',
  styleUrl: './source-attribution.component.scss',
})
export class SourceAttributionComponent {
  readonly sources = input.required<readonly SourceInfo[]>();
}
