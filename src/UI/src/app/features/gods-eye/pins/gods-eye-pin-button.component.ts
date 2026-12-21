import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GodsEyePins, PinRef } from './gods-eye-pins.service';
import { PIN_LIMIT } from './pins';

/**
 * "Pin to watch list" on a place's dossier or a feature's card (wave C, ADR-0075): a toggle button (`aria-pressed`,
 * a fixed name). At the limit of pins a place or feature not yet pinned cannot be added: the button is disabled and
 * says why under it; a pinned one can always be unpinned.
 */
@Component({
  selector: 'lx-gods-eye-pin-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, IconComponent],
  template: `
    <button
      [matButton]="pinned() ? 'filled' : 'outlined'"
      type="button"
      class="pin-button"
      data-testid="pin-button"
      [attr.aria-pressed]="pinned()"
      [disabled]="!pins.canPin(pin())"
      [attr.aria-describedby]="blocked() ? 'pin-full' : null"
      (click)="pins.toggle(pin())"
    >
      <lx-icon name="pin_drop" matButtonIcon />
      <ng-container
        i18n="Toggle button on a place or feature: pin it to the watch list@@pins.button.label"
        >Pin to watch list</ng-container
      >
    </button>
    @if (blocked()) {
      <p id="pin-full" class="full lx-muted" data-testid="pin-full">
        <ng-container
          i18n="Under the pin button when the watch list is full; n is the limit@@pins.button.full"
          >The watch list is full ({{ limit }} pins). Unpin one to add this.</ng-container
        >
      </p>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 8px;
    }
    .full {
      margin: 4px 0 0;
      font-size: var(--lx-fs-sm);
    }
  `,
})
export class GodsEyePinButtonComponent {
  protected readonly pins = inject(GodsEyePins);
  readonly pin = input.required<PinRef>();
  protected readonly limit = PIN_LIMIT;
  protected readonly pinned = computed(() => this.pins.has(this.pin()));
  protected readonly blocked = computed(() => !this.pinned() && this.pins.full());
}
