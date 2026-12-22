import { NAV_ITEMS } from '../../core/config/nav-items.constants';

/** What a shortcut does; the shell carries it out. */
export type ShortcutAction =
  | { readonly type: 'search' }
  | { readonly type: 'rail' }
  | { readonly type: 'help' }
  | { readonly type: 'go'; readonly path: string };

/**
 * One global shortcut: the keys as shown (a chord has two), what it does, and the sheet's line for it. `orKeys` are
 * other keys that do the same, shown after "or" (a key combination is one entry, `Ctrl+K`).
 */
export interface Shortcut {
  readonly id: string;
  readonly keys: readonly string[];
  readonly orKeys?: readonly string[];
  readonly label: string;
  readonly action: ShortcutAction;
}

/** The search's key combination as this device names it: `⌘K` on Apple devices, `Ctrl+K` elsewhere. */
export function searchCombo(platform: string): string {
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘K' : 'Ctrl+K';
}

/** The browser's platform name (empty outside a browser). */
export function platformName(): string {
  if (typeof navigator === 'undefined') {
    return '';
  }
  const data = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  return data?.platform ?? navigator.platform ?? '';
}

/** The key that starts a "go to" chord. */
export const GO_KEY = 'g';

/**
 * The one list of global shortcuts: the shell's key handler and the sheet read the same entries. The "go to" lines
 * come from the navigation items that have a `shortcutKey`, so a new page needs no change here.
 */
export const SHORTCUTS: readonly Shortcut[] = [
  {
    id: 'search',
    keys: ['/'],
    orKeys: [searchCombo(platformName())],
    label: $localize`:Line of the keyboard shortcuts sheet; the search finds places, data, categories, pages and the current page's tabs@@commandPalette.shortcuts.search:Search places, data and pages`,
    action: { type: 'search' },
  },
  {
    id: 'rail',
    keys: ['['],
    label: $localize`:Line of the keyboard shortcuts sheet@@nav.shortcuts.sidebar:Collapse or expand the sidebar`,
    action: { type: 'rail' },
  },
  ...NAV_ITEMS.filter((item) => item.shortcutKey).map((item): Shortcut => ({
    id: `go:${item.shortcutKey}`,
    keys: [GO_KEY, item.shortcutKey as string],
    label: $localize`:Line of the keyboard shortcuts sheet, the page's name follows@@nav.shortcuts.goTo:Go to ${item.label}:page:`,
    action: { type: 'go', path: item.path },
  })),
  {
    id: 'help',
    keys: ['?'],
    label: $localize`:Line of the keyboard shortcuts sheet@@nav.shortcuts.help:Show or hide this list`,
    action: { type: 'help' },
  },
];

/** A key press reduced to what the handler needs. */
export interface KeyPress {
  readonly key: string;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
  /** The target takes typed text or handles the key itself (a field, an open list, a menu). */
  readonly typing: boolean;
  /** The target is inside the map, which has keys of its own (`?` opens the map's help there). */
  readonly inMap: boolean;
  /** The target is inside an open modal dialog: the page behind it, shortcuts included, is out of reach. */
  readonly inModal: boolean;
  readonly defaultPrevented: boolean;
}

export interface KeyResult {
  /** The action to carry out, if the key completes a shortcut. */
  readonly action?: ShortcutAction;
  /** The next press completes a "go to" chord. */
  readonly pendingGo: boolean;
}

/**
 * Pure key handling: single keys, and the `g` then letter chord. Nothing fires with a modifier, in a text field, or
 * for a key another handler already took, or in a modal dialog; `?` is left to the map when the focus is inside it.
 */
export function resolveKey(press: KeyPress, pendingGo: boolean): KeyResult {
  if (
    press.defaultPrevented ||
    press.typing ||
    press.inModal ||
    press.ctrl ||
    press.meta ||
    press.alt ||
    press.key.length !== 1
  ) {
    return { pendingGo: false };
  }
  if (pendingGo) {
    const go = SHORTCUTS.find((s) => s.keys.length === 2 && s.keys[1] === press.key.toLowerCase());
    if (go) {
      return { action: go.action, pendingGo: false };
    }
  }
  if (press.key === GO_KEY) {
    return { pendingGo: true };
  }
  if (press.key === '?' && press.inMap) {
    return { pendingGo: false };
  }
  const single = SHORTCUTS.find((s) => s.keys.length === 1 && s.keys[0] === press.key);
  return { action: single?.action, pendingGo: false };
}

/**
 * Whether a key press opens the search (the command palette, UX wave 3): `Ctrl+K` / `⌘K` anywhere but in a modal
 * dialog, `/` outside a text field (no modifier; `Ctrl+/` is left alone). A key a page already took (`defaultPrevented`, God's Eye's own command
 * box) is left to it: the search listens on `window`, after the page's `document` listeners.
 */
export function opensSearch(press: KeyPress): boolean {
  if (press.defaultPrevented || press.inModal || press.alt) {
    return false;
  }
  if ((press.ctrl || press.meta) && press.key.toLowerCase() === 'k') {
    return true;
  }
  return press.key === '/' && !press.ctrl && !press.meta && !press.typing;
}

/** A keyboard event reduced to a {@link KeyPress}. */
export function keyPress(event: KeyboardEvent): KeyPress {
  return {
    key: event.key,
    ctrl: event.ctrlKey,
    meta: event.metaKey,
    alt: event.altKey,
    typing: isTypingTarget(event.target),
    inMap: isInMap(event.target),
    inModal: isInModal(event.target),
    defaultPrevented: event.defaultPrevented,
  };
}

const TYPING_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'listbox', 'menu', 'option']);

/** True when a key pressed in `target` belongs to that element (a text field, a select, an open list). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target.isContentEditable ||
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    TYPING_ROLES.has(target.getAttribute('role') ?? '')
  );
}

/** True when `target` is inside a map (MapLibre's canvas or its container). */
export function isInMap(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('.maplibregl-map, canvas') !== null;
}

/** True when `target` is inside an open modal dialog. */
export function isInModal(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[aria-modal="true"]') !== null;
}
