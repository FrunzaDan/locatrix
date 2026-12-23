import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { formatUtcDate } from '../../../../core/i18n/format';
import { CallKind, DatedCall, nextCalls } from '../../../../shared/timetable/station-calls';
import { stationIndex } from '../../../../shared/timetable/timetable-days';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { formatClockTime, parseClockDate, parseClockTime } from '../../timetable/timetable-clock';
import { TimetableClock } from '../../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../../transit/gods-eye-transit.service';
import { GodsEyeStation } from '../gods-eye-station.service';
import { TrainCallsComponent } from '../train-calls/train-calls.component';

/** Trains listed at first, and added by each "Show more trains". */
const STEP = 6;

/** The selected station's next scheduled departures or arrivals at the clock's date and time; a row follows its train. */
@Component({
  selector: 'lx-station-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatButtonToggleModule, TrainCallsComponent],
  templateUrl: './station-board.component.html',
  styleUrl: './station-board.component.scss',
})
export class StationBoardComponent {
  protected readonly clock = inject(TimetableClock);
  protected readonly state = inject(GodsEyeStation);
  private readonly transit = inject(GodsEyeTransit);
  private readonly panels = inject(GodsEyePanels);

  protected readonly kind = signal<CallKind>('departure');
  protected readonly stations = computed(() => {
    const t = this.clock.timetable();
    return t ? stationIndex(t) : new Map();
  });
  private readonly count = linkedSignal({
    source: () => [this.state.code(), this.kind()],
    computation: () => STEP,
  });
  /** One more than shown, to know whether there are more. */
  private readonly found = computed<DatedCall[]>(() => {
    const t = this.clock.timetable();
    const code = this.state.station()?.code;
    const date = this.clock.date();
    return t && code !== undefined && date
      ? nextCalls(t, new Set([code]), date, this.state.minute(), this.kind(), this.count() + 1)
      : [];
  });
  protected readonly calls = computed(() => this.found().slice(0, this.count()));
  protected readonly more = computed(() => this.found().length > this.count());

  /** The timeline along the bottom sets the clock while it shows it (not on a phone, where this card covers it). */
  protected readonly ownClock = computed(
    () => this.panels.narrow() || !(this.clock.enabled() || this.transit.enabled()),
  );
  protected readonly timeValue = computed(() => {
    const text = formatClockTime(this.state.minute());
    return `${text.slice(0, 2)}:${text.slice(2)}`;
  });
  protected readonly when = computed(
    () =>
      $localize`:Under a railway station's board; the date and time its trains are listed from@@station.board.when:Scheduled from ${this.timeValue()}:time: on ${formatUtcDate(this.clock.date() ?? '')}:date:, not live.`,
  );

  protected showMore(): void {
    this.count.update((n) => n + STEP);
  }

  /** A half-typed date or one outside the timetable is not taken. */
  protected onDate(value: string): void {
    const t = this.clock.timetable();
    const date = parseClockDate(value);
    if (t && date && t.validFrom <= date && date <= t.validTo) {
      this.clock.chosenDate.set(date);
    }
  }

  protected onTime(value: string): void {
    const seconds = parseClockTime(value.replace(':', ''));
    if (seconds !== null) {
      this.clock.pause();
      this.clock.chosenSeconds.set(seconds);
    }
  }
}
