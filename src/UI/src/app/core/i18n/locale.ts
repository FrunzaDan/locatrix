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
 * The plural category of a number in the build's language ('one', 'few', 'other', …), for texts in code: pick one
 * `$localize` message per category (templates use ICU plurals instead). Romanian: one (1), few (0, 2–19 and
 * 101–119…), other (20 and up: "20 de locuri").
 */
export function pluralCategory(value: number): Intl.LDMLPluralRule {
  return new Intl.PluralRules(formatLocale()).select(value);
}
