import { testPlaceContents, testPlaceFile } from '../../testing/place-fixture';
import { PlacePartsError, wholePlace } from './place-parts';

describe('wholePlace (contract 5)', () => {
  const north = testPlaceFile('XX1')!;

  it('writes the text of a contract 4 place file: the entries in the place of the path, nothing else changed', () => {
    const { contentsPath, disclaimer, peers, neighbours, datasets, missing, ...head } = north;
    expect(contentsPath).toBe('places/XX/contents.json');
    const entry = (id: string) => ({ type: 'dataset', id, title: id, sources: ['src'] });
    expect(JSON.stringify(wholePlace(north, testPlaceContents()))).toBe(
      JSON.stringify({
        ...head,
        contents: ['xx-population', 'xx-income', 'xx-doctors'].map(entry),
        disclaimer,
        peers,
        neighbours,
        datasets,
        missing,
      }),
    );
    // Only the place's own datasets.
    expect(
      wholePlace(testPlaceFile('XX2')!, testPlaceContents()).contents.map((c) => c.id),
    ).toEqual(['xx-population']);
  });

  it('takes only the notes of the indicators the place has, at its level', () => {
    const contents = testPlaceContents();
    const noted = {
      ...contents,
      contents: contents.contents.map((c) =>
        c.id === 'xx-population'
          ? {
              ...c,
              computed: [
                { indicator: 'population', level: 'nuts3' as const, note: 'counties summed' },
                { indicator: 'population', level: 'country' as const, note: 'country summed' },
                { indicator: 'density', note: 'computed: a ÷ b' },
                { indicator: 'population', note: 'by formula' },
              ],
            }
          : c,
      ),
    };
    const whole = wholePlace(north, noted);
    expect(whole.contents[0].computed).toEqual(['counties summed', 'by formula']);
    expect('computed' in whole.contents[1]).toBe(false);
  });

  it('goes with its own entry when the contents hold those of two builds, and fails without it', () => {
    const next = testPlaceContents('20270101-bbbbbbbb');
    const own = testPlaceContents();
    const both = { ...next, contents: [...next.contents, ...own.contents] };
    expect(wholePlace(north, both)).toEqual(wholePlace(north, own));
    expect(() => wholePlace(north, next)).toThrow(PlacePartsError);
  });
});
