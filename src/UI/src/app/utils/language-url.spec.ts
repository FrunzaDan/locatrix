import { languageUrl } from './language-url';

describe('languageUrl', () => {
  const page = (pathname: string, search = '', hash = '') => ({ pathname, search, hash });

  it('keeps the route, the query and the fragment', () => {
    expect(
      languageUrl('ro', 'en', '/en/', page('/en/gods-eye', '?place=RO_1&layer=x', '#map')),
    ).toBe('/ro/gods-eye?place=RO_1&layer=x#map');
    expect(languageUrl('en', 'ro', '/ro/', page('/ro/datasets/ro-gdp-nuts3'))).toBe(
      '/en/datasets/ro-gdp-nuts3',
    );
  });

  it('works when the app is not at the domain root', () => {
    expect(
      languageUrl(
        'ro',
        'en',
        '/apps/locatrix/en/',
        page('/apps/locatrix/en/explore', '?level=lau'),
      ),
    ).toBe('/apps/locatrix/ro/explore?level=lau');
  });

  it('goes to the start page of the other language from the language root', () => {
    expect(languageUrl('ro', 'en', '/en/', page('/en/'))).toBe('/ro/');
    expect(languageUrl('ro', 'en', '/en', page('/en'))).toBe('/ro/');
  });

  it('takes a base without a language folder as the app root', () => {
    expect(languageUrl('ro', 'en', '/', page('/analytics', '?tab=compare'))).toBe(
      '/ro/analytics?tab=compare',
    );
  });
});
