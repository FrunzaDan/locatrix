import { chartInk } from '../../../core/theme/palette';
import { FlaggedPoint, ValueFlag } from '../../analytics/flags';
import { labelledPoints, lineSummary, lineValueText, lonePoints, valueMarks } from './line-values';

const line = (...values: number[]): FlaggedPoint[] =>
  values.map((value, i) => ({ period: String(2010 + i), value, flag: null }));
const BREAK = { code: 'b', label: 'new method', seriesBreak: true } as unknown as ValueFlag;

describe('lineValueText', () => {
  it('writes long values short, others with their decimals', () => {
    expect(lineValueText(19_043_151, 0)).toBe('19.04m');
    expect(lineValueText(14_500, 0)).toBe('14,500');
    expect(lineValueText(3.24, 1)).toBe('3.2');
  });
});

describe('labelledPoints', () => {
  const periods = (points: FlaggedPoint[]) => labelledPoints(points).map((p) => p.period);

  it('names the ends of a short line, and the highest and lowest of a long one', () => {
    expect(periods(line(5, 9, 1, 6))).toEqual(['2010', '2013']);
    expect(periods(line(5, 6, 7, 9, 6, 5, 1, 4, 5, 6, 7))).toEqual([
      '2010',
      '2013',
      '2016',
      '2020',
    ]);
  });

  it('leaves out an extreme that would print over an end', () => {
    expect(periods(line(5, 9, 6, 6, 6, 6, 6, 6, 6, 6))).toEqual(['2010', '2019']);
  });
});

describe('valueMarks', () => {
  it('puts each value on the side the line leaves free', () => {
    const marks = valueMarks(line(9, 5, 3), 0, '#123456', chartInk('light')) as {
      label: { position: string; align: string; formatter: string };
    }[];
    // Falling: the first value stands above the line, the last under it.
    expect(marks.map((m) => [m.label.formatter, m.label.position, m.label.align])).toEqual([
      ['9', 'top', 'left'],
      ['3', 'bottom', 'right'],
    ]);
  });
});

describe('lonePoints', () => {
  const periods = ['2010', '2011', '2012', '2013', '2014'];

  it('finds the values no line joins to another: between gaps, and in a run of their own', () => {
    const points = line(1, 2, 3, 4, 5);
    expect(lonePoints(points, periods, [[1, null, 3, 4, null]]).map((p) => p.period)).toEqual([
      '2010',
    ]);
    // Split at breaks in 2012 and 2013: the value between them stands alone in its run.
    const runs = [
      [1, 2, null, 4, 5],
      [null, null, 3, null, null],
    ];
    expect(lonePoints(points, periods, runs).map((p) => p.period)).toEqual(['2012']);
  });

  it('finds the one value of a one-period axis', () => {
    expect(lonePoints(line(7), ['2010'], [[7], [null]]).map((p) => p.value)).toEqual([7]);
  });
});

describe('lineSummary', () => {
  it('says the first and the last value with their periods', () => {
    expect(lineSummary('North', line(19_947_311, 19_043_151), 0)).toBe(
      'North: 19.95m in 2010, 19.04m in 2011',
    );
  });

  it('says nothing across a break in the series, or for one value', () => {
    const [a, b] = line(1, 2);
    expect(lineSummary('North', [a, { ...b, flag: BREAK }], 0)).toBeNull();
    expect(lineSummary('North', [a], 0)).toBeNull();
  });
});
