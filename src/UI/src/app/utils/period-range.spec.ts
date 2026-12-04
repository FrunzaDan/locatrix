import { TEST_CONFIG, testCatalog, testDataset } from '../testing/fake-data-source';
import { ObservationIndex } from './observation-index';
import {
  capRange,
  fixedScaleLabel,
  nextFrame,
  oldestFirst,
  periodsByYear,
  playFrame,
  playRange,
  playScale,
  referenceIn,
  stepPeriod,
  viewHoldsAt,
} from './period-range';
import { PUBLISHED, ViewContext, ViewInputs } from './value-view';

/** Latest first, as the period select lists them. */
const PERIODS = ['2024', '2023', '2022', '2021', '2020'];

describe('period range', () => {
  it('plays oldest to newest, from the period shown or, at the latest, from the oldest', () => {
    expect(oldestFirst(PERIODS)).toEqual(['2020', '2021', '2022', '2023', '2024']);
    expect(PERIODS[0]).toBe('2024'); // the input is not reordered
    expect(playRange(PERIODS, '2022')).toEqual(['2022', '2023', '2024']);
    expect(playRange(PERIODS, '2024')).toEqual(['2020', '2021', '2022', '2023', '2024']);
    expect(playRange(PERIODS, undefined)).toEqual(['2020', '2021', '2022', '2023', '2024']);
    expect(playRange(PERIODS, '1999')).toEqual(['2020', '2021', '2022', '2023', '2024']);
  });

  it('plays only the periods the view holds at', () => {
    expect(playRange(PERIODS, '2020', (p) => p > '2021')).toEqual(['2022', '2023', '2024']);
    expect(playRange(PERIODS, '2023', (p) => p !== '2024')).toEqual([
      '2020',
      '2021',
      '2022',
      '2023',
    ]);
  });

  it('never cuts a dataset published as one file', () => {
    expect(capRange(['2020', '2021'], null, { files: 1, values: 1 })).toEqual({
      periods: ['2020', '2021'],
      files: 0,
      values: 0,
      stoppedAt: null,
    });
  });

  it('cuts the range at the cap on yearly files or on values, keeping the first year', () => {
    const years = new Map([
      ['2020', 100],
      ['2021', 100],
      ['2022', 500],
      ['2023', 100],
    ]);
    const range = ['2020', '2021', '2022', '2023'];
    expect(capRange(range, years, { files: 2, values: 10_000 })).toEqual({
      periods: ['2020', '2021'],
      files: 2,
      values: 200,
      stoppedAt: '2022',
    });
    expect(capRange(range, years, { files: 10, values: 600 })).toEqual({
      periods: ['2020', '2021'],
      files: 2,
      values: 200,
      stoppedAt: '2022',
    });
    expect(capRange(range, years, { files: 10, values: 10_000 }).stoppedAt).toBeNull();
    // A first year larger than the cap is still played: it holds the period shown.
    expect(capRange(['2022', '2023'], years, { files: 10, values: 50 })).toEqual({
      periods: ['2022'],
      files: 1,
      values: 500,
      stoppedAt: '2023',
    });
  });

  it('counts one file for the periods of one year, and none for a year without a file', () => {
    const years = new Map([
      ['2023', 10],
      ['2024', 10],
    ]);
    const quarters = ['2023-Q3', '2023-Q4', '2024-Q1', '2024-Q2'];
    expect(capRange(quarters, years, { files: 2, values: 100 })).toEqual({
      periods: quarters,
      files: 2,
      values: 20,
      stoppedAt: null,
    });
    expect(capRange(['2022', '2023'], years, { files: 1, values: 100 }).periods).toEqual([
      '2022',
      '2023',
    ]);
    expect(periodsByYear(quarters)).toEqual([
      ['2023', ['2023-Q3', '2023-Q4']],
      ['2024', ['2024-Q1', '2024-Q2']],
    ]);
  });

  it('steps one period back or forward, and stops at either end', () => {
    expect(stepPeriod(PERIODS, '2022', 1)).toBe('2023');
    expect(stepPeriod(PERIODS, '2022', -1)).toBe('2021');
    expect(stepPeriod(PERIODS, '2024', 1)).toBeUndefined();
    expect(stepPeriod(PERIODS, '2020', -1)).toBeUndefined();
  });

  it('goes to the next frame, and to the first again only when it loops', () => {
    const frames = ['2022', '2023', '2024'];
    expect(nextFrame(frames, '2022', false)).toBe('2023');
    expect(nextFrame(frames, '2024', false)).toBeNull();
    expect(nextFrame(frames, '2024', true)).toBe('2022');
    expect(nextFrame(frames, '1990', false)).toBe('2022');
    expect(nextFrame(['2024'], '2024', true)).toBeNull();
  });

  describe('frames and the fixed scale', () => {
    const dataset = testDataset({
      periods: ['2023', '2024'],
      flags: [{ code: 'n', label: 'none mapped', count: 1, coverageGap: true }],
    });
    const indicator = dataset.indicators[0];
    const index = new ObservationIndex({
      datasetId: dataset.id,
      version: 'test',
      columns: ['indicator', 'geo', 'period', 'value', 'flag'],
      rows: [
        ['population', 'XX', '2023', 280, null],
        ['population', 'XX1', '2023', 90, null],
        ['population', 'XX2', '2023', 0, 'n'],
        ['population', 'XX', '2024', 300, null],
        ['population', 'XX1', '2024', 100, null],
        ['population', 'XX2', '2024', 200, null],
      ],
    });
    const inputs = (period: string): ViewInputs => ({
      dataset,
      indicator,
      level: 'nuts3',
      period,
      countryCode: 'XX',
      placeIds: new Set(['XX1', 'XX2']),
      index,
      extra: new Map(),
      context: {
        subject: { dataset, indicator, level: 'nuts3', period },
        periods: ['2024', '2023'],
        content: TEST_CONFIG.countryContent,
        datasets: [dataset],
      },
    });

    it('takes each period as the page shows it, coverage gaps left out', () => {
      expect(playFrame(PUBLISHED, inputs('2023'))).toEqual({
        period: '2023',
        values: new Map([['XX1', 90]]),
        countryValue: 280,
        aggregation: 'sum',
      });
      expect(playFrame(PUBLISHED, inputs('2024'))?.values).toEqual(
        new Map([
          ['XX1', 100],
          ['XX2', 200],
        ]),
      );
    });

    it('leaves out a period the view cannot compute (the page would show the published values)', () => {
      expect(playFrame({ kind: 'perArea' }, inputs('2024'))).toBeNull();
    });

    it('holds every value of the range and the country value of its last period', () => {
      const frames = [playFrame(PUBLISHED, inputs('2023'))!, playFrame(PUBLISHED, inputs('2024'))!];
      const scale = playScale(frames, 'Testland')!;
      expect([...scale.values].sort((a, b) => a - b)).toEqual([90, 100, 200]);
      expect(scale.reference).toEqual({ value: 300, label: 'Testland in 2024' });
      expect([scale.from, scale.to]).toEqual(['2023', '2024']);
      // a total's colours compare with the average of the values: every year played
      expect(scale.label).toBe('colours fixed over 2023–2024, average of every year played');
      expect(playScale(frames.slice(0, 1), 'Testland')).toBeNull();
    });

    it('plays a view only where it is offered', () => {
      const context: ViewContext = {
        subject: { dataset, indicator, level: 'nuts3', period: '2024' },
        periods: ['2024', '2023'],
        content: TEST_CONFIG.countryContent,
        datasets: testCatalog([dataset]).datasets,
      };
      expect(viewHoldsAt(PUBLISHED, context, '2023')).toBe(true);
      // A change since a period the indicator does not have is offered nowhere: a play of it holds at no period.
      expect(viewHoldsAt({ kind: 'change', from: '1990' }, context, '2024')).toBe(false);
    });
  });

  it('says the range and the reference in words', () => {
    expect(fixedScaleLabel('2015', '2024')).toBe('colours fixed over 2015–2024');
    expect(fixedScaleLabel('2015', '2024', true)).toBe(
      'colours fixed over 2015–2024, average of every year played',
    );
    expect(referenceIn('Romania', '2024')).toBe('Romania in 2024');
  });
});
