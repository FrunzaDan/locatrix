import {
  formatAxisNumber,
  formatCompact,
  formatDate,
  formatNumber,
  formatPercent,
  formatPeriod,
  formatRank,
  formatValue,
} from './format';
import { appLanguage, formatLocale, pluralCategory } from './locale';

/** The ro build sets `$localize.locale` before the app starts; here it is set by hand (texts stay English). */
describe('formatting follows the build language (ADR-0026)', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  it('is the source language with British conventions without a build locale', () => {
    expect(appLanguage()).toBe('en');
    expect(formatLocale()).toBe('en-GB');
    expect(formatNumber(1721784)).toBe('1,721,784');
    expect(formatDate('2026-12-03T10:00:00Z')).toBe('03 Dec 2026');
    expect(formatPercent(0.5)).toBe('50%');
  });

  it('formats numbers, dates and percentages the Romanian way in the ro build', () => {
    $localize.locale = 'ro';
    expect(appLanguage()).toBe('ro');
    expect(formatNumber(1721784)).toBe('1.721.784');
    expect(formatNumber(3.2, 2)).toBe('3,20');
    expect(formatValue(3.2, 'percent', 2)).toBe('3,20 %');
    expect(formatAxisNumber(1500.5)).toBe('1.500,5');
    expect(formatCompact(19040000)).toMatch(/^19,04\smil\.$/);
    expect(formatPercent(0.5)).toMatch(/^50\s%$/);
    expect(formatPeriod('2026-06')).toBe('iun. 2026');
    expect(formatDate('2026-12-03T10:00:00Z')).toBe('03 dec. 2026');
    // Ordinals by the language's rules: Romanian has "one" (1) and "other", so 3,002 takes the "other" message
    // (English text here; the ro translation of it reads "a 3.002-a cea mai mare din 3.181").
    expect(formatRank(3002, 3181)).toBe('3.002th highest of 3.181');
  });

  it('picks the Romanian plural forms: 1 loc, 2 locuri, 20 de locuri', () => {
    $localize.locale = 'ro';
    expect([1, 2, 19, 20, 101, 120].map(pluralCategory)).toEqual([
      'one',
      'few',
      'few',
      'other',
      'few',
      'other',
    ]);
  });
});
