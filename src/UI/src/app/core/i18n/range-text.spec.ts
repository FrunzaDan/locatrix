import { longSharedUnit, rangeStart, rangeText, withoutUnit } from './range-text';

describe('range text', () => {
  it('gives the start of a range as it is written inside a sentence', () => {
    expect(rangeStart('−24.1 days', '−6.5 days')).toBe('−24.1');
    expect(rangeStart('1 day', '3 days')).toBe('1 day');
  });

  it('says a unit both ends share once', () => {
    expect(rangeText('1.2 km', '3.4 km')).toBe('1.2 – 3.4 km');
    expect(rangeText('1.234,5\u00a0%', '2.000\u00a0%')).toBe('1.234,5 – 2.000\u00a0%');
    expect(rangeText('−3', '+4')).toBe('−3 – +4');
    expect(rangeText('5 %', '5 %')).toBe('5 %');
    expect(rangeText('8\u00a0farmacii', '958\u00a0de\u00a0farmacii')).toBe(
      '8 – 958\u00a0de\u00a0farmacii',
    );
    expect(rangeText('1 farmacie', '3 farmacii')).toBe('1 farmacie – 3 farmacii');
  });

  it('keeps numbers whole when both end in the same digits and have no unit', () => {
    expect(rangeText('12,900', '14,900')).toBe('12,900 – 14,900');
    expect(rangeText('12.900', '14.900')).toBe('12.900 – 14.900');
    expect(rangeText('207.8', '220.8')).toBe('207.8 – 220.8');
    expect(rangeText('12\u00a0900', '14\u00a0900')).toBe('12\u00a0900 – 14\u00a0900');
    expect(rangeText('−12,900', '14,900')).toBe('−12,900 – 14,900');
    expect(rangeText('12,900 EUR', '14,900 EUR')).toBe('12,900 – 14,900 EUR');
  });

  it('keeps both units when they differ, so a scale word is never lost', () => {
    expect(rangeText('900 thousand lei', '1.2 million lei')).toBe(
      '900 thousand lei – 1.2 million lei',
    );
  });

  it('lifts only a long unit that every value has', () => {
    const texts = ['81.8 people aged 65+ per 100', '90 people aged 65+ per 100'];
    const unit = longSharedUnit(texts);
    expect(unit).toBe(' people aged 65+ per 100');
    expect(withoutUnit(texts[0], unit)).toBe('81.8');
    expect(longSharedUnit(['1 %', '2 %'])).toBe('');
    expect(longSharedUnit(['1 thousand persons', '2 million persons'])).toBe('');
    expect(withoutUnit('7 km', '')).toBe('7 km');
  });

  it('knows a Romanian unit with and without "de" as one unit', () => {
    const texts = ['8 milioane de lei', '25 de milioane de lei', '101 milioane de lei'];
    const unit = longSharedUnit(texts);
    expect(unit).toBe(' milioane de lei');
    expect(texts.map((t) => withoutUnit(t, unit))).toEqual(['8', '25', '101']);
    expect(rangeText(texts[1], texts[2])).toBe('25 – 101 milioane de lei');
  });
});
