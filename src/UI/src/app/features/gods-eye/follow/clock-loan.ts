import { computed, effect, inject, signal, untracked } from '@angular/core';
import { TimetableClock } from '../timetable/timetable-clock.service';
import { GodsEyeTransit } from '../transit/gods-eye-transit.service';

/** The clock as the reader set it; null for today and now. */
export interface AskedClock {
  readonly date: string | null;
  readonly seconds: number | null;
}

/** Who moves the clock for a while: a card that follows one of its vehicles, or "Play the whole day". */
export type Borrower = 'card' | 'day';

/** What a borrower changed, as it was before. */
interface Lent {
  readonly by: Borrower;
  /** Null once the reader has set the clock themselves. */
  readonly clock: (AskedClock & { readonly speed: number }) | null;
  /** The layer was off and was switched on for it. */
  readonly trains: boolean;
  readonly transit: boolean;
}

/** The longest step (schedule seconds) the running clock takes at once, at least; a longer one is the reader's. */
const LONGEST_STEP = 600;

/**
 * The scheduled clock and the switches of the trains and the transit, lent to one borrower at a time and put back as
 * they were when it is done, unless the reader has changed them meanwhile. A borrower that takes over from another
 * hands back what the first one found. Made in an injection context.
 */
export class ClockLoan {
  private readonly clock = inject(TimetableClock);
  private readonly transit = inject(GodsEyeTransit);

  private readonly lent = signal<Lent | null>(null);
  /** Who has it now. */
  readonly by = computed<Borrower | null>(() => this.lent()?.by ?? null);
  /** The clock as it goes back; null when it is not lent, or once the reader has moved it. */
  readonly asked = computed<AskedClock | null>(() => this.lent()?.clock ?? null);
  /** The trains are on the map only for the borrower. */
  readonly trains = computed(() => this.lent()?.trains ?? false);
  /** Where the clock was when last looked at, and how fast it ran: tells its own steps from the reader's. */
  private seen: AskedClock & { readonly speed: number } = { date: null, seconds: null, speed: 0 };

  constructor() {
    effect(() => {
      this.clock.chosenDate();
      this.clock.chosenSeconds();
      this.clock.speed();
      untracked(() => this.watch());
    });
  }

  /** `prepare` switches layers on and moves the clock for the borrower. */
  take(by: Borrower, prepare: () => void): void {
    this.watch();
    const [trains, transit] = untracked(() => [this.clock.enabled(), this.transit.enabled()]);
    const clock = this.now();
    prepare();
    this.seen = this.now();
    // A clock that ran before and was left alone is not the borrower's to put back.
    const moved = !sameClock(clock, this.seen) || clock.speed === 0;
    this.lent.update((lent) =>
      lent
        ? { ...lent, by }
        : {
            by,
            clock: moved ? clock : null,
            trains: !trains && this.clock.enabled(),
            transit: !transit && this.transit.enabled(),
          },
    );
  }

  /** The reader switched the trains themselves: they are not switched off at the end. */
  keepTrains(): void {
    this.lent.update((lent) => lent && { ...lent, trains: false });
  }

  /** The borrower is done; nothing happens when another has taken over. */
  giveBack(by: Borrower): void {
    this.watch();
    const lent = untracked(this.lent);
    if (lent?.by !== by) {
      return;
    }
    this.lent.set(null);
    if (lent.trains && untracked(this.clock.enabled)) {
      this.clock.setEnabled(false);
    }
    if (lent.transit && untracked(this.transit.enabled)) {
      this.transit.setEnabled(false);
    }
    if (lent.clock) {
      const { date, seconds, speed } = lent.clock;
      this.clock.pause();
      this.clock.chosenDate.set(date);
      this.clock.chosenSeconds.set(seconds);
      if (speed > 0) {
        this.clock.play(speed);
      }
    }
  }

  /** A lent clock that moved otherwise than by running was set by the reader: it is theirs from then on. */
  private watch(): void {
    const now = this.now();
    const speed = Math.max(now.speed, this.seen.speed);
    const ran = speed > 0 && isStep(this.seen, now, Math.max(LONGEST_STEP, 2 * speed));
    if (untracked(this.asked) && !sameClock(this.seen, now) && !ran) {
      this.lent.update((lent) => lent && { ...lent, clock: null });
    }
    this.seen = now;
  }

  private now(): AskedClock & { readonly speed: number } {
    return untracked(() => ({
      date: this.clock.chosenDate(),
      seconds: this.clock.chosenSeconds(),
      speed: this.clock.speed(),
    }));
  }
}

function sameClock(a: AskedClock, b: AskedClock): boolean {
  return a.date === b.date && a.seconds === b.seconds;
}

/** Whether the running clock can have gone from one time to the other: a little ahead, or from "now" to its own time. */
function isStep(from: AskedClock, to: AskedClock, longest: number): boolean {
  if (to.date === null || to.seconds === null) {
    return false;
  }
  if (from.date === null || from.seconds === null) {
    return true;
  }
  const days = (Date.parse(to.date) - Date.parse(from.date)) / 1000;
  const step = days + to.seconds - from.seconds;
  return step >= 0 && step <= longest;
}
