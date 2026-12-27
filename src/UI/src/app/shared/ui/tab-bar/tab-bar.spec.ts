import { stepTab, tabBarItems, TabBarTab, tabParams } from './tab-bar';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'economy', label: 'Economy' },
  { id: 'data', label: 'Data' },
];

describe('tabParams', () => {
  it('names a tab in the address, none for the first tab', () => {
    expect(tabParams(TABS, 'economy')).toEqual({ tab: 'economy' });
    expect(tabParams(TABS, 'overview')).toEqual({ tab: null });
  });

  it('uses the given parameter and drops the ones to clear', () => {
    expect(tabParams(TABS, 'data', 'part', ['twins'])).toEqual({ part: 'data', twins: null });
  });
});

describe('stepTab', () => {
  it('finds the previous and next tab, none past the ends or for an unknown tab', () => {
    expect(stepTab(TABS, 'economy', -1)?.id).toBe('overview');
    expect(stepTab(TABS, 'economy', 1)?.id).toBe('data');
    expect(stepTab(TABS, 'overview', -1)).toBeNull();
    expect(stepTab(TABS, 'data', 1)).toBeNull();
    expect(stepTab(TABS, 'nowhere', 1)).toBeNull();
  });
});

describe('tabBarItems', () => {
  const people = { id: 'people', label: 'People' };
  const TABS: TabBarTab[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'health', label: 'Health', theme: people },
    { id: 'society', label: 'Society', theme: people },
    { id: 'data', label: 'Data' },
  ];
  const read = (active: string) =>
    tabBarItems(TABS, active).map((i) =>
      i.kind === 'theme'
        ? `[${i.theme.id}→${i.to}${i.open ? ' open' : ''}]`
        : i.tab.id + (i.shown ? '' : ' hidden'),
    );

  it('puts a theme before its tabs, which a closed theme hides', () => {
    expect(read('overview')).toEqual([
      'overview',
      '[people→health]',
      'health hidden',
      'society hidden',
      'data',
    ]);
  });

  it('shows the tabs of the theme that holds the current one, and stays on it', () => {
    expect(read('society')).toEqual([
      'overview',
      '[people→society open]',
      'health',
      'society',
      'data',
    ]);
  });

  it('lists tabs without themes as they are', () => {
    expect(tabBarItems([TABS[0], TABS[3]], 'data').map((i) => i.kind)).toEqual(['tab', 'tab']);
  });
});
