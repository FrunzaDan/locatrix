import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SourceInfo } from '../../../interfaces/catalog';
import { sourceLink } from '../../url/app-links';
import { NewTabLinkComponent } from '../new-tab-link/new-tab-link.component';
import { SourceLogoComponent } from '../source-logo/source-logo.component';

/** Required attribution lines for the data currently displayed (licence obligations), each after its publisher's icon. */
@Component({
  selector: 'lx-source-attribution',
  imports: [RouterLink, NewTabLinkComponent, SourceLogoComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './source-attribution.component.html',
  styleUrl: './source-attribution.component.scss',
})
export class SourceAttributionComponent {
  readonly sources = input.required<readonly SourceInfo[]>();
  /** The credit opens the source's entry on About, where no `lx-source-chip` beside it names the source (ADR-0124). */
  readonly linked = input(false);

  protected readonly linkOf = sourceLink;
}
