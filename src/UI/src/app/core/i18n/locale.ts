/**
 * The language of this build (ADR-0026). Angular builds one bundle per language and sets `$localize.locale`
 * ('en', 'ro') before the app starts; `ng serve` without a locale and the unit tests run in the source language.
 * Angular's `LOCALE_ID` is derived the same way, so pure functions can call this instead of injecting it.
 */
export const SOURCE_LANGUAGE = 'en';

export function appLanguage(): string {
  return (typeof $localize !== 'undefined' && $localize.locale) || SOURCE_LANGUAGE;
}

/**
 * The locale for `Intl` and `toLocale*String`: every number, date and percentage on screen goes through this (via
 * `core/i18n/format.ts`). English keeps the British conventions the app always used (1,721,784.5; 03 Dec 2026; 24-hour
 * clock); Romanian is `ro` (1.721.784,5; 03 dec. 2026). Downloads never use it: files keep machine formats.
 */
export function formatLocale(): string {
  const language = appLanguage();
  return language === SOURCE_LANGUAGE ? 'en-GB' : language;
}

/**
 * An `Intl` formatter made once per locale and `option` (a number or undefined) and then kept: making one costs tens
 * of times what using it does, and a page formats thousands of values. Not for a formatter in the reader's own time
 * zone: it would keep the zone it was made in.
 */
export function cachedFormatter<Option extends number | undefined, Formatter>(
  make: (locale: string, option: Option) => Formatter,
): (locale: string, option: Option) => Formatter {
  const byLocale = new Map<string, Map<Option, Formatter>>();
  return (locale, option) => {
    let byOption = byLocale.get(locale);
    if (!byOption) {
      byOption = new Map();
      byLocale.set(locale, byOption);
    }
    let formatter = byOption.get(option);
    if (formatter === undefined) {
      formatter = make(locale, option);
      byOption.set(option, formatter);
    }
    return formatter;
  };
}

/** The plural rules of numbers written with `decimals` decimals; undefined: of the number as it is. */
const pluralRules = cachedFormatter(
  (locale, decimals: number | undefined) =>
    new Intl.PluralRules(
      locale,
      decimals === undefined
        ? {}
        : { minimumFractionDigits: decimals, maximumFractionDigits: decimals },
    ),
);

/**
 * The plural category of a number in the build's language ('one', 'few', 'other', …), for texts in code: pick one
 * `$localize` message per category (templates use ICU plurals instead). Romanian: one (1), few (0, 2–19 and
 * 101–119…), other (20 and up: "20 de locuri"). For a number written with `formatNumber(value, decimals)`, use
 * {@link writtenPluralCategory}.
 */
export function pluralCategory(value: number): Intl.LDMLPluralRule {
  return pluralCategoryIn(formatLocale(), value);
}

/**
 * The plural category of the number as `formatNumber(value, decimals)` writes it: 1 with one decimal is "1.0 units"
 * (other; Romanian "1,0 unități", few: any number with decimals), 0.6 with none is "1 unit" (one).
 */
export function writtenPluralCategory(value: number, decimals: number): Intl.LDMLPluralRule {
  return pluralCategoryIn(formatLocale(), value, decimals);
}

/** The plural category in a given locale, of the number as written with `decimals` when given (pure, for tests). */
export function pluralCategoryIn(
  locale: string,
  value: number,
  decimals?: number,
): Intl.LDMLPluralRule {
  return pluralRules(locale, decimals).select(value);
}
