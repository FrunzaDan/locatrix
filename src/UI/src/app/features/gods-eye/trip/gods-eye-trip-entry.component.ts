import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTrip } from './gods-eye-trip.service';

/** Opens the trip planner (ADR-0115): in the layer panel, and on a station's card with that station filled in. */
@Component({
  selector: 'lx-gods-eye-trip-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  template: `
    @if (station(); as code) {
      <button
        matButton="outlined"
        type="button"
        data-testid="trip-from-here"
        (click)="trip.plan({ from: code })"
      >
        <lx-icon name="alt_route" matButtonIcon />
        <ng-container
          i18n="
            Button on a railway station's card: plans a trip that starts there@@trainTrip.entry.from"
          >Trip from here</ng-container
        >
      </button>
      <button
        matButton="outlined"
        type="button"
        data-testid="trip-to-here"
        (click)="trip.plan({ to: code })"
      >
        <ng-container
          i18n="
            Button on a railway station's card: plans a trip that ends there@@trainTrip.entry.to"
          >Trip to here</ng-container
        >
      </button>
    } @else if (clock.available()) {
      <button matButton="outlined" type="button" data-testid="trip-entry" (click)="trip.plan()">
        <lx-icon name="alt_route" matButtonIcon />
        <ng-container
          i18n="
            Button in the layer panel, under the scheduled trains: opens the trip
            planner@@trainTrip.entry.plan"
          >Plan a trip by train</ng-container
        >
      </button>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 4px 0;
    }
    :host:empty {
      display: none;
    }
  `,
})
export class GodsEyeTripEntryComponent {
  /** The station of the card it stands on, by its code; none in the layer panel. */
  readonly station = input<string | null>(null);

  protected readonly trip = inject(GodsEyeTrip);
  protected readonly clock = inject(TimetableClock);
}
