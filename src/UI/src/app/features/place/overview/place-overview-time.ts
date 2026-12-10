import { stepPeriod } from '../../../shared/analytics/period-range';

/**
 * Pure helpers of the time control under the place overview's map (UX wave 4): which periods the map can step
 * through, which one to fetch ahead, and what stays on screen while the next one loads. No period of its own: every
 * period comes from the indicator's published periods at the level.
 */

/** The next period the reader is most likely to ask for: the next newer one (the way a play goes); undefined at the latest. */
export function prefetchPeriod(
  periods: readonly string[],
  shown: string | undefined,
): string | undefined {
  if (shown === undefined || !periods.includes(shown)) {
    return undefined;
  }
  return stepPeriod(periods, shown, 1);
}

/**
 * The period shown: the one the reader (or a play) picked when the indicator publishes it at this level, else the
 * default one (the latest the indicator names as its own).
 */
export function periodShown(
  periods: readonly string[],
  picked: string | undefined,
  fallback: string | undefined,
): string | undefined {
  return picked !== undefined && periods.includes(picked) ? picked : fallback;
}

/** What the map keeps drawing while the next period loads: the new one when it is ready, else the last drawn. */
export function heldFrame<T extends { readonly key: string }>(
  next: T | null,
  previous: T | null | undefined,
  key: string | null,
): T | null {
  if (next) {
    return next;
  }
  return previous && previous.key === key ? previous : null;
}
