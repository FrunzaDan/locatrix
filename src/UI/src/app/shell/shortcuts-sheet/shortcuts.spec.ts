import { NAV_ITEMS } from '../../core/config/nav-items.constants';
import { GO_KEY, KeyPress, resolveKey, SHORTCUTS } from './shortcuts';

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrl: false,
  meta: false,
  alt: false,
  typing: false,
  inMap: false,
  defaultPrevented: false,
  ...extra,
});

describe('shortcuts', () => {
  it('resolves the single keys', () => {
    expect(resolveKey(press('/'), false).action).toEqual({ type: 'search' });
    expect(resolveKey(press('['), false).action).toEqual({ type: 'rail' });
    expect(resolveKey(press('?'), false).action).toEqual({ type: 'help' });
    expect(resolveKey(press('x'), false).action).toBeUndefined();
  });

  it('goes to a page with g then its letter, using the navigation items', () => {
    const first = resolveKey(press(GO_KEY), false);
    expect(first).toEqual({ pendingGo: true });
    for (const item of NAV_ITEMS.filter((i) => i.shortcutKey)) {
      const result = resolveKey(press(item.shortcutKey as string), true);
      expect(result.action).toEqual({ type: 'go', path: item.path });
      expect(result.pendingGo).toBe(false);
    }
  });

  it('drops the chord on any other key and does nothing with modifiers or in text fields', () => {
    expect(resolveKey(press('z'), true)).toEqual({ action: undefined, pendingGo: false });
    expect(resolveKey(press('d', { ctrl: true }), true).action).toBeUndefined();
    expect(resolveKey(press('/', { typing: true }), false).action).toBeUndefined();
    expect(resolveKey(press('['), false).pendingGo).toBe(false);
    expect(resolveKey(press('/', { defaultPrevented: true }), false).action).toBeUndefined();
    expect(resolveKey(press('Escape'), false).action).toBeUndefined();
  });

  it('leaves ? to the map while the focus is inside it', () => {
    expect(resolveKey(press('?', { inMap: true }), false).action).toBeUndefined();
    expect(resolveKey(press('/', { inMap: true }), false).action).toEqual({ type: 'search' });
  });

  it('lists every shortcut once, with unique ids and letters', () => {
    const ids = SHORTCUTS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const letters = SHORTCUTS.filter((s) => s.keys.length === 2).map((s) => s.keys[1]);
    expect(new Set(letters).size).toBe(letters.length);
    expect(letters.length).toBeGreaterThanOrEqual(5);
  });
});
