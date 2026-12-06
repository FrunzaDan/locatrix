/**
 * The keys of a focused map (ADR-0024), in one list: the map's key handling, its screen reader description, the
 * hint shown while it has keyboard focus and the "Keyboard" help all read from here, so they cannot drift apart.
 */

/** What a key does on the map. `camera` keys are handled by MapLibre's own keyboard handler. */
export type MapKeyAction = 'camera' | 'select' | 'next' | 'previous' | 'close' | 'help' | 'extra';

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
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.moveDoes:Move the map`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.moveSentence:Arrow keys move the map`,
    hint: $localize`:Short hint shown on the focused map after the key (arrow keys)@@maps.mapKeys.moveHint:move`,
  },
  {
    action: 'camera',
    keys: ['+', '-', '=', '_'],
    labels: ['+', '−'],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.zoomDoes:Zoom in or out`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.zoomSentence:plus and minus zoom`,
    hint: $localize`:Short hint shown on the focused map after the key (+ and −)@@maps.mapKeys.zoomHint:zoom`,
  },
  {
    action: 'camera',
    keys: [],
    labels: ['Shift', '←', '→', '↑', '↓'],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.turnDoes:Turn or tilt the map`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.turnSentence:Shift with the arrow keys turns or tilts the map`,
    rotatableOnly: true,
  },
  {
    action: 'select',
    keys: ['enter', ' '],
    labels: [
      'Enter',
      $localize`:Name of the space bar key, shown on a key cap in the map's list of keys@@maps.mapKeys.spaceKey:Space`,
    ],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.selectDoes:Select the place or point at the centre of the map`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.selectSentence:Enter selects the place at the centre of the map`,
    hint: $localize`:Short hint shown on the focused map after the key (Enter)@@maps.mapKeys.selectHint:select the centre`,
  },
  {
    action: 'next',
    keys: ['n'],
    labels: ['N'],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.nextDoes:Go to the next place in rank order`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.nextSentence:N goes to the next place in rank order`,
    hint: $localize`:Short hint shown on the focused map after the key (N)@@maps.mapKeys.nextHint:next place`,
  },
  {
    action: 'previous',
    keys: ['p'],
    labels: ['P'],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.previousDoes:Go to the previous place in rank order`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.previousSentence:P goes to the previous place`,
    hint: $localize`:Short hint shown on the focused map after the key (P)@@maps.mapKeys.previousHint:previous place`,
  },
  {
    action: 'close',
    keys: ['escape'],
    labels: ['Esc'],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.closeDoes:Hide the tooltip, or close this list`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.closeSentence:Escape hides the tooltip`,
  },
  {
    action: 'help',
    keys: ['?'],
    labels: ['?'],
    does: $localize`:One line of the map's list of keys, what the key does@@maps.mapKeys.helpDoes:Show this list of keys`,
    sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@maps.mapKeys.helpSentence:question mark lists all the keys`,
    hint: $localize`:Short hint shown on the focused map after the key (?)@@maps.mapKeys.helpHint:all keys`,
  },
];

/**
 * A page key (action `extra`) of God's Eye: `H` hides or shows the layer panel (UX wave). Not in `MAP_KEYS`, as only a
 * page with a panel hands it to its map (`extraKeys`); listed with the map's keys there.
 */
export const PANEL_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['h'],
  labels: ['H'],
  does: $localize`:One line of the map's list of keys, what the key does@@mapUx.mapKeys.panelDoes:Hide or show the layer panel`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@mapUx.mapKeys.panelSentence:H hides or shows the layer panel`,
};

/**
 * The bindings of a map, without turning and tilting when it cannot rotate, then the page's own `extra` keys (God's
 * Eye's `L` for the live summary, ADR-0050), which the map hands back to the page.
 */
export function mapKeysFor(
  rotatable: boolean,
  extra: readonly MapKeyBinding[] = [],
): readonly MapKeyBinding[] {
  return [...MAP_KEYS.filter((b) => rotatable || !b.rotatableOnly), ...extra];
}

/** The action of a key without Alt, Ctrl or Cmd, or null when the map does not use it. */
export function mapKeyAction(
  event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey'>,
  extra: readonly MapKeyBinding[] = [],
): MapKeyAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey) {
    return null;
  }
  const lower = event.key.toLowerCase();
  return (
    [...MAP_KEYS, ...extra].find((b) => b.keys.includes(event.key) || b.keys.includes(lower))
      ?.action ?? null
  );
}

/** The screen reader description of the map's keys (its `aria-describedby`). */
export function mapKeysDescription(
  rotatable: boolean,
  extra: readonly MapKeyBinding[] = [],
): string {
  return mapKeysFor(rotatable, extra)
    .map((b) => `${b.sentence.charAt(0).toUpperCase()}${b.sentence.slice(1)}.`)
    .join(' ');
}
