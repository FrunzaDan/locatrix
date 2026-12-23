import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { IconGalleryComponent } from './icon-gallery.component';

/** The section's id: a link to `/admin#icons` opens it. */
const SECTION = 'icons';

/** Data operations, "Icons, markers and legends": closed until asked for; the gallery's code loads when it opens. */
@Component({
  selector: 'lx-icon-gallery-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, IconGalleryComponent, MatButton, ViewStateComponent],
  template: `
    <section class="lx-card" [id]="id" aria-labelledby="icons-heading">
      <h2 id="icons-heading">
        <lx-icon class="lx-head-icon" name="category" /><ng-container
          i18n="Heading of the icon gallery in Data operations@@iconGallery.section.heading"
          >Icons, markers and legends</ng-container
        >
      </h2>
      <p
        class="lx-card-subtitle"
        i18n="Under the icon gallery's heading@@iconGallery.section.intro"
      >
        What the maps and lists draw, in light and dark, and why each thing has its icon. Look here
        after adding an icon or a map layer.
      </p>
      <button
        matButton="outlined"
        type="button"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? 'icon-gallery' : null"
        (click)="open.set(!open())"
      >
        <lx-icon name="expand_more" class="lx-chevron" matButtonIcon />
        @if (open()) {
          <ng-container i18n="Button that closes the icon gallery@@iconGallery.section.close"
            >Hide the gallery</ng-container
          >
        } @else {
          <ng-container i18n="Button that opens the icon gallery@@iconGallery.section.open"
            >Show the gallery</ng-container
          >
        }
      </button>
      @if (open()) {
        <div id="icon-gallery">
          @defer (on immediate) {
            <lx-icon-gallery />
          } @loading {
            <lx-view-state
              kind="loading"
              message="Loading the gallery…"
              i18n-message="While the icon gallery's code loads@@iconGallery.section.loading"
            />
          } @error {
            <lx-view-state
              kind="error"
              message="The gallery could not be loaded. Reload the page to try again."
              i18n-message="The icon gallery's code failed to load@@iconGallery.section.error"
            />
          }
        </div>
      }
    </section>
  `,
})
export class IconGallerySectionComponent {
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment);
  protected readonly id = SECTION;
  protected readonly open = linkedSignal(() => this.fragment() === SECTION);
}
