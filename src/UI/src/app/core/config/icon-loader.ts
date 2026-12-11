import { signal } from '@angular/core';
import { ICONS, IconName } from './icons.constants';

/**
 * The icons outside the first download (ADR-0082). `loadMoreIcons()` fetches their chunk once; the router waits for
 * it beside each page's own chunk (`app.routes.ts`), so a page draws its icons with its text. A failed fetch leaves
 * those icons blank (words carry the meaning) and is tried again on the next page.
 */
const more = signal<Readonly<Record<string, string>> | null>(null);
let loading: Promise<void> | undefined;

export function loadMoreIcons(): Promise<void> {
  loading ??= import('./icons-more.constants')
    .then((m) => more.set(m.MORE_ICONS))
    .catch(() => {
      loading = undefined;
    });
  return loading;
}

/** The SVG path of `name`; empty while the lazy table is not loaded yet (reactive: fills in when it arrives). */
export function iconPath(name: IconName): string {
  if (Object.hasOwn(ICONS, name)) {
    return ICONS[name as keyof typeof ICONS];
  }
  return more()?.[name] ?? '';
}

/** Waits for the lazy icons beside a page's chunk: `loadComponent: () => withIcons(import(…).then(…))`. */
export function withIcons<T>(page: Promise<T>): Promise<T> {
  return Promise.all([page, loadMoreIcons()]).then(([loaded]) => loaded);
}
