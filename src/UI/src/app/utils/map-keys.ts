/**
 * The keys of a focused map (ADR-0024), in one list: the map's key handling, its screen reader description, the
 * hint shown while it has keyboard focus and the "Keyboard" help all read from here, so they cannot drift apart.
 */

/** What a key does on the map. `camera` keys are handled by MapLibre's own keyboard handler. */
export type MapKeyAction = 'camera' | 'select' | 'next' | 'previous' | 'close' | 'help';

export interface MapKeyBinding {
  readonly action: MapKeyAction;
  /** `KeyboardEvent.key` values (letters in lower case); empty when only shown (MapLibre reads Shift + arrows). */
  readonly keys: readonly string[];
  /** The keys as shown on screen, one `<kbd>` each. */
  readonly labels: readonly string[];
  /** What it does, for the help list ("Move the map"). */
  readonly does: string;
  /** The same as a sentence for the screen reader description ("Arrow keys move the map"). */
  readonly sentence: string;
  /** Short words for the hint on the focused map; bindings without one are only in the help. */
  readonly hint?: string;
  /** Only on a map that can be turned and tilted (`rotatable`). */
  readonly rotatableOnly?: boolean;
}

export const MAP_KEYS: readonly MapKeyBinding[] = [
  {
    action: 'camera',
    keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
    labels: ['←', '→', '↑', '↓'],
    does: 'Move the map',
    sentence: 'Arrow keys move the map',
    hint: 'move',
  },
  {
    action: 'camera',
    keys: ['+', '-', '=', '_'],
    labels: ['+', '−'],
    does: 'Zoom in or out',
    sentence: 'plus and minus zoom',
    hint: 'zoom',
  },
  {
    action: 'camera',
    keys: [],
    labels: ['Shift', '←', '→', '↑', '↓'],
    does: 'Turn or tilt the map',
    sentence: 'Shift with the arrow keys turns or tilts the map',
    rotatableOnly: true,
  },
  {
    action: 'select',
    keys: ['enter', ' '],
    labels: ['Enter', 'Space'],
    does: 'Select the place or point at the centre of the map',
    sentence: 'Enter selects the place at the centre of the map',
    hint: 'select the centre',
  },
  {
    action: 'next',
    keys: ['n'],
    labels: ['N'],
    does: 'Go to the next place in rank order',
    sentence: 'N goes to the next place in rank order',
    hint: 'next place',
  },
  {
    action: 'previous',
    keys: ['p'],
    labels: ['P'],
    does: 'Go to the previous place in rank order',
    sentence: 'P goes to the previous place',
    hint: 'previous place',
  },
  {
    action: 'close',
    keys: ['escape'],
    labels: ['Esc'],
    does: 'Hide the tooltip, or close this list',
    sentence: 'Escape hides the tooltip',
  },
  {
    action: 'help',
    keys: ['?'],
    labels: ['?'],
    does: 'Show this list of keys',
    sentence: 'question mark lists all the keys',
    hint: 'all keys',
  },
];

/** The bindings of a map, without turning and tilting when it cannot rotate. */
export function mapKeysFor(rotatable: boolean): readonly MapKeyBinding[] {
  return MAP_KEYS.filter((b) => rotatable || !b.rotatableOnly);
}

/** The action of a key without Alt, Ctrl or Cmd, or null when the map does not use it. */
export function mapKeyAction(
  event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
): MapKeyAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return null;
  }
  const lower = event.key.toLowerCase();
  return MAP_KEYS.find((b) => b.keys.includes(event.key) || b.keys.includes(lower))?.action ?? null;
}

/** The screen reader description of the map's keys (its `aria-describedby`). */
export function mapKeysDescription(rotatable: boolean): string {
  return mapKeysFor(rotatable)
    .map((b) => `${b.sentence.charAt(0).toUpperCase()}${b.sentence.slice(1)}.`)
    .join(' ');
}
