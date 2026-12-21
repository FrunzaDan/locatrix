import { isForbiddenPair } from '../../shared/indicators/indicator-traits';
import { TEST_LINK_DATASETS, TEST_LINKS } from '../../testing/test-links';
import { allLinksLink, categoryLinks, correlationLink } from './category-links';

const categoryOf = (id: string) => TEST_LINK_DATASETS.find((d) => d.id === id)?.category ?? null;
const indicatorOf = (id: string) => TEST_LINK_DATASETS.find((d) => d.id === id)?.indicators[0];
const input = (scope: string[], extra = {}) => ({
  countryCode: 'XX',
  categoryOf,
  scope,
  forbidden: (a: { datasetId: string }, b: { datasetId: string }) =>
    isForbiddenPair(indicatorOf(a.datasetId), indicatorOf(b.datasetId)),
  ...extra,
});

describe('categoryLinks', () => {
  it('lists the links with another category, strongest first, this category first', () => {
    const links = categoryLinks(TEST_LINKS, input(['education']));
    expect(links.map((l) => [l.own.datasetId, l.other.datasetId, l.otherCategory])).toEqual([
      ['xx-schools', 'xx-income', 'economy'],
      ['xx-schools', 'xx-doctors', 'health'],
      ['xx-schools', 'xx-population', 'demographics'],
    ]);
    expect(links[0].level).toBe('nuts3');
  });

  it('keeps only the other country out, the per-category and total caps', () => {
    const links = categoryLinks(TEST_LINKS, input(['economy'], { perOther: 1 }));
    expect(links.map((l) => l.other.datasetId)).toEqual(['xx-doctors', 'xx-schools']);
    expect(categoryLinks(TEST_LINKS, input(['education'], { max: 1 }))).toHaveLength(1);
  });

  it('leaves out a link inside the scope and a forbidden pair', () => {
    // Health and education together: their link is inside the scope.
    const inside = categoryLinks(TEST_LINKS, input(['health', 'education']));
    expect(inside.some((l) => l.other.datasetId === 'xx-schools')).toBe(false);
    const forbidden = categoryLinks(TEST_LINKS, input(['safety'], { forbidden: () => true }));
    expect(forbidden).toEqual([]);
  });

  it('lists two indicators linked at two periods once, at the strongest', () => {
    const level = TEST_LINKS.levels.find((l) => l.countryCode === 'XX')!;
    const [first] = categoryLinks(TEST_LINKS, input(['education'])).map((l) => l.link);
    const weaker = {
      ...first,
      x: { ...first.x, period: '1999' },
      spearmanRho: first.spearmanRho * 0.99,
    };
    const twice = { ...TEST_LINKS, levels: [{ ...level, links: [weaker, first] }] };
    expect(categoryLinks(twice, input(['education'])).map((l) => l.link)).toEqual([first]);
  });

  it('is empty without a file', () => {
    expect(categoryLinks(undefined, input(['health']))).toEqual([]);
  });

  it('opens a link in Correlation with this category as X, and every link in the Links tab', () => {
    const [first] = categoryLinks(TEST_LINKS, input(['economy']));
    expect(correlationLink(first)).toEqual({
      commands: ['/analytics'],
      queryParams: {
        tab: 'correlation',
        x: 'xx-income/income',
        xperiod: '2024',
        y: 'xx-doctors/doctors',
        yperiod: '2024',
        level: 'nuts3',
      },
    });
    expect(allLinksLink(['environment', 'climate'])).toEqual({
      commands: ['/analytics'],
      queryParams: { tab: 'links', lcat: 'environment,climate' },
    });
  });
});
