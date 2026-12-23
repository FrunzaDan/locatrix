import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { formatUtcDate } from '../../../../core/i18n/format';
import type { TimetableStation } from '../../../../interfaces/timetable';
import { CallKind, DatedCall, stopsAfter } from '../../../../shared/timetable/station-calls';
import { clockText } from '../../../../shared/timetable/timetable-days';
import { trainId } from '../../timetable/timetable-map';
import { trainLabel } from '../station-map';

/** The stops named under a train. */
const NEXT_STOPS = 3;

/**
 * Scheduled trains at one station or more, as rows: time, train, where to (a departure) or from (an arrival), operator
 * and the next stops. With `choosable` each row is a button: the page follows that train.
 */
@Component({
  selector: 'lx-train-calls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      @for (row of rows(); track row.key) {
        <li>
          @if (choosable()) {
            <button type="button" (click)="chosen.emit(row.call)">
              <span class="time">{{ row.time }}</span>&ngsp;
              <span class="what">
                <span>{{ row.title }}</span>&ngsp;
                <span class="lx-muted">{{ row.detail }}</span>
              </span>
            </button>
          } @else {
            <span class="row">
              <span class="time">{{ row.time }}</span>&ngsp;
              <span class="what">
                <span>{{ row.title }}</span>&ngsp;
                <span class="lx-muted">{{ row.detail }}</span>
              </span>
            </span>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './train-calls.component.scss',
})
export class TrainCallsComponent {
  readonly calls = input.required<readonly DatedCall[]>();
  readonly kind = input<CallKind>('departure');
  /** The day asked for: a call on another day says its date. */
  readonly date = input.required<string>();
  readonly stations = input.required<ReadonlyMap<string, TimetableStation>>();
  /** Calls at more than one station: each row names its own. */
  readonly nameStation = input(false);
  readonly choosable = input(false);
  readonly chosen = output<DatedCall>();

  protected readonly rows = computed(() =>
    this.calls().map((call) => ({
      key: `${trainId(call.train, call.serviceDate)}|${call.stop}`,
      call,
      time: clockText(call.time),
      title: this.title(call),
      detail: [
        ...(call.date === this.date() ? [] : [formatUtcDate(call.date)]),
        ...(this.nameStation() ? [call.station.name] : []),
        call.train.operator,
        this.next(call),
      ]
        .filter((text) => text !== '')
        .join(' · '),
    })),
  );

  private title(call: DatedCall): string {
    const train = trainLabel(call.train);
    return this.kind() === 'departure'
      ? `${train} → ${call.destination.name}`
      : $localize`:A scheduled arrival; train is its name (IR 1644), station its first stop@@station.calls.from:${train}:train: from ${call.origin.name}:station:`;
  }

  /** The next stops; none for a departure whose next stop is the last, as the title names it. */
  private next(call: DatedCall): string {
    const after = stopsAfter(call);
    if (after.length === 0) {
      return $localize`:Under a scheduled arrival, when this is the train's last stop@@station.calls.ends:ends here`;
    }
    if (after.length === 1 && this.kind() === 'departure') {
      return '';
    }
    const names = after
      .slice(0, NEXT_STOPS)
      .map((s) => this.stations().get(s.station)?.name)
      .filter((name) => name !== undefined)
      .join(', ');
    return after.length > NEXT_STOPS
      ? $localize`:Under a scheduled train; stops are its next stops, separated by commas, and it has more@@station.calls.nextMore:next stops: ${names}:stops:, …`
      : $localize`:Under a scheduled train; stops are its remaining stops, separated by commas@@station.calls.next:next stops: ${names}:stops:`;
  }
}
