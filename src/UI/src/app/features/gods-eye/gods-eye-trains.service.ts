import { computed, inject, Injectable, linkedSignal, untracked } from '@angular/core';
import { GodsEyeFollow } from './follow/gods-eye-follow.service';
import { TimetableClock } from './timetable/timetable-clock.service';
import { formatClockTime, parseClockDate, parseClockTime } from './timetable/timetable-clock';
import { GodsEyeLink } from './gods-eye-link.service';

/**
 * The scheduled trains on God's Eye (ADR-0051, wave 16 T): the link sets the shared clock's switch (`trains=1`) and
 * its date and time (`tdate=`, `ttime=`), the page writes them back while the trains are on, and the clock is switched
 * off and reset when the page goes. Scenes never write them.
 */
@Injectable()
export class GodsEyeTrains {
  private readonly timetable = inject(TimetableClock);
  private readonly link = inject(GodsEyeLink);
  private readonly follow = inject(GodsEyeFollow);

  /**
   * The scheduled trains on (`trains=1`): the link sets the clock's switch; the echo of this page's write keeps the
   * switch as it is. Every change notifies, so a link from outside always reaches the switch.
   */
  private readonly trainsAsked = linkedSignal({
    source: () => ({ link: { trains: this.link.query.trains() }, deps: null }),
    computation: this.link.writes.follow<
      { trains: string | undefined },
      null,
      { readonly on: boolean; readonly fromOutside: boolean }
    >(
      ({ trains }) => ({ on: trains === '1', fromOutside: true }),
      () => ({ on: untracked(() => this.timetable.enabled()), fromOutside: false }),
    ),
    equal: () => false,
  });
  /**
   * The clock's date and time (`tdate=`, `ttime=`): the link sets what the reader chose; the echo of this page's own
   * write keeps the clock as it is. Absent or invalid = today / now.
   */
  private readonly clockAsked = linkedSignal({
    source: () => ({
      link: { tdate: this.link.query.tdate(), ttime: this.link.query.ttime() },
      deps: null,
    }),
    computation: this.link.writes.follow<
      { tdate: string | undefined; ttime: string | undefined },
      null,
      { date: string | null; seconds: number | null }
    >(
      ({ tdate, ttime }) => ({ date: parseClockDate(tdate), seconds: parseClockTime(ttime) }),
      () =>
        untracked(() => ({
          date: this.timetable.chosenDate(),
          seconds: this.timetable.chosenSeconds(),
        })),
    ),
    equal: () => false,
  });
  private readonly trainsOn = computed(
    () => this.timetable.enabled() && this.timetable.available(),
  );

  /** The trains on the map: points and dashed segments, updated by `setData` while the clock is scrubbed. */
  readonly layers = this.timetable.layers;

  /** The trains' part of the page's link: `trains`, and the clock the reader chose while they are on. */
  params(): { trains: string | null; tdate: string | null; ttime: string | null } {
    // While the clock plays (wave B) the link keeps the time it had: it is written once, when the clock pauses.
    const read = () => ({
      date: this.timetable.chosenDate(),
      seconds: this.timetable.chosenSeconds(),
    });
    const clock = this.timetable.playing() ? untracked(read) : read();
    return {
      // Whether the scheduled trains are on, never the clock's date and time (ADR-0051).
      trains: this.timetable.enabled() && this.timetable.available() ? '1' : null,
      // The clock the reader chose, only while the trains are on; scenes never write these.
      tdate: this.trainsOn() ? clock.date : null,
      ttime: this.trainsOn() && clock.seconds !== null ? formatClockTime(clock.seconds) : null,
    };
  }

  /** The clock's switch follows the link (`trains=1`; run in an effect). */
  followSwitch(): void {
    const { on, fromOutside } = this.trainsAsked();
    untracked(() => {
      // A link that asks for the trains while they are lent (a card's train, a whole day): they stay on after it.
      if (on && fromOutside) {
        this.follow.keepTrains();
      }
      if (this.timetable.enabled() !== on) {
        this.timetable.setEnabled(on);
      }
    });
  }

  /** The clock's date and time follow the link (`tdate=`, `ttime=`; run in an effect). */
  followClock(): void {
    const { date, seconds } = this.clockAsked();
    untracked(() => {
      if (this.timetable.chosenDate() !== date) {
        this.timetable.chosenDate.set(date);
      }
      if (this.timetable.chosenSeconds() !== seconds) {
        this.timetable.chosenSeconds.set(seconds);
      }
    });
  }

  /** The page goes: the shared clock is switched off and back to now. */
  switchOff(): void {
    this.timetable.setEnabled(false);
    this.timetable.resetToNow();
  }
}
