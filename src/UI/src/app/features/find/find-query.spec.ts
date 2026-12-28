import {
  decimalsOf,
  FindCondition,
  FindParseContext,
  MAX_CONDITIONS,
  parseFindQuery,
  parseNumber,
  writeCondition,
  writeFindQuery,
} from './find-query';

const context = (overrides: Partial<FindParseContext> = {}): FindParseContext => ({
  levels: ['nuts3', 'lau'],
  defaultLevel: 'lau',
  known: (d, i) => d.startsWith('xx-') && i !== 'gone',
  offered: (d, i, level) => !(d === 'xx-counties' && level === 'lau') && i !== 'party',
  opOffered: (d, _i, op) => !(d === 'xx-local' && op === 'gt-country'),
  mayJoin: (kept, _d, i) => !(i === 'crimes' && kept.some((k) => k.indicatorId === 'ethnic')),
  ...overrides,
});

describe('find-query', () => {
  it('writes conditions as dataset.indicator:op[:number], joined with commas', () => {
    const conditions: FindCondition[] = [
      { datasetId: 'xx-jobs', indicatorId: 'rate', op: 'gt', value: 5.5 },
      { datasetId: 'xx-pop', indicatorId: 'population', op: 'top-tenth' },
      { datasetId: 'xx-pop', indicatorId: 'population', op: 'lt', value: -3 },
    ];
    expect(writeCondition(conditions[0])).toBe('xx-jobs.rate:gt:5.5');
    expect(writeFindQuery('lau', conditions)).toEqual({
      level: 'lau',
      c: 'xx-jobs.rate:gt:5.5,xx-pop.population:top-tenth,xx-pop.population:lt:-3',
    });
    expect(writeFindQuery(null, [])).toEqual({});
    expect(writeFindQuery('lau', [], 'L1:25')).toEqual({ level: 'lau', near: 'L1:25' });
  });

  it('round-trips a search through the address', () => {
    const conditions: FindCondition[] = [
      { datasetId: 'xx-jobs', indicatorId: 'rate', op: 'lt-parent' },
      { datasetId: 'xx-pop', indicatorId: 'population', op: 'gt', value: 1200 },
    ];
    const query = writeFindQuery('nuts3', conditions);
    const parsed = parseFindQuery(query['level'], query['c'], context());
    expect(parsed).toEqual({ level: 'nuts3', conditions, problems: [] });
  });

  it('opens on the default level, and names an unknown one', () => {
    expect(parseFindQuery(undefined, undefined, context()).level).toBe('lau');
    const parsed = parseFindQuery('mars', '', context());
    expect(parsed.level).toBe('lau');
    expect(parsed.problems).toEqual([{ kind: 'level', text: 'mars' }]);
  });

  it('leaves out each part it cannot use, with its problem', () => {
    const parsed = parseFindQuery(
      'lau',
      [
        'nonsense',
        'xx-jobs.gone:gt:1',
        'xx-counties.rate:top-tenth',
        'xx-jobs.rate:best',
        'xx-local.rate:gt-country',
        'xx-jobs.rate:gt',
        'xx-jobs.rate:gt:abc',
        'xx-jobs.rate:lt:7',
      ].join(','),
      context(),
    );
    expect(parsed.conditions).toEqual([
      { datasetId: 'xx-jobs', indicatorId: 'rate', op: 'lt', value: 7 },
    ]);
    expect(parsed.problems.map((p) => p.kind)).toEqual([
      'part',
      'indicator',
      'not-offered',
      'op',
      'op',
      'value',
      'value',
    ]);
  });

  it('never keeps a forbidden pair (ADR-0048)', () => {
    const parsed = parseFindQuery(
      'lau',
      'xx-census.ethnic:top-tenth,xx-justice.crimes:top-tenth',
      context(),
    );
    expect(parsed.conditions.map((c) => c.indicatorId)).toEqual(['ethnic']);
    expect(parsed.problems).toEqual([{ kind: 'forbidden', text: 'xx-justice.crimes' }]);
  });

  it('keeps at most five conditions and says how many more were left out', () => {
    const parts = Array.from({ length: MAX_CONDITIONS + 2 }, (_, i) => `xx-a.i${i}:top-tenth`);
    const parsed = parseFindQuery('lau', parts.join(','), context());
    expect(parsed.conditions).toHaveLength(MAX_CONDITIONS);
    expect(parsed.problems).toEqual([{ kind: 'too-many', count: 2 }]);
  });

  it('counts the decimals a number is written with', () => {
    expect([4, 0.75, -3.5, 1e-7, 1.5e-7, 1e21].map(decimalsOf)).toEqual([0, 2, 1, 7, 8, 0]);
  });

  it('reads only plain finite numbers', () => {
    expect(parseNumber('12.5')).toBe(12.5);
    expect(parseNumber('-3')).toBe(-3);
    expect(parseNumber('1e3')).toBe(1000);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('Infinity')).toBeNull();
    expect(parseNumber('0x10')).toBeNull();
    expect(parseNumber('5 %')).toBeNull();
  });
});
