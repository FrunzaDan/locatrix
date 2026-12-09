import { activeTab, placeTabs, tabOfFragment, tabQuery } from './place-tabs';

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
      'economy',
      'health',
      'around',
      'data',
    ]);
    expect(tabs.every((t) => !!t.icon && !!t.label)).toBe(true);
  });

  it('has no Stands out tab on the country’s page, and only Overview and Around without a file', () => {
    expect(placeTabs({ hasPlace: true, isCountry: true, sections }).map((t) => t.id)).not.toContain(
      'stand-out',
    );
    expect(placeTabs({ hasPlace: false, isCountry: false, sections: [] }).map((t) => t.id)).toEqual(
      ['overview', 'around'],
    );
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
    expect(tabOfFragment('place-neighbours')).toBe('around');
    expect(tabOfFragment('place-downloads')).toBe('data');
    expect(tabOfFragment('place-headlines')).toBe('overview');
    expect(tabOfFragment('something-else')).toBeNull();
    expect(tabOfFragment(null)).toBeNull();
  });

  it('leaves the Overview out of the address', () => {
    expect(tabQuery('overview')).toBeNull();
    expect(tabQuery('economy')).toBe('economy');
  });
});
