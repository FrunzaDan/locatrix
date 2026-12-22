import { IndicatorDefinition } from '../../interfaces/catalog';
import { KnowledgeArtifact } from '../../interfaces/knowledge';
import { PlaceLatest } from '../../interfaces/place';
import { TEST_LINKS } from '../../testing/test-links';
import {
  Connection,
  connectionsOf,
  knowledgeIndex,
  KnownIndicator,
  patternFit,
  shareBelow,
} from './connections';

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

  describe('whether a place follows a pattern', () => {
    const latest = (percentile: number | undefined, period = '2024'): PlaceLatest => ({
      period,
      value: 1,
      of: 42,
      rank: 1,
      percentile,
    });
    const pattern = (rho: number): Connection => ({
      key: 'b/b',
      ref: { datasetId: 'b', indicatorId: 'b' },
      level: 'nuts3',
      periods: { own: '2024', other: '2023' },
      link: { ...TEST_LINKS.levels[1].links[0], spearmanRho: rho },
    });
    const fit = (rho: number, a: number | undefined, b: number, lowerIsBetter = false) =>
      patternFit(
        pattern(rho),
        { latest: latest(a), indicator: indicator('a') },
        {
          latest: latest(b, '2023'),
          indicator: indicator('b', lowerIsBetter ? { direction: 'lower-is-better' } : {}),
        },
      );

    it('compares the side of the middle each value is on', () => {
      expect(fit(0.7, 80, 90)).toBe('follows');
      expect(fit(0.7, 80, 10)).toBe('differs');
      expect(fit(-0.7, 80, 10)).toBe('follows');
      expect(fit(0.7, 55, 10)).toBe('middle');
    });

    it('turns a percentile of an indicator where lower is better into its height', () => {
      // Better than 90 % where lower is better: a low value.
      expect(fit(0.7, 80, 90, true)).toBe('differs');
      expect(shareBelow(latest(90), { direction: 'lower-is-better' })).toBe(10);
      expect(shareBelow({ ...latest(0), of: 5, tied: 4 }, {})).toBe(50);
    });

    it('says nothing of another period or of a value without a position', () => {
      expect(fit(0.7, undefined, 90)).toBeNull();
      expect(
        patternFit(
          pattern(0.7),
          { latest: latest(80, '2025'), indicator: indicator('a') },
          { latest: latest(90, '2023'), indicator: indicator('b') },
        ),
      ).toBeNull();
    });
  });
});
