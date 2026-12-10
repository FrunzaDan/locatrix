import {
  clampSplit,
  clipInset,
  comparePeriod,
  DEFAULT_SPLIT,
  earlierPeriods,
  parseSplit,
  parseSwipe,
  sameSwipe,
  splitAfterKey,
  splitAt,
  splitQuery,
  swipeQuery,
} from './swipe-state';

describe('swipe map state (ADR-0080)', () => {
  it('reads a period or a dataset.indicator from the link, and nothing from a malformed one', () => {
    expect(parseSwipe('2015')).toEqual({ kind: 'period', period: '2015' });
    expect(parseSwipe('2024-Q1')).toEqual({ kind: 'period', period: '2024-Q1' });
    expect(parseSwipe('ro-income.net_wage')).toEqual({
      kind: 'indicator',
      ref: { datasetId: 'ro-income', indicatorId: 'net_wage' },
    });
    expect(parseSwipe(undefined)).toBeNull();
    expect(parseSwipe(' ')).toBeNull();
    expect(parseSwipe('.wage')).toBeNull();
    expect(parseSwipe('ro-income.')).toBeNull();
    expect(parseSwipe('a.b.c')).toBeNull();
  });

  it('writes the comparison back as the link names it, and nothing when off', () => {
    for (const raw of ['2015', 'ro-income.net_wage']) {
      expect(swipeQuery(parseSwipe(raw))).toBe(raw);
    }
    expect(swipeQuery(null)).toBeNull();
    expect(sameSwipe(parseSwipe('2015'), { kind: 'period', period: '2015' })).toBe(true);
    expect(sameSwipe(parseSwipe('2015'), parseSwipe('2016'))).toBe(false);
    expect(sameSwipe(null, null)).toBe(true);
  });

  it('keeps the divider between 0 and 100 to one decimal, the middle left out of the link', () => {
    expect(parseSplit('30')).toBe(30);
    expect(parseSplit('37.25')).toBe(37.3);
    expect(parseSplit('140')).toBe(100);
    expect(parseSplit('-5')).toBe(DEFAULT_SPLIT);
    expect(parseSplit('abc')).toBe(DEFAULT_SPLIT);
    expect(parseSplit(undefined)).toBe(DEFAULT_SPLIT);
    expect(splitQuery(50)).toBeNull();
    expect(splitQuery(30)).toBe('30');
    expect(splitQuery(parseSplit('62.5'))).toBe('62.5');
    expect(clampSplit(Number.NaN)).toBe(DEFAULT_SPLIT);
  });

  it('clips the top map right of the divider, and puts the divider under the pointer', () => {
    expect(clipInset(50)).toBe('inset(0 50% 0 0)');
    expect(clipInset(37.3)).toBe('inset(0 62.7% 0 0)');
    expect(clipInset(0)).toBe('inset(0 100% 0 0)');
    expect(clipInset(100)).toBe('inset(0 0% 0 0)');
    expect(splitAt(300, 100, 800)).toBe(25);
    expect(splitAt(50, 100, 800)).toBe(0);
    expect(splitAt(1000, 100, 800)).toBe(100);
    expect(splitAt(10, 0, 0)).toBe(DEFAULT_SPLIT);
  });

  it('moves the divider with the slider keys, and ignores other keys', () => {
    expect(splitAfterKey('ArrowLeft', 50)).toBe(49);
    expect(splitAfterKey('ArrowRight', 50)).toBe(51);
    expect(splitAfterKey('ArrowUp', 99.5)).toBe(100);
    expect(splitAfterKey('ArrowDown', 0.5)).toBe(0);
    expect(splitAfterKey('PageUp', 50)).toBe(60);
    expect(splitAfterKey('PageDown', 5)).toBe(0);
    expect(splitAfterKey('Home', 50)).toBe(0);
    expect(splitAfterKey('End', 50)).toBe(100);
    expect(splitAfterKey('Enter', 50)).toBeNull();
  });

  it('offers the periods before the one shown, and compares with the earliest unless another is asked', () => {
    const periods = ['2024', '2023', '2020', '2015'];
    expect(earlierPeriods(periods, '2023')).toEqual(['2020', '2015']);
    expect(earlierPeriods(periods, '2015')).toEqual([]);
    expect(earlierPeriods(periods, '1999')).toEqual([]);
    expect(earlierPeriods(periods, undefined)).toEqual([]);
    expect(comparePeriod(['2020', '2015'], '2020')).toBe('2020');
    expect(comparePeriod(['2020', '2015'], '2024')).toBe('2015');
    expect(comparePeriod(['2020', '2015'], null)).toBe('2015');
    expect(comparePeriod([], '2015')).toBeNull();
  });
});
