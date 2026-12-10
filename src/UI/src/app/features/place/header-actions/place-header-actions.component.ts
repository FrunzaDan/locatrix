import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { CopyLinkComponent } from '../../../shared/ui/copy-link/copy-link.component';
import { PinPlaceComponent } from '../../../shared/ui/pin-place/pin-place.component';
import { SharePlaceComponent } from '../../../shared/share/share-place.component';

/** The place page header's buttons: the place on God's Eye and Explore, copy the link, pin it, share it. */
@Component({
  selector: 'lx-place-header-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CopyLinkComponent,
    IconComponent,
    MatButton,
    PinPlaceComponent,
    RouterLink,
    SharePlaceComponent,
  ],
  templateUrl: './place-header-actions.component.html',
  styles: ':host { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }',
})
export class PlaceHeaderActionsComponent {
  readonly placeId = input.required<string>();
  /** God's Eye with the place selected, when the map draws its level. */
  readonly mapQuery = input<Readonly<Record<string, string | undefined>>>({});
  /** Explore with the place selected on an indicator it has. */
  readonly exploreQuery = input<Record<string, string>>({});
}
