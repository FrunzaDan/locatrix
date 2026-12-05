import {
  entryScore,
  firstChoices,
  indicatorEntries,
  IndicatorFacts,
  loadRecentIndicators,
  markMatches,
  parseRecentIndicators,
  PickerGroup,
  pushRecentIndicator,
  queryWords,
  RECENT_INDICATORS_KEY,
  RECENT_INDICATORS_LIMIT,
  recentChoices,
  resultCount,
  saveRecentIndicators,
  searchIndicators,
} from './indicator-search';

// Fictional indicators and datasets (the specs' country "XX"): names, groups and facts only.
const GROUPS: PickerGroup[] = [
  {
    label: 'Resident population',
    items: [
      { label: 'Population', value: 'pop/total' },
      { label: 'Population density', value: 'pop/density' },
    ],
  },
  {
    label: 'Unemployment',
    items: [
      { label: 'Unemployment rate', value: 'jobs/rate' },
      { label: 'Registered unemployed', value: 'jobs/registered' },
    ],
  },
  {
    label: 'Air quality',
    items: [{ label: 'Fine particles (PM2.5)', value: 'air/pm25' }],
  },
  {
    label: 'Places of Brașov kind',
    items: [{ label: 'Schools in Iași', value: 'edu/schools' }],
  },
];

const FACTS: Record<string, IndicatorFacts> = {
  'pop/total': { categories: ['Demographics'], others: ['persons', 'people', 'census'] },
  'pop/density': { categories: ['Demographics'], others: ['per km²', 'census'] },
  'jobs/rate': { categories: ['Labour', 'Economy'], others: ['percent', '%'] },
  'jobs/registered': { categories: ['Labour', 'Economy'], others: ['persons', 'people'] },
  'air/pm25': {
    dataset: 'Air quality stations',
    categories: ['Pollution', 'Environment'],
    others: ['µg/m³'],
  },
};

const entries = indicatorEntries(GROUPS, (v) => FACTS[v]);
const values = (query: string) =>
  searchIndicators(entries, query).flatMap((g) => g.items.map((i) => i.value));

