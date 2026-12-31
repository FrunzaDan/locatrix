import {
  closestNames,
  CommandPlace,
  editDistance,
  matcher,
  matchRank,
  measuredPlaces,
  ranked,
} from './command-match';

const county = (name: string): CommandPlace => ({
  id: `C-${name}`,
  name,
  label: name,
  detail: 'County',
  coarse: true,
});
const town = (name: string, bare: string): CommandPlace => ({
  id: `T-${name}`,
  name,
  label: name,
  detail: 'Sibiu',
  coarse: false,
  town: bare,
});

describe('measuredPlaces', () => {
  it('puts a town before the county of its name, and says which one is the county', () => {
    const found = measuredPlaces([
      county('Sibiu'),
      town('Oraș Ocna Sibiului', 'ocna sibiului'),
      town('Municipiul Sibiu', 'sibiu'),
    ]);
    expect(found.map((p) => p.label)).toEqual([
      'Municipiul Sibiu',
      'Sibiu (county)',
      'Oraș Ocna Sibiului',
    ]);
  });

  it('keeps the order where no town has the county’s name', () => {
    const found = measuredPlaces([county('Alba'), town('Municipiul Alba Iulia', 'alba iulia')]);
    expect(found.map((p) => p.label)).toEqual(['Alba (county)', 'Municipiul Alba Iulia']);
  });
});

describe('matching with typos', () => {
  it('forgives one typo per four letters of each typed word, against a word or its start', () => {
    const rank = (query: string) => matchRank(query, 'Rata șomajului înregistrat');
    expect(rank('somjaului')).toBe(6); // two neighbours swapped
    expect(rank('șomajlui')).toBe(6); // a letter missing
    expect(rank('sommajului')).toBe(6); // a letter too many
    expect(rank('inregsit')).toBe(6); // near the start of a longer word
    expect(rank('rate somjaului')).toBe(6); // each word near one of the name's
    expect(rank('smojalui')).toBeNull(); // three typos in eight letters
    expect(rank('rta')).toBeNull(); // too short for a typo
    expect(rank('rta somajului')).toBeNull();
    // Shorter than the typed word by as many letters as it may miss, then by one more.
    expect(matchRank('populations', 'Populatio')).toBe(6);
    expect(matchRank('populations', 'Populati')).toBeNull();
  });

  it('orders by rank, then as given, with the second text after every match of the first', () => {
    const items = [
      { name: 'Density', group: 'Population' },
      { name: 'Popualtion change', group: 'Census' },
      { name: 'Resident population', group: 'Census' },
      { name: 'Births', group: 'Population' },
      { name: 'Population by age', group: 'Census' },
      { name: 'Area', group: 'Land' },
      { name: 'Population', group: 'Census' },
      { name: 'Population by sex', group: 'Census' },
    ];
    const named = (query: string | ReturnType<typeof matcher>, limit?: number) =>
      ranked(
        items,
        query,
        (i) => i.name,
        (i) => i.group,
        limit,
      ).map((i) => i.name);
    const order = [
      'Population',
      'Population by age',
      'Population by sex',
      'Resident population',
      'Popualtion change',
      'Density',
      'Births',
    ];
    expect(named('population')).toEqual(order);
    expect(named(matcher('population'), 3)).toEqual(order.slice(0, 3));
  });

  it('answers the same for a text asked again', () => {
    const rankOf = matcher('stasions');
    const texts = ['Fire stations', 'Hospitals', 'Stations', 'Fire stations', 'Hospitals'];
    expect(texts.map(rankOf)).toEqual([6, null, 6, 6, null]);
  });

  it('finds the closest names by the whole name, its start or one of its words', () => {
    const names = ['Birth rate', 'Water', 'Rates', 'Deaths', 'Rate of births', 'Rates'];
    expect(closestNames('ratse', names, 4)).toEqual([
      'Birth rate',
      'Rates',
      'Rate of births',
      'Water',
    ]);
  });

  it('counts insertions, deletions, substitutions and swaps', () => {
    expect(editDistance('abc', '')).toBe(3);
    expect(editDistance('ca', 'abc')).toBe(3);
    expect(editDistance('abcd', 'badc')).toBe(2);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});
