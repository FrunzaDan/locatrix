import {
  AnalyticsQuery,
  choiceNotice,
  formatList,
  isCurrent,
  MAX_COMPARED,
  parseCompare,
  parseCorrelation,
  parseList,
  parseTab,
  placeNotices,
  resolveChoice,
  resolvePlaces,
  toQueryParams,
} from './analytics-url-state';

describe('Analytics URL state', () => {
  it('reads the tab, and nothing else', () => {
    expect(parseTab('compare')).toBe('compare');
    expect(parseTab('correlation')).toBe('correlation');
    expect(parseTab('Correlation')).toBeNull();
    expect(parseTab('map')).toBeNull();
    expect(parseTab(undefined)).toBeNull();
  });

  it('splits a place list, dropping blanks and repeats', () => {
    expect(parseList('XX,XX1')).toEqual(['XX', 'XX1']);
    expect(parseList(' XX1 ,,XX1,XX2,')).toEqual(['XX1', 'XX2']);
    expect(parseList('')).toBeNull();
    expect(parseList(',')).toBeNull();
    expect(parseList(undefined)).toBeNull();
    expect(formatList(['XX1', 'XX2'])).toBe('XX1,XX2');
    expect(formatList([])).toBe('');
    expect(formatList(null)).toBeNull();
  });

  it('round-trips both tabs through query parameters', () => {
    const compare = { indicator: 'xx-population/population', places: ['XX', 'XX1', 'XX_11'] };
    const correlation = {
      x: 'xx-population/population',
      xPeriod: '2024',
      y: 'xx-gdp/gdp',
      yPeriod: '2023-Q4',
      level: 'lau',
    };
    const params = toQueryParams('correlation', compare, correlation);
    expect(params).toEqual({
      tab: 'correlation',
      indicator: 'xx-population/population',
      places: 'XX,XX1,XX_11',
      x: 'xx-population/population',
      xperiod: '2024',
      y: 'xx-gdp/gdp',
      yperiod: '2023-Q4',
      level: 'lau',
    });
    const query: AnalyticsQuery = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== null),
    );
    expect(parseTab(query.tab)).toBe('correlation');
    expect(parseCompare(query)).toEqual(compare);
    expect(parseCorrelation(query)).toEqual(correlation);
  });

  it('leaves out what is not set, and keeps an explicitly empty place list', () => {
    const params = toQueryParams(
      'compare',
      { indicator: null, places: null },
      { x: null, xPeriod: null, y: null, yPeriod: null, level: null },
    );
    expect(params).toEqual({
      tab: 'compare',
      indicator: null,
      places: null,
      x: null,
      xperiod: null,
      y: null,
      yperiod: null,
      level: null,
    });
    expect(parseCompare({})).toEqual({ indicator: null, places: null });
    expect(parseCompare({ indicator: '', places: '' })).toEqual({ indicator: null, places: [] });
    expect(
      toQueryParams('compare', { indicator: null, places: [] }, parseCorrelation({})).places,
    ).toBe('');
    expect(parseCorrelation({})).toEqual({
      x: null,
      xPeriod: null,
      y: null,
      yPeriod: null,
      level: null,
    });
    expect(parseCorrelation({ level: '' }).level).toBeNull();
  });

  it('keeps a valid choice and falls back from an unknown one, saying which', () => {
    const options = ['a/1', 'b/2'];
    expect(resolveChoice('b/2', options, 'a/1')).toEqual({ value: 'b/2', rejected: null });
    expect(resolveChoice('nope/x', options, 'a/1')).toEqual({ value: 'a/1', rejected: 'nope/x' });
    expect(resolveChoice(undefined, options, 'a/1')).toEqual({ value: 'a/1', rejected: null });
    expect(resolveChoice('', options, 'a/1')).toEqual({ value: 'a/1', rejected: null });
    expect(resolveChoice('1999', [], null)).toEqual({ value: null, rejected: '1999' });
  });

  it('keeps requested places in order and sorts out the rest', () => {
    const known = new Set(['XX', 'XX1', 'XX2', 'XX_11']);
    const available = new Set(['XX', 'XX1', 'XX2']);
    const r = resolvePlaces(
      ['XX2', 'NOPE', 'XX_11', 'XX2', 'XX'],
      (id) => known.has(id),
      available,
    );
    expect(r).toEqual({
      ids: ['XX2', 'XX'],
      unknown: ['NOPE'],
      unavailable: ['XX_11'],
      overflow: [],
    });
  });

  it(`keeps at most ${MAX_COMPARED} places`, () => {
    const ids = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'];
    const r = resolvePlaces(ids, () => true, new Set(ids));
    expect(r.ids).toEqual(ids.slice(0, MAX_COMPARED));
    expect(r.overflow).toEqual(['P7', 'P8']);
    expect(resolvePlaces(ids, () => true, new Set(ids), 2).ids).toEqual(['P1', 'P2']);
  });

  it('explains left-out places in short sentences, with names where the place is known', () => {
    const name = (id: string) => `Name of ${id}`;
    expect(
      placeNotices(
        { ids: ['XX'], unknown: ['NOPE', 'ZZ'], unavailable: ['XX_11'], overflow: ['P7'] },
        name,
      ),
    ).toEqual([
      'Unknown place ids left out: NOPE, ZZ.',
      'No data for this indicator, left out: Name of XX_11.',
      'At most 6 places can be compared; left out: Name of P7.',
    ]);
    expect(
      placeNotices({ ids: [], unknown: ['NOPE'], unavailable: [], overflow: [] }, name),
    ).toEqual(['Unknown place id left out: NOPE.']);
    expect(placeNotices({ ids: ['XX'], unknown: [], unavailable: [], overflow: [] }, name)).toEqual(
      [],
    );
  });

  it('tells a report for the current parameters from a stale one', () => {
    const current = { tab: 'compare', places: 'XX1,XX2', x: 'a/1' };
    expect(isCurrent({ indicator: undefined, places: 'XX1,XX2' }, current)).toBe(true);
    expect(isCurrent({ places: 'XX1' }, current)).toBe(false);
    expect(isCurrent({ x: 'a/1', xperiod: undefined }, current)).toBe(true);
    expect(isCurrent({ x: 'a/1', xperiod: '2024' }, current)).toBe(false);
  });

  it('explains a rejected choice', () => {
    expect(choiceNotice('indicator', 'nope/x', 'Population')).toBe(
      '“nope/x” is not an available indicator; showing Population instead.',
    );
    expect(choiceNotice('indicator', 'nope/x', null)).toBe(
      '“nope/x” is not an available indicator.',
    );
  });
});
