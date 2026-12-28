import { TemporalResolution } from '../../interfaces/catalog';
import { frequencyName, levelSegments, periodSpan, periodTicks } from './dataset-strips';

describe('dataset strips', () => {
  it('marks the last periods as recent', () => {
    const t = periodTicks(['2018', '2019', '2020', '2021', '2022']);
    expect(t.map((x) => x.recent)).toEqual([false, false, true, true, true]);
  });
  it('handles fewer periods than the recent count and none', () => {
    expect(periodTicks(['2022']).every((x) => x.recent)).toBe(true);
    expect(periodTicks([])).toEqual([]);
  });
  it('writes one period once, several as the first and the last, none as a dash', () => {
    expect(periodSpan(['2019'])).toBe('2019');
    expect(periodSpan(['2010', '2015', '2024'])).toBe('2010 – 2024');
    expect(periodSpan([])).toBe('–');
  });
  it('says the frequency in words, and an unknown code as it is', () => {
    const codes = ['annual', 'quarterly', 'monthly', 'snapshot', 'weekly'] as TemporalResolution[];
    expect(codes.map(frequencyName)).toEqual([
      'Yearly',
      'Quarterly',
      'Monthly',
      'State at one date',
      'weekly',
    ]);
  });
  it('covers the levels the dataset lists, in the country order', () => {
    const s = levelSegments(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
      ],
      ['c', 'a'],
    );
    expect(s.map((x) => x.covered)).toEqual([true, false, true]);
  });
});
