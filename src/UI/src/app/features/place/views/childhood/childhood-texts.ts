import { pluralCategory } from '../../../../core/i18n/locale';
import { SpanAverage, YearSpan } from './childhood';

/** The sentences of "The climate of your childhood" (view `childhood`). */

/** "1990–2000". */
export function spanText({ from, to }: YearSpan): string {
  return `${from}–${to}`;
}

/** "11 years"; Romanian "11 ani", "20 de ani". */
function yearsText(count: number): string {
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:A length of time, one year; goes into 'In the last 1 year'@@placeChildhood.years.one:${count}:count: year`;
    case 'few':
      return $localize`:A length of time, plural form "few" (Romanian 2–19; unused in English); goes into 'In the last 11 years'@@placeChildhood.years.few:${count}:count: years`;
    default:
      return $localize`:A length of time, plural form "other" (English 2+; Romanian 20+, which takes "de"); goes into 'In the last 11 years'@@placeChildhood.years.other:${count}:count: years`;
  }
}

/** "When you were 5 to 15 (1990–2000)": goes before the average. */
export function thenText(ages: YearSpan, span: YearSpan): string {
  const years = spanText(span);
  return $localize`:Before an average, the years when the reader was a child@@placeChildhood.answer.then:When you were ${ages.from}:from: to ${ages.to}:to: (${years}:years:)`;
}

/** "In the last 11 years (2015–2025)", or "In the 11 years before 2023 (2012–2022)" up to a change of method. */
export function recentText(span: YearSpan, length: number, before: number | null): string {
  const years = spanText(span);
  const last = yearsText(length);
  return before === null
    ? $localize`:Before an average, the recent years; LAST e.g. 11 years@@placeChildhood.answer.recent:In the last ${last}:last: (${years}:years:)`
    : $localize`:Before an average, the recent years before the method changed; LAST e.g. 11 years, BEFORE e.g. 2023@@placeChildhood.answer.recentBefore:In the ${last}:last: before ${before}:before: (${years}:years:)`;
}

/** "Not every year has a value (missing: 1993), so no average is shown." */
export function missingText({ missing }: Pick<SpanAverage, 'missing'>): string {
  const years = missing.join(', ');
  return $localize`:In place of an average when some years have no value; years are listed@@placeChildhood.answer.missing:Not every year has a value (missing: ${years}:years:), so no average is shown.`;
}

/** Why the list of birth years starts and ends where it does. */
export function offeredText(offered: YearSpan, firstYear: number): string {
  return $localize`:Under the list of birth years, why it starts and ends where it does@@placeChildhood.pick.range:Years of birth from ${offered.from}:from: to ${offered.to}:to:. The data starts in ${firstYear}:first:, and for anyone born later the two periods would overlap.`;
}
