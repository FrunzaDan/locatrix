import { entryRank, matchRank, MatchRank, normaliseQuery, search, searchEntry } from './search';

describe('search', () => {
  const collator = new Intl.Collator('ro');

  it('ranks exact before prefix before word start before contains', () => {
    expect(matchRank('cluj', 'cluj')).toBe(MatchRank.Exact);
    expect(matchRank('cluj-napoca', 'cluj')).toBe(MatchRank.Prefix);
    expect(matchRank('municipiul cluj-napoca', 'napoca')).toBe(MatchRank.WordStart);
    expect(matchRank('municipiul cluj-napoca', 'apoca')).toBe(MatchRank.Contains);
    expect(matchRank('municipiul cluj-napoca', 'brasov')).toBeNull();
    // A later occurrence at a word start counts even when an earlier one is inside a word.
    expect(matchRank('valea vale', 'vale')).toBe(MatchRank.Prefix);
    expect(matchRank('ovale vale', 'vale')).toBe(MatchRank.WordStart);
  });

  it('ignores diacritics, case and extra spaces in the query', () => {
    expect(normaliseQuery('  FLOREȘTI   Cluj ')).toBe('floresti cluj');
    const entries = [searchEntry('a', 'Florești'), searchEntry('b', 'Brașov')];
    expect(search(entries, 'BRASOV', 8, collator).items).toEqual(['b']);
    expect(search(entries, 'floresti', 8, collator).items).toEqual(['a']);
  });

  it('finds nothing for an empty query', () => {
    expect(search([searchEntry('a', 'Alba')], '   ', 8, collator)).toEqual({ items: [], total: 0 });
  });

  it('orders by rank, then coarser levels first, then by name', () => {
    const entries = [
      searchEntry('commune', 'Albac', [], [], 3),
      searchEntry('town', 'Oraș Alba', [], [], 3),
      searchEntry('county', 'Alba', [], [], 2),
      searchEntry('city', 'Municipiul Alba Iulia', [], [], 3),
      searchEntry('village', 'Alba', [], [], 3),
      searchEntry('inside', 'Valbalba', [], [], 1),
    ];
    expect(search(entries, 'alba', 8, collator).items).toEqual([
      'county', // exact, coarser
      'village', // exact
      'commune', // prefix
      'city', // word start, alphabetical
      'town',
      'inside', // contains, even though its level is the coarsest
    ]);
  });

  it('puts matches in the name before matches in other texts', () => {
    const entries = [
      searchEntry('tagged', 'Registered jobless', ['unemployment']),
      searchEntry('named', 'Long-term unemployment rate'),
    ];
    expect(search(entries, 'unemployment', 8, collator).items).toEqual(['named', 'tagged']);
  });

  it('matches every word of a longer query against the name and its context', () => {
    const inCluj = searchEntry('cluj', 'Florești', [], ['Cluj', 'Municipality']);
    const inPrahova = searchEntry('prahova', 'Florești', [], ['Prahova', 'Municipality']);
    expect(search([inCluj, inPrahova], 'floresti cluj', 8, collator).items).toEqual(['cluj']);
    expect(entryRank(inCluj, 'floresti')).toBe(MatchRank.Exact);
    // Context alone never matches a one-word query, so a county name does not list all its municipalities.
    expect(entryRank(inCluj, 'cluj')).toBeNull();
    // Words of a longer query must start a word.
    expect(entryRank(inCluj, 'loresti cluj')).toBeNull();
  });

  it('ranks another name as the name itself', () => {
    const town = searchEntry('town', 'Municipiul Roman', [], [], 3, { names: ['Roman'] });
    const commune = searchEntry('commune', 'Românești', [], [], 3);
    expect(search([commune, town], 'roman', 1, collator).items).toEqual(['town']);
  });

  it('matches a word for the kind of thing beside the name, also with an ending', () => {
    const county = searchEntry('county', 'Cluj', [], [], 2, { kinds: ['județ', 'county', 'UAT'] });
    for (const query of ['județul Cluj', 'judetului cluj', 'Cluj county', 'jud cluj', 'uat cluj']) {
      expect(search([county], query, 8, collator).items, query).toEqual(['county']);
    }
    // The kind alone names nothing, and a longer word is another word.
    expect(entryRank(county, 'judetul')).toBeNull();
    expect(entryRank(county, 'judecatoria cluj')).toBeNull();
    expect(entryRank(county, 'uatul cluj')).toBeNull();
  });

  it('returns at most the limit and counts every match', () => {
    const entries = Array.from({ length: 20 }, (_, i) => searchEntry(i, `Place ${i}`));
    const result = search(entries, 'place', 8, collator);
    expect(result.items.length).toBe(8);
    expect(result.total).toBe(20);
  });

  it('searches 3,000 places quickly', () => {
    const entries = Array.from({ length: 3200 }, (_, i) =>
      searchEntry(i, `Comuna Valea ${i}`, [], ['Județ', 'Localitate'], 3),
    );
    const start = performance.now();
    for (let i = 0; i < 20; i++) {
      search(entries, 'valea 1', 8, collator);
    }
    expect((performance.now() - start) / 20).toBeLessThan(20);
  });
});
