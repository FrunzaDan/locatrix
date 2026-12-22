import { formatPeriod } from '../../core/i18n/format';

/** The years a pattern between two figures was found at, in words (ADR-0101). */

export function sameYear(a: string, b: string): boolean {
  return a.slice(0, 4) === b.slice(0, 4);
}

/** "Both figures are from 2021." For two periods of the same year. */
export function bothFrom(period: string): string {
  const year = formatPeriod(period.slice(0, 4));
  return $localize`:Under a pattern between two figures of the same year@@connectedData.pattern.sameYear:Both figures are from ${year}:year:.`;
}

/** For two figures named one after the other, whose years differ. */
export function yearsDiffer(first: string, second: string): string {
  const a = formatPeriod(first);
  const b = formatPeriod(second);
  return $localize`:Under a pattern between two figures of different years, named one after the other; FIRST and SECOND are their periods@@connectedData.pattern.yearsTwo:The years differ: ${a}:first: for the first figure, ${b}:second: for the second.`;
}
