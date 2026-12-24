import {
  categoryLink,
  compareLink,
  datasetLink,
  exploreLink,
  godsEyeLink,
  indicatorAnchor,
  placeLink,
  sourceLink,
} from './app-links';

const ref = { datasetId: 'xx-pop', indicatorId: 'total' };

describe('app links', () => {
  it('links a place to its page', () => {
    expect(placeLink('XX_1')).toEqual({ commands: ['/places', 'XX_1'] });
  });

  it('links a place at the figure the reader was looking at (ADR-0118)', () => {
    expect(placeLink('XX_1', ref)).toEqual({
      commands: ['/places', 'XX_1'],
      fragment: 'value-xx-pop/total',
    });
    expect(placeLink('XX_1', null)).toEqual({ commands: ['/places', 'XX_1'] });
  });

  it('links a category page', () => {
    expect(categoryLink('economy')).toEqual({ commands: ['/categories', 'economy'] });
  });

  it('links a dataset, at one indicator when given', () => {
    expect(datasetLink('xx-pop')).toEqual({ commands: ['/datasets', 'xx-pop'] });
    expect(datasetLink('xx-pop', 'total')).toEqual({
      commands: ['/datasets', 'xx-pop'],
      fragment: indicatorAnchor('total'),
    });
    expect(indicatorAnchor('total')).toBe('indicator-total');
  });

  it('opens Explore with the indicator and only the view values given', () => {
    expect(exploreLink(ref)).toEqual({
      commands: ['/explore'],
      queryParams: { dataset: 'xx-pop', indicator: 'total' },
    });
    expect(exploreLink(ref, { level: 'lau', period: '', place: null })).toEqual({
      commands: ['/explore'],
      queryParams: { dataset: 'xx-pop', indicator: 'total', level: 'lau' },
    });
  });

  it('opens God’s Eye with the indicator as its layer, or plain', () => {
    expect(godsEyeLink(ref, { period: '2021', place: 'XX_1' })).toEqual({
      commands: ['/gods-eye'],
      queryParams: { layer: 'xx-pop/total', period: '2021', place: 'XX_1' },
    });
    expect(godsEyeLink()).toEqual({ commands: ['/gods-eye'], queryParams: undefined });
    // A period without a layer means nothing to the page, so it is left out.
    expect(godsEyeLink(null, { period: '2021' })).toEqual({
      commands: ['/gods-eye'],
      queryParams: undefined,
    });
  });

  it('opens Compare with the indicator and the places', () => {
    expect(compareLink(ref, ['XX_1', 'XX_2'])).toEqual({
      commands: ['/analytics'],
      queryParams: { tab: 'compare', indicator: 'xx-pop/total', places: 'XX_1,XX_2' },
    });
    expect(compareLink(ref).queryParams).toEqual({ tab: 'compare', indicator: 'xx-pop/total' });
  });

  it('links a source to its entry on the About page', () => {
    expect(sourceLink('ins-tempo')).toEqual({ commands: ['/about'], fragment: 'source-ins-tempo' });
  });
});
