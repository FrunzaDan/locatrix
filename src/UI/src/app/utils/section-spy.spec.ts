import { activeSection } from './section-spy';

describe('activeSection', () => {
  const order = ['a', 'b', 'c'];

  it('takes the first visible section in page order', () => {
    expect(activeSection(order, new Set(['c', 'b']), null)).toBe('b');
  });

  it('keeps the previous section while none is in the band', () => {
    expect(activeSection(order, new Set(), 'b')).toBe('b');
  });

  it('forgets a previous section that left the page, and is null before any was seen', () => {
    expect(activeSection(order, new Set(), 'gone')).toBeNull();
    expect(activeSection(order, new Set(), null)).toBeNull();
  });
});
