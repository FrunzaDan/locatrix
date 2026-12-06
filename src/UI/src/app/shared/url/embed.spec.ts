import { embedQueryString, embedSnippet, pageUrl } from './embed';

describe('embed links', () => {
  it('writes the parameters that are set, Explore’s first, then the value view’s', () => {
    expect(
      embedQueryString({
        dataset: 'd',
        indicator: 'i',
        level: 'nuts3',
        period: '2024',
        place: 'RO121',
        values: 'change',
        from: '2020',
      }),
    ).toBe('dataset=d&indicator=i&level=nuts3&period=2024&place=RO121&values=change&from=2020');
  });

  it('leaves out what is empty or missing', () => {
    expect(embedQueryString({ dataset: 'd', indicator: null, period: '' })).toBe('dataset=d');
    expect(embedQueryString({})).toBe('');
  });

  it('encodes a population key', () => {
    expect(embedQueryString({ values: 'capita', pop: 'ro-pop/population' })).toBe(
      'values=capita&pop=ro-pop%2Fpopulation',
    );
  });

  it('builds absolute page URLs from the base href', () => {
    expect(pageUrl('https://x.test/en/', 'explore', 'dataset=d')).toBe(
      'https://x.test/en/explore?dataset=d',
    );
    expect(pageUrl('https://x.test/app/ro/', 'embed/map')).toBe('https://x.test/app/ro/embed/map');
  });

  it('frames the embedded map with a title and the current base', () => {
    const snippet = embedSnippet('https://x.test/en/', 'dataset=a&indicator=b', 'A "map" <x>');
    expect(snippet).toContain('src="https://x.test/en/embed/map?dataset=a&amp;indicator=b"');
    expect(snippet).toContain('title="A &quot;map&quot; &lt;x>"');
    expect(snippet.startsWith('<iframe')).toBe(true);
    expect(snippet.endsWith('</iframe>')).toBe(true);
  });
});
