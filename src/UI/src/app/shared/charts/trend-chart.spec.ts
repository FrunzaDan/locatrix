import { seriesBreakCatalog } from '../../testing/flagged-data';
import { valueFlag } from '../analytics/flags';
import { breakLabel, breakLineLabel, breakNote, placedBreaks, trendTooltip } from './trend-chart';

const dataset = seriesBreakCatalog().datasets[0];
const b = valueFlag(dataset, 'b')!;
const brk = { period: '2023', flag: b, series: ['North'] };

describe('trend chart tooltip', () => {
  it('names each flag in words after its value and says where the series breaks', () => {
    const html = trendTooltip(
      '2023',
      [
        { marker: '<i>●</i>', name: 'North', value: '95', flag: b },
        { marker: '<i>●</i>', name: 'Testland', value: '295', flag: null },
      ],
      [brk],
    );
    expect(html).toBe(
      '<b>2023</b><br/><i>●</i>North&nbsp;&nbsp;<b>95</b> (break in time series)<br/>' +
        '<i>●</i>Testland&nbsp;&nbsp;<b>295</b><br/><i>Break in series (break in time series) for North</i>',
    );
  });

  it('mentions a break only at its period and escapes names', () => {
    const html = trendTooltip(
      '2024',
      [{ marker: '', name: 'A & <B>', value: '1', flag: valueFlag(dataset, 'p') }],
      [brk],
    );
    expect(html).toBe('<b>2024</b><br/>A &amp; &lt;B&gt;&nbsp;&nbsp;<b>1</b> (provisional)');
  });
});

describe('placed breaks', () => {
  const north = { name: 'North', points: [{ period: '2023', value: 95, flag: b }] };
  const south = { name: 'South', points: [{ period: '2023', value: 190, flag: b }] };
  const country = { name: 'Testland', points: [{ period: '2023', value: 295, flag: null }] };

  it('lists each break once with the series that carry it, in chart order', () => {
    const [shared] = placedBreaks([country, north, south]);
    expect(placedBreaks([country, north, south])).toHaveLength(1);
    expect(shared.series).toEqual(['North', 'South']);
    expect(breakLabel(shared)).toBe('Break in series (break in time series) for North, South');
    expect(breakLineLabel(shared, 3)).toBe('Break in series: North, South');
    // Every line shown carries it, or more than two do: the names say nothing or do not fit.
    expect(breakLineLabel(shared, 2)).toBe('Break in series');
    expect(breakLineLabel({ ...shared, series: ['North', 'South', 'West'] }, 5)).toBe(
      'Break in series',
    );
    expect(breakNote(shared)).toBe(
      'Break in series (break in time series) in 2023 for North, South',
    );
  });

  it('has no break when no given series carries one', () => {
    expect(placedBreaks([country])).toEqual([]);
    expect(placedBreaks([])).toEqual([]);
  });
});
