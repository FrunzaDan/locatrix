import {
  formatAxisNumber,
  formatCompact,
  formatDelta,
  shownDelta,
  formatNumber,
  formatPercent,
  formatPeriod,
  formatRank,
  formatUtcDate,
  formatValue,
} from './format';
import { pluralCategoryIn } from './locale';
import { registerUnitForms } from './unit-forms';

describe('formatUtcDate', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  it('writes a calendar date in words, and a time stamp with its UTC time', () => {
    expect(formatUtcDate('2008-01-01')).toBe('1 Jan 2008');
    expect(formatUtcDate('1977-03-04T19:21:54Z')).toBe('4 Mar 1977, 19:21 UTC');
  });

  it('reads the date in UTC, so a late-evening time stamp keeps its day', () => {
    expect(formatUtcDate('2024-12-31T23:59:00Z')).toBe('31 Dec 2024, 23:59 UTC');
    expect(formatUtcDate('2024-12-31T23:30:00-02:00')).toBe('1 Jan 2025, 01:30 UTC');
  });

  it('follows the build’s language', () => {
    $localize.locale = 'ro';
    expect(formatUtcDate('2008-01-01')).toBe('1 ian. 2008');
    expect(formatUtcDate('1977-03-04T19:21:54Z')).toBe('4 mar. 1977, 19:21 UTC');
  });

  it('returns text that is not a date as it is', () => {
    expect(formatUtcDate('soon')).toBe('soon');
    expect(formatUtcDate('')).toBe('');
  });
});

describe('format', () => {
  it('formats periods', () => {
    expect(formatPeriod('2026-06')).toBe('Jun 2026');
    expect(formatPeriod('2024')).toBe('2024');
    expect(formatPeriod('2024-Q2')).toBe('Q2 2024');
  });

  it('formats values with units', () => {
    expect(formatValue(3.2, 'percent', 2)).toBe('3.20 %');
    expect(formatValue(555957, 'persons')).toBe('555,957 people');
    expect(formatValue(1, 'persons')).toBe('1 person');
    expect(formatValue(undefined, 'persons')).toBe('–');
  });

  it('counts people by the number as written: "1.0 people"', () => {
    expect(formatValue(1, 'persons', 1)).toBe('1.0 people');
    expect(formatValue(0.6, 'persons')).toBe('1 person');
  });

  describe("with the catalog's unit forms", () => {
    afterEach(() => {
      registerUnitForms(undefined);
      $localize.locale = undefined;
    });

    it('writes English counts in the singular for 1 only', () => {
      registerUnitForms({ units: { one: 'unit' }, lei: { one: 'leu' } });
      expect(formatValue(1, 'units')).toBe('1 unit');
      expect(formatValue(2, 'units')).toBe('2 units');
      expect(formatValue(26, 'units')).toBe('26 units');
      expect(formatValue(1, 'units', 1)).toBe('1.0 units');
      expect(formatValue(1, 'lei')).toBe('1 leu');
      expect(formatValue(1, 'km')).toBe('1 km');
    });

    it('writes Romanian one, few and other ("de" from 20) by the number as written', () => {
      $localize.locale = 'ro';
      registerUnitForms({ unități: { one: 'unitate', few: 'unități', other: 'de unități' } });
      expect(formatValue(1, 'unități')).toBe('1 unitate');
      expect(formatValue(2, 'unități')).toBe('2 unități');
      expect(formatValue(19, 'unități')).toBe('19 unități');
      expect(formatValue(20, 'unități')).toBe('20 de unități');
      expect(formatValue(101, 'unități')).toBe('101 unități');
      expect(formatValue(1234, 'unități')).toBe('1.234 de unități');
      expect(formatValue(2.5, 'unități', 1)).toBe('2,5 unități');
      expect(formatValue(1, 'unități', 1)).toBe('1,0 unități');
      expect(formatValue(20, 'lei')).toBe('20 lei');
    });

    it('writes every unit as its text without forms (data published before them)', () => {
      expect(formatValue(1, 'units')).toBe('1 units');
      expect(formatValue(26, 'units')).toBe('26 units');
    });
  });

  it('formats ranks with English ordinals and says what rank 1 is', () => {
    expect(formatRank(1, 42)).toBe('highest of 42');
    expect(formatRank(2, 42)).toBe('2nd highest of 42');
    expect(formatRank(3, 42)).toBe('3rd highest of 42');
    expect(formatRank(11, 42)).toBe('11th highest of 42');
    expect(formatRank(22, 42)).toBe('22nd highest of 42');
    expect(formatRank(null, 42)).toBe('–');
    expect(formatRank(3002, 3181)).toBe('3,002nd highest of 3,181');
    expect(formatRank(1, 42, 'best')).toBe('best of 42');
    expect(formatRank(5, 42, 'best')).toBe('5th best of 42');
  });

  it('formats signed deltas', () => {
    expect(formatDelta(1.234, '%')).toBe('+1.2 %');
    expect(formatDelta(-0.4, 'pp')).toBe('−0.4 pp');
  });

  it('gives a change that rounds to zero no sign', () => {
    expect(formatDelta(-0.03, '%')).toBe('0.0 %');
    // The number an arrow beside it goes by.
    expect(shownDelta(-0.03)).toBeCloseTo(0);
    expect(shownDelta(0.06)).toBe(0.1);
    expect(formatDelta(0.04, 'pp')).toBe('0.0 pp');
    expect(formatDelta(-0.04, '%', 0)).toBe('0 %');
  });
});

