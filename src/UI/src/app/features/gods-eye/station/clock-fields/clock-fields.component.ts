import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatClockTime, parseClockDate, parseClockTime } from '../../timetable/timetable-clock';
import { TimetableClock } from '../../timetable/timetable-clock.service';

/** The date and time of the page's one clock as two fields, for a card that lists trains (its timetable is loaded). */
@Component({
  selector: 'lx-clock-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (clock.timetable(); as t) {
      <label>
        <span
          class="lx-muted"
          i18n="Label of the date of the scheduled trains@@timetable.panel.date"
          >Date</span
        >
        <input
          #date
          type="date"
          data-testid="station-date"
          [min]="t.validFrom"
          [max]="t.validTo"
          [value]="clock.date()"
          (change)="onDate(date.value)"
          (blur)="date.value = clock.date() ?? ''"
        />
      </label>
      <label>
        <span
          class="lx-muted"
          i18n="Label of the time a station's trains are listed from@@station.board.time"
          >Time</span
        >
        <input
          #time
          type="time"
          data-testid="station-time"
          [value]="timeValue()"
          (change)="onTime(time.value)"
          (blur)="time.value = timeValue()"
        />
      </label>
    }
  `,
  styleUrl: './clock-fields.component.scss',
})
export class ClockFieldsComponent {
  protected readonly clock = inject(TimetableClock);
  protected readonly timeValue = computed(() => {
    const text = formatClockTime(this.clock.seconds());
    return `${text.slice(0, 2)}:${text.slice(2)}`;
  });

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
