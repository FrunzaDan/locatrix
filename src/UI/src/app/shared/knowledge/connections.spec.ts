import { IndicatorDefinition } from '../../interfaces/catalog';
import { KnowledgeArtifact } from '../../interfaces/knowledge';
import { PlaceArtifact } from '../../interfaces/place';
import { TEST_LINKS } from '../../testing/test-links';
import { connectionsOf, knowledgeIndex, KnownIndicator, patternFit, valueIn } from './connections';

const indicator = (id: string, more: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  id,
  name: id,
  unit: 'u',
  aggregation: 'none',
  decimals: 1,
  derivedLevels: [],
  ...more,
});

const KNOWN: Readonly<Record<string, KnownIndicator>> = {
  'beds/total': { indicator: indicator('total'), sourceIds: ['ins'] },
  'beds/surgery': { indicator: indicator('surgery'), sourceIds: ['ins'] },
  'beds/rooms': { indicator: indicator('rooms'), sourceIds: ['ins'] },
  'ministry/beds': { indicator: indicator('beds'), sourceIds: ['ministry'] },
  'rates/beds_per_1000': { indicator: indicator('beds_per_1000'), sourceIds: ['ins', 'domicile'] },
  'people/n': { indicator: indicator('n'), sourceIds: ['domicile'] },
  'crimes/rate': {
    indicator: indicator('rate', { sensitivity: 'justice' }),
    sourceIds: ['police'],
  },
  'votes/turnout': {
    indicator: indicator('turnout', { sensitivity: 'civic' }),
    sourceIds: ['aep'],
  },
};
const known = (key: string) => KNOWN[key];

const FILE: KnowledgeArtifact = {
  schemaVersion: 5,
  version: '20260101-abcdef12',
  countryCode: 'XX',
  concepts: [
    {
      id: 'beds',
      name: { en: 'Beds' },
      description: { en: 'Beds.' },
      lead: ['rates/beds_per_1000', 'beds/total'],
      indicators: [
        'beds/rooms',
        'beds/surgery',
        'beds/total',
        'ministry/beds',
        'rates/beds_per_1000',
        'retired/beds',
      ],
    },
  ],
  relations: [
    { kind: 'made-from', relations: [{ from: 'rates/beds_per_1000', to: 'beds/total' }] },
    { kind: 'divided-by', relations: [{ from: 'rates/beds_per_1000', to: 'people/n' }] },
    { kind: 'part-of', relations: [{ from: 'beds/surgery', to: 'beds/total' }] },
    {
      kind: 'same-thing',
      relations: [{ from: 'beds/total', to: 'ministry/beds', level: 'nuts3', ref: 'check' }],
    },
    { kind: 'asked-with', relations: [{ from: 'crimes/rate', to: 'votes/turnout', ref: 'q' }] },
    { kind: 'a-later-kind', relations: [{ from: 'beds/total', to: 'people/n' }] },
  ],
  themes: [],
};

const shape = (key: string, level: string | null = null) =>
  connectionsOf(knowledgeIndex(FILE, undefined), key, known, level).map(
    (g) => [g.kind, g.items.map((i) => i.key)] as const,
  );

