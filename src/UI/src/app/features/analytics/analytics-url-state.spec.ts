import {
  AnalyticsQuery,
  choiceNotice,
  formatList,
  isCurrent,
  MAX_COMPARED,
  parseCompare,
  parseCorrelation,
  parseLag,
  parseList,
  parseTab,
  placeNotices,
  resolveChoice,
  resolvePlaces,
  toQueryParams,
} from './analytics-url-state';
import { parseMatrix } from './correlation/matrix/matrix-url-state';
import { parseGaps } from './gaps-url-state';
import { parseGroups } from './groups-url-state';
import { parseLinks } from './links-url-state';

describe('Analytics URL state', () => {
  it('reads the tab, and nothing else', () => {
    expect(parseTab('compare')).toBe('compare');
    expect(parseTab('correlation')).toBe('correlation');
    expect(parseTab('correlation3d')).toBe('correlation3d');
    expect(parseTab('gaps')).toBe('gaps');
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

  it('round-trips every tab through query parameters', () => {
    const compare = { indicator: 'xx-population/population', places: ['XX', 'XX1', 'XX_11'] };
    const correlation = {
      x: 'xx-population/population',
      xPeriod: '2024',
      y: 'xx-gdp/gdp',
      yPeriod: '2023-Q4',
      level: 'lau',
      place: 'XX1',
      z: 'xx-doctors/doctors',
      zPeriod: '2022',
      xFrom: '2014',
      yFrom: null,
      zFrom: '2020',
      lag: -2,
      logX: true,
      logY: false,
      logZ: true,
      size: true,
      xOp: 'share',
      xWith: 'xx-population/total',
      xWithPeriod: '2021',
      yOp: 'over',
      yWith: 'xx-population/population',
      yWithPeriod: null,
      zOp: null,
      zWith: null,
      zWithPeriod: null,
    };
    const groups = {
      indicator: 'xx-money/paid',
      period: '2024',
      level: 'lau',
      by: 'xx-mayor/party',
      byPeriod: '2020',
      values: 'capita',
      within: true,
      match: true,
    };
    const links = {
      level: 'nuts3',
      categories: ['health', 'economy'],
      survive: true,
      within: false,
      change: false,
      sort: 'partial',
    };
    const gaps = {
      indicator: 'xx-gdp/gdp',
      level: 'nuts3',
      measure: 'cv',
      period: '2022',
      catchUp: true,
      from: '2012',
      change: 'pct',
      weighted: true,
      theme: 'economy',
    };
    const params = toQueryParams(
      'correlation3d',
      compare,
      correlation,
      groups,
      links,
      parseMatrix({}),
      gaps,
    );
    expect(params).toEqual({
      dicity: null,
      difrom: null,
      diind: null,
      diperiod: null,
      dishow: null,
      ditowns: null,
      clind: null,
      cllevel: null,
      clperiod: null,
      clp: null,
      soind: null,
      solevel: null,
      soperiod: null,
      sodir: null,
      soplace: null,
      rmode: null,
      rlevel: null,
      rind: null,
      rcat: null,
      rgrade: null,
      rsort: null,
      ry: null,
      rx: null,
      rwithin: null,
      rctl: null,
      gapind: 'xx-gdp/gdp',
      gaplevel: 'nuts3',
      gapmeasure: 'cv',
      gapperiod: '2022',
      gapcatch: '1',
      gapfrom: '2012',
      gapchange: 'pct',
      gapw: '1',
      gtheme: 'economy',
      gind: 'xx-money/paid',
      gperiod: '2024',
      glevel: 'lau',
      gby: 'xx-mayor/party',
      gbyperiod: '2020',
      gvalues: 'capita',
      gwithin: '1',
      gmatch: '1',
      llevel: 'nuts3',
      lcat: 'health,economy',
      lsurvive: '1',
      lwithin: null,
      lchange: null,
      cview: null,
      mcat: null,
      mind: null,
      mlevel: null,
      mperiod: null,
      lsort: 'partial',
      tab: 'correlation3d',
      indicator: 'xx-population/population',
      places: 'XX,XX1,XX_11',
      others: null,
      x: 'xx-population/population',
      xperiod: '2024',
      y: 'xx-gdp/gdp',
      yperiod: '2023-Q4',
      level: 'lau',
      cplace: 'XX1',
      z: 'xx-doctors/doctors',
      zperiod: '2022',
      xfrom: '2014',
      yfrom: null,
      zfrom: '2020',
      lag: '-2',
      logx: '1',
      logy: null,
      logz: '1',
      size: '1',
      xop: 'share',
      xwith: 'xx-population/total',
      xwithperiod: '2021',
      yop: 'over',
      ywith: 'xx-population/population',
      ywithperiod: null,
      zop: null,
      zwith: null,
      zwithperiod: null,
    });
    const query: AnalyticsQuery = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== null),
    );
    expect(parseTab(query.tab)).toBe('correlation3d');
    expect(parseCompare(query)).toEqual(compare);
    expect(parseCorrelation(query)).toEqual(correlation);
    expect(parseGroups(query)).toEqual(groups);
    expect(parseLinks(query)).toEqual(links);
    expect(parseGaps(query)).toEqual(gaps);
  });

  it('leaves out what is not set, and keeps an explicitly empty place list', () => {
    const params = toQueryParams(
      'compare',
      { indicator: null, places: null },
      parseCorrelation({}),
      parseGroups({}),
      parseLinks({}),
    );
    expect(params).toEqual({
      dicity: null,
      difrom: null,
      diind: null,
      diperiod: null,
      dishow: null,
      ditowns: null,
      clind: null,
      cplace: null,
      cllevel: null,
      clperiod: null,
      clp: null,
      soind: null,
      solevel: null,
      soperiod: null,
      sodir: null,
      soplace: null,
      rmode: null,
      rlevel: null,
      rind: null,
      rcat: null,
      rgrade: null,
      rsort: null,
      ry: null,
      rx: null,
      rwithin: null,
      rctl: null,
      gapind: null,
      gaplevel: null,
      gapmeasure: null,
      gapperiod: null,
      gapcatch: null,
      gapfrom: null,
      gapchange: null,
      gapw: null,
      gtheme: null,
      gind: null,
      gperiod: null,
      glevel: null,
      gby: null,
      gbyperiod: null,
      gvalues: null,
      gwithin: null,
      gmatch: null,
      llevel: null,
      lcat: null,
      lsurvive: null,
      lwithin: null,
      lchange: null,
      cview: null,
      mcat: null,
      mind: null,
      mlevel: null,
      mperiod: null,
      lsort: null,
      tab: 'compare',
      indicator: null,
      places: null,
      others: null,
      x: null,
      xperiod: null,
      y: null,
      yperiod: null,
      level: null,
      z: null,
      zperiod: null,
      xfrom: null,
      yfrom: null,
      zfrom: null,
      lag: null,
      logx: null,
      logy: null,
      logz: null,
      size: null,
      xop: null,
      xwith: null,
      xwithperiod: null,
      yop: null,
      ywith: null,
      ywithperiod: null,
      zop: null,
      zwith: null,
      zwithperiod: null,
    });
    expect(parseCompare({})).toEqual({ indicator: null, places: null });
    expect(parseCompare({ indicator: '', places: '' })).toEqual({ indicator: null, places: [] });
    expect(
      toQueryParams(
        'compare',
        { indicator: null, places: [] },
        parseCorrelation({}),
        parseGroups({}),
        parseLinks({}),
      ).places,
    ).toBe('');
    expect(parseCorrelation({})).toEqual({
      x: null,
      xPeriod: null,
      y: null,
      yPeriod: null,
      level: null,
      place: null,
      z: null,
      zPeriod: null,
      xFrom: null,
      yFrom: null,
      zFrom: null,
      lag: null,
      logX: false,
      logY: false,
      logZ: false,
      size: false,
      xOp: null,
      xWith: null,
      xWithPeriod: null,
      yOp: null,
      yWith: null,
      yWithPeriod: null,
      zOp: null,
      zWith: null,
      zWithPeriod: null,
    });
    expect(parseCorrelation({ level: '' }).level).toBeNull();
  });

  it('writes a computed axis only with its operation (ADR-0092)', () => {
    const params = toQueryParams(
      'correlation',
      { indicator: null, places: null },
      { ...parseCorrelation({}), xOp: null, xWith: 'xx-population/population', yOp: 'over' },
      parseGroups({}),
      parseLinks({}),
    );
    expect([params.xop, params.xwith, params.yop]).toEqual([null, null, 'over']);
  });

  it('reads on/off options only as "1", and a lag only as a whole number of years', () => {
    expect(parseCorrelation({ logx: '1', logy: 'yes', size: 'true' })).toEqual(
      expect.objectContaining({ logX: true, logY: false, size: false }),
    );
    expect(parseLag('3')).toBe(3);
    expect(parseLag('-2')).toBe(-2);
    expect(parseLag('+1')).toBe(1);
    expect(parseLag('0')).toBe(0);
    expect(parseLag('1.5')).toBeNull();
    expect(parseLag('two')).toBeNull();
    expect(parseLag('')).toBeNull();
    expect(parseLag(undefined)).toBeNull();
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
