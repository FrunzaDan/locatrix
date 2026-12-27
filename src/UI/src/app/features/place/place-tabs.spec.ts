import {
  activeTab,
  placeTabs,
  STAND_OUT_BOTTOM,
  STAND_OUT_TOP,
  tabOfFragment,
  tabQuery,
  targetOfFragment,
} from './place-tabs';

describe('place tabs', () => {
  const sections = [
    { id: 'economy', name: 'Economy' },
    { id: 'health', name: 'Health' },
  ];

  it('puts the Overview first, then Stands out, each category, Around and Data', () => {
    const tabs = placeTabs({ hasPlace: true, isCountry: false, sections });
    expect(tabs.map((t) => t.id)).toEqual([
      'overview',
      'stand-out',
      'health',
      'economy',
      'around',
      'data',
    ]);
    expect(tabs.every((t) => !!t.icon && !!t.label)).toBe(true);
    // One tab of a theme needs no theme over it.
    expect(tabs.some((t) => t.theme)).toBe(false);
  });

  it('puts the categories under their themes, and one no theme names after them', () => {
    const named = ['economy', 'new-one', 'health', 'demographics', 'labour'].map((id) => ({
      id,
      name: id,
    }));
    const tabs = placeTabs({ hasPlace: true, isCountry: false, sections: named });
    expect(tabs.map((t) => [t.id, t.theme?.id ?? null]).slice(2, -2)).toEqual([
      ['demographics', 'people'],
      ['health', 'people'],
      ['economy', 'money'],
      ['labour', 'money'],
      ['new-one', null],
    ]);
  });

  it('has no Stands out tab on the country’s page, and only Overview and Around without a file', () => {
    expect(placeTabs({ hasPlace: true, isCountry: true, sections }).map((t) => t.id)).not.toContain(
      'stand-out',
    );
    expect(placeTabs({ hasPlace: false, isCountry: false, sections: [] }).map((t) => t.id)).toEqual(
      ['overview', 'around'],
    );
  });

  it('adds the side-by-side tab right after the Overview while the address names another place', () => {
    const named = placeTabs({
      hasPlace: true,
      isCountry: false,
      sections,
      versus: { name: 'Cluj' },
    });
    expect(named.map((t) => t.id).slice(0, 3)).toEqual(['overview', 'versus', 'stand-out']);
    expect(named[1].label).toBe('vs Cluj');
    const plain = placeTabs({ hasPlace: true, isCountry: false, sections, versus: { name: null } });
    expect(plain[1].label).toBe('Side by side');
    expect(placeTabs({ hasPlace: true, isCountry: false, sections, versus: null })[1].id).toBe(
      'stand-out',
    );
    // Without a file there is nothing to put side by side.
    expect(
      placeTabs({ hasPlace: false, isCountry: false, sections: [], versus: { name: 'Cluj' } }).map(
        (t) => t.id,
      ),
    ).toEqual(['overview', 'around']);
  });

  it('shows the tab the address names when the page has it, else the Overview', () => {
    const tabs = placeTabs({ hasPlace: true, isCountry: false, sections });
    expect(activeTab(tabs, 'health')).toBe('health');
    expect(activeTab(tabs, 'nope')).toBe('overview');
    expect(activeTab(tabs, undefined)).toBe('overview');
  });

  it('opens the tab an old fragment pointed at', () => {
    expect(tabOfFragment('place-category-economy')).toBe('economy');
    expect(tabOfFragment('place-stand-out')).toBe('stand-out');
    expect(tabOfFragment(STAND_OUT_TOP)).toBe('stand-out');
    expect(tabOfFragment(STAND_OUT_BOTTOM)).toBe('stand-out');
    expect(tabOfFragment('place-neighbours')).toBe('around');
    expect(tabOfFragment('place-downloads')).toBe('data');
    // The tiles are gone (ADR-0127): their old address leads to the key values.
    expect(targetOfFragment('place-headlines', [])).toEqual({
      tab: 'overview',
      fragment: 'place-overview-categories',
    });
    expect(tabOfFragment('something-else')).toBeNull();
    expect(tabOfFragment(null)).toBeNull();
  });

  it('leaves the Overview out of the address', () => {
    expect(tabQuery('overview')).toBeNull();
    expect(tabQuery('economy')).toBe('economy');
  });
});

describe('targetOfFragment', () => {
  const dataset = (id: string, ...indicators: string[]) => ({
    dataset: { id },
    rows: indicators.map((i) => ({ row: { indicator: { id: i } } })),
  });
  const sections = [
    { id: 'economy', datasets: [dataset('gdp', 'total', 'per_head')], children: [] },
    {
      id: 'society',
      datasets: [],
      children: [{ datasets: [dataset('votes', 'turnout'), dataset('votes')] }],
    },
  ];

  it('opens the tab that holds a figure, a sub-category’s too', () => {
    expect(targetOfFragment('value-gdp/per_head', sections)).toEqual({
      tab: 'economy',
      fragment: 'value-gdp/per_head',
    });
    expect(targetOfFragment('value-votes/turnout', sections)?.tab).toBe('society');
  });

  it('shows the dataset for a figure without a row of its own (a part in a bar)', () => {
    expect(targetOfFragment('value-gdp/industry', sections)).toEqual({
      tab: 'economy',
      fragment: 'place-ds-gdp',
    });
  });

  it('opens the tab of a dataset’s link, and of the other sections as before', () => {
    expect(targetOfFragment('place-ds-votes', sections)).toEqual({
      tab: 'society',
      fragment: 'place-ds-votes',
    });
    expect(targetOfFragment('place-gaps', sections)).toEqual({
      tab: 'data',
      fragment: 'place-gaps',
    });
  });

  it('is null for data the place does not have and for an unknown or no fragment', () => {
    expect(targetOfFragment('value-crime/thefts', sections)).toBeNull();
    expect(targetOfFragment('value-gdp/total', [])).toBeNull();
    expect(targetOfFragment('value-gdp', sections)).toBeNull();
    expect(targetOfFragment('something-else', sections)).toBeNull();
    expect(targetOfFragment(null, sections)).toBeNull();
  });
});
