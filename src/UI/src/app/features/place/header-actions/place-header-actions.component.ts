import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { ContentStore } from '../../../core/stores/content-store.service';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { CopyLinkComponent } from '../../../shared/ui/copy-link/copy-link.component';
import { PinPlaceComponent } from '../../../shared/ui/pin-place/pin-place.component';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { SharePlaceComponent } from '../../../shared/share/share-place.component';
import { comparePlacesLink } from '../../../shared/url/app-links';
import { SheetPrint } from '../sheet/sheet-print.service';

/** The place page header's buttons: the place on God's Eye and Explore, beside others, copy the link, pin it, share it, print a summary. */
@Component({
  selector: 'lx-place-header-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  hostDirectives: [ScrollHintDirective],
  imports: [
    CopyLinkComponent,
    IconComponent,
    MatButton,
    PinPlaceComponent,
    RouterLink,
    SharePlaceComponent,
  ],
  templateUrl: './place-header-actions.component.html',
  styles: `
    :host {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }
    /* A phone: one row that scrolls sideways, not four of them over the page. */
    @media (max-width: 600px) {
      :host {
        flex-wrap: nowrap;
        max-width: calc(100vw - 32px);
        overflow-x: auto;
        scrollbar-width: none;
        > * {
          flex: none;
        }
      }
    }
    /* Touch: every button is 44 px tall, those of the child components too. */
    @media (pointer: coarse) {
      :host {
        --mat-button-filled-container-height: 44px;
        --mat-button-outlined-container-height: 44px;
      }
    }
  `,
})
export class PlaceHeaderActionsComponent {
  readonly placeId = input.required<string>();
  /** God's Eye with the place selected, when the map draws its level. */
  readonly mapQuery = input<Readonly<Record<string, string | undefined>>>({});
  /** Explore with the place selected on an indicator it has. */
  readonly exploreQuery = input<Record<string, string>>({});

  protected readonly compare = computed(() => comparePlacesLink([this.placeId()]));
  protected readonly print = inject(SheetPrint);
  private readonly content = inject(ContentStore);
  /** The country says what the page holds (ADR-0104); without its view the open tab is all there is to print. */
  protected readonly hasSheet = computed(() => !!this.content.view('one-page'));
}
