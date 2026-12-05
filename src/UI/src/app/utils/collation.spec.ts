import { nameCompare } from './collation';

describe('nameCompare', () => {
  it('sorts by the given locale, Romanian putting Ș after S and before T', () => {
    const names = ['Târgu', 'Șimleu', 'Sibiu', 'Satu'];
    expect([...names].sort(nameCompare('ro'))).toEqual(['Satu', 'Sibiu', 'Șimleu', 'Târgu']);
  });

  it('falls back to the default order without a locale', () => {
    expect(['b', 'a'].sort(nameCompare(undefined))).toEqual(['a', 'b']);
  });
});