describe('connections (ADR-0100)', () => {
  it('groups an indicator’s connections, each other indicator once, and skips a kind it does not know', () => {
    expect(shape('beds/total')).toEqual([
      ['other-source', ['ministry/beds']],
      ['parts', ['beds/surgery']],
      ['used-in', ['rates/beds_per_1000']],
      ['same-concept', ['beds/rooms']],
    ]);
  });

  it('reads a relation from its other end', () => {
    expect(shape('rates/beds_per_1000')).toEqual([
      ['other-source', ['ministry/beds']],
      ['made-from', ['beds/total', 'people/n']],
      ['same-concept', ['beds/rooms', 'beds/surgery']],
    ]);
    expect(shape('beds/surgery')[1]).toEqual(['part-of', ['beds/total']]);
    expect(shape('people/n')).toEqual([['used-in', ['rates/beds_per_1000']]]);
  });

  it('never joins justice with civic, nor names an indicator the catalog does not list', () => {
    expect(shape('crimes/rate')).toEqual([]);
    expect(shape('retired/beds')).toEqual([]);
    expect(shape('beds/total').flatMap(([, keys]) => keys)).not.toContain('retired/beds');
  });

  it('takes the patterns of the country from links.json, strongest first, at the level asked', () => {
    const all = (): KnownIndicator => ({ indicator: indicator('x'), sourceIds: ['s'] });
    const index = knowledgeIndex({ ...FILE, concepts: [], relations: [] }, TEST_LINKS);
    const [group] = connectionsOf(index, 'xx-schools/schools', all, 'nuts3');
    expect(group.kind).toBe('goes-with');
    expect(group.items.map((c) => c.key)).toEqual([
      'xx-income/income',
      'xx-doctors/doctors',
      'xx-population/population',
    ]);
    expect(group.items[0].periods).toEqual({ own: '2024', other: '2024' });
    expect(connectionsOf(index, 'xx-schools/schools', all, 'lau')).toEqual([]);
    // Another country's level is not read.
    expect(connectionsOf(index, 'xx-a/a', all)).toEqual([]);
  });

  it('takes each side’s middle in the order the pattern is read', () => {
    const all = (): KnownIndicator => ({ indicator: indicator('x'), sourceIds: ['s'] });
    const [link] = TEST_LINKS.levels[1].links;
    const file = {
      ...TEST_LINKS,
      levels: [
        {
          ...TEST_LINKS.levels[1],
          links: [{ ...link, middleX: { low: 1, high: 2 }, middleY: { low: 8, high: 9 } }],
        },
      ],
    };
    const index = knowledgeIndex({ ...FILE, concepts: [], relations: [] }, file);
    const middle = (key: string) => connectionsOf(index, key, all)[0].items[0].middle;
    expect(middle('xx-doctors/doctors')).toEqual({
      own: { low: 1, high: 2 },
      other: { low: 8, high: 9 },
    });
    expect(middle('xx-income/income')).toEqual({
      own: { low: 8, high: 9 },
      other: { low: 1, high: 2 },
    });
  });

  it('reads a place’s value in a year from its file', () => {
    const file: Pick<PlaceArtifact, 'datasets'> = {
      datasets: [
        {
          id: 'beds',
          version: 'v',
          periods: ['2021', '2024', '2025'],
          indicators: [{ id: 'total', values: [0, null, 7], flags: [null, null, 'p'] }],
        },
      ],
    };
    const ref = { datasetId: 'beds', indicatorId: 'total' };
    expect(valueIn(file, ref, '2021')).toEqual({ value: 0, flag: null });
    expect(valueIn(file, ref, '2025')).toEqual({ value: 7, flag: 'p' });
    expect(valueIn(file, ref, '2024')).toBeUndefined();
    expect(valueIn(file, ref, '2020')).toBeUndefined();
    expect(valueIn(file, { datasetId: 'x', indicatorId: 'y' }, '2021')).toBeUndefined();
    expect(valueIn(undefined, ref, '2021')).toBeUndefined();
  });

  describe('whether a place follows a pattern', () => {
    const middle = { own: { low: 40, high: 60 }, other: { low: 4, high: 6 } };
    const fit = (rho: number, own: number | undefined, other: number | undefined) =>
      patternFit(
        { link: { ...TEST_LINKS.levels[1].links[0], spearmanRho: rho }, middle },
        own,
        other,
      );

    it('compares the side of the middle each value is on', () => {
      expect(fit(0.7, 80, 9)).toBe('follows');
      expect(fit(0.7, 20, 1)).toBe('follows');
      expect(fit(0.7, 80, 1)).toBe('differs');
      expect(fit(-0.7, 80, 1)).toBe('follows');
      expect(fit(-0.7, 80, 9)).toBe('differs');
      expect(fit(0.7, 60, 1)).toBe('middle');
      expect(fit(0.7, 80, 5)).toBe('middle');
    });

    it('says nothing without a value in the pattern’s year or without the middles', () => {
      expect(fit(0.7, undefined, 9)).toBeNull();
      expect(fit(0.7, 80, undefined)).toBeNull();
      expect(patternFit({ link: TEST_LINKS.levels[1].links[0], middle: null }, 80, 9)).toBeNull();
    });
  });
});
