import { LIVE_SUMMARY_KEY } from '../live/live-summary';
import {
  areaKeys,
  COMMAND_KEY,
  DRAW_FINISH_KEY,
  DRAW_STOP_KEY,
  MEASURE_KEY,
  godsEyeKeys,
  MAP_KEYS,
  mapKeyAction,
  mapKeysDescription,
  mapKeysFor,
  PANEL_KEY,
  PERIOD_NEXT_KEY,
  PERIOD_PREVIOUS_KEY,
  TRAINS_KEY,
} from './map-keys';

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

  it("lists God's Eye's page keys by what the page has, apart from the map's and each other", () => {
    expect(godsEyeKeys({ periods: true, trains: true })).toEqual([
      PERIOD_PREVIOUS_KEY,
      PERIOD_NEXT_KEY,
      TRAINS_KEY,
      COMMAND_KEY,
    ]);
    expect(godsEyeKeys({ periods: false, trains: false })).toEqual([COMMAND_KEY]);
    const page = [PANEL_KEY, LIVE_SUMMARY_KEY, ...godsEyeKeys({ periods: true, trains: true })];
    const pageKeys = page.flatMap((b) => b.keys);
    expect(new Set(pageKeys).size).toBe(pageKeys.length);
    const used = MAP_KEYS.flatMap((b) => b.keys.map((k) => k.toLowerCase()));
    for (const k of pageKeys) {
      expect(used).not.toContain(k);
    }
  });

  it('hands [, ], T and / back to the page, not with Ctrl or Cmd', () => {
    const extra = godsEyeKeys({ periods: true, trains: true });
    expect(mapKeyAction(key('['), extra)).toBe('extra');
    expect(mapKeyAction(key(']'), extra)).toBe('extra');
    expect(mapKeyAction(key('T'), extra)).toBe('extra');
    expect(mapKeyAction(key('/'), extra)).toBe('extra');
    expect(mapKeyAction(key('?'), extra)).toBe('help');
    expect(mapKeyAction(key('t', { ctrlKey: true }), extra)).toBeNull();
    expect(mapKeysDescription(false, extra)).toContain('Slash opens the command box.');
    expect(mapKeysDescription(false, extra)).toContain('T turns the scheduled trains on or off.');
  });

  it("gives Enter and Escape to God's Eye's drawing while a tool is on, and lists them instead of the map's", () => {
    expect(areaKeys(false)).toEqual([MEASURE_KEY]);
    const drawing = [...godsEyeKeys({ periods: true, trains: true }), ...areaKeys(true)];
    expect(mapKeyAction(key('Enter'), drawing)).toBe('extra');
    expect(mapKeyAction(key('Escape'), drawing)).toBe('extra');
    expect(mapKeyAction(key('A'), drawing)).toBe('extra');
    expect(mapKeyAction(key('Backspace'), drawing)).toBe('extra');
    // Space still selects (the map does nothing with it while drawing); N and P keep their actions.
    expect(mapKeyAction(key(' '), drawing)).toBe('select');
    expect(mapKeyAction(key('n'), drawing)).toBe('next');
    const listed = mapKeysFor(false, drawing);
    expect(listed).toContain(DRAW_FINISH_KEY);
    expect(listed).toContain(DRAW_STOP_KEY);
    expect(listed.some((b) => b.action === 'select' || b.action === 'close')).toBe(false);
    expect(mapKeysDescription(false, drawing)).toContain('Enter finishes the drawing.');
    expect(mapKeysDescription(false, drawing)).not.toContain('Enter selects');
    // M is free among the page's keys and the map's.
    const page = [PANEL_KEY, LIVE_SUMMARY_KEY, ...godsEyeKeys({ periods: true, trains: true })];
    expect(page.flatMap((b) => b.keys)).not.toContain('m');
    expect(MAP_KEYS.flatMap((b) => b.keys)).not.toContain('m');
    expect(MAP_KEYS.flatMap((b) => b.keys)).not.toContain('a');
  });
});
