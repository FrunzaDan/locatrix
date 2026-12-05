import {
  filterGallery,
  GalleryItem,
  markParts,
  matchesSearch,
  OTHER_THEME,
  searchTerms,
  stepFrom,
  surprisePick,
  themeCounts,
} from './correlation-gallery';

function item(
  id: string,
  theme: GalleryItem['theme'],
  extra: Partial<GalleryItem> = {},
): GalleryItem {
  return {
    id,
    title: `Title ${id}`,
    question: `Question ${id}?`,
    theme,
    themeLabel: theme === OTHER_THEME ? 'Other' : theme,
    searchable: [],
    ...extra,
  };
}

describe('correlation gallery', () => {
  const items = [
    item('a', 'health'),
    item('b', OTHER_THEME),
    item('c', 'people'),
    item('d', 'health'),
  ];

  it('counts the themes that have examples, in the themes’ order, Other last', () => {
    expect(themeCounts(items)).toEqual([
      { id: 'people', label: 'people', count: 1 },
      { id: 'health', label: 'health', count: 2 },
      { id: OTHER_THEME, label: 'Other', count: 1 },
    ]);
    expect(themeCounts([])).toEqual([]);
  });

  it('folds search words and drops empty and repeated ones', () => {
    expect(searchTerms('  Brașov  ȘCOALĂ brasov ')).toEqual(['brasov', 'scoala']);
    expect(searchTerms('   ')).toEqual([]);
  });

  it('matches every word against the texts, the indicators, the datasets and the theme', () => {
    const doctors = item('x', 'health', {
      title: 'Doctors where people live',
      question: 'Do towns with more people have more doctors?',
      themeLabel: 'Sănătate',
      searchable: ['Medici', 'Personal medical (INS)'],
    });
    expect(matchesSearch(doctors, [])).toBe(true);
    expect(matchesSearch(doctors, searchTerms('towns DOCTORS'))).toBe(true);
    expect(matchesSearch(doctors, searchTerms('sanatate'))).toBe(true);
    expect(matchesSearch(doctors, searchTerms('medical ins'))).toBe(true);
    expect(matchesSearch(doctors, searchTerms('doctors schools'))).toBe(false);
  });

  it('filters by theme and search together, keeping the order', () => {
    expect(filterGallery(items, null, []).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterGallery(items, 'health', []).map((i) => i.id)).toEqual(['a', 'd']);
    expect(filterGallery(items, 'health', searchTerms('title d')).map((i) => i.id)).toEqual(['d']);
    expect(filterGallery(items, OTHER_THEME, []).map((i) => i.id)).toEqual(['b']);
  });

  it('steps to the previous and next example, without wrapping', () => {
    expect(stepFrom(items, 'b', 1)?.id).toBe('c');
    expect(stepFrom(items, 'b', -1)?.id).toBe('a');
    expect(stepFrom(items, 'd', 1)).toBeNull();
    expect(stepFrom(items, 'a', -1)).toBeNull();
    // Not in the list (another theme, or no example shown): next is the first, previous the last.
    expect(stepFrom(items, null, 1)?.id).toBe('a');
    expect(stepFrom(items, 'zz', -1)?.id).toBe('d');
    expect(stepFrom([], null, 1)).toBeNull();
  });

  it('surprises with another example than the current one', () => {
    expect(surprisePick(items, 'a', () => 0)?.id).toBe('b');
    expect(surprisePick(items, 'a', () => 0.999)?.id).toBe('d');
    expect(surprisePick(items, null, () => 0)?.id).toBe('a');
    expect(surprisePick([items[0]], 'a')).toBeNull();
    for (let i = 0; i < 20; i++) {
      expect(surprisePick(items, 'c')?.id).not.toBe('c');
    }
  });

  it('marks the parts of a text that match a search word, ignoring case and diacritics', () => {
    const parts = markParts('Medici în Brașov și brașov', searchTerms('brasov in'));
    expect(parts.map((p) => p.text).join('')).toBe('Medici în Brașov și brașov');
    expect(parts.filter((p) => p.marked).map((p) => p.text)).toEqual(['în', 'Brașov', 'brașov']);
    // Overlapping words merge into one mark.
    expect(markParts('doctors', ['doc', 'ctor'])).toEqual([
      { text: 'doctor', marked: true },
      { text: 's', marked: false },
    ]);
    expect(markParts('plain', [])).toEqual([{ text: 'plain', marked: false }]);
    expect(markParts('', ['a'])).toEqual([]);
  });
});
