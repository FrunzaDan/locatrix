import { pluralCategoryIn } from './locale';
import { registeredUnitForms, registerUnitForms, unitForm } from './unit-forms';

const EN = { units: { one: 'unit' } };
const RO = { unități: { one: 'unitate', few: 'unități', other: 'de unități' } };

describe('pluralCategoryIn (CLDR, of the number as written)', () => {
  const cases = (locale: string, decimals: number | undefined, values: readonly number[]) =>
    values.map((v) => pluralCategoryIn(locale, v, decimals));

  it('gives English one for 1 only, other for the rest and for any decimals', () => {
    expect(cases('en-GB', 0, [1, 2, 19, 20, 101])).toEqual([
      'one',
      'other',
      'other',
      'other',
      'other',
    ]);
    expect(cases('en-GB', 1, [2.5, 1])).toEqual(['other', 'other']);
  });

  it('gives Romanian one, few (2–19, 101–119, decimals) and other (20+)', () => {
    expect(cases('ro', 0, [1, 2, 19, 20, 101, 120, 0])).toEqual([
      'one',
      'few',
      'few',
      'other',
      'few',
      'other',
      'few',
    ]);
    expect(cases('ro', 1, [2.5, 1, 20])).toEqual(['few', 'few', 'few']);
  });

  it('rounds as formatNumber does: 0.6 with no decimals is "1"', () => {
    expect(pluralCategoryIn('en-GB', 0.6, 0)).toBe('one');
    expect(pluralCategoryIn('ro', 19.6, 0)).toBe('other');
    expect(pluralCategoryIn('en-GB', 0.6)).toBe('other');
  });
});

describe('unitForm', () => {
  it('gives the form of the category, the unit itself without one', () => {
    expect(unitForm(EN, 'units', 'one')).toBe('unit');
    expect(unitForm(EN, 'units', 'other')).toBe('units');
    expect(unitForm(RO, 'unități', 'few')).toBe('unități');
    expect(unitForm(RO, 'unități', 'other')).toBe('de unități');
  });

  it('writes a unit without forms as it is, whatever its name', () => {
    expect(unitForm(EN, 'km', 'one')).toBe('km');
    expect(unitForm({}, 'units', 'one')).toBe('units');
    expect(unitForm(EN, 'constructor', 'one')).toBe('constructor');
  });
});

describe('registerUnitForms', () => {
  afterEach(() => registerUnitForms(undefined));

  it('keeps the loaded forms until cleared', () => {
    registerUnitForms(EN);
    expect(registeredUnitForms()).toEqual(EN);
    registerUnitForms(undefined);
    expect(registeredUnitForms()).toEqual({});
  });
});
