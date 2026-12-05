/**
 * The state of a live layer (ADR-0050): live → stale → failed, from when its feed last answered, and why polling is
 * paused. Pure, so the chip, the announcement and the tests agree.
 */

/** What the chip says about the data. */
export type LiveState = 'loading' | 'live' | 'stale' | 'failed';

/** Why the app is not polling (the first that holds, in this order). */
export type LivePause = 'saveData' | 'history' | 'hidden' | 'idle';

/** No success for this many refresh periods: stale. */
export const STALE_AFTER_REFRESHES = 3;
/** No success for this many refresh periods and the last attempt failed: failed. */
export const FAILED_AFTER_REFRESHES = 10;
/** Polling stops after this long without the reader touching the page ("Live paused, resume"). */
export const IDLE_PAUSE_MS = 10 * 60_000;

/** When a layer's feed was last asked and last answered (milliseconds since 1970), and whether the last ask failed. */
export interface LiveFetchTimes {
  readonly lastAttempt: number | null;
  readonly lastSuccess: number | null;
  readonly lastFailed: boolean;
}

/**
 * Live while the last good answer is at most 3 refresh periods old; stale after that; failed when the latest attempt
 * failed and there was never a good answer, or the last one is more than 10 refresh periods old. Loading before any
 * answer.
 */
export function liveState(times: LiveFetchTimes, now: number, refreshSeconds: number): LiveState {
  const period = Math.max(refreshSeconds, 1) * 1000;
  if (times.lastSuccess === null) {
    return times.lastFailed ? 'failed' : 'loading';
  }
  const age = now - times.lastSuccess;
  if (age <= STALE_AFTER_REFRESHES * period) {
    return 'live';
  }
  return times.lastFailed && age > FAILED_AFTER_REFRESHES * period ? 'failed' : 'stale';
}

/** Whether a feed is due: never asked, or asked at least one refresh period ago (never faster than the source). */
export function isDue(lastAttempt: number | null, now: number, refreshSeconds: number): boolean {
  return lastAttempt === null || now - lastAttempt >= Math.max(refreshSeconds, 1) * 1000;
}

/** Why polling is paused, or null when it runs. */
export function livePause(conditions: {
  readonly saveData: boolean;
  readonly saveDataStarted: boolean;
  readonly history: boolean;
  readonly hidden: boolean;
  readonly idle: boolean;
}): LivePause | null {
  if (conditions.saveData && !conditions.saveDataStarted) {
    return 'saveData';
  }
  if (conditions.history) {
    return 'history';
  }
  if (conditions.hidden) {
    return 'hidden';
  }
  return conditions.idle ? 'idle' : null;
}
