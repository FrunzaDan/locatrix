import { IconName } from '../../core/config/icons.constants';
import { formatDaysAgo } from '../../core/i18n/format';
import { formatLocale } from '../../core/i18n/locale';
import { RecentChangeKind } from '../../core/stores/whats-new';

/** The icon of what happened to a dataset or layer in the "Recently changed" timeline (decoration beside the words). */
export function recentChangeIcon(kind: RecentChangeKind): IconName {
  switch (kind) {
    case 'added':
      return 'add_circle';
    case 'changed':
      return 'update';
    case 'removed':
      return 'delete';
    default:
      return 'schedule';
  }
}

const DAY_MS = 86_400_000;

/** Whole days from `iso` (`yyyy-MM-dd`, UTC) to `now`'s UTC day: positive in the past. Null for an invalid date. */
export function daysAgo(iso: string, now: Date): number | null {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) {
    return null;
  }
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((today - then) / DAY_MS);
}

/**
 * A date in relative words in the page's language ("yesterday", "3 weeks ago", "2 months ago"): days to two weeks,
 * then weeks, months, years. Null for an invalid date or one in the future (the exact date is shown beside it).
 */
export function relativeDate(iso: string, now: Date, locale = formatLocale()): string | null {
  const days = daysAgo(iso, now);
  return days === null || days < 0 ? null : formatDaysAgo(days, locale);
}

/** The fill of a position meter, 0 to 1, from a percentile (0 to 100); null when there is none. */
export function meterFill(percentile: number | null | undefined): number | null {
  if (percentile === null || percentile === undefined || !Number.isFinite(percentile)) {
    return null;
  }
  return Math.min(1, Math.max(0, percentile / 100));
}
