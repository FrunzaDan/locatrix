import { SourceInfo } from '../../interfaces/catalog';

/** Whether an attribution says itself which years it is for ("Local budgets 1999–2014: …"). */
export function namesYears(attribution: string): boolean {
  return /\d{4}\s*[–-]\s*\d{4}/.test(attribution);
}

/**
 * The sources behind figures of these years: a dataset read from several files of different years lists them all, and one
 * whose attribution names years ("1999–2014", "2015–2023 and 2025") is left out when none of the years used lies among them.
 * Without years, or where nothing would be left, all stay.
 */
export function sourcesOfYears<T extends Pick<SourceInfo, 'attribution'>>(
  sources: readonly T[],
  years: readonly number[],
): readonly T[] {
  const kept = sources.filter(({ attribution }) => {
    if (!namesYears(attribution)) {
      return true;
    }
    const named = (attribution.match(/\b(?:19|20)\d{2}\b/g) ?? []).map(Number);
    const [from, to] = [Math.min(...named), Math.max(...named)];
    return years.some((y) => y >= from && y <= to);
  });
  return years.length > 0 && kept.length > 0 ? kept : sources;
}
