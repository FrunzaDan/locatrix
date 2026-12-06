import { valueTooltipLines } from './place-text';

describe('map tooltip text', () => {
  const format = (v: number) => `${v.toLocaleString('en-GB')} people`;

  it('says the source flag of a value in words', () => {
    expect(valueTooltipLines(100, 'provisional', format, undefined)).toEqual([
      '100 people (provisional)',
    ]);
    expect(valueTooltipLines(100, null, format, undefined)).toEqual(['100 people']);
    expect(valueTooltipLines(undefined, 'provisional', format, undefined)).toEqual(['No data']);
  });

  it('keeps the better/worse line under a flagged value', () => {
    const reference = { value: 300, label: 'Testland', direction: 'higher-is-better' as const };
    const [value, verdict] = valueTooltipLines(100, 'estimated', format, reference);
    expect(value).toBe('100 people (estimated)');
    expect(verdict).toContain('Testland');
    expect(verdict).toContain('(300 people)');
  });
});
