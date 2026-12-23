import { Headline } from '../../shared/analytics/insights';
import { tileChange } from './dashboard-text';

const headline = (over: Partial<Headline>) =>
  ({ value: 83.12, period: '2025', comparePeriod: '2022', deltaKind: '%', ...over }) as Headline;

describe('tileChange', () => {
  it('writes the change with the compared period', () => {
    expect(tileChange(headline({ delta: 9.7, comparePeriod: '2023' }), null)).toBe(
      '+9.7 % vs 2023',
    );
    expect(tileChange(headline({}), null)).toBe('');
  });

  it('says why there is none across a break in the series', () => {
    const broken = { period: '2023', flag: { code: 'g', label: 'another grid' } };
    expect(tileChange(headline({ broken } as Partial<Headline>), null)).toBe(
      'No change given: the method changed in 2023',
    );
  });
});
