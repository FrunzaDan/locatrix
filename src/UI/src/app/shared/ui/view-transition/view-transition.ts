/**
 * Shared-element page transitions (UX wave 5): pure helpers. A page's title is named for the page's path
 * (`lx-title-places-RO_1`); a link pressed just before a navigation takes the name of the page it leads to, so the
 * browser's View Transitions API morphs one into the other. Names are CSS idents and unique in a document.
 */

/** The class every named element carries (`view-transition-class`), so styles.scss can time them as one. */
export const MORPH_CLASS = 'lx-morph';

/** The attribute that mirrors a name on its element (tests, e2e, and readable in the inspector). */
export const NAME_ATTRIBUTE = 'data-lx-transition';

/** Longest a page may take to draw before its transition is dropped (the old page stays frozen until then). */
export const MAX_WAIT_MS = 400;

/** Which navigations animate: none, the whole page, or a page of the same kind (place → place: a map may morph). */
export type TransitionKind = 'none' | 'page' | 'same-route';

/** A route snapshot as far as the rule needs it (Angular's `ActivatedRouteSnapshot` fits). */
export interface RouteNode {
  readonly url: readonly { readonly path: string }[];
  readonly routeConfig: unknown;
  readonly firstChild: RouteNode | null;
}

/** A URL tree as far as the helpers need it (Angular's `UrlTree` fits). */
export interface UrlGroup {
  readonly segments: readonly { readonly path: string }[];
  readonly children: Readonly<Record<string, UrlGroup>>;
}

/** The path segments from the root to the leaf of a route snapshot (the query and fragment are not part of it). */
export function routePath(root: RouteNode): string[] {
  const out: string[] = [];
  let node: RouteNode | null = root;
  while (node) {
    out.push(...node.url.map((s) => s.path));
    node = node.firstChild;
  }
  return out;
}

/** The route config a snapshot ends in. */
export function leafRoute(root: RouteNode): unknown {
  let node = root;
  while (node.firstChild) {
    node = node.firstChild;
  }
  return node.routeConfig;
}

/** The primary path segments of a URL tree's root group (`/places/RO_1?tab=x` → `['places', 'RO_1']`). */
export function treePath(root: UrlGroup): string[] {
  const out: string[] = [];
  let group: UrlGroup | undefined = root;
  while (group) {
    out.push(...group.segments.map((s) => s.path));
    group = group.children['primary'];
  }
  return out;
}

/**
 * The rule `withViewTransitions` follows. Reduced motion: none. The same path (only the query or fragment changed:
 * a tab, a map move, a filter): none, the page stays as it is. The same kind of page with a new parameter (one place
 * to another): `same-route`. Anything else: `page`.
 */
export function transitionKind(
  from: RouteNode,
  to: RouteNode,
  reduceMotion: boolean,
): TransitionKind {
  if (reduceMotion || samePath(routePath(from), routePath(to))) {
    return 'none';
  }
  return leafRoute(from) === leafRoute(to) ? 'same-route' : 'page';
}

function samePath(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((s, i) => s === b[i]);
}

/** A path as a CSS ident: letters, digits, `-` and `_` stay; anything else becomes `_` and its code point in hex. */
export function identPart(text: string): string {
  let out = '';
  for (const ch of text) {
    out += /^[A-Za-z0-9_-]$/.test(ch) ? ch : `_${ch.codePointAt(0)?.toString(16) ?? ''}`;
  }
  return out;
}

/** The transition name of the title of the page at `path` (`['places', 'RO_1']` → `lx-title-places-RO_1`). */
export function titleName(path: readonly string[]): string {
  return `lx-title-${path.map(identPart).join('-') || 'home'}`;
}

/** The name a same-route element takes (`place-map` → `lx-same-place-map`). */
export function samePageName(role: string): string {
  return `lx-same-${identPart(role)}`;
}

/** Names `el` for the next transition, or clears its name (`null`). */
export function nameElement(el: HTMLElement, name: string | null): void {
  if (name === null) {
    el.style.removeProperty('view-transition-name');
    el.style.removeProperty('view-transition-class');
    el.removeAttribute(NAME_ATTRIBUTE);
    return;
  }
  el.style.setProperty('view-transition-name', name);
  el.style.setProperty('view-transition-class', MORPH_CLASS);
  el.setAttribute(NAME_ATTRIBUTE, name);
}

/** Whether a click is one `RouterLink` follows in this tab (main button, no modifier key). */
export function followsInPlace(
  event: Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>,
): boolean {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/**
 * Ends the entry animations an element of the new page runs on itself (a page header's title rising in): the element
 * is morphing into place already, and a second motion inside the morph would blur it.
 */
export function finishEntry(el: Pick<Element, 'getAnimations'>): void {
  if (typeof el.getAnimations !== 'function') {
    return;
  }
  for (const animation of el.getAnimations()) {
    animation.finish();
  }
}
