import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  computed,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
} from '@angular/core';
import { formatNumber } from '../../../../core/i18n/format';
import { GodsEyeFollow } from '../../follow/gods-eye-follow.service';
import { GodsEyeCamera } from '../../gods-eye-camera.service';
import { GodsEyeCards } from '../../gods-eye-cards.service';
import { GodsEyeOverlays } from '../../gods-eye-overlays.service';
import { GodsEyePanels } from '../../gods-eye-panels.service';
import { GodsEyePlace } from '../../gods-eye-place.service';
import { CLOCK_SPEEDS } from '../../timeline/timeline';
import { DAY_END, TimetableClock } from '../timetable-clock.service';

/** Schedule seconds per real second: 24 hours in a little over a minute and a half. */
export const DAY_SPEED = 900;
const HOUR = 3600;
/** The last hour the steps go to. */
const LAST_HOUR = 23 * HOUR;

/** What takes the focus when the button pressed goes: the controls of the day, or what starts it again, or the map. */
const DAY_CONTROLS = '[data-testid="timeline-clock-play"], [data-testid="train-day-next"]';
const DAY_START = '[data-testid="train-day-start"]';
const MAP = 'lx-choropleth-map canvas';

/** The button that starts it: it plays, or under reduced motion goes hour by hour. */
export function dayLabel(stepped: boolean): string {
  return stepped
    ? $localize`:Button of the scheduled trains on the map under reduced motion; the day is stepped through one hour at a time@@timetable.day.startSteps:See the whole day by the hour`
    : $localize`:Button of the scheduled trains on the map; it plays the clock through one day of the timetable, 24 hours in about a minute and a half@@timetable.day.start:Play the whole day`;
}

/**
 * "Play the whole day" (ADR-0137): the scheduled trains on, the whole country framed, and the clock run once from 00:00
 * to the end of the date shown. Under reduced motion nothing plays: the reader steps by the hour. Stopping puts the
 * clock and the trains' switch back as they were (`ClockLoan`), unless the reader has set them meanwhile. It never
 * starts by itself, from a link neither.
 */
@Injectable()
export class GodsEyeTrainDay {
  private readonly clock = inject(TimetableClock);
  private readonly loan = inject(GodsEyeFollow).loan;
  private readonly camera = inject(GodsEyeCamera);
  private readonly cards = inject(GodsEyeCards);
  private readonly panels = inject(GodsEyePanels);
  private readonly place = inject(GodsEyePlace);
  private readonly overlays = inject(GodsEyeOverlays);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  /** The day is on: playing, paused or at its end. */
  readonly active = computed(() => this.loan.by() === 'day');
  /** The reader steps by the hour instead of playing. */
  readonly byHour = computed(() => this.active() && this.clock.stepped());
  /** The speed it plays at, also while paused. */
  readonly speed = signal(DAY_SPEED);
  /** The speed the clock starts at when no day is on: the one picked last. */
  readonly clockSpeed = signal(CLOCK_SPEEDS[0]);
  /** The clock's speed while it plays, else the one it would start at. */
  readonly speedShown = computed(() =>
    this.clock.playing() ? this.clock.speed() : this.active() ? this.speed() : this.clockSpeed(),
  );
  /** It starts once the timetable is there. */
  private readonly starting = signal(false);

  readonly count = computed(() => this.clock.trains().length);
  readonly countText = computed(
    () =>
      $localize`:Beside the scheduled clock while a whole day is played; how many trains the timetable has under way then@@timetable.day.count:Trains under way: ${formatNumber(this.count())}:count:`,
  );

  constructor() {
    effect(() => {
      if (!this.active()) {
        untracked(() => this.starting.set(false));
      } else if (this.clock.failed()) {
        // The trains stay on: their panel says that the timetable could not be loaded.
        untracked(() => {
          this.loan.keepTrains();
          this.stop();
        });
      } else if (!this.clock.enabled()) {
        // The reader switched the trains off.
        untracked(() => this.stop());
      } else if (this.starting() && this.clock.timetable()) {
        untracked(() => this.loan.take('day', () => this.begin()));
      }
    });
  }

  start(): void {
    if (!untracked(this.clock.available)) {
      return;
    }
    this.speed.set(DAY_SPEED);
    this.loan.take('day', () => {
      this.clock.pause();
      this.clock.setEnabled(true);
      this.begin();
    });
    this.cards.closeAll();
    if (untracked(this.panels.narrow)) {
      // The panel and a card's sheet cover the map and the clock on a phone.
      this.panels.setPanelOpen(false);
      this.place.selectedId.set(null);
      this.overlays.selectedFeature.set(null);
    }
    this.camera.resetView();
  }

  /** Ends it, playing or not. */
  stop(): void {
    this.starting.set(false);
    this.loan.giveBack('day');
    this.focusIfLost(DAY_START, MAP);
  }

  /** The scheduled clock's play button (on the timeline, on a followed vehicle's card), a day on or not. */
  playPause(): void {
    if (this.byHour()) {
      this.stepHour(true);
    } else if (this.active()) {
      this.togglePlay();
    } else if (this.clock.playing()) {
      this.clock.pause();
    } else {
      this.clock.play(this.clockSpeed());
    }
  }

  /** Pauses, goes on, or at the end of the day plays it again. */
  togglePlay(): void {
    if (this.clock.playing()) {
      this.clock.pause();
    } else if (this.clock.seconds() >= DAY_END) {
      this.loan.take('day', () => this.begin());
    } else {
      this.clock.play(this.speed(), true);
    }
  }

  setSpeed(speed: number): void {
    this.speed.set(speed);
    if (this.clock.playing()) {
      this.clock.play(speed, true);
    }
  }

  /** The full hour before or after the one shown, within the day. */
  stepHour(later: boolean): void {
    const now = this.clock.seconds();
    const hour = later ? Math.floor(now / HOUR) + 1 : Math.ceil(now / HOUR) - 1;
    this.loan.take('day', () => {
      this.clock.pause();
      this.clock.chosenDate.set(this.clock.date());
      this.clock.chosenSeconds.set(Math.max(0, Math.min(LAST_HOUR, hour * HOUR)));
    });
  }

  readonly atFirstHour = computed(() => this.clock.seconds() <= 0);
  readonly atLastHour = computed(() => this.clock.seconds() >= LAST_HOUR);

  /** From 00:00 of the date shown, or as soon as the timetable is loaded. */
  private begin(): void {
    const ready = this.clock.timetable() !== null;
    this.starting.set(!ready);
    if (!ready) {
      return;
    }
    this.clock.chosenDate.set(this.clock.date());
    this.clock.chosenSeconds.set(0);
    if (!this.clock.stepped()) {
      this.clock.play(this.speed(), true);
    }
    this.focusIfLost(DAY_CONTROLS);
  }

  /** The button pressed went with its place: the first of these on the page has the focus; one that is somewhere stays. */
  private focusIfLost(...selectors: readonly string[]): void {
    afterNextRender(
      () => {
        const active = this.document.activeElement;
        if (active && active !== this.document.body) {
          return;
        }
        for (const selector of selectors) {
          const target = this.document.querySelector<HTMLElement>(selector);
          if (target) {
            target.focus({ preventScroll: true });
            return;
          }
        }
      },
      { injector: this.injector },
    );
  }
}
