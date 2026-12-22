/**
 * Number, unit, period and date formatting on screen. Single place to change locale behaviour: every value follows
 * the build's language (`formatLocale()`, ADR-0026). Downloads never use these: files keep machine formats.
 */
import { cachedFormatter, formatLocale, writtenPluralCategory } from './locale';
import { registeredUnitForms, unitForm } from './unit-forms';

const NONE = '–';

const fixedNumbers = cachedFormatter(
  (locale, decimals: number) =>
    new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }),
);
const compactNumbers = cachedFormatter(
  (locale, maxDecimals: number) =>
    new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: maxDecimals }),
);
const axisNumbers = cachedFormatter(
  (locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }),
);
const percentages = cachedFormatter(
  (locale, decimals: number) =>
    new Intl.NumberFormat(locale, {
      style: 'percent',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }),
);
const ordinals = cachedFormatter((locale) => new Intl.PluralRules(locale, { type: 'ordinal' }));
const daysAgo = cachedFormatter(
  (locale) => new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }),
);
// Dates in UTC only: `formatDate` and `formatTime` follow the reader's time zone, which can change while a page is open.
const utcMonths = cachedFormatter(
  (locale) => new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }),
);
const utcDays = cachedFormatter(
  (locale) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }),
);
const utcTimes = cachedFormatter(
  (locale) =>
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }),
);

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NONE;
  }
  return fixedNumbers(formatLocale(), decimals).format(value);
}

/**
 * Formats a value with its catalog unit: "3.20 %", "48,900 EUR per inhabitant", "555,957 people" (ro: "555.957 de
 * persoane"). A count unit takes the plural form of the number as written (`writtenPluralCategory`): "1
 * unit", "26 units" (ro "1 unitate", "2 unități", "26 de unități", "2,5 unități"), from the catalog's unit forms
 * (`unit-forms.ts`); a unit without forms is written as its catalog text.
 */
export function formatValue(value: number | null | undefined, unit: string, decimals = 0): string {
  const n = formatNumber(value, decimals);
  if (n === NONE || value === null || value === undefined) {
    return n;
  }
  if (unit === 'persons') {
    return countOfPeople(value, n, decimals);
  }
  if (unit === 'percent') {
    return `${n} %`;
  }
  return `${n} ${unitForm(registeredUnitForms(), unit, writtenPluralCategory(value, decimals))}`.trim();
}

/**
 * A count of people in the plural form of the language: `$localize` has no ICU plurals in code, so the category
 * (`writtenPluralCategory`, of the number as written) picks one message per form. English: one / other; Romanian: one (1
 * persoană), few (2–19, decimals: 2 persoane) and other (20 de persoane).
 */
function countOfPeople(value: number, n: string, decimals: number): string {
  switch (writtenPluralCategory(value, decimals)) {
    case 'one':
      return $localize`:A count of people, plural form "one" (English and Romanian 1)@@core.format.peopleOne:${n}:count: person`;
    case 'few':
      return $localize`:A count of people, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English)@@core.format.peopleFew:${n}:count: people`;
    default:
      return $localize`:A count of people, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@core.format.peopleOther:${n}:count: people`;
  }
}

/** Compact form for KPI tiles and chart axes: 19.04 M, 48.9 k (ro: 19,04 mil., 48,9 mii). */
export function formatCompact(value: number | null | undefined, maxDecimals = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NONE;
  }
  return compactNumbers(formatLocale(), maxDecimals).format(value);
}

/** A tick of a chart's value axis: as many decimals as the tick has (1,500; 0.25), grouped the build's way. */
export function formatAxisNumber(value: number): string {
  return axisNumbers(formatLocale(), undefined).format(value);
}

/** A share 0–1 as a percentage: "50%" (ro: "50 %"). */
export function formatPercent(fraction: number, decimals = 0): string {
  return percentages(formatLocale(), decimals).format(fraction);
}

/** The word for a catalog unit; other units are the catalog's own text. */
export function unitLabel(unit: string): string {
  switch (unit) {
    case 'percent':
      return '%';
    case 'persons':
      return $localize`:Unit after a count of people, e.g. "555,957 people"@@core.format.unitPeople:people`;
    default:
      return unit;
  }
}

