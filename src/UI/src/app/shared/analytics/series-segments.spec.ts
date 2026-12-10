import { FlaggedPoint, ValueFlag } from './flags';
import {
  breakText,
  expectedPeriods,
  flaggedText,
  gapText,
  seriesShape,
  shapeTexts,
} from './series-segments';

const BREAK: ValueFlag = {
  code: 'b',
  label: 'break in time series',
  described: true,
  seriesBreak: true,
};
const PROVISIONAL: ValueFlag = { code: 'p', label: 'provisional', described: true };

function pts(...rows: readonly (readonly [string, number, ValueFlag?])[]): FlaggedPoint[] {
  return rows.map(([period, value, flag]) => ({ period, value, flag: flag ?? null }));
}

const periodsOf = (segment: readonly { readonly point: FlaggedPoint }[]) =>
  segment.map((s) => s.point.period);

describe('seriesShape', () => {
  it('joins consecutive values into one segment, one slot each', () => {
    const shape = seriesShape(pts(['2021', 2], ['2020', 1], ['2022', 3]), 'annual');
    expect(shape.segments.map(periodsOf)).toEqual([['2020', '2021', '2022']]);
    expect(shape.points.map((p) => p.slot)).toEqual([0, 1, 2]);
    expect(shape.slots).toBe(3);
    expect(shape.breaks).toEqual([]);
    expect(shape.gaps).toEqual([]);
    expect(shape.flagged).toEqual([]);
  });

  it('splits at a break flag and names it', () => {
    const shape = seriesShape(
      pts(['2019', 1], ['2020', 2], ['2021', 5, BREAK], ['2022', 6]),
      'annual',
    );
    expect(shape.segments.map(periodsOf)).toEqual([
      ['2019', '2020'],
      ['2021', '2022'],
    ]);
    expect(shape.breaks).toEqual([
      { period: '2021', previous: '2020', flag: BREAK, fromSlot: 1, toSlot: 2 },
    ]);
    expect(shape.flagged).toEqual([]);
    expect(breakText(shape.breaks[0])).toBe('Break in the series in 2021: break in time series');
  });

  it('leaves a gap for each period the frequency expects, its room kept on the axis', () => {
    const shape = seriesShape(pts(['2017', 1], ['2018', 2], ['2021', 3], ['2022', 4]), 'annual');
    expect(shape.segments.map(periodsOf)).toEqual([
      ['2017', '2018'],
      ['2021', '2022'],
    ]);
    expect(shape.gaps).toEqual([
      { after: '2018', before: '2021', missing: ['2019', '2020'], fromSlot: 1, toSlot: 4 },
    ]);
    expect(shape.points.map((p) => p.slot)).toEqual([0, 1, 4, 5]);
    expect(shape.slots).toBe(6);
    expect(gapText(shape.gaps[0])).toBe('No value for 2 periods (2019 to 2020)');
    expect(gapText({ missing: ['2020'] })).toBe('No value for 2020');
  });

  it('counts as missing only the periods the dataset publishes (an annual election dataset has no gap)', () => {
    const elections = ['2012', '2016', '2020', '2024'];
    const shape = seriesShape(pts(['2016', 60], ['2020', 33], ['2024', 50]), 'annual', elections);
    expect(shape.gaps).toEqual([]);
    expect(shape.segments.map(periodsOf)).toEqual([['2016', '2020', '2024']]);
    expect(shape.slots).toBe(3);
    const holed = seriesShape(pts(['2016', 1], ['2024', 2]), 'annual', elections);
    expect(holed.gaps.map((g) => g.missing)).toEqual([['2020']]);
    expect(
      expectedPeriods([{ points: pts(['2016', 1], ['2024', 2]) }], 'annual', elections),
    ).toEqual(['2016', '2020', '2024']);
  });

  it('expects nothing of a snapshot or without a resolution: one joined line', () => {
    for (const resolution of ['snapshot', null] as const) {
      const shape = seriesShape(pts(['2002', 1], ['2011', 2], ['2021', 3]), resolution);
      expect(shape.segments.map(periodsOf)).toEqual([['2002', '2011', '2021']]);
      expect(shape.gaps).toEqual([]);
    }
  });

  it('keeps other flags on the line as flagged points, and a break flag on the first value too', () => {
    const shape = seriesShape(
      pts(['2020', 1, BREAK], ['2021', 2, PROVISIONAL], ['2022', 3]),
      'annual',
    );
    expect(shape.segments.map(periodsOf)).toEqual([['2020', '2021', '2022']]);
    expect(shape.breaks).toEqual([]);
    expect(shape.flagged.map((f) => f.point.period)).toEqual(['2020', '2021']);
    expect(flaggedText(shape.flagged[1].point)).toBe('Source flag in 2021: provisional');
  });

  it('says every mark in words in period order', () => {
    const shape = seriesShape(
      pts(['2018', 1], ['2020', 2, BREAK], ['2021', 3, PROVISIONAL]),
      'annual',
    );
    // A gap and a break between the same two values: both are said, the gap first.
    expect(shape.segments.map(periodsOf)).toEqual([['2018'], ['2020', '2021']]);
    expect(shapeTexts(shape)).toEqual([
      'No value for 2019',
      'Break in the series in 2020: break in time series',
      'Source flag in 2021: provisional',
    ]);
  });

  it('is empty without points', () => {
    const shape = seriesShape([], 'annual');
    expect(shape.segments).toEqual([]);
    expect(shape.slots).toBe(0);
  });
});

describe('expectedPeriods', () => {
  it('puts the missing periods of the frequency on the shared axis', () => {
    const series = [{ points: pts(['2018', 1], ['2021', 2]) }, { points: pts(['2019', 1]) }];
    expect(expectedPeriods(series, 'annual')).toEqual(['2018', '2019', '2020', '2021']);
    expect(expectedPeriods(series, null)).toEqual(['2018', '2019', '2021']);
    expect(expectedPeriods(series, 'snapshot')).toEqual(['2018', '2019', '2021']);
  });
});
