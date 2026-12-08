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
  // A page key that claims one of the map's own keys replaces that binding (wave C: Enter finishes a drawing).
  const claimed = new Set(extra.flatMap((b) => b.keys));
  return [
    ...MAP_KEYS.filter(
      (b) => (rotatable || !b.rotatableOnly) && !b.keys.some((k) => claimed.has(k)),
    ),
    ...extra,
  ];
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
  // The page's keys first: one that claims a key of the map's own replaces it (wave C, drawing on God's Eye).
  return (
    [...extra, ...MAP_KEYS].find((b) => b.keys.includes(event.key) || b.keys.includes(lower))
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

/**
 * God's Eye's page keys of wave A (ADR-0073), handed to its map like `PANEL_KEY`: `[` and `]` step the period shown,
 * `T` switches the scheduled trains, `/` opens the command box (which `Ctrl+K` and `/` outside a text field also open).
 */
export const PERIOD_PREVIOUS_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['['],
  labels: ['['],
  does: $localize`:One line of the map's list of keys, what the key does@@command.mapKeys.periodPreviousDoes:Show the period before`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@command.mapKeys.periodPreviousSentence:left square bracket shows the period before`,
};

export const PERIOD_NEXT_KEY: MapKeyBinding = {
  action: 'extra',
  keys: [']'],
  labels: [']'],
  does: $localize`:One line of the map's list of keys, what the key does@@command.mapKeys.periodNextDoes:Show the period after`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@command.mapKeys.periodNextSentence:right square bracket shows the period after`,
};

export const TRAINS_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['t'],
  labels: ['T'],
  does: $localize`:One line of the map's list of keys, what the key does@@command.mapKeys.trainsDoes:Turn the scheduled trains on or off`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@command.mapKeys.trainsSentence:T turns the scheduled trains on or off`,
};

export const COMMAND_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['/'],
  labels: ['/'],
  does: $localize`:One line of the map's list of keys, what the key does; Ctrl K and ⌘ K are key names@@command.mapKeys.commandDoes:Open the command box (also Ctrl K or ⌘ K)`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@command.mapKeys.commandSentence:slash opens the command box`,
};

/**
 * The page keys of God's Eye after the live ones (`PANEL_KEY`, `L`): the period keys only while a fill has more than
 * one period, `T` only where the country has a timetable, and `/` always.
 */
export function godsEyeKeys(options: {
  readonly periods: boolean;
  readonly trains: boolean;
}): readonly MapKeyBinding[] {
  return [
    ...(options.periods ? [PERIOD_PREVIOUS_KEY, PERIOD_NEXT_KEY] : []),
    ...(options.trains ? [TRAINS_KEY] : []),
    COMMAND_KEY,
  ];
}

/**
 * God's Eye's drawing keys (wave C, ADR-0075), handed to its map like the keys above: `M` switches measuring on or off;
 * while a drawing tool is on, `A` adds the centre of the map as the next point (the keyboard's click), Enter finishes,
 * Backspace removes the last point and Escape stops drawing. Enter and Escape then replace the map's own bindings.
 */
export const MEASURE_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['m'],
  labels: ['M'],
  does: $localize`:One line of the map's list of keys, what the key does@@area.mapKeys.measureDoes:Measure a straight-line distance, or stop measuring`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@area.mapKeys.measureSentence:M measures a straight-line distance`,
};

export const DRAW_ADD_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['a'],
  labels: ['A'],
  does: $localize`:One line of the map's list of keys, what the key does@@area.mapKeys.addDoes:Add the centre of the map as the next point`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@area.mapKeys.addSentence:A adds the centre of the map as the next point`,
  hint: $localize`:Short hint shown on the focused map after the key (A)@@area.mapKeys.addHint:add the centre`,
};

export const DRAW_FINISH_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['enter'],
  labels: ['Enter'],
  does: $localize`:One line of the map's list of keys, what the key does@@area.mapKeys.finishDoes:Finish the drawing`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@area.mapKeys.finishSentence:Enter finishes the drawing`,
  hint: $localize`:Short hint shown on the focused map after the key (Enter)@@area.mapKeys.finishHint:finish`,
};

export const DRAW_UNDO_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['backspace'],
  labels: [
    $localize`:Name of the Backspace key, shown on a key cap in the map's list of keys@@area.mapKeys.backspaceKey:Backspace`,
  ],
  does: $localize`:One line of the map's list of keys, what the key does@@area.mapKeys.undoDoes:Remove the last point`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@area.mapKeys.undoSentence:Backspace removes the last point`,
};

export const DRAW_STOP_KEY: MapKeyBinding = {
  action: 'extra',
  keys: ['escape'],
  labels: ['Esc'],
  does: $localize`:One line of the map's list of keys, what the key does@@area.mapKeys.stopDoes:Stop drawing`,
  sentence: $localize`:A sentence of the map's screen reader description of its keys (capitalised by the app)@@area.mapKeys.stopSentence:Escape stops drawing`,
  hint: $localize`:Short hint shown on the focused map after the key (Esc)@@area.mapKeys.stopHint:stop`,
};

/** The drawing keys of God's Eye: `M` always; the others only while a tool is on. */
export function areaKeys(drawing: boolean): readonly MapKeyBinding[] {
  return drawing
    ? [DRAW_ADD_KEY, DRAW_FINISH_KEY, DRAW_UNDO_KEY, DRAW_STOP_KEY, MEASURE_KEY]
    : [MEASURE_KEY];
}
