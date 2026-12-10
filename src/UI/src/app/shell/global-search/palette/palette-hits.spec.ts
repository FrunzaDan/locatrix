import {
  categoryHit,
  clearHit,
  datasetHit,
  indicatorHit,
  pageHit,
  placeHit,
  recentOf,
  tabHit,
} from './palette-hits';

describe('palette hits', () => {
  it('links each kind of result to its page', () => {
    const place = placeHit(
      { id: 'XX_1', countryCode: 'XX', level: 'lau', name: 'Florești', codes: [] },
      'Municipality',
      'North',
    );
    expect(place).toMatchObject({
      key: 'place:XX_1',
      detail: 'Municipality · North',
      link: { commands: ['/places', 'XX_1'] },
    });
    expect(datasetHit('xx-jobs', 'Jobless', 'Work').link).toEqual({
      commands: ['/datasets', 'xx-jobs'],
    });
    expect(categoryHit('work', 'Work', '3 datasets').link).toEqual({
      commands: ['/categories', 'work'],
    });
  });

  it('opens an indicator at its dataset, and in Explore as the second action', () => {
    const hit = indicatorHit('xx-jobs', 'Jobless', 'rate', 'Unemployment rate');
    expect(hit.id).toBe('xx-jobs/rate');
    expect(hit.link).toEqual({ commands: ['/datasets', 'xx-jobs'], fragment: 'indicator-rate' });
    expect(hit.secondary).toEqual({
      commands: ['/explore'],
      queryParams: { dataset: 'xx-jobs', indicator: 'rate' },
    });
  });

  it('gives pages their g-keys and tabs their own links; remembers only data results', () => {
    const page = pageHit(
      { path: '/explore', label: 'Explore', icon: 'map', shortcutKey: 'e' },
      'g',
    );
    expect(page.keys).toEqual(['g', 'e']);
    expect(page.link).toEqual({ commands: ['/explore'] });
    const tab = tabHit({
      id: 'data',
      label: 'Data and sources',
      link: { commands: ['/places', 'XX'], queryParams: { tab: 'data' } },
    });
    expect(tab.link?.queryParams).toEqual({ tab: 'data' });
    expect(recentOf(tab)).toBeNull();
    expect(recentOf(page)).toBeNull();
    expect(recentOf(clearHit('Clear recent'))).toBeNull();
    expect(recentOf(indicatorHit('d', 'D', 'i', 'I'))).toEqual({ kind: 'indicator', id: 'd/i' });
    expect(recentOf(categoryHit('c', 'C', ''))).toEqual({ kind: 'category', id: 'c' });
  });
});
