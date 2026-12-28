import { formatNumber } from '../../../core/i18n/format';

/**
 * The timeline bar of God's Eye (wave B, ADR-0074): which kinds of time it shows, which one is open, and the live
 * windows it offers. Pure logic, beside `gods-eye-timeline.component.ts`.
 */

/** The kinds of time on the map: the fill's periods, the scheduled clock, the live window. */
export type TimelineSection = 'period' | 'clock' | 'live';

/** The order the sections are listed in (and the tabs read). */
export const TIMELINE_SECTIONS: readonly TimelineSection[] = ['period', 'clock', 'live'];

/** The clock's play speeds: schedule seconds per real second (×60 is an hour a minute, ×900 fifteen). */
export const CLOCK_SPEEDS: readonly number[] = [60, 300, 900];

/** What is on the map now, for the sections that apply. */
export interface TimelineState {
  /** A fill indicator with its periods (the player itself shows with two or more). */
  readonly periods: boolean;
  /** Scheduled trains or city transit on (the shared clock). */
  readonly clock: boolean;
  /** A live layer on. */
  readonly live: boolean;
}

/** The sections that apply, in order. */
export function applicableSections(state: TimelineState): TimelineSection[] {
  return TIMELINE_SECTIONS.filter((s) =>
    s === 'period' ? state.periods : s === 'clock' ? state.clock : state.live,
  );
}

/**
 * The section open after the sections that apply change: one that has just appeared (the reader switched its layer on;
 * the preferred one first when several appear at once; the fill's period alone never replaces a clock or live section
 * that is open or remembered), else the one open before while it still applies, else the last that applies (the most
 * specific: the live window or the clock a link switched on, before the fill's period). Null when none applies and
 * nothing was open. The result may be a section that does not apply yet; the bar then shows the last that applies.
 *
 * @param applicable the sections that apply now
 * @param before the sections that applied before (null on the first call: nothing counts as new then)
 * @param current the section open before (or remembered for this tab)
 */
export function openSection(
  applicable: readonly TimelineSection[],
  before: readonly TimelineSection[] | null,
  current: TimelineSection | null,
): TimelineSection | null {
  if (applicable.length === 0) {
    return current;
  }
  const added = before === null ? [] : applicable.filter((s) => !before.includes(s));
  if (added.length > 0) {
    if (current && added.includes(current)) {
      return current;
    }
    const switchedOn = added.filter((s) => s !== 'period');
    if (switchedOn.length > 0) {
      return switchedOn[switchedOn.length - 1];
    }
    // Only the fill's period appeared (it comes with every indicator, often after a link's live layer or clock): it
    // does not take the bar from a clock or live window that is open or remembered and may still be loading.
    return current && current !== 'period' ? current : added[added.length - 1];
  }
  return current && applicable.includes(current) ? current : applicable[applicable.length - 1];
}

/** Whether a stored value is a section (sessionStorage may hold anything). */
export function isSection(value: string | null): value is TimelineSection {
  return value === 'period' || value === 'clock' || value === 'live';
}

/**
 * The windows the live section offers: every window of the layers on, in the order they first list them. Fewer than
 * two: no choice to make.
 */
export function liveWindows(
  layers: readonly { readonly windows?: readonly string[] | null }[],
): string[] {
  const windows: string[] = [];
  for (const layer of layers) {
    for (const w of layer.windows ?? []) {
      if (!windows.includes(w)) {
        windows.push(w);
      }
    }
  }
  return windows;
}

/** The speed closest to `speed` among `CLOCK_SPEEDS` (the clock's speed while paused is 0: the first). */
export function speedChoice(speed: number): number {
  return CLOCK_SPEEDS.includes(speed) ? speed : CLOCK_SPEEDS[0];
}

/** "×60". */
export function speedText(speed: number): string {
  return `×${formatNumber(speed)}`;
}

/** What the scheduled clock's play button does, on the timeline and on a followed vehicle's card. */
export function playLabel(playing: boolean, speed: number): string {
  return playing
    ? $localize`:Timeline bar button that pauses the scheduled clock@@timeline.clock.pause:Pause the scheduled clock`
    : $localize`:Timeline bar button that plays the scheduled clock; speed is e.g. ×60@@timeline.clock.play:Play the scheduled clock at ${speedText(speed)}:speed:`;
}
