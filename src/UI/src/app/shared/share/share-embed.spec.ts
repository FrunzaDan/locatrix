import { chartEmbedQuery, chartEmbedSnippet, chartEmbedUrl, readChartParams } from './share-embed';

const PARAMS = { place: 'RO_1017', dataset: 'ins-pop', indicator: 'population' };

describe('chart embed address', () => {
  it('writes place, dataset, indicator in that order', () => {
    expect(chartEmbedQuery(PARAMS)).toBe('place=RO_1017&dataset=ins-pop&indicator=population');
  });

  it('is absolute on the document base with the language folder, never a fixed host', () => {
    expect(chartEmbedUrl('https://example.org/ro/', PARAMS)).toBe(
      'https://example.org/ro/embed/chart?place=RO_1017&dataset=ins-pop&indicator=population',
    );
  });

  it('writes a frame with a title, a size and a lazy load, and escapes the attribute text', () => {
    const snippet = chartEmbedSnippet('https://example.org/en/', PARAMS, 'Pop "A" <b> & co');
    expect(snippet).toContain(
      '<iframe src="https://example.org/en/embed/chart?place=RO_1017&amp;dataset=ins-pop&amp;indicator=population"',
    );
    expect(snippet).toContain('title="Pop &quot;A&quot; &lt;b> &amp; co"');
    expect(snippet).toContain('width="100%" height="380"');
    expect(snippet).toContain('loading="lazy"></iframe>');
  });
});

describe('readChartParams', () => {
  it('needs all three, trimmed', () => {
    expect(readChartParams({ place: ' XX1 ', dataset: 'd', indicator: 'i' })).toEqual({
      place: 'XX1',
      dataset: 'd',
      indicator: 'i',
    });
    expect(readChartParams({ place: 'XX1', dataset: 'd' })).toBeNull();
    expect(readChartParams({ place: ' ', dataset: 'd', indicator: 'i' })).toBeNull();
  });
});
