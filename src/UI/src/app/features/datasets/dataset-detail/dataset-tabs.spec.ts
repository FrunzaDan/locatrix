import {
  activeTab,
  datasetPageTabs,
  datasetTabs,
  DETAILS_TAB,
  INDICATORS_TAB,
  indicatorOfFragment,
  OVERVIEW_TAB,
  SOURCES_TAB,
  tabOfFragment,
  tabQuery,
} from './dataset-tabs';

describe('dataset tabs', () => {
  it('lists the Overview first, then the indicators, the sources and the details', () => {
    expect(datasetTabs().map((t) => t.id)).toEqual([
      OVERVIEW_TAB,
      INDICATORS_TAB,
      SOURCES_TAB,
      DETAILS_TAB,
    ]);
    expect(datasetTabs()[0].label).toBe('Overview');
  });

  it('shows the asked tab when the page has it, else the Overview', () => {
    const tabs = datasetTabs();
    expect(activeTab(tabs, 'sources')).toBe(SOURCES_TAB);
    expect(activeTab(tabs, 'economy')).toBe(OVERVIEW_TAB);
    expect(activeTab(tabs, undefined)).toBe(OVERVIEW_TAB);
    expect(activeTab(tabs, null)).toBe(OVERVIEW_TAB);
  });

  it('opens the tab an old link’s fragment points into', () => {
    expect(tabOfFragment('indicator-population')).toBe(INDICATORS_TAB);
    expect(tabOfFragment('connected-population')).toBe(INDICATORS_TAB);
    expect(tabOfFragment('dataset-sources')).toBe(SOURCES_TAB);
    expect(tabOfFragment('dataset-provenance')).toBe(DETAILS_TAB);
    expect(tabOfFragment('dataset-details')).toBe(DETAILS_TAB);
    expect(tabOfFragment('dataset-flags')).toBe(DETAILS_TAB);
    expect(tabOfFragment('flag-p')).toBe(DETAILS_TAB);
    expect(tabOfFragment('something-else')).toBeNull();
    expect(tabOfFragment(null)).toBeNull();
    expect(tabOfFragment('')).toBeNull();
  });

  it('leaves the Overview out of the address', () => {
    expect(tabQuery(OVERVIEW_TAB)).toBeNull();
    expect(tabQuery(INDICATORS_TAB)).toBe('indicators');
  });

  it('offers each tab to the search palette as a link to the dataset page on that tab', () => {
    const tabs = datasetPageTabs('xx-population', datasetTabs());
    expect(tabs.map((t) => t.link.queryParams?.['tab'])).toEqual([
      null,
      'indicators',
      'sources',
      'details',
    ]);
    expect(tabs[1].link.commands).toEqual(['/datasets', 'xx-population']);
    expect(tabs[2].label).toBe('Sources and licences');
  });

  it('reads the indicator a fragment names', () => {
    expect(indicatorOfFragment('indicator-beds_total')).toBe('beds_total');
    expect(indicatorOfFragment('connected-beds')).toBe('beds');
    expect(indicatorOfFragment('dataset-sources')).toBeNull();
    expect(indicatorOfFragment(undefined)).toBeNull();
  });
});
