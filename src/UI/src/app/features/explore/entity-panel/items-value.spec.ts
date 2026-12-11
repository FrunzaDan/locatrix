import { EntityDetail } from './entity-panel.component';
import { publishedValueAt } from './items-value';

const detail: EntityDetail = {
  id: 'XX1',
  name: 'North',
  levelLabel: 'Region',
  value: 3,
  rank: 1,
  of: 2,
  series: [
    {
      id: 'XX1',
      name: 'North',
      color: '#000',
      points: [
        { period: '2023', value: 2 },
        { period: '2024', value: 4 },
        {
          period: '2025',
          value: 0,
          flag: { code: 'n', label: 'none mapped', described: false, coverageGap: true },
        },
      ],
    },
  ],
};

describe('publishedValueAt', () => {
  it('is the number shown when the map shows published values', () => {
    expect(publishedValueAt(detail, '2024')).toEqual({ value: 3, coverageGap: false, flag: null });
    expect(
      publishedValueAt(
        { ...detail, flag: { code: 'n', label: 'x', described: false, coverageGap: true } },
        '2024',
      ).coverageGap,
    ).toBe(true);
  });

  it('is the published value of the period under a computed value (a % change)', () => {
    const computed = { ...detail, value: 100, seriesUnit: { unit: 'count', decimals: 0 } };
    expect(publishedValueAt(computed, '2024')).toEqual({
      value: 4,
      coverageGap: false,
      flag: null,
    });
    expect(publishedValueAt(computed, '2025')).toEqual({ value: 0, coverageGap: true, flag: 'n' });
    expect(publishedValueAt(computed, '2030').value).toBeUndefined();
  });
});
