import { signal } from '@angular/core';
import { prefersReducedMotion } from '../../../shared/charts/chart-theme';

/** Milliseconds each period of the play stays. */
const PLAY_STEP_MS = 900;

/** The rank chart's play: the periods appear one at a time, at real periods only. */
export class RankPlayback {
  /** Periods shown from the first while a play runs or has run; null shows all. */
  readonly at = signal<number | null>(null);
  readonly playing = signal(false);
  readonly reducedMotion = prefersReducedMotion();
  private timer: ReturnType<typeof setInterval> | undefined;

  /** Plays over `total` periods; pauses when running; with reduced motion each press steps once. */
  play(total: number): void {
    if (total < 2) {
      return;
    }
    if (this.reducedMotion) {
      // Step only: each press shows the next period, the one after the last shows all again.
      const at = this.at();
      this.at.set(at === null ? 1 : at >= total ? null : at + 1);
      return;
    }
    if (this.playing()) {
      this.pause();
      return;
    }
    const at = this.at();
    this.at.set(at === null || at >= total ? 1 : at);
    this.playing.set(true);
    this.timer = setInterval(() => {
      const next = (this.at() ?? 0) + 1;
      if (next >= total) {
        this.at.set(total);
        this.pause();
      } else {
        this.at.set(next);
      }
    }, PLAY_STEP_MS);
  }

  pause(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.playing.set(false);
  }

  /** Stops the play and shows every period again. */
  showAll(): void {
    this.pause();
    this.at.set(null);
  }
}
