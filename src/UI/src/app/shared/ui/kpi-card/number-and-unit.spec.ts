import { numberAndUnit } from './number-and-unit';

describe('numberAndUnit', () => {
  it.each([
    ['33.1 enterprises per 1,000 inhabitants', '33.1', 'enterprises per 1,000 inhabitants'],
    ['18.600\u00a0EUR', '18.600', 'EUR'],
    ['3.2 %', '3.2', '%'],
    ['19.04m', '19.04m', ''],
    ['19,04\u00a0mil.', '19,04\u00a0mil.', ''],
    ['−4,2 %', '−4,2', '%'],
    ['1 234 567 km', '1 234 567', 'km'],
    ['No data', 'No data', ''],
  ])('splits %s and loses only the space between', (value, number, unit) => {
    expect(numberAndUnit(value)).toEqual({ number, unit });
    expect((number + unit).replace(/\s/g, '')).toBe(value.replace(/\s/g, ''));
  });
});
