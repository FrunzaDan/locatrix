import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { TrainRide } from '../../../../shared/timetable/connection-scan';
import { clockText } from '../../../../shared/timetable/timetable-days';
import { durationText, shownSeconds, trainLabel } from '../../station/station-map';

/** The trains of a way, one after the other, with each change between them; choosing a train follows it. */
@Component({
  selector: 'lx-trip-rides',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol>
      @for (r of rows(); track $index) {
        @if (r.change) {
          <li class="lx-muted change">{{ r.change }}</li>
        }
        <li>
          <button type="button" (click)="chosen.emit(r.ride)">
            <span
              ><b class="lx-num">{{ r.departs }}</b> {{ r.ride.from.name }} →
              <b class="lx-num">{{ r.arrives }}</b> {{ r.ride.to.name }}</span
            >&ngsp;
            <span class="lx-muted">{{ r.train }} · {{ r.ride.train.operator }}</span>
          </button>
        </li>
      }
    </ol>
  `,
  styleUrl: './trip-rides.component.scss',
})
export class TripRidesComponent {
  readonly rides = input.required<readonly TrainRide[]>();
  readonly chosen = output<TrainRide>();

  protected readonly rows = computed(() =>
    this.rides().map((ride, i, rides) => ({
      ride,
      departs: clockText(ride.departs),
      arrives: clockText(ride.arrives),
      train: trainLabel(ride.train),
      change: i > 0 ? this.changeText(rides[i - 1], ride) : null,
    })),
  );

  private changeText(before: TrainRide, next: TrainRide): string {
    return $localize`:Between two trains of a way; wait is a duration such as 12 min@@station.reach.change:Change at ${next.from.name}:station:, ${durationText(shownSeconds(before.arrives, next.departs))}:wait: between trains`;
  }
}
