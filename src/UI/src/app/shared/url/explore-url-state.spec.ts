import {
  drawQuery,
  exploreQuery,
  parseDraw,
  parseTab,
  pickPeriod,
  queryChanged,
  tabQuery,
} from './explore-url-state';

describe('explore URL state', () => {
  it('writes every part of the view, and nothing for a missing part', () => {
    expect(
      exploreQuery({
        dataset: 'xx-population',
        indicator: 'population',
        level: 'nuts3',
        period: '2024',
        place: null,
        category: 'economy',
        tab: 'uat',
      }),
    ).toEqual({
      dataset: 'xx-population',
      indicator: 'population',
      level: 'nuts3',
      period: '2024',
      place: null,
      category: 'economy',
      tab: 'uat',
    });
    expect(
      exploreQuery({ dataset: '', indicator: null, level: null, period: '', place: '' }),
    ).toEqual({
      dataset: null,
      indicator: null,
      level: null,
      period: null,
      place: null,
      category: null,
      tab: null,
    });
  });

  it('leaves the default tab out of the link and rejects a value that is no tab', () => {
    expect(tabQuery('ranking')).toBeNull();
    expect(tabQuery('uat')).toBe('uat');
    expect(parseTab(undefined)).toEqual({ tab: 'ranking', ok: true });
    expect(parseTab('uat')).toEqual({ tab: 'uat', ok: true });
    expect(parseTab('ranking')).toEqual({ tab: 'ranking', ok: true });
    expect(parseTab('nonsense')).toEqual({ tab: 'ranking', ok: false });
  });

  it('leaves areas out of the link and rejects a way of drawing it does not know', () => {
    expect(drawQuery('areas')).toBeNull();
    expect(drawQuery('people')).toBe('people');
    expect(parseDraw(undefined)).toEqual({ mode: 'areas', ok: true });
    expect(parseDraw('people')).toEqual({ mode: 'people', ok: true });
    expect(parseDraw('areas')).toEqual({ mode: 'areas', ok: true });
    expect(parseDraw('balloons')).toEqual({ mode: 'areas', ok: false });
  });

  it('tells whether the URL needs rewriting', () => {
    const query = new Map([
      ['dataset', 'a'],
      ['period', '2024'],
    ]);
    const get = (key: string) => query.get(key) ?? null;
    expect(queryChanged(get, { dataset: 'a', period: '2024', place: null })).toBe(false);
    expect(queryChanged(get, { dataset: 'a', period: '2023' })).toBe(true);
    expect(queryChanged(get, { place: 'XX1' })).toBe(true);
  });

  it('maps the period the link names, else keeps the one shown, else the latest', () => {
    const periods = ['2024', '2023', '2022'];
    // Opening a link: nothing shown yet.
    expect(pickPeriod(periods, '2023', undefined, true)).toBe('2023');
    expect(pickPeriod(periods, undefined, undefined, true)).toBe('2024');
    // A period the link does not have falls back to the latest.
    expect(pickPeriod(periods, '1999', undefined, true)).toBe('2024');
    // The link changed (a choice written to the URL, or a new link): it wins over what was shown.
    expect(pickPeriod(periods, '2022', '2024', true)).toBe('2022');
    // Another indicator with the same link: the period shown is kept where it exists, else the link's.
    expect(pickPeriod(periods, '2023', '2022', false)).toBe('2022');
    expect(pickPeriod(periods, '2023', '2010', false)).toBe('2023');
    expect(pickPeriod(periods, '2010', '2009', false)).toBe('2024');
    expect(pickPeriod([], '2023', '2023', false)).toBeUndefined();
  });
});
