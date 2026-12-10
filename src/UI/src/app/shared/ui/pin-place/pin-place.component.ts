import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import {
  dataStamp,
  MY_PLACES_LIMIT,
  MyPlacesService,
} from '../../../core/stores/my-places.service';
import { IconName } from '../../../core/config/icons.constants';
import { IconComponent } from '../icon/icon.component';

/**
 * "Pin" / "Pinned": adds the place to My places on the dashboard, or removes it. Pins stay in this browser
 * (`MyPlacesService`). Opening the page of a pinned place records that the reader has seen the data as of now, so the
 * dashboard's "new data" dot counts only later changes. At the cap it says so, in words, in a live region.
 */
@Component({
  selector: 'lx-pin-place',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, IconComponent],
  templateUrl: './pin-place.component.html',
  styleUrl: './pin-place.component.scss',
})
export class PinPlaceComponent {
  /** The place's current id. */
  readonly placeId = input.required<string>();

  private readonly myPlaces = inject(MyPlacesService);
  private readonly catalog = inject(CatalogStore);

  protected readonly pinned = computed(() => this.myPlaces.has(this.placeId()));
  protected readonly full = signal(false);
  protected readonly icon = computed<IconName>(() => (this.pinned() ? 'location_on' : 'pin_drop'));
  protected readonly fullMessage = $localize`:Said when the reader tries to pin a place but My places is full@@myPlaces.pin.full:You can pin up to ${MY_PLACES_LIMIT}:limit: places. Unpin one to add this place.`;
  private readonly stamp = computed(() => dataStamp(this.catalog.catalog()?.generatedAt));

  constructor() {
    effect(() => {
      const stamp = this.stamp();
      if (stamp && this.pinned()) {
        this.myPlaces.markSeen(this.placeId(), stamp);
      }
    });
    // The message belongs to one place's page.
    effect(() => {
      this.placeId();
      this.full.set(false);
    });
  }

  protected toggle(): void {
    const id = this.placeId();
    if (this.pinned()) {
      this.myPlaces.unpin(id);
      this.full.set(false);
      return;
    }
    // Without a catalog stamp yet the place is seen "now": the earliest date a build can have.
    this.full.set(this.myPlaces.pin(id, this.stamp() ?? '0000-00-00') === 'full');
  }
}
