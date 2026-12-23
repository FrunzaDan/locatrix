import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatUtcDate } from '../../../core/i18n/format';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { SourceAttributionComponent } from '../../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeStation } from './gods-eye-station.service';
import { StationBoardComponent } from './station-board/station-board.component';
import { StationDayComponent } from './station-day/station-day.component';
import { GodsEyeTripEntryComponent } from '../trip/gods-eye-trip-entry.component';
import { StationReachComponent } from './station-reach/station-reach.component';

/**
 * What the published timetable says of the railway station selected on the map (ADR-0113, ADR-0115): its first and last
 * train of the day, a trip from or to it, its next trains, and the stations reached from it. Part of the station's card;
 * nothing for any other feature.
 */
@Component({
  selector: 'lx-gods-eye-station',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    SourceAttributionComponent,
    GodsEyeTripEntryComponent,
    StationBoardComponent,
    StationDayComponent,
    StationReachComponent,
    ViewStateComponent,
  ],
  template: `
    @if (state.selected()) {
      @if (state.station()) {
        <section aria-labelledby="station-day-title">
          <h3 id="station-day-title">
            <lx-icon class="lx-head-icon" name="schedule" />
            {{ dayTitle() }}
          </h3>
          <lx-station-day />
        </section>
        <lx-gods-eye-trip-entry [station]="state.code()" />
      }
      <section aria-labelledby="station-board-title">
        <h3 id="station-board-title" tabindex="-1">
          <lx-icon class="lx-head-icon" name="train" />
          <ng-container i18n="Heading of a railway station's next trains@@station.board.heading"
            >Next scheduled trains</ng-container
          >
        </h3>
        @if (clock.failed()) {
          <lx-view-state
            kind="error"
            message="The timetable could not be loaded."
            i18n-message="The timetable file failed to load@@timetable.panel.failed"
          />
        } @else if (!clock.timetable() || state.code() === null) {
          <lx-view-state
            kind="loading"
            message="Loading the timetable…"
            i18n-message="Shown while the timetable file loads@@timetable.panel.loading"
          />
        } @else if (state.station()) {
          <lx-station-board />
        } @else {
          <p
            class="lx-muted"
            data-testid="station-unknown"
            i18n="A station of the map that the timetable does not have@@station.board.unknown"
          >
            This station is not in the timetable.
          </p>
        }
      </section>
      @if (state.station()) {
        <section aria-labelledby="station-reach-title">
          <h3 id="station-reach-title">
            <lx-icon class="lx-head-icon" name="hub" />
            <ng-container i18n="Heading of the stations reached by train@@station.reach.heading"
              >Where trains take you</ng-container
            >
          </h3>
          <lx-station-reach />
          <lx-source-attribution class="lx-muted" [sources]="clock.sources()" />
        </section>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    :host:empty {
      display: none;
    }
    section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    h3 {
      margin: 0;
      font-size: var(--lx-fs-base);
      outline-offset: 2px;
      border-radius: var(--lx-radius-sm);
    }
    p {
      margin: 0;
      font-size: var(--lx-fs-sm);
    }
  `,
})
export class GodsEyeStationComponent {
  protected readonly state = inject(GodsEyeStation);
  protected readonly clock = inject(TimetableClock);
  protected readonly dayTitle = computed(
    () =>
      $localize`:Heading of a railway station's first and last trains; a date@@stationDay.day.heading:Trains on ${formatUtcDate(this.state.dayDate() ?? '')}:date:`,
  );
}
