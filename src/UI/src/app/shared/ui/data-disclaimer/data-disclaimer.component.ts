import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { IconComponent } from '../icon/icon.component';
import { dataDisclaimer } from '../../../core/data/download-credits';

/**
 * States that the app is not affiliated with the data publishers and that data are provided as is
 * (open-licence duties: OGL-ROU-1.0 C2/E, CC BY 4.0 2(a)(6) and 5; Documentation/Research/06).
 * `compact` gives the one-line form for the navigation footer; `aboutLink` (default on) links to the about and
 * methodology page, which turns it off for itself. Downloads carry the same full text (`dataDisclaimer`).
 */
@Component({
  selector: 'lx-data-disclaimer',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './data-disclaimer.component.html',
  styleUrl: './data-disclaimer.component.scss',
})
export class DataDisclaimerComponent {
  readonly compact = input(false);
  readonly aboutLink = input(true);
  protected readonly text = dataDisclaimer(inject(APP_CONFIG).appName);
}