/** "2026-06" → "Jun 2026" (ro: "iun. 2026"), "2024" → "2024", "2024-Q2" → "Q2 2024" (ro: "T2 2024"). */
export function formatPeriod(period: string | null | undefined): string {
  if (!period) {
    return NONE;
  }
  const monthly = /^(\d{4})-(\d{2})$/.exec(period);
  if (monthly) {
    // UTC on both sides, so the month never shifts with the time zone.
    return utcMonths(formatLocale(), undefined).format(
      Date.UTC(Number(monthly[1]), Number(monthly[2]) - 1, 1),
    );
  }
  const quarterly = /^(\d{4})-Q([1-4])$/.exec(period);
  if (quarterly) {
    const quarter = quarterly[2];
    const year = quarterly[1];
    return $localize`:A quarter of a year, e.g. "Q2 2024"@@core.format.quarter:Q${quarter}:quarter: ${year}:year:`;
  }
  return period;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) {
    return NONE;
  }
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString(formatLocale(), { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * How long ago, in the page's language ("yesterday", "3 weeks ago", "2 months ago"), from whole days in the past: days
 * to two weeks, then weeks, months, years.
 */
export function formatDaysAgo(days: number, locale = formatLocale()): string {
  const format = daysAgo(locale, undefined);
  if (days < 14) {
    return format.format(-days, 'day');
  }
  if (days < 60) {
    return format.format(-Math.round(days / 7), 'week');
  }
  if (days < 730) {
    return format.format(-Math.round(days / 30.44), 'month');
  }
  return format.format(-Math.round(days / 365.25), 'year');
}

/**
 * A date as a source publishes it, read in UTC so a calendar date never shifts with the time zone: "2008-01-01" →
 * "1 Jan 2008" (ro "1 ian. 2008"); a time stamp adds its UTC time: "1977-03-04T19:21:54Z" → "4 Mar 1977, 19:21 UTC".
 * Text that is not a date is returned as it is.
 */
export function formatUtcDate(text: string): string {
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    return text;
  }
  const day = utcDays(formatLocale(), undefined).format(date);
  if (!text.includes('T')) {
    return day;
  }
  const time = utcTimes(formatLocale(), undefined).format(date);
  return `${day}, ${time} UTC`;
}

/** Hours and minutes of a time stamp: "14:05". */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleTimeString(formatLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** A change as {@link formatDelta} writes it: -0.03 at one decimal is 0, so no arrow says it fell. */
export function shownDelta(value: number, decimals = 1): number {
  return Number(value.toFixed(decimals));
}

/** Signed change: "+1.2 %" / "−0.4 pp" (ro: "+1,2 %" / "−0,4 p.p."). */
export function formatDelta(
  value: number | null | undefined,
  suffix: '%' | 'pp',
  decimals = 1,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return NONE;
  }
  // Sign from the rounded value, so -0.03 at one decimal reads "0.0", not "−0.0".
  const rounded = shownDelta(value, decimals);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  const unit =
    suffix === 'pp'
      ? $localize`:Abbreviation of "percentage points", after a change such as "−0.4 pp"@@core.format.percentagePoints:pp`
      : suffix;
  return `${sign}${formatNumber(Math.abs(rounded), decimals)} ${unit}`;
}

/**
 * Rank among peers, saying what rank 1 is: "highest of 42", "22nd highest of 42", or with a direction (ADR-0015)
 * "best of 42", "3rd best of 42". Romanian: "cea mai mare din 42", "a 22-a cea mai mare din 42".
 */
export function formatRank(
  rank: number | null | undefined,
  of: number,
  order: 'best' | 'highest' = 'highest',
): string {
  if (rank === null || rank === undefined) {
    return NONE;
  }
  const count = formatNumber(of);
  if (rank === 1) {
    return order === 'best'
      ? $localize`:Rank 1 of a list ordered from best to worst, e.g. "best of 42"@@core.format.rankBestFirst:best of ${count}:count:`
      : $localize`:Rank 1 of a list ordered from highest to lowest, e.g. "highest of 42"@@core.format.rankHighestFirst:highest of ${count}:count:`;
  }
  const position = ordinal(rank);
  return order === 'best'
    ? $localize`:Rank of a place in a list ordered from best to worst, e.g. "3rd best of 42"@@core.format.rankBest:${position}:position: best of ${count}:count:`
    : $localize`:Rank of a place in a list ordered from highest to lowest, e.g. "22nd highest of 42"@@core.format.rankHighest:${position}:position: highest of ${count}:count:`;
}

/**
 * An ordinal number by the language's ordinal plural rules: English 1st, 2nd, 3rd, 4th, 11th, 22nd; Romanian has
 * "one" (1: prima) and "other" (a 2-a, a 22-a).
 */
export function ordinal(rank: number): string {
  const n = formatNumber(rank);
  switch (ordinals(formatLocale(), undefined).select(rank)) {
    case 'one':
      return $localize`:Ordinal number of the plural category "one" (English 1st, 21st; Romanian only 1)@@core.format.ordinalOne:${n}:number:st`;
    case 'two':
      return $localize`:Ordinal number of the plural category "two" (English 2nd, 22nd)@@core.format.ordinalTwo:${n}:number:nd`;
    case 'few':
      return $localize`:Ordinal number of the plural category "few" (English 3rd, 23rd)@@core.format.ordinalFew:${n}:number:rd`;
    default:
      return $localize`:Ordinal number of the plural category "other" (English 4th, 11th; Romanian 2 and up)@@core.format.ordinalOther:${n}:number:th`;
  }
}
