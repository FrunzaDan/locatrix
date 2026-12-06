import { FlaggedPoint } from '../../../shared/analytics/flags';

/**
 * The period to suggest when a place has no value in the one shown: the latest other period in which the place's
 * own published series has a measured value (a coverage gap is not one) and which the page can show. Null when there
 * is none, so nothing is suggested and no value is ever invented.
 */
export function otherPeriodWithValue(
  points: readonly FlaggedPoint[],
  shown: string | undefined,
  available: readonly string[],
): string | null {
  const offered = new Set(available);
  let best: string | null = null;
  for (const p of points) {
    if (
      p.period !== shown &&
      Number.isFinite(p.value) &&
      !p.flag?.coverageGap &&
      offered.has(p.period) &&
      (best === null || p.period > best)
    ) {
      best = p.period;
    }
  }
  return best;
}
