import { highlightSegments } from './highlight';

describe('highlightSegments', () => {
  it('returns one unmarked run without terms or without a match', () => {
    expect(highlightSegments('Population', [])).toEqual([{ text: 'Population', match: false }]);
    expect(highlightSegments('Population', ['xyz'])).toEqual([
      { text: 'Population', match: false },
    ]);
  });

  it('marks every match, ignoring case, and keeps the original text', () => {
    expect(highlightSegments('Population by region, population', ['population'])).toEqual([
      { text: 'Population', match: true },
      { text: ' by region, ', match: false },
      { text: 'population', match: true },
    ]);
  });

  it('merges overlapping and touching matches and treats terms literally', () => {
    expect(highlightSegments('abcd', ['ab', 'bc'])).toEqual([
      { text: 'abc', match: true },
      { text: 'd', match: false },
    ]);
    expect(highlightSegments('a.b and axb', ['a.b'])).toEqual([
      { text: 'a.b', match: true },
      { text: ' and axb', match: false },
    ]);
  });

  it('ignores diacritics and marks the original letters, precomposed or decomposed', () => {
    expect(highlightSegments('Rata șomajului', ['somaj'])).toEqual([
      { text: 'Rata ', match: false },
      { text: 'șomaj', match: true },
      { text: 'ului', match: false },
    ]);
    // A cedilla term finds a comma-below letter.
    expect(highlightSegments('Șomaj și ocupare', ['şi'])).toEqual([
      { text: 'Șomaj ', match: false },
      { text: 'și', match: true },
      { text: ' ocupare', match: false },
    ]);
    // "s" + combining comma below: the mark stays with its letter.
    const decomposed = 'Ias\u0326i';
    expect(highlightSegments(decomposed, ['iasi'])).toEqual([{ text: decomposed, match: true }]);
    expect(highlightSegments(decomposed, ['as'])).toEqual([
      { text: 'I', match: false },
      { text: 'as\u0326', match: true },
      { text: 'i', match: false },
    ]);
  });
});
