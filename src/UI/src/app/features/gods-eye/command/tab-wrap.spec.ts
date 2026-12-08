import { tabTarget } from './tab-wrap';

describe('Tab inside the command box', () => {
  const items = ['close', 'input'];

  it('wraps from the last to the first and back', () => {
    expect(tabTarget(items, 'input', false)).toBe('close');
    expect(tabTarget(items, 'close', true)).toBe('input');
  });

  it('lets the browser move focus between the ends', () => {
    expect(tabTarget(items, 'close', false)).toBeNull();
    expect(tabTarget(items, 'input', true)).toBeNull();
  });

  it('brings focus from outside back in, and does nothing in an empty box', () => {
    expect(tabTarget(items, 'elsewhere', false)).toBe('close');
    expect(tabTarget(items, 'elsewhere', true)).toBe('input');
    expect(tabTarget([], 'x', false)).toBeNull();
  });
});
