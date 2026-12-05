import { MAP_KEYS, mapKeyAction, mapKeysDescription, mapKeysFor, PANEL_KEY } from './map-keys';

describe('map keys', () => {
  const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
    key: k,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  });

  it('maps each key to its action, letters in either case', () => {
    expect(mapKeyAction(key('ArrowLeft'))).toBe('camera');
    expect(mapKeyAction(key('+'))).toBe('camera');
    expect(mapKeyAction(key('-'))).toBe('camera');
    expect(mapKeyAction(key('Enter'))).toBe('select');
    expect(mapKeyAction(key(' '))).toBe('select');
    expect(mapKeyAction(key('n'))).toBe('next');
    expect(mapKeyAction(key('N'))).toBe('next');
    expect(mapKeyAction(key('P'))).toBe('previous');
    expect(mapKeyAction(key('Escape'))).toBe('close');
    expect(mapKeyAction(key('?'))).toBe('help');
  });

  it('ignores other keys and keys with Alt, Ctrl or Cmd', () => {
    expect(mapKeyAction(key('x'))).toBeNull();
    expect(mapKeyAction(key('Tab'))).toBeNull();
    expect(mapKeyAction(key('n', { ctrlKey: true }))).toBeNull();
    expect(mapKeyAction(key('p', { metaKey: true }))).toBeNull();
    expect(mapKeyAction(key('?', { altKey: true }))).toBeNull();
  });

  it('uses each key once', () => {
    const keys = MAP_KEYS.flatMap((b) => b.keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('lists turning and tilting only for a map that can rotate', () => {
    expect(mapKeysFor(true).length).toBe(MAP_KEYS.length);
    expect(mapKeysFor(false).some((b) => b.rotatableOnly)).toBe(false);
    expect(mapKeysDescription(false)).not.toContain('Shift');
    expect(mapKeysDescription(true)).toContain('Shift with the arrow keys turns or tilts the map.');
  });

  it('describes every key in sentences for screen readers', () => {
    const text = mapKeysDescription(false);
    expect(text).toContain('Arrow keys move the map.');
    expect(text).toContain('Enter selects the place at the centre of the map.');
    expect(text).toContain('N goes to the next place in rank order.');
    expect(text).toContain('Question mark lists all the keys.');
  });

  it("adds a page's own keys to the list, the description and the key handling", () => {
    const extra = [
      { action: 'extra' as const, keys: ['l'], labels: ['L'], does: 'Read', sentence: 'L reads' },
    ];
    expect(mapKeyAction({ key: 'L', altKey: false, ctrlKey: false, metaKey: false }, extra)).toBe(
      'extra',
    );
    expect(mapKeyAction({ key: 'l', altKey: false, ctrlKey: false, metaKey: false })).toBeNull();
    expect(mapKeysFor(true, extra).at(-1)).toBe(extra[0]);
    expect(mapKeysDescription(false, extra)).toContain('L reads.');
  });

  it('hands the panel key back only to a page that lists it, and no map key uses it', () => {
    expect(mapKeyAction(key('h'))).toBeNull();
    expect(mapKeyAction(key('H'), [PANEL_KEY])).toBe('extra');
    const used = MAP_KEYS.flatMap((b) => b.keys.map((k) => k.toLowerCase()));
    expect(used).not.toContain(PANEL_KEY.keys[0]);
    expect(mapKeysDescription(false, [PANEL_KEY])).toContain('H hides or shows the layer panel.');
  });
});