describe('indicator search', () => {
  it('lists every group in the pages’ order for a blank query', () => {
    const groups = searchIndicators(entries, '   ');
    expect(groups.map((g) => g.label)).toEqual(GROUPS.map((g) => g.label));
    expect(resultCount(groups)).toBe(6);
    expect(groups[0].items[1].segments).toEqual([{ text: 'Population density', match: false }]);
  });

  it('ranks a name match before a dataset, a category, then a unit or tag match', () => {
    // "population" is in two names (prefix) and in a group label.
    expect(values('population')).toEqual(['pop/total', 'pop/density']);
    // "economy" only in a (parent) category.
    expect(values('economy')).toEqual(['jobs/rate', 'jobs/registered']);
    // "people": a unit word, found after nothing better.
    expect(values('people')).toEqual(['pop/total', 'jobs/registered']);
    // "unemploy": the names first (prefix of "Unemployment rate", word start in "Registered unemployed").
    expect(values('unemploy')).toEqual(['jobs/rate', 'jobs/registered']);
    // "stations": only the dataset title passed in the facts.
    expect(values('stations')).toEqual(['air/pm25']);
  });

  it('orders the groups by their best match and keeps each group whole', () => {
    // "pe" only starts units ("persons", "per km²", "percent"): equal ranks keep the pages' order.
    expect(searchIndicators(entries, 'pe').map((g) => g.label)).toEqual([
      'Resident population',
      'Unemployment',
    ]);
    const mixed = searchIndicators(
      indicatorEntries(
        [
          { label: 'A', items: [{ label: 'Rate of things', value: 'a/1' }] },
          { label: 'B', items: [{ label: 'Things', value: 'b/1' }] },
        ],
        () => undefined,
      ),
      'things',
    );
    expect(mixed.map((g) => g.label)).toEqual(['B', 'A']);
  });

  it('needs every word, anywhere in the texts', () => {
    expect(values('rate labour')).toEqual(['jobs/rate']);
    expect(values('density demographics')).toEqual(['pop/density']);
    expect(values('density economy')).toEqual([]);
  });

  it('puts the query as a phrase at the start of a name first', () => {
    const words = queryWords('population density');
    const density = entries.find((e) => e.value === 'pop/density')!;
    const total = entries.find((e) => e.value === 'pop/total')!;
    expect(entryScore(density, words)).toBeLessThan(0);
    expect(entryScore(total, words)).toBeNull();
  });

  it('ignores case and diacritics, both ways', () => {
    expect(values('IASI')).toEqual(['edu/schools']);
    expect(values('brasov')).toEqual(['edu/schools']);
    expect(values('ŞCOLI')).toEqual([]);
    expect(values('g/m³')).toEqual(['air/pm25']);
  });

  it('marks the matched words in labels, folded', () => {
    const [group] = searchIndicators(entries, 'brasov iasi');
    expect(group.items[0].segments).toEqual([
      { text: 'Schools in ', match: false },
      { text: 'Iași', match: true },
    ]);
    expect(group.segments).toEqual([
      { text: 'Places of ', match: false },
      { text: 'Brașov', match: true },
      { text: ' kind', match: false },
    ]);
    expect(markMatches('Population', ['pop', 'ion'])).toEqual([
      { text: 'Pop', match: true },
      { text: 'ulat', match: false },
      { text: 'ion', match: true },
    ]);
    expect(markMatches('', ['a'])).toEqual([{ text: '', match: false }]);
  });

  it('cuts the list after the first choices, keeping whole groups as they were', () => {
    const all = searchIndicators(entries, '');
    const three = firstChoices(all, 3);
    expect(three.map((g) => g.items.map((i) => i.value))).toEqual([
      ['pop/total', 'pop/density'],
      ['jobs/rate'],
    ]);
    expect(three[0]).toBe(all[0]);
    expect(three[1].key).toBe(all[1].key);
    expect(firstChoices(all, 0)).toEqual([]);
    expect(resultCount(firstChoices(all, 99))).toBe(6);
  });

  it('returns no group when nothing matches', () => {
    expect(searchIndicators(entries, 'zzz')).toEqual([]);
  });

  it('keys groups uniquely even when two have the same label', () => {
    const twins = indicatorEntries(
      [
        { label: 'Same', items: [{ label: 'One', value: 'a/1' }] },
        { label: 'Same', items: [{ label: 'Two', value: 'b/1' }] },
      ],
      () => undefined,
    );
    const keys = searchIndicators(twins, '').map((g) => g.key);
    expect(new Set(keys).size).toBe(2);
  });

  it('searches 1,500 indicators fast enough for every keystroke', () => {
    const many: PickerGroup[] = Array.from({ length: 150 }, (_, g) => ({
      label: `Dataset ${g} of somewhere`,
      items: Array.from({ length: 10 }, (_, i) => ({
        label: `Indicator ${g}-${i} about things`,
        value: `d${g}/i${i}`,
      })),
    }));
    const big = indicatorEntries(many, () => ({
      categories: ['Category', 'Parent'],
      others: ['persons', 'tag'],
    }));
    const start = performance.now();
    for (const q of ['i', 'in', 'ind', 'indi', 'indicator 1', 'things parent', 'zzz']) {
      searchIndicators(big, q);
    }
    expect((performance.now() - start) / 7).toBeLessThan(25);
  });
});

describe('recent indicators', () => {
  it('parses only lists of keys, never throws', () => {
    expect(parseRecentIndicators(null)).toEqual([]);
    expect(parseRecentIndicators('not json')).toEqual([]);
    expect(parseRecentIndicators('{"a":1}')).toEqual([]);
    expect(parseRecentIndicators('["a/1", 2, "", "a/1", "b/2"]')).toEqual(['a/1', 'b/2']);
    const long = JSON.stringify(['1', '2', '3', '4', '5', '6', '7']);
    expect(parseRecentIndicators(long)).toHaveLength(RECENT_INDICATORS_LIMIT);
  });

  it('puts the newest first, without copies, at most five', () => {
    let list: readonly string[] = [];
    for (const k of ['a', 'b', 'c', 'd', 'e', 'f', 'c']) {
      list = pushRecentIndicator(list, k);
    }
    expect(list).toEqual(['c', 'f', 'e', 'd', 'b']);
  });

  it('stores and loads under its one key; a blocked storage is ignored', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    saveRecentIndicators(storage, ['pop/total']);
    expect(store.get(RECENT_INDICATORS_KEY)).toBe('["pop/total"]');
    expect(loadRecentIndicators(storage)).toEqual(['pop/total']);
    const blocked = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => saveRecentIndicators(blocked, ['x'])).not.toThrow();
    expect(loadRecentIndicators(blocked)).toEqual([]);
    expect(loadRecentIndicators(undefined)).toEqual([]);
  });

  it('keeps only the recent keys the picker still offers, in recent order', () => {
    const shown = recentChoices(['gone/1', 'jobs/rate', 'pop/total'], entries);
    expect(shown.map((e) => [e.value, e.groupLabel])).toEqual([
      ['jobs/rate', 'Unemployment'],
      ['pop/total', 'Resident population'],
    ]);
  });
});
