import { IconName } from '../../../core/config/icons.constants';

/**
 * The tab bar's pure parts (UX wave 4, `phone`): the tabs of a page named in its address (`?tab=economy`), the first
 * tab the default (no parameter), used by the place and dataset pages (ADR-0078, ADR-0079).
 */

/** One tab: its id (in the address), its words and, optionally, its picture. */
export interface TabBarTab {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
  /** The theme it stands under on a wide window, with the tabs beside it that have the same one; none: on its own. */
  readonly theme?: TabTheme;
}

/** Tabs that belong together, under one name. */
export interface TabTheme {
  readonly id: string;
  readonly label: string;
  readonly icon?: IconName;
}

/** What the bar lists: a theme's name before its first tab, and the tabs. */
export type TabBarItem =
  | { readonly kind: 'tab'; readonly tab: TabBarTab; readonly shown: boolean }
  | {
      readonly kind: 'theme';
      readonly theme: TabTheme;
      readonly open: boolean;
      readonly to: string;
    };

/**
 * The bar's items: each theme's name stands before its tabs and leads to the first of them (to the current one while the
 * theme is open). `shown`: a tab of its own, or one of the open theme; a wide window hides the others.
 */
export function tabBarItems(tabs: readonly TabBarTab[], active: string): TabBarItem[] {
  const current = tabs.find((t) => t.id === active);
  return tabs.flatMap((tab, i): TabBarItem[] => {
    const { theme } = tab;
    const item: TabBarItem = {
      kind: 'tab',
      tab,
      shown: !theme || theme.id === current?.theme?.id,
    };
    if (!theme || tabs[i - 1]?.theme?.id === theme.id) {
      return [item];
    }
    const open = current?.theme?.id === theme.id;
    return [{ kind: 'theme', theme, open, to: open ? active : tab.id }, item];
  });
}

/**
 * The address's query for a tab: `param` names it, none for the first tab (the page's plain address is its default
 * tab); each of `clear` is dropped (set to null, for `queryParamsHandling: 'merge'`).
 */
export function tabParams(
  tabs: readonly TabBarTab[],
  id: string,
  param = 'tab',
  clear: readonly string[] = [],
): Record<string, string | null> {
  const params: Record<string, string | null> = {};
  for (const name of clear) {
    params[name] = null;
  }
  params[param] = tabs[0]?.id === id ? null : id;
  return params;
}

/** The tab `step` places from the active one (-1 the previous, 1 the next); null past either end or when unknown. */
export function stepTab(
  tabs: readonly TabBarTab[],
  active: string,
  step: number,
): TabBarTab | null {
  const at = tabs.findIndex((t) => t.id === active);
  return at < 0 ? null : (tabs[at + step] ?? null);
}

/**
 * Where a key moves the focus among `count` links from link `at`: ← and → to the previous and next (round the ends),
 * Home and End to the first and last; null for any other key.
 */
export function keyTarget(key: string, at: number, count: number): number | null {
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'ArrowLeft':
      return (at - 1 + count) % count;
    case 'ArrowRight':
      return (at + 1) % count;
    default:
      return null;
  }
}
