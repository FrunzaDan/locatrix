import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { IconComponent } from '../../../../shared/ui/icon/icon.component';
import { TimetableClock } from '../timetable-clock.service';
import { dayLabel, GodsEyeTrainDay } from './gods-eye-train-day.service';

/**
 * The controls of "Play the whole day" (ADR-0137) in the timeline's scheduled clock: the button that starts it, then the
 * trains under way, "Stop", and under reduced motion the steps by the hour. The clock's own time, play and speeds and
 * "Scheduled, not live" stand beside them.
 */
@Component({
  selector: 'lx-gods-eye-train-day',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButton, MatIconButton, IconComponent],
  template: `
    @if (day.active()) {
      @if (day.byHour()) {
        <button
          matIconButton
          type="button"
          [disabled]="day.atFirstHour()"
          disabledInteractive
          (click)="step(false)"
          aria-label="An hour earlier"
          i18n-aria-label="
            Button that takes the scheduled trains one hour back in the day@@timetable.day.earlier"
          data-testid="train-day-previous"
        >
          <lx-icon name="skip_previous" />
        </button>
        <button
          matIconButton
          type="button"
          [disabled]="day.atLastHour()"
          disabledInteractive
          (click)="step(true)"
          aria-label="An hour later"
          i18n-aria-label="
            Button that takes the scheduled trains one hour on in the day@@timetable.day.later"
          data-testid="train-day-next"
        >
          <lx-icon name="skip_next" />
        </button>
      }
      <span class="count lx-num" data-testid="train-day-count">{{ day.countText() }}</span>
      <button matButton type="button" (click)="day.stop()" data-testid="train-day-stop">
        <lx-icon name="close" matButtonIcon />
        <ng-container
          i18n="
            Button that ends the whole day of trains; the clock and the trains go back to how they
            were@@timetable.day.stop"
          >Stop the day</ng-container
        >
      </button>
      <span class="lx-visually-hidden" role="status">{{ said() }}</span>
    } @else {
      <button matButton type="button" (click)="day.start()" data-testid="train-day-start">
        <lx-icon name="train" matButtonIcon />{{ label() }}
      </button>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class GodsEyeTrainDayComponent {
  protected readonly day = inject(GodsEyeTrainDay);
  private readonly clock = inject(TimetableClock);

  protected readonly label = computed(() => dayLabel(this.clock.stepped()));
  /** What a step showed; the playing clock is not read out. */
  protected readonly said = signal('');

  protected step(later: boolean): void {
    this.day.stepHour(later);
    this.said.set(`${this.clock.timeText()}. ${this.day.countText()}`);
  }
}