/** The formatters are kept per locale and options; what they write is what one made for the call writes. */
describe('kept Intl formatters', () => {
  const numbers = [
    0,
    -0,
    1,
    -1.5,
    0.05,
    2.675,
    999.995,
    1234.5678,
    19040000,
    -3181,
    1e21,
    Infinity,
  ];
  const months = ['2026-01', '2026-06', '1999-12', '2024-02', '2026-13'];
  const stamps = ['2008-01-01', '1977-03-04T19:21:54Z', '2024-12-31T23:30:00-02:00'];

  afterEach(() => {
    $localize.locale = undefined;
  });

  it.each([
    ['en', 'en-GB'],
    ['ro', 'ro'],
  ])('write the same as new ones in %s', (language, locale) => {
    $localize.locale = language;
    for (const value of numbers) {
      expect(formatAxisNumber(value)).toBe(
        new Intl.NumberFormat(locale, { maximumFractionDigits: 6 }).format(value),
      );
      for (const digits of [0, 1, 2, 3]) {
        const fixed = { minimumFractionDigits: digits, maximumFractionDigits: digits };
        expect(formatNumber(value, digits)).toBe(value.toLocaleString(locale, fixed));
        expect(formatPercent(value, digits)).toBe(
          new Intl.NumberFormat(locale, { style: 'percent', ...fixed }).format(value),
        );
        expect(formatCompact(value, digits)).toBe(
          new Intl.NumberFormat(locale, {
            notation: 'compact',
            maximumFractionDigits: digits,
          }).format(value),
        );
        expect(pluralCategoryIn(locale, value, digits)).toBe(
          new Intl.PluralRules(locale, fixed).select(value),
        );
      }
      expect(pluralCategoryIn(locale, value)).toBe(new Intl.PluralRules(locale).select(value));
    }
    for (const month of months) {
      const [y, m] = month.split('-').map(Number);
      expect(formatPeriod(month)).toBe(
        new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(locale, {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }),
      );
    }
    for (const stamp of stamps) {
      const date = new Date(stamp);
      const day = date.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
      const time = date.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
      });
      expect(formatUtcDate(stamp)).toBe(stamp.includes('T') ? `${day}, ${time} UTC` : day);
    }
  });

  it('are made once per locale and options, and follow a change of language', () => {
    formatNumber(1.5, 7);
    const made = vi.spyOn(Intl, 'NumberFormat');
    expect(formatNumber(1234.5, 7)).toBe('1,234.5000000');
    expect(made).not.toHaveBeenCalled();
    $localize.locale = 'ro';
    expect(formatNumber(1234.5, 7)).toBe('1.234,5000000');
    expect(formatNumber(2.5, 7)).toBe('2,5000000');
    expect(made).toHaveBeenCalledTimes(1);
    $localize.locale = undefined;
    expect(formatNumber(1234.5, 7)).toBe('1,234.5000000');
    made.mockRestore();
  });
});
