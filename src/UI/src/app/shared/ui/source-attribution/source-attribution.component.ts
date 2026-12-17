import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SourceInfo } from '../../../interfaces/catalog';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';
import { SourceLogoComponent } from '../source-logo/source-logo.component';

/** Required attribution lines for the data currently displayed (licence obligations), each after its publisher's icon. */
@Component({
  selector: 'lx-source-attribution',
  imports: [NewTabLinkComponent, SourceLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './source-attribution.component.html',
  styleUrl: './source-attribution.component.scss',
})
export class SourceAttributionComponent {
  readonly sources = input.required<readonly SourceInfo[]>();
}
