import { versionDate } from '../../core/stores/whats-new';

/** A dataset counts as recently changed for this many days after its version date (a quiet dot, never a judgement). */
export const FRESH_DAYS = 30;

const DAY_MS = 86_400_000;

/**
 * True when the dataset's version date (ADR-0009: `yyyyMMdd-<hash>`) is within `days` days before `now`. A version
 * without a date, or one dated in the future, is not fresh.
 */
export function isRecentVersion(
  version: string | null | undefined,
  now: Date,
  days: number = FRESH_DAYS,
): boolean {
  const date = versionDate(version);
  if (!date) return false;
  const age = (now.getTime() - Date.parse(`${date}T00:00:00Z`)) / DAY_MS;
  return age >= 0 && age <= days;
}
