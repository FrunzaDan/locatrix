import { keyTarget, stepTab, tabParams } from './tab-bar';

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

describe('keyTarget', () => {
  it('moves with the arrows round the ends, Home and End to the first and last', () => {
    expect(keyTarget('ArrowRight', 0, 3)).toBe(1);
    expect(keyTarget('ArrowRight', 2, 3)).toBe(0);
    expect(keyTarget('ArrowLeft', 0, 3)).toBe(2);
    expect(keyTarget('Home', 2, 3)).toBe(0);
    expect(keyTarget('End', 0, 3)).toBe(2);
    expect(keyTarget('Enter', 0, 3)).toBeNull();
  });
});
