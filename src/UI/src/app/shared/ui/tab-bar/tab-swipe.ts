import { DOCUMENT } from '@angular/common';
import { effect, ElementRef, inject, Signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { stepTab, TabBarTab, tabParams } from './tab-bar';

/**
 * Swipe between tabs (UX wave 4, `phone`): on a touch screen a quick sideways swipe on a page's tab panels opens the
 * next tab (finger to the left) or the previous one (to the right); the panel then slides in from that side as after a
 * click (`--lx-tab-dir`, none under reduced motion). It never takes a gesture another part needs: maps, sideways
 * scrolling tables and rows, form fields, anything marked `data-no-swipe`, selected text, or a swipe from the screen's
 * edge (the browser's Back).
 */

/** A pointer's place (px in the viewport) and time (ms). */
export interface SwipePoint {
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

/** How far, how straight and how quick a swipe must be, and the screen edges left to the browser. */
export const SWIPE = {
  /** The least sideways distance (px). */
  distance: 56,
  /** The most up-or-down travel per sideways px (0.5: within about 27° of horizontal). */
  slope: 0.5,
  /** The longest a swipe may take (ms): a slow drag is reading, not a swipe. */
  time: 800,
  /** A swipe starting this close to a screen edge (px) is the browser's (Back, Forward). */
  edge: 24,
} as const;

/** What a gesture from `start` to `end` asks: 1 the next tab, -1 the previous one, 0 nothing. */
export function swipeStep(start: SwipePoint, end: SwipePoint, viewportWidth: number): -1 | 0 | 1 {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const fromEdge = start.x < SWIPE.edge || start.x > viewportWidth - SWIPE.edge;
  if (
    fromEdge ||
    end.t - start.t > SWIPE.time ||
    Math.abs(dx) < SWIPE.distance ||
    Math.abs(dy) > Math.abs(dx) * SWIPE.slope
  ) {
    return 0;
  }
  return dx < 0 ? 1 : -1;
}

/** Parts whose own gestures a swipe never takes. */
const KEEP_GESTURE =
  '[data-no-swipe], input, textarea, select, [contenteditable]:not([contenteditable="false"]), canvas, ' +
  '.maplibregl-map, [role="slider"]';

/**
 * Whether a gesture starting on `target` belongs to it or to a part between it and `root`: a map, a field, a
 * `data-no-swipe` part, or a box that scrolls sideways (a wide table, a row of cards).
 */
export function swipeBlocked(
  target: Element | null,
  root: Element,
  win: Pick<Window, 'getComputedStyle'>,
): boolean {
  for (let el = target; el && el !== root; el = el.parentElement) {
    if (el.matches(KEEP_GESTURE)) {
      return true;
    }
    if (el.scrollWidth > el.clientWidth) {
      const overflow = win.getComputedStyle(el).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') {
        return true;
      }
    }
  }
  return false;
}

/**
 * Lets a touch swipe on the tab panels (`panels`) open the next or previous tab of `tabs`, through the address as
 * the tab bar's links do (`param`, `clear`: see `tabParams`). Call in an injection context. The panels keep vertical
 * scrolling and pinch zoom to the browser (`touch-action: pan-y pinch-zoom`); boxes inside that scroll sideways keep
 * theirs.
 */
export function swipeBetweenTabs(page: {
  readonly panels: Signal<ElementRef<HTMLElement> | undefined>;
  readonly tabs: Signal<readonly TabBarTab[]>;
  readonly active: Signal<string>;
  readonly param?: string;
  readonly clear?: readonly string[];
}): void {
  const router = inject(Router);
  const doc = inject(DOCUMENT);
  const win = doc.defaultView;
  effect((onCleanup) => {
    const root = page.panels()?.nativeElement;
    if (!root || !win) {
      return;
    }
    let start: (SwipePoint & { readonly id: number }) | null = null;
    const down = (e: PointerEvent) => {
      const ours =
        e.pointerType === 'touch' && e.isPrimary && !swipeBlocked(e.target as Element, root, win);
      start = ours ? { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId } : null;
    };
    const up = (e: PointerEvent) => {
      const from = start;
      start = null;
      const selection = doc.getSelection();
      if (!from || e.pointerId !== from.id || (selection && !selection.isCollapsed)) {
        return;
      }
      const step = swipeStep(from, { x: e.clientX, y: e.clientY, t: e.timeStamp }, win.innerWidth);
      const to = step ? stepTab(untracked(page.tabs), untracked(page.active), step) : null;
      if (to) {
        void router.navigate([], {
          queryParams: tabParams(untracked(page.tabs), to.id, page.param, page.clear),
          queryParamsHandling: 'merge',
        });
      }
    };
    const cancel = () => (start = null);
    root.style.touchAction = 'pan-y pinch-zoom';
    root.addEventListener('pointerdown', down, { passive: true });
    root.addEventListener('pointerup', up, { passive: true });
    root.addEventListener('pointercancel', cancel, { passive: true });
    onCleanup(() => {
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', cancel);
    });
  });
}
