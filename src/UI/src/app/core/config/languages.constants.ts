/** A language the app is built in (angular.json `i18n`, ADR-0026). */
export interface AppLanguage {
  /** Locale code, also the language's folder (`<app root>/<code>/`). */
  readonly code: string;
  /** The language's name in itself, as the language switch shows it. */
  readonly name: string;
  /** The page's description in that language, for search engines: finish-build.mjs writes it into the built page. */
  readonly description: string;
}

/**
 * The languages of the builds, source language first. Adding one also needs its locale in angular.json and its
 * translation files in src/locale/; the root page (scripts/finish-build.mjs) reads the list from angular.json.
 */
export const LANGUAGES: readonly AppLanguage[] = [
  {
    code: 'en',
    name: 'English',
    description: 'Explore, compare and combine public geographic and statistical data.',
  },
  {
    code: 'ro',
    name: 'Română',
    description: 'Explorați, comparați și combinați date publice geografice și statistice.',
  },
];

/** The language the root page opens when the reader has not chosen one; one of `LANGUAGES`. */
export const DEFAULT_LANGUAGE = 'ro';

/** localStorage key of the language chosen last with the switch; the root page sends `/` there. */
export const LANGUAGE_STORAGE_KEY = 'lx-language';
