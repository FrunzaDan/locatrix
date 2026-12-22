import { longSharedUnit, rangeText, withoutUnit } from './range-text';

describe('range text', () => {
  it('says a unit both ends share once', () => {
    expect(rangeText('1.2 km', '3.4 km')).toBe('1.2 – 3.4 km');
    expect(rangeText('1.234,5\u00a0%', '2.000\u00a0%')).toBe('1.234,5 – 2.000\u00a0%');
    expect(rangeText('−3', '+4')).toBe('−3 – +4');
    expect(rangeText('5 %', '5 %')).toBe('5 %');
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
});
